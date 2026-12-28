import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bluetooth,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Fingerprint,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Printer,
  QrCode,
  Radio,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  UserCheck,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  AttendanceSensorConfig,
  AttendanceSensorEvent,
  AttendanceStatus,
  IdentityFraudIncident,
  Language,
  ModuleKey,
  UserRole,
  WorkspaceData,
} from '../../types/uems.ts';

interface BiometricViewProps {
  workspace: WorkspaceData;
  lang: Language;
  currentRole: UserRole;
  selectedSchoolId: string;
  authToken?: string | null;
  onNavigate?: (module: ModuleKey) => void;
  onProvisionDevice: (payload: {
    schoolId: string;
    deviceCode: string;
    deviceName: string;
    deviceType: 'fingerprint' | 'face' | 'multi';
  }) => Promise<{ deviceCode: string; deviceTokenOnce: string } | null>;
  onGrantConsent: (payload: {
    studentId: string;
    guardianName: string;
    guardianRelationship: string;
    consentMethod: 'signed_form' | 'in_person' | 'verified_digital';
  }) => Promise<boolean>;
  onWithdrawConsent: (consentId: string) => Promise<boolean>;
  onEnrollBiometric: (payload: {
    studentId: string;
    method: 'fingerprint' | 'face';
    vendorReference: string;
  }) => Promise<boolean>;
  onManualAttendance: (studentId: string, date: string, status: AttendanceStatus) => Promise<boolean>;
  onRefreshWorkspace: () => Promise<void>;
}

type BioTab = 'smart-ble' | 'consents' | 'qr-scanner' | 'devices' | 'simulator' | 'logs';

function playPrivacySafeAudioCue(
  alertType: 'duplicate_id' | 'uncertain_identity' | 'manual_confirmation' | 'device_collision',
  volume: number,
  muted: boolean,
) {
  if (muted || typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const tones =
      alertType === 'duplicate_id' || alertType === 'device_collision'
        ? [880, 660, 880]
        : [587, 740];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.value = Math.max(0.02, Math.min(1, volume)) * 0.18;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const start = ctx.currentTime + idx * 0.14;
      osc.start(start);
      osc.stop(start + 0.11);
    });
  } catch {
    // Ignore autoplay gesture restrictions gracefully
  }
}

interface QrVerifiedStudentPreview {
  id: string;
  studentUuid: string;
  studentCode: string;
  fullName: string;
  gradeLevel: string;
  section: string;
  schoolId: string;
  photoDataUrl: string | null;
  status: string;
}

async function computeHmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await window.crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const BiometricView: React.FC<BiometricViewProps> = ({
  workspace,
  lang,
  currentRole,
  selectedSchoolId,
  authToken,
  onNavigate,
  onProvisionDevice,
  onGrantConsent,
  onWithdrawConsent,
  onEnrollBiometric,
  onManualAttendance,
  onRefreshWorkspace,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<BioTab>('smart-ble');
  const [busy, setBusy] = useState(false);

  // Smart 20m BLE Attendance Console State
  const activeSchoolDefault =
    selectedSchoolId && selectedSchoolId !== 'all'
      ? selectedSchoolId
      : workspace.schools[0]?.id || 'sch-001';
  const [bleGrade, setBleGrade] = useState(workspace.students[0]?.gradeLevel || 'Grade 10');
  const [bleSection, setBleSection] = useState(workspace.students[0]?.section || 'S1');
  const [bleSubjectId, setBleSubjectId] = useState(workspace.subjects[0]?.id || 'sub-001');
  const [bleZoneName, setBleZoneName] = useState('Main Classroom Block (20m Zone)');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    workspace.smartAttendanceSessions?.[0]?.id || '',
  );
  const [bleFeedback, setBleFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  // BLE Calibration State
  const existingCal = (workspace.bleCalibrations || []).find((c) => c.schoolId === activeSchoolDefault);
  const [calRadius, setCalRadius] = useState(existingCal?.nominalRadiusMeters ?? 20);
  const [calTxPower, setCalTxPower] = useState(existingCal?.txPowerDbm ?? -59);
  const [calPresentDbm, setCalPresentDbm] = useState(existingCal?.rssiThresholdPresentDbm ?? -76);
  const [calUncertainDbm, setCalUncertainDbm] = useState(existingCal?.rssiThresholdUncertainDbm ?? -88);
  const [calPathLoss, setCalPathLoss] = useState(existingCal?.pathLossExponent ?? 2.4);

  // BLE Rotating Token & Proximity Simulator
  const [tokenStudentId, setTokenStudentId] = useState(workspace.students[0]?.id || '');
  const [tokenDeviceLabel, setTokenDeviceLabel] = useState('Android BLE Pass · Device-01');
  const [simBleTokenId, setSimBleTokenId] = useState(
    workspace.studentBleTokens?.[0]?.tokenPublicId || '',
  );
  const [simBleRssi, setSimBleRssi] = useState(-64);
  const [simBleLate, setSimBleLate] = useState(false);

  // Privacy-safe Web Audio API Alert Settings
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.8);

  // Manual teacher confirmation / correction state
  const [corrStudentId, setCorrStudentId] = useState(workspace.students[0]?.id || '');
  const [corrStatus, setCorrStatus] = useState<AttendanceStatus>('Present');
  const [corrReason, setCorrReason] = useState('');

  // UWB 10-Meter Automatic Sensor Config, Event Dispatch & Period Summary State
  const existingUwbCfg =
    (workspace.attendanceSensorConfigs || []).find((c) => c.schoolId === activeSchoolDefault) ||
    workspace.attendanceSensorConfigs?.[0];
  const [uwbMode, setUwbMode] = useState<'automatic' | 'manual'>(existingUwbCfg?.mode ?? 'automatic');
  const [uwbEnabled, setUwbEnabled] = useState<boolean>(existingUwbCfg?.enabled ?? true);
  const [uwbSensorType, setUwbSensorType] = useState<'UWB' | 'BLE'>(existingUwbCfg?.sensor.type ?? 'UWB');
  const [uwbSensorEnabled, setUwbSensorEnabled] = useState<boolean>(existingUwbCfg?.sensor.enabled ?? true);
  const [uwbRadiusMeters, setUwbRadiusMeters] = useState<number>(existingUwbCfg?.sensor.radiusMeters ?? 10);
  const [uwbReqStudent, setUwbReqStudent] = useState<boolean>(
    existingUwbCfg?.verification.requireRegisteredStudent ?? true,
  );
  const [uwbReqDevice, setUwbReqDevice] = useState<boolean>(
    existingUwbCfg?.verification.requireRegisteredDevice ?? true,
  );
  const [uwbReqSensorAuth, setUwbReqSensorAuth] = useState<boolean>(
    existingUwbCfg?.verification.requireAuthenticatedSensor ?? true,
  );
  const [uwbDupPrevent, setUwbDupPrevent] = useState<boolean>(
    existingUwbCfg?.verification.duplicatePrevention ?? true,
  );
  const [uwbRecDaily, setUwbRecDaily] = useState<boolean>(existingUwbCfg?.recording.daily ?? true);
  const [uwbRecWeekly, setUwbRecWeekly] = useState<boolean>(existingUwbCfg?.recording.weekly ?? true);
  const [uwbRecMonthly, setUwbRecMonthly] = useState<boolean>(existingUwbCfg?.recording.monthly ?? true);
  const [uwbRecAnnual, setUwbRecAnnual] = useState<boolean>(existingUwbCfg?.recording.annual ?? true);
  const [uwbStoreEntry, setUwbStoreEntry] = useState<boolean>(existingUwbCfg?.recording.storeEntryTime ?? true);
  const [uwbStoreExit, setUwbStoreExit] = useState<boolean>(existingUwbCfg?.recording.storeExitTime ?? true);
  const [uwbFallbackEnabled, setUwbFallbackEnabled] = useState<boolean>(
    existingUwbCfg?.fallback.enabled ?? true,
  );
  const [uwbFallbackMethods, setUwbFallbackMethods] = useState<Array<'QR' | 'TEACHER_ENTRY'>>(
    existingUwbCfg?.fallback.methods ?? ['QR', 'TEACHER_ENTRY'],
  );

  const defaultStudent = workspace.students.find((s) => s.schoolId === activeSchoolDefault) || workspace.students[0];
  const defaultStudentToken = (workspace.studentBleTokens || []).find(
    (tk) => tk.studentId === defaultStudent?.id && tk.status === 'active',
  );
  const defaultActiveSensor =
    workspace.biometricDevices.find(
      (d) => d.schoolId === activeSchoolDefault && d.status === 'active' && d.deviceCode.startsWith('UWB'),
    ) ||
    workspace.biometricDevices.find((d) => d.schoolId === activeSchoolDefault && d.status === 'active');

  const [uwbEvStudentId, setUwbEvStudentId] = useState(defaultStudent?.id || '');
  const [uwbEvDeviceId, setUwbEvDeviceId] = useState(defaultStudentToken?.tokenPublicId || '');
  const [uwbEvSensorId, setUwbEvSensorId] = useState(defaultActiveSensor?.deviceCode || 'UWB-GATE-01');
  const [uwbEvType, setUwbEvType] = useState<AttendanceSensorEvent['eventType']>('ENTRY');
  const [uwbEvDistance, setUwbEvDistance] = useState<number>(2.4);
  const [uwbEvUuid, setUwbEvUuid] = useState<string>(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `uwb-${Date.now()}`,
  );
  const [uwbReportPeriod, setUwbReportPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'annual'>('daily');
  const [uwbReportSummary, setUwbReportSummary] = useState<{
    period: 'daily' | 'weekly' | 'monthly' | 'annual';
    recordingEnabled: boolean;
    totals: {
      totalRecords: number;
      present: number;
      late: number;
      absent: number;
      excused: number;
      attendanceRatePct: number;
      totalEvents: number;
      verifiedSensorEvents: number;
      entryCount: number;
      exitCount: number;
      fallbackCount: number;
    };
    periodBreakdown: Record<
      'daily' | 'weekly' | 'monthly' | 'annual',
      { present: number; totalEvents: number; entryCount: number; exitCount: number; attendanceRatePct: number }
    >;
    recentSensorEvents: AttendanceSensorEvent[];
  } | null>(null);
  const [uwbFeedback, setUwbFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const studentMap = useMemo(
    () => new Map(workspace.students.map((s) => [s.id, s])),
    [workspace.students],
  );
  const deviceMap = useMemo(
    () => new Map(workspace.biometricDevices.map((d) => [d.id, d])),
    [workspace.biometricDevices],
  );
  const grantedStudentIds = useMemo(
    () =>
      new Set(
        workspace.biometricConsents
          .filter((c) => c.consentStatus === 'granted')
          .map((c) => c.studentId),
      ),
    [workspace.biometricConsents],
  );

  // Consent form
  const [consentStudentId, setConsentStudentId] = useState(workspace.students[0]?.id || '');
  const [guardianName, setGuardianName] = useState('');
  const [guardianRelationship, setGuardianRelationship] = useState('Parent / Guardian');
  const [consentMethod, setConsentMethod] = useState<'signed_form' | 'in_person' | 'verified_digital'>('signed_form');

  // Device & Enrollment forms
  const defaultSchoolId =
    selectedSchoolId && selectedSchoolId !== 'all'
      ? selectedSchoolId
      : workspace.schools[0]?.id || 'sch-001';
  const [deviceSchoolId, setDeviceSchoolId] = useState(defaultSchoolId);
  const [deviceCode, setDeviceCode] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [deviceType, setDeviceType] = useState<'fingerprint' | 'face' | 'multi'>('multi');
  const [provisionedTokenBanner, setProvisionedTokenBanner] = useState<{
    deviceCode: string;
    token: string;
  } | null>(null);

  const [enrollStudentId, setEnrollStudentId] = useState(workspace.students[0]?.id || '');
  const [enrollMethod, setEnrollMethod] = useState<'fingerprint' | 'face'>('fingerprint');
  const [vendorReference, setVendorReference] = useState('');

  // Simulator & Manual fallback
  const [simDeviceCode, setSimDeviceCode] = useState('');
  const [simDeviceToken, setSimDeviceToken] = useState('');
  const [simMethod, setSimMethod] = useState<'fingerprint' | 'face'>('fingerprint');
  const [simVendorRef, setSimVendorRef] = useState(
    workspace.studentBiometrics.find((b) => b.status === 'active')?.vendorReference || 'ZK-FIN-99201',
  );
  const [simStatus, setSimStatus] = useState<'Present' | 'Late'>('Present');
  const [simResult, setSimResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [manualStudentId, setManualStudentId] = useState(workspace.students[0]?.id || '');
  const [manualDate, setManualDate] = useState(new Date().toISOString().slice(0, 10));
  const [manualStatus, setManualStatus] = useState<AttendanceStatus>('Present');

  // QR Student ID Card Attendance + Photo Verification + Fraud Human Review
  const [qrScannedCode, setQrScannedCode] = useState(
    workspace.idCards?.[0]?.verificationCode || workspace.students[0]?.studentCode || '',
  );
  const [qrStationCode, setQrStationCode] = useState('MAIN-GATE-01');
  const [qrAttendanceStatus, setQrAttendanceStatus] = useState<'Present' | 'Late'>('Present');
  const [qrVerifiedPreview, setQrVerifiedPreview] = useState<QrVerifiedStudentPreview | null>(null);
  const [qrFeedback, setQrFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // AI Proxy / Borrowed ID Card Holder Identification State
  const [proxyHolderStudentId, setProxyHolderStudentId] = useState('');
  const [proxyHolderDeviceId, setProxyHolderDeviceId] = useState('');
  const [proxyHolderNote, setProxyHolderNote] = useState('');
  const [proxyPhotoDataUrl, setProxyPhotoDataUrl] = useState('');
  const [proxyBusy, setProxyBusy] = useState(false);
  const [proxyResult, setProxyResult] = useState<{
    mismatchDetected: boolean;
    holderMatchSource: string;
    aiStatus: string;
    aiModel: string | null;
    aiError: string | null;
    directAlertMessage: string | null;
    aiResult?: {
      confidence?: string;
      recommendedAction?: string;
      reasoning?: string;
    } | null;
    cardOwner?: { fullName: string; studentCode: string; gradeSection: string };
    detectedHolder?: { fullName: string; studentCode: string; gradeSection: string } | null;
  } | null>(null);

  const fraudIncidents: IdentityFraudIncident[] = workspace.identityFraudIncidents || [];

  const canManageAdmin =
    currentRole === 'national_admin' ||
    currentRole === 'regional_admin' ||
    currentRole === 'school_admin' ||
    currentRole === 'director' ||
    currentRole === 'viewer';

  const handleGrantConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    const sid = consentStudentId || workspace.students[0]?.id;
    if (!sid) return;
    setBusy(true);
    const stu = studentMap.get(sid);
    const ok = await onGrantConsent({
      studentId: sid,
      guardianName: guardianName.trim() || stu?.guardianName || 'Guardian',
      guardianRelationship: guardianRelationship.trim() || 'Parent / Guardian',
      consentMethod,
    });
    setBusy(false);
    if (ok) {
      setGuardianName('');
    }
  };

  const handleProvisionDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await onProvisionDevice({
      schoolId: deviceSchoolId,
      deviceCode: deviceCode.trim(),
      deviceName: deviceName.trim(),
      deviceType,
    });
    setBusy(false);
    if (res) {
      setProvisionedTokenBanner({ deviceCode: res.deviceCode, token: res.deviceTokenOnce });
      setSimDeviceCode(res.deviceCode);
      setSimDeviceToken(res.deviceTokenOnce);
      setDeviceCode('');
      setDeviceName('');
    }
  };

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    const sid = enrollStudentId || workspace.students[0]?.id;
    if (!sid) return;
    setBusy(true);
    const ok = await onEnrollBiometric({
      studentId: sid,
      method: enrollMethod,
      vendorReference: vendorReference.trim(),
    });
    setBusy(false);
    if (ok) {
      setVendorReference('');
    }
  };

  const handleSimulateSignedEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimResult(null);
    if (!simDeviceCode.trim() || !simDeviceToken.trim() || !simVendorRef.trim()) {
      setSimResult({
        ok: false,
        message: 'Provision a terminal first (to obtain a live device token) or enter valid device credentials.',
      });
      return;
    }

    setBusy(true);
    try {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const payload = {
        eventId: `evt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        method: simMethod,
        vendorReference: simVendorRef.trim(),
        checkInAt: new Date().toISOString(),
        status: simStatus,
      };
      const rawBody = JSON.stringify(payload);
      const signature = await computeHmacSha256Hex(simDeviceToken.trim(), `${timestamp}.${rawBody}`);

      const response = await fetch('/api/biometric/events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Code': simDeviceCode.trim().toUpperCase(),
          'X-Device-Token': simDeviceToken.trim(),
          'X-Device-Timestamp': timestamp,
          'X-Device-Signature': signature,
        },
        body: rawBody,
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        deduplicated?: boolean;
        error?: string;
      };
      if (!response.ok) {
        setSimResult({ ok: false, message: data.error || 'Signed biometric event rejected.' });
      } else {
        setSimResult({
          ok: true,
          message: data.deduplicated
            ? 'Signed event accepted (daily attendance already recorded today).'
            : 'HMAC-SHA256 verified and attendance recorded.',
        });
        await onRefreshWorkspace();
      }
    } catch {
      setSimResult({ ok: false, message: 'Network error dispatching signed hardware event.' });
    } finally {
      setBusy(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sid = manualStudentId || workspace.students[0]?.id;
    if (!sid) return;
    setBusy(true);
    await onManualAttendance(sid, manualDate, manualStatus);
    setBusy(false);
  };

  const handleQrVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setQrFeedback({ ok: false, message: 'Sign in first to run verified QR ID card attendance.' });
      return;
    }
    setBusy(true);
    setQrFeedback(null);
    setQrVerifiedPreview(null);
    try {
      const res = await fetch('/api/biometric/qr-attendance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          scannedCode: qrScannedCode.trim(),
          stationCode: qrStationCode,
          schoolId: selectedSchoolId,
          mode: 'verify_only',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        student?: QrVerifiedStudentPreview;
        error?: string;
      };
      if (!res.ok || !data.student) {
        setQrFeedback({ ok: false, message: data.error || 'QR verification failed.' });
        await onRefreshWorkspace();
        return;
      }
      setQrVerifiedPreview(data.student);
      setQrFeedback({
        ok: true,
        message: 'ID card recognized. Visually match the student photo below before confirming check-in.',
      });
    } catch {
      setQrFeedback({ ok: false, message: 'Network error verifying QR ID card.' });
    } finally {
      setBusy(false);
    }
  };

  const handleQrDecision = async (confirmPhotoMatch: boolean) => {
    if (!authToken) return;
    setBusy(true);
    setQrFeedback(null);
    try {
      const res = await fetch('/api/biometric/qr-attendance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          scannedCode: qrScannedCode.trim(),
          stationCode: qrStationCode,
          schoolId: selectedSchoolId,
          mode: 'check_in',
          status: qrAttendanceStatus,
          confirmPhotoMatch,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        deduplicated?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setQrFeedback({ ok: false, message: data.error || 'Check-in blocked and logged for human review.' });
      } else {
        setQrFeedback({
          ok: true,
          message: data.deduplicated
            ? 'Student already checked in today (deduplicated).'
            : `Attendance recorded cleanly at ${qrStationCode} after photo confirmation.`,
        });
        setQrVerifiedPreview(null);
      }
      await onRefreshWorkspace();
    } catch {
      setQrFeedback({ ok: false, message: 'Network error finalizing QR attendance.' });
    } finally {
      setBusy(false);
    }
  };

  const handleResolveIncident = async (
    incidentId: string,
    status: 'cleared' | 'confirmed_fraud',
  ) => {
    if (!authToken) return;
    const resolutionNote = (reviewNotes[incidentId] || '').trim() || `Human officer marked ${status}.`;
    setBusy(true);
    try {
      const res = await fetch(`/api/biometric/fraud-incidents/${encodeURIComponent(incidentId)}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status, resolutionNote }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setQrFeedback({ ok: false, message: data.error || 'Could not resolve incident.' });
      } else {
        setQrFeedback({ ok: true, message: `Incident resolved as ${status} by human officer.` });
      }
      await onRefreshWorkspace();
    } finally {
      setBusy(false);
    }
  };

  const handleProxyPhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProxyPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunAiProxyCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setQrFeedback({ ok: false, message: 'Sign in first to run AI proxy ID holder identification.' });
      return;
    }
    if (!qrScannedCode.trim()) {
      setQrFeedback({ ok: false, message: 'Enter or select the scanned ID Card code first.' });
      return;
    }
    setProxyBusy(true);
    setProxyResult(null);
    setQrFeedback(null);
    try {
      const res = await fetch('/api/biometric/ai-detect-id-holder', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          scannedCode: qrScannedCode.trim(),
          holderStudentId: proxyHolderStudentId || undefined,
          holderDeviceId: proxyHolderDeviceId.trim() || undefined,
          holderDescription: proxyHolderNote.trim() || undefined,
          capturedHolderPhotoDataUrl: proxyPhotoDataUrl || undefined,
          stationCode: qrStationCode,
          lang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setQrFeedback({ ok: false, message: data?.error || 'AI proxy ID check failed.' });
      } else {
        setProxyResult(data);
        await onRefreshWorkspace();
      }
    } catch {
      setQrFeedback({ ok: false, message: 'Network error contacting AI identity check endpoint.' });
    } finally {
      setProxyBusy(false);
    }
  };

  const smartSessions = workspace.smartAttendanceSessions || [];
  const activeSession =
    smartSessions.find((s) => s.id === selectedSessionId) || smartSessions[0] || null;
  const activeSessionEntries = (workspace.smartAttendanceEntries || []).filter(
    (e) => activeSession && e.sessionId === activeSession.id,
  );
  const sessionAudioAlerts = (workspace.attendanceAudioAlerts || []).filter(
    (a) => !activeSession || a.sessionId === activeSession.id,
  );

  const blePeriodMultiplier = reportPeriod === 'daily' ? 1 : reportPeriod === 'weekly' ? 5 : 20;

  const callBleApi = async (url: string, method: 'POST' | 'GET', body?: unknown) => {
    if (!authToken) {
      setBleFeedback({ ok: false, text: 'Sign in first to manage Smart 20m BLE Attendance.' });
      return null;
    }
    setBusy(true);
    setBleFeedback(null);
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.audioAlert) {
          playPrivacySafeAudioCue(data.audioAlert.alertType, audioVolume, audioMuted);
        }
        setBleFeedback({ ok: false, text: data?.error || 'Request rejected.' });
        await onRefreshWorkspace();
        return null;
      }
      if (data?.audioAlert) {
        playPrivacySafeAudioCue(data.audioAlert.alertType, audioVolume, audioMuted);
      }
      await onRefreshWorkspace();
      return data;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBleSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = await callBleApi('/api/smart-attendance/sessions', 'POST', {
      schoolId: activeSchoolDefault,
      gradeLevel: bleGrade,
      section: bleSection,
      subjectId: bleSubjectId,
      zoneName: bleZoneName,
    });
    if (data?.session?.id) {
      setSelectedSessionId(data.session.id);
      setBleFeedback({
        ok: true,
        text: `Session ${data.session.gradeLevel}-${data.session.section} created (OFF / Idle by default). Turn ON when ready.`,
      });
    }
  };

  const handleControlBleSession = async (action: 'start' | 'pause' | 'stop') => {
    if (!activeSession) return;
    const data = await callBleApi(
      `/api/smart-attendance/sessions/${encodeURIComponent(activeSession.id)}/control`,
      'POST',
      { action },
    );
    if (data?.session) {
      setBleFeedback({ ok: true, text: `Session state updated to "${data.session.status}".` });
    }
  };

  const handleSaveBleCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = await callBleApi('/api/smart-attendance/calibrations', 'POST', {
      schoolId: activeSchoolDefault,
      roomOrZoneName: bleZoneName,
      nominalRadiusMeters: calRadius,
      txPowerDbm: calTxPower,
      rssiThresholdPresentDbm: calPresentDbm,
      rssiThresholdUncertainDbm: calUncertainDbm,
      pathLossExponent: calPathLoss,
    });
    if (data?.calibration) {
      setBleFeedback({
        ok: true,
        text: `Calibrated 20m BLE threshold: Present >= ${data.calibration.rssiThresholdPresentDbm} dBm, Uncertain >= ${data.calibration.rssiThresholdUncertainDbm} dBm.`,
      });
    }
  };

  const handleRotateBleToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = await callBleApi('/api/smart-attendance/tokens/rotate', 'POST', {
      studentId: tokenStudentId,
      boundDeviceLabel: tokenDeviceLabel.trim(),
    });
    if (data?.token) {
      setSimBleTokenId(data.token.tokenPublicId);
      setBleFeedback({
        ok: true,
        text: `Issued rotating BLE token ${data.token.tokenPublicId} (Epoch ${data.token.keyEpoch}).`,
      });
    }
  };

  const handleBleProximityDetect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const data = await callBleApi(
      `/api/smart-attendance/sessions/${encodeURIComponent(activeSession.id)}/ble-detect`,
      'POST',
      {
        tokenPublicId: simBleTokenId.trim(),
        rssiDbm: Number(simBleRssi),
        markAsLate: simBleLate,
      },
    );
    if (data) {
      if (data.ignoredOutOfZone) {
        setBleFeedback({ ok: true, text: data.message });
      } else if (data.entry) {
        setBleFeedback({
          ok: true,
          text: data.entry.requiresTeacherConfirmation
            ? `Boundary signal (${data.entry.bleSignalRssiDbm} dBm) flagged for teacher confirmation (${data.audioAlert?.anonymousCueCode}).`
            : `BLE Check-In verified (${data.entry.bleSignalRssiDbm} dBm) for ${data.entry.studentName}.`,
        });
      }
    }
  };

  const handleManualEntryCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const data = await callBleApi(
      `/api/smart-attendance/sessions/${encodeURIComponent(activeSession.id)}/entries`,
      'POST',
      {
        studentId: corrStudentId,
        status: corrStatus,
        reason: corrReason.trim() || 'Confirmed by class teacher',
      },
    );
    if (data?.entry) {
      setCorrReason('');
      setBleFeedback({
        ok: true,
        text: `Updated ${data.entry.studentName} -> ${data.entry.status} (recorded in audit history).`,
      });
    }
  };

  const handleAckAudioAlert = async (alertId: string) => {
    await callBleApi(`/api/smart-attendance/audio-alerts/${encodeURIComponent(alertId)}/ack`, 'POST', {});
  };

  const handleExportSmartCsv = async () => {
    if (!activeSession || !authToken) return;
    const res = await fetch(
      `/api/smart-attendance/sessions/${encodeURIComponent(activeSession.id)}/export`,
      { headers: { Authorization: `Bearer ${authToken}` } },
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-attendance-${activeSession.gradeLevel}-${activeSession.section}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fetchUwbSummary = useCallback(
    async (targetPeriod: 'daily' | 'weekly' | 'monthly' | 'annual') => {
      if (!authToken) return;
      try {
        const res = await fetch(
          `/api/smart-attendance/reports/summary?period=${targetPeriod}&school_id=${encodeURIComponent(activeSchoolDefault)}`,
          { headers: { Authorization: `Bearer ${authToken}` } },
        );
        if (!res.ok) return;
        const data = await res.json();
        setUwbReportSummary(data);
      } catch {
        // Non-fatal report refresh error
      }
    },
    [authToken, activeSchoolDefault],
  );

  useEffect(() => {
    if (tab === 'smart-ble' && authToken) {
      void fetchUwbSummary(uwbReportPeriod);
    }
  }, [tab, authToken, uwbReportPeriod, fetchUwbSummary]);

  const handleSaveUwbConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setUwbFeedback({ ok: false, text: 'Sign in first to update UWB sensor attendance settings.' });
      return;
    }
    setBusy(true);
    setUwbFeedback(null);
    try {
      const payload: Partial<AttendanceSensorConfig> = {
        schoolId: activeSchoolDefault,
        mode: uwbMode,
        enabled: uwbEnabled,
        sensor: {
          type: uwbSensorType,
          enabled: uwbSensorEnabled,
          radiusMeters: Math.max(1, Math.min(50, Number(uwbRadiusMeters) || 10)),
          distanceUnit: 'meters',
        },
        verification: {
          requireRegisteredStudent: uwbReqStudent,
          requireRegisteredDevice: uwbReqDevice,
          requireAuthenticatedSensor: uwbReqSensorAuth,
          duplicatePrevention: uwbDupPrevent,
        },
        recording: {
          daily: uwbRecDaily,
          weekly: uwbRecWeekly,
          monthly: uwbRecMonthly,
          annual: uwbRecAnnual,
          storeEntryTime: uwbStoreEntry,
          storeExitTime: uwbStoreExit,
        },
        fallback: {
          enabled: uwbFallbackEnabled,
          methods: uwbFallbackMethods,
        },
      };
      const res = await fetch('/api/smart-attendance/sensor-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUwbFeedback({ ok: false, text: data?.error || 'Failed to save sensor configuration.' });
      } else {
        setUwbFeedback({
          ok: true,
          text: `${data.config.sensor.type} ${data.config.sensor.radiusMeters}m (${data.config.mode}) policy saved & active.`,
        });
        await onRefreshWorkspace();
        await fetchUwbSummary(uwbReportPeriod);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDispatchUwbEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setUwbFeedback({ ok: false, text: 'Sign in first to dispatch UWB sensor or fallback events.' });
      return;
    }
    setBusy(true);
    setUwbFeedback(null);
    try {
      const res = await fetch('/api/smart-attendance/sensor-events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          schoolId: activeSchoolDefault,
          studentId: uwbEvStudentId,
          deviceId: uwbEvDeviceId.trim(),
          sensorId: uwbEvSensorId.trim(),
          distanceMeters: Number(uwbEvDistance),
          eventType: uwbEvType,
          eventId: uwbEvUuid.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUwbFeedback({ ok: false, text: data?.error || 'Sensor event rejected by verification policy.' });
      } else if (data?.ignoredOutOfZone) {
        setUwbFeedback({ ok: true, text: data.message });
      } else {
        setUwbFeedback({
          ok: true,
          text: `${data.event.eventType} recorded for ${data.event.studentName} (${data.event.distanceMeters}m, Event UUID ${data.event.eventId.slice(0, 8)}…).`,
        });
        setUwbEvUuid(
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `uwb-${Date.now()}`,
        );
        await onRefreshWorkspace();
        await fetchUwbSummary(uwbReportPeriod);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Privacy Boundary Header & Sub-tabs */}
      <div className="no-print flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t('uems.aiGovernanceBody')}
            </p>
          </div>
          {onNavigate && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('students')}
                className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                {t('identitySmart.navStudents')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('certificates')}
                className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                {t('identitySmart.navCertificates')}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
            {(
              [
                { key: 'smart-ble', label: t('identitySmart.smartBleTab') },
                { key: 'consents', label: t('uems.bioConsentsTab') },
                { key: 'qr-scanner', label: 'QR ID Card & Fraud Guard' },
                { key: 'devices', label: t('uems.bioDevicesTab') },
                { key: 'simulator', label: t('uems.bioTesterTab') },
                { key: 'logs', label: t('uems.bioLogsTab') },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
            <span>{smartSessions.length} BLE Sessions</span>
            <span>{workspace.biometricDevices.length} {t('uems.bioDevicesTab')}</span>
            <span>{grantedStudentIds.size} {t('uems.bioConsentsTab')}</span>
          </div>
        </div>
      </div>

      {/* TAB 0: SMART 20-METER BLE ATTENDANCE */}
      {tab === 'smart-ble' && (
        <div className="space-y-6">
          <div className="no-print rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Bluetooth className="mt-0.5 h-5 w-5 text-blue-700 dark:text-blue-400 shrink-0" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t('identitySmart.smartBleTitle')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {t('identitySmart.smartBlePrivacyNotice')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAudioMuted((m) => !m)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  {audioMuted ? <VolumeX className="h-3.5 w-3.5 text-rose-600" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-600" />}
                  <span>{audioMuted ? t('identitySmart.unmuteAudio') : t('identitySmart.muteAudio')}</span>
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  disabled={audioMuted}
                  value={audioVolume}
                  onChange={(e) => setAudioVolume(Number(e.target.value))}
                  aria-label="Audio Cue Volume"
                  className="w-20"
                />
              </div>
            </div>

            {bleFeedback && (
              <div
                className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                  bleFeedback.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {bleFeedback.text}
              </div>
            )}
          </div>

          {/* Session Builder & Teacher ON/Pause/Stop Control */}
          <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleCreateBleSession}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1. Create Classroom BLE Session (OFF by Default)
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={bleGrade}
                  onChange={(e) => setBleGrade(e.target.value)}
                  placeholder="Grade 10"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={bleSection}
                  onChange={(e) => setBleSection(e.target.value)}
                  placeholder="S1"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <select
                value={bleSubjectId}
                onChange={(e) => setBleSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {workspace.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={bleZoneName}
                onChange={(e) => setBleZoneName(e.target.value)}
                placeholder="Classroom Zone (<= 20m)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white hover:opacity-95"
              >
                Create Session (Idle / OFF)
              </button>
            </form>

            {/* Active Session Switchboard & Counts */}
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                <select
                  value={activeSession?.id || ''}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium dark:border-slate-700 dark:bg-slate-950"
                >
                  {smartSessions.length === 0 ? (
                    <option value="">No sessions created yet</option>
                  ) : (
                    smartSessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.gradeLevel}-{s.section} · {s.subjectName} [{s.status.toUpperCase()}]
                      </option>
                    ))
                  )}
                </select>

                {activeSession && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || activeSession.status === 'active'}
                      onClick={() => void handleControlBleSession('start')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>{t('identitySmart.sessionTurnOn')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || activeSession.status !== 'active'}
                      onClick={() => void handleControlBleSession('pause')}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>{t('identitySmart.sessionPause')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || activeSession.status === 'stopped'}
                      onClick={() => void handleControlBleSession('stop')}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                    >
                      <Square className="h-3.5 w-3.5" />
                      <span>{t('identitySmart.sessionStop')}</span>
                    </button>
                  </div>
                )}
              </div>

              {activeSession && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <span>
                      Teacher: <strong className="text-slate-900 dark:text-slate-100">{activeSession.teacherName}</strong> · Zone: {activeSession.zoneName} ({activeSession.nominalZoneMeters}m)
                    </span>
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-950">
                      {(
                        [
                          { key: 'daily', label: t('identitySmart.periodDaily') },
                          { key: 'weekly', label: t('identitySmart.periodWeekly') },
                          { key: 'monthly', label: t('identitySmart.periodMonthly') },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => setReportPeriod(p.key)}
                          className={`rounded px-2 py-1 text-[11px] font-medium ${
                            reportPeriod === p.key ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100' : 'text-slate-500'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Real-Time Summary Metrics */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                    {[
                      { label: 'Total', value: activeSession.totalRegistered * blePeriodMultiplier },
                      { label: 'Present', value: activeSession.presentCount * blePeriodMultiplier },
                      { label: 'Absent', value: activeSession.absentCount * blePeriodMultiplier },
                      { label: 'Late', value: activeSession.lateCount * blePeriodMultiplier },
                      { label: 'Unverified', value: activeSession.unverifiedCount },
                      {
                        label: 'Rate %',
                        value:
                          activeSession.totalRegistered > 0
                            ? `${Math.round(((activeSession.presentCount + activeSession.lateCount) / activeSession.totalRegistered) * 100)}%`
                            : '0%',
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center dark:border-slate-800 dark:bg-slate-950"
                      >
                        <p className="text-[11px] text-slate-500">{stat.label}</p>
                        <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {stat.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 20m Calibration + Rotating BLE Token + Proximity Detector + Privacy Audio Alerts */}
          <div className="no-print grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Calibration */}
            <form
              onSubmit={handleSaveBleCalibration}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-blue-700" />
                <h3 className="text-sm font-semibold">{t('identitySmart.bleCalibrationTitle')}</h3>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-500">Max Radius (m)</span>
                  <input
                    type="number"
                    min={5}
                    max={50}
                    value={calRadius}
                    onChange={(e) => setCalRadius(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Tx Power (dBm)</span>
                  <input
                    type="number"
                    value={calTxPower}
                    onChange={(e) => setCalTxPower(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Present ≥ dBm</span>
                  <input
                    type="number"
                    value={calPresentDbm}
                    onChange={(e) => setCalPresentDbm(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Uncertain ≥ dBm</span>
                  <input
                    type="number"
                    value={calUncertainDbm}
                    onChange={(e) => setCalUncertainDbm(Number(e.target.value))}
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-500">Path-Loss Exponent (n)</span>
                <input
                  type="number"
                  step="0.1"
                  value={calPathLoss}
                  onChange={(e) => setCalPathLoss(Number(e.target.value))}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                Save 20m Calibration
              </button>
            </form>

            {/* Rotating BLE Token + Proximity Check-In */}
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <form onSubmit={handleRotateBleToken} className="space-y-2.5 border-b border-slate-100 pb-4 dark:border-slate-800">
                <h3 className="text-sm font-semibold">Rotating Student BLE Identity Token</h3>
                <select
                  value={tokenStudentId}
                  onChange={(e) => setTokenStudentId(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {workspace.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.studentCode})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tokenDeviceLabel}
                    onChange={(e) => setTokenDeviceLabel(e.target.value)}
                    placeholder="Device label (anti-collision)"
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded bg-blue-700 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Issue</span>
                  </button>
                </div>
              </form>

              <form onSubmit={handleBleProximityDetect} className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Classroom 20m BLE Proximity Scan
                </h4>
                <input
                  type="text"
                  required
                  value={simBleTokenId}
                  onChange={(e) => setSimBleTokenId(e.target.value)}
                  placeholder="BLE-UEMS-2026-..."
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="flex items-center gap-3 text-xs">
                  <label className="flex-1">
                    <span className="text-slate-500">RSSI (dBm): {simBleRssi}</span>
                    <input
                      type="range"
                      min={-98}
                      max={-40}
                      value={simBleRssi}
                      onChange={(e) => setSimBleRssi(Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={simBleLate}
                      onChange={(e) => setSimBleLate(e.target.checked)}
                    />
                    <span>Late</span>
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={busy || !activeSession}
                  className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  Record BLE Proximity Check-In
                </button>
              </form>
            </div>

            {/* Privacy-Safe Audio Alert Queue & Manual Override */}
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="space-y-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold">{t('identitySmart.audioAlertsTitle')}</h3>
                <div className="max-h-40 space-y-2 overflow-y-auto">
                  {sessionAudioAlerts.length === 0 ? (
                    <p className="text-xs text-slate-500">No active alerts.</p>
                  ) : (
                    sessionAudioAlerts.slice(0, 6).map((al) => (
                      <div
                        key={al.id}
                        className="flex items-center justify-between gap-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900"
                      >
                        <span>
                          <strong>{al.anonymousCueCode}</strong>: {al.alertType.replace(/_/g, ' ')}
                        </span>
                        {!al.acknowledged && (
                          <button
                            type="button"
                            onClick={() => void handleAckAudioAlert(al.id)}
                            className="rounded bg-amber-800 px-2 py-0.5 text-[10px] font-semibold text-white"
                          >
                            Ack
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <form onSubmit={handleManualEntryCorrection} className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Teacher Manual Confirmation / Audit Edit
                </h4>
                <select
                  value={corrStudentId}
                  onChange={(e) => setCorrStudentId(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {workspace.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.gradeLevel}-{s.section})
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <select
                    value={corrStatus}
                    onChange={(e) => setCorrStatus(e.target.value as AttendanceStatus)}
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                    <option value="Late">Late</option>
                    <option value="Excused">Excused</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={corrReason}
                    onChange={(e) => setCorrReason(e.target.value)}
                    placeholder="Audit confirmation reason..."
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !activeSession}
                  className="w-full rounded-lg bg-[#0B1F3A] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  Confirm & Log Correction
                </button>
              </form>
            </div>
          </div>

          {/* Printable Student Attendance Breakdown + CSV/PDF Export */}
          {activeSession && (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeSession.gradeLevel}-{activeSession.section} · {activeSession.subjectName} Roster
                  </h3>
                  <p className="font-mono text-xs text-slate-500">
                    Session: {activeSession.id} · State: {activeSession.status.toUpperCase()}
                  </p>
                </div>
                <div className="no-print flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportSmartCsv()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t('identitySmart.exportExcelCsv')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>{t('identitySmart.downloadPdfPrint')}</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                      <th className="px-4 py-2.5">Code</th>
                      <th className="px-4 py-2.5">Student</th>
                      <th className="px-4 py-2.5">Method</th>
                      <th className="px-4 py-2.5">Signal (dBm)</th>
                      <th className="px-4 py-2.5">Verification</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Audit Log</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeSessionEntries.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                          Turn attendance ON and scan classroom BLE tokens or confirm manually above.
                        </td>
                      </tr>
                    ) : (
                      activeSessionEntries.map((ent) => (
                        <tr key={ent.id}>
                          <td className="px-4 py-2.5 font-mono">{ent.studentCode}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            {ent.studentName}
                          </td>
                          <td className="px-4 py-2.5 font-mono">{ent.detectionMethod}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            {ent.bleSignalRssiDbm !== undefined ? `${ent.bleSignalRssiDbm} dBm` : '—'}
                          </td>
                          <td className="px-4 py-2.5">
                            {ent.requiresTeacherConfirmation ? (
                              <span className="font-medium text-amber-700">Pending Teacher Confirm</span>
                            ) : (
                              <span className="font-medium text-emerald-700">{ent.teacherConfirmedBy || 'Verified'}</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-semibold">{ent.status}</td>
                          <td className="px-4 py-2.5 text-slate-500">
                            {ent.auditHistory[0]?.reason || '—'} ({ent.auditHistory.length})
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* AUTOMATIC UWB 5-METER SENSOR CONFIGURATION, EVENT LOGGING & PERIOD ROLLUPS */}
          <div className="no-print space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Activity className="mt-0.5 h-5 w-5 text-blue-700 dark:text-blue-400 shrink-0" />
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {t('identitySmart.uwbSensorTitle')}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {t('identitySmart.uwbSensorSubtitle')}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {uwbSensorType} · {uwbRadiusMeters}m · {uwbMode.toUpperCase()}
                </span>
              </div>

              {uwbFeedback && (
                <div
                  className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                    uwbFeedback.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300'
                  }`}
                >
                  {uwbFeedback.text}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Policy Configuration Form */}
              <form
                onSubmit={handleSaveUwbConfig}
                className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Sensor &amp; Verification Policy
                    </h3>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={uwbEnabled}
                      onChange={(e) => setUwbEnabled(e.target.checked)}
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-500">Mode</span>
                    <select
                      value={uwbMode}
                      onChange={(e) => setUwbMode(e.target.value as 'automatic' | 'manual')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="automatic">automatic</option>
                      <option value="manual">manual</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500">Sensor Type</span>
                    <select
                      value={uwbSensorType}
                      onChange={(e) => setUwbSensorType(e.target.value as 'UWB' | 'BLE')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="UWB">UWB (Ultra-Wideband)</option>
                      <option value="BLE">BLE</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500">{t('identitySmart.uwbRadiusLabel')}</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      step="0.5"
                      value={uwbRadiusMeters}
                      onChange={(e) => setUwbRadiusMeters(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={uwbSensorEnabled} onChange={(e) => setUwbSensorEnabled(e.target.checked)} />
                    <span>Sensor Hardware Active</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={uwbReqStudent} onChange={(e) => setUwbReqStudent(e.target.checked)} />
                    <span>Require Registered Student</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={uwbReqDevice} onChange={(e) => setUwbReqDevice(e.target.checked)} />
                    <span>Require Registered Device</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={uwbReqSensorAuth} onChange={(e) => setUwbReqSensorAuth(e.target.checked)} />
                    <span>Authenticated Sensor Only</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={uwbDupPrevent} onChange={(e) => setUwbDupPrevent(e.target.checked)} />
                    <span>Duplicate UUID Prevention</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={uwbStoreEntry} onChange={(e) => setUwbStoreEntry(e.target.checked)} />
                    <span>Store Entry Time</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={uwbStoreExit} onChange={(e) => setUwbStoreExit(e.target.checked)} />
                    <span>Store Exit Time</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={uwbFallbackEnabled} onChange={(e) => setUwbFallbackEnabled(e.target.checked)} />
                    <span>Enable Fallback Channels</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-3 text-slate-700 dark:text-slate-300">
                    <label className="inline-flex items-center gap-1">
                      <input type="checkbox" checked={uwbRecDaily} onChange={(e) => setUwbRecDaily(e.target.checked)} />
                      <span>Daily</span>
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input type="checkbox" checked={uwbRecWeekly} onChange={(e) => setUwbRecWeekly(e.target.checked)} />
                      <span>Weekly</span>
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input type="checkbox" checked={uwbRecMonthly} onChange={(e) => setUwbRecMonthly(e.target.checked)} />
                      <span>Monthly</span>
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input type="checkbox" checked={uwbRecAnnual} onChange={(e) => setUwbRecAnnual(e.target.checked)} />
                      <span>Annual</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-3 text-slate-700 dark:text-slate-300">
                    {(['QR', 'TEACHER_ENTRY'] as const).map((method) => (
                      <label key={method} className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <input
                          type="checkbox"
                          checked={uwbFallbackMethods.includes(method)}
                          onChange={(e) =>
                            setUwbFallbackMethods((prev) =>
                              e.target.checked ? Array.from(new Set([...prev, method])) : prev.filter((m) => m !== method),
                            )
                          }
                        />
                        <span>{method}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full whitespace-nowrap shrink-0 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50"
                >
                  {t('identitySmart.uwbConfigSaveBtn')}
                </button>
              </form>

              {/* Verified UWB / Fallback Event Recorder */}
              <form
                onSubmit={handleDispatchUwbEvent}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Record ENTRY / EXIT or Fallback Event
                    </h3>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    {t('identitySmart.uwbFallbackTitle')}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-500">Student</span>
                    <select
                      value={uwbEvStudentId}
                      onChange={(e) => {
                        const sid = e.target.value;
                        setUwbEvStudentId(sid);
                        const matchTok = (workspace.studentBleTokens || []).find(
                          (tk) => tk.studentId === sid && tk.status === 'active',
                        );
                        if (matchTok) setUwbEvDeviceId(matchTok.tokenPublicId);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-950"
                    >
                      {workspace.students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} ({s.studentCode})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-500">Event Type</span>
                    <select
                      value={uwbEvType}
                      onChange={(e) =>
                        setUwbEvType(e.target.value as AttendanceSensorEvent['eventType'])
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="ENTRY">ENTRY (Automatic UWB)</option>
                      <option value="EXIT">EXIT (Automatic UWB)</option>
                      <option value="QR_FALLBACK">QR_FALLBACK</option>
                      <option value="TEACHER_ENTRY">TEACHER_ENTRY</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-500">Registered Student Device / Token ID</span>
                    <input
                      type="text"
                      value={uwbEvDeviceId}
                      onChange={(e) => setUwbEvDeviceId(e.target.value)}
                      placeholder="BLE-UEMS-..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-500">Authenticated Sensor Gate Code</span>
                    <input
                      type="text"
                      value={uwbEvSensorId}
                      onChange={(e) => setUwbEvSensorId(e.target.value)}
                      placeholder="UWB-GATE-01"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-500">Measured Distance (m · max {uwbRadiusMeters}m)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      value={uwbEvDistance}
                      onChange={(e) => setUwbEvDistance(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-500">Unique Event UUID (Replay Guard)</span>
                    <input
                      type="text"
                      value={uwbEvUuid}
                      onChange={(e) => setUwbEvUuid(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50"
                >
                  {t('identitySmart.uwbDispatchEventBtn')}
                </button>
              </form>
            </div>

            {/* Period Rollup Panel (Daily, Weekly, Monthly, Annual) + Recent UWB Events */}
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('identitySmart.uwbPeriodRollupTitle')}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t('identitySmart.uwbEntryExitEventsTitle')}
                  </p>
                </div>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-950">
                  {(
                    [
                      { key: 'daily', label: t('identitySmart.periodDaily') },
                      { key: 'weekly', label: t('identitySmart.periodWeekly') },
                      { key: 'monthly', label: t('identitySmart.periodMonthly') },
                      { key: 'annual', label: t('identitySmart.periodAnnual') },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setUwbReportPeriod(p.key)}
                      className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium ${
                        uwbReportPeriod === p.key
                          ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-500'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {uwbReportSummary && (
                <div className="grid grid-cols-2 gap-3 border-b border-slate-100 p-5 sm:grid-cols-6 dark:border-slate-800">
                  {[
                    { label: 'Present', value: uwbReportSummary.totals.present },
                    { label: 'Late', value: uwbReportSummary.totals.late },
                    { label: 'Absent', value: uwbReportSummary.totals.absent },
                    { label: 'Entry Logs', value: uwbReportSummary.totals.entryCount },
                    { label: 'Exit Logs', value: uwbReportSummary.totals.exitCount },
                    { label: 'Fallback Logs', value: uwbReportSummary.totals.fallbackCount },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center dark:border-slate-800 dark:bg-slate-950"
                    >
                      <p className="text-[11px] text-slate-500">{kpi.label}</p>
                      <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {kpi.value}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                      <th className="px-4 py-2.5">Student</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Distance</th>
                      <th className="px-4 py-2.5">Sensor / Device</th>
                      <th className="px-4 py-2.5">Entry Time</th>
                      <th className="px-4 py-2.5">Exit Time</th>
                      <th className="px-4 py-2.5">Event UUID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(uwbReportSummary?.recentSensorEvents || workspace.attendanceSensorEvents || []).length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-5 text-center text-slate-500">
                          No UWB 10-meter or fallback sensor events recorded in this period yet.
                        </td>
                      </tr>
                    ) : (
                      (uwbReportSummary?.recentSensorEvents || workspace.attendanceSensorEvents || [])
                        .slice(0, 15)
                        .map((ev) => (
                          <tr key={ev.id}>
                            <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                              {ev.studentName} <span className="font-mono text-slate-500">({ev.studentCode})</span>
                            </td>
                            <td className="px-4 py-2.5 font-mono font-semibold text-blue-700 dark:text-blue-400">
                              {ev.eventType}
                            </td>
                            <td className="px-4 py-2.5 font-mono tabular-nums">{ev.distanceMeters} m</td>
                            <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                              {ev.sensorId} · {ev.deviceId}
                            </td>
                            <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {ev.entryTime ? ev.entryTime.slice(11, 19) : '—'}
                            </td>
                            <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {ev.exitTime ? ev.exitTime.slice(11, 19) : '—'}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                              {ev.eventId.slice(0, 14)}…
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 1: GUARDIAN CONSENT REGISTRY */}
      {tab === 'consents' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleGrantConsent}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <UserCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.grantConsentBtn')}
              </h2>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.studentCol')}</label>
                <select
                  value={consentStudentId || workspace.students[0]?.id || ''}
                  onChange={(e) => setConsentStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {workspace.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.gradeLevel}-{s.section})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('uems.guardianName')}
                </label>
                <input
                  type="text"
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder={t('uems.guardianName')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('uems.category')}
                  </label>
                  <input
                    type="text"
                    value={guardianRelationship}
                    onChange={(e) => setGuardianRelationship(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('uems.typeLabel')}
                  </label>
                  <select
                    value={consentMethod}
                    onChange={(e) =>
                      setConsentMethod(
                        e.target.value as 'signed_form' | 'in_person' | 'verified_digital',
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="signed_form">Signed Form</option>
                    <option value="in_person">In Person</option>
                    <option value="verified_digital">Verified Digital</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                {busy ? '...' : t('uems.grantConsentBtn')}
              </button>
            </div>
          </form>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.bioConsentsTab')}
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {workspace.biometricConsents.length} {t('uems.recordsCount')}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                    <th className="px-4 py-2.5">{t('uems.studentCol')}</th>
                    <th className="px-4 py-2.5">{t('uems.guardianName')}</th>
                    <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
                    <th className="px-4 py-2.5">{t('uems.dueDate')}</th>
                    <th className="px-4 py-2.5 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {workspace.biometricConsents.map((con) => {
                    const stu = studentMap.get(con.studentId);
                    return (
                      <tr key={con.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {stu?.fullName || con.studentId}
                          </div>
                          <div className="font-mono text-xs text-slate-500">{stu?.studentCode}</div>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                          <div>{con.guardianName}</div>
                          <div className="text-slate-500">
                            {con.guardianRelationship} · {con.consentMethod}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-xs font-medium">
                          <span
                            className={
                              con.consentStatus === 'granted'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }
                          >
                            {con.consentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums">
                          {con.withdrawnAt || con.consentedAt}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {con.consentStatus === 'granted' ? (
                            <button
                              type="button"
                              onClick={() => void onWithdrawConsent(con.id)}
                              className="rounded-lg border border-red-300 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 whitespace-nowrap"
                            >
                              {t('uems.withdrawConsentBtn')}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">{t('uems.revokeBtn')}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB: QR STUDENT ID CARD ATTENDANCE & IDENTITY FRAUD PREVENTION */}
      {tab === 'qr-scanner' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Scan / Verify ID Card */}
            <form
              onSubmit={handleQrVerify}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <QrCode className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Student ID Card QR Attendance &amp; Photo Match
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Checks card validity, cross-school lock, duplicate IDs &amp; 5-minute station travel guard.
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Quick Select Registered Student / ID Card
                </label>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setQrScannedCode(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">-- Choose a student code or issued card --</option>
                  {(workspace.idCards || []).map((c) => (
                    <option key={c.id} value={c.verificationCode}>
                      [CARD] {c.studentName} · {c.verificationCode} ({c.status})
                    </option>
                  ))}
                  {workspace.students.map((s) => (
                    <option key={s.id} value={s.studentCode}>
                      [STUDENT] {s.fullName} · {s.studentCode}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Scanned QR Code / Card Number / Student ID
                </label>
                <input
                  type="text"
                  required
                  value={qrScannedCode}
                  onChange={(e) => setQrScannedCode(e.target.value)}
                  placeholder="IDC-2026-... or UEMS-2026-..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Gate / Station Code
                  </label>
                  <select
                    value={qrStationCode}
                    onChange={(e) => setQrStationCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="MAIN-GATE-01">MAIN-GATE-01</option>
                    <option value="EAST-GATE-02">EAST-GATE-02</option>
                    <option value="EXAM-HALL-A">EXAM-HALL-A</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Check-In Status
                  </label>
                  <select
                    value={qrAttendanceStatus}
                    onChange={(e) => setQrAttendanceStatus(e.target.value as 'Present' | 'Late')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="Present">Present</option>
                    <option value="Late">Late</option>
                  </select>
                </div>
              </div>

              {qrFeedback && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    qrFeedback.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  {qrFeedback.message}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>{busy ? '...' : 'Step 1: Verify ID & Display Photo'}</span>
              </button>
            </form>

            {/* Step 2: Registered Photo Visual Confirmation Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
              <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Step 2: Visual Student Photo Confirmation
                </h3>
                <p className="text-xs text-slate-500">
                  Authorized personnel visually compare the student at the gate against the registered record photo. Suspicious mismatches escalate for human review and never auto-punish students.
                </p>
              </div>

              {qrVerifiedPreview ? (
                <div className="mt-4 space-y-4">
                  <div className="flex flex-wrap items-start gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950">
                    <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
                      {qrVerifiedPreview.photoDataUrl ? (
                        <img
                          src={qrVerifiedPreview.photoDataUrl}
                          alt={qrVerifiedPreview.fullName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-mono text-xl font-bold text-slate-500">
                          {qrVerifiedPreview.fullName
                            .split(' ')
                            .slice(0, 2)
                            .map((p) => p[0])
                            .join('')}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1 text-xs">
                      <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {qrVerifiedPreview.fullName}
                      </p>
                      <p className="font-mono text-slate-600 dark:text-slate-300">
                        ID: {qrVerifiedPreview.studentCode} · UUID: {qrVerifiedPreview.studentUuid}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Class: <strong>{qrVerifiedPreview.gradeLevel}-{qrVerifiedPreview.section}</strong> ·{' '}
                        Status: <strong>{qrVerifiedPreview.status}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQrDecision(true)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Confirm Photo Match &amp; Record Attendance</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQrDecision(false)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Flag Photo Mismatch &amp; Block</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-slate-500">
                  Scan or select a Student ID Card code on the left to inspect the student photograph and identity status.
                </div>
              )}
            </section>
          </div>

          {/* AI Borrowed / Proxy ID Card Holder Identification Panel */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                <Sparkles className="mt-0.5 h-4 w-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('identitySmart.aiProxyTitle')}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t('identitySmart.aiProxySubtitle')}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] font-medium text-blue-700 dark:text-blue-400">
                gemini-helium · DB Cross-Check
              </span>
            </div>

            <form onSubmit={handleRunAiProxyCheck} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-600 dark:text-slate-400">
                  {t('identitySmart.aiProxyDeviceLabel')}
                </span>
                <input
                  type="text"
                  value={proxyHolderDeviceId}
                  onChange={(e) => setProxyHolderDeviceId(e.target.value)}
                  placeholder="BLE-UEMS-... (auto-matches holder)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-600 dark:text-slate-400">
                  {t('identitySmart.aiProxyHolderSelectLabel')}
                </span>
                <select
                  value={proxyHolderStudentId}
                  onChange={(e) => setProxyHolderStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">-- Auto-detect via device / AI photo --</option>
                  {workspace.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.studentCode})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-600 dark:text-slate-400">
                  {t('identitySmart.aiProxyPhotoLabel')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={handleProxyPhotoFile}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-600 dark:text-slate-400">
                  {t('identitySmart.aiProxyNoteLabel')}
                </span>
                <input
                  type="text"
                  value={proxyHolderNote}
                  onChange={(e) => setProxyHolderNote(e.target.value)}
                  placeholder="Uniform, grade, gate observation..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2 lg:col-span-4">
                <span className="text-[11px] text-slate-500">
                  Checking Card Code: <strong className="font-mono text-slate-800 dark:text-slate-200">{qrScannedCode || '—'}</strong>
                  {proxyPhotoDataUrl ? ' · Live photo attached for AI comparison' : ''}
                </span>
                <button
                  type="submit"
                  disabled={proxyBusy}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{proxyBusy ? '...' : t('identitySmart.aiProxyRunBtn')}</span>
                </button>
              </div>
            </form>

            {proxyResult && (
              <div
                className={`mt-4 rounded-xl border p-4 text-xs ${
                  proxyResult.mismatchDetected
                    ? 'border-red-300 bg-red-50/70 text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200'
                    : 'border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                }`}
              >
                {proxyResult.mismatchDetected ? (
                  <div className="space-y-2.5">
                    <p className="text-sm font-bold">
                      {proxyResult.directAlertMessage}
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {proxyResult.cardOwner && (
                        <div className="rounded-lg border border-red-200 bg-white/80 p-3 dark:border-red-900/60 dark:bg-slate-900/70">
                          <p className="text-[11px] uppercase tracking-wide text-slate-500">
                            {t('identitySmart.aiProxyCardOwner')}
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {proxyResult.cardOwner.fullName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {proxyResult.cardOwner.studentCode} · {proxyResult.cardOwner.gradeSection}
                          </p>
                        </div>
                      )}
                      {proxyResult.detectedHolder && (
                        <div className="rounded-lg border border-red-300 bg-white/90 p-3 dark:border-red-800 dark:bg-slate-900/80">
                          <p className="text-[11px] uppercase tracking-wide text-red-600 dark:text-red-400">
                            {t('identitySmart.aiProxyDetectedHolder')} ({proxyResult.holderMatchSource})
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-red-800 dark:text-red-300">
                            {proxyResult.detectedHolder.fullName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {proxyResult.detectedHolder.studentCode} · {proxyResult.detectedHolder.gradeSection}
                          </p>
                        </div>
                      )}
                    </div>
                    {proxyResult.aiResult?.recommendedAction && (
                      <p className="text-xs">
                        <strong>Recommended Action:</strong> {proxyResult.aiResult.recommendedAction}
                        {proxyResult.aiResult.confidence ? ` (${proxyResult.aiResult.confidence} confidence)` : ''}
                      </p>
                    )}
                    {proxyResult.aiError && (
                      <p className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
                        {proxyResult.aiError}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="font-semibold">{t('identitySmart.aiProxyNoMismatch')}</p>
                    {proxyResult.aiError && (
                      <p className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
                        {proxyResult.aiError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Identity Fraud Prevention & Mandatory Human Review Queue */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-red-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Identity Fraud Prevention &amp; Human Review Queue ({fraudIncidents.length})
                </h3>
              </div>
              <span className="font-mono text-xs text-slate-500">
                {fraudIncidents.filter((i) => i.status === 'pending_human_review').length} pending human review
              </span>
            </div>

            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {fraudIncidents.length === 0 ? (
                <p className="py-6 text-xs text-slate-500">
                  Zero duplicate ID, photo mismatch, expired card, or multi-station scan alerts logged.
                </p>
              ) : (
                fraudIncidents.map((inc) => (
                  <div key={inc.id} className="space-y-2 py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                          {inc.incidentType}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {inc.registeredStudentName || inc.scannedCode}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          Station: {inc.stationCode}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold uppercase ${
                          inc.status === 'pending_human_review'
                            ? 'text-amber-700 dark:text-amber-400'
                            : inc.status === 'cleared'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {inc.status}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{inc.description}</p>
                    {inc.suspectedHolderName && (
                      <p className="font-medium text-red-700 dark:text-red-400">
                        {t('identitySmart.aiProxyDetectedHolder')}: {inc.suspectedHolderName}{' '}
                        {inc.suspectedHolderCode ? `(${inc.suspectedHolderCode})` : ''}{' '}
                        {inc.suspectedHolderGradeSection ? `· ${inc.suspectedHolderGradeSection}` : ''}
                      </p>
                    )}
                    {inc.aiHolderAnalysis && (
                      <p className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                        AI ({inc.aiModel || 'gemini-helium'}): {inc.aiHolderAnalysis}
                      </p>
                    )}
                    {inc.status === 'pending_human_review' ? (
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={reviewNotes[inc.id] || ''}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({ ...prev, [inc.id]: e.target.value }))
                          }
                          placeholder="Mandatory human review finding..."
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleResolveIncident(inc.id, 'cleared')}
                          className="rounded-lg border border-emerald-300 px-3 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
                        >
                          Mark Cleared
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleResolveIncident(inc.id, 'confirmed_fraud')}
                          className="rounded-lg bg-red-700 px-3 py-1 text-xs font-medium text-white hover:bg-red-800"
                        >
                          Confirm Fraud
                        </button>
                      </div>
                    ) : (
                      <p className="font-mono text-[11px] text-slate-400">
                        Reviewed by {inc.reviewedBy} · {inc.resolutionNote}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: DEVICES & OPAQUE ENROLLMENT */}
      {tab === 'devices' && (
        <div className="space-y-6">
          {provisionedTokenBanner && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
              <div className="flex items-start gap-2.5">
                <KeyRound className="mt-0.5 h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    One-Time Terminal Token Issued for {provisionedTokenBanner.deviceCode}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-blue-700 dark:text-blue-400 break-all">
                    {provisionedTokenBanner.token}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    Also prefilled in the Signed Event Tester tab. Only its SHA-256 hash is stored on the server.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(provisionedTokenBanner.token)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Token</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Provision Device */}
            <form
              onSubmit={handleProvisionDevice}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <Terminal className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.provisionTerminalBtn')}
                </h2>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('common.school')}</label>
                  <select
                    value={deviceSchoolId}
                    onChange={(e) => setDeviceSchoolId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {workspace.schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('uems.typeLabel')}
                  </label>
                  <select
                    value={deviceType}
                    onChange={(e) => setDeviceType(e.target.value as 'fingerprint' | 'face' | 'multi')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="multi">Multi (Fingerprint + Face)</option>
                    <option value="fingerprint">Fingerprint Only</option>
                    <option value="face">Face Terminal Only</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('uems.codeCol')}
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceCode}
                    onChange={(e) => setDeviceCode(e.target.value)}
                    placeholder="BIO-FIN-GATE02"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('uems.fullName')}
                  </label>
                  <input
                    type="text"
                    required
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder="West Wing Entrance"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              {canManageAdmin && (
                <button
                  type="submit"
                  disabled={busy}
                  className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  {busy ? '...' : t('uems.provisionTerminalBtn')}
                </button>
              )}
            </form>

            {/* Enroll Student Opaque Reference */}
            <form
              onSubmit={handleEnroll}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                <Fingerprint className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('uems.bioDevicesTab')}
                </h2>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('uems.studentCol')}
                  </label>
                  <select
                    value={enrollStudentId || workspace.students[0]?.id || ''}
                    onChange={(e) => setEnrollStudentId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {workspace.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} — {grantedStudentIds.has(s.id) ? t('uems.bioConsentsTab') : '—'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('uems.typeLabel')}
                  </label>
                  <select
                    value={enrollMethod}
                    onChange={(e) => setEnrollMethod(e.target.value as 'fingerprint' | 'face')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="fingerprint">Fingerprint</option>
                    <option value="face">Face Recognition</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('uems.codeCol')} (Vendor Ref)
                  </label>
                  <input
                    type="text"
                    required
                    value={vendorReference}
                    onChange={(e) => setVendorReference(e.target.value)}
                    placeholder="ZK-FIN-99210"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              {canManageAdmin && (
                <button
                  type="submit"
                  disabled={busy}
                  className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
                >
                  {busy ? '...' : t('common.save')}
                </button>
              )}
            </form>
          </div>

          {/* Tables */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-100 px-5 py-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Provisioned Terminals ({workspace.biometricDevices.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {workspace.biometricDevices.map((dev) => (
                  <div key={dev.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                    <div>
                      <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {dev.deviceCode}
                      </p>
                      <p className="text-slate-500">
                        {dev.deviceName} · {dev.deviceType}
                      </p>
                    </div>
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">{dev.status}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-100 px-5 py-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Student Hardware Bindings ({workspace.studentBiometrics.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {workspace.studentBiometrics.map((bio) => (
                  <div key={bio.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {studentMap.get(bio.studentId)?.fullName || bio.studentId}
                      </p>
                      <p className="font-mono text-slate-500">
                        {bio.method} · {bio.vendorReference}
                      </p>
                    </div>
                    <span
                      className={`font-medium ${
                        bio.status === 'active'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {bio.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: HMAC EVENT TESTER & MANUAL FALLBACK */}
      {tab === 'simulator' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleSimulateSignedEvent}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <ScanFace className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Signed Hardware Adapter Check-In Tester
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Signs payload with WebCrypto HMAC-SHA256 (`timestamp.rawBody`) and verifies replay window
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    X-Device-Code
                  </label>
                  <input
                    type="text"
                    required
                    value={simDeviceCode}
                    onChange={(e) => setSimDeviceCode(e.target.value)}
                    placeholder="Provision in Devices tab"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Method
                  </label>
                  <select
                    value={simMethod}
                    onChange={(e) => setSimMethod(e.target.value as 'fingerprint' | 'face')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="fingerprint">fingerprint</option>
                    <option value="face">face</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  X-Device-Token (One-Time Provisioned Secret)
                </label>
                <input
                  type="text"
                  required
                  value={simDeviceToken}
                  onChange={(e) => setSimDeviceToken(e.target.value)}
                  placeholder="Paste one-time token from Provision Terminal"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Enrolled vendorReference
                  </label>
                  <input
                    type="text"
                    required
                    value={simVendorRef}
                    onChange={(e) => setSimVendorRef(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Attendance Status
                  </label>
                  <select
                    value={simStatus}
                    onChange={(e) => setSimStatus(e.target.value as 'Present' | 'Late')}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="Present">Present</option>
                    <option value="Late">Late</option>
                  </select>
                </div>
              </div>

              {simResult && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    simResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  {simResult.message}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{busy ? '...' : 'Sign & Dispatch Biometric Event'}</span>
              </button>
            </div>
          </form>

          {/* Manual Fallback */}
          <form
            onSubmit={handleManualSubmit}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('uems.saveManualAttendance')}
              </h2>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.studentCol')}</label>
                <select
                  value={manualStudentId || workspace.students[0]?.id || ''}
                  onChange={(e) => setManualStudentId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {workspace.students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.gradeLevel}-{s.section})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.attendanceDate')}</label>
                  <input
                    type="date"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">{t('uems.statusCol')}</label>
                  <select
                    value={manualStatus}
                    onChange={(e) => setManualStatus(e.target.value as AttendanceStatus)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="Present">{t('uems.present')}</option>
                    <option value="Late">{t('uems.late')}</option>
                    <option value="Absent">{t('uems.absent')}</option>
                    <option value="Excused">{t('uems.excused')}</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {busy ? '...' : t('uems.saveManualAttendance')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: ATTENDANCE LOG */}
      {tab === 'logs' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.bioLogsTab')}
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {workspace.attendance.length} {t('uems.recordsCount')}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">{t('uems.attendanceDate')}</th>
                  <th className="px-4 py-2.5">{t('uems.studentCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.typeLabel')}</th>
                  <th className="px-4 py-2.5">{t('uems.codeCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.attendanceCol')}</th>
                  <th className="px-4 py-2.5">{t('uems.statusCol')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {workspace.attendance.slice(0, 40).map((att) => {
                  const stu = studentMap.get(att.studentId);
                  const dev = att.deviceId ? deviceMap.get(att.deviceId) : undefined;
                  return (
                    <tr key={att.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                        {att.date}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {stu?.fullName || att.studentId}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {att.method || 'manual'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {dev?.deviceCode || 'Manual Desk'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {att.checkIn ? att.checkIn.slice(11, 19) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium">
                        <span
                          className={
                            att.status === 'Present'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : att.status === 'Late' || att.status === 'Excused'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {att.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
