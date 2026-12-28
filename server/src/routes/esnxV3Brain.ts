import express from 'express';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { makeId, readDb, writeDb, type PersistedDatabase } from '../db.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import type {
  BrainAgentDefinition,
  BrainAgentKey,
  EsnxV3BrainState,
  EsnxV3CountryConfig,
  EsnxV3ModuleStatusItem,
  EsnxV3ProblemCase,
  ProblemWorkflowStage,
} from '../../../src/types/esnxV3Brain.ts';

export const esnxV3BrainRouter = express.Router();

const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'esnx-v3-write' });

const OPERATOR_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'university_admin',
  'healthcare_pro',
  'public_servant',
] as const;

const OPERATOR_SET = new Set<string>([...OPERATOR_ROLES]);

export const PROBLEM_WORKFLOW_STAGES: ProblemWorkflowStage[] = [
  'REPORT',
  'CLASSIFY',
  'VERIFY',
  'ASSIGN',
  'INVESTIGATE',
  'PROPOSE_SOLUTION',
  'HUMAN_APPROVAL',
  'ACTION',
  'FOLLOW_UP',
  'RESOLUTION_EVIDENCE',
  'USER_FEEDBACK',
  'CLOSE_CASE',
];

export const SPECIALIZED_AI_AGENTS: BrainAgentDefinition[] = [
  { key: 'education', name: 'Education Intelligence Agent', mission: 'Lesson planning, curriculum variance, and anonymized learning-gap analysis.', permissionScope: 'read_aggregated_academic_drafts', requiresHumanApproval: true },
  { key: 'healthcare', name: 'Healthcare Information Agent', mission: 'Facility discovery, medicine info pointers, and service feedback routing (no diagnoses).', permissionScope: 'read_public_directory_only', requiresHumanApproval: true },
  { key: 'transport', name: 'Transport Intelligence Agent', mission: 'Fare transparency checks, corridor bottleneck triage, and road-condition routing.', permissionScope: 'read_transit_reports_draft', requiresHumanApproval: true },
  { key: 'economy', name: 'Economic Intelligence Agent', mission: 'Market price anomalies, cooperative links, and cost-of-living insights.', permissionScope: 'read_public_market_prices', requiresHumanApproval: true },
  { key: 'employment', name: 'Employment Intelligence Agent', mission: 'Fraud screening hints and skills-to-opportunity alignment.', permissionScope: 'read_job_listings_draft', requiresHumanApproval: true },
  { key: 'consumer_protection', name: 'Consumer Protection Agent', mission: 'Overcharging/rental complaint intake and evidence checklist guidance.', permissionScope: 'draft_complaint_triage', requiresHumanApproval: true },
  { key: 'community_safety', name: 'Community Safety Agent', mission: 'Incident classification and human verification queue routing (no covert surveillance).', permissionScope: 'triage_only_no_biometrics', requiresHumanApproval: true },
  { key: 'government_services', name: 'Government Services Agent', mission: 'Checklist prep and manual submission guidance where no official API exists.', permissionScope: 'read_service_catalog', requiresHumanApproval: true },
  { key: 'cybersecurity', name: 'Cybersecurity Monitoring Agent', mission: 'Audit-log anomaly hints and least-privilege configuration checks.', permissionScope: 'read_metadata_logs_only', requiresHumanApproval: true },
  { key: 'system_qa', name: 'System Quality Assurance Agent', mission: 'Migration integrity, API contract checks, and honest module readiness tracking.', permissionScope: 'read_only_diagnostics', requiresHumanApproval: true },
];

export const HONEST_MODULE_STATUS_REGISTRY: EsnxV3ModuleStatusItem[] = [
  { moduleKey: 'school-intelligence-v2', moduleName: 'Ethio Smart School Intelligence X v2.0', domainGroup: 'Education', operationalStatus: 'IMPLEMENTED', externalDependency: 'Optional BLE beacon hardware API & WebAuthn RP config' },
  { moduleKey: 'qr-attendance-x', moduleName: 'Smart QR Classroom Attendance X', domainGroup: 'Education', operationalStatus: 'VERIFIED', externalDependency: 'Optional WebAuthn passkeys' },
  { moduleKey: 'smart-education-x', moduleName: 'Ethio Smart Education X v12', domainGroup: 'Education', operationalStatus: 'VERIFIED' },
  { moduleKey: 'smart-radar-x', moduleName: 'Ethio Smart Radar X v13', domainGroup: 'Intelligence', operationalStatus: 'VERIFIED', externalDependency: 'Optional server-side transcription API key' },
  { moduleKey: 'safety-radar-v135', moduleName: 'Community & School Safety Radar v13.5', domainGroup: 'Safety', operationalStatus: 'VERIFIED', externalDependency: 'Approved camera NVR API, IoT sensors, emergency CAD API' },
  { moduleKey: 'global-mobility-x', moduleName: 'Global Smart Mobility v10', domainGroup: 'Mobility', operationalStatus: 'VERIFIED', externalDependency: 'Verified GPS fleet telemetry & payment gateway' },
  { moduleKey: 'cost-of-living-tenant', moduleName: 'Cost of Living & Tenant Protection', domainGroup: 'Economy', operationalStatus: 'VERIFIED', externalDependency: 'Official market price feed API' },
  { moduleKey: 'ethio-job-radar', moduleName: 'Ethio Job Radar X', domainGroup: 'Employment', operationalStatus: 'VERIFIED' },
  { moduleKey: 'gov-service-connector', moduleName: 'Smart Government Service Connector X', domainGroup: 'Governance', operationalStatus: 'BLOCKED BY EXTERNAL DEPENDENCY', externalDependency: 'Signed bilateral government API agreement & credentials' },
  { moduleKey: 'health-facility-ehr', moduleName: 'Clinical EHR / Live Health Records', domainGroup: 'Healthcare', operationalStatus: 'NOT IMPLEMENTED', externalDependency: 'Ministry of Health clinical authorization & interoperability standard' },
];

const DEFAULT_COUNTRIES: EsnxV3CountryConfig[] = [
  {
    countryCode: 'ET',
    countryName: 'Ethiopia',
    defaultLanguage: 'om',
    supportedLanguages: ['om', 'am', 'en'],
    currencyCode: 'ETB',
    timeZone: 'Africa/Addis_Ababa',
    calendarSystem: 'ethiopian',
    dataProtectionNote: 'Apply data minimization, enhanced child protection, and consent before storing sensitive records.',
    updatedAt: '2026-12-27T00:00:00.000Z',
  },
  {
    countryCode: 'KE',
    countryName: 'Kenya',
    defaultLanguage: 'en',
    supportedLanguages: ['en', 'sw'],
    currencyCode: 'KES',
    timeZone: 'Africa/Nairobi',
    calendarSystem: 'gregorian',
    dataProtectionNote: 'Follow regional data-protection and parental consent rules for minor learners.',
    updatedAt: '2026-12-27T00:00:00.000Z',
  },
];

function nowIso(): string {
  return new Date().toISOString();
}

function clean(val: unknown, max = 350): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function ensureState(db: PersistedDatabase): EsnxV3BrainState {
  if (!db.esnxV3BrainState) {
    db.esnxV3BrainState = {
      cases: [],
      countryConfigs: [...DEFAULT_COUNTRIES],
      workflowRuns: [],
    };
  }
  const s = db.esnxV3BrainState;
  s.cases ||= [];
  s.countryConfigs ||= [...DEFAULT_COUNTRIES];
  s.workflowRuns ||= [];
  return s;
}

// ---------------------------------------------------------------------------
// PURE TESTABLE HELPERS
// ---------------------------------------------------------------------------
export function classifyProblemToAgent(text: string): { agent: BrainAgentKey; department: string } {
  const q = text.toLowerCase();
  if (/school|teacher|student|lesson|exam|grade|attendance|barnoota/.test(q)) {
    return { agent: 'education', department: 'Education & Academic Supervision Office' };
  }
  if (/hospital|clinic|medicine|doctor|health|fayyaa/.test(q)) {
    return { agent: 'healthcare', department: 'Public Health Information Desk' };
  }
  if (/bus|taxi|fare|road|traffic|bajaj|train|geejib/.test(q)) {
    return { agent: 'transport', department: 'Smart Mobility & Transport Authority' };
  }
  if (/rent|tenant|overcharg|fraud|scam|consumer|complaint/.test(q)) {
    return { agent: 'consumer_protection', department: 'Consumer Protection & Mediation Desk' };
  }
  if (/price|market|food|farmer|budget|teff|inflation/.test(q)) {
    return { agent: 'economy', department: 'Economic Empowerment & Market Desk' };
  }
  if (/job|cv|skill|hire|salary|career|hojii/.test(q)) {
    return { agent: 'employment', department: 'Employment & Skills Development Office' };
  }
  if (/fire|smoke|safety|bullying|threat|emergency|danger/.test(q)) {
    return { agent: 'community_safety', department: 'Community & School Safety Unit' };
  }
  if (/password|hack|phish|security|audit|breach|cyber/.test(q)) {
    return { agent: 'cybersecurity', department: 'Cybersecurity & Privacy Response Team' };
  }
  if (/bug|error|slow|crash|migration|test/.test(q)) {
    return { agent: 'system_qa', department: 'Engineering Quality Assurance Team' };
  }
  return { agent: 'government_services', department: 'General Public Services Coordination Desk' };
}

export function canAdvanceWorkflowStage(params: {
  currentStage: ProblemWorkflowStage;
  targetStage: ProblemWorkflowStage;
  humanApproved: boolean;
}): { allowed: boolean; reason?: string } {
  const currIdx = PROBLEM_WORKFLOW_STAGES.indexOf(params.currentStage);
  const nextIdx = PROBLEM_WORKFLOW_STAGES.indexOf(params.targetStage);
  if (currIdx === -1 || nextIdx === -1) {
    return { allowed: false, reason: 'Invalid workflow stage.' };
  }
  const actionIdx = PROBLEM_WORKFLOW_STAGES.indexOf('ACTION');
  if (nextIdx >= actionIdx && !params.humanApproved) {
    return { allowed: false, reason: 'Human operator approval is mandatory before ACTION, FOLLOW_UP, RESOLUTION_EVIDENCE, or CLOSE_CASE.' };
  }
  return { allowed: true };
}

export function computeV3ImpactAnalytics(cases: EsnxV3ProblemCase[]) {
  const reported = cases.length;
  const verified = cases.filter((c) => PROBLEM_WORKFLOW_STAGES.indexOf(c.workflowStage) >= PROBLEM_WORKFLOW_STAGES.indexOf('VERIFY')).length;
  const resolved = cases.filter((c) => c.workflowStage === 'CLOSE_CASE' || c.workflowStage === 'RESOLUTION_EVIDENCE').length;
  const appealed = cases.filter((c) => c.appealed).length;
  const awaitingApproval = cases.filter((c) => c.workflowStage === 'HUMAN_APPROVAL' || c.workflowStage === 'PROPOSE_SOLUTION').length;
  const ratings = cases.filter((c) => typeof c.userFeedbackRating === 'number').map((c) => c.userFeedbackRating as number);
  const avgSatisfaction = ratings.length ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2)) : null;
  return {
    reported,
    verified,
    awaitingApproval,
    resolved,
    appealed,
    avgSatisfaction,
    dataBasis: 'measured_from_persisted_cases',
  };
}

// ---------------------------------------------------------------------------
// PUBLIC OVERVIEW: AGENTS + HONEST STATUS MATRIX + COUNTRY CONFIGS
// ---------------------------------------------------------------------------
esnxV3BrainRouter.get('/esnx-v3/public-overview', (_req, res) => {
  const s = ensureState(readDb());
  res.json({
    updatedAt: nowIso(),
    agents: SPECIALIZED_AI_AGENTS,
    moduleStatusRegistry: HONEST_MODULE_STATUS_REGISTRY,
    workflowStages: PROBLEM_WORKFLOW_STAGES,
    countryConfigs: s.countryConfigs,
    analytics: computeV3ImpactAnalytics(s.cases),
    governanceNotice: 'AI agents have strictly limited permissions and never execute consequential legal, financial, disciplinary, or government submission actions without explicit human approval and verified external APIs.',
  });
});

// ---------------------------------------------------------------------------
// UNIVERSAL PROBLEM-TO-SOLUTION ENGINE (12-STAGE WORKFLOW)
// ---------------------------------------------------------------------------
esnxV3BrainRouter.get('/esnx-v3/cases', authenticate, (req: AuthRequest, res) => {
  const s = ensureState(readDb());
  const visible = OPERATOR_SET.has(req.user!.role)
    ? s.cases
    : s.cases.filter((c) => c.reporterAccountId === req.user!.sub);
  res.json({ cases: visible, workflowRuns: OPERATOR_SET.has(req.user!.role) ? s.workflowRuns.slice(0, 60) : [] });
});

esnxV3BrainRouter.post('/esnx-v3/cases', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = clean(req.body?.title, 160);
  const description = clean(req.body?.description, 1200);
  if (!title || description.length < 6) {
    res.status(400).json({ error: 'Case title and clear description (at least 6 characters) are required.' });
    return;
  }
  const classified = classifyProblemToAgent(`${title} ${description}`);
  const ts = nowIso();
  const caseRecord: EsnxV3ProblemCase = {
    id: makeId('v3c'),
    caseCode: `ESN3-${Date.now().toString(36).toUpperCase().slice(-6)}`,
    category: classified.agent,
    assignedAgent: classified.agent,
    title,
    description,
    locationPrecision: clean(req.body?.locationPrecision, 60) || 'city_area',
    responsibleDepartment: classified.department,
    workflowStage: 'CLASSIFY',
    humanApproved: false,
    appealed: false,
    reporterAccountId: req.user!.sub,
    events: [
      { id: makeId('ev'), actorRole: req.user!.role, toStage: 'REPORT', note: 'Report submitted by authenticated user.', createdAt: ts },
      { id: makeId('ev'), actorRole: 'ai_orchestrator', fromStage: 'REPORT', toStage: 'CLASSIFY', note: `Classified to ${classified.agent} agent (${classified.department}). Human verification pending.`, createdAt: ts },
    ],
    createdAt: ts,
    updatedAt: ts,
  };
  s.cases.unshift(caseRecord);
  s.workflowRuns.unshift({
    id: makeId('wfr'),
    workflowName: 'universal_problem_intake',
    idempotencyKey: clean(req.body?.idempotencyKey, 80) || undefined,
    status: 'awaiting_approval',
    attempts: 1,
    lastNote: `Case ${caseRecord.caseCode} routed to ${classified.agent}`,
    createdAt: ts,
  });
  writeDb(db);
  res.status(201).json({ caseRecord });
});

esnxV3BrainRouter.patch('/esnx-v3/cases/:id/advance', authenticate, allow(...OPERATOR_ROLES), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const c = s.cases.find((x) => x.id === req.params.id);
  if (!c) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }
  const targetStage = clean(req.body?.targetStage, 30) as ProblemWorkflowStage;
  const approvingNow = req.body?.humanApprove === true;
  const check = canAdvanceWorkflowStage({
    currentStage: c.workflowStage,
    targetStage,
    humanApproved: c.humanApproved || approvingNow,
  });
  if (!check.allowed) {
    res.status(400).json({ error: check.reason });
    return;
  }
  const prev = c.workflowStage;
  c.workflowStage = targetStage;
  if (approvingNow) {
    c.humanApproved = true;
    c.approvedByRole = req.user!.role;
  }
  if (typeof req.body?.proposedSolution === 'string' && req.body.proposedSolution.trim()) {
    c.proposedSolution = clean(req.body.proposedSolution, 600);
  }
  if (typeof req.body?.resolutionEvidence === 'string' && req.body.resolutionEvidence.trim()) {
    c.resolutionEvidence = clean(req.body.resolutionEvidence, 600);
  }
  c.events.push({
    id: makeId('ev'),
    actorRole: req.user!.role,
    fromStage: prev,
    toStage: targetStage,
    note: clean(req.body?.note, 300) || `Moved from ${prev} to ${targetStage}.`,
    createdAt: nowIso(),
  });
  c.updatedAt = nowIso();
  writeDb(db);
  res.json({ caseRecord: c });
});

esnxV3BrainRouter.post('/esnx-v3/cases/:id/feedback', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const c = s.cases.find((x) => x.id === req.params.id && x.reporterAccountId === req.user!.sub);
  if (!c) {
    res.status(404).json({ error: 'Case not found or not owned by your account.' });
    return;
  }
  const rating = Math.min(5, Math.max(1, Math.round(Number(req.body?.rating) || 0)));
  if (!rating) {
    res.status(400).json({ error: 'Feedback rating (1–5) is required.' });
    return;
  }
  c.userFeedbackRating = rating;
  c.userFeedbackNote = clean(req.body?.note, 300);
  c.updatedAt = nowIso();
  writeDb(db);
  res.json({ caseRecord: c });
});

esnxV3BrainRouter.post('/esnx-v3/cases/:id/appeal', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const c = s.cases.find((x) => x.id === req.params.id && (x.reporterAccountId === req.user!.sub || OPERATOR_SET.has(req.user!.role)));
  if (!c) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }
  const reason = clean(req.body?.reason, 300);
  if (!reason) {
    res.status(400).json({ error: 'Appeal reason is required to reopen a case.' });
    return;
  }
  c.appealed = true;
  c.appealReason = reason;
  c.workflowStage = 'INVESTIGATE';
  c.events.push({
    id: makeId('ev'),
    actorRole: req.user!.role,
    toStage: 'INVESTIGATE',
    note: `Case reopened on appeal: ${reason}`,
    createdAt: nowIso(),
  });
  c.updatedAt = nowIso();
  writeDb(db);
  res.json({ caseRecord: c });
});

// ---------------------------------------------------------------------------
// COUNTRY & MULTILINGUAL CONFIGURATIONS
// ---------------------------------------------------------------------------
esnxV3BrainRouter.put('/esnx-v3/country-configs', authenticate, allow('national_admin'), writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const code = clean(req.body?.countryCode, 6).toUpperCase();
  const name = clean(req.body?.countryName, 80);
  if (!code || !name) {
    res.status(400).json({ error: 'Country code and name are required.' });
    return;
  }
  const cfg: EsnxV3CountryConfig = {
    countryCode: code,
    countryName: name,
    defaultLanguage: clean(req.body?.defaultLanguage, 10) || 'en',
    supportedLanguages: Array.isArray(req.body?.supportedLanguages) ? req.body.supportedLanguages.slice(0, 10).map((l: unknown) => clean(l, 10)).filter(Boolean) : ['en'],
    currencyCode: clean(req.body?.currencyCode, 8).toUpperCase() || 'ETB',
    timeZone: clean(req.body?.timeZone, 60) || 'Africa/Addis_Ababa',
    calendarSystem: clean(req.body?.calendarSystem, 30) || 'gregorian',
    dataProtectionNote: clean(req.body?.dataProtectionNote, 300) || 'Apply country-specific privacy and child-protection rules.',
    updatedAt: nowIso(),
  };
  const idx = s.countryConfigs.findIndex((x) => x.countryCode === code);
  if (idx >= 0) s.countryConfigs[idx] = cfg;
  else s.countryConfigs.push(cfg);
  writeDb(db);
  res.json({ countryConfig: cfg });
});
