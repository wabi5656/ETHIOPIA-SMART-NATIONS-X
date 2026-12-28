export type QrAttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'PENDING_REVIEW' | 'EXCUSED';

export type QrAlertType =
  | 'duplicate_submission'
  | 'multi_device_attempt'
  | 'expired_qr_token'
  | 'invalid_qr_token'
  | 'unauthorized_student_id_mismatch'
  | 'outside_session_window';

export interface StudentDeviceBinding {
  id: string;
  studentAccountId: string;
  studentId: string;
  deviceFingerprintHash: string;
  deviceLabel: string;
  platform: string;
  status: 'active' | 'pending_change_approval' | 'revoked';
  registeredAt: string;
  lastSeenAt?: string;
}

export interface QrAttendanceSession {
  id: string;
  sessionCode: string;
  schoolId: string;
  gradeLabel: string;
  sectionLabel: string;
  subjectName: string;
  classTitle: string;
  teacherAccountId: string;
  teacherName: string;
  registeredStudentCount: number;
  opensAt: string;
  lateAfterMinutes: number;
  gracePeriodMinutes: number;
  closesAt: string;
  qrRotationSeconds: number;
  sessionStatus: 'scheduled' | 'active' | 'paused' | 'closed';
  currentTokenValue?: string;
  currentTokenHash?: string;
  currentTokenExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QrAttendanceRecord {
  id: string;
  sessionId: string;
  sessionTitle: string;
  gradeLabel: string;
  sectionLabel: string;
  subjectName: string;
  studentAccountId: string;
  studentId: string;
  studentName: string;
  deviceHash: string;
  status: QrAttendanceStatus;
  verificationNote: string;
  clientSubmissionId?: string;
  recordedAt: string;
  updatedAt: string;
}

export interface QrAttendanceSecurityAlert {
  id: string;
  sessionId: string;
  studentAccountId?: string;
  studentId?: string;
  studentNamePrivate?: string;
  alertType: QrAlertType;
  severity: 'low' | 'medium' | 'high';
  details: string;
  reviewed: boolean;
  reviewedByName?: string;
  createdAt: string;
}

export interface QrAttendanceCorrection {
  id: string;
  recordId: string;
  sessionId: string;
  previousStatus: QrAttendanceStatus;
  newStatus: QrAttendanceStatus;
  reason: string;
  requestedByRole: string;
  changedByName: string;
  createdAt: string;
}

export interface QrAttendanceAuditEntry {
  id: string;
  sessionId?: string;
  actorAccountId: string;
  actorRole: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface QrClassroomAttendanceState {
  devices: StudentDeviceBinding[];
  sessions: QrAttendanceSession[];
  records: QrAttendanceRecord[];
  alerts: QrAttendanceSecurityAlert[];
  corrections: QrAttendanceCorrection[];
  auditLogs: QrAttendanceAuditEntry[];
}
