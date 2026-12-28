import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Briefcase,
  Building2,
  CheckCircle2,
  ExternalLink,
  Flag,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type {
  EmployerProfileRecord,
  JobApplicantProfile,
  JobApplicationRecord,
  JobListingRecord,
  JobSourceRecord,
} from '../../types/lifeAndJobRadar.ts';
import type { ModuleKey } from '../../types/uems.ts';

interface JobRadarXViewProps {
  authToken: string | null;
  isAdmin: boolean;
  onRequireAuth: () => void;
  onNavigate: (mod: ModuleKey) => void;
}

type JobTab =
  | 'find'
  | 'new'
  | 'employers'
  | 'match'
  | 'remote'
  | 'internships'
  | 'cv'
  | 'applications'
  | 'interview'
  | 'career'
  | 'report'
  | 'admin';

function safeExternalUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export const JobRadarXView: React.FC<JobRadarXViewProps> = ({
  authToken,
  isAdmin,
  onRequireAuth,
  onNavigate,
}) => {
  const [tab, setTab] = useState<JobTab>('find');
  const [query, setQuery] = useState('');
  const [listings, setListings] = useState<JobListingRecord[]>([]);
  const [sources, setSources] = useState<JobSourceRecord[]>([]);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [employers, setEmployers] = useState<EmployerProfileRecord[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Personal state
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [matchSkills, setMatchSkills] = useState('React, TypeScript, English, Customer Service');
  const [matchLoc, setMatchLoc] = useState('');
  const [matches, setMatches] = useState<Array<{ job: JobListingRecord; score: number; matchedSkills: string[]; missingSkills: string[]; explanation: string; recommendedTracks: string[] }>>([]);

  // CV form
  const [cvName, setCvName] = useState('');
  const [cvHeadline, setCvHeadline] = useState('');
  const [cvSkills, setCvSkills] = useState('');
  const [cvExp, setCvExp] = useState('1');
  const [cvSummary, setCvSummary] = useState('');

  // Alert form
  const [alertKw, setAlertKw] = useState('');

  // Employer form
  const [empOrg, setEmpOrg] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empCity, setEmpCity] = useState('Addis Ababa');

  // Report form
  const [repJobTitle, setRepJobTitle] = useState('');
  const [repReason, setRepReason] = useState('Suspicious Fee / Scam Warning');
  const [repDetails, setRepDetails] = useState('');

  // Admin stats
  const [adminStats, setAdminStats] = useState<Record<string, number> | null>(null);
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');

  const loadJobs = useCallback(async (searchTerm = query, mode = '') => {
    try {
      const params = new URLSearchParams();
      if (searchTerm.trim()) params.set('q', searchTerm.trim());
      if (mode === 'remote') params.set('mode', 'remote');
      if (mode === 'internship') params.set('mode', 'internship');
      if (mode === 'new') params.set('new', '1');
      const res = await fetch(`/api/job-radar/listings?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setListings(d.listings || []);
        setSources(d.sources || []);
        setLastSync(d.lastSuccessfulSync || null);
        setEmployers(d.employers || []);
      }
    } catch {
      // offline-safe
    }
  }, [query]);

  const loadPersonal = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/job-radar/me', { headers: { Authorization: `Bearer ${authToken}` } });
      if (res.ok) {
        const d = await res.json();
        setSavedIds(d.savedJobIds || []);
        setApplications(d.applications || []);
        const p: JobApplicantProfile | null = d.profile;
        if (p) {
          setCvName(p.fullName || '');
          setCvHeadline(p.headline || '');
          setCvSkills((p.skills || []).join(', '));
          setCvExp(String(p.experienceYears || 0));
          setCvSummary(p.cvSummary || '');
        }
      }
    } catch {
      // ignore offline
    }
  }, [authToken]);

  useEffect(() => {
    const mode = tab === 'remote' ? 'remote' : tab === 'internships' ? 'internship' : tab === 'new' ? 'new' : '';
    void loadJobs(query, mode);
    void loadPersonal();
  }, [tab, loadPersonal]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/job-radar/sync', { method: 'POST' });
      const d = await res.json();
      await loadJobs(query, tab === 'remote' ? 'remote' : tab === 'internships' ? 'internship' : tab === 'new' ? 'new' : '');
      setNotice(`Sync completed: ${d.addedTotal || 0} new real job(s) discovered (${d.totalListings || 0} total active).`);
    } catch {
      setError('Unable to reach public job feeds right now — showing cached jobs.');
    } finally {
      setSyncing(false);
    }
  };

  const runMatch = async () => {
    setError('');
    const res = await fetch('/api/job-radar/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skills: matchSkills, preferredLocation: matchLoc }),
    });
    if (res.ok) {
      const d = await res.json();
      setMatches(d.matches || []);
    }
  };

  const toggleSaveJob = async (jobId: string) => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch(`/api/job-radar/save/${jobId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      const d = await res.json();
      setSavedIds(d.savedJobIds || []);
    }
  };

  const prepareApplication = async (job: JobListingRecord) => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    const res = await fetch('/api/job-radar/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ jobId: job.id, userReviewed: true, status: 'prepared' }),
    });
    if (res.ok) {
      setNotice(`Saved "${job.title}" to My Applications. Open the original employer link below to submit officially.`);
      await loadPersonal();
    }
  };

  const renderJobCard = (job: JobListingRecord) => {
    const extUrl = safeExternalUrl(job.applicationUrl);
    const saved = savedIds.includes(job.id);
    return (
      <div key={job.id} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-sm font-extrabold text-slate-950 dark:text-white">{job.title}</h3>
            <p className="mt-0.5 break-words text-xs font-semibold text-slate-800 dark:text-slate-300">
              {job.employerName} · {job.locationLabel} ({job.workMode.toUpperCase()})
            </p>
          </div>
          <span className="shrink-0 font-mono text-[11px] font-bold uppercase text-amber-800 dark:text-amber-400">
            {job.verificationStatus === 'verified_source' ? 'VERIFIED SOURCE' : 'SOURCE NOT VERIFIED'}
          </span>
        </div>
        <div className="flex flex-wrap gap-3 font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300">
          {job.isNew && <span className="text-emerald-800 dark:text-emerald-400">NEW JOB</span>}
          <span>Source: {job.sourceName}</span>
          {job.salaryText && <span>Salary: {job.salaryText}</span>}
        </div>
        {job.scamWarnings.length > 0 && (
          <div className="rounded-lg border border-rose-300 bg-rose-50 p-2 text-xs font-semibold text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            Warning: {job.scamWarnings[0]}
          </div>
        )}
        <p className="break-words text-xs font-medium text-slate-800 dark:text-slate-300">
          {job.description.slice(0, 220)}{job.description.length > 220 ? '…' : ''}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {extUrl && (
            <a
              href={extUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <span>Open Original Portal</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => void prepareApplication(job)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            Track Application
          </button>
          <button
            type="button"
            onClick={() => void toggleSaveJob(job.id)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-950 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {saved ? 'Saved' : 'Save Job'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header + Auto-Sync Status */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-slate-950 dark:text-white">
              <Briefcase className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="break-words">ETHIO JOB RADAR X (v5.0)</span>
            </h1>
            <p className="mt-1 break-words text-xs font-medium text-slate-700 dark:text-slate-300">
              Real-time job discovery from permitted public HTTPS feeds (auto-syncs every 30 minutes). Zero fake jobs or unverified badges.
            </p>
            <p className="mt-1 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Last successful sync: {lastSync ? new Date(lastSync).toLocaleString() : 'Click Sync Now to pull live jobs'} · Active listings: {listings.length}
            </p>
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing Live Feeds…' : 'Sync Live Jobs Now'}
          </button>
        </div>
      </div>

      {/* Section Navigation A–K + Admin */}
      <div className="flex flex-wrap gap-1.5">
        {([
          ['find', 'A. Find Jobs'],
          ['new', 'B. New Jobs'],
          ['employers', 'C. Verified Employers'],
          ['match', 'D. Job Match For Me'],
          ['remote', 'E. Remote Jobs'],
          ['internships', 'F. Internships & Training'],
          ['cv', 'G. Create My CV'],
          ['applications', 'H. My Applications'],
          ['interview', 'I. Interview Prep'],
          ['career', 'J. Career Development'],
          ['report', 'K. Report Suspicious Job'],
          ...(isAdmin ? [['admin', 'Admin Radar'] as const] : []),
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id as JobTab);
              setNotice('');
              setError('');
            }}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
              tab === id
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
            }`}
          >
            {label}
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

      {(tab === 'find' || tab === 'new' || tab === 'remote' || tab === 'internships') && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-600 dark:text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadJobs(query, tab === 'remote' ? 'remote' : tab === 'internships' ? 'internship' : tab === 'new' ? 'new' : '');
                }}
                placeholder="Search title, skill, employer, location..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadJobs(query, tab === 'remote' ? 'remote' : tab === 'internships' ? 'internship' : tab === 'new' ? 'new' : '')}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
            >
              Search
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {listings.map(renderJobCard)}
            {listings.length === 0 && (
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                No cached jobs match this filter yet. Click <strong>Sync Live Jobs Now</strong> to pull real public job announcements.
              </p>
            )}
          </div>
        </div>
      )}

      {tab === 'match' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={matchSkills} onChange={(e) => setMatchSkills(e.target.value)} placeholder="Your skills (comma-separated)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input value={matchLoc} onChange={(e) => setMatchLoc(e.target.value)} placeholder="Preferred location (optional)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          </div>
          <button type="button" onClick={() => void runMatch()} className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white">
            <Sparkles className="h-4 w-4" />
            Calculate Transparent Skill Match
          </button>
          <div className="space-y-2">
            {matches.map((m) => (
              <div key={m.job.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{m.job.title} — {m.job.employerName}</p>
                  <span className="font-mono text-sm font-extrabold tabular-nums text-emerald-800 dark:text-emerald-400">{m.score}%</span>
                </div>
                <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-300">{m.explanation}</p>
                {m.recommendedTracks.length > 0 && (
                  <p className="mt-1 text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                    Learn missing skills in Academy: {m.recommendedTracks.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'employers' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
            <Building2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Register Organization for Verification
          </h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!authToken) { onRequireAuth(); return; }
              const res = await fetch('/api/job-radar/employers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ organizationName: empOrg, contactEmail: empEmail, city: empCity }),
              });
              if (res.ok) {
                setEmpOrg(''); setEmpEmail('');
                setNotice('Employer submitted — verification status is PENDING REVIEW until officially confirmed.');
              }
            }}
            className="grid gap-3 sm:grid-cols-3"
          >
            <input required value={empOrg} onChange={(e) => setEmpOrg(e.target.value)} placeholder="Organization name" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input required type="email" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} placeholder="Official email" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input value={empCity} onChange={(e) => setEmpCity(e.target.value)} placeholder="City" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white sm:col-span-3 sm:w-fit">Submit Employer Verification</button>
          </form>
          {employers.length === 0 ? (
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">No verified employers listed yet — badges appear only after real verification.</p>
          ) : (
            employers.map((emp) => (
              <p key={emp.id} className="text-xs font-bold text-slate-950 dark:text-slate-100">{emp.organizationName} · {emp.city}, {emp.country}</p>
            ))
          )}
        </div>
      )}

      {tab === 'cv' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
            <UserCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Create My CV & Job Alerts
          </h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!authToken) { onRequireAuth(); return; }
              const res = await fetch('/api/job-radar/profile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                body: JSON.stringify({ fullName: cvName, headline: cvHeadline, skills: cvSkills, experienceYears: Number(cvExp), cvSummary }),
              });
              if (res.ok) setNotice('Applicant CV profile saved securely.');
            }}
            className="grid gap-3 sm:grid-cols-2"
          >
            <input required value={cvName} onChange={(e) => setCvName(e.target.value)} placeholder="Full name" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input value={cvHeadline} onChange={(e) => setCvHeadline(e.target.value)} placeholder="Professional headline" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input value={cvSkills} onChange={(e) => setCvSkills(e.target.value)} placeholder="Skills (comma-separated)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <input type="number" value={cvExp} onChange={(e) => setCvExp(e.target.value)} placeholder="Years of experience" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <textarea rows={3} value={cvSummary} onChange={(e) => setCvSummary(e.target.value)} placeholder="Short career summary..." className="rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:col-span-2" />
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white sm:col-span-2 sm:w-fit">Save CV Profile</button>
          </form>
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <Bell className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <input value={alertKw} onChange={(e) => setAlertKw(e.target.value)} placeholder="Alert keywords (e.g. react, accounting)" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
            <button
              type="button"
              onClick={async () => {
                if (!authToken) { onRequireAuth(); return; }
                const res = await fetch('/api/job-radar/alerts', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                  body: JSON.stringify({ keywords: alertKw }),
                });
                if (res.ok) { setAlertKw(''); setNotice('Instant in-app job alert rule saved.'); }
              }}
              className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300"
            >
              Save Alert
            </button>
          </div>
        </div>
      )}

      {tab === 'applications' && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Applications are never auto-sent without your review. External submissions are marked SUBMITTED only once confirmed on the employer portal.
          </p>
          {applications.map((a) => (
            <div key={a.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{a.jobTitle} — {a.employerName}</p>
              <p className="mt-0.5 font-mono text-[11px] font-bold uppercase text-emerald-800 dark:text-emerald-400">Status: {a.status.replace(/_/g, ' ')}</p>
            </div>
          ))}
          {applications.length === 0 && <p className="text-xs text-slate-700 dark:text-slate-300">No tracked applications yet.</p>}
        </div>
      )}

      {(tab === 'interview' || tab === 'career') && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-extrabold text-slate-950 dark:text-white">
            {tab === 'interview' ? 'Interview Preparation Guide' : 'Career Development & Skill Academy'}
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-xs font-medium text-slate-800 dark:text-slate-200">
            <li>Research the real employer mission and match your verified skills clearly.</li>
            <li>Never pay recruitment fees or share passwords/PINs during an interview.</li>
            <li>Prepare concrete examples of problems you solved and results you measured.</li>
          </ul>
          <button
            type="button"
            onClick={() => onNavigate('life-transformation-engine')}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
          >
            Open Skill-to-Income Academy (16 Tracks)
          </button>
        </div>
      )}

      {tab === 'report' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!authToken) { onRequireAuth(); return; }
            const res = await fetch('/api/job-radar/reports', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
              body: JSON.stringify({ jobTitle: repJobTitle, reasonCategory: repReason, details: repDetails }),
            });
            if (res.ok) { setRepJobTitle(''); setRepDetails(''); setNotice('Report logged for human moderation review.'); }
          }}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-950 dark:text-white">
            <Flag className="h-4 w-4 text-rose-700 dark:text-rose-400" />
            Report Suspicious Job or Employer
          </h2>
          <input required value={repJobTitle} onChange={(e) => setRepJobTitle(e.target.value)} placeholder="Job title or employer name" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          <select value={repReason} onChange={(e) => setRepReason(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
            <option>Suspicious Fee / Scam Warning</option>
            <option>Fake Employer Identity</option>
            <option>Misleading Salary Claim</option>
            <option>Requests Sensitive Credentials</option>
            <option>Expired / Duplicate Listing</option>
          </select>
          <textarea required rows={3} value={repDetails} onChange={(e) => setRepDetails(e.target.value)} placeholder="Describe what happened..." className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
          <button type="submit" className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-bold text-white">Submit Report</button>
        </form>
      )}

      {tab === 'admin' && isAdmin && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={async () => {
              const res = await fetch('/api/job-radar/admin-stats', { headers: { Authorization: `Bearer ${authToken}` } });
              if (res.ok) setAdminStats(await res.json());
            }}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
          >
            Load Live Admin Metrics
          </button>
          {adminStats && (
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {Object.entries(adminStats).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300">{k}</p>
                  <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-slate-950 dark:text-white">{v}</p>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <p className="text-xs font-bold text-slate-950 dark:text-white">Feed Health & Add Authorized RSS/JSON Source</p>
            {sources.map((src) => (
              <p key={src.id} className="font-mono text-[11px] text-slate-800 dark:text-slate-300">
                {src.name} · {src.lastStatus.toUpperCase()} {src.lastSyncedAt ? `(${new Date(src.lastSyncedAt).toLocaleString()})` : ''} {src.lastError ? `— ${src.lastError}` : ''}
              </p>
            ))}
            <div className="flex flex-wrap gap-2">
              <input value={newSourceName} onChange={(e) => setNewSourceName(e.target.value)} placeholder="Source name" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
              <input value={newSourceUrl} onChange={(e) => setNewSourceUrl(e.target.value)} placeholder="https://example.com/jobs.rss" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch('/api/job-radar/sources', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                    body: JSON.stringify({ name: newSourceName, feedUrl: newSourceUrl }),
                  });
                  if (res.ok) { setNewSourceName(''); setNewSourceUrl(''); setNotice('Feed source added.'); await loadJobs(); }
                  else setError('Valid public HTTPS URL required.');
                }}
                className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300"
              >
                Add Feed
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
