export type VerificationLabel =
  | 'allegation_unverified'
  | 'corroborated_pending_review'
  | 'verified_fact'
  | 'unknown';

export type SafetyCaseStatus =
  | 'submitted_pending_review'
  | 'under_human_review'
  | 'escalated_authorized'
  | 'appeal_requested'
  | 'resolved'
  | 'closed';

export type SafetySeverity = 'low' | 'medium' | 'high' | 'critical';

export interface PublicSafetyIncident {
  id: string;
  caseReference: string;
  category:
    | 'Public Hazard'
    | 'Infrastructure Failure'
    | 'Traffic/Road Safety'
    | 'Fraud/Scam Report'
    | 'Community Concern'
    | 'Harassment/Abuse Report'
    | 'Emergency Incident'
    | 'Other';
  severity: SafetySeverity;
  title: string;
  description: string;
  aiSummaryDraft: string;
  verificationLabel: VerificationLabel;
  status: SafetyCaseStatus;
  locationLabel: string;
  regionScope: string;
  occurredAt: string;
  reportedByAccountId: string;
  reportedByName: string;
  duplicateOfCaseRef?: string;
  assignedOfficer?: string;
  correctionOrAppealNote?: string;
  statusHistory: Array<{
    status: SafetyCaseStatus;
    changedBy: string;
    note: string;
    changedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceVaultItem {
  id: string;
  caseReference: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256Hash: string;
  verificationStatus: 'UNVERIFIED' | 'REVIEWED_AUTHENTIC' | 'DISPUTED' | 'REJECTED';
  legalHold: boolean;
  retentionUntil: string;
  uploadedByAccountId: string;
  uploadedByName: string;
  uploadedAt: string;
  note?: string;
}

export interface EvidenceAccessLogEntry {
  id: string;
  evidenceId: string;
  actorAccountId: string;
  actorName: string;
  actorRole: string;
  action: 'metadata_read' | 'integrity_verify' | 'legal_hold_toggle' | 'export_request';
  justification: string;
  accessedAt: string;
}

export interface EmergencyAlertRecord {
  id: string;
  alertReference: string;
  alertType: 'Medical Emergency' | 'Fire/Rescue' | 'Public Safety Threat' | 'Flood/Disaster' | 'Missing Person' | 'Other';
  severity: 'urgent' | 'critical';
  locationLabel: string;
  message: string;
  recipientGroups: string[];
  deliveryStatus: 'queued_offline' | 'logged_pending_dispatch' | 'acknowledged' | 'flagged_false_report' | 'resolved';
  submittedByAccountId: string;
  submittedByName: string;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  createdAt: string;
}

export interface AdminAccessJustificationLog {
  id: string;
  actorAccountId: string;
  actorName: string;
  actorRole: string;
  resourceType: 'safety_case' | 'evidence_vault' | 'device_inventory' | 'identity_ref' | 'emergency_alert';
  resourceId: string;
  justification: string;
  suspiciousFlag: boolean;
  accessedAt: string;
}

export type DevicePlatform = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'web_pwa';
export type DeviceType = 'mobile' | 'laptop' | 'tablet' | 'desktop' | 'other';
export type DeviceStatus = 'active' | 'lost_mode' | 'recovery_review' | 'recovered' | 'removed';

export interface RegisteredDeviceRecord {
  id: string;
  deviceRefId: string;
  ownerAccountId: string;
  ownerName: string;
  deviceType: DeviceType;
  brandModel: string;
  osPlatform: DevicePlatform;
  serialEncrypted?: string;
  serialMasked?: string;
  imeiEncrypted?: string;
  imeiMasked?: string;
  status: DeviceStatus;
  lostModeMessage?: string;
  lostModeActivatedAt?: string;
  lastKnownLocation?: string;
  remoteLockSupported: boolean;
  remoteAlarmSupported: boolean;
  platformSupportNote: string;
  ownerConsentGranted: boolean;
  enrollmentChannel: 'web_pwa' | 'android_native' | 'ios_mdm' | 'windows_mdm' | 'macos_mdm';
  createdAt: string;
  updatedAt: string;
}

export interface TrustedContactItem {
  id: string;
  ownerAccountId: string;
  contactName: string;
  relationship: string;
  contactChannel: string;
  createdAt: string;
}

export interface DeviceSecurityEvent {
  id: string;
  deviceRefId?: string;
  accountId: string;
  eventType:
    | 'device_registered'
    | 'lost_mode_activated'
    | 'lost_mode_deactivated'
    | 'device_removed'
    | 'evidence_submitted'
    | 'recovery_status_changed'
    | 'sensitive_admin_access';
  severity: 'info' | 'warning' | 'high';
  summary: string;
  occurredAt: string;
}

export interface DeviceRecoveryCase {
  id: string;
  recoveryCaseId: string;
  deviceRefId: string;
  deviceBrandModel: string;
  ownerAccountId: string;
  ownerName: string;
  ownerEmailMasked?: string;
  incidentSummary: string;
  lastSeenLocation?: string;
  caseStatus: 'open_review' | 'referred_law_enforcement' | 'recovered' | 'closed';
  assignedOfficer?: string;
  evidenceItems: Array<{
    id: string;
    fileName: string;
    sha256Hash: string;
    verificationStatus: 'UNVERIFIED';
    submittedAt: string;
    note?: string;
  }>;
  alertLog: Array<{
    channel: 'in_app' | 'email_pending_provider' | 'trusted_contact_pending_provider';
    recipient: string;
    status: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface SafetyAndDeviceState {
  publicSafetyIncidents: PublicSafetyIncident[];
  evidenceVault: EvidenceVaultItem[];
  evidenceAccessLogs: EvidenceAccessLogEntry[];
  emergencyAlerts: EmergencyAlertRecord[];
  adminAccessLogs: AdminAccessJustificationLog[];
  registeredDevices: RegisteredDeviceRecord[];
  trustedContacts: TrustedContactItem[];
  deviceSecurityEvents: DeviceSecurityEvent[];
  deviceRecoveryCases: DeviceRecoveryCase[];
  consentRecords: Array<{
    id: string;
    userAccountId: string;
    consentType: string;
    granted: boolean;
    updatedAt: string;
  }>;
}
