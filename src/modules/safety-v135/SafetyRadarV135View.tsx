import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import type {
  SafetyIncidentCategory,
  SafetyPrivacyAuditEntry,
  SafetyWorkflowStatus,
} from '../../types/safetyRadarV135.ts';

interface Props {
  authToken: string | null;
  userRole: string;
  onRequireAuth: () => void;
}

interface PublicZone {
  id: string;
  zoneCode: string;
  facilityName: string;
  zoneType: string;
  monitoringSource: string;
  privacyNoticeText: string;
  authorizationVerified: boolean;
  retentionDays: number;
  status: string;
}

interface PublicOverview {
  updatedAt: string;
  privacyGuarantees: string[];
  zones: PublicZone[];
  aggregates: {
    activeMonitoringZones: number;
    totalOpenIncidents: number;
    pendingHumanVerification: number;
    falsePositiveCount: number;
    escalatedEmergencies: number;
    confidentialSafeguardingOpenCount: number;
  };
  hardwareIntegrationStatus: {
    approvedCameraStreams: string;
    fireSmokeIoTSensors: string;
    emergencyDispatchCad: string;
  };
}

interface IncidentView {
  id: string;
  caseRef: string;
  zoneId?: string;
  facilityName: string;
  sourceKind: string;
  incidentCategory: SafetyIncidentCategory;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  workflowStatus: SafetyWorkflowStatus;
  description: string;
  evidenceNote?: string;
  evidenceSha256?: string;
  assignedOfficerName?: string;
  locationAuthorized: boolean;
  emergencyLocationNote?: string;
  escalatedToEmergencyServices: boolean;
  humanVerified: boolean;
  retentionExpiresAt: string;
  history: Array<{ at: string; actorRole: string; status: SafetyWorkflowStatus; note: string }>;
  createdAt: string;
  updatedAt: string;
}

interface SafeguardingView {
  id: string;
  caseRef: string;
  schoolId?: string;
  reportType: 'bullying' | 'harassment' | 'threat' | 'emergency_help' | 'wellbeing';
  severity: 'low' | 'moderate' | 'high' | 'critical';
  reporterMaskedRef: string;
  summaryDecrypted: string;
  assignedSafeguardingOfficer?: string;
  workflowStatus: string;
  escalatedProcedureNote?: string;
  createdAt: string;
  updatedAt: string;
}

const OFFICER_ROLES = new Set([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
]);

const WORKFLOW_STEPS: SafetyWorkflowStatus[] = [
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

const OVERVIEW_CACHE_KEY = 'esn_safety_radar_v135_overview_v1';

const STATUS_BADGE: Record<string, string> = {
  new_report: 'bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200',
  initial_assessment: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200',
  human_verification: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  assigned_officer: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200',
  evidence_review: 'bg-purple-100 text-purple-900 dark:bg-purple-950/60 dark:text-purple-200',
  response_action: 'bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200',
  resolved: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200',
  authorized_closure: 'bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  false_positive: 'bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200',
};

const SEV_BADGE: Record<string, string> = {
  low: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  moderate: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200',
  high: 'bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200',
  critical: 'bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200',
};

export const SafetyRadarV135View: React.FC<Props> = ({ authToken, userRole, onRequireAuth }) => {
  const isOfficer = OFFICER_ROLES.has(userRole);
  const [tab, setTab] = useState<'overview' | 'incidents' | 'safeguarding' | 'audit'>('overview');
  const [overview, setOverview] = useState<PublicOverview | null>(() => {
    try {
      const raw = localStorage.getItem(OVERVIEW_CACHE_KEY);
      return raw ? (JSON.parse(raw) as PublicOverview) : null;
    } catch {
      return null;
    }
  });
  const [incidents, setIncidents] = useState<IncidentView[]>([]);
  const [cases, setCases] = useState<SafeguardingView[]>([]);
  const [auditLogs, setAuditLogs] = useState<SafetyPrivacyAuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [offlineCached, setOfflineCached] = useState(false);

  // Zone form
  const [zoneFacility, setZoneFacility] = useState('');
  const [zoneType, setZoneType] = useState('school_gate');
  const [zoneSource, setZoneSource] = useState('manual_officer_report');
  const [zoneNotice, setZoneNotice] = useState('');
  const [zoneAuthRef, setZoneAuthRef] = useState('');
  const [zoneAuthVerified, setZoneAuthVerified] = useState(false);
  const [zoneRetention, setZoneRetention] = useState(30);

  // Incident form
  const [incFacility, setIncFacility] = useState('');
  const [incZoneId, setIncZoneId] = useState('');
  const [incSource, setIncSource] = useState('human_report');
  const [incCategory, setIncCategory] = useState<SafetyIncidentCategory>('hazard');
  const [incSeverity, setIncSeverity] = useState<'low' | 'moderate' | 'high' | 'critical'>('moderate');
  const [incDesc, setIncDesc] = useState('');
  const [incEvidence, setIncEvidence] = useState('');
  const [incLocAuth, setIncLocAuth] = useState(false);
  const [incLocNote, setIncLocNote] = useState('');

  // Safeguarding form
  const [sgType, setSgType] = useState<'bullying' | 'harassment' | 'threat' | 'emergency_help' | 'wellbeing'>('wellbeing');
  const [sgSeverity, setSgSeverity] = useState<'low' | 'moderate' | 'high' | 'critical'>('high');
  const [sgSummary, setSgSummary] = useState('');

  // Officer update drafts
  const [draftStatus, setDraftStatus] = useState<Record<string, SafetyWorkflowStatus>>({});
  const [draftNote, setDraftNote] = useState<Record<string, string>>({});
  const [draftOfficer, setDraftOfficer] = useState<Record<string, string>>({});

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/safety-radar-v135/public-overview');
      if (!res.ok) throw new Error('Unable to load safety overview.');
      const data = (await res.json()) as PublicOverview;
      setOverview(data);
      setOfflineCached(false);
      try {
        localStorage.setItem(OVERVIEW_CACHE_KEY, JSON.stringify(data));
      } catch {
        // storage quota fallback
      }
    } catch {
      if (overview) setOfflineCached(true);
    }
  }, [overview]);

  const fetchOfficerData = useCallback(async () => {
    if (!authToken || !isOfficer) return;
    setLoading(true);
    setError(null);
    const headers = { Authorization: `Bearer ${authToken}` };
    try {
      const [incRes, sgRes, audRes] = await Promise.all([
        fetch('/api/safety-radar-v135/incidents', { headers }),
        fetch('/api/safety-radar-v135/safeguarding', { headers }),
        fetch('/api/safety-radar-v135/audit-logs', { headers }),
      ]);
      if (incRes.ok) {
        const d = await incRes.json();
        setIncidents(d.incidents || []);
      }
      if (sgRes.ok) {
        const d = await sgRes.json();
        setCases(d.cases || []);
      }
      if (audRes.ok) {
        const d = await audRes.json();
        setAuditLogs(d.auditLogs || []);
      }
    } catch {
      setError('Could not reach safety officer endpoints right now.');
    } finally {
      setLoading(false);
    }
  }, [authToken, isOfficer]);

  useEffect(() => {
    void fetchOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (authToken && isOfficer && (tab === 'incidents' || tab === 'safeguarding' || tab === 'audit')) {
      void fetchOfficerData();
    }
  }, [authToken, isOfficer, tab, fetchOfficerData]);

  const handleRegisterZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/safety-radar-v135/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          facilityName: zoneFacility,
          zoneType,
          monitoringSource: zoneSource,
          privacyNoticeText: zoneNotice,
          legalAuthorizationRef: zoneAuthRef,
          authorizationVerified: zoneAuthVerified,
          retentionDays: zoneRetention,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to register monitoring zone.');
      setZoneFacility('');
      setZoneNotice('');
      setZoneAuthRef('');
      setZoneAuthVerified(false);
      setNotice(`Registered zone ${d.zone.zoneCode} (${d.zone.status}).`);
      void fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Zone registration failed.');
    }
  };

  const handleSubmitIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/safety-radar-v135/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          facilityName: incFacility,
          zoneId: incZoneId || undefined,
          sourceKind: incSource,
          incidentCategory: incCategory,
          severity: incSeverity,
          description: incDesc,
          evidenceNote: incEvidence || undefined,
          locationAuthorized: incLocAuth,
          emergencyLocationNote: incLocAuth ? incLocNote : undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to submit incident.');
      setIncFacility('');
      setIncDesc('');
      setIncEvidence('');
      setIncLocNote('');
      setIncLocAuth(false);
      setNotice(`Incident ${d.incident.caseRef} logged for human safety officer verification.`);
      void fetchOverview();
      if (isOfficer) void fetchOfficerData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incident submission failed.');
    }
  };

  const handleUpdateIncident = async (id: string, escalateEmergency = false) => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/safety-radar-v135/incidents/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          workflowStatus: draftStatus[id] || undefined,
          note: draftNote[id] || (escalateEmergency ? 'Escalated to emergency response protocol.' : 'Reviewed by safety officer.'),
          assignedOfficerName: draftOfficer[id] || undefined,
          escalateEmergency,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Update failed.');
      setNotice(`Updated ${d.incident.caseRef} → ${d.incident.workflowStatus}.`);
      setDraftNote((prev) => ({ ...prev, [id]: '' }));
      void fetchOfficerData();
      void fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update incident.');
    }
  };

  const handleSubmitSafeguarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/safety-radar-v135/safeguarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          reportType: sgType,
          severity: sgSeverity,
          summary: sgSummary,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to submit safeguarding report.');
      setSgSummary('');
      setNotice(`Confidential report ${d.caseRef} (${d.reporterMaskedRef}) encrypted and sent only to authorized safeguarding officers.`);
      void fetchOverview();
      if (isOfficer) void fetchOfficerData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Safeguarding report failed.');
    }
  };

  const handleUpdateSafeguarding = async (id: string, workflowStatus: string) => {
    if (!authToken) return;
    setError(null);
    try {
      const res = await fetch(`/api/safety-radar-v135/safeguarding/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ workflowStatus }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Unable to update safeguarding case.');
      setNotice(`Safeguarding case ${d.caseRef} updated to ${d.workflowStatus}.`);
      void fetchOfficerData();
      void fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <div className="w-full max-w-full space-y-4 overflow-x-hidden">
      {/* Header */}
      <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5 dark:border-emerald-900/60 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <ShieldAlert className="h-5 w-5" />
              </span>
              <h1 className="break-words text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                Ethio Smart Community &amp; School Safety Radar X
              </h1>
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                v13.5
              </span>
            </div>
            <p className="break-words text-xs text-slate-600 sm:text-sm dark:text-slate-300">
              Privacy-first authorized monitoring zones, human-verified incident review, encrypted student safeguarding, and full access audit logging.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void fetchOverview();
              if (authToken && isOfficer) void fetchOfficerData();
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {/* Strict zero-covert-surveillance notice */}
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <div className="flex items-start gap-2">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 space-y-1">
              <p className="font-semibold">Mandatory Privacy &amp; Safeguarding Policy</p>
              <p className="break-words">
                Covert microphones, hidden cameras, unauthorized facial identification, and automated criminal accusations are strictly prohibited. Every visual or sensor alert requires human safety officer verification before action.
              </p>
            </div>
          </div>
        </div>

        {offlineCached && (
          <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">
            Showing cached offline public overview. Connect to submit or update reports.
          </p>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', label: 'Overview & Zones', icon: ShieldCheck },
            { id: 'incidents', label: 'Incidents & AI Review', icon: AlertTriangle },
            { id: 'safeguarding', label: 'Safeguarding', icon: Lock },
            { id: 'audit', label: 'Privacy Audit', icon: ClipboardList },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              tab === id
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="break-words rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 break-words rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{notice}</span>
        </div>
      )}

      {/* TAB 1: OVERVIEW & ZONES */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Active Zones', value: overview?.aggregates.activeMonitoringZones ?? 0 },
              { label: 'Open Incidents', value: overview?.aggregates.totalOpenIncidents ?? 0 },
              { label: 'Pending Review', value: overview?.aggregates.pendingHumanVerification ?? 0 },
              { label: 'False Positives', value: overview?.aggregates.falsePositiveCount ?? 0 },
              { label: 'Escalated', value: overview?.aggregates.escalatedEmergencies ?? 0 },
              { label: 'Safeguarding (Count)', value: overview?.aggregates.confidentialSafeguardingOpenCount ?? 0 },
            ].map((stat) => (
              <div
                key={stat.label}
                className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="break-words text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {stat.label}
                </div>
                <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{stat.value}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">External Hardware Integration Status</h2>
            <p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-300">
              No simulated live camera or sensor feeds are shown. External connections remain marked awaiting official authorization:
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Approved Cameras (NVR)</div>
                <div className="mt-1 break-words text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {overview?.hardwareIntegrationStatus.approvedCameraStreams || 'not_connected_awaiting_authorized_nvr_api'}
                </div>
              </div>
              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Fire &amp; Smoke IoT</div>
                <div className="mt-1 break-words text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {overview?.hardwareIntegrationStatus.fireSmokeIoTSensors || 'not_connected_awaiting_sensor_gateway'}
                </div>
              </div>
              <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Emergency CAD API</div>
                <div className="mt-1 break-words text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {overview?.hardwareIntegrationStatus.emergencyDispatchCad || 'not_connected_awaiting_official_authorization'}
                </div>
              </div>
            </div>
          </div>

          {/* Registered zones */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Authorized Monitoring Zones &amp; Privacy Notices ({overview?.zones.length ?? 0})
            </h2>
            {!overview?.zones.length ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No monitoring zones registered yet. Authorized administrators can register a zone below with its visible privacy notice.
              </p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {overview.zones.map((z) => (
                  <div
                    key={z.id}
                    className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="break-words text-xs font-bold text-slate-900 dark:text-white">
                        {z.facilityName}
                      </span>
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
                        {z.status}
                      </span>
                    </div>
                    <div className="mt-1 break-words text-[11px] text-slate-500 dark:text-slate-400">
                      {z.zoneCode} · {z.zoneType} · {z.monitoringSource} · Retention {z.retentionDays}d
                    </div>
                    <p className="mt-2 break-words text-xs text-slate-700 dark:text-slate-200">{z.privacyNoticeText}</p>
                    <div className="mt-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Authorization: {z.authorizationVerified ? 'Verified reference recorded' : 'Pending written authorization'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isOfficer && (
            <form
              onSubmit={handleRegisterZone}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Register Authorized Monitoring Zone</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={zoneFacility}
                  onChange={(e) => setZoneFacility(e.target.value)}
                  required
                  placeholder="Facility name (e.g. Bole Secondary School Gate)"
                  className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <select
                  value={zoneType}
                  onChange={(e) => setZoneType(e.target.value)}
                  className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="school_gate">School Gate</option>
                  <option value="school_corridor">School Corridor</option>
                  <option value="playground">Playground</option>
                  <option value="public_square">Public Square</option>
                  <option value="transit_hub">Transit Hub</option>
                  <option value="clinic_entrance">Clinic Entrance</option>
                  <option value="other">Other</option>
                </select>
                <select
                  value={zoneSource}
                  onChange={(e) => setZoneSource(e.target.value)}
                  className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="manual_officer_report">Manual Officer Report (Active)</option>
                  <option value="approved_camera_pending_api">Approved Camera NVR (Pending API)</option>
                  <option value="fire_smoke_sensor_pending_api">Fire/Smoke IoT Sensor (Pending API)</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={zoneRetention}
                  onChange={(e) => setZoneRetention(Number(e.target.value) || 30)}
                  placeholder="Retention days"
                  className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <textarea
                value={zoneNotice}
                onChange={(e) => setZoneNotice(e.target.value)}
                required
                rows={2}
                placeholder="Public privacy notice displayed at this zone (no covert audio, purpose, retention period)..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <input
                  value={zoneAuthRef}
                  onChange={(e) => setZoneAuthRef(e.target.value)}
                  placeholder="Written legal authorization ref (optional)"
                  className="w-full min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <label className="flex shrink-0 items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={zoneAuthVerified}
                    onChange={(e) => setZoneAuthVerified(e.target.checked)}
                  />
                  Authorization verified
                </label>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Register Zone
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: INCIDENTS & HUMAN REVIEW QUEUE */}
      {tab === 'incidents' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSubmitIncident}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Report Safety Incident (Requires Human Review)</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                value={incFacility}
                onChange={(e) => setIncFacility(e.target.value)}
                required
                placeholder="Facility / school / public location"
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <select
                value={incZoneId}
                onChange={(e) => setIncZoneId(e.target.value)}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="">Zone (optional)</option>
                {(overview?.zones || []).map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.zoneCode} — {z.facilityName}
                  </option>
                ))}
              </select>
              <select
                value={incSource}
                onChange={(e) => setIncSource(e.target.value)}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="human_report">Human Report</option>
                <option value="visual_ai_review">Visual Alert (Human Verification)</option>
                <option value="fire_smoke_sensor">Fire / Smoke Sensor Alert</option>
                <option value="crowd_sensor">Unusual Crowd Congestion</option>
                <option value="fall_assist_alert">Possible Fall / Assistance Request</option>
              </select>
              <select
                value={incCategory}
                onChange={(e) => setIncCategory(e.target.value as SafetyIncidentCategory)}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="fire_smoke">Fire / Smoke</option>
                <option value="possible_altercation">Possible Physical Altercation (Review)</option>
                <option value="crowd_congestion">Crowd Congestion</option>
                <option value="possible_fall">Possible Fall</option>
                <option value="assist_request">Request for Assistance</option>
                <option value="hazard">Physical Hazard</option>
                <option value="medical_emergency">Medical Emergency</option>
                <option value="other">Other</option>
              </select>
              <select
                value={incSeverity}
                onChange={(e) => setIncSeverity(e.target.value as 'low' | 'moderate' | 'high' | 'critical')}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
              <input
                value={incEvidence}
                onChange={(e) => setIncEvidence(e.target.value)}
                placeholder="Encrypted evidence note / reference (optional)"
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <textarea
              value={incDesc}
              onChange={(e) => setIncDesc(e.target.value)}
              required
              rows={2}
              placeholder="Objective description of what was observed (no unverified accusations or naming minors)..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={incLocAuth}
                  onChange={(e) => setIncLocAuth(e.target.checked)}
                />
                I authorize sharing the emergency location note strictly for response
              </label>
              {incLocAuth && (
                <input
                  value={incLocNote}
                  onChange={(e) => setIncLocNote(e.target.value)}
                  placeholder="Exact gate / building / landmark for responders"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              )}
            </div>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Submit for Human Review
            </button>
          </form>

          {!authToken ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Sign in as an authorized safety officer to view and manage the incident review queue.
              <div className="mt-3">
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Sign In
                </button>
              </div>
            </div>
          ) : !isOfficer ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Incident review queue details are restricted to authorized school and community safety officers.
            </div>
          ) : (
            <div className="space-y-3">
              {loading && <div className="text-xs text-slate-500">Loading incidents…</div>}
              {!incidents.length && !loading && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  No incidents in the review queue.
                </div>
              )}
              {incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="min-w-0 space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{inc.caseRef}</span>{' '}
                      <span className="break-words text-xs text-slate-600 dark:text-slate-300">· {inc.facilityName}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${SEV_BADGE[inc.severity] || ''}`}>
                        {inc.severity}
                      </span>
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[inc.workflowStatus] || ''}`}>
                        {inc.workflowStatus}
                      </span>
                    </div>
                  </div>
                  <p className="break-words text-xs text-slate-800 dark:text-slate-200">{inc.description}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Category: {inc.incidentCategory}</span>
                    <span>Source: {inc.sourceKind}</span>
                    <span>Human verified: {inc.humanVerified ? 'Yes' : 'Pending'}</span>
                    {inc.escalatedToEmergencyServices && (
                      <span className="font-semibold text-red-700 dark:text-red-300">Escalated</span>
                    )}
                  </div>
                  {inc.evidenceNote && (
                    <div className="break-words rounded-lg bg-slate-50 p-2 text-[11px] text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                      Decrypted evidence note: {inc.evidenceNote}
                    </div>
                  )}
                  <div className="grid gap-2 pt-1 sm:grid-cols-3">
                    <select
                      value={draftStatus[inc.id] || inc.workflowStatus}
                      onChange={(e) => setDraftStatus((p) => ({ ...p, [inc.id]: e.target.value as SafetyWorkflowStatus }))}
                      className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      {WORKFLOW_STEPS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      value={draftOfficer[inc.id] ?? inc.assignedOfficerName ?? ''}
                      onChange={(e) => setDraftOfficer((p) => ({ ...p, [inc.id]: e.target.value }))}
                      placeholder="Assigned officer"
                      className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <input
                      value={draftNote[inc.id] || ''}
                      onChange={(e) => setDraftNote((p) => ({ ...p, [inc.id]: e.target.value }))}
                      placeholder="Review note"
                      className="min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleUpdateIncident(inc.id, false)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Save Officer Decision
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpdateIncident(inc.id, true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                    >
                      <Siren className="h-3.5 w-3.5" />
                      Escalate Emergency
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CONFIDENTIAL STUDENT SAFEGUARDING */}
      {tab === 'safeguarding' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSubmitSafeguarding}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Submit Confidential Student Safeguarding Report
            </h2>
            <p className="break-words text-xs text-slate-600 dark:text-slate-300">
              Reports are encrypted at rest with a masked reporter reference. Student identities and case summaries are never visible publicly.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={sgType}
                onChange={(e) => setSgType(e.target.value as typeof sgType)}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="wellbeing">Student Wellbeing Concern</option>
                <option value="bullying">Bullying</option>
                <option value="harassment">Harassment</option>
                <option value="threat">Threat / Safety Concern</option>
                <option value="emergency_help">Emergency Help Request</option>
              </select>
              <select
                value={sgSeverity}
                onChange={(e) => setSgSeverity(e.target.value as typeof sgSeverity)}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <textarea
              value={sgSummary}
              onChange={(e) => setSgSummary(e.target.value)}
              required
              minLength={5}
              rows={3}
              placeholder="Confidential description for authorized safeguarding officer only..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Send Encrypted Report
            </button>
          </form>

          {isOfficer && authToken ? (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Authorized Safeguarding Cases ({cases.length})
              </h3>
              {!cases.length ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  No safeguarding cases recorded.
                </div>
              ) : (
                cases.map((c) => (
                  <div
                    key={c.id}
                    className="min-w-0 space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {c.caseRef} · {c.reporterMaskedRef}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${SEV_BADGE[c.severity] || ''}`}>
                          {c.severity}
                        </span>
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[c.workflowStatus] || ''}`}>
                          {c.workflowStatus}
                        </span>
                      </div>
                    </div>
                    <p className="break-words text-xs text-slate-800 dark:text-slate-200">{c.summaryDecrypted}</p>
                    <div className="flex flex-wrap gap-2">
                      {['initial_assessment', 'human_verification', 'assigned_officer', 'response_action', 'resolved', 'authorized_closure'].map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void handleUpdateSafeguarding(c.id, st)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {st}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Decrypted safeguarding cases are strictly restricted to authorized safeguarding officers. Every access is audited.
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PRIVACY & ACCESS AUDIT LOG */}
      {tab === 'audit' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Privacy &amp; Access Audit Dashboard</h2>
          {!authToken || !isOfficer ? (
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Only authorized safety and administrative officers can view the privacy access audit log.
            </p>
          ) : !auditLogs.length ? (
            <p className="mt-2 text-xs text-slate-500">No audit entries recorded yet.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{log.action}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 break-words text-[11px] text-slate-700 dark:text-slate-300">
                    {log.actorRole} · {log.entityType} · {log.details}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
