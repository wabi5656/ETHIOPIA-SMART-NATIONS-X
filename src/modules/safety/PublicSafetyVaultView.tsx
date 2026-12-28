import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Database,
  FileLock2,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  AdminAccessJustificationLog,
  EmergencyAlertRecord,
  EvidenceAccessLogEntry,
  EvidenceVaultItem,
  PublicSafetyIncident,
} from '../../types/safetyAndDevice.ts';
import {
  getConnectionSnapshot,
  isLowBandwidthModeEnabled,
  setLowBandwidthModeEnabled,
} from '../../utils/networkStatus.ts';

interface PublicSafetyVaultViewProps {
  authToken: string | null;
  isAdmin: boolean;
  onRequireAuth: () => void;
}

type TabKey = 'incidents' | 'evidence' | 'emergency' | 'admin-audit' | 'report';

interface AuditReportData {
  generatedAt: string;
  database: { mode: string; postgresConfigured: boolean; migrationFile: string };
  modules: Array<{ name: string; status: string; api: string; security: string; note: string }>;
}

async function computeFileSha256(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const PublicSafetyVaultView: React.FC<PublicSafetyVaultViewProps> = ({
  authToken,
  isAdmin,
  onRequireAuth,
}) => {
  const [tab, setTab] = useState<TabKey>('incidents');
  const [conn, setConn] = useState(() => getConnectionSnapshot());
  const [lowBw, setLowBw] = useState(() => isLowBandwidthModeEnabled());
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [incidents, setIncidents] = useState<PublicSafetyIncident[]>([]);
  const [evidence, setEvidence] = useState<EvidenceVaultItem[]>([]);
  const [evLogs, setEvLogs] = useState<EvidenceAccessLogEntry[]>([]);
  const [alerts, setAlerts] = useState<EmergencyAlertRecord[]>([]);
  const [directory, setDirectory] = useState<Array<{ agency: string; number: string; coverage: string }>>([]);
  const [directoryNote, setDirectoryNote] = useState('');
  const [auditReport, setAuditReport] = useState<AuditReportData | null>(null);
  const [adminLogs, setAdminLogs] = useState<AdminAccessJustificationLog[]>([]);

  // Incident form
  const [incTitle, setIncTitle] = useState('');
  const [incCategory, setIncCategory] = useState<PublicSafetyIncident['category']>('Community Concern');
  const [incSeverity, setIncSeverity] = useState<PublicSafetyIncident['severity']>('medium');
  const [incLocation, setIncLocation] = useState('');
  const [incDesc, setIncDesc] = useState('');

  // Evidence form
  const [evCaseRef, setEvCaseRef] = useState('');
  const [evNote, setEvNote] = useState('');
  const [evFile, setEvFile] = useState<File | null>(null);
  const [accessJustification, setAccessJustification] = useState('');

  // Emergency form
  const [emgType, setEmgType] = useState<EmergencyAlertRecord['alertType']>('Public Safety Threat');
  const [emgSeverity, setEmgSeverity] = useState<'urgent' | 'critical'>('urgent');
  const [emgLocation, setEmgLocation] = useState('');
  const [emgMessage, setEmgMessage] = useState('');

  // Admin Radar justification gate
  const [adminJustification, setAdminJustification] = useState('');

  const refreshConn = useCallback(() => setConn(getConnectionSnapshot()), []);
  useEffect(() => {
    window.addEventListener('online', refreshConn);
    window.addEventListener('offline', refreshConn);
    return () => {
      window.removeEventListener('online', refreshConn);
      window.removeEventListener('offline', refreshConn);
    };
  }, [refreshConn]);

  const loadPublic = useCallback(async () => {
    try {
      const [dirRes, repRes] = await Promise.all([
        fetch('/api/safety-device/emergency-directory'),
        fetch('/api/safety-device/audit-report'),
      ]);
      if (dirRes.ok) {
        const d = await dirRes.json();
        setDirectory(d.directory || []);
        setDirectoryNote(d.disclaimer || '');
      }
      if (repRes.ok) setAuditReport(await repRes.json());
    } catch {
      // keep existing state when offline
    }
  }, []);

  const loadProtected = useCallback(async () => {
    if (!authToken) return;
    const headers = { Authorization: `Bearer ${authToken}` };
    try {
      const [iRes, eRes, aRes] = await Promise.all([
        fetch('/api/safety/incidents', { headers }),
        fetch('/api/evidence', { headers }),
        fetch('/api/emergency/alerts', { headers }),
      ]);
      if (iRes.ok) {
        const d = await iRes.json();
        setIncidents(d.incidents || []);
        if (!evCaseRef && d.incidents?.[0]?.caseReference) setEvCaseRef(d.incidents[0].caseReference);
      }
      if (eRes.ok) {
        const d = await eRes.json();
        setEvidence(d.evidence || []);
        setEvLogs(d.accessLogs || []);
      }
      if (aRes.ok) {
        const d = await aRes.json();
        setAlerts(d.alerts || []);
      }
    } catch {
      // offline-safe
    }
  }, [authToken, evCaseRef]);

  useEffect(() => {
    void loadPublic();
    void loadProtected();
  }, [loadPublic, loadProtected]);

  const handleToggleLowBw = () => {
    const next = !lowBw;
    setLowBw(next);
    setLowBandwidthModeEnabled(next);
  };

  const submitIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/safety/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        title: incTitle,
        category: incCategory,
        severity: incSeverity,
        locationLabel: incLocation,
        description: incDesc,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Unable to submit incident report.');
      return;
    }
    setIncTitle('');
    setIncLocation('');
    setIncDesc('');
    setEvCaseRef(d.incident.caseReference);
    setNotice(
      d.duplicateDetected
        ? `Case ${d.incident.caseReference} saved — possible duplicate flagged for human review.`
        : `Case ${d.incident.caseReference} submitted as UNVERIFIED ALLEGATION pending human review.`,
    );
    await loadProtected();
  };

  const submitEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    if (!authToken) {
      onRequireAuth();
      return;
    }
    if (!evCaseRef || !evFile) {
      setError('Select an incident case reference and evidence file.');
      return;
    }
    const sha256Hash = await computeFileSha256(evFile);
    const res = await fetch('/api/evidence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        caseReference: evCaseRef,
        fileName: evFile.name,
        mimeType: evFile.type || 'application/octet-stream',
        byteSize: evFile.size,
        sha256Hash,
        note: evNote,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Unable to log evidence item.');
      return;
    }
    setEvFile(null);
    setEvNote('');
    setNotice(`Evidence metadata logged with SHA-256 integrity hash (${sha256Hash.slice(0, 14)}…). Status: UNVERIFIED.`);
    await loadProtected();
  };

  const logCustodyAction = async (id: string, action: EvidenceAccessLogEntry['action']) => {
    setError('');
    setNotice('');
    if (!authToken) {
      onRequireAuth();
      return;
    }
    if (accessJustification.trim().length < 5) {
      setError('Enter a clear access justification (at least 5 characters) before reading or updating evidence.');
      return;
    }
    const res = await fetch(`/api/evidence/${id}/access-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ action, justification: accessJustification }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Custody log rejected.');
      return;
    }
    setNotice(`Chain-of-custody action "${action}" recorded permanently.`);
    await loadProtected();
  };

  const submitEmergency = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    setError('');
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/emergency/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        alertType: emgType,
        severity: emgSeverity,
        locationLabel: emgLocation,
        message: emgMessage,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Emergency alert could not be recorded.');
      return;
    }
    setEmgLocation('');
    setEmgMessage('');
    setNotice(`${d.alert.alertReference}: ${d.dispatchNotice}`);
    await loadProtected();
  };

  const requestAdminOverview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/admin/sensitive-overview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ justification: adminJustification }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.error || 'Access denied.');
      return;
    }
    setAdminLogs(d.adminAccessLogs || []);
    setNotice('Access justification recorded immutably. No invisible admin browsing is permitted.');
  };

  return (
    <div className="space-y-5">
      {/* Header + Offline Super Engine Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-950 dark:text-white">
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="break-words">Public Safety Radar, Evidence Vault & Emergency</span>
            </h1>
            <p className="mt-1 break-words text-xs font-medium text-slate-700 dark:text-slate-300">
              Lawful incident reporting, SHA-256 chain-of-custody evidence vault, rate-limited emergency alerts, and justification-gated admin audit logs. AI never determines guilt, never runs continuous surveillance, and never identifies faces.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${conn.online ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'}`}>
              {conn.online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {conn.qualityLabel}
              {conn.effectiveType !== 'unknown' ? ` (${conn.effectiveType})` : ''}
            </span>
            <button
              type="button"
              onClick={handleToggleLowBw}
              className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${lowBw ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'}`}
            >
              Low-Bandwidth: {lowBw ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {([
          ['incidents', 'Safety Radar (B)', ShieldAlert],
          ['evidence', 'Evidence Vault (C)', FileLock2],
          ['emergency', 'Emergency Alert (E)', AlertTriangle],
          ['admin-audit', 'Smart Admin Radar (D)', ClipboardList],
          ['report', 'Implementation Audit', Database],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              setNotice('');
              setError('');
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold ${
              tab === key
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{notice}</span>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {tab === 'incidents' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
            AI Safety Guard: All reports start as UNVERIFIED ALLEGATIONS pending authorized human review. AI summarizes text drafts only and never declares guilt.
          </div>
          <form onSubmit={submitIncident} className="grid gap-3 sm:grid-cols-2">
            <input required value={incTitle} onChange={(e) => setIncTitle(e.target.value)} placeholder="Incident title" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input required value={incLocation} onChange={(e) => setIncLocation(e.target.value)} placeholder="Location (city / subcity / landmark)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <select value={incCategory} onChange={(e) => setIncCategory(e.target.value as PublicSafetyIncident['category'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
              <option>Community Concern</option>
              <option>Public Hazard</option>
              <option>Infrastructure Failure</option>
              <option>Traffic/Road Safety</option>
              <option>Fraud/Scam Report</option>
              <option>Harassment/Abuse Report</option>
              <option>Emergency Incident</option>
              <option>Other</option>
            </select>
            <select value={incSeverity} onChange={(e) => setIncSeverity(e.target.value as PublicSafetyIncident['severity'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <textarea required rows={3} value={incDesc} onChange={(e) => setIncDesc(e.target.value)} placeholder="Describe facts separately from assumptions..." className="rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 sm:col-span-2 sm:w-fit">
              Submit Lawful Report
            </button>
          </form>
          <div className="space-y-2">
            {incidents.map((inc) => (
              <div key={inc.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">
                    <span className="font-mono text-emerald-800 dark:text-emerald-400">{inc.caseReference}</span> · {inc.title}
                  </p>
                  <span className="font-mono text-[11px] font-bold uppercase text-amber-800 dark:text-amber-400">
                    {inc.verificationLabel.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="mt-1 break-words text-xs font-medium text-slate-800 dark:text-slate-200">{inc.aiSummaryDraft}</p>
                <p className="mt-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  {inc.category} · {inc.locationLabel} · Status: {inc.status.replace(/_/g, ' ')}
                  {inc.duplicateOfCaseRef ? ` · Possible duplicate of ${inc.duplicateOfCaseRef}` : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'evidence' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <form onSubmit={submitEvidence} className="grid gap-3 sm:grid-cols-2">
            <input required value={evCaseRef} onChange={(e) => setEvCaseRef(e.target.value)} placeholder="Case Reference (e.g. PSF-20261226-XXXX)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input type="file" onChange={(e) => setEvFile(e.target.files?.[0] || null)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input value={evNote} onChange={(e) => setEvNote(e.target.value)} placeholder="Chain-of-custody submission note" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 sm:col-span-2 sm:w-fit">
              Compute SHA-256 & Log Evidence
            </button>
          </form>
          <input value={accessJustification} onChange={(e) => setAccessJustification(e.target.value)} placeholder="Mandatory justification before verifying/toggling legal hold..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          <div className="space-y-2">
            {evidence.map((ev) => (
              <div key={ev.id} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{ev.fileName} ({ev.caseReference})</p>
                  <span className="font-mono text-[11px] font-bold text-amber-800 dark:text-amber-400">
                    {ev.verificationStatus} {ev.legalHold ? '· LEGAL HOLD' : ''}
                  </span>
                </div>
                <p className="break-all font-mono text-[11px] text-slate-800 dark:text-slate-300">
                  SHA-256: {ev.sha256Hash} · Retain until: {ev.retentionUntil}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void logCustodyAction(ev.id, 'integrity_verify')} className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                    Verify Integrity
                  </button>
                  {isAdmin && (
                    <button type="button" onClick={() => void logCustodyAction(ev.id, 'legal_hold_toggle')} className="rounded border border-amber-400 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
                      Toggle Legal Hold
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {evLogs.length > 0 && (
            <div className="space-y-1 border-t border-slate-200 pt-3 dark:border-slate-800">
              <p className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">Recent Custody Log</p>
              {evLogs.slice(0, 8).map((l) => (
                <p key={l.id} className="font-mono text-[11px] text-slate-800 dark:text-slate-300">
                  {new Date(l.accessedAt).toLocaleString()} · {l.actorName} ({l.actorRole}) · {l.action} · {l.justification}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'emergency' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {directory.map((d) => (
              <div key={d.agency} className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900/60 dark:bg-rose-950/30">
                <p className="text-[11px] font-bold text-rose-950 dark:text-rose-200">{d.agency}</p>
                <p className="mt-1 flex items-center gap-1 font-mono text-lg font-extrabold tabular-nums text-rose-800 dark:text-rose-300">
                  <Phone className="h-4 w-4" />
                  {d.number}
                </p>
              </div>
            ))}
          </div>
          {directoryNote && <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{directoryNote}</p>}
          <form onSubmit={submitEmergency} className="grid gap-3 sm:grid-cols-2">
            <select value={emgType} onChange={(e) => setEmgType(e.target.value as EmergencyAlertRecord['alertType'])} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
              <option>Public Safety Threat</option>
              <option>Medical Emergency</option>
              <option>Fire/Rescue</option>
              <option>Flood/Disaster</option>
              <option>Missing Person</option>
              <option>Other</option>
            </select>
            <select value={emgSeverity} onChange={(e) => setEmgSeverity(e.target.value as 'urgent' | 'critical')} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
              <option value="urgent">Urgent</option>
              <option value="critical">Critical</option>
            </select>
            <input required value={emgLocation} onChange={(e) => setEmgLocation(e.target.value)} placeholder="Exact location" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2" />
            <textarea required rows={2} value={emgMessage} onChange={(e) => setEmgMessage(e.target.value)} placeholder="Emergency message for authorized duty officers..." className="rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2" />
            <button type="submit" className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 sm:col-span-2 sm:w-fit">
              Log Emergency Alert (Rate-Limited)
            </button>
          </form>
          <div className="space-y-2">
            {alerts.map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <p className="text-sm font-bold text-slate-950 dark:text-slate-100">
                  <span className="font-mono text-rose-700 dark:text-rose-400">{a.alertReference}</span> · {a.alertType} ({a.deliveryStatus.replace(/_/g, ' ')})
                </p>
                <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">{a.locationLabel} — {a.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'admin-audit' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Even the application owner and National Admin must provide written access justification. Invisible administrator browsing is permanently disabled.
          </p>
          <form onSubmit={requestAdminOverview} className="flex flex-wrap gap-2">
            <input required minLength={8} value={adminJustification} onChange={(e) => setAdminJustification(e.target.value)} placeholder="Mandatory access justification (min 8 chars)..." className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800">
              Load Scoped Audit Logs
            </button>
          </form>
          <div className="space-y-2">
            {adminLogs.map((log) => (
              <div key={log.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <p className="font-mono text-xs font-bold text-slate-950 dark:text-slate-100">
                  {log.actorName} ({log.actorRole}) · {log.resourceType} · {log.resourceId}
                </p>
                <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-300">Justification: {log.justification}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'report' && auditReport && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
            <p><strong>DB Mode:</strong> {auditReport.database.mode} · <strong>PostgreSQL Configured:</strong> {auditReport.database.postgresConfigured ? 'Yes' : 'No (set DATABASE_URL)'}</p>
            <p className="mt-1"><strong>Migration File:</strong> {auditReport.database.migrationFile}</p>
          </div>
          <div className="space-y-2">
            {auditReport.modules.map((m) => (
              <div key={m.name} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{m.name}</p>
                  <span className="font-mono text-[11px] font-bold uppercase text-emerald-800 dark:text-emerald-400">
                    {m.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-300">{m.note}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
