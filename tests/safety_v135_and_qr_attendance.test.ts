import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPublicSafetyStatusSummary,
  isAuthorizedWorkflowTransition,
} from '../server/src/routes/safetyRadarV135.ts';
import {
  computeSessionDashboardStats,
  detectTokenIssue,
  evaluateAttendanceStatus,
} from '../server/src/routes/qrClassroomAttendance.ts';
import { sha256Hex, type PersistedDatabase } from '../server/src/db.ts';
import type { QrAttendanceRecord } from '../src/types/qrClassroomAttendance.ts';

test('Migration 008 defines all 12 tables for Safety Radar v13.5 and QR Classroom Attendance', () => {
  const sqlPath = path.resolve(process.cwd(), 'backend/migrations/008_safety_radar_v135_and_qr_attendance.sql');
  assert.equal(fs.existsSync(sqlPath), true, 'Migration 008 SQL file must exist');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const requiredTables = [
    'safety_monitoring_zones',
    'safety_radar_incidents',
    'student_safeguarding_cases',
    'safety_privacy_audit_logs',
    'student_devices',
    'student_authenticators',
    'qr_attendance_sessions',
    'attendance_qr_tokens',
    'qr_attendance_records',
    'attendance_security_alerts',
    'attendance_corrections',
    'attendance_qr_audit_logs',
  ];
  for (const tbl of requiredTables) {
    assert.ok(sql.includes(tbl), `Migration 008 missing table: ${tbl}`);
  }
});

test('isAuthorizedWorkflowTransition allows all 8 stages plus false_positive and rejects invalid statuses', () => {
  const valid = [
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
  for (const status of valid) {
    assert.equal(isAuthorizedWorkflowTransition(status), true, `Expected ${status} to be valid`);
  }
  assert.equal(isAuthorizedWorkflowTransition('auto_convict'), false);
  assert.equal(isAuthorizedWorkflowTransition('unknown_stage'), false);
  assert.equal(isAuthorizedWorkflowTransition(''), false);
});

test('buildPublicSafetyStatusSummary hides student PII/safeguarding content and enforces privacy guarantees', () => {
  const mockDb = {
    safetyRadarV135State: {
      zones: [
        {
          id: 'z1',
          zoneCode: 'ZONE-001',
          facilityName: 'Addis Model School Gate',
          zoneType: 'school_gate',
          monitoringSource: 'manual_officer_report',
          privacyNoticeText: 'Visible notice posted at entrance.',
          legalAuthorizationRef: 'AUTH-12',
          authorizationVerified: true,
          covertAudioProhibited: true,
          automatedAccusationProhibited: true,
          retentionDays: 30,
          status: 'active',
          createdByAccountId: 'u1',
          createdAt: new Date().toISOString(),
        },
      ],
      incidents: [],
      safeguardingCases: [
        {
          id: 'sg1',
          caseRef: 'SG-SECRET1',
          reportType: 'bullying',
          severity: 'high',
          reporterMaskedRef: 'RPT-ABCD1234',
          summaryEncrypted: 'ENCRYPTED_MINOR_SECRET_PAYLOAD',
          workflowStatus: 'new_report',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      auditLogs: [],
    },
  } as unknown as PersistedDatabase;

  const summary = buildPublicSafetyStatusSummary(mockDb);
  const serialized = JSON.stringify(summary);
  assert.equal(summary.aggregates.activeMonitoringZones, 1);
  assert.equal(summary.aggregates.confidentialSafeguardingOpenCount, 1);
  assert.equal(serialized.includes('ENCRYPTED_MINOR_SECRET_PAYLOAD'), false);
  assert.equal(serialized.includes('SG-SECRET1'), false);
  assert.equal(serialized.includes('RPT-ABCD1234'), false);
  assert.ok(summary.privacyGuarantees.some((g) => g.toLowerCase().includes('covert')));
  assert.equal(summary.hardwareIntegrationStatus.approvedCameraStreams, 'not_connected_awaiting_authorized_nvr_api');
});

test('evaluateAttendanceStatus accurately computes PRESENT, LATE, PAUSED, CLOSED, and OUTSIDE_WINDOW', () => {
  const opens = Date.UTC(2026, 0, 1, 8, 0, 0);
  const closes = Date.UTC(2026, 0, 1, 8, 45, 0);

  assert.equal(
    evaluateAttendanceStatus({
      nowMs: opens + 5 * 60_000,
      opensAtMs: opens,
      lateAfterMinutes: 10,
      closesAtMs: closes,
      gracePeriodMinutes: 5,
      sessionStatus: 'active',
    }),
    'PRESENT',
  );
  assert.equal(
    evaluateAttendanceStatus({
      nowMs: opens + 15 * 60_000,
      opensAtMs: opens,
      lateAfterMinutes: 10,
      closesAtMs: closes,
      gracePeriodMinutes: 5,
      sessionStatus: 'active',
    }),
    'LATE',
  );
  // Within 5-minute grace period after closesAt -> still LATE
  assert.equal(
    evaluateAttendanceStatus({
      nowMs: closes + 3 * 60_000,
      opensAtMs: opens,
      lateAfterMinutes: 10,
      closesAtMs: closes,
      gracePeriodMinutes: 5,
      sessionStatus: 'active',
    }),
    'LATE',
  );
  // After grace period -> OUTSIDE_WINDOW
  assert.equal(
    evaluateAttendanceStatus({
      nowMs: closes + 6 * 60_000,
      opensAtMs: opens,
      lateAfterMinutes: 10,
      closesAtMs: closes,
      gracePeriodMinutes: 5,
      sessionStatus: 'active',
    }),
    'OUTSIDE_WINDOW',
  );
  assert.equal(
    evaluateAttendanceStatus({
      nowMs: opens + 2 * 60_000,
      opensAtMs: opens,
      lateAfterMinutes: 10,
      closesAtMs: closes,
      gracePeriodMinutes: 5,
      sessionStatus: 'paused',
    }),
    'PAUSED',
  );
  assert.equal(
    evaluateAttendanceStatus({
      nowMs: opens + 2 * 60_000,
      opensAtMs: opens,
      lateAfterMinutes: 10,
      closesAtMs: closes,
      gracePeriodMinutes: 5,
      sessionStatus: 'closed',
    }),
    'CLOSED',
  );
});

test('detectTokenIssue distinguishes ok, invalid, and expired rotating QR tokens', () => {
  const token = 'ROTATE-TOKEN-123';
  const hash = sha256Hex(token);
  const now = Date.now();
  assert.equal(detectTokenIssue({ expectedHash: hash, receivedToken: token, expiresAtMs: now + 10_000, nowMs: now }), 'ok');
  assert.equal(detectTokenIssue({ expectedHash: hash, receivedToken: 'WRONG-TOKEN', expiresAtMs: now + 10_000, nowMs: now }), 'invalid');
  assert.equal(detectTokenIssue({ expectedHash: hash, receivedToken: token, expiresAtMs: now - 1_000, nowMs: now }), 'expired');
  assert.equal(detectTokenIssue({ expectedHash: undefined, receivedToken: token, nowMs: now }), 'invalid');
});

test('computeSessionDashboardStats calculates exact absent, pendingReview, and attendancePct', () => {
  const base = {
    sessionId: 's1',
    sessionTitle: 'Grade 9A · Math',
    gradeLabel: 'Grade 9',
    sectionLabel: 'A',
    subjectName: 'Math',
    deviceHash: 'h',
    verificationNote: 'ok',
    recordedAt: '',
    updatedAt: '',
  };
  const records: QrAttendanceRecord[] = [
    { ...base, id: '1', studentAccountId: 'a1', studentId: 'S1', studentName: 'N1', status: 'PRESENT' },
    { ...base, id: '2', studentAccountId: 'a2', studentId: 'S2', studentName: 'N2', status: 'PRESENT' },
    { ...base, id: '3', studentAccountId: 'a3', studentId: 'S3', studentName: 'N3', status: 'LATE' },
    { ...base, id: '4', studentAccountId: 'a4', studentId: 'S4', studentName: 'N4', status: 'EXCUSED' },
    { ...base, id: '5', studentAccountId: 'a5', studentId: 'S5', studentName: 'N5', status: 'PENDING_REVIEW' },
  ];
  const stats = computeSessionDashboardStats(10, records, 2);
  assert.equal(stats.registered, 10);
  assert.equal(stats.present, 2);
  assert.equal(stats.late, 1);
  assert.equal(stats.excused, 1);
  assert.equal(stats.pendingReview, 1);
  assert.equal(stats.absent, 5);
  assert.equal(stats.alertsCount, 2);
  assert.equal(stats.attendancePct, 40);
});
