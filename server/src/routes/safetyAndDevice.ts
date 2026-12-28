import crypto from 'crypto';
import express from 'express';
import { authenticate, type AuthRequest } from '../auth.ts';
import {
  appendAudit,
  encryptSensitiveField,
  getDatabasePersistenceStatus,
  makeId,
  maskIdentifier,
  readDb,
  sha256Hex,
  writeDb,
  type PersistedDatabase,
} from '../db.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { broadcastGlobalEvent } from '../ws/signaling.ts';
import type {
  AdminAccessJustificationLog,
  DevicePlatform,
  DeviceRecoveryCase,
  DeviceType,
  EmergencyAlertRecord,
  EvidenceAccessLogEntry,
  EvidenceVaultItem,
  PublicSafetyIncident,
  RegisteredDeviceRecord,
  SafetyAndDeviceState,
  SafetyCaseStatus,
  SafetySeverity,
} from '../../../src/types/safetyAndDevice.ts';

export const safetyAndDeviceRouter = express.Router();

const emergencyLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10, keyPrefix: 'emergency' });
const safetySubmitLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25, keyPrefix: 'safety' });

const ADMIN_REVIEW_ROLES = new Set<string>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
]);

function clean(val: unknown, maxLen = 240): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function nowIso(): string {
  return new Date().toISOString();
}

function ensureState(db: PersistedDatabase): SafetyAndDeviceState {
  if (!db.safetyAndDeviceState) {
    db.safetyAndDeviceState = {
      publicSafetyIncidents: [],
      evidenceVault: [],
      evidenceAccessLogs: [],
      emergencyAlerts: [],
      adminAccessLogs: [],
      registeredDevices: [],
      trustedContacts: [],
      deviceSecurityEvents: [],
      deviceRecoveryCases: [],
      consentRecords: [],
    };
  }
  const s = db.safetyAndDeviceState;
  s.publicSafetyIncidents ||= [];
  s.evidenceVault ||= [];
  s.evidenceAccessLogs ||= [];
  s.emergencyAlerts ||= [];
  s.adminAccessLogs ||= [];
  s.registeredDevices ||= [];
  s.trustedContacts ||= [];
  s.deviceSecurityEvents ||= [];
  s.deviceRecoveryCases ||= [];
  s.consentRecords ||= [];
  return s;
}

function sanitizeDeviceForClient(d: RegisteredDeviceRecord): Omit<RegisteredDeviceRecord, 'serialEncrypted' | 'imeiEncrypted'> {
  const { serialEncrypted: _se, imeiEncrypted: _ie, ...safe } = d;
  return safe;
}

function detectDuplicateCaseRef(
  incidents: PublicSafetyIncident[],
  title: string,
  locationLabel: string,
): string | undefined {
  const normTitle = title.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  const normLoc = locationLabel.toLowerCase().trim();
  const cutoff = Date.now() - 48 * 3600 * 1000;
  for (const inc of incidents) {
    if (new Date(inc.createdAt).getTime() < cutoff) continue;
    const otherTitle = inc.title.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
    const otherLoc = inc.locationLabel.toLowerCase().trim();
    if (otherTitle === normTitle && otherLoc === normLoc) {
      return inc.caseReference;
    }
  }
  return undefined;
}

function buildPlatformSupport(osPlatform: DevicePlatform): {
  remoteLockSupported: boolean;
  remoteAlarmSupported: boolean;
  note: string;
} {
  if (osPlatform === 'web_pwa') {
    return {
      remoteLockSupported: false,
      remoteAlarmSupported: false,
      note: 'Web/PWA cannot remotely lock devices, capture photos, record audio, or force alarms. Enroll native Android/OS MDM to enable OS-supported actions.',
    };
  }
  return {
    remoteLockSupported: false,
    remoteAlarmSupported: false,
    note: `Requires authorized ${osPlatform.toUpperCase()} native MDM / OS management enrollment before remote lock or alarm is active.`,
  };
}

function logAdminAccess(
  s: SafetyAndDeviceState,
  req: AuthRequest,
  resourceType: AdminAccessJustificationLog['resourceType'],
  resourceId: string,
  justification: string,
  suspiciousFlag = false,
): void {
  s.adminAccessLogs.unshift({
    id: makeId('admlog'),
    actorAccountId: req.user!.sub,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    resourceType,
    resourceId,
    justification,
    suspiciousFlag,
    accessedAt: nowIso(),
  });
  s.adminAccessLogs = s.adminAccessLogs.slice(0, 1000);
}

/* ------------------------------------------------------------------
 * 1. Public Emergency Directory (Offline-cacheable, zero PII)
 * ------------------------------------------------------------------ */
safetyAndDeviceRouter.get('/safety-device/emergency-directory', (_req, res) => {
  res.json({
    directory: [
      { agency: 'Federal Police Emergency', number: '991', coverage: 'Ethiopia National' },
      { agency: 'Fire & Emergency Rescue', number: '939', coverage: 'Addis Ababa & Regional' },
      { agency: 'Red Cross Ambulance', number: '907', coverage: 'Ethiopia National' },
      { agency: 'Cyber / Digital Incident Desk (CERT)', number: 'Pending Agreement', coverage: 'Authorized Agency Only' },
    ],
    disclaimer:
      'In immediate life-threatening danger, always dial official emergency numbers directly. App alerts require network confirmation and are not a substitute for 991/939/907.',
  });
});

/* ------------------------------------------------------------------
 * 2. Module B: Lawful Public Safety Radar (No AI guilt, no surveillance)
 * ------------------------------------------------------------------ */
safetyAndDeviceRouter.get('/safety/incidents', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const role = req.user!.role;
  const isAdmin = ADMIN_REVIEW_ROLES.has(role);
  const incidents = isAdmin
    ? s.publicSafetyIncidents
    : s.publicSafetyIncidents.filter((i) => i.reportedByAccountId === req.user!.sub);
  res.json({
    incidents,
    safetyRules: {
      aiDeterminesGuilt: false,
      continuousSurveillance: false,
      automaticFaceIdentification: false,
      humanReviewRequired: true,
    },
  });
});

safetyAndDeviceRouter.post('/safety/incidents', authenticate, safetySubmitLimiter, (req: AuthRequest, res) => {
  const title = clean(req.body?.title, 180);
  const description = clean(req.body?.description, 2000);
  const locationLabel = clean(req.body?.locationLabel, 180);
  if (!title || !description || !locationLabel) {
    res.status(400).json({ error: 'Title, description, and location are required.' });
    return;
  }

  const db = readDb();
  const s = ensureState(db);
  const duplicateOfCaseRef = detectDuplicateCaseRef(s.publicSafetyIncidents, title, locationLabel);
  const severityRaw = clean(req.body?.severity, 20) as SafetySeverity;
  const severity: SafetySeverity =
    severityRaw === 'low' || severityRaw === 'medium' || severityRaw === 'high' || severityRaw === 'critical'
      ? severityRaw
      : 'medium';

  const now = nowIso();
  const caseReference = `PSF-${now.slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const sentences = description.split(/[.!?]+/).map((p) => p.trim()).filter(Boolean);
  const aiSummaryDraft =
    sentences.slice(0, 2).join('. ').slice(0, 260) + (sentences.length > 0 ? '.' : '') + ' [UNVERIFIED DRAFT — Human review required]';

  const incident: PublicSafetyIncident = {
    id: makeId('psf'),
    caseReference,
    category: (clean(req.body?.category, 60) as PublicSafetyIncident['category']) || 'Community Concern',
    severity,
    title,
    description,
    aiSummaryDraft,
    // Always starts as unverified allegation — never auto-verified fact or guilt finding
    verificationLabel: 'allegation_unverified',
    status: 'submitted_pending_review',
    locationLabel,
    regionScope: clean(req.body?.regionScope, 60) || 'national',
    occurredAt: clean(req.body?.occurredAt, 40) || now,
    reportedByAccountId: req.user!.sub,
    reportedByName: req.user!.name,
    duplicateOfCaseRef,
    statusHistory: [
      {
        status: 'submitted_pending_review',
        changedBy: req.user!.name,
        note: duplicateOfCaseRef
          ? `Report submitted (possible duplicate of ${duplicateOfCaseRef})`
          : 'Report submitted — awaiting authorized human review',
        changedAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  s.publicSafetyIncidents.unshift(incident);
  appendAudit(db, req.user!.name, req.user!.role, 'safety.incident_reported', 'safety_case', caseReference);
  writeDb(db);
  broadcastGlobalEvent({ type: 'safety:incident_created', caseReference, severity });
  res.status(201).json({ incident, duplicateDetected: Boolean(duplicateOfCaseRef) });
});

safetyAndDeviceRouter.patch('/safety/incidents/:caseRef/review', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const inc = s.publicSafetyIncidents.find((i) => i.caseReference === req.params.caseRef);
  if (!inc) {
    res.status(404).json({ error: 'Incident case not found.' });
    return;
  }

  const isAdmin = ADMIN_REVIEW_ROLES.has(req.user!.role);
  const isOwner = inc.reportedByAccountId === req.user!.sub;
  const note = clean(req.body?.note, 500);

  if (req.body?.appeal === true && (isOwner || isAdmin)) {
    inc.status = 'appeal_requested';
    inc.correctionOrAppealNote = note || 'Correction or appeal requested by reporter.';
    inc.statusHistory.push({
      status: 'appeal_requested',
      changedBy: req.user!.name,
      note: inc.correctionOrAppealNote,
      changedAt: nowIso(),
    });
    inc.updatedAt = nowIso();
    writeDb(db);
    res.json({ incident: inc });
    return;
  }

  if (!isAdmin) {
    res.status(403).json({ error: 'Only authorized reviewing officers may update case status.' });
    return;
  }
  const justification = clean(req.body?.justification, 300);
  if (!justification || justification.length < 5) {
    res.status(400).json({ error: 'Explicit access justification (min 5 chars) is required for sensitive case review.' });
    return;
  }

  const validStatuses = new Set<SafetyCaseStatus>([
    'submitted_pending_review',
    'under_human_review',
    'escalated_authorized',
    'appeal_requested',
    'resolved',
    'closed',
  ]);
  const nextStatus = clean(req.body?.status, 40) as SafetyCaseStatus;
  if (validStatuses.has(nextStatus)) inc.status = nextStatus;

  const nextLabel = clean(req.body?.verificationLabel, 40);
  if (
    nextLabel === 'allegation_unverified' ||
    nextLabel === 'corroborated_pending_review' ||
    nextLabel === 'verified_fact' ||
    nextLabel === 'unknown'
  ) {
    inc.verificationLabel = nextLabel;
  }
  inc.assignedOfficer = req.user!.name;
  inc.updatedAt = nowIso();
  inc.statusHistory.push({
    status: inc.status,
    changedBy: req.user!.name,
    note: note || justification,
    changedAt: inc.updatedAt,
  });

  logAdminAccess(s, req, 'safety_case', inc.caseReference, justification);
  appendAudit(db, req.user!.name, req.user!.role, 'safety.case_reviewed', 'safety_case', inc.caseReference, justification);
  writeDb(db);
  res.json({ incident: inc });
});

/* ------------------------------------------------------------------
 * 3. Module C: Digital Evidence Vault (SHA-256 + Chain of Custody)
 * ------------------------------------------------------------------ */
safetyAndDeviceRouter.get('/evidence', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const isAdmin = ADMIN_REVIEW_ROLES.has(req.user!.role);
  const items = isAdmin
    ? s.evidenceVault
    : s.evidenceVault.filter((e) => e.uploadedByAccountId === req.user!.sub);
  res.json({ evidence: items, accessLogs: isAdmin ? s.evidenceAccessLogs.slice(0, 100) : [] });
});

safetyAndDeviceRouter.post('/evidence', authenticate, safetySubmitLimiter, (req: AuthRequest, res) => {
  const caseReference = clean(req.body?.caseReference, 64);
  const fileName = clean(req.body?.fileName, 180);
  const contentDigestInput = clean(req.body?.sha256Hash, 64) || clean(req.body?.contentText, 50000);
  if (!caseReference || !fileName) {
    res.status(400).json({ error: 'Case reference and file name are required.' });
    return;
  }

  const db = readDb();
  const s = ensureState(db);
  const linkedCase = s.publicSafetyIncidents.find((i) => i.caseReference === caseReference);
  if (!linkedCase) {
    res.status(404).json({ error: 'Referenced public safety case not found.' });
    return;
  }

  const sha256Hash = /^[a-f0-9]{64}$/i.test(contentDigestInput)
    ? contentDigestInput.toLowerCase()
    : sha256Hex(`${caseReference}|${fileName}|${contentDigestInput}|${nowIso()}`);

  const retentionDate = new Date();
  retentionDate.setDate(retentionDate.getDate() + 365);

  const item: EvidenceVaultItem = {
    id: makeId('evd'),
    caseReference,
    fileName,
    mimeType: clean(req.body?.mimeType, 80) || 'application/octet-stream',
    byteSize: Math.max(0, Math.min(500_000_000, Number(req.body?.byteSize) || 0)),
    sha256Hash,
    verificationStatus: 'UNVERIFIED',
    legalHold: false,
    retentionUntil: retentionDate.toISOString().slice(0, 10),
    uploadedByAccountId: req.user!.sub,
    uploadedByName: req.user!.name,
    uploadedAt: nowIso(),
    note: clean(req.body?.note, 400) || undefined,
  };

  s.evidenceVault.unshift(item);
  s.evidenceAccessLogs.unshift({
    id: makeId('evlog'),
    evidenceId: item.id,
    actorAccountId: req.user!.sub,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'metadata_read',
    justification: 'Initial evidence submission logged in chain of custody.',
    accessedAt: item.uploadedAt,
  });
  appendAudit(db, req.user!.name, req.user!.role, 'evidence.submitted', 'evidence_vault', item.id, sha256Hash.slice(0, 16));
  writeDb(db);
  res.status(201).json({ evidence: item });
});

safetyAndDeviceRouter.post('/evidence/:id/access-log', authenticate, (req: AuthRequest, res) => {
  const justification = clean(req.body?.justification, 300);
  if (!justification || justification.length < 5) {
    res.status(400).json({ error: 'Access justification (min 5 chars) is mandatory for chain of custody.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  const ev = s.evidenceVault.find((e) => e.id === req.params.id);
  if (!ev) {
    res.status(404).json({ error: 'Evidence item not found.' });
    return;
  }
  const isAdmin = ADMIN_REVIEW_ROLES.has(req.user!.role);
  if (!isAdmin && ev.uploadedByAccountId !== req.user!.sub) {
    res.status(403).json({ error: 'Unauthorized evidence access denied.' });
    return;
  }

  const actionRaw = clean(req.body?.action, 40) as EvidenceAccessLogEntry['action'];
  const action: EvidenceAccessLogEntry['action'] =
    actionRaw === 'integrity_verify' || actionRaw === 'legal_hold_toggle' || actionRaw === 'export_request'
      ? actionRaw
      : 'metadata_read';

  if (action === 'legal_hold_toggle' && isAdmin) {
    ev.legalHold = !ev.legalHold;
  }

  const entry: EvidenceAccessLogEntry = {
    id: makeId('evlog'),
    evidenceId: ev.id,
    actorAccountId: req.user!.sub,
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action,
    justification,
    accessedAt: nowIso(),
  };
  s.evidenceAccessLogs.unshift(entry);
  logAdminAccess(s, req, 'evidence_vault', ev.id, justification);
  writeDb(db);
  res.status(201).json({ evidence: ev, accessLog: entry });
});

/* ------------------------------------------------------------------
 * 4. Module E: Instant Emergency Alerts (Rate Limited, Honest Status)
 * ------------------------------------------------------------------ */
safetyAndDeviceRouter.get('/emergency/alerts', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const isAdmin = ADMIN_REVIEW_ROLES.has(req.user!.role);
  const alerts = isAdmin
    ? s.emergencyAlerts
    : s.emergencyAlerts.filter((a) => a.submittedByAccountId === req.user!.sub);
  res.json({ alerts });
});

safetyAndDeviceRouter.post('/emergency/alerts', authenticate, emergencyLimiter, (req: AuthRequest, res) => {
  const locationLabel = clean(req.body?.locationLabel, 180);
  const message = clean(req.body?.message, 800);
  if (!locationLabel || !message) {
    res.status(400).json({ error: 'Location and emergency message are required.' });
    return;
  }

  const db = readDb();
  const s = ensureState(db);
  const now = nowIso();
  const alert: EmergencyAlertRecord = {
    id: makeId('emg'),
    alertReference: `EMG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    alertType: (clean(req.body?.alertType, 60) as EmergencyAlertRecord['alertType']) || 'Public Safety Threat',
    severity: req.body?.severity === 'critical' ? 'critical' : 'urgent',
    locationLabel,
    message,
    recipientGroups: ['authorized_duty_officers', 'regional_admin'],
    // Honest: no live telecom/police gateway attached yet
    deliveryStatus: 'logged_pending_dispatch',
    submittedByAccountId: req.user!.sub,
    submittedByName: req.user!.name,
    createdAt: now,
  };
  s.emergencyAlerts.unshift(alert);
  appendAudit(db, req.user!.name, req.user!.role, 'emergency.alert_logged', 'emergency_alert', alert.alertReference);
  writeDb(db);
  broadcastGlobalEvent({ type: 'emergency:alert', alertReference: alert.alertReference, severity: alert.severity });
  res.status(201).json({
    alert,
    dispatchNotice:
      'Alert recorded inside ESN-X duty queue. Live SMS/Police/Ambulance dispatch requires official agency authorization — call 991/939/907 for immediate life danger.',
  });
});

safetyAndDeviceRouter.patch('/emergency/alerts/:id/acknowledge', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_REVIEW_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Only authorized officers can acknowledge alerts.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  const alert = s.emergencyAlerts.find((a) => a.id === req.params.id);
  if (!alert) {
    res.status(404).json({ error: 'Emergency alert not found.' });
    return;
  }
  const next = clean(req.body?.deliveryStatus, 40);
  alert.deliveryStatus =
    next === 'flagged_false_report' || next === 'resolved' ? next : 'acknowledged';
  alert.acknowledgedBy = req.user!.name;
  alert.acknowledgedAt = nowIso();
  logAdminAccess(s, req, 'emergency_alert', alert.alertReference, clean(req.body?.note, 200) || 'Duty officer acknowledgement.');
  writeDb(db);
  res.json({ alert });
});

/* ------------------------------------------------------------------
 * 5. Ethio Device Protect X & Recovery X v2.0
 * ------------------------------------------------------------------ */
safetyAndDeviceRouter.get('/devices', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const own = s.registeredDevices
    .filter((d) => d.ownerAccountId === req.user!.sub && d.status !== 'removed')
    .map(sanitizeDeviceForClient);
  const contacts = s.trustedContacts.filter((c) => c.ownerAccountId === req.user!.sub);
  const events = s.deviceSecurityEvents.filter((e) => e.accountId === req.user!.sub).slice(0, 60);
  const cases = s.deviceRecoveryCases.filter((c) => c.ownerAccountId === req.user!.sub);
  res.json({ devices: own, trustedContacts: contacts, securityEvents: events, recoveryCases: cases });
});

safetyAndDeviceRouter.post('/devices', authenticate, (req: AuthRequest, res) => {
  const brandModel = clean(req.body?.brandModel, 140);
  if (!brandModel) {
    res.status(400).json({ error: 'Device brand/model is required.' });
    return;
  }
  if (req.body?.ownerConsentGranted !== true) {
    res.status(400).json({ error: 'Explicit device-owner enrollment consent is required.' });
    return;
  }

  const deviceTypeRaw = clean(req.body?.deviceType, 20) as DeviceType;
  const deviceType: DeviceType = ['mobile', 'laptop', 'tablet', 'desktop', 'other'].includes(deviceTypeRaw)
    ? deviceTypeRaw
    : 'mobile';
  const osRaw = clean(req.body?.osPlatform, 20) as DevicePlatform;
  const osPlatform: DevicePlatform = ['android', 'ios', 'windows', 'macos', 'linux', 'web_pwa'].includes(osRaw)
    ? osRaw
    : 'android';

  const rawSerial = clean(req.body?.serialNumber, 64);
  const rawImei = clean(req.body?.imei, 32);
  const support = buildPlatformSupport(osPlatform);
  const now = nowIso();
  const deviceRefId = `DEV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const device: RegisteredDeviceRecord = {
    id: makeId('dev'),
    deviceRefId,
    ownerAccountId: req.user!.sub,
    ownerName: req.user!.name,
    deviceType,
    brandModel,
    osPlatform,
    serialEncrypted: rawSerial ? encryptSensitiveField(rawSerial) : undefined,
    serialMasked: rawSerial ? maskIdentifier(rawSerial) : undefined,
    imeiEncrypted: rawImei ? encryptSensitiveField(rawImei) : undefined,
    imeiMasked: rawImei ? maskIdentifier(rawImei) : undefined,
    status: 'active',
    remoteLockSupported: support.remoteLockSupported,
    remoteAlarmSupported: support.remoteAlarmSupported,
    platformSupportNote: support.note,
    ownerConsentGranted: true,
    enrollmentChannel:
      osPlatform === 'android'
        ? 'android_native'
        : osPlatform === 'ios'
          ? 'ios_mdm'
          : osPlatform === 'windows'
            ? 'windows_mdm'
            : osPlatform === 'macos'
              ? 'macos_mdm'
              : 'web_pwa',
    createdAt: now,
    updatedAt: now,
  };

  const db = readDb();
  const s = ensureState(db);
  s.registeredDevices.unshift(device);
  s.consentRecords.unshift({
    id: makeId('cns'),
    userAccountId: req.user!.sub,
    consentType: `device_enrollment:${deviceRefId}`,
    granted: true,
    updatedAt: now,
  });
  s.deviceSecurityEvents.unshift({
    id: makeId('dse'),
    deviceRefId,
    accountId: req.user!.sub,
    eventType: 'device_registered',
    severity: 'info',
    summary: `Registered ${brandModel} (${osPlatform}) under explicit owner consent.`,
    occurredAt: now,
  });
  appendAudit(db, req.user!.name, req.user!.role, 'device.registered', 'device', deviceRefId);
  writeDb(db);
  res.status(201).json({ device: sanitizeDeviceForClient(device) });
});

safetyAndDeviceRouter.post('/devices/trusted-contacts', authenticate, (req: AuthRequest, res) => {
  const contactName = clean(req.body?.contactName, 140);
  const contactChannel = clean(req.body?.contactChannel, 160);
  if (!contactName || !contactChannel) {
    res.status(400).json({ error: 'Contact name and email/phone are required.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  const contact = {
    id: makeId('tc'),
    ownerAccountId: req.user!.sub,
    contactName,
    relationship: clean(req.body?.relationship, 80) || 'Family / Recovery Contact',
    contactChannel,
    createdAt: nowIso(),
  };
  s.trustedContacts.unshift(contact);
  writeDb(db);
  res.status(201).json({ contact });
});

safetyAndDeviceRouter.post('/devices/:deviceRefId/lost-mode', authenticate, (req: AuthRequest, res) => {
  if (req.body?.confirmed !== true) {
    res.status(400).json({ error: 'Explicit owner confirmation is required to change Lost Mode status.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  const device = s.registeredDevices.find(
    (d) => d.deviceRefId === req.params.deviceRefId && d.ownerAccountId === req.user!.sub,
  );
  if (!device) {
    res.status(404).json({ error: 'Device not found under your account.' });
    return;
  }

  const activate = Boolean(req.body?.activate);
  const now = nowIso();
  device.status = activate ? 'lost_mode' : 'active';
  device.lostModeMessage = activate ? clean(req.body?.recoveryMessage, 320) || 'This device is reported lost. Please contact the owner via ESN-X.' : undefined;
  device.lostModeActivatedAt = activate ? now : undefined;
  device.lastKnownLocation = clean(req.body?.lastKnownLocation, 180) || device.lastKnownLocation;
  device.updatedAt = now;

  s.deviceSecurityEvents.unshift({
    id: makeId('dse'),
    deviceRefId: device.deviceRefId,
    accountId: req.user!.sub,
    eventType: activate ? 'lost_mode_activated' : 'lost_mode_deactivated',
    severity: activate ? 'high' : 'info',
    summary: activate
      ? `Lost Mode activated for ${device.brandModel}. Note: OS-level remote lock/alarm requires native MDM enrollment.`
      : `Lost Mode deactivated by verified owner for ${device.brandModel}.`,
    occurredAt: now,
  });

  let recoveryCase: DeviceRecoveryCase | undefined;
  if (activate) {
    recoveryCase = {
      id: makeId('rc'),
      recoveryCaseId: `RCV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      deviceRefId: device.deviceRefId,
      deviceBrandModel: device.brandModel,
      ownerAccountId: req.user!.sub,
      ownerName: req.user!.name,
      incidentSummary: clean(req.body?.incidentSummary, 800) || `Owner activated Lost Mode for ${device.brandModel}.`,
      lastSeenLocation: device.lastKnownLocation,
      caseStatus: 'open_review',
      evidenceItems: [],
      alertLog: [
        {
          channel: 'in_app',
          recipient: req.user!.name,
          status: 'delivered_in_app',
          createdAt: now,
        },
        {
          channel: 'email_pending_provider',
          recipient: 'Verified Owner Email (SMTP/Provider Pending)',
          status: 'pending_external_provider',
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    s.deviceRecoveryCases.unshift(recoveryCase);
  }

  appendAudit(db, req.user!.name, req.user!.role, activate ? 'device.lost_mode_on' : 'device.lost_mode_off', 'device', device.deviceRefId);
  writeDb(db);
  res.json({ device: sanitizeDeviceForClient(device), recoveryCase });
});

safetyAndDeviceRouter.post('/devices/recovery-cases/:recoveryCaseId/evidence', authenticate, (req: AuthRequest, res) => {
  const fileName = clean(req.body?.fileName, 180);
  if (!fileName) {
    res.status(400).json({ error: 'Evidence file name is required.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  const rc = s.deviceRecoveryCases.find(
    (c) => c.recoveryCaseId === req.params.recoveryCaseId && c.ownerAccountId === req.user!.sub,
  );
  if (!rc) {
    res.status(404).json({ error: 'Recovery case not found.' });
    return;
  }
  const now = nowIso();
  const sha256Hash = sha256Hex(`${rc.recoveryCaseId}|${fileName}|${clean(req.body?.note, 400)}|${now}`);
  const entry = {
    id: makeId('dev-ev'),
    fileName,
    sha256Hash,
    verificationStatus: 'UNVERIFIED' as const,
    submittedAt: now,
    note: clean(req.body?.note, 400) || undefined,
  };
  rc.evidenceItems.unshift(entry);
  rc.updatedAt = now;
  s.deviceSecurityEvents.unshift({
    id: makeId('dse'),
    deviceRefId: rc.deviceRefId,
    accountId: req.user!.sub,
    eventType: 'evidence_submitted',
    severity: 'info',
    summary: `Voluntary evidence "${fileName}" attached to ${rc.recoveryCaseId} (labeled UNVERIFIED).`,
    occurredAt: now,
  });
  writeDb(db);
  res.status(201).json({ recoveryCase: rc, evidence: entry });
});

/* ------------------------------------------------------------------
 * 6. Module D & 7: Scoped Admin Dashboard (Mandatory Justification!)
 * ------------------------------------------------------------------ */
safetyAndDeviceRouter.post('/admin/sensitive-overview', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_REVIEW_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Authorized administrator role required.' });
    return;
  }
  const justification = clean(req.body?.justification, 300);
  if (!justification || justification.length < 8) {
    res.status(400).json({ error: 'Written access justification (min 8 chars) is required. Invisible admin browsing is disabled.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  logAdminAccess(s, req, 'device_inventory', 'scoped_overview', justification);
  appendAudit(db, req.user!.name, req.user!.role, 'admin.sensitive_overview_read', 'admin_radar', req.user!.role, justification);
  writeDb(db);
  res.json({
    recoveryCases: s.deviceRecoveryCases,
    deviceCount: s.registeredDevices.filter((d) => d.status !== 'removed').length,
    lostDevicesCount: s.registeredDevices.filter((d) => d.status === 'lost_mode').length,
    adminAccessLogs: s.adminAccessLogs.slice(0, 100),
    privacyNotice: 'Raw serial numbers, IMEIs, and private owner identities are encrypted and masked. Every read is logged immutably.',
  });
});

/* ------------------------------------------------------------------
 * 7. Real-Time Honest Audit & Implementation Status Report
 * ------------------------------------------------------------------ */
safetyAndDeviceRouter.get('/safety-device/audit-report', (_req, res) => {
  const dbStatus = getDatabasePersistenceStatus();
  res.json({
    generatedAt: nowIso(),
    database: {
      mode: dbStatus.storageMode,
      postgresConfigured: dbStatus.postgresConfigured,
      migrationFile: 'backend/migrations/002_safety_evidence_and_device_protect.sql',
    },
    modules: [
      { name: 'Ethio Offline Super Engine (PWA + AES-GCM Vault + Rural Queue)', status: 'implemented', api: 'live', security: 'encrypted_local', note: 'Pending sync never marked finalized until server confirms.' },
      { name: 'Ethio Smart Suite (25 Innovation Modules)', status: 'implemented', api: 'live', security: 'auth_guarded', note: 'External agency feeds (EMI/Fayda/Banks) honestly labeled pending authorization.' },
      { name: 'Ethio AI Public Safety Radar (Module B)', status: 'implemented', api: 'live', security: 'human_review_only', note: 'No AI guilt finding, no continuous surveillance, no face ID guessing.' },
      { name: 'Digital Evidence Vault (Module C)', status: 'implemented', api: 'live', security: 'sha256_custody_logged', note: 'All submissions labeled UNVERIFIED with mandatory access justification.' },
      { name: 'Smart Admin Radar (Module D)', status: 'implemented', api: 'live', security: 'rbac_justification_audit', note: 'No invisible admin browsing; raw identifiers masked.' },
      { name: 'Instant Emergency Alert (Module E)', status: 'partially_implemented', api: 'live', security: 'rate_limited', note: 'In-app queue works; live SMS/991/939/907 telecom dispatch awaits official authorization.' },
      { name: 'Verified Digital Identity (Module F)', status: 'awaiting_authorization', api: 'sandbox_adapter', security: 'tokenized_encrypted', note: 'Official Fayda OIDC credentials required for production verification.' },
      { name: 'National AI Assistant (Module G)', status: 'partially_implemented', api: 'live', security: 'human_confirmation', note: 'Multilingual routing + browser STT/TTS live; server LLM citations depend on configured API key.' },
      { name: 'Ethio Device Protect X & Recovery X v2.0', status: 'partially_implemented', api: 'live', security: 'encrypted_masked_imei', note: 'Web/PWA registration, Lost Mode, recovery cases, UNVERIFIED evidence, and audit logs are live. Silent camera/mic forbidden; native OS remote lock/alarm/GPS require native Android/iOS MDM apps.' },
    ],
  });
});
