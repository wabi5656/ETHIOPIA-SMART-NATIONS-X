import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';

test('Migration 002 defines all required Public Safety, Evidence, and Device Protect tables', () => {
  const sqlPath = path.resolve(process.cwd(), 'backend/migrations/002_safety_evidence_and_device_protect.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const requiredTables = [
    'consent_records',
    'incident_reports',
    'incident_evidence',
    'evidence_access_logs',
    'case_assignments',
    'case_status_history',
    'emergency_alerts',
    'notification_records',
    'integration_registry',
    'synchronization_queue',
    'device_owners',
    'registered_devices',
    'device_enrollments',
    'lost_device_reports',
    'security_events',
    'device_alerts',
    'device_recovery_cases',
    'trusted_contacts',
    'administrator_access_logs',
    'user_consents',
  ];
  for (const tbl of requiredTables) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl} in migration 002`);
  }
});

test('All 25 Ethio Smart Suite catalog entries exist and are uniquely numbered 1..25', async () => {
  const { ETHIO_SMART_SUITE_CATALOG } = await import('../src/data/ethioSmartSuiteCatalog.ts');
  assert.equal(ETHIO_SMART_SUITE_CATALOG.length, 25);
  const nums = new Set(ETHIO_SMART_SUITE_CATALOG.map((e) => e.number));
  for (let i = 1; i <= 25; i++) {
    assert.ok(nums.has(i), `Missing Smart Suite number ${i}`);
  }
});

test('Safety & Device Protect route enforces lawful rules and masks sensitive fields', () => {
  const routeFile = fs.readFileSync(path.resolve(process.cwd(), 'server/src/routes/safetyAndDevice.ts'), 'utf8');
  assert.ok(routeFile.includes('encryptSensitiveField(rawSerial)'));
  assert.ok(routeFile.includes('encryptSensitiveField(rawImei)'));
  assert.ok(routeFile.includes("verificationLabel: 'allegation_unverified'"));
  assert.ok(routeFile.includes("verificationStatus: 'UNVERIFIED'"));
  assert.ok(routeFile.includes('aiDeterminesGuilt: false'));
  assert.ok(routeFile.includes('continuousSurveillance: false'));
  assert.ok(routeFile.includes('automaticFaceIdentification: false'));
  assert.ok(routeFile.includes('remoteLockSupported: false'));
  assert.ok(routeFile.includes('remoteAlarmSupported: false'));
});
