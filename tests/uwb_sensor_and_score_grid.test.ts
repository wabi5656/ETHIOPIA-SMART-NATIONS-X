import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const origCwd = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uems-uwb-sensor-test-'));

let server: Server;
let baseUrl = '';
let teacherToken = '';
let studentToken = '';
let citizenToken = '';
let seededStudentId = '';
let seededStudentId2 = '';
let seededSchoolId = '';
let seededSubjectId = '';
let student1DeviceToken = '';
let student2DeviceToken = '';
let activeUwbSensorCode = 'UWB-GATE-01';

async function reqJson<T = Record<string, unknown>>(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data = {} as T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    // Non-JSON response
  }
  return { status: res.status, data };
}

before(async () => {
  process.chdir(tempDir);
  const { apiRouter } = await import('../server/src/index.ts');
  const dbModule = await import('../server/src/db.ts');
  const authModule = await import('../server/src/auth.ts');

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', apiRouter);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
      }
      resolve();
    });
  });

  const db = dbModule.readDb();
  seededSchoolId = db.students[0]?.schoolId || db.schools[0]?.id || 'sch-001';
  seededStudentId = db.students[0].id;
  seededStudentId2 =
    db.students.find((s) => s.schoolId === seededSchoolId && s.id !== seededStudentId)?.id ||
    db.students[1].id;
  seededSubjectId = db.subjects[0]?.id || 'sub-001';
  activeUwbSensorCode =
    db.biometricDevices.find(
      (d) => d.schoolId === seededSchoolId && d.status === 'active' && d.deviceCode.startsWith('UWB'),
    )?.deviceCode || 'UWB-GATE-01';

  teacherToken = authModule.issueSessionToken('teacher', seededSchoolId, false, {
    sub: 'usr-teacher-uwb',
    name: 'UWB Classroom Teacher',
    username: 'teacher.uwb',
  });
  studentToken = authModule.issueSessionToken('student', seededSchoolId, false, {
    sub: 'usr-student-uwb',
    name: 'Student UWB',
    username: 'student.uwb',
    studentId: seededStudentId,
  });
  citizenToken = authModule.issueSessionToken('citizen', undefined, false, {
    sub: 'usr-citizen-uwb',
    name: 'Citizen User',
    username: 'citizen.uwb',
  });

  const rot1 = await reqJson<{ token?: { tokenPublicId: string } }>('/smart-attendance/tokens/rotate', {
    method: 'POST',
    token: teacherToken,
    body: { studentId: seededStudentId, boundDeviceLabel: 'UWB-Badge-Stu-1' },
  });
  student1DeviceToken = rot1.data.token!.tokenPublicId;

  const rot2 = await reqJson<{ token?: { tokenPublicId: string } }>('/smart-attendance/tokens/rotate', {
    method: 'POST',
    token: teacherToken,
    body: { studentId: seededStudentId2, boundDeviceLabel: 'UWB-Badge-Stu-2' },
  });
  student2DeviceToken = rot2.data.token!.tokenPublicId;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.chdir(origCwd);
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('UWB 10m Automatic Attendance Sensor, AI Proxy ID Holder & 8-Field Score Entry Integration', () => {
  it('returns default UWB 10-meter automatic configuration and supports policy updates', async () => {
    const getRes = await reqJson<{
      config: {
        mode: string;
        enabled: boolean;
        sensor: { type: string; enabled: boolean; radiusMeters: number; distanceUnit: string };
        verification: {
          requireRegisteredStudent: boolean;
          requireRegisteredDevice: boolean;
          requireAuthenticatedSensor: boolean;
          duplicatePrevention: boolean;
        };
        recording: {
          daily: boolean;
          weekly: boolean;
          monthly: boolean;
          annual: boolean;
          storeEntryTime: boolean;
          storeExitTime: boolean;
        };
        fallback: { enabled: boolean; methods: string[] };
      };
    }>(`/smart-attendance/sensor-config?school_id=${seededSchoolId}`, { token: teacherToken });

    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.config.mode, 'automatic');
    assert.equal(getRes.data.config.enabled, true);
    assert.equal(getRes.data.config.sensor.type, 'UWB');
    assert.equal(getRes.data.config.sensor.radiusMeters, 10);
    assert.equal(getRes.data.config.sensor.distanceUnit, 'meters');
    assert.equal(getRes.data.config.verification.requireRegisteredStudent, true);
    assert.equal(getRes.data.config.verification.requireRegisteredDevice, true);
    assert.equal(getRes.data.config.verification.requireAuthenticatedSensor, true);
    assert.equal(getRes.data.config.verification.duplicatePrevention, true);
    assert.equal(getRes.data.config.recording.annual, true);
    assert.deepEqual(getRes.data.config.fallback.methods, ['QR', 'TEACHER_ENTRY']);

    const putRes = await reqJson<{ config: { sensor: { radiusMeters: number } } }>(
      '/smart-attendance/sensor-config',
      {
        method: 'PUT',
        token: teacherToken,
        body: {
          schoolId: seededSchoolId,
          sensor: { type: 'UWB', enabled: true, radiusMeters: 10 },
        },
      },
    );
    assert.equal(putRes.status, 200);
    assert.equal(putRes.data.config.sensor.radiusMeters, 10);
  });

  it('rejects unauthenticated sensor gates, unregistered devices, and directly identifies the holder on cross-student device spoofing', async () => {
    const badSensor = await reqJson<{ error: string }>('/smart-attendance/sensor-events', {
      method: 'POST',
      token: teacherToken,
      body: {
        schoolId: seededSchoolId,
        studentId: seededStudentId,
        deviceId: student1DeviceToken,
        sensorId: 'ROGUE-UNAUTH-SENSOR',
        distanceMeters: 2.1,
        eventType: 'ENTRY',
        eventId: crypto.randomUUID(),
      },
    });
    assert.equal(badSensor.status, 403);

    const unregisteredDev = await reqJson<{ error: string }>('/smart-attendance/sensor-events', {
      method: 'POST',
      token: teacherToken,
      body: {
        schoolId: seededSchoolId,
        studentId: seededStudentId,
        deviceId: 'UNREGISTERED-DEV-999',
        sensorId: activeUwbSensorCode,
        distanceMeters: 1.5,
        eventType: 'ENTRY',
        eventId: crypto.randomUUID(),
      },
    });
    assert.equal(unregisteredDev.status, 403);

    const spoofedDev = await reqJson<{
      error: string;
      cardOwner?: { id: string; fullName: string };
      detectedHolder?: { id: string; fullName: string };
    }>('/smart-attendance/sensor-events', {
      method: 'POST',
      token: teacherToken,
      body: {
        schoolId: seededSchoolId,
        studentId: seededStudentId,
        deviceId: student2DeviceToken,
        sensorId: activeUwbSensorCode,
        distanceMeters: 1.2,
        eventType: 'ENTRY',
        eventId: crypto.randomUUID(),
      },
    });
    assert.equal(spoofedDev.status, 403);
    assert.equal(spoofedDev.data.cardOwner?.id, seededStudentId);
    assert.equal(spoofedDev.data.detectedHolder?.id, seededStudentId2);
    assert.ok(spoofedDev.data.error.includes(spoofedDev.data.detectedHolder!.fullName));

    // AI Proxy ID Holder Endpoint directly identifies card owner vs actual holder in Afaan Oromoo
    const aiProxyRes = await reqJson<{
      mismatchDetected: boolean;
      holderMatchSource: string;
      directAlertMessage: string;
      cardOwner: { id: string; fullName: string };
      detectedHolder: { id: string; fullName: string };
      fraudIncident: {
        incidentType: string;
        suspectedHolderStudentId: string;
        suspectedHolderName: string;
      };
    }>('/biometric/ai-detect-id-holder', {
      method: 'POST',
      token: teacherToken,
      body: {
        scannedCode: spoofedDev.data.cardOwner?.id ? (await import('../server/src/db.ts')).readDb().students.find((s) => s.id === seededStudentId)?.studentCode : '',
        holderDeviceId: student2DeviceToken,
        stationCode: 'EXAM-HALL-A',
        lang: 'om',
      },
    });
    assert.equal(aiProxyRes.status, 200);
    assert.equal(aiProxyRes.data.mismatchDetected, true);
    assert.equal(aiProxyRes.data.holderMatchSource, 'registered_device_token');
    assert.equal(aiProxyRes.data.cardOwner.id, seededStudentId);
    assert.equal(aiProxyRes.data.detectedHolder.id, seededStudentId2);
    assert.ok(aiProxyRes.data.directAlertMessage.includes(aiProxyRes.data.detectedHolder.fullName));
    assert.equal(aiProxyRes.data.fraudIncident.incidentType, 'proxy_id_holder');
    assert.equal(aiProxyRes.data.fraudIncident.suspectedHolderStudentId, seededStudentId2);
  });

  it('ignores out-of-range (>10m) measurements, records ENTRY/EXIT within <=10m, and blocks duplicate event UUID replay', async () => {
    const outOfZone = await reqJson<{ ignoredOutOfZone: boolean; verified: boolean }>(
      '/smart-attendance/sensor-events',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          schoolId: seededSchoolId,
          studentId: seededStudentId,
          deviceId: student1DeviceToken,
          sensorId: activeUwbSensorCode,
          distanceMeters: 11.4,
          eventType: 'ENTRY',
          eventId: crypto.randomUUID(),
        },
      },
    );
    assert.equal(outOfZone.status, 202);
    assert.equal(outOfZone.data.ignoredOutOfZone, true);
    assert.equal(outOfZone.data.verified, false);

    const entryUuid = crypto.randomUUID();
    const entryRes = await reqJson<{
      ok: boolean;
      verified: boolean;
      event: { eventType: string; entryTime?: string; distanceMeters: number; eventId: string };
    }>('/smart-attendance/sensor-events', {
      method: 'POST',
      token: teacherToken,
      body: {
        schoolId: seededSchoolId,
        studentId: seededStudentId,
        deviceId: student1DeviceToken,
        sensorId: activeUwbSensorCode,
        distanceMeters: 9.4,
        eventType: 'ENTRY',
        eventId: entryUuid,
      },
    });
    assert.equal(entryRes.status, 201);
    assert.equal(entryRes.data.verified, true);
    assert.equal(entryRes.data.event.eventType, 'ENTRY');
    assert.ok(entryRes.data.event.entryTime);
    assert.equal(entryRes.data.event.distanceMeters, 9.4);

    // Duplicate eventId UUID replay must be blocked with 409
    const replayRes = await reqJson<{ duplicatePrevented: boolean }>(
      '/smart-attendance/sensor-events',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          schoolId: seededSchoolId,
          studentId: seededStudentId,
          deviceId: student1DeviceToken,
          sensorId: activeUwbSensorCode,
          distanceMeters: 9.4,
          eventType: 'ENTRY',
          eventId: entryUuid,
        },
      },
    );
    assert.equal(replayRes.status, 409);
    assert.equal(replayRes.data.duplicatePrevented, true);

    // Record EXIT event and verify exitTime persisted
    const exitRes = await reqJson<{
      ok: boolean;
      event: { eventType: string; exitTime?: string };
    }>('/smart-attendance/sensor-events', {
      method: 'POST',
      token: teacherToken,
      body: {
        schoolId: seededSchoolId,
        studentId: seededStudentId,
        deviceId: student1DeviceToken,
        sensorId: activeUwbSensorCode,
        distanceMeters: 9.9,
        eventType: 'EXIT',
        eventId: crypto.randomUUID(),
      },
    });
    assert.equal(exitRes.status, 201);
    assert.equal(exitRes.data.event.eventType, 'EXIT');
    assert.ok(exitRes.data.event.exitTime);
  });

  it('supports QR_FALLBACK & TEACHER_ENTRY fallbacks and daily/weekly/monthly/annual summaries', async () => {
    const qrRes = await reqJson<{ event: { eventType: string } }>(
      '/smart-attendance/sensor-events',
      {
        method: 'POST',
        token: teacherToken,
        body: {
          schoolId: seededSchoolId,
          studentId: seededStudentId2,
          eventType: 'QR_FALLBACK',
          eventId: crypto.randomUUID(),
          note: 'Student badge battery low',
        },
      },
    );
    assert.equal(qrRes.status, 201);
    assert.equal(qrRes.data.event.eventType, 'QR_FALLBACK');

    for (const period of ['daily', 'weekly', 'monthly', 'annual'] as const) {
      const rep = await reqJson<{
        period: string;
        recordingEnabled: boolean;
        totals: { present: number; entryCount: number; exitCount: number; fallbackCount: number };
        periodBreakdown: Record<'daily' | 'weekly' | 'monthly' | 'annual', { totalEvents: number }>;
      }>(`/smart-attendance/reports/summary?period=${period}&school_id=${seededSchoolId}`, {
        token: teacherToken,
      });
      assert.equal(rep.status, 200);
      assert.equal(rep.data.period, period);
      assert.equal(rep.data.recordingEnabled, true);
      assert.ok(rep.data.totals.entryCount >= 1);
      assert.ok(rep.data.totals.exitCount >= 1);
      assert.ok(rep.data.totals.fallbackCount >= 1);
      assert.ok(rep.data.periodBreakdown.annual.totalEvents >= 3);
    }
  });

  it('enforces RBAC workspace projection isolation for UWB configs and events', async () => {
    const anonWs = await reqJson<{
      attendanceSensorConfigs: unknown[];
      attendanceSensorEvents: unknown[];
    }>('/workspace');
    assert.equal(anonWs.status, 200);
    assert.equal(anonWs.data.attendanceSensorConfigs.length, 0);
    assert.equal(anonWs.data.attendanceSensorEvents.length, 0);

    const stuWs = await reqJson<{
      attendanceSensorConfigs: unknown[];
      attendanceSensorEvents: Array<{ studentId: string }>;
    }>('/workspace', { token: studentToken });
    assert.equal(stuWs.status, 200);
    assert.equal(stuWs.data.attendanceSensorConfigs.length, 0);
    assert.ok(stuWs.data.attendanceSensorEvents.every((ev) => ev.studentId === seededStudentId));

    const citWs = await reqJson<{
      attendanceSensorConfigs: unknown[];
      attendanceSensorEvents: unknown[];
    }>('/workspace', { token: citizenToken });
    assert.equal(citWs.status, 200);
    assert.equal(citWs.data.attendanceSensorConfigs.length, 0);
    assert.equal(citWs.data.attendanceSensorEvents.length, 0);
  });

  it('persists all 8 continuous-assessment, mid, and final score components summing to /100', async () => {
    const res = await reqJson<{
      mark: {
        score: number;
        maxScore: number;
        caBreakdown: {
          assessment: number;
          quiz: number;
          classActivity: number;
          examination: number;
          presentation: number;
          project: number;
        };
        midScore: number;
        finalScore: number;
      };
    }>('/marks', {
      method: 'POST',
      token: teacherToken,
      body: {
        studentId: seededStudentId,
        subjectId: seededSubjectId,
        academicYear: '2026/2027',
        term: 'Term 1',
        assessment: '8-Field Full Term',
        caBreakdown: {
          assessment: 4.5,
          quiz: 4.5,
          classActivity: 9,
          examination: 4.5,
          presentation: 9,
          project: 4.5,
        },
        midScore: 18,
        finalScore: 37,
        maxScore: 100,
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.mark.score, 91);
    assert.equal(res.data.mark.maxScore, 100);
    assert.equal(res.data.mark.midScore, 18);
    assert.equal(res.data.mark.finalScore, 37);
    assert.equal(res.data.mark.caBreakdown.classActivity, 9);
    assert.equal(res.data.mark.caBreakdown.presentation, 9);
  });
});
