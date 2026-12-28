import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { makeId, readDb, sha256Hex, writeDb, type PersistedDatabase } from '../db.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import type {
  CurriculumUnitItem,
  EduAssignmentRecord,
  EduAssignmentSubmission,
  EduExamAttemptRecord,
  EduExamSessionRecord,
  EduLanguageCode,
  EduLevelCode,
  EduOpportunityRecord,
  EduQuestionItem,
  EduSupportRequest,
  EducationLearnerProfile,
  EducationLevelItem,
  FeatureRegistryEntry,
  LearningMaterialItem,
  LearningProgressRecord,
  LessonPlanRecord,
  ParentStudentLink,
  SmartEducationXState,
} from '../../../src/types/smartEducationV12.ts';

export const smartEducationV12Router = express.Router();

const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'edu-v12-write' });
const aiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25, keyPrefix: 'edu-v12-ai' });

const EDUCATOR_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'teacher',
  'exam_officer',
  'university_admin',
] as const;

const ADMIN_ROLES = new Set<string>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
]);

const TEACHER_OR_ADMIN = new Set<string>([...EDUCATOR_ROLES]);

export const EDUCATION_LEVELS_CATALOG: EducationLevelItem[] = [
  {
    code: 'primary',
    labelEn: 'Primary School (Grades 1–8)',
    labelOm: 'Mana Barumsaa Sadarkaa 1ffaa (Kutaa 1–8)',
    labelAm: 'የመጀመሪያ ደረጃ ትምህርት (1–8)',
    grades: ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8'],
  },
  {
    code: 'secondary',
    labelEn: 'Secondary School (Grades 9–12)',
    labelOm: 'Mana Barumsaa Sadarkaa 2ffaa (Kutaa 9–12)',
    labelAm: 'የሁለተኛ ደረጃ ትምህርት (9–12)',
    grades: ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'],
  },
  {
    code: 'tvet',
    labelEn: 'TVET (Levels I–V)',
    labelOm: 'Leenjii Teeknikaa fi Ogummaa (TVET I–V)',
    labelAm: 'ቴክኒክና ሙያ ትምህርት (TVET I–V)',
    grades: ['TVET Level I', 'TVET Level II', 'TVET Level III', 'TVET Level IV', 'TVET Level V'],
  },
  {
    code: 'college',
    labelEn: 'College Diploma',
    labelOm: 'Dippiloomaa Kolleejjii',
    labelAm: 'ኮሌጅ ዲፕሎማ',
    grades: ['College Year 1', 'College Year 2', 'College Year 3'],
  },
  {
    code: 'university',
    labelEn: 'University (Bachelor / Master / PhD)',
    labelOm: 'Yuunivarsiitii (Digrii / Maastarsii / PhD)',
    labelAm: 'ዩኒቨርሲቲ (ዲግሪ / ማስተርስ / PhD)',
    grades: ['Year 1', 'Year 2', 'Year 3', 'Year 4', "Master's", 'PhD'],
  },
];

const DEFAULT_FEATURE_REGISTRY: Omit<FeatureRegistryEntry, 'updatedAt'>[] = [
  { id: 'fr-12-student', versionTag: 'v12.0', featureKey: 'student_learning_dashboard', title: 'National Smart Student Learning X (progress, low-data, offline)', status: 'IMPLEMENTED', evidenceNote: 'API /edu-v12/profile, /edu-v12/progress & Education X UI connected.' },
  { id: 'fr-12-ai-tutor', versionTag: 'v12.0', featureKey: 'ai_personal_teacher', title: 'AI Personal Teacher X (grounded tutoring & hint-first mode)', status: 'IMPLEMENTED', evidenceNote: 'Uses Gemini (gemini-helium) when GEMINI_API_KEY is configured; deterministic study scaffold otherwise.' },
  { id: 'fr-12-ai-ta', versionTag: 'v12.0', featureKey: 'ai_teacher_assistant', title: 'AI Teacher Assistant X (lesson plans, worksheets, teacher approval gate)', status: 'IMPLEMENTED', evidenceNote: 'Draft -> edit -> approved_for_distribution workflow verified.' },
  { id: 'fr-12-library', versionTag: 'v12.0', featureKey: 'national_digital_library', title: 'National Digital Library X (licensing & copyright distribution gate)', status: 'IMPLEMENTED', evidenceNote: 'Blocks distribution of restricted_do_not_distribute materials.' },
  { id: 'fr-12-exam', versionTag: 'v12.0', featureKey: 'smart_examination_assessment', title: 'Smart Examination & Assessment X (auto-grading + answer-release lock)', status: 'IMPLEMENTED', evidenceNote: 'Objective auto-grading + teacher subjective grading; answers hidden until authorized release.' },
  { id: 'fr-12-school', versionTag: 'v12.0', featureKey: 'smart_school_management_bridge', title: 'Smart School Management X (reuses existing UEMS X core modules)', status: 'IMPLEMENTED', evidenceNote: 'Bridges live UEMS X students, teachers, academics, examinations, attendance, and certificates.' },
  { id: 'fr-12-parent', versionTag: 'v12.0', featureKey: 'parent_student_support_portal', title: 'Parent & Student Support X (consent-verified links & support desk)', status: 'IMPLEMENTED', evidenceNote: 'Requires consent verification before authorized parent record access.' },
  { id: 'fr-12-multilang', versionTag: 'v12.0', featureKey: 'multilingual_education_engine', title: 'Multilingual Education Engine X (OM, AM, EN + extensible)', status: 'IMPLEMENTED', evidenceNote: 'Reuses ESN-X i18n engine; official documents are never auto-marked verified translations.' },
  { id: 'fr-12-offline', versionTag: 'v12.0', featureKey: 'offline_low_connectivity_education', title: 'Offline & Low-Connectivity Education X (sync + conflict status)', status: 'IMPLEMENTED', evidenceNote: 'Workbox caching + localStorage offline queue distinguishing synced vs pending_sync.' },
  { id: 'fr-12-opp', versionTag: 'v12.0', featureKey: 'smart_education_opportunities', title: 'Smart Education Opportunity X (verified vs unverified badges)', status: 'IMPLEMENTED', evidenceNote: 'Zero fabricated scholarships or positions.' },
  { id: 'fr-12-intel', versionTag: 'v12.0', featureKey: 'national_education_intelligence', title: 'National Education Intelligence Dashboard X (anonymized aggregates)', status: 'IMPLEMENTED', evidenceNote: 'Aggregated directly from existing UEMS X + v12 records; zero public student PII.' },
  { id: 'fr-12-ext-moe', versionTag: 'v12.0', featureKey: 'official_moe_exam_integration', title: 'Official Ministry of Education / National Exam API Integration', status: 'BLOCKED_EXTERNAL_DEPENDENCY', evidenceNote: 'Awaiting official institutional API credentials & written authorization.', externalDependency: 'Ministry of Education / EAES API credentials' },
  { id: 'fr-12-ext-textbook', versionTag: 'v12.0', featureKey: 'licensed_national_textbook_catalog', title: 'Authorized Licensed National Textbook Repository (PDF/Media)', status: 'BLOCKED_EXTERNAL_DEPENDENCY', evidenceNote: 'Requires copyright license authorization before distributing official textbook files.', externalDependency: 'Publisher / MoE licensing agreement' },
  { id: 'fr-13-radar', versionTag: 'v13.0', featureKey: 'ethio_smart_radar_x', title: 'Ethio Smart Radar X (consent-gated speech & meeting intelligence)', status: 'IMPLEMENTED', evidenceNote: 'Manual start/pause/stop, encrypted transcript storage, 10-category classification, deletion controls.' },
  { id: 'fr-13-ext-stt', versionTag: 'v13.0', featureKey: 'cloud_multilingual_stt_streaming', title: 'High-Accuracy Afaan Oromoo / Amharic Streaming Speech-to-Text', status: 'BLOCKED_EXTERNAL_DEPENDENCY', evidenceNote: 'Browser Web Speech / Gemini transcribe available when configured; dedicated Ethiopian-language ASR SLA requires external provider.', externalDependency: 'GEMINI_API_KEY or licensed Afaan Oromoo/Amharic ASR service' },
];

function nowIso(): string {
  return new Date().toISOString();
}

function clean(val: unknown, max = 300): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function cleanList(val: unknown, maxItems = 12, maxLen = 160): string[] {
  const arr = Array.isArray(val) ? val : typeof val === 'string' ? val.split(/\n|,/) : [];
  return arr
    .map((x) => clean(String(x), maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
}

function ensureState(db: PersistedDatabase): SmartEducationXState {
  if (!db.smartEducationXState) {
    db.smartEducationXState = {
      profiles: [],
      curriculumUnits: [],
      materials: [],
      lessonPlans: [],
      questions: [],
      examSessions: [],
      examAttempts: [],
      assignments: [],
      submissions: [],
      progress: [],
      parentLinks: [],
      supportRequests: [],
      opportunities: [],
      featureRegistry: DEFAULT_FEATURE_REGISTRY.map((f) => ({ ...f, updatedAt: nowIso() })),
      auditLogs: [],
    };
  }
  const s = db.smartEducationXState;
  if (!Array.isArray(s.profiles)) s.profiles = [];
  if (!Array.isArray(s.curriculumUnits)) s.curriculumUnits = [];
  if (!Array.isArray(s.materials)) s.materials = [];
  if (!Array.isArray(s.lessonPlans)) s.lessonPlans = [];
  if (!Array.isArray(s.questions)) s.questions = [];
  if (!Array.isArray(s.examSessions)) s.examSessions = [];
  if (!Array.isArray(s.examAttempts)) s.examAttempts = [];
  if (!Array.isArray(s.assignments)) s.assignments = [];
  if (!Array.isArray(s.submissions)) s.submissions = [];
  if (!Array.isArray(s.progress)) s.progress = [];
  if (!Array.isArray(s.parentLinks)) s.parentLinks = [];
  if (!Array.isArray(s.supportRequests)) s.supportRequests = [];
  if (!Array.isArray(s.opportunities)) s.opportunities = [];
  if (!Array.isArray(s.auditLogs)) s.auditLogs = [];
  if (!Array.isArray(s.featureRegistry) || s.featureRegistry.length === 0) {
    s.featureRegistry = DEFAULT_FEATURE_REGISTRY.map((f) => ({ ...f, updatedAt: nowIso() }));
  }
  return s;
}

function logEduAudit(
  s: SmartEducationXState,
  req: AuthRequest,
  action: string,
  entityType: string,
  details: string,
  entityId?: string,
) {
  s.auditLogs.unshift({
    id: makeId('edu-aud'),
    actorAccountId: req.user?.sub || 'system',
    actorRole: req.user?.role || 'system',
    action,
    entityType,
    entityId,
    details: details.slice(0, 320),
    createdAt: nowIso(),
  });
  if (s.auditLogs.length > 400) s.auditLogs.length = 400;
}

// ---------------------------------------------------------------------------
// PURE TESTABLE HELPERS
// ---------------------------------------------------------------------------
export function isDistributionAllowed(copyrightStatus: LearningMaterialItem['copyrightStatus']): boolean {
  return copyrightStatus !== 'restricted_do_not_distribute';
}

export function gradeObjectiveAnswers(
  questions: EduQuestionItem[],
  answers: Record<string, string>,
): { objectiveScore: number; objectiveMax: number; subjectiveMax: number; hasSubjective: boolean } {
  let objectiveScore = 0;
  let objectiveMax = 0;
  let subjectiveMax = 0;
  let hasSubjective = false;

  for (const q of questions) {
    const pts = Math.max(0, Number(q.points) || 0);
    if (q.questionType === 'mcq' || q.questionType === 'true_false') {
      objectiveMax += pts;
      const given = (answers[q.id] || '').trim().toLowerCase();
      const expected = (q.answerKey || '').trim().toLowerCase();
      if (given && expected && given === expected) {
        objectiveScore += pts;
      }
    } else {
      hasSubjective = true;
      subjectiveMax += pts;
    }
  }
  return {
    objectiveScore: Number(objectiveScore.toFixed(2)),
    objectiveMax: Number(objectiveMax.toFixed(2)),
    subjectiveMax: Number(subjectiveMax.toFixed(2)),
    hasSubjective,
  };
}

export function detectLearningGapsFromMarks(
  marks: Array<{ subjectName: string; score: number; maxScore: number }>,
): Array<{ subjectName: string; averagePct: number; recommendation: string }> {
  const buckets = new Map<string, { sumPct: number; count: number }>();
  for (const m of marks) {
    const max = Number(m.maxScore) || 0;
    if (max <= 0) continue;
    const pct = (Number(m.score) / max) * 100;
    const key = m.subjectName || 'General';
    const cur = buckets.get(key) || { sumPct: 0, count: 0 };
    cur.sumPct += pct;
    cur.count += 1;
    buckets.set(key, cur);
  }
  return Array.from(buckets.entries())
    .map(([subjectName, stats]) => {
      const avg = stats.sumPct / stats.count;
      return {
        subjectName,
        averagePct: Number(avg.toFixed(1)),
        recommendation:
          avg < 50
            ? `Urgent revision recommended in ${subjectName}: review foundational unit notes and practice with hint-first exercises.`
            : `Targeted review recommended in ${subjectName}: focus on missed assessment concepts before advancing.`,
      };
    })
    .filter((x) => x.averagePct < 65)
    .sort((a, b) => a.averagePct - b.averagePct);
}

export function buildNationalEducationIntelligence(db: PersistedDatabase) {
  const s = ensureState(db);
  const schoolsCount = Array.isArray(db.schools) ? db.schools.length : 0;
  const studentsCount = Array.isArray(db.students) ? db.students.length : 0;
  const teachersCount = Array.isArray(db.teachers) ? db.teachers.length : 0;
  const attendanceTotal = Array.isArray(db.attendance) ? db.attendance.length : 0;
  const attendancePresent = Array.isArray(db.attendance)
    ? db.attendance.filter((a) => a.status === 'Present' || a.status === 'Late').length
    : 0;
  const marksList = Array.isArray(db.marks) ? db.marks : [];

  const subjectPerfMap = new Map<string, { sumPct: number; count: number }>();
  for (const m of marksList) {
    const max = Number(m.maxScore) || 0;
    if (max <= 0) continue;
    const key = m.subjectName || 'General';
    const cur = subjectPerfMap.get(key) || { sumPct: 0, count: 0 };
    cur.sumPct += (Number(m.score) / max) * 100;
    cur.count += 1;
    subjectPerfMap.set(key, cur);
  }
  const subjectPerformance = Array.from(subjectPerfMap.entries()).map(([subjectName, v]) => ({
    subjectName,
    averagePct: Number((v.sumPct / v.count).toFixed(1)),
    recordsCount: v.count,
  }));

  const avgProgress =
    s.progress.length > 0
      ? Number((s.progress.reduce((acc, p) => acc + p.percentComplete, 0) / s.progress.length).toFixed(1))
      : null;

  return {
    updatedAt: nowIso(),
    privacyNotice: 'Aggregated & anonymized statistics only. Zero identifiable student records are published.',
    totals: {
      registeredSchools: schoolsCount,
      enrolledStudents: studentsCount,
      registeredTeachers: teachersCount,
      attendanceRatePct: attendanceTotal > 0 ? Number(((attendancePresent / attendanceTotal) * 100).toFixed(1)) : null,
      attendanceRecordsCount: attendanceTotal,
      averageLearningProgressPct: avgProgress,
      learningMaterialsCount: s.materials.filter((m) => isDistributionAllowed(m.copyrightStatus)).length,
      approvedLessonPlansCount: s.lessonPlans.filter((p) => p.approvalStatus === 'approved_for_distribution').length,
      examSessionsCount: s.examSessions.length,
      examAttemptsCount: s.examAttempts.length,
      openSupportRequestsCount: s.supportRequests.filter((r) => r.status !== 'resolved').length,
      verifiedOpportunitiesCount: s.opportunities.filter((o) => o.verificationStatus === 'verified_official').length,
      unverifiedOpportunitiesCount: s.opportunities.filter((o) => o.verificationStatus === 'user_submitted_unverified').length,
    },
    subjectPerformance,
    featureRegistrySummary: {
      total: s.featureRegistry.length,
      implemented: s.featureRegistry.filter((f) => f.status === 'IMPLEMENTED').length,
      passed: s.featureRegistry.filter((f) => f.status === 'PASSED').length,
      blockedExternal: s.featureRegistry.filter((f) => f.status === 'BLOCKED_EXTERNAL_DEPENDENCY').length,
    },
    aiEngineConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
  };
}

// ---------------------------------------------------------------------------
// PUBLIC / OFFLINE-CACHEABLE OVERVIEW
// ---------------------------------------------------------------------------
smartEducationV12Router.get('/edu-v12/public-overview', (_req, res) => {
  const db = readDb();
  const s = ensureState(db);
  res.json({
    updatedAt: nowIso(),
    educationLevels: EDUCATION_LEVELS_CATALOG,
    curriculumUnits: s.curriculumUnits,
    // Strict copyright protection: never distribute restricted materials
    libraryMaterials: s.materials
      .filter((m) => isDistributionAllowed(m.copyrightStatus))
      .slice(0, 100)
      .map((m) => ({ ...m, createdByAccountId: undefined })),
    opportunities: s.opportunities.slice(0, 60).map((o) => ({ ...o, createdByAccountId: undefined })),
    intelligence: buildNationalEducationIntelligence(db),
    featureRegistry: s.featureRegistry,
    honestyNotice:
      'All counts reflect real records stored in ESN-X. Copyrighted materials are blocked from distribution without authorization, and no scholarships or national exam APIs are fabricated.',
  });
});

// ---------------------------------------------------------------------------
// LEARNER PROFILE & ACCESSIBILITY / LOW-DATA PREFERENCES
// ---------------------------------------------------------------------------
smartEducationV12Router.get('/edu-v12/profile', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const existing = s.profiles.find((p) => p.accountId === req.user!.sub);
  const userProgress = s.progress.filter((p) => p.accountId === req.user!.sub);
  const marks = Array.isArray(db.marks) ? db.marks : [];
  // Only expose aggregate gap recommendations tied to authorized session role
  const gaps = TEACHER_OR_ADMIN.has(req.user!.role)
    ? detectLearningGapsFromMarks(marks)
    : [];
  res.json({
    profile: existing || {
      accountId: req.user!.sub,
      educationLevel: 'secondary',
      gradeLabel: 'Grade 9',
      preferredLanguage: 'om',
      accessibilityTextScale: 1,
      highContrast: false,
      lowDataMode: false,
      screenReaderHints: true,
      guardianConsentVerified: false,
      updatedAt: nowIso(),
    },
    progress: userProgress,
    learningGaps: gaps,
  });
});

smartEducationV12Router.put('/edu-v12/profile', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const allowedLevels: EduLevelCode[] = ['primary', 'secondary', 'tvet', 'college', 'university'];
  const level = allowedLevels.includes(req.body?.educationLevel) ? req.body.educationLevel : 'secondary';
  const lang = (['om', 'am', 'en', 'ti', 'so', 'other'].includes(req.body?.preferredLanguage)
    ? req.body.preferredLanguage
    : 'om') as EduLanguageCode;
  const textScale = Math.min(1.6, Math.max(0.85, Number(req.body?.accessibilityTextScale) || 1));

  const next: EducationLearnerProfile = {
    accountId: req.user!.sub,
    educationLevel: level,
    gradeLabel: clean(req.body?.gradeLabel, 40) || 'Grade 9',
    preferredLanguage: lang,
    accessibilityTextScale: Number(textScale.toFixed(2)),
    highContrast: Boolean(req.body?.highContrast),
    lowDataMode: Boolean(req.body?.lowDataMode),
    screenReaderHints: req.body?.screenReaderHints !== false,
    guardianConsentVerified: Boolean(req.body?.guardianConsentVerified),
    updatedAt: nowIso(),
  };

  const idx = s.profiles.findIndex((p) => p.accountId === req.user!.sub);
  if (idx >= 0) s.profiles[idx] = next;
  else s.profiles.push(next);

  logEduAudit(s, req, 'edu.profile_updated', 'education_profile', `Updated level=${level}, lang=${lang}`, req.user!.sub);
  writeDb(db);
  res.json({ profile: next });
});

// ---------------------------------------------------------------------------
// CURRICULUM & DIGITAL LIBRARY (WITH COPYRIGHT GATE)
// ---------------------------------------------------------------------------
smartEducationV12Router.post(
  '/edu-v12/curriculum',
  authenticate,
  allow(...EDUCATOR_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const title = clean(req.body?.title, 160);
    const gradeLabel = clean(req.body?.gradeLabel, 40);
    const subjectName = clean(req.body?.subjectName, 80);
    if (!title || !gradeLabel || !subjectName) {
      res.status(400).json({ error: 'Title, grade, and subject are required.' });
      return;
    }
    const unit: CurriculumUnitItem = {
      id: makeId('curr'),
      educationLevelCode: (clean(req.body?.educationLevelCode, 20) || 'secondary') as EduLevelCode,
      gradeLabel,
      subjectName,
      unitNumber: Math.max(1, Math.round(Number(req.body?.unitNumber) || 1)),
      title,
      chapters: [
        {
          id: makeId('chap'),
          chapterNumber: 1,
          title: clean(req.body?.firstChapterTitle, 140) || `${title} — Core Concepts`,
          learningObjectives: cleanList(req.body?.learningObjectives, 6, 180),
          estimatedMinutes: Math.max(10, Math.round(Number(req.body?.estimatedMinutes) || 40)),
          sourceReference: clean(req.body?.sourceReference, 180) || 'Teacher-supplied outline (unverified official source)',
        },
      ],
      sourceAuthority: clean(req.body?.sourceAuthority, 140) || 'Institution / Educator Entry',
      officialVerified: ADMIN_ROLES.has(req.user!.role) && Boolean(req.body?.officialVerified),
    };
    s.curriculumUnits.unshift(unit);
    logEduAudit(s, req, 'edu.curriculum_created', 'curriculum_unit', `${gradeLabel} ${subjectName}: ${title}`, unit.id);
    writeDb(db);
    res.status(201).json({ unit });
  },
);

smartEducationV12Router.post(
  '/edu-v12/materials',
  authenticate,
  allow(...EDUCATOR_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const title = clean(req.body?.title, 180);
    const contentExcerpt = clean(req.body?.contentExcerpt, 2400);
    const ownerOrPublisher = clean(req.body?.ownerOrPublisher, 140);
    const copyrightStatus = (clean(req.body?.copyrightStatus, 40) || 'institution_owned') as LearningMaterialItem['copyrightStatus'];
    if (!title || !contentExcerpt || !ownerOrPublisher) {
      res.status(400).json({ error: 'Title, content excerpt, and owner/publisher are required.' });
      return;
    }
    const allowedUrl = clean(req.body?.resourceUrl, 300);
    const safeUrl = allowedUrl && /^https?:\/\//i.test(allowedUrl) ? allowedUrl : undefined;

    const item: LearningMaterialItem = {
      id: makeId('mat'),
      title,
      materialType: (clean(req.body?.materialType, 30) || 'note') as LearningMaterialItem['materialType'],
      educationLevelCode: (clean(req.body?.educationLevelCode, 20) || 'secondary') as EduLevelCode,
      gradeLabel: clean(req.body?.gradeLabel, 40) || 'Grade 9',
      subjectName: clean(req.body?.subjectName, 80) || 'General',
      unitTitle: clean(req.body?.unitTitle, 120),
      chapterTitle: clean(req.body?.chapterTitle, 120),
      languageCode: (clean(req.body?.languageCode, 10) || 'en') as EduLanguageCode,
      academicYear: clean(req.body?.academicYear, 20) || new Date().getFullYear().toString(),
      contentExcerpt,
      resourceUrl: safeUrl,
      sizeKb: Math.max(1, Math.round(Number(req.body?.sizeKb) || Math.ceil(contentExcerpt.length / 1024))),
      lowDataAvailable: req.body?.lowDataAvailable !== false,
      offlineAllowed: isDistributionAllowed(copyrightStatus) && Boolean(req.body?.offlineAllowed),
      copyrightStatus,
      ownerOrPublisher,
      officialVerified: ADMIN_ROLES.has(req.user!.role) && Boolean(req.body?.officialVerified),
      createdByAccountId: req.user!.sub,
      createdAt: nowIso(),
    };
    s.materials.unshift(item);
    logEduAudit(
      s,
      req,
      'edu.material_added',
      'learning_material',
      `${title} (copyright=${copyrightStatus}, distrib=${isDistributionAllowed(copyrightStatus)})`,
      item.id,
    );
    writeDb(db);
    res.status(201).json({
      material: item,
      distributionBlocked: !isDistributionAllowed(copyrightStatus),
      note: isDistributionAllowed(copyrightStatus)
        ? 'Material saved and available in Digital Library X.'
        : 'Saved for metadata reference ONLY — distribution blocked due to restricted copyright status.',
    });
  },
);

// ---------------------------------------------------------------------------
// LEARNING PROGRESS & OFFLINE SYNC (WITH CONFLICT DETECTION)
// ---------------------------------------------------------------------------
smartEducationV12Router.post('/edu-v12/progress/sync', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 40) : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'Provide at least one progress item to sync.' });
    return;
  }
  const results: Array<{ id: string; resolution: 'applied' | 'merged' | 'conflict_needs_review' }> = [];

  for (const raw of items) {
    const id = clean(raw?.id, 80) || makeId('prog');
    const percent = Math.min(100, Math.max(0, Number(raw?.percentComplete) || 0));
    const minutes = Math.max(0, Math.round(Number(raw?.timeSpentMinutes) || 0));
    const clientUpdatedAt = clean(raw?.updatedAt, 40) || nowIso();

    const idx = s.progress.findIndex((p) => p.id === id && p.accountId === req.user!.sub);
    if (idx >= 0) {
      const serverItem = s.progress[idx];
      if (new Date(clientUpdatedAt).getTime() < new Date(serverItem.updatedAt).getTime() && percent < serverItem.percentComplete) {
        serverItem.syncState = 'conflict';
        results.push({ id, resolution: 'conflict_needs_review' });
        continue;
      }
      s.progress[idx] = {
        ...serverItem,
        percentComplete: Math.max(serverItem.percentComplete, percent),
        timeSpentMinutes: Math.max(serverItem.timeSpentMinutes, minutes),
        syncState: 'synced',
        updatedAt: nowIso(),
      };
      results.push({ id, resolution: 'merged' });
    } else {
      const rec: LearningProgressRecord = {
        id,
        accountId: req.user!.sub,
        materialId: clean(raw?.materialId, 80) || undefined,
        chapterId: clean(raw?.chapterId, 80) || undefined,
        subjectName: clean(raw?.subjectName, 80) || 'General',
        gradeLabel: clean(req.body?.gradeLabel || raw?.gradeLabel, 40) || 'Grade 9',
        percentComplete: percent,
        timeSpentMinutes: minutes,
        syncState: 'synced',
        updatedAt: nowIso(),
      };
      s.progress.unshift(rec);
      results.push({ id: rec.id, resolution: 'applied' });
    }
  }
  logEduAudit(s, req, 'edu.progress_synced', 'learning_progress', `Synced ${results.length} progress item(s)`);
  writeDb(db);
  res.json({ syncedCount: results.length, results, serverTime: nowIso() });
});

// ---------------------------------------------------------------------------
// AI PERSONAL TEACHER X (GROUNDED, HINT-FIRST, ZERO FABRICATION)
// ---------------------------------------------------------------------------
smartEducationV12Router.post('/edu-v12/ai-tutor', authenticate, aiLimiter, async (req: AuthRequest, res) => {
  const question = clean(req.body?.question, 1000);
  const gradeLabel = clean(req.body?.gradeLabel, 40) || 'Grade 9';
  const subjectName = clean(req.body?.subjectName, 80) || 'General Studies';
  const languageCode = (['om', 'am', 'en', 'ti'].includes(req.body?.languageCode) ? req.body.languageCode : 'en') as string;
  const hintFirst = req.body?.hintFirst !== false;
  const materialId = clean(req.body?.materialId, 80);

  if (!question || question.length < 4) {
    res.status(400).json({ error: 'Please enter a learning question (at least 4 characters).' });
    return;
  }

  const db = readDb();
  const s = ensureState(db);
  const sourceMaterial = materialId
    ? s.materials.find((m) => m.id === materialId && isDistributionAllowed(m.copyrightStatus))
    : undefined;

  const langLabel = languageCode === 'om' ? 'Afaan Oromoo' : languageCode === 'am' ? 'Amharic (አማርኛ)' : languageCode === 'ti' ? 'Tigrinya (ትግርኛ)' : 'English';
  const client = getGeminiClient();

  if (client) {
    try {
      const groundingBlock = sourceMaterial
        ? `\nSELECTED SOURCE MATERIAL (${sourceMaterial.title} — ${sourceMaterial.ownerOrPublisher}):\n${sourceMaterial.contentExcerpt}\nIMPORTANT: Ground your answer in this material first, and explicitly state anything that is NOT covered by this source.`
        : '\nNo official textbook excerpt selected; clearly state that the explanation is general educational guidance and should be verified against the student’s official curriculum textbook.';

      const instruction = [
        `You are AI Personal Teacher X inside ETHIOPIA SMART NATIONS X.`,
        `Respond clearly in ${langLabel} adapted for ${gradeLabel} (${subjectName}).`,
        hintFirst
          ? 'Start with a guiding HINT and one thinking question BEFORE giving the full step-by-step explanation.'
          : 'Explain step by step with worked examples and 2 practice questions.',
        'Never invent textbook content, official syllabus rules, exam results, or official national claims.',
      ].join(' ');

      const interaction = await client.interactions.create({
        model: 'gemini-helium',
        input: `Question: ${question}${groundingBlock}`,
        system_instruction: instruction,
        store: false,
      });

      const answer = (interaction as { output_text?: string }).output_text?.trim() || 'No explanation returned.';
      logEduAudit(s, req, 'edu.ai_tutor_query', 'ai_tutor', `${gradeLabel} ${subjectName} (grounded=${Boolean(sourceMaterial)})`);
      writeDb(db);
      res.json({
        mode: 'gemini_live',
        model: 'gemini-helium',
        groundedToMaterial: sourceMaterial ? { id: sourceMaterial.id, title: sourceMaterial.title } : null,
        hintFirst,
        answer,
        disclaimer: 'Educational guidance only — verify official syllabus requirements and exam prep with your teacher.',
      });
      return;
    } catch (err) {
      console.error('AI Personal Teacher X Gemini error:', err);
    }
  }

  // Honest deterministic fallback when GEMINI_API_KEY is missing/unavailable
  const answer = [
    `[Study Scaffold — Live AI key not configured on server]`,
    `Level: ${gradeLabel} · Subject: ${subjectName}`,
    sourceMaterial
      ? `Selected Source: "${sourceMaterial.title}" (${sourceMaterial.ownerOrPublisher})\nSource Excerpt: ${sourceMaterial.contentExcerpt.slice(0, 320)}...`
      : 'Source Status: No official textbook excerpt selected.',
    hintFirst
      ? `Hint 1: Break "${question}" into known terms, what is being asked, and which rule or formula connects them.\nThinking Question: Which key concept from your class notes applies first?`
      : `Step-by-step study checklist:\n1. Identify core definitions in "${question}".\n2. Write out the formula or principle from your class notebook.\n3. Solve one simple example first, then re-read the original question.\n4. Check your final answer with your teacher.`,
  ].join('\n\n');

  logEduAudit(s, req, 'edu.ai_tutor_scaffold', 'ai_tutor', `${gradeLabel} ${subjectName} (fallback_no_key)`);
  writeDb(db);
  res.json({
    mode: 'deterministic_scaffold_no_api_key',
    model: null,
    groundedToMaterial: sourceMaterial ? { id: sourceMaterial.id, title: sourceMaterial.title } : null,
    hintFirst,
    answer,
    disclaimer: 'Server GEMINI_API_KEY is not configured; returning a structured study scaffold instead of a live AI answer.',
  });
});

// ---------------------------------------------------------------------------
// AI TEACHER ASSISTANT X (LESSON PLANS + HUMAN APPROVAL WORKFLOW)
// ---------------------------------------------------------------------------
smartEducationV12Router.get(
  '/edu-v12/lesson-plans',
  authenticate,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const list = TEACHER_OR_ADMIN.has(req.user!.role)
      ? s.lessonPlans
      : s.lessonPlans.filter((p) => p.approvalStatus === 'approved_for_distribution');
    res.json({ lessonPlans: list });
  },
);

smartEducationV12Router.post(
  '/edu-v12/lesson-plans/generate',
  authenticate,
  allow(...EDUCATOR_ROLES),
  aiLimiter,
  async (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const unitOrTopic = clean(req.body?.unitOrTopic, 160);
    const subjectName = clean(req.body?.subjectName, 80);
    const gradeLabel = clean(req.body?.gradeLabel, 40) || 'Grade 9';
    const cadence = (['daily', 'weekly', 'semester'].includes(req.body?.cadence) ? req.body.cadence : 'daily') as LessonPlanRecord['cadence'];
    const languageCode = (['om', 'am', 'en', 'ti'].includes(req.body?.languageCode) ? req.body.languageCode : 'en') as EduLanguageCode;
    const durationMinutes = Math.min(300, Math.max(20, Math.round(Number(req.body?.durationMinutes) || 45)));

    if (!unitOrTopic || !subjectName) {
      res.status(400).json({ error: 'Subject and unit/topic are required.' });
      return;
    }

    let contentMarkdown = '';
    let aiModelUsed: string | undefined;
    const client = getGeminiClient();

    if (client) {
      try {
        const langName = languageCode === 'om' ? 'Afaan Oromoo' : languageCode === 'am' ? 'Amharic' : languageCode === 'ti' ? 'Tigrinya' : 'English';
        const interaction = await client.interactions.create({
          model: 'gemini-helium',
          input: `Create a ${cadence} lesson plan in ${langName} for ${gradeLabel} ${subjectName}, topic: "${unitOrTopic}", duration ${durationMinutes} minutes. Include: Objectives, Warm-Up, Teaching Notes, Classroom Activity, Worksheet Prompts (2 MCQ + 1 True/False + 1 Short Answer with Answer Key), and Homework. Mark as DRAFT FOR TEACHER REVIEW.`,
          system_instruction: 'You are AI Teacher Assistant X. Never claim official Ministry approval. Output clear, editable markdown for teachers.',
          store: false,
        });
        contentMarkdown = (interaction as { output_text?: string }).output_text?.trim() || '';
        if (contentMarkdown) aiModelUsed = 'gemini-helium';
      } catch (err) {
        console.error('AI Teacher Assistant Gemini error:', err);
      }
    }

    if (!contentMarkdown) {
      contentMarkdown = [
        `# ${cadence.toUpperCase()} Lesson Plan (DRAFT — Template, No Live AI Key)`,
        `**Grade:** ${gradeLabel} | **Subject:** ${subjectName} | **Topic:** ${unitOrTopic} | **Duration:** ${durationMinutes} min`,
        `## 1. Learning Objectives`,
        `- Define and explain core ideas of ${unitOrTopic}.`,
        `- Apply concepts to at least one practical problem.`,
        `## 2. Teaching Outline`,
        `- Warm-up (10%): Recall prior lesson and pose a guiding question.`,
        `- Direct Instruction (40%): Present key definitions and worked examples.`,
        `- Group Activity (30%): Pair discussion or whiteboard exercise.`,
        `- Formative Check & Homework (20%): 2 MCQs + 1 short-answer reflection.`,
        `## 3. Teacher Review Notice`,
        `Edit, align with your official curriculum textbook, and approve before distributing to students.`,
      ].join('\n');
    }

    const plan: LessonPlanRecord = {
      id: makeId('lp'),
      title: `${gradeLabel} ${subjectName} — ${unitOrTopic}`,
      cadence,
      educationLevelCode: (clean(req.body?.educationLevelCode, 20) || 'secondary') as EduLevelCode,
      gradeLabel,
      subjectName,
      unitOrTopic,
      languageCode,
      durationMinutes,
      objectives: cleanList(req.body?.objectives, 6, 160),
      contentMarkdown,
      worksheetsSummary: 'Includes formative check prompts (edit before release)',
      activitiesSummary: 'Guided pair/group classroom activity',
      homeworkSummary: 'Review notes & complete teacher-assigned exercises',
      aiGenerated: Boolean(aiModelUsed),
      aiModelUsed,
      approvalStatus: 'draft',
      createdByAccountId: req.user!.sub,
      createdByName: req.user!.name,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    s.lessonPlans.unshift(plan);
    logEduAudit(s, req, 'edu.lesson_plan_created', 'lesson_plan', `${plan.title} (${aiModelUsed || 'template'})`, plan.id);
    writeDb(db);
    res.status(201).json({ lessonPlan: plan });
  },
);

smartEducationV12Router.patch(
  '/edu-v12/lesson-plans/:id',
  authenticate,
  allow(...EDUCATOR_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const plan = s.lessonPlans.find((p) => p.id === req.params.id);
    if (!plan) {
      res.status(404).json({ error: 'Lesson plan not found.' });
      return;
    }
    if (typeof req.body?.contentMarkdown === 'string') {
      plan.contentMarkdown = req.body.contentMarkdown.slice(0, 12000);
      if (plan.approvalStatus === 'draft') plan.approvalStatus = 'edited';
    }
    if (req.body?.approve === true) {
      plan.approvalStatus = 'approved_for_distribution';
      plan.approvedByName = req.user!.name;
      plan.approvedAt = nowIso();
    }
    plan.updatedAt = nowIso();
    logEduAudit(s, req, 'edu.lesson_plan_updated', 'lesson_plan', `status=${plan.approvalStatus}`, plan.id);
    writeDb(db);
    res.json({ lessonPlan: plan });
  },
);

// ---------------------------------------------------------------------------
// SMART EXAMINATION & ASSESSMENT X (AUTO-GRADING + ANSWER LOCK)
// ---------------------------------------------------------------------------
smartEducationV12Router.get('/edu-v12/exams', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const isEducator = TEACHER_OR_ADMIN.has(req.user!.role);

  const sessions = s.examSessions.map((ses) => {
    const showAnswers = isEducator || ses.answersReleased;
    const questions = ses.questionIds
      .map((qid) => s.questions.find((q) => q.id === qid))
      .filter((q): q is EduQuestionItem => Boolean(q))
      .map((q) => ({
        ...q,
        answerKey: showAnswers ? q.answerKey : '[HIDDEN UNTIL AUTHORIZED RELEASE]',
        explanation: showAnswers ? q.explanation : '',
      }));
    return { ...ses, questions };
  });

  const attempts = isEducator
    ? s.examAttempts
    : s.examAttempts.filter((a) => a.studentAccountId === req.user!.sub);

  res.json({
    questions: isEducator ? s.questions : [],
    sessions,
    attempts,
  });
});

smartEducationV12Router.post(
  '/edu-v12/questions',
  authenticate,
  allow(...EDUCATOR_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const prompt = clean(req.body?.prompt, 600);
    const answerKey = clean(req.body?.answerKey, 300);
    const qType = (['mcq', 'true_false', 'short_answer', 'essay'].includes(req.body?.questionType)
      ? req.body.questionType
      : 'mcq') as EduQuestionItem['questionType'];
    if (!prompt || !answerKey) {
      res.status(400).json({ error: 'Question prompt and answer key are required.' });
      return;
    }
    const q: EduQuestionItem = {
      id: makeId('qbnk'),
      gradeLabel: clean(req.body?.gradeLabel, 40) || 'Grade 9',
      subjectName: clean(req.body?.subjectName, 80) || 'General',
      unitOrTopic: clean(req.body?.unitOrTopic, 120) || 'Core',
      questionType: qType,
      prompt,
      options: qType === 'mcq' ? cleanList(req.body?.options, 6, 140) : qType === 'true_false' ? ['True', 'False'] : undefined,
      answerKey,
      explanation: clean(req.body?.explanation, 500),
      points: Math.max(0.5, Number(req.body?.points) || 1),
      difficulty: (['easy', 'medium', 'hard'].includes(req.body?.difficulty) ? req.body.difficulty : 'medium') as EduQuestionItem['difficulty'],
      languageCode: (clean(req.body?.languageCode, 10) || 'en') as EduLanguageCode,
      aiGenerated: Boolean(req.body?.aiGenerated),
      approvedByTeacher: true,
      createdByAccountId: req.user!.sub,
      createdAt: nowIso(),
    };
    s.questions.unshift(q);
    logEduAudit(s, req, 'edu.question_added', 'question_bank', `${q.subjectName} (${q.questionType})`, q.id);
    writeDb(db);
    res.status(201).json({ question: q });
  },
);

smartEducationV12Router.post(
  '/edu-v12/exams',
  authenticate,
  allow(...EDUCATOR_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const title = clean(req.body?.title, 160);
    const questionIds = Array.isArray(req.body?.questionIds)
      ? req.body.questionIds.map((x: unknown) => clean(x, 80)).filter((id: string) => s.questions.some((q) => q.id === id))
      : [];
    if (!title || questionIds.length === 0) {
      res.status(400).json({ error: 'Exam title and at least one valid question bank item are required.' });
      return;
    }
    const orderedIds = req.body?.randomizeQuestions !== false
      ? [...questionIds].sort(() => Math.random() - 0.5)
      : questionIds;

    const session: EduExamSessionRecord = {
      id: makeId('exm'),
      title,
      gradeLabel: clean(req.body?.gradeLabel, 40) || 'Grade 9',
      subjectName: clean(req.body?.subjectName, 80) || 'General',
      examMode: req.body?.examMode === 'practice' ? 'practice' : 'teacher_created',
      durationMinutes: Math.min(240, Math.max(5, Math.round(Number(req.body?.durationMinutes) || 30))),
      randomizeQuestions: req.body?.randomizeQuestions !== false,
      questionIds: orderedIds,
      answersReleased: false,
      status: 'active',
      createdByAccountId: req.user!.sub,
      createdByName: req.user!.name,
      createdAt: nowIso(),
    };
    s.examSessions.unshift(session);
    logEduAudit(s, req, 'edu.exam_created', 'exam_session', `${title} (${orderedIds.length} questions)`, session.id);
    writeDb(db);
    res.status(201).json({ session });
  },
);

smartEducationV12Router.post('/edu-v12/exams/:id/release-answers', authenticate, allow(...EDUCATOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ses = s.examSessions.find((e) => e.id === req.params.id);
  if (!ses) {
    res.status(404).json({ error: 'Examination session not found.' });
    return;
  }
  ses.answersReleased = true;
  ses.answersReleasedBy = req.user!.name;
  ses.answersReleasedAt = nowIso();
  logEduAudit(s, req, 'edu.exam_answers_released', 'exam_session', ses.title, ses.id);
  writeDb(db);
  res.json({ session: ses });
});

smartEducationV12Router.post('/edu-v12/exams/:id/attempt', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ses = s.examSessions.find((e) => e.id === req.params.id);
  if (!ses) {
    res.status(404).json({ error: 'Examination session not found.' });
    return;
  }
  const answers: Record<string, string> = {};
  if (req.body?.answers && typeof req.body.answers === 'object') {
    for (const [k, v] of Object.entries(req.body.answers as Record<string, unknown>)) {
      answers[clean(k, 80)] = clean(String(v ?? ''), 2000);
    }
  }
  const questions = ses.questionIds
    .map((qid) => s.questions.find((q) => q.id === qid))
    .filter((q): q is EduQuestionItem => Boolean(q));
  const graded = gradeObjectiveAnswers(questions, answers);

  const attempt: EduExamAttemptRecord = {
    id: makeId('att'),
    sessionId: ses.id,
    sessionTitle: ses.title,
    studentAccountId: req.user!.sub,
    studentName: req.user!.name,
    answers,
    objectiveScore: graded.objectiveScore,
    objectiveMax: graded.objectiveMax,
    subjectiveScore: graded.hasSubjective ? null : 0,
    subjectiveMax: graded.subjectiveMax,
    totalScore: graded.hasSubjective ? null : graded.objectiveScore,
    status: graded.hasSubjective ? 'pending_subjective_grade' : 'finalized',
    submittedAt: nowIso(),
  };
  s.examAttempts.unshift(attempt);
  logEduAudit(s, req, 'edu.exam_submitted', 'exam_attempt', `${ses.title} obj=${graded.objectiveScore}/${graded.objectiveMax}`, attempt.id);
  writeDb(db);
  res.status(201).json({ attempt });
});

smartEducationV12Router.patch('/edu-v12/attempts/:id/grade', authenticate, allow(...EDUCATOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const att = s.examAttempts.find((a) => a.id === req.params.id);
  if (!att) {
    res.status(404).json({ error: 'Exam attempt not found.' });
    return;
  }
  const subj = Math.min(att.subjectiveMax, Math.max(0, Number(req.body?.subjectiveScore) || 0));
  att.subjectiveScore = Number(subj.toFixed(2));
  att.totalScore = Number((att.objectiveScore + att.subjectiveScore).toFixed(2));
  att.status = 'finalized';
  att.gradedByName = req.user!.name;
  att.gradedAt = nowIso();
  logEduAudit(s, req, 'edu.exam_subjective_graded', 'exam_attempt', `total=${att.totalScore}`, att.id);
  writeDb(db);
  res.json({ attempt: att });
});

// ---------------------------------------------------------------------------
// ASSIGNMENTS & PARENT/STUDENT SUPPORT (CONSENT-VERIFIED)
// ---------------------------------------------------------------------------
smartEducationV12Router.get('/edu-v12/assignments', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const isEducator = TEACHER_OR_ADMIN.has(req.user!.role);
  res.json({
    assignments: s.assignments,
    submissions: isEducator ? s.submissions : s.submissions.filter((sub) => sub.studentAccountId === req.user!.sub),
  });
});

smartEducationV12Router.post('/edu-v12/assignments', authenticate, allow(...EDUCATOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = clean(req.body?.title, 160);
  const instructions = clean(req.body?.instructions, 1200);
  if (!title || !instructions) {
    res.status(400).json({ error: 'Title and instructions are required.' });
    return;
  }
  const rec: EduAssignmentRecord = {
    id: makeId('asg'),
    title,
    gradeLabel: clean(req.body?.gradeLabel, 40) || 'Grade 9',
    subjectName: clean(req.body?.subjectName, 80) || 'General',
    instructions,
    dueDate: clean(req.body?.dueDate, 20) || undefined,
    maxPoints: Math.max(1, Number(req.body?.maxPoints) || 100),
    createdByAccountId: req.user!.sub,
    createdByName: req.user!.name,
    createdAt: nowIso(),
  };
  s.assignments.unshift(rec);
  logEduAudit(s, req, 'edu.assignment_created', 'assignment', title, rec.id);
  writeDb(db);
  res.status(201).json({ assignment: rec });
});

smartEducationV12Router.post('/edu-v12/assignments/:id/submit', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const asg = s.assignments.find((a) => a.id === req.params.id);
  const responseText = clean(req.body?.responseText, 4000);
  if (!asg || !responseText) {
    res.status(400).json({ error: 'Valid assignment and response text are required.' });
    return;
  }
  const sub: EduAssignmentSubmission = {
    id: makeId('sub'),
    assignmentId: asg.id,
    studentAccountId: req.user!.sub,
    studentName: req.user!.name,
    responseText,
    score: null,
    status: 'submitted',
    submittedAt: nowIso(),
  };
  s.submissions.unshift(sub);
  writeDb(db);
  res.status(201).json({ submission: sub });
});

smartEducationV12Router.get('/edu-v12/parent-support', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const isAdmin = ADMIN_ROLES.has(req.user!.role) || req.user!.role === 'teacher';
  res.json({
    parentLinks: isAdmin ? s.parentLinks : s.parentLinks.filter((l) => l.parentAccountId === req.user!.sub),
    supportRequests: isAdmin ? s.supportRequests : s.supportRequests.filter((r) => r.requesterAccountId === req.user!.sub),
  });
});

smartEducationV12Router.post('/edu-v12/parent-links', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const studentId = clean(req.body?.studentId, 80);
  const relationshipLabel = clean(req.body?.relationshipLabel, 60) || 'Parent / Guardian';
  if (!studentId) {
    res.status(400).json({ error: 'Student ID or code is required.' });
    return;
  }
  const link: ParentStudentLink = {
    id: makeId('plink'),
    parentAccountId: req.user!.sub,
    parentName: req.user!.name,
    studentId,
    studentCodeMasked: `${studentId.slice(0, 3)}***${sha256Hex(studentId).slice(0, 4)}`,
    relationshipLabel,
    consentVerified: false, // Must be verified by authorized school admin/director
    createdAt: nowIso(),
  };
  s.parentLinks.unshift(link);
  logEduAudit(s, req, 'edu.parent_link_requested', 'parent_student_link', `masked=${link.studentCodeMasked}`, link.id);
  writeDb(db);
  res.status(201).json({ link });
});

smartEducationV12Router.post('/edu-v12/parent-links/:id/verify', authenticate, allow(...EDUCATOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const link = s.parentLinks.find((l) => l.id === req.params.id);
  if (!link) {
    res.status(404).json({ error: 'Parent-student link request not found.' });
    return;
  }
  link.consentVerified = true;
  link.verifiedByName = req.user!.name;
  link.verifiedAt = nowIso();
  logEduAudit(s, req, 'edu.parent_link_verified', 'parent_student_link', link.studentCodeMasked, link.id);
  writeDb(db);
  res.json({ link });
});

smartEducationV12Router.post('/edu-v12/support-requests', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const subjectSummary = clean(req.body?.subjectSummary, 160);
  const details = clean(req.body?.details, 1000);
  if (!subjectSummary || !details) {
    res.status(400).json({ error: 'Subject and details are required.' });
    return;
  }
  const reqRec: EduSupportRequest = {
    id: makeId('esup'),
    requesterAccountId: req.user!.sub,
    requesterName: req.user!.name,
    requesterRole: req.user!.role,
    category: (['academic', 'accessibility', 'attendance', 'technical', 'wellbeing'].includes(req.body?.category)
      ? req.body.category
      : 'academic') as EduSupportRequest['category'],
    subjectSummary,
    details,
    status: 'open',
    createdAt: nowIso(),
  };
  s.supportRequests.unshift(reqRec);
  writeDb(db);
  res.status(201).json({ request: reqRec });
});

// ---------------------------------------------------------------------------
// OPPORTUNITIES (SCHOLARSHIPS, TVET, INTERNSHIPS — VERIFIED VS UNVERIFIED)
// ---------------------------------------------------------------------------
smartEducationV12Router.post('/edu-v12/opportunities', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = clean(req.body?.title, 160);
  const providerName = clean(req.body?.providerName, 140);
  const summary = clean(req.body?.summary, 800);
  if (!title || !providerName || !summary) {
    res.status(400).json({ error: 'Title, provider, and summary are required.' });
    return;
  }
  const rawUrl = clean(req.body?.sourceUrl, 300);
  const opp: EduOpportunityRecord = {
    id: makeId('opp'),
    title,
    opportunityType: (['scholarship', 'tvet', 'skills_training', 'university', 'competition', 'career_guidance', 'internship', 'employment'].includes(req.body?.opportunityType)
      ? req.body.opportunityType
      : 'skills_training') as EduOpportunityRecord['opportunityType'],
    providerName,
    deadline: clean(req.body?.deadline, 20) || undefined,
    sourceUrl: rawUrl && /^https?:\/\//i.test(rawUrl) ? rawUrl : undefined,
    summary,
    verificationStatus: ADMIN_ROLES.has(req.user!.role) && req.body?.verifiedOfficial === true
      ? 'verified_official'
      : 'user_submitted_unverified',
    createdByAccountId: req.user!.sub,
    createdAt: nowIso(),
  };
  s.opportunities.unshift(opp);
  logEduAudit(s, req, 'edu.opportunity_added', 'opportunity', `${title} (${opp.verificationStatus})`, opp.id);
  writeDb(db);
  res.status(201).json({ opportunity: opp });
});

// ---------------------------------------------------------------------------
// v12.1 ADMIN INTELLIGENCE & FEATURE REGISTRY
// ---------------------------------------------------------------------------
smartEducationV12Router.get(
  '/edu-v12/admin/intelligence',
  authenticate,
  allow(...EDUCATOR_ROLES),
  (_req, res) => {
    const db = readDb();
    const s = ensureState(db);
    res.json({
      intelligence: buildNationalEducationIntelligence(db),
      featureRegistry: s.featureRegistry,
      recentAuditLogs: s.auditLogs.slice(0, 60),
    });
  },
);
