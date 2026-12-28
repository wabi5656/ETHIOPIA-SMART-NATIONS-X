import express from 'express';
import { authenticate, type AuthRequest } from '../auth.ts';
import { makeId, readDb, sha256Hex, writeDb, type PersistedDatabase } from '../db.ts';
import { broadcastGlobalEvent } from '../ws/signaling.ts';
import type {
  ConferenceRoomRecord,
  ConferenceScope,
  EvaluationRating,
  OperationsRadarState,
  RadarDirectoryMatch,
  RadarIncidentRecord,
  RadarPersonType,
  RadarSeverity,
  StaffWarningLetter,
  SupervisorEvaluationRecord,
  WarningLevel,
  WorkPlanCadence,
  WorkPlanRecord,
  WorkPlanStatus,
  WorkReportRecord,
  WorkReportStatus,
} from '../../../src/types/operationsRadar.ts';
import type { UserRole } from '../../../src/types/uems.ts';

export const operationsRadarRouter = express.Router();

const SUPERVISOR_ROLES = new Set<string>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'university_admin',
  'dean',
  'department_head',
]);

const VALID_CADENCES = new Set<WorkPlanCadence>(['annual', 'quarterly', 'monthly', 'weekly', 'daily']);
const VALID_PLAN_STATUS = new Set<WorkPlanStatus>(['planned', 'in_progress', 'completed', 'delayed']);
const VALID_REPORT_STATUS = new Set<WorkReportStatus>(['submitted', 'reviewed', 'approved', 'needs_improvement']);
const VALID_WARNING_LEVELS = new Set<WarningLevel>(['verbal_notice', 'first_written', 'final_warning', 'show_cause']);
const VALID_RADAR_SEVERITIES = new Set<RadarSeverity>(['low', 'medium', 'high', 'critical']);
const VALID_PERSON_TYPES = new Set<RadarPersonType>(['student', 'staff', 'visitor', 'unknown']);
const VALID_CONF_SCOPES = new Set<ConferenceScope>([
  'parent_school',
  'office_to_office',
  'institution_to_institution',
  'country_to_country',
]);

function cleanText(val: unknown, maxLen = 240): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanStringList(input: unknown, maxItems = 20, maxLen = 120): string[] {
  const rawList: string[] = Array.isArray(input)
    ? input.map((v) => String(v))
    : typeof input === 'string'
      ? input.split(/[,;\n]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const clean = item.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key) && out.length < maxItems) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function cleanDataUrl(val: unknown, maxLen = 900_000): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return undefined;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(trimmed)) return trimmed;
  if (/^https?:\/\//i.test(trimmed) && trimmed.length < 500) return trimmed;
  return undefined;
}

function clampScore(val: unknown, fallback = 75): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function computeRating(score: number): EvaluationRating {
  if (score >= 90) return 'exceptional';
  if (score >= 80) return 'exceeds_expectations';
  if (score >= 65) return 'meets_expectations';
  if (score >= 50) return 'needs_improvement';
  return 'critical_action_required';
}

function ensureState(db: PersistedDatabase): OperationsRadarState {
  if (!db.operationsRadarState) {
    db.operationsRadarState = {
      workPlans: [],
      workReports: [],
      supervisorEvaluations: [],
      staffWarnings: [],
      radarIncidents: [],
      conferences: [],
    };
  }
  const st = db.operationsRadarState;
  if (!Array.isArray(st.workPlans)) st.workPlans = [];
  if (!Array.isArray(st.workReports)) st.workReports = [];
  if (!Array.isArray(st.supervisorEvaluations)) st.supervisorEvaluations = [];
  if (!Array.isArray(st.staffWarnings)) st.staffWarnings = [];
  if (!Array.isArray(st.radarIncidents)) st.radarIncidents = [];
  if (!Array.isArray(st.conferences)) st.conferences = [];
  return st;
}

function pushNotification(
  db: PersistedDatabase,
  recipientRole: UserRole,
  title: string,
  message: string,
  schoolId = 'sch-001',
  relatedStudentId?: string,
) {
  db.notifications = [
    {
      id: makeId('ntf'),
      schoolId,
      recipientRole,
      title: title.slice(0, 120),
      message: message.slice(0, 420),
      relatedStudentId,
      read: false,
      createdAt: new Date().toISOString(),
    },
    ...(db.notifications || []),
  ].slice(0, 300);
}

/* ------------------------------------------------------------------
 * 1. Work Plans (Annual / Quarterly / Monthly / Weekly / Daily)
 * ------------------------------------------------------------------ */
operationsRadarRouter.get('/work-plans', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const st = ensureState(db);
  const role = req.user?.role || '';
  const cadenceFilter = cleanText(req.query.cadence, 30);
  const sectorFilter = cleanText(req.query.sector, 80).toLowerCase();

  let plans = st.workPlans;
  if (!SUPERVISOR_ROLES.has(role)) {
    plans = plans.filter((p) => p.employeeAccountId === req.user?.sub);
  }
  if (cadenceFilter && VALID_CADENCES.has(cadenceFilter as WorkPlanCadence)) {
    plans = plans.filter((p) => p.cadence === cadenceFilter);
  }
  if (sectorFilter) {
    plans = plans.filter((p) => p.sector.toLowerCase().includes(sectorFilter));
  }
  res.json({ plans });
});

operationsRadarRouter.post('/work-plans', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  const cadenceRaw = cleanText(req.body?.cadence, 24) as WorkPlanCadence;
  const cadence: WorkPlanCadence = VALID_CADENCES.has(cadenceRaw) ? cadenceRaw : 'weekly';
  const title = cleanText(req.body?.title, 160);
  const objectives = cleanText(req.body?.objectives, 800);
  if (!title || !objectives) {
    res.status(400).json({ error: 'Work plan title and objectives are required.' });
    return;
  }

  const now = new Date().toISOString();
  const plan: WorkPlanRecord = {
    id: makeId('wpl'),
    employeeAccountId: session.sub,
    employeeName: session.name,
    employeeRole: session.role,
    sector: cleanText(req.body?.sector, 80) || 'Education & UEMS X',
    department: cleanText(req.body?.department, 80) || 'Operations',
    cadence,
    periodLabel: cleanText(req.body?.periodLabel, 60) || now.slice(0, 10),
    title,
    objectives,
    targetMetric: cleanText(req.body?.targetMetric, 160) || '100% on-time completion',
    progressPct: clampScore(req.body?.progressPct, 0),
    status: VALID_PLAN_STATUS.has(req.body?.status) ? req.body.status : 'planned',
    dueDate: cleanText(req.body?.dueDate, 30) || now.slice(0, 10),
    createdAt: now,
    updatedAt: now,
  };

  const db = readDb();
  const st = ensureState(db);
  st.workPlans = [plan, ...st.workPlans].slice(0, 1000);
  pushNotification(
    db,
    'national_admin',
    `New ${cadence.toUpperCase()} Work Plan`,
    `${session.name} (${plan.sector}) created plan: ${plan.title}`,
    session.schoolId || 'sch-001',
  );
  writeDb(db);
  broadcastGlobalEvent({ type: 'workplan:created', plan });
  res.status(201).json({ plan });
});

operationsRadarRouter.patch('/work-plans/:id', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  const db = readDb();
  const st = ensureState(db);
  const idx = st.workPlans.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Work plan not found.' });
    return;
  }
  const current = st.workPlans[idx];
  if (current.employeeAccountId !== session.sub && !SUPERVISOR_ROLES.has(session.role)) {
    res.status(403).json({ error: 'Not authorized to update this work plan.' });
    return;
  }
  const nextProgress =
    req.body?.progressPct !== undefined ? clampScore(req.body.progressPct, current.progressPct) : current.progressPct;
  const nextStatus: WorkPlanStatus = VALID_PLAN_STATUS.has(req.body?.status)
    ? req.body.status
    : nextProgress >= 100
      ? 'completed'
      : current.status;

  st.workPlans[idx] = {
    ...current,
    progressPct: nextProgress,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  };
  writeDb(db);
  broadcastGlobalEvent({ type: 'workplan:updated', plan: st.workPlans[idx] });
  res.json({ plan: st.workPlans[idx] });
});

/* ------------------------------------------------------------------
 * 2. Direct Work Reports -> Admin + Authorized Recipients + Analytics
 * ------------------------------------------------------------------ */
operationsRadarRouter.get('/work-reports', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const st = ensureState(db);
  const role = req.user?.role || '';
  const sectorFilter = cleanText(req.query.sector, 80).toLowerCase();
  const statusFilter = cleanText(req.query.status, 30);

  let reports = st.workReports;
  if (!SUPERVISOR_ROLES.has(role)) {
    reports = reports.filter(
      (r) => r.employeeAccountId === req.user?.sub || r.recipientRoles.includes(role),
    );
  }
  if (sectorFilter) {
    reports = reports.filter((r) => r.sector.toLowerCase().includes(sectorFilter));
  }
  if (statusFilter && VALID_REPORT_STATUS.has(statusFilter as WorkReportStatus)) {
    reports = reports.filter((r) => r.status === statusFilter);
  }
  res.json({ reports });
});

operationsRadarRouter.post('/work-reports', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  const title = cleanText(req.body?.title, 180);
  const completedWorkSummary = cleanText(req.body?.completedWorkSummary, 2000);
  if (!title || !completedWorkSummary) {
    res.status(400).json({ error: 'Report title and completed work summary are required.' });
    return;
  }

  const now = new Date().toISOString();
  const cadenceRaw = cleanText(req.body?.cadence, 24) as WorkPlanCadence;
  const cadence: WorkPlanCadence = VALID_CADENCES.has(cadenceRaw) ? cadenceRaw : 'daily';
  const recipientRoles = cleanStringList(
    req.body?.recipientRoles?.length ? req.body.recipientRoles : ['national_admin', 'school_admin', 'director'],
    12,
    40,
  );
  if (!recipientRoles.includes('national_admin')) recipientRoles.unshift('national_admin');
  const authorizedPersons = cleanStringList(req.body?.authorizedPersons, 20, 120);
  const authorizedInstitutions = cleanStringList(req.body?.authorizedInstitutions, 20, 120);
  const reportNumber = `WR-${now.slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const report: WorkReportRecord = {
    id: makeId('wrp'),
    reportNumber,
    employeeAccountId: session.sub,
    employeeName: session.name,
    employeeRole: session.role,
    sector: cleanText(req.body?.sector, 80) || 'Education & UEMS X',
    department: cleanText(req.body?.department, 80) || 'Operations',
    cadence,
    linkedPlanId: cleanText(req.body?.linkedPlanId, 60) || undefined,
    title,
    completedWorkSummary,
    outcomesAndEvidence: cleanText(req.body?.outcomesAndEvidence, 1200) || 'Logged directly via ESN-X Work Hub',
    challenges: cleanText(req.body?.challenges, 800) || undefined,
    nextStepPlan: cleanText(req.body?.nextStepPlan, 800) || undefined,
    completionPct: clampScore(req.body?.completionPct, 100),
    recipientRoles,
    authorizedPersons,
    authorizedInstitutions,
    status: 'submitted',
    forwardedTo: [...recipientRoles, ...authorizedPersons, ...authorizedInstitutions],
    createdAt: now,
    updatedAt: now,
  };

  const db = readDb();
  const st = ensureState(db);
  st.workReports = [report, ...st.workReports].slice(0, 1500);

  // Sync progress on linked work plan automatically
  if (report.linkedPlanId) {
    const pIdx = st.workPlans.findIndex((p) => p.id === report.linkedPlanId);
    if (pIdx !== -1) {
      st.workPlans[pIdx] = {
        ...st.workPlans[pIdx],
        progressPct: Math.max(st.workPlans[pIdx].progressPct, report.completionPct),
        status: report.completionPct >= 100 ? 'completed' : 'in_progress',
        updatedAt: now,
      };
    }
  }

  // Deliver instant alerts to Admin + authorized roles
  const recipientSummary = [...authorizedPersons, ...authorizedInstitutions].slice(0, 4).join(', ');
  pushNotification(
    db,
    'national_admin',
    `Work Report ${reportNumber} Submitted`,
    `${session.name} (${report.sector}, ${cadence}) submitted "${title}" (${report.completionPct}%)${
      recipientSummary ? ` · Routed to: ${recipientSummary}` : ''
    }.`,
    session.schoolId || 'sch-001',
  );
  if (recipientRoles.includes('school_admin')) {
    pushNotification(
      db,
      'school_admin',
      `Work Report ${reportNumber}`,
      `${session.name}: ${title} (${report.completionPct}% complete).`,
      session.schoolId || 'sch-001',
    );
  }
  writeDb(db);
  broadcastGlobalEvent({ type: 'workreport:submitted', report });
  res.status(201).json({ report });
});

operationsRadarRouter.patch('/work-reports/:id/review', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  if (!SUPERVISOR_ROLES.has(session.role)) {
    res.status(403).json({ error: 'Only supervisors or administrators can review and forward reports.' });
    return;
  }
  const db = readDb();
  const st = ensureState(db);
  const idx = st.workReports.findIndex((r) => r.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Work report not found.' });
    return;
  }
  const current = st.workReports[idx];
  const nextStatus: WorkReportStatus = VALID_REPORT_STATUS.has(req.body?.status)
    ? req.body.status
    : 'approved';
  const extraRecipients = cleanStringList(req.body?.forwardTo, 20, 120);
  const now = new Date().toISOString();

  st.workReports[idx] = {
    ...current,
    status: nextStatus,
    supervisorScore: req.body?.supervisorScore !== undefined ? clampScore(req.body.supervisorScore, 80) : current.supervisorScore,
    supervisorFeedback: cleanText(req.body?.supervisorFeedback, 800) || current.supervisorFeedback,
    reviewedBy: session.name,
    reviewedAt: now,
    forwardedTo: Array.from(new Set([...current.forwardedTo, ...extraRecipients])),
    updatedAt: now,
  };
  writeDb(db);
  broadcastGlobalEvent({ type: 'workreport:reviewed', report: st.workReports[idx] });
  res.json({ report: st.workReports[idx] });
});

operationsRadarRouter.get('/work-analytics', authenticate, (_req, res) => {
  const db = readDb();
  const st = ensureState(db);
  const plans = st.workPlans;
  const reports = st.workReports;
  const evaluations = st.supervisorEvaluations;
  const warnings = st.staffWarnings;

  const avgPlanProgress = plans.length
    ? Math.round(plans.reduce((s, p) => s + p.progressPct, 0) / plans.length)
    : 0;
  const avgReportCompletion = reports.length
    ? Math.round(reports.reduce((s, r) => s + r.completionPct, 0) / reports.length)
    : 0;
  const avgEvalScore = evaluations.length
    ? Math.round(evaluations.reduce((s, e) => s + e.overallScore, 0) / evaluations.length)
    : 0;

  const bySectorMap = new Map<string, { sector: string; plans: number; reports: number; avgCompletion: number; sum: number }>();
  for (const p of plans) {
    const cur = bySectorMap.get(p.sector) || { sector: p.sector, plans: 0, reports: 0, avgCompletion: 0, sum: 0 };
    cur.plans += 1;
    cur.sum += p.progressPct;
    bySectorMap.set(p.sector, cur);
  }
  for (const r of reports) {
    const cur = bySectorMap.get(r.sector) || { sector: r.sector, plans: 0, reports: 0, avgCompletion: 0, sum: 0 };
    cur.reports += 1;
    cur.sum += r.completionPct;
    bySectorMap.set(r.sector, cur);
  }
  const bySector = Array.from(bySectorMap.values())
    .map((s) => ({
      sector: s.sector,
      plans: s.plans,
      reports: s.reports,
      avgCompletion: Math.round(s.sum / Math.max(1, s.plans + s.reports)),
    }))
    .sort((a, b) => b.reports + b.plans - (a.reports + a.plans));

  res.json({
    summary: {
      totalPlans: plans.length,
      completedPlans: plans.filter((p) => p.status === 'completed').length,
      delayedPlans: plans.filter((p) => p.status === 'delayed').length,
      avgPlanProgress,
      totalReports: reports.length,
      submittedReports: reports.filter((r) => r.status === 'submitted').length,
      approvedReports: reports.filter((r) => r.status === 'approved').length,
      avgReportCompletion,
      totalEvaluations: evaluations.length,
      avgEvalScore,
      totalWarnings: warnings.length,
      unacknowledgedWarnings: warnings.filter((w) => !w.acknowledgedByEmployee).length,
      activeRadarIncidents: st.radarIncidents.filter((i) => i.status !== 'resolved').length,
      liveConferences: st.conferences.filter((c) => c.status === 'live').length,
    },
    bySector,
  });
});

/* ------------------------------------------------------------------
 * 3. Supervisor Remote Evaluations & Warning Letters
 * ------------------------------------------------------------------ */
operationsRadarRouter.get('/supervisor-evaluations', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const st = ensureState(db);
  const role = req.user?.role || '';
  const evaluations = SUPERVISOR_ROLES.has(role)
    ? st.supervisorEvaluations
    : st.supervisorEvaluations.filter(
        (e) => e.employeeAccountId === req.user?.sub || e.employeeName === req.user?.name,
      );
  res.json({ evaluations });
});

operationsRadarRouter.post('/supervisor-evaluations', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  if (!SUPERVISOR_ROLES.has(session.role)) {
    res.status(403).json({ error: 'Only supervisors or administrators can submit staff evaluations.' });
    return;
  }
  const employeeName = cleanText(req.body?.employeeName, 140);
  if (!employeeName) {
    res.status(400).json({ error: 'Employee name is required.' });
    return;
  }
  const qualityScore = clampScore(req.body?.qualityScore, 80);
  const speedScore = clampScore(req.body?.speedScore, 80);
  const attendanceScore = clampScore(req.body?.attendanceScore, 80);
  const accountabilityScore = clampScore(req.body?.accountabilityScore, 80);
  const overallScore = Math.round((qualityScore + speedScore + attendanceScore + accountabilityScore) / 4);

  const evaluation: SupervisorEvaluationRecord = {
    id: makeId('evl'),
    employeeAccountId: cleanText(req.body?.employeeAccountId, 80) || undefined,
    employeeName,
    employeeIdCode: cleanText(req.body?.employeeIdCode, 60) || undefined,
    employeeRole: cleanText(req.body?.employeeRole, 60) || 'staff',
    sector: cleanText(req.body?.sector, 80) || 'Education & UEMS X',
    department: cleanText(req.body?.department, 80) || 'Operations',
    periodLabel: cleanText(req.body?.periodLabel, 60) || new Date().toISOString().slice(0, 7),
    qualityScore,
    speedScore,
    attendanceScore,
    accountabilityScore,
    overallScore,
    rating: computeRating(overallScore),
    strengths: cleanText(req.body?.strengths, 600) || 'Consistent contribution',
    gaps: cleanText(req.body?.gaps, 600) || 'None reported',
    recommendation: cleanText(req.body?.recommendation, 600) || 'Maintain performance standard',
    evaluatorAccountId: session.sub,
    evaluatorName: session.name,
    evaluatorRole: session.role,
    createdAt: new Date().toISOString(),
  };

  const db = readDb();
  const st = ensureState(db);
  st.supervisorEvaluations = [evaluation, ...st.supervisorEvaluations].slice(0, 1000);
  pushNotification(
    db,
    'national_admin',
    `Remote Evaluation Logged: ${employeeName}`,
    `Supervisor ${session.name} scored ${employeeName} ${overallScore}/100 (${evaluation.rating.replace(/_/g, ' ')}).`,
    session.schoolId || 'sch-001',
  );
  writeDb(db);
  broadcastGlobalEvent({ type: 'evaluation:created', evaluation });
  res.status(201).json({ evaluation });
});

operationsRadarRouter.get('/staff-warnings', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const st = ensureState(db);
  const role = req.user?.role || '';
  const warnings = SUPERVISOR_ROLES.has(role)
    ? st.staffWarnings
    : st.staffWarnings.filter(
        (w) => w.employeeAccountId === req.user?.sub || w.employeeName === req.user?.name,
      );
  res.json({ warnings });
});

operationsRadarRouter.post('/staff-warnings', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  if (!SUPERVISOR_ROLES.has(session.role)) {
    res.status(403).json({ error: 'Only authorized supervisors or administrators can issue official warning letters.' });
    return;
  }
  const employeeName = cleanText(req.body?.employeeName, 140);
  const subject = cleanText(req.body?.subject, 180);
  const reason = cleanText(req.body?.reason, 1200);
  if (!employeeName || !reason) {
    res.status(400).json({ error: 'Employee name and reason for caution/warning are required.' });
    return;
  }

  const now = new Date().toISOString();
  const levelRaw = cleanText(req.body?.level, 30) as WarningLevel;
  const level: WarningLevel = VALID_WARNING_LEVELS.has(levelRaw) ? levelRaw : 'first_written';
  const referenceNumber = `WRN-${now.slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const verificationHash = sha256Hex(`${referenceNumber}|${employeeName}|${level}|${reason}|${session.sub}|${now}`);

  const warning: StaffWarningLetter = {
    id: makeId('wrn'),
    referenceNumber,
    employeeAccountId: cleanText(req.body?.employeeAccountId, 80) || undefined,
    employeeName,
    employeeIdCode: cleanText(req.body?.employeeIdCode, 60) || undefined,
    employeeRole: cleanText(req.body?.employeeRole, 60) || 'staff',
    sector: cleanText(req.body?.sector, 80) || 'Education & UEMS X',
    department: cleanText(req.body?.department, 80) || 'Operations',
    level,
    subject: subject || `Official ${level.replace(/_/g, ' ').toUpperCase()} — Performance & Conduct Notice`,
    reason,
    negligenceEvidence: cleanText(req.body?.negligenceEvidence, 1000) || 'Logged by supervisor review',
    correctiveActionRequired: cleanText(req.body?.correctiveActionRequired, 800) || 'Demonstrate measurable improvement immediately.',
    deadlineDate: cleanText(req.body?.deadlineDate, 30) || now.slice(0, 10),
    issuedByAccountId: session.sub,
    issuedByName: session.name,
    issuedByRole: session.role,
    issuedAt: now,
    verificationHash,
    acknowledgedByEmployee: false,
  };

  const db = readDb();
  const st = ensureState(db);
  st.staffWarnings = [warning, ...st.staffWarnings].slice(0, 1000);
  pushNotification(
    db,
    'national_admin',
    `Official Warning ${referenceNumber} Issued`,
    `${session.name} issued ${level.replace(/_/g, ' ')} to ${employeeName}: ${warning.subject}`,
    session.schoolId || 'sch-001',
  );
  writeDb(db);
  broadcastGlobalEvent({ type: 'warning:issued', warning });
  res.status(201).json({ warning });
});

operationsRadarRouter.post('/staff-warnings/:id/acknowledge', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const st = ensureState(db);
  const idx = st.staffWarnings.findIndex((w) => w.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Warning letter not found.' });
    return;
  }
  st.staffWarnings[idx] = {
    ...st.staffWarnings[idx],
    acknowledgedByEmployee: true,
    acknowledgedAt: new Date().toISOString(),
    employeeResponse: cleanText(req.body?.employeeResponse, 600) || 'Acknowledged receipt.',
  };
  writeDb(db);
  res.json({ warning: st.staffWarnings[idx] });
});

/* ------------------------------------------------------------------
 * 4. RADAR: Auto-Search Directory + Disturbance Capture & Escalation
 * ------------------------------------------------------------------ */
operationsRadarRouter.get('/radar/search', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const q = cleanText(req.query.q, 80).toLowerCase();
  const matches: RadarDirectoryMatch[] = [];

  for (const stu of db.students || []) {
    const hay = `${stu.fullName} ${stu.studentCode} ${stu.gradeLevel} ${stu.section} ${stu.guardianName || ''}`.toLowerCase();
    if (!q || hay.includes(q)) {
      matches.push({
        personType: 'student',
        personId: stu.id,
        fullName: stu.fullName,
        idCode: stu.studentCode,
        photoDataUrl: stu.photoDataUrl,
        subtitle: `Grade ${stu.gradeLevel}-${stu.section} · ${stu.academicYear}`,
        departmentOrGrade: `Grade ${stu.gradeLevel}-${stu.section}`,
        schoolId: stu.schoolId,
      });
    }
    if (matches.length >= 25) break;
  }

  for (const tch of db.teachers || []) {
    if (matches.length >= 40) break;
    const hay = `${tch.fullName} ${tch.staffCode} ${tch.department} ${tch.email}`.toLowerCase();
    if (!q || hay.includes(q)) {
      matches.push({
        personType: 'staff',
        personId: tch.id,
        fullName: tch.fullName,
        idCode: tch.staffCode,
        subtitle: `Teacher · ${tch.department}`,
        departmentOrGrade: tch.department,
        schoolId: tch.schoolId,
      });
    }
  }

  for (const acc of db.userAccounts || []) {
    if (matches.length >= 50) break;
    const hay = `${acc.fullName} ${acc.username} ${acc.email} ${acc.role}`.toLowerCase();
    if (matches.some((m) => m.personId === acc.id || m.fullName.toLowerCase() === acc.fullName.toLowerCase())) continue;
    if (!q || hay.includes(q)) {
      matches.push({
        personType: acc.role === 'student' ? 'student' : 'staff',
        personId: acc.id,
        fullName: acc.fullName,
        idCode: acc.username.toUpperCase(),
        subtitle: `${acc.role.replace(/_/g, ' ')} · ${acc.email}`,
        departmentOrGrade: acc.role.replace(/_/g, ' '),
        schoolId: acc.schoolId,
      });
    }
  }

  res.json({ matches });
});

operationsRadarRouter.get('/radar/incidents', authenticate, (_req, res) => {
  const db = readDb();
  const st = ensureState(db);
  const incidents = st.radarIncidents;

  const repeatMap = new Map<string, { key: string; fullName: string; idCode: string; personType: RadarPersonType; photoDataUrl?: string; count: number; highestSeverity: RadarSeverity }>();
  const rank: Record<RadarSeverity, number> = { low: 1, medium: 2, high: 3, critical: 4 };
  const zoneMap = new Map<string, number>();

  for (const inc of incidents) {
    const key = inc.idCode || inc.fullName.toLowerCase();
    const cur = repeatMap.get(key) || {
      key,
      fullName: inc.fullName,
      idCode: inc.idCode,
      personType: inc.personType,
      photoDataUrl: inc.photoDataUrl,
      count: 0,
      highestSeverity: inc.severity,
    };
    cur.count += 1;
    if (!cur.photoDataUrl && inc.photoDataUrl) cur.photoDataUrl = inc.photoDataUrl;
    if (rank[inc.severity] > rank[cur.highestSeverity]) cur.highestSeverity = inc.severity;
    repeatMap.set(key, cur);

    const loc = inc.location || 'General';
    zoneMap.set(loc, (zoneMap.get(loc) || 0) + 1);
  }

  const repeatOffenders = Array.from(repeatMap.values()).sort((a, b) => b.count - a.count).slice(0, 12);
  const hotZones = Array.from(zoneMap.entries())
    .map(([location, count]) => ({ location, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  res.json({
    incidents,
    repeatOffenders,
    hotZones,
    summary: {
      total: incidents.length,
      active: incidents.filter((i) => i.status === 'active').length,
      escalated: incidents.filter((i) => i.status === 'escalated_admin' || i.status === 'behaviour_logged').length,
      critical: incidents.filter((i) => i.severity === 'critical' || i.severity === 'high').length,
      resolved: incidents.filter((i) => i.status === 'resolved').length,
    },
  });
});

operationsRadarRouter.post('/radar/incidents', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  const db = readDb();
  const st = ensureState(db);

  const personId = cleanText(req.body?.personId, 80);
  const inputType = cleanText(req.body?.personType, 20) as RadarPersonType;
  let personType: RadarPersonType = VALID_PERSON_TYPES.has(inputType) ? inputType : 'student';
  let fullName = cleanText(req.body?.fullName, 140);
  let idCode = cleanText(req.body?.idCode, 60);
  let photoDataUrl = cleanDataUrl(req.body?.photoDataUrl);
  let departmentOrGrade = cleanText(req.body?.departmentOrGrade, 80);
  let schoolId = cleanText(req.body?.schoolId, 60) || session.schoolId || 'sch-001';

  // Auto-resolve canonical identity + photo from database when matched by ID or personId
  const stuMatch = (db.students || []).find(
    (s) =>
      (personId && s.id === personId) ||
      (idCode && s.studentCode.toLowerCase() === idCode.toLowerCase()),
  );
  if (stuMatch) {
    personType = 'student';
    fullName = stuMatch.fullName;
    idCode = stuMatch.studentCode;
    photoDataUrl = stuMatch.photoDataUrl || photoDataUrl;
    departmentOrGrade = `Grade ${stuMatch.gradeLevel}-${stuMatch.section}`;
    schoolId = stuMatch.schoolId;
  } else {
    const tchMatch = (db.teachers || []).find(
      (t) =>
        (personId && t.id === personId) ||
        (idCode && t.staffCode.toLowerCase() === idCode.toLowerCase()),
    );
    if (tchMatch) {
      personType = 'staff';
      fullName = tchMatch.fullName;
      idCode = tchMatch.staffCode;
      departmentOrGrade = tchMatch.department;
      schoolId = tchMatch.schoolId;
    }
  }

  if (!fullName) {
    fullName = idCode ? `ID ${idCode}` : 'Unidentified Person';
  }
  if (!idCode) {
    idCode = `RAD-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  }

  const sevRaw = cleanText(req.body?.severity, 20) as RadarSeverity;
  const severity: RadarSeverity = VALID_RADAR_SEVERITIES.has(sevRaw) ? sevRaw : 'medium';
  const now = new Date().toISOString();
  const incidentNumber = `RDR-${now.slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const description = cleanText(req.body?.description, 1200) || 'Disturbance logged automatically via Radar Watch.';
  const evidenceSnapshotDataUrl = cleanDataUrl(req.body?.evidenceSnapshotDataUrl);

  const incident: RadarIncidentRecord = {
    id: makeId('rdr'),
    incidentNumber,
    personType,
    personId: stuMatch?.id || personId || undefined,
    fullName,
    idCode,
    photoDataUrl,
    evidenceSnapshotDataUrl,
    departmentOrGrade: departmentOrGrade || personType.toUpperCase(),
    schoolId,
    location: cleanText(req.body?.location, 120) || 'Campus / Main Hall',
    disturbanceType: cleanText(req.body?.disturbanceType, 100) || 'Classroom / Campus Disturbance',
    severity,
    description,
    status: 'active',
    reportedByAccountId: session.sub,
    reportedByName: session.name,
    reportedByRole: session.role,
    escalatedTargets: ['national_admin'],
    verificationHash: sha256Hex(`${incidentNumber}|${fullName}|${idCode}|${severity}|${now}`),
    createdAt: now,
    updatedAt: now,
  };

  st.radarIncidents = [incident, ...st.radarIncidents].slice(0, 1500);
  pushNotification(
    db,
    'national_admin',
    `RADAR ${severity.toUpperCase()}: ${fullName} (${idCode})`,
    `${incident.disturbanceType} at ${incident.location} — logged by ${session.name}.`,
    schoolId,
    stuMatch?.id,
  );
  pushNotification(
    db,
    'school_admin',
    `RADAR Alert: ${fullName}`,
    `ID: ${idCode} · ${incident.location} · ${description.slice(0, 140)}`,
    schoolId,
    stuMatch?.id,
  );
  writeDb(db);
  broadcastGlobalEvent({ type: 'radar:incident', incident });
  res.status(201).json({ incident });
});

operationsRadarRouter.post('/radar/incidents/:id/escalate', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  const db = readDb();
  const st = ensureState(db);
  const idx = st.radarIncidents.findIndex((i) => i.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Radar incident not found.' });
    return;
  }
  const inc = st.radarIncidents[idx];
  const action = cleanText(req.body?.action, 40);
  const note = cleanText(req.body?.note, 500);
  const now = new Date().toISOString();
  const targets = new Set(inc.escalatedTargets);

  if (action === 'resolve') {
    inc.status = 'resolved';
    inc.resolutionNote = note || `Resolved by ${session.name}`;
  } else if (action === 'parent_call') {
    targets.add('parent_guardian');
    inc.status = 'escalated_admin';
    pushNotification(
      db,
      'parent',
      `Urgent Behaviour Alert: ${inc.fullName}`,
      `Please contact school administration regarding ${inc.disturbanceType} at ${inc.location} (${inc.incidentNumber}).`,
      inc.schoolId || 'sch-001',
      inc.personId,
    );
  } else {
    targets.add('admin_review');
    inc.status = 'escalated_admin';
    pushNotification(
      db,
      'national_admin',
      `Escalated RADAR Incident ${inc.incidentNumber}`,
      `${inc.fullName} (${inc.idCode}) escalated by ${session.name}${note ? `: ${note}` : ''}.`,
      inc.schoolId || 'sch-001',
      inc.personId,
    );
  }

  inc.escalatedTargets = Array.from(targets);
  inc.updatedAt = now;
  writeDb(db);
  broadcastGlobalEvent({ type: 'radar:updated', incident: inc });
  res.json({ incident: inc });
});

/* ------------------------------------------------------------------
 * 5. Global Multi-Level Conferences (Parent / Office / Institution / Country)
 * ------------------------------------------------------------------ */
operationsRadarRouter.get('/conferences', authenticate, (_req, res) => {
  const db = readDb();
  const st = ensureState(db);
  res.json({ conferences: st.conferences });
});

operationsRadarRouter.post('/conferences', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  const title = cleanText(req.body?.title, 180);
  if (!title) {
    res.status(400).json({ error: 'Conference title is required.' });
    return;
  }
  const scopeRaw = cleanText(req.body?.scope, 40) as ConferenceScope;
  const scope: ConferenceScope = VALID_CONF_SCOPES.has(scopeRaw) ? scopeRaw : 'office_to_office';
  const now = new Date().toISOString();
  const joinCode = `CONF-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const db = readDb();
  const st = ensureState(db);

  // Create linked CallX group so Voice/Video/Chat work seamlessly over existing WS + WebRTC
  const groupId = makeId('grp');
  const partnerOrgs = cleanStringList(req.body?.partnerOrganizations, 15, 120);
  const partnerCountries = cleanStringList(req.body?.partnerCountries, 20, 80);
  const allAccounts = (db.userAccounts || []).slice(0, 12).map((a) => a.id);
  const memberAccountIds = Array.from(new Set([session.sub, ...allAccounts]));

  db.callxGroups = [
    {
      id: groupId,
      name: `[${scope.replace(/_/g, ' ').toUpperCase()}] ${title}`,
      region: partnerCountries[0] || cleanText(req.body?.hostCountry, 60) || 'Ethiopia',
      creatorAccountId: session.sub,
      memberAccountIds,
      createdAt: now,
    },
    ...(db.callxGroups || []),
  ];

  const conference: ConferenceRoomRecord = {
    id: makeId('cnf'),
    joinCode,
    scope,
    title,
    hostName: session.name,
    hostOrganization: cleanText(req.body?.hostOrganization, 120) || 'ESN-X Central Command',
    hostCountry: cleanText(req.body?.hostCountry, 80) || 'Ethiopia',
    partnerOrganizations: partnerOrgs,
    partnerCountries,
    agenda: cleanText(req.body?.agenda, 1000) || 'Cross-institution coordination & strategic dialogue.',
    status: req.body?.startImmediately ? 'live' : 'scheduled',
    linkedGroupId: groupId,
    createdByAccountId: session.sub,
    scheduledFor: cleanText(req.body?.scheduledFor, 40) || now,
    notes: [],
    createdAt: now,
    updatedAt: now,
  };

  st.conferences = [conference, ...st.conferences].slice(0, 500);
  pushNotification(
    db,
    'national_admin',
    `Conference Ready: ${title}`,
    `${scope.replace(/_/g, ' ')} · Join Code: ${joinCode} · Host: ${session.name}`,
    session.schoolId || 'sch-001',
  );
  writeDb(db);
  broadcastGlobalEvent({ type: 'conference:created', conference });
  res.status(201).json({ conference });
});

operationsRadarRouter.patch('/conferences/:id/status', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const st = ensureState(db);
  const idx = st.conferences.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Conference room not found.' });
    return;
  }
  const next = cleanText(req.body?.status, 20);
  if (next === 'scheduled' || next === 'live' || next === 'ended') {
    st.conferences[idx].status = next;
    st.conferences[idx].updatedAt = new Date().toISOString();
    writeDb(db);
    broadcastGlobalEvent({ type: 'conference:updated', conference: st.conferences[idx] });
  }
  res.json({ conference: st.conferences[idx] });
});

operationsRadarRouter.post('/conferences/:id/notes', authenticate, (req: AuthRequest, res) => {
  const session = req.user!;
  const text = cleanText(req.body?.text, 800);
  if (!text) {
    res.status(400).json({ error: 'Note text is required.' });
    return;
  }
  const db = readDb();
  const st = ensureState(db);
  const idx = st.conferences.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Conference room not found.' });
    return;
  }
  const note = {
    id: makeId('cn'),
    authorName: session.name,
    authorRole: session.role,
    text,
    createdAt: new Date().toISOString(),
  };
  st.conferences[idx].notes = [...st.conferences[idx].notes, note].slice(-200);
  st.conferences[idx].updatedAt = note.createdAt;
  writeDb(db);
  broadcastGlobalEvent({ type: 'conference:note', conferenceId: req.params.id, note });
  res.status(201).json({ note, conference: st.conferences[idx] });
});
