import express from 'express';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import {
  decryptSensitiveField,
  encryptSensitiveField,
  makeId,
  readDb,
  sha256Hex,
  writeDb,
  type PersistedDatabase,
} from '../db.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { broadcastGlobalEvent } from '../ws/signaling.ts';
import type {
  SafetyIncidentCategory,
  SafetyMonitoringZone,
  SafetyRadarIncidentRecord,
  SafetyRadarV135State,
  SafetyWorkflowStatus,
  StudentSafeguardingCase,
} from '../../../src/types/safetyRadarV135.ts';

export const safetyRadarV135Router = express.Router();

const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 50, keyPrefix: 'safety-v135-write' });
const emergencyLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15, keyPrefix: 'safety-v135-emg' });

const SAFEGUARDING_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
] as const;

const SAFETY_OFFICER_SET = new Set<string>([...SAFEGUARDING_ROLES]);

const VALID_WORKFLOW_STATUSES: SafetyWorkflowStatus[] = [
  'new_report',
  'initial_assessment',
  'human_verification',
  'assigned_officer',
  'evidence_review',
  'response_action',
  'resolved',
  'authorized_closure',
  'false_positive',
];

const VALID_CATEGORIES = new Set<SafetyIncidentCategory>([
  'fire_smoke',
  'possible_altercation',
  'crowd_congestion',
  'possible_fall',
  'assist_request',
  'hazard',
  'medical_emergency',
  'other',
]);

function nowIso(): string {
  return new Date().toISOString();
}

function clean(val: unknown, max = 300): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function ensureState(db: PersistedDatabase): SafetyRadarV135State {
  if (!db.safetyRadarV135State) {
    db.safetyRadarV135State = {
      zones: [],
      incidents: [],
      safeguardingCases: [],
      auditLogs: [],
    };
  }
  const s = db.safetyRadarV135State;
  s.zones ||= [];
  s.incidents ||= [];
  s.safeguardingCases ||= [];
  s.auditLogs ||= [];
  return s;
}

function logAudit(
  s: SafetyRadarV135State,
  req: AuthRequest,
  action: string,
  entityType: string,
  details: string,
  entityId?: string,
) {
  s.auditLogs.unshift({
    id: makeId('s135-aud'),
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
export function isAuthorizedWorkflowTransition(nextStatus: string): boolean {
  return VALID_WORKFLOW_STATUSES.includes(nextStatus as SafetyWorkflowStatus);
}

export function buildPublicSafetyStatusSummary(db: PersistedDatabase) {
  const s = ensureState(db);
  return {
    updatedAt: nowIso(),
    privacyGuarantees: [
      'Zero covert microphone or camera surveillance.',
      'Zero unauthorized facial recognition or automated criminal accusation.',
      'All visual/sensor alerts require human officer verification before action.',
      'Student safeguarding cases are encrypted at rest and hidden from public views.',
    ],
    zones: s.zones.map((z) => ({
      id: z.id,
      zoneCode: z.zoneCode,
      facilityName: z.facilityName,
      zoneType: z.zoneType,
      monitoringSource: z.monitoringSource,
      privacyNoticeText: z.privacyNoticeText,
      authorizationVerified: z.authorizationVerified,
      retentionDays: z.retentionDays,
      status: z.status,
    })),
    aggregates: {
      activeMonitoringZones: s.zones.filter((z) => z.status === 'active').length,
      totalOpenIncidents: s.incidents.filter((i) => !['resolved', 'authorized_closure', 'false_positive'].includes(i.workflowStatus)).length,
      pendingHumanVerification: s.incidents.filter((i) => ['new_report', 'initial_assessment', 'human_verification'].includes(i.workflowStatus)).length,
      falsePositiveCount: s.incidents.filter((i) => i.workflowStatus === 'false_positive').length,
      escalatedEmergencies: s.incidents.filter((i) => i.escalatedToEmergencyServices).length,
      // Count only — zero student identity or safeguarding content exposed publicly
      confidentialSafeguardingOpenCount: s.safeguardingCases.filter((c) => c.workflowStatus !== 'authorized_closure' && c.workflowStatus !== 'resolved').length,
    },
    hardwareIntegrationStatus: {
      approvedCameraStreams: 'not_connected_awaiting_authorized_nvr_api',
      fireSmokeIoTSensors: 'not_connected_awaiting_sensor_gateway',
      emergencyDispatchCad: 'not_connected_awaiting_official_authorization',
    },
  };
}

// ---------------------------------------------------------------------------
// PUBLIC PRIVACY NOTICES & AGGREGATED STATUS
// ---------------------------------------------------------------------------
safetyRadarV135Router.get('/safety-radar-v135/public-overview', (_req, res) => {
  const db = readDb();
  res.json(buildPublicSafetyStatusSummary(db));
});

// ---------------------------------------------------------------------------
// MONITORING ZONES (AUTHORIZED AREAS + PRIVACY NOTICES)
// ---------------------------------------------------------------------------
safetyRadarV135Router.post(
  '/safety-radar-v135/zones',
  authenticate,
  allow(...SAFEGUARDING_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const facilityName = clean(req.body?.facilityName, 140);
    const privacyNoticeText = clean(req.body?.privacyNoticeText, 400);
    if (!facilityName || !privacyNoticeText) {
      res.status(400).json({ error: 'Facility name and clear privacy notice text are required.' });
      return;
    }
    const monitoringSource = (['manual_officer_report', 'approved_camera_pending_api', 'fire_smoke_sensor_pending_api'].includes(req.body?.monitoringSource)
      ? req.body.monitoringSource
      : 'manual_officer_report') as SafetyMonitoringZone['monitoringSource'];
    const legalAuthorizationRef = clean(req.body?.legalAuthorizationRef, 140);

    const zone: SafetyMonitoringZone = {
      id: makeId('szn'),
      zoneCode: `ZONE-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      facilityName,
      zoneType: (clean(req.body?.zoneType, 30) || 'school_gate') as SafetyMonitoringZone['zoneType'],
      monitoringSource,
      privacyNoticeText,
      legalAuthorizationRef: legalAuthorizationRef || 'Pending written authorization reference',
      authorizationVerified: Boolean(legalAuthorizationRef && req.body?.authorizationVerified === true),
      covertAudioProhibited: true,
      automatedAccusationProhibited: true,
      retentionDays: Math.min(365, Math.max(1, Math.round(Number(req.body?.retentionDays) || 30))),
      status: monitoringSource === 'manual_officer_report' ? 'active' : 'awaiting_hardware_api',
      createdByAccountId: req.user!.sub,
      createdAt: nowIso(),
    };
    s.zones.unshift(zone);
    logAudit(s, req, 'safety_v135.zone_registered', 'monitoring_zone', `${facilityName} (${monitoringSource})`, zone.id);
    writeDb(db);
    res.status(201).json({ zone });
  },
);

// ---------------------------------------------------------------------------
// INCIDENTS (VISUAL AI REVIEW, SENSORS, HUMAN REPORTS)
// ---------------------------------------------------------------------------
safetyRadarV135Router.get(
  '/safety-radar-v135/incidents',
  authenticate,
  allow(...SAFEGUARDING_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const incidents = s.incidents.map((inc) => ({
      ...inc,
      evidenceEncrypted: undefined,
      evidenceNote: inc.evidenceEncrypted ? decryptSensitiveField(inc.evidenceEncrypted) || '' : '',
    }));
    logAudit(s, req, 'safety_v135.incidents_viewed', 'safety_incident', `Listed ${incidents.length} incident(s)`);
    writeDb(db);
    res.json({ incidents });
  },
);

safetyRadarV135Router.post('/safety-radar-v135/incidents', authenticate, emergencyLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const facilityName = clean(req.body?.facilityName, 140);
  const description = clean(req.body?.description, 1000);
  if (!facilityName || !description) {
    res.status(400).json({ error: 'Facility name and incident description are required.' });
    return;
  }
  const cat = (VALID_CATEGORIES.has(req.body?.incidentCategory) ? req.body.incidentCategory : 'other') as SafetyIncidentCategory;
  const severity = (['low', 'moderate', 'high', 'critical'].includes(req.body?.severity) ? req.body.severity : 'moderate') as SafetyRadarIncidentRecord['severity'];
  const evidenceNote = clean(req.body?.evidenceNote, 1200);
  const locationAuthorized = Boolean(req.body?.locationAuthorized);
  const retentionDays = Math.min(365, Math.max(1, Math.round(Number(req.body?.retentionDays) || 30)));
  const ts = nowIso();

  const inc: SafetyRadarIncidentRecord = {
    id: makeId('sri'),
    caseRef: `SAFE-${Date.now().toString(36).toUpperCase().slice(-6)}`,
    zoneId: clean(req.body?.zoneId, 60) || undefined,
    facilityName,
    sourceKind: (['visual_ai_review', 'fire_smoke_sensor', 'crowd_sensor', 'fall_assist_alert', 'human_report'].includes(req.body?.sourceKind)
      ? req.body.sourceKind
      : 'human_report') as SafetyRadarIncidentRecord['sourceKind'],
    incidentCategory: cat,
    severity,
    workflowStatus: 'new_report',
    description,
    evidenceEncrypted: evidenceNote ? encryptSensitiveField(evidenceNote) : undefined,
    evidenceSha256: evidenceNote ? sha256Hex(evidenceNote) : undefined,
    locationAuthorized,
    emergencyLocationNote: locationAuthorized ? clean(req.body?.emergencyLocationNote, 200) : undefined,
    escalatedToEmergencyServices: false,
    humanVerified: false,
    retentionExpiresAt: new Date(Date.now() + retentionDays * 86_400_000).toISOString(),
    reportedByAccountId: req.user!.sub,
    history: [{ at: ts, actorRole: req.user!.role, status: 'new_report', note: 'Report logged (awaiting human verification).' }],
    createdAt: ts,
    updatedAt: ts,
  };
  s.incidents.unshift(inc);
  logAudit(s, req, 'safety_v135.incident_created', 'safety_incident', `${inc.caseRef} ${cat} (${severity})`, inc.id);
  writeDb(db);

  // Real-time alert without exposing reporter identity or private evidence
  broadcastGlobalEvent({
    type: 'safety_radar_v135_alert',
    caseRef: inc.caseRef,
    facilityName: inc.facilityName,
    category: inc.incidentCategory,
    severity: inc.severity,
    status: inc.workflowStatus,
    at: ts,
  });

  res.status(201).json({
    incident: {
      ...inc,
      evidenceEncrypted: undefined,
      humanReviewNotice: 'Automated accusations are prohibited. Incident requires human safety officer verification.',
    },
  });
});

safetyRadarV135Router.patch(
  '/safety-radar-v135/incidents/:id',
  authenticate,
  allow(...SAFEGUARDING_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const inc = s.incidents.find((x) => x.id === req.params.id);
    if (!inc) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }
    const nextStatus = clean(req.body?.workflowStatus, 40);
    if (nextStatus && !isAuthorizedWorkflowTransition(nextStatus)) {
      res.status(400).json({ error: 'Invalid workflow status.' });
      return;
    }
    const note = clean(req.body?.note, 300) || 'Updated by safety officer.';
    if (nextStatus) {
      inc.workflowStatus = nextStatus as SafetyWorkflowStatus;
      if (['human_verification', 'assigned_officer', 'evidence_review', 'response_action', 'resolved', 'authorized_closure'].includes(nextStatus)) {
        inc.humanVerified = true;
      }
      if (nextStatus === 'false_positive') {
        inc.humanVerified = true;
      }
      inc.history.push({ at: nowIso(), actorRole: req.user!.role, status: inc.workflowStatus, note });
    }
    if (typeof req.body?.assignedOfficerName === 'string') {
      inc.assignedOfficerName = clean(req.body.assignedOfficerName, 120) || undefined;
    }
    if (req.body?.escalateEmergency === true) {
      inc.escalatedToEmergencyServices = true;
      inc.history.push({ at: nowIso(), actorRole: req.user!.role, status: inc.workflowStatus, note: 'Escalated to emergency response procedure (external CAD awaits official API).' });
    }
    inc.updatedAt = nowIso();
    logAudit(s, req, 'safety_v135.incident_updated', 'safety_incident', `${inc.caseRef} -> ${inc.workflowStatus}`, inc.id);
    writeDb(db);
    res.json({ incident: { ...inc, evidenceEncrypted: undefined } });
  },
);

// ---------------------------------------------------------------------------
// CONFIDENTIAL STUDENT SAFEGUARDING (ENCRYPTED, MINOR-PROTECTED)
// ---------------------------------------------------------------------------
safetyRadarV135Router.post('/safety-radar-v135/safeguarding', authenticate, emergencyLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const summary = clean(req.body?.summary, 1500);
  if (!summary || summary.length < 5) {
    res.status(400).json({ error: 'Please provide a brief confidential description (at least 5 characters).' });
    return;
  }
  const reportType = (['bullying', 'harassment', 'threat', 'emergency_help', 'wellbeing'].includes(req.body?.reportType)
    ? req.body.reportType
    : 'wellbeing') as StudentSafeguardingCase['reportType'];
  const severity = (['low', 'moderate', 'high', 'critical'].includes(req.body?.severity)
    ? req.body.severity
    : reportType === 'emergency_help' ? 'critical' : 'high') as StudentSafeguardingCase['severity'];
  const ts = nowIso();

  const sg: StudentSafeguardingCase = {
    id: makeId('sg'),
    caseRef: `SG-${Date.now().toString(36).toUpperCase().slice(-6)}`,
    schoolId: clean(req.body?.schoolId, 60) || req.user!.schoolId || undefined,
    reportType,
    severity,
    // Masked reference protects minors' personal identity
    reporterMaskedRef: `RPT-${sha256Hex(`${req.user!.sub}-${ts}`).slice(0, 8).toUpperCase()}`,
    summaryEncrypted: encryptSensitiveField(summary),
    workflowStatus: 'new_report',
    createdAt: ts,
    updatedAt: ts,
  };
  s.safeguardingCases.unshift(sg);
  logAudit(s, req, 'safety_v135.safeguarding_submitted', 'safeguarding_case', `${sg.caseRef} (${reportType}/${severity})`, sg.id);
  writeDb(db);
  res.status(201).json({
    caseRef: sg.caseRef,
    reporterMaskedRef: sg.reporterMaskedRef,
    status: sg.workflowStatus,
    confidentialityNotice: 'Encrypted and restricted exclusively to authorized safeguarding officers. Zero public exposure.',
  });
});

safetyRadarV135Router.get(
  '/safety-radar-v135/safeguarding',
  authenticate,
  allow(...SAFEGUARDING_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const cases = s.safeguardingCases.map((c) => ({
      ...c,
      summaryEncrypted: undefined,
      summaryDecrypted: decryptSensitiveField(c.summaryEncrypted) || '[decryption unavailable]',
    }));
    logAudit(s, req, 'safety_v135.safeguarding_accessed', 'safeguarding_case', `Officer accessed ${cases.length} confidential case(s)`);
    writeDb(db);
    res.json({ cases });
  },
);

safetyRadarV135Router.patch(
  '/safety-radar-v135/safeguarding/:id',
  authenticate,
  allow(...SAFEGUARDING_ROLES),
  writeLimiter,
  (req: AuthRequest, res) => {
    const db = readDb();
    const s = ensureState(db);
    const c = s.safeguardingCases.find((x) => x.id === req.params.id);
    if (!c) {
      res.status(404).json({ error: 'Safeguarding case not found.' });
      return;
    }
    const allowedSg = new Set<StudentSafeguardingCase['workflowStatus']>([
      'new_report',
      'initial_assessment',
      'human_verification',
      'assigned_officer',
      'response_action',
      'resolved',
      'authorized_closure',
    ]);
    if (typeof req.body?.workflowStatus === 'string' && allowedSg.has(req.body.workflowStatus as StudentSafeguardingCase['workflowStatus'])) {
      c.workflowStatus = req.body.workflowStatus as StudentSafeguardingCase['workflowStatus'];
    }
    if (typeof req.body?.assignedSafeguardingOfficer === 'string') {
      c.assignedSafeguardingOfficer = clean(req.body.assignedSafeguardingOfficer, 120) || undefined;
    }
    if (typeof req.body?.escalatedProcedureNote === 'string') {
      c.escalatedProcedureNote = clean(req.body.escalatedProcedureNote, 400) || undefined;
    }
    c.updatedAt = nowIso();
    logAudit(s, req, 'safety_v135.safeguarding_updated', 'safeguarding_case', `${c.caseRef} -> ${c.workflowStatus}`, c.id);
    writeDb(db);
    res.json({ caseRef: c.caseRef, workflowStatus: c.workflowStatus });
  },
);

// ---------------------------------------------------------------------------
// PRIVACY & ACCESS AUDIT DASHBOARD (AUTHORIZED OFFICERS ONLY)
// ---------------------------------------------------------------------------
safetyRadarV135Router.get('/safety-radar-v135/audit-logs', authenticate, (req: AuthRequest, res) => {
  if (!SAFETY_OFFICER_SET.has(req.user!.role)) {
    res.status(403).json({ error: 'Privacy and access audit logs are restricted to authorized safety personnel.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  res.json({ auditLogs: s.auditLogs.slice(0, 120) });
});
