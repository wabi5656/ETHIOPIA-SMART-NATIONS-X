export type SafetyWorkflowStatus =
  | 'new_report'
  | 'initial_assessment'
  | 'human_verification'
  | 'assigned_officer'
  | 'evidence_review'
  | 'response_action'
  | 'resolved'
  | 'authorized_closure'
  | 'false_positive';

export type SafetyIncidentCategory =
  | 'fire_smoke'
  | 'possible_altercation'
  | 'crowd_congestion'
  | 'possible_fall'
  | 'assist_request'
  | 'hazard'
  | 'medical_emergency'
  | 'other';

export interface SafetyMonitoringZone {
  id: string;
  zoneCode: string;
  facilityName: string;
  zoneType: 'school_gate' | 'school_corridor' | 'playground' | 'public_square' | 'transit_hub' | 'clinic_entrance' | 'other';
  monitoringSource: 'manual_officer_report' | 'approved_camera_pending_api' | 'fire_smoke_sensor_pending_api';
  privacyNoticeText: string;
  legalAuthorizationRef: string;
  authorizationVerified: boolean;
  covertAudioProhibited: true;
  automatedAccusationProhibited: true;
  retentionDays: number;
  status: 'active' | 'paused' | 'awaiting_hardware_api';
  createdByAccountId: string;
  createdAt: string;
}

export interface SafetyRadarIncidentRecord {
  id: string;
  caseRef: string;
  zoneId?: string;
  facilityName: string;
  sourceKind: 'visual_ai_review' | 'fire_smoke_sensor' | 'crowd_sensor' | 'fall_assist_alert' | 'human_report';
  incidentCategory: SafetyIncidentCategory;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  workflowStatus: SafetyWorkflowStatus;
  description: string;
  evidenceEncrypted?: string;
  evidenceSha256?: string;
  assignedOfficerName?: string;
  locationAuthorized: boolean;
  emergencyLocationNote?: string;
  escalatedToEmergencyServices: boolean;
  humanVerified: boolean;
  retentionExpiresAt: string;
  reportedByAccountId: string;
  history: Array<{ at: string; actorRole: string; status: SafetyWorkflowStatus; note: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface StudentSafeguardingCase {
  id: string;
  caseRef: string;
  schoolId?: string;
  reportType: 'bullying' | 'harassment' | 'threat' | 'emergency_help' | 'wellbeing';
  severity: 'low' | 'moderate' | 'high' | 'critical';
  reporterMaskedRef: string;
  summaryEncrypted: string;
  assignedSafeguardingOfficer?: string;
  workflowStatus: Exclude<SafetyWorkflowStatus, 'evidence_review' | 'false_positive'>;
  escalatedProcedureNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SafetyPrivacyAuditEntry {
  id: string;
  actorAccountId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface SafetyRadarV135State {
  zones: SafetyMonitoringZone[];
  incidents: SafetyRadarIncidentRecord[];
  safeguardingCases: StudentSafeguardingCase[];
  auditLogs: SafetyPrivacyAuditEntry[];
}
