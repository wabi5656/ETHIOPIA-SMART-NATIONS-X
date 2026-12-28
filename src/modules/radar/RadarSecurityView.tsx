import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  PhoneCall,
  Printer,
  Radar,
  Search,
  ShieldAlert,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  RadarDirectoryMatch,
  RadarIncidentRecord,
  RadarPersonType,
  RadarSeverity,
} from '../../types/operationsRadar.ts';
import type { ModuleKey } from '../../types/uems.ts';
import {
  AddisAbabaCrestSvg,
  AddisAbabaOfficialSealSvg,
  AddisAbabaWatermarkSvg,
  SignatureInkSvg,
} from '../../components/AddisAbabaEducationCrest.tsx';

interface RadarSecurityViewProps {
  token: string | null;
  userRole: string;
  onNavigate?: (mod: ModuleKey) => void;
  onRequestAuth?: () => void;
}

interface RadarAnalyticsState {
  repeatOffenders: Array<{
    key: string;
    fullName: string;
    idCode: string;
    personType: RadarPersonType;
    photoDataUrl?: string;
    count: number;
    highestSeverity: RadarSeverity;
  }>;
  hotZones: Array<{ location: string; count: number }>;
  summary: { total: number; active: number; escalated: number; critical: number; resolved: number };
}

const SEVERITY_BADGE: Record<RadarSeverity, string> = {
  low: 'bg-sky-50 text-sky-800 border-sky-300',
  medium: 'bg-amber-50 text-amber-800 border-amber-300',
  high: 'bg-orange-50 text-orange-900 border-orange-400',
  critical: 'bg-red-100 text-red-900 border-red-400',
};

const SEVERITY_COLOR: Record<RadarSeverity, string> = {
  low: '#38bdf8',
  medium: '#f59e0b',
  high: '#f97316',
  critical: '#ef4444',
};

export const RadarSecurityView: React.FC<RadarSecurityViewProps> = ({
  token,
  onNavigate,
  onRequestAuth,
}) => {
  const [incidents, setIncidents] = useState<RadarIncidentRecord[]>([]);
  const [analytics, setAnalytics] = useState<RadarAnalyticsState | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [matches, setMatches] = useState<RadarDirectoryMatch[]>([]);
  const [selectedPerson, setSelectedPerson] = useState<RadarDirectoryMatch | null>(null);

  // Disturbance entry fields (auto-filled when match clicked)
  const [fullName, setFullName] = useState('');
  const [idCode, setIdCode] = useState('');
  const [personType, setPersonType] = useState<RadarPersonType>('student');
  const [departmentOrGrade, setDepartmentOrGrade] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [evidenceSnapshot, setEvidenceSnapshot] = useState<string | undefined>(undefined);
  const [location, setLocation] = useState('Main Campus / Classroom');
  const [disturbanceType, setDisturbanceType] = useState('Classroom Disturbance');
  const [severity, setSeverity] = useState<RadarSeverity>('high');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [printIncident, setPrintIncident] = useState<RadarIncidentRecord | null>(null);

  // Live Camera snapshot support
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const authHeaders = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const loadIncidents = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/radar/incidents', { headers: authHeaders() });
      if (res.ok) {
        const d = await res.json();
        setIncidents(d.incidents || []);
        setAnalytics({
          repeatOffenders: d.repeatOffenders || [],
          hotZones: d.hotZones || [],
          summary: d.summary || { total: 0, active: 0, escalated: 0, critical: 0, resolved: 0 },
        });
      }
    } catch {
      // ignore transient error
    }
  }, [authHeaders, token]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

  // Fast debounced directory auto-search for Students, Teachers & Staff
  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/radar/search?q=${encodeURIComponent(searchQuery.trim())}`,
          { headers: authHeaders() },
        );
        if (res.ok) {
          const d = await res.json();
          setMatches(d.matches || []);
        }
      } catch {
        // ignore search error
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [authHeaders, searchQuery, token]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    const clean = () => document.body.classList.remove('printing-certificate-modal');
    window.addEventListener('afterprint', clean);
    return () => {
      stopCamera();
      window.removeEventListener('afterprint', clean);
      clean();
    };
  }, [stopCamera]);

  const handleStartCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setFeedback({ ok: false, text: 'Camera unavailable or blocked. You can still upload a photo file below.' });
    }
  };

  const handleCaptureSnapshot = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(640, vid.videoWidth || 480);
    canvas.height = Math.min(480, vid.videoHeight || 360);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    setEvidenceSnapshot(dataUrl);
    if (!photoDataUrl) setPhotoDataUrl(dataUrl);
    stopCamera();
    setFeedback({ ok: true, text: 'Camera snapshot captured and attached to this Radar incident.' });
  };

  const handleUploadEvidence = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEvidenceSnapshot(reader.result);
        if (!photoDataUrl) setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSelectMatch = (m: RadarDirectoryMatch) => {
    setSelectedPerson(m);
    setFullName(m.fullName);
    setIdCode(m.idCode);
    setPersonType(m.personType);
    setDepartmentOrGrade(m.departmentOrGrade);
    setPhotoDataUrl(m.photoDataUrl);
    setFeedback({
      ok: true,
      text: `Auto-loaded ${m.fullName} (ID: ${m.idCode}) into Radar capture form.`,
    });
  };

  const handleLogDisturbance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/radar/incidents', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          personId: selectedPerson?.personId,
          personType,
          fullName,
          idCode,
          departmentOrGrade,
          schoolId: selectedPerson?.schoolId,
          photoDataUrl,
          evidenceSnapshotDataUrl: evidenceSnapshot,
          location,
          disturbanceType,
          severity,
          description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data.error || 'Could not log disturbance.' });
      } else {
        setFeedback({
          ok: true,
          text: `RADAR logged ${data.incident.fullName} (${data.incident.idCode}) — Ref ${data.incident.incidentNumber} alerted Admin immediately!`,
        });
        setSelectedPerson(null);
        setFullName('');
        setIdCode('');
        setDepartmentOrGrade('');
        setPhotoDataUrl(undefined);
        setEvidenceSnapshot(undefined);
        setDescription('');
        await loadIncidents();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEscalate = async (id: string, action: 'admin' | 'parent_call' | 'resolve') => {
    if (!token) return;
    const res = await fetch(`/api/radar/incidents/${encodeURIComponent(id)}/escalate`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setFeedback({
        ok: true,
        text:
          action === 'resolve'
            ? 'Incident marked resolved.'
            : action === 'parent_call'
              ? 'Parent/guardian alert dispatched.'
              : 'Escalated to National & School Admin.',
      });
      await loadIncidents();
    }
  };

  const triggerPrintIncident = () => {
    document.body.classList.add('printing-certificate-modal');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => document.body.classList.remove('printing-certificate-modal'), 600);
    }, 80);
  };

  // Plot real database incidents onto the live radar scope rings
  const scopeBlips = incidents.slice(0, 18).map((inc, idx) => {
    const ringRadius =
      inc.severity === 'critical' ? 24 : inc.severity === 'high' ? 46 : inc.severity === 'medium' ? 66 : 84;
    const angle = ((idx * 137.5) % 360) * (Math.PI / 180);
    return {
      id: inc.id,
      x: 110 + Math.cos(angle) * ringRadius,
      y: 110 + Math.sin(angle) * ringRadius,
      color: SEVERITY_COLOR[inc.severity],
      label: inc.idCode,
    };
  });

  return (
    <div className="space-y-5">
      {/* Hero Banner with Live SVG Radar Scope */}
      <section className="overflow-hidden rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-slate-950 via-[#072b28] to-[#0b2d82] p-5 text-white shadow-sm">
        <div className="flex flex-col items-center gap-5 md:flex-row md:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/20 px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider text-emerald-300 uppercase">
              <Radar className="h-3.5 w-3.5" />
              <span>RADAR · Disturbance Auto-Search &amp; Identity Log</span>
            </div>
            <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Campus &amp; Operations Radar Watch
            </h2>
            <p className="mt-1.5 text-xs text-emerald-100/90 sm:text-sm">
              Whenever a disturbance occurs, Radar immediately searches the registered directory by
              name or ID, auto-fills the person&apos;s <strong>Full Name, ID Number, Photo &amp; Grade/Role</strong>,
              captures live camera evidence, and alerts Admin in real time.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: 'Total Logged', val: analytics?.summary.total ?? 0 },
                { label: 'Active Alerts', val: analytics?.summary.active ?? 0 },
                { label: 'High / Critical', val: analytics?.summary.critical ?? 0 },
                { label: 'Resolved', val: analytics?.summary.resolved ?? 0 },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border border-white/15 bg-white/10 px-3 py-2">
                  <div className="font-mono text-lg font-extrabold tabular-nums">{s.val}</div>
                  <div className="text-[10px] text-emerald-100/80">{s.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive SVG Radar Scope */}
          <div className="relative shrink-0">
            <svg viewBox="0 0 220 220" className="h-44 w-44 drop-shadow-lg sm:h-48 sm:w-48" aria-label="Live Radar Scope">
              <circle cx="110" cy="110" r="102" fill="#041c1a" stroke="#10b981" strokeWidth="2.5" />
              <circle cx="110" cy="110" r="78" fill="none" stroke="#10b981" strokeOpacity="0.35" strokeDasharray="4 4" />
              <circle cx="110" cy="110" r="52" fill="none" stroke="#10b981" strokeOpacity="0.35" />
              <circle cx="110" cy="110" r="26" fill="none" stroke="#ef4444" strokeOpacity="0.55" />
              <line x1="8" y1="110" x2="212" y2="110" stroke="#10b981" strokeOpacity="0.25" />
              <line x1="110" y1="8" x2="110" y2="212" stroke="#10b981" strokeOpacity="0.25" />
              <g className="origin-center animate-spin" style={{ animationDuration: '4.5s', transformOrigin: '110px 110px' }}>
                <path d="M110 110 L110 12 A98 98 0 0 1 182 44 Z" fill="rgba(16,185,129,0.22)" />
                <line x1="110" y1="110" x2="110" y2="12" stroke="#34d399" strokeWidth="2" />
              </g>
              {scopeBlips.map((b) => (
                <g key={b.id}>
                  <circle cx={b.x} cy={b.y} r="5.5" fill={b.color} stroke="#ffffff" strokeWidth="1" />
                </g>
              ))}
              <circle cx="110" cy="110" r="3.5" fill="#34d399" />
            </svg>
          </div>
        </div>
      </section>

      {!token && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <span>Sign in to search registered students/staff, activate Radar capture, and alert Admin.</span>
          {onRequestAuth && (
            <button
              type="button"
              onClick={onRequestAuth}
              className="rounded-lg bg-[#0b2d82] px-3 py-1.5 font-bold text-white"
            >
              Sign In
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            feedback.ok
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Split: Auto-Search + Disturbance Capture | Repeat Offenders + Feed */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          {/* Instant Directory Search */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0b2d82] dark:text-blue-300">
              <Search className="h-4 w-4" />
              <span>1. Instant Auto-Search (Name / ID / Grade)</span>
            </h3>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Tap any result to auto-fill Name, Photo, ID Number &amp; Grade/Department. Uses live directory matching plus optional camera snapshot evidence.
            </p>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student or staff name / ID code..."
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {matches.length === 0 ? (
                <p className="py-3 text-center text-[11px] text-slate-500">
                  {token ? 'No matching student or staff records found.' : 'Sign in to search directory.'}
                </p>
              ) : (
                matches.map((m) => (
                  <button
                    key={`${m.personType}-${m.personId}`}
                    type="button"
                    onClick={() => handleSelectMatch(m)}
                    className={`flex w-full items-center gap-2.5 rounded-lg border p-2 text-left text-xs transition hover:bg-blue-50 dark:hover:bg-slate-800 ${
                      selectedPerson?.personId === m.personId
                        ? 'border-[#0b2d82] bg-blue-50 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-blue-50">
                      {m.photoDataUrl ? (
                        <img src={m.photoDataUrl} alt={m.fullName} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-bold text-[#0b2d82]">
                          {m.fullName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-slate-900 dark:text-white">{m.fullName}</div>
                      <div className="truncate font-mono text-[10px] text-slate-500">
                        ID: {m.idCode} · {m.subtitle}
                      </div>
                    </div>
                    <UserCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Capture & Log Form */}
          <form
            onSubmit={handleLogDisturbance}
            className="space-y-3 rounded-xl border border-red-200 bg-white p-4 dark:border-red-900/60 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-red-800 dark:text-red-300">
              <ShieldAlert className="h-4 w-4" />
              <span>2. Capture Evidence &amp; Auto-Log Disturbance</span>
            </h3>

            {/* Camera / Photo Evidence Preview */}
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-950">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 border-[#0b2d82] bg-white">
                {evidenceSnapshot || photoDataUrl ? (
                  <img
                    src={evidenceSnapshot || photoDataUrl}
                    alt={fullName || 'Captured evidence'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[10px] font-bold text-slate-400">
                    PHOTO
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-wrap gap-1.5">
                {!cameraActive ? (
                  <button
                    type="button"
                    onClick={() => void handleStartCamera()}
                    className="inline-flex items-center gap-1 rounded-md bg-[#0b2d82] px-2.5 py-1.5 text-[10px] font-bold text-white"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Live Camera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCaptureSnapshot}
                    className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2.5 py-1.5 text-[10px] font-bold text-white"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Snap Photo
                  </button>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-700">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Photo</span>
                  <input type="file" accept="image/*" onChange={handleUploadEvidence} className="hidden" />
                </label>
              </div>
            </div>

            {cameraActive && (
              <video ref={videoRef} playsInline muted className="h-44 w-full rounded-lg bg-black object-cover" />
            )}

            <div className="grid grid-cols-2 gap-2">
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name (auto-filled)"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={idCode}
                onChange={(e) => setIdCode(e.target.value)}
                placeholder="ID number (auto-filled)"
                className="rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={personType}
                onChange={(e) => setPersonType(e.target.value as RadarPersonType)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="student">Student</option>
                <option value="staff">Staff / Employee</option>
                <option value="visitor">Visitor</option>
                <option value="unknown">Unknown</option>
              </select>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as RadarSeverity)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="low">Low Severity</option>
                <option value="medium">Medium Severity</option>
                <option value="high">High Severity</option>
                <option value="critical">Critical Alert</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Location / Classroom"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                value={disturbanceType}
                onChange={(e) => setDisturbanceType(e.target.value)}
                placeholder="Disturbance type"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Factual description of disturbance..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-red-700 py-2.5 text-xs font-extrabold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {busy ? 'Logging Radar Alert…' : 'LOG TO RADAR & ALERT ADMIN'}
            </button>
          </form>
        </div>

        {/* Right Column: Repeat Offenders + Live Incident Feed */}
        <div className="space-y-4 lg:col-span-7">
          {analytics && analytics.repeatOffenders.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/25">
              <h3 className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-amber-950 uppercase dark:text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                <span>Repeat-Incident Radar Watchlist</span>
              </h3>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {analytics.repeatOffenders.slice(0, 6).map((ro) => (
                  <div
                    key={ro.key}
                    className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-white p-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-amber-300 bg-blue-50">
                      {ro.photoDataUrl ? (
                        <img src={ro.photoDataUrl} alt={ro.fullName} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center font-bold text-[#0b2d82]">
                          {ro.fullName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{ro.fullName}</div>
                      <div className="font-mono text-[10px] text-slate-500">{ro.idCode}</div>
                    </div>
                    <span className="rounded bg-red-100 px-2 py-0.5 font-mono text-[10px] font-bold text-red-900">
                      {ro.count}x
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Recorded Radar Disturbance Log ({incidents.length})
            </h3>
            <div className="mt-3 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
              {incidents.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  No disturbances logged yet. Use the instant search or camera capture on the left.
                </p>
              ) : (
                incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-start gap-3">
                      <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg border-2 border-[#0b2d82] bg-blue-50">
                        {inc.photoDataUrl || inc.evidenceSnapshotDataUrl ? (
                          <img
                            src={inc.photoDataUrl || inc.evidenceSnapshotDataUrl}
                            alt={inc.fullName}
                            className="h-full w-full object-cover object-top"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center font-bold text-[#0b2d82]">
                            {inc.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {inc.fullName}{' '}
                            <span className="font-mono text-[10px] text-slate-500">({inc.idCode})</span>
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${SEVERITY_BADGE[inc.severity]}`}
                          >
                            {inc.severity}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {inc.incidentNumber} · {inc.departmentOrGrade} · {inc.location} ·{' '}
                          {inc.createdAt.slice(0, 16).replace('T', ' ')}
                        </p>
                        <p className="mt-1 text-slate-700 dark:text-slate-300">{inc.description}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintIncident(inc)}
                            className="inline-flex items-center gap-1 rounded bg-[#0b2d82] px-2 py-1 text-[10px] font-bold text-white"
                          >
                            <Printer className="h-3 w-3" />
                            Print Sheet
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleEscalate(inc.id, 'parent_call')}
                            className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900"
                          >
                            <PhoneCall className="h-3 w-3" />
                            Alert Parent
                          </button>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => onNavigate('smart-call-x')}
                              className="inline-flex items-center gap-1 rounded border border-blue-300 bg-blue-50 px-2 py-1 text-[10px] font-bold text-[#0b2d82]"
                            >
                              Call Parent / Office
                            </button>
                          )}
                          {inc.status !== 'resolved' && (
                            <button
                              type="button"
                              onClick={() => void handleEscalate(inc.id, 'resolve')}
                              className="inline-flex items-center gap-1 rounded border border-emerald-400 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-900"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Resolve
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Exact-Shape Printable Radar Incident Sheet */}
      {printIncident &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto p-3">
            <div
              className="no-print fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
              onClick={() => setPrintIncident(null)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex w-full max-w-3xl flex-col gap-3">
              <div className="no-print flex items-center justify-between rounded-xl bg-slate-900 px-4 py-2.5 text-white">
                <span className="text-xs font-bold uppercase">Radar Incident Sheet Preview</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={triggerPrintIncident}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-extrabold text-[#0b2d82]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintIncident(null)}
                    className="rounded-lg border border-slate-600 p-1.5 text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="print-certificate-sheet print-preserve-shape overflow-hidden rounded-xl border-[6px] border-[#0b2d82] bg-[#fcfbf7] p-1.5 text-slate-900">
                <div className="relative border-[3px] border-[#d4a62a] bg-[#fcfbf7] p-6">
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <AddisAbabaWatermarkSvg className="h-72 w-72" opacity={0.075} />
                  </div>
                  <div className="relative z-10 -mx-6 -mt-6 mb-5 flex items-center justify-between border-b-4 border-[#eab308] bg-[#0b2d82] px-6 py-4 text-white">
                    <AddisAbabaCrestSvg className="h-14 w-14 shrink-0" />
                    <div className="flex-1 text-center">
                      <p className="text-[10px] font-bold tracking-widest text-amber-200 uppercase">
                        ESN-X RADAR · OFFICIAL INCIDENT RECORD
                      </p>
                      <h2 className="mt-1 font-serif text-xl font-extrabold uppercase">
                        Disturbance &amp; Identity Report
                      </h2>
                    </div>
                    <div className="w-14 shrink-0" />
                  </div>

                  <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5 text-xs">
                      <p className="font-mono text-xs font-bold text-[#0b2d82]">
                        Incident No: {printIncident.incidentNumber}
                      </p>
                      <p><strong>Full Name:</strong> {printIncident.fullName}</p>
                      <p><strong>ID Number:</strong> <span className="font-mono">{printIncident.idCode}</span></p>
                      <p><strong>Category / Grade:</strong> {printIncident.personType.toUpperCase()} · {printIncident.departmentOrGrade}</p>
                      <p><strong>Location:</strong> {printIncident.location}</p>
                      <p><strong>Severity:</strong> {printIncident.severity.toUpperCase()}</p>
                      <p><strong>Timestamp:</strong> {printIncident.createdAt.slice(0, 19).replace('T', ' ')}</p>
                    </div>
                    <div className="flex gap-2">
                      {(printIncident.photoDataUrl || printIncident.evidenceSnapshotDataUrl) && (
                        <div className="border-2 border-[#0b2d82] bg-white p-1">
                          <img
                            src={printIncident.photoDataUrl || printIncident.evidenceSnapshotDataUrl}
                            alt={printIncident.fullName}
                            className="h-28 w-24 object-cover object-top"
                          />
                        </div>
                      )}
                      {printIncident.evidenceSnapshotDataUrl &&
                        printIncident.evidenceSnapshotDataUrl !== printIncident.photoDataUrl && (
                          <div className="border-2 border-red-700 bg-white p-1">
                            <img
                              src={printIncident.evidenceSnapshotDataUrl}
                              alt="Evidence"
                              className="h-28 w-32 object-cover"
                            />
                          </div>
                        )}
                    </div>
                  </div>

                  <div className="relative z-10 mt-4 rounded border border-slate-300 bg-white/90 p-3 text-xs">
                    <strong>Description ({printIncident.disturbanceType}):</strong> {printIncident.description}
                  </div>

                  <div className="relative z-10 mt-6 flex items-end justify-between border-t border-[#d4a62a] pt-4">
                    <div>
                      <p className="font-mono text-[9px] text-slate-600">
                        SHA-256: {printIncident.verificationHash.slice(0, 28)}...
                      </p>
                      <SignatureInkSvg variant="director" className="mt-2 h-8 w-28" />
                      <p className="text-[10px] font-bold">
                        Reported by: {printIncident.reportedByName} ({printIncident.reportedByRole})
                      </p>
                    </div>
                    <AddisAbabaOfficialSealSvg schoolCode={printIncident.idCode} className="h-20 w-20" />
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
