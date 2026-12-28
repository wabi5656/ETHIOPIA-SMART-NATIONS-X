import express from 'express';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { makeId, readDb, writeDb, type PersistedDatabase } from '../db.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import type {
  AcademicCalendarType,
  ClassroomBeaconRecord,
  EvaluationDimension,
  SchoolIntelligenceV2State,
  SupervisionHierarchyRole,
  TeacherEvaluationEvidence,
  WeeklyLessonPlan,
} from '../../../src/types/schoolIntelligenceV2.ts';

export const schoolIntelligenceV2Router = express.Router();

const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'school-v2-write' });

const EDUCATOR_ROLES = [
  'teacher',
  'director',
  'school_admin',
  'registrar',
  'exam_officer',
  'university_admin',
  'city_admin',
  'zonal_admin',
  'regional_admin',
  'national_admin',
] as const;

const SUPERVISOR_ROLES = [
  'director',
  'school_admin',
  'registrar',
  'city_admin',
  'zonal_admin',
  'regional_admin',
  'national_admin',
  'university_admin',
] as const;

const SUPERVISOR_SET = new Set<string>([...SUPERVISOR_ROLES]);

const VALID_HIERARCHY_ROLES = new Set<SupervisionHierarchyRole>([
  'teacher',
  'department_head',
  'school_supervisor',
  'senior_supervisor',
  'school_director',
  'education_office_admin',
  'regional_admin',
]);

const VALID_EVAL_DIMENSIONS = new Set<EvaluationDimension>([
  'lesson_planning',
  'curriculum_coverage',
  'lesson_implementation',
  'student_engagement',
  'assessment_quality',
  'feedback_quality',
  'student_progress',
  'classroom_management',
  'professional_development',
  'supervisor_observations',
  'timely_reporting',
]);

function nowIso(): string {
  return new Date().toISOString();
}

function clean(val: unknown, max = 300): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function ensureState(db: PersistedDatabase): SchoolIntelligenceV2State {
  if (!db.schoolIntelligenceV2State) {
    db.schoolIntelligenceV2State = {
      beacons: [],
      calendars: [],
      weeklyPlans: [],
      monthlyPlans: [],
      annualPlans: [],
      hierarchy: [],
      evaluations: [],
      observations: [],
      feedback: [],
      improvementActions: [],
      recoveryRequests: [],
      auditLogs: [],
    };
  }
  const s = db.schoolIntelligenceV2State;
  s.beacons ||= [];
  s.calendars ||= [];
  s.weeklyPlans ||= [];
  s.monthlyPlans ||= [];
  s.annualPlans ||= [];
  s.hierarchy ||= [];
  s.evaluations ||= [];
  s.observations ||= [];
  s.feedback ||= [];
  s.improvementActions ||= [];
  s.recoveryRequests ||= [];
  s.auditLogs ||= [];
  return s;
}

function logAudit(s: SchoolIntelligenceV2State, req: AuthRequest, action: string, details: string) {
  s.auditLogs.unshift({
    id: makeId('siv2-aud'),
    actorAccountId: req.user?.sub || 'system',
    actorRole: req.user?.role || 'system',
    action,
    details: details.slice(0, 300),
    createdAt: nowIso(),
  });
  if (s.auditLogs.length > 500) s.auditLogs.length = 500;
}

// ---------------------------------------------------------------------------
// PURE TESTABLE HELPERS
// ---------------------------------------------------------------------------
export function evaluateMultiEvidenceTeacherScore(evidence: Array<{ dimension: string; score: number }>): {
  ok: boolean;
  compositeScore: number;
  distinctDimensions: number;
  error?: string;
} {
  const uniqueDims = new Set<string>();
  let total = 0;
  let count = 0;
  for (const item of evidence) {
    if (!VALID_EVAL_DIMENSIONS.has(item.dimension as EvaluationDimension)) continue;
    const clamped = Math.min(5, Math.max(1, Number(item.score) || 0));
    if (clamped <= 0) continue;
    uniqueDims.add(item.dimension);
    total += clamped;
    count += 1;
  }
  if (uniqueDims.size < 3) {
    return {
      ok: false,
      compositeScore: 0,
      distinctDimensions: uniqueDims.size,
      error: 'Teacher evaluation requires at least 3 distinct evidence dimensions (attendance or exam score alone is prohibited).',
    };
  }
  const avg = count > 0 ? total / count : 0;
  return {
    ok: true,
    compositeScore: Number(((avg / 5) * 100).toFixed(1)),
    distinctDimensions: uniqueDims.size,
  };
}

export function buildWeeklyPlanDraft(params: {
  gradeLabel: string;
  sectionLabel: string;
  subjectName: string;
  weekNumber: number;
  topic: string;
}) {
  return {
    subtopics: `1) Core concepts of ${params.topic}; 2) Guided practice; 3) Real-world Ethiopian context examples`,
    learningObjectives: `By the end of Week ${params.weekNumber}, learners in ${params.gradeLabel}${params.sectionLabel} can explain and apply key concepts of ${params.topic} in ${params.subjectName}.`,
    teachingMethods: 'Interactive inquiry, pair-share discussion, visual board diagrams, and differentiated formative checks.',
    learningMaterials: 'Authorized national curriculum textbook, chalkboard/whiteboard, student notebooks, and accessible printed summary sheet.',
    classroomActivities: '10-min recap, 15-min concept demonstration, 15-min group problem-solving, 5-min exit ticket.',
    assessmentActivities: 'Exit check (3 short questions) + oral reflection with zero punitive ranking.',
    homework: `Review 2 practice exercises on ${params.topic} and note one question for the next class.`,
    aiSuggested: true,
    notice: 'AI-suggested planning scaffold — teacher must review, edit, and approve before classroom use.',
  };
}

export function computeMonthlyPlanVariance(plannedTopics: number, completedTopics: number) {
  const planned = Math.max(0, Math.round(plannedTopics));
  const completed = Math.max(0, Math.round(completedTopics));
  const delayed = Math.max(0, planned - completed);
  const completionPct = planned > 0 ? Number(((completed / planned) * 100).toFixed(1)) : 0;
  return { planned, completed, delayed, completionPct };
}

export function assessBleProximitySignal(rssiDbm: number | undefined, calibrationRssi = -72): {
  withinTargetRange: boolean;
  confidence: 'signal_near' | 'signal_far' | 'unavailable';
  warning: string;
} {
  if (typeof rssiDbm !== 'number' || !Number.isFinite(rssiDbm)) {
    return {
      withinTargetRange: false,
      confidence: 'unavailable',
      warning: 'No BLE signal supplied. Use rotating QR token + authenticated account or accessible manual check-in.',
    };
  }
  const within = rssiDbm >= calibrationRssi - 16;
  return {
    withinTargetRange: within,
    confidence: within ? 'signal_near' : 'signal_far',
    warning: 'A 20-meter BLE signal alone does NOT prove physical presence inside a classroom. Combine with classroom QR and teacher review.',
  };
}

export function buildNationalSchoolOverview(db: PersistedDatabase) {
  const s = ensureState(db);
  const qr = db.qrClassroomAttendanceState;
  const totalWeekly = s.weeklyPlans.length;
  const approvedWeekly = s.weeklyPlans.filter((w) => w.approvalStatus === 'supervisor_approved' || w.approvalStatus === 'teacher_approved').length;
  const avgCoverage = s.annualPlans.length
    ? Number((s.annualPlans.reduce((a, p) => a + p.curriculumCoveragePct, 0) / s.annualPlans.length).toFixed(1))
    : 0;
  const avgEval = s.evaluations.length
    ? Number((s.evaluations.reduce((a, e) => a + e.compositeScore, 0) / s.evaluations.length).toFixed(1))
    : 0;
  const totalQrRecords = qr?.records.length ?? 0;
  const presentOrLate = qr?.records.filter((r) => r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'EXCUSED').length ?? 0;
  const attendanceTrendPct = totalQrRecords > 0 ? Number(((presentOrLate / totalQrRecords) * 100).toFixed(1)) : 0;

  return {
    updatedAt: nowIso(),
    privacyPolicy: [
      'Student ID number alone is never accepted as proof of identity.',
      '20-meter BLE proximity is strictly advisory and cannot guarantee physical classroom presence.',
      'Zero covert audio, camera recording, facial recognition, or hidden student tracking.',
      'Teacher evaluations require multi-evidence sources and human review — never used automatically for discipline, pay, or dismissal.',
    ],
    aggregates: {
      configuredBeacons: s.beacons.length,
      academicCalendars: s.calendars.length,
      weeklyLessonPlans: totalWeekly,
      approvedWeeklyPlans: approvedWeekly,
      monthlyReports: s.monthlyPlans.length,
      annualPlans: s.annualPlans.length,
      avgCurriculumCoveragePct: avgCoverage,
      teacherEvaluations: s.evaluations.length,
      avgMultiEvidenceScore: avgEval,
      supervisorObservations: s.observations.length,
      openImprovementActions: s.improvementActions.filter((i) => i.status !== 'completed_verified').length,
      attendanceTrendPct,
      totalVerifiedQrRecords: totalQrRecords,
    },
    integrationStatus: {
      bleClassroomBeacons: 'awaiting_hardware_api',
      webAuthnPasskeys: 'awaiting_rp_domain_configuration',
      liveObservationStream: 'transparent_scheduled_only_no_covert_capture',
    },
  };
}

// ---------------------------------------------------------------------------
// PUBLIC AGGREGATED NATIONAL DASHBOARD (ANONYMIZED, ZERO PII)
// ---------------------------------------------------------------------------
schoolIntelligenceV2Router.get('/school-intel-v2/public-overview', (_req, res) => {
  res.json(buildNationalSchoolOverview(readDb()));
});

// ---------------------------------------------------------------------------
// STUDENT ACCOUNT RECOVERY (NEVER ACCEPTS STUDENT ID ALONE AS PROOF)
// ---------------------------------------------------------------------------
schoolIntelligenceV2Router.post('/school-intel-v2/recovery-requests', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const studentId = clean(req.body?.studentId, 60);
  const reason = clean(req.body?.reason, 300);
  const contact = clean(req.body?.contactInfo, 120);
  if (!studentId || !reason || !contact) {
    res.status(400).json({ error: 'Student ID, verified contact hint, and recovery reason are required. Student ID alone is never accepted.' });
    return;
  }
  const masked = contact.length > 4 ? `${contact.slice(0, 2)}***${contact.slice(-2)}` : '***';
  const entry = {
    id: makeId('rec'),
    studentId,
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    contactMasked: masked,
    reason,
    status: 'pending_human_verification' as const,
    createdAt: nowIso(),
  };
  s.recoveryRequests.unshift(entry);
  logAudit(s, req, 'school_v2.recovery_requested', `Pending human verification for ${studentId}`);
  writeDb(db);
  res.status(201).json({
    request: entry,
    notice: 'Account recovery requires authorized school registrar or parent verification. Student ID alone does not grant access.',
  });
});

// ---------------------------------------------------------------------------
// CLASSROOM BLE BEACONS (20m TARGET RANGE WITH HONEST LIMITATIONS)
// ---------------------------------------------------------------------------
schoolIntelligenceV2Router.get('/school-intel-v2/beacons', authenticate, allow(...EDUCATOR_ROLES), (_req, res) => {
  const s = ensureState(readDb());
  res.json({
    beacons: s.beacons,
    bleLimitationNotice: 'A 20-meter BLE signal is advisory only and cannot prove physical classroom presence by itself.',
  });
});

schoolIntelligenceV2Router.post('/school-intel-v2/beacons', authenticate, allow(...SUPERVISOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const roomCode = clean(req.body?.roomCode, 40);
  const beaconUuid = clean(req.body?.beaconUuid, 80);
  if (!roomCode || !beaconUuid) {
    res.status(400).json({ error: 'Room code and beacon UUID are required.' });
    return;
  }
  const beacon: ClassroomBeaconRecord = {
    id: makeId('bcn'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    roomCode,
    beaconUuid,
    major: Math.max(0, Math.round(Number(req.body?.major) || 1)),
    minor: Math.max(0, Math.round(Number(req.body?.minor) || 1)),
    targetRangeMeters: Math.min(30, Math.max(5, Math.round(Number(req.body?.targetRangeMeters) || 20))),
    calibrationRssi: Number(req.body?.calibrationRssi) || -72,
    hardwareStatus: 'awaiting_hardware_api',
    active: true,
    createdAt: nowIso(),
  };
  s.beacons.unshift(beacon);
  logAudit(s, req, 'school_v2.beacon_registered', `${roomCode} (target ${beacon.targetRangeMeters}m)`);
  writeDb(db);
  res.status(201).json({ beacon });
});

schoolIntelligenceV2Router.post('/school-intel-v2/beacons/check-proximity', authenticate, (req: AuthRequest, res) => {
  const rssi = typeof req.body?.rssiDbm === 'number' ? req.body.rssiDbm : undefined;
  const calibration = typeof req.body?.calibrationRssi === 'number' ? req.body.calibrationRssi : -72;
  res.json(assessBleProximitySignal(rssi, calibration));
});

// ---------------------------------------------------------------------------
// ACADEMIC CALENDARS & WEEKLY / MONTHLY / ANNUAL PLANNERS
// ---------------------------------------------------------------------------
schoolIntelligenceV2Router.get('/school-intel-v2/planners', authenticate, allow(...EDUCATOR_ROLES), (_req, res) => {
  const s = ensureState(readDb());
  res.json({
    calendars: s.calendars,
    weeklyPlans: s.weeklyPlans,
    monthlyPlans: s.monthlyPlans,
    annualPlans: s.annualPlans,
  });
});

schoolIntelligenceV2Router.post('/school-intel-v2/calendars', authenticate, allow(...SUPERVISOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const academicYearLabel = clean(req.body?.academicYearLabel, 60);
  const termName = clean(req.body?.termName, 60);
  if (!academicYearLabel || !termName) {
    res.status(400).json({ error: 'Academic year label and term name are required.' });
    return;
  }
  const calendarType = (['ethiopian', 'gregorian', 'international'].includes(req.body?.calendarType)
    ? req.body.calendarType
    : 'ethiopian') as AcademicCalendarType;
  const cal = {
    id: makeId('cal'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    calendarType,
    academicYearLabel,
    termName,
    startsOn: clean(req.body?.startsOn, 20) || nowIso().slice(0, 10),
    endsOn: clean(req.body?.endsOn, 20) || nowIso().slice(0, 10),
    examWindowNote: clean(req.body?.examWindowNote, 180),
    countryCode: clean(req.body?.countryCode, 8) || 'ET',
    createdAt: nowIso(),
  };
  s.calendars.unshift(cal);
  logAudit(s, req, 'school_v2.calendar_added', `${calendarType} ${academicYearLabel} ${termName}`);
  writeDb(db);
  res.status(201).json({ calendar: cal });
});

schoolIntelligenceV2Router.post('/school-intel-v2/weekly-plans/draft', authenticate, allow(...EDUCATOR_ROLES), (req, res) => {
  const topic = clean(req.body?.topic, 140);
  const subjectName = clean(req.body?.subjectName, 80);
  if (!topic || !subjectName) {
    res.status(400).json({ error: 'Subject name and topic are required to generate a draft scaffold.' });
    return;
  }
  res.json(
    buildWeeklyPlanDraft({
      gradeLabel: clean(req.body?.gradeLabel, 30) || 'Grade 9',
      sectionLabel: clean(req.body?.sectionLabel, 20) || 'A',
      subjectName,
      weekNumber: Math.max(1, Math.round(Number(req.body?.weekNumber) || 1)),
      topic,
    }),
  );
});

schoolIntelligenceV2Router.post('/school-intel-v2/weekly-plans', authenticate, allow(...EDUCATOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const subjectName = clean(req.body?.subjectName, 80);
  const topic = clean(req.body?.topic, 160);
  if (!subjectName || !topic) {
    res.status(400).json({ error: 'Subject name and topic are required.' });
    return;
  }
  const ts = nowIso();
  const plan: WeeklyLessonPlan = {
    id: makeId('wlp'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    teacherAccountId: req.user!.sub,
    teacherName: req.user!.name,
    gradeLabel: clean(req.body?.gradeLabel, 30) || 'Grade 9',
    sectionLabel: clean(req.body?.sectionLabel, 20) || 'A',
    subjectName,
    weekNumber: Math.max(1, Math.min(52, Math.round(Number(req.body?.weekNumber) || 1))),
    topic,
    subtopics: clean(req.body?.subtopics, 500),
    learningObjectives: clean(req.body?.learningObjectives, 500),
    teachingMethods: clean(req.body?.teachingMethods, 400),
    learningMaterials: clean(req.body?.learningMaterials, 400),
    classroomActivities: clean(req.body?.classroomActivities, 400),
    assessmentActivities: clean(req.body?.assessmentActivities, 400),
    homework: clean(req.body?.homework, 300),
    progressPct: Math.min(100, Math.max(0, Math.round(Number(req.body?.progressPct) || 0))),
    aiSuggested: Boolean(req.body?.aiSuggested),
    approvalStatus: req.body?.approveNow ? 'teacher_approved' : 'draft',
    approvedByName: req.body?.approveNow ? req.user!.name : undefined,
    createdAt: ts,
    updatedAt: ts,
  };
  s.weeklyPlans.unshift(plan);
  logAudit(s, req, 'school_v2.weekly_plan_saved', `${plan.subjectName} W${plan.weekNumber} (${plan.approvalStatus})`);
  writeDb(db);
  res.status(201).json({ plan });
});

schoolIntelligenceV2Router.patch('/school-intel-v2/weekly-plans/:id/approve', authenticate, allow(...SUPERVISOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const plan = s.weeklyPlans.find((p) => p.id === req.params.id);
  if (!plan) {
    res.status(404).json({ error: 'Weekly lesson plan not found.' });
    return;
  }
  const decision = req.body?.decision === 'revision_requested' ? 'revision_requested' : 'supervisor_approved';
  plan.approvalStatus = decision;
  plan.approvedByName = req.user!.name;
  plan.updatedAt = nowIso();
  logAudit(s, req, 'school_v2.weekly_plan_reviewed', `${plan.subjectName} W${plan.weekNumber} -> ${decision}`);
  writeDb(db);
  res.json({ plan });
});

schoolIntelligenceV2Router.post('/school-intel-v2/monthly-plans', authenticate, allow(...EDUCATOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const monthLabel = clean(req.body?.monthLabel, 50);
  const subjectName = clean(req.body?.subjectName, 80);
  if (!monthLabel || !subjectName) {
    res.status(400).json({ error: 'Month label and subject name are required.' });
    return;
  }
  const v = computeMonthlyPlanVariance(Number(req.body?.plannedTopics) || 0, Number(req.body?.completedTopics) || 0);
  const report = {
    id: makeId('mlp'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    teacherAccountId: req.user!.sub,
    monthLabel,
    subjectName,
    plannedTopics: v.planned,
    completedTopics: v.completed,
    delayedTopics: v.delayed,
    assessmentSummary: clean(req.body?.assessmentSummary, 400),
    learningDifficulties: clean(req.body?.learningDifficulties, 400),
    remedialActivities: clean(req.body?.remedialActivities, 400),
    requiredImprovements: clean(req.body?.requiredImprovements, 400),
    createdAt: nowIso(),
  };
  s.monthlyPlans.unshift(report);
  logAudit(s, req, 'school_v2.monthly_plan_saved', `${monthLabel} ${subjectName} (${v.completionPct}%)`);
  writeDb(db);
  res.status(201).json({ report, variance: v });
});

schoolIntelligenceV2Router.post('/school-intel-v2/annual-plans', authenticate, allow(...SUPERVISOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const academicYearLabel = clean(req.body?.academicYearLabel, 50);
  const subjectName = clean(req.body?.subjectName, 80);
  if (!academicYearLabel || !subjectName) {
    res.status(400).json({ error: 'Academic year label and subject name are required.' });
    return;
  }
  const calendarType = (['ethiopian', 'gregorian', 'international'].includes(req.body?.calendarType)
    ? req.body.calendarType
    : 'ethiopian') as AcademicCalendarType;
  const plan = {
    id: makeId('alp'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    academicYearLabel,
    calendarType,
    subjectName,
    curriculumCoveragePct: Math.min(100, Math.max(0, Math.round(Number(req.body?.curriculumCoveragePct) || 0))),
    annualTargets: clean(req.body?.annualTargets, 500),
    termScheduleNote: clean(req.body?.termScheduleNote, 300),
    examScheduleNote: clean(req.body?.examScheduleNote, 300),
    teacherWorkloadNote: clean(req.body?.teacherWorkloadNote, 300),
    performanceSummary: clean(req.body?.performanceSummary, 400),
    createdAt: nowIso(),
  };
  s.annualPlans.unshift(plan);
  logAudit(s, req, 'school_v2.annual_plan_saved', `${academicYearLabel} ${subjectName}`);
  writeDb(db);
  res.status(201).json({ plan });
});

// ---------------------------------------------------------------------------
// MULTI-EVIDENCE TEACHER PERFORMANCE INTELLIGENCE (NO SINGLE-METRIC RANKING)
// ---------------------------------------------------------------------------
schoolIntelligenceV2Router.get('/school-intel-v2/evaluations', authenticate, allow(...EDUCATOR_ROLES), (req: AuthRequest, res) => {
  const s = ensureState(readDb());
  const list = SUPERVISOR_SET.has(req.user!.role)
    ? s.evaluations
    : s.evaluations.filter((e) => e.teacherAccountId === req.user!.sub);
  res.json({
    evaluations: list,
    policyNotice: 'AI evaluation summaries never determine hiring, salary, dismissal, or disciplinary action automatically. Authorized human review is mandatory.',
  });
});

schoolIntelligenceV2Router.post('/school-intel-v2/evaluations', authenticate, allow(...SUPERVISOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const teacherName = clean(req.body?.teacherName, 120);
  const periodLabel = clean(req.body?.periodLabel, 60);
  const rawEvidence = Array.isArray(req.body?.evidence) ? req.body.evidence : [];
  if (!teacherName || !periodLabel) {
    res.status(400).json({ error: 'Teacher name and evaluation period label are required.' });
    return;
  }
  const scored = evaluateMultiEvidenceTeacherScore(rawEvidence);
  if (!scored.ok) {
    res.status(400).json({ error: scored.error });
    return;
  }
  const evidence: TeacherEvaluationEvidence[] = rawEvidence
    .filter((item: { dimension?: string }) => VALID_EVAL_DIMENSIONS.has(item.dimension as EvaluationDimension))
    .map((item: { dimension: EvaluationDimension; score: number; evidenceNote?: string }) => ({
      id: makeId('eve'),
      dimension: item.dimension,
      score: Math.min(5, Math.max(1, Number(item.score) || 1)),
      evidenceNote: clean(item.evidenceNote, 240) || 'Documented evidence recorded.',
      verifiedByRole: req.user!.role,
      createdAt: nowIso(),
    }));
  const record = {
    id: makeId('tev'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    teacherAccountId: clean(req.body?.teacherAccountId, 80) || req.user!.sub,
    teacherName,
    evaluationPeriod: (['monthly', 'quarterly', 'annual'].includes(req.body?.evaluationPeriod)
      ? req.body.evaluationPeriod
      : 'monthly') as 'monthly' | 'quarterly' | 'annual',
    periodLabel,
    evidence,
    compositeScore: scored.compositeScore,
    improvementRecommendations: clean(req.body?.improvementRecommendations, 500) || 'Continue peer-reviewed lesson planning and student formative feedback.',
    teacherSelfAssessment: clean(req.body?.teacherSelfAssessment, 500),
    appealStatus: 'none' as const,
    humanReviewRequired: true as const,
    status: 'shared_with_teacher' as const,
    createdByRole: req.user!.role,
    createdAt: nowIso(),
  };
  s.evaluations.unshift(record);
  logAudit(s, req, 'school_v2.teacher_eval_created', `${teacherName} (${scored.distinctDimensions} dimensions, score ${scored.compositeScore})`);
  writeDb(db);
  res.status(201).json({ evaluation: record });
});

schoolIntelligenceV2Router.patch('/school-intel-v2/evaluations/:id/appeal', authenticate, allow(...EDUCATOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ev = s.evaluations.find((e) => e.id === req.params.id);
  if (!ev) {
    res.status(404).json({ error: 'Evaluation not found.' });
    return;
  }
  const appealNote = clean(req.body?.teacherAppealNote, 500);
  const selfNote = clean(req.body?.teacherSelfAssessment, 500);
  if (selfNote) ev.teacherSelfAssessment = selfNote;
  if (appealNote) {
    ev.teacherAppealNote = appealNote;
    ev.appealStatus = 'submitted';
  }
  logAudit(s, req, 'school_v2.teacher_eval_response', `Response/appeal recorded on ${ev.id}`);
  writeDb(db);
  res.json({ evaluation: ev });
});

// ---------------------------------------------------------------------------
// REMOTE SUPERVISION & 7-TIER SUPERVISOR-OF-SUPERVISORS HIERARCHY
// ---------------------------------------------------------------------------
schoolIntelligenceV2Router.get('/school-intel-v2/supervision/overview', authenticate, allow(...SUPERVISOR_ROLES), (_req, res) => {
  const s = ensureState(readDb());
  res.json({
    hierarchy: s.hierarchy,
    observations: s.observations,
    feedback: s.feedback,
    improvementActions: s.improvementActions,
    recoveryRequests: s.recoveryRequests,
    privacyGuarantee: 'No covert classroom audio or video monitoring is permitted. All observations are scheduled and transparently disclosed.',
  });
});

schoolIntelligenceV2Router.post('/school-intel-v2/hierarchy', authenticate, allow(...SUPERVISOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const fullName = clean(req.body?.fullName, 120);
  const role = clean(req.body?.hierarchyRole, 40) as SupervisionHierarchyRole;
  if (!fullName || !VALID_HIERARCHY_ROLES.has(role)) {
    res.status(400).json({ error: 'Full name and valid 7-tier hierarchy role are required.' });
    return;
  }
  const entry = {
    id: makeId('sup'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    accountId: clean(req.body?.accountId, 80) || makeId('acct-ref'),
    fullName,
    hierarchyRole: role,
    reportsToAccountId: clean(req.body?.reportsToAccountId, 80) || undefined,
    scopeLabel: clean(req.body?.scopeLabel, 80) || 'School',
    active: true,
    createdAt: nowIso(),
  };
  s.hierarchy.unshift(entry);
  logAudit(s, req, 'school_v2.hierarchy_assigned', `${fullName} -> ${role}`);
  writeDb(db);
  res.status(201).json({ entry });
});

schoolIntelligenceV2Router.post('/school-intel-v2/observations', authenticate, allow(...SUPERVISOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const teacherName = clean(req.body?.teacherName, 120);
  const subjectName = clean(req.body?.subjectName, 80);
  if (!teacherName || !subjectName) {
    res.status(400).json({ error: 'Teacher name and subject name are required.' });
    return;
  }
  const obs = {
    id: makeId('obs'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    teacherAccountId: clean(req.body?.teacherAccountId, 80) || 'teacher-ref',
    teacherName,
    supervisorAccountId: req.user!.sub,
    supervisorName: req.user!.name,
    supervisorRole: req.user!.role,
    subjectName,
    scheduledFor: clean(req.body?.scheduledFor, 40) || nowIso(),
    transparentNoticeConfirmed: true as const,
    observationNotes: clean(req.body?.observationNotes, 500),
    status: 'scheduled' as const,
    createdAt: nowIso(),
  };
  s.observations.unshift(obs);
  logAudit(s, req, 'school_v2.observation_scheduled', `${teacherName} (${subjectName}) — transparent notice confirmed`);
  writeDb(db);
  res.status(201).json({ observation: obs });
});

schoolIntelligenceV2Router.post('/school-intel-v2/improvement-actions', authenticate, allow(...SUPERVISOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ownerName = clean(req.body?.ownerName, 100);
  const actionTitle = clean(req.body?.actionTitle, 200);
  if (!ownerName || !actionTitle) {
    res.status(400).json({ error: 'Owner name and action title are required.' });
    return;
  }
  const item = {
    id: makeId('imp'),
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || 'sch-001',
    ownerName,
    actionTitle,
    dueDate: clean(req.body?.dueDate, 30) || undefined,
    status: 'open' as const,
    evidenceNote: clean(req.body?.evidenceNote, 240) || undefined,
    createdAt: nowIso(),
  };
  s.improvementActions.unshift(item);
  logAudit(s, req, 'school_v2.improvement_action_created', `${actionTitle} -> ${ownerName}`);
  writeDb(db);
  res.status(201).json({ action: item });
});

schoolIntelligenceV2Router.get('/school-intel-v2/audit-logs', authenticate, allow(...SUPERVISOR_ROLES), (_req, res) => {
  const s = ensureState(readDb());
  res.json({ auditLogs: s.auditLogs.slice(0, 150) });
});
