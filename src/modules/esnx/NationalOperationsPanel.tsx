import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Lock, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import type {
  AuthState,
  NationalOperationPriority,
  NationalOperationRecord,
  NationalOperationSector,
  NationalOperationStatus,
} from '../../types/uems.ts';

interface NationalOperationsPanelProps {
  auth: AuthState;
  authToken: string | null;
  onRequireAuth: () => void;
}

const SECTORS: { value: NationalOperationSector; label: string }[] = [
  { value: 'education', label: 'Education' },
  { value: 'health', label: 'Health' },
  { value: 'agriculture', label: 'Agriculture' },
  { value: 'finance', label: 'Finance' },
  { value: 'trade', label: 'Trade' },
  { value: 'transport', label: 'Transport' },
  { value: 'energy', label: 'Energy' },
  { value: 'water', label: 'Water' },
  { value: 'justice', label: 'Justice' },
  { value: 'public-safety', label: 'Public Safety' },
  { value: 'infrastructure', label: 'Infrastructure' },
  { value: 'employment', label: 'Employment' },
  { value: 'tourism', label: 'Tourism' },
  { value: 'environment', label: 'Environment' },
  { value: 'technology', label: 'Technology' },
  { value: 'public-service', label: 'Public Service' },
  { value: 'industry', label: 'Industry' },
  { value: 'disaster-response', label: 'Disaster Response' },
];

const STATUS_BADGE: Record<NationalOperationStatus, string> = {
  submitted: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  under_review: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
  approved: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  in_progress: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300',
  completed: 'bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300',
  rejected: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
};

const PRIORITY_TEXT: Record<NationalOperationPriority, string> = {
  low: 'text-slate-500 dark:text-slate-400',
  normal: 'text-blue-700 dark:text-blue-300',
  high: 'text-amber-700 dark:text-amber-300',
  critical: 'text-rose-700 dark:text-rose-300 font-semibold',
};

const REVIEWER_ROLES = new Set([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
]);

interface SummaryData {
  total: number;
  filtered: number;
  byStatus: Record<NationalOperationStatus, number>;
}

export const NationalOperationsPanel: React.FC<NationalOperationsPanelProps> = ({
  auth,
  authToken,
  onRequireAuth,
}) => {
  const [records, setRecords] = useState<NationalOperationRecord[]>([]);
  const [summary, setSummary] = useState<SummaryData>({
    total: 0,
    filtered: 0,
    byStatus: {
      submitted: 0,
      under_review: 0,
      approved: 0,
      in_progress: 0,
      completed: 0,
      rejected: 0,
    },
  });
  const [filterSector, setFilterSector] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [sector, setSector] = useState<NationalOperationSector>('education');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [region, setRegion] = useState('Oromia');
  const [location, setLocation] = useState('');
  const [priority, setPriority] = useState<NationalOperationPriority>('normal');

  const isReviewer = REVIEWER_ROLES.has(auth.role);

  const loadOperations = useCallback(async () => {
    if (!auth.authenticated || !authToken) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterSector) params.set('sector', filterSector);
      if (filterStatus) params.set('status', filterStatus);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/national-operations${qs}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data?.error || 'Could not load national operations.' });
        return;
      }
      setRecords(Array.isArray(data.records) ? data.records : []);
      if (data.summary) setSummary(data.summary);
    } catch {
      setFeedback({ type: 'err', text: 'Network error while loading national operations.' });
    } finally {
      setLoading(false);
    }
  }, [auth.authenticated, authToken, filterSector, filterStatus]);

  useEffect(() => {
    void loadOperations();
  }, [loadOperations]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/national-operations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          sector,
          title: title.trim(),
          description: description.trim(),
          region: region.trim(),
          location: location.trim(),
          priority,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data?.error || 'Submission failed.' });
        return;
      }
      setTitle('');
      setDescription('');
      setLocation('');
      setPriority('normal');
      setShowForm(false);
      setFeedback({
        type: 'ok',
        text: `Coordination record ${data.record?.id || ''} created and logged for human review.`,
      });
      await loadOperations();
    } catch {
      setFeedback({ type: 'err', text: 'Network error while submitting request.' });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (id: string, status: NationalOperationStatus) => {
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setFeedback(null);
    try {
      const res = await fetch(`/api/national-operations/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          status,
          note: `Updated to ${status.replace(/_/g, ' ')} via National Operations Register.`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data?.error || 'Status update failed.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Record ${id} updated to ${status.replace(/_/g, ' ')}.`,
      });
      await loadOperations();
    } catch {
      setFeedback({ type: 'err', text: 'Network error while updating status.' });
    }
  };

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              National Operations Coordination Register (18 Sectors)
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Authenticated &amp; auditable operational register · Live ministry APIs require institutional authorization
          </p>
        </div>

        <div className="flex items-center gap-2">
          {auth.authenticated && authToken ? (
            <>
              <button
                type="button"
                onClick={() => void loadOperations()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Record</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Sign In to Access</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2.5 border-b border-amber-100 bg-amber-50/50 px-5 py-2.5 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          This register tracks operational coordination requests only and does not automatically execute legal, medical, financial, justice, or public-safety decisions.
        </span>
      </div>

      {!auth.authenticated || !authToken ? (
        <div className="px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Sign in with your ESN-X account to submit, view, or review 18-sector national coordination requests.
        </div>
      ) : (
        <div className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Records</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {summary.total}
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Submitted</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {summary.byStatus.submitted}
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">In Progress</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-indigo-700 dark:text-indigo-300">
                {summary.byStatus.in_progress + summary.byStatus.under_review}
              </div>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Approved / Done</div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                {summary.byStatus.approved + summary.byStatus.completed}
              </div>
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded-lg border px-3.5 py-2 text-xs ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {showForm && (
            <form
              onSubmit={handleSubmit}
              className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/30 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/15"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Sector</label>
                  <select
                    value={sector}
                    onChange={(e) => setSector(e.target.value as NationalOperationSector)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {SECTORS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as NationalOperationPriority)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Region</label>
                  <input
                    type="text"
                    required
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="Oromia"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Title</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Clean water pump maintenance request"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Location / Woreda</label>
                  <input
                    type="text"
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Adama Woreda 04"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Description</label>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the operational need, affected community, and coordination request."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {busy ? 'Submitting...' : 'Submit Coordination Record'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by sector"
              value={filterSector}
              onChange={(e) => setFilterSector(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">All 18 Sectors</option>
              {SECTORS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">All Statuses</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under Review</option>
              <option value="approved">Approved</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          {records.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No operational coordination records match your filter yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-slate-800 dark:border-slate-800">
              {records.map((rec) => (
                <div key={rec.id} className="flex flex-col justify-between gap-3 p-4 lg:flex-row lg:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{rec.id}</span>
                      <span className="uppercase text-slate-500">{rec.sector}</span>
                      <span className={PRIORITY_TEXT[rec.priority]}>
                        {rec.priority.toUpperCase()}
                      </span>
                      <span className={`rounded px-2 py-0.5 font-sans font-medium ${STATUS_BADGE[rec.status]}`}>
                        {rec.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{rec.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{rec.description}</p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {rec.region} · {rec.location} · Submitted by {rec.submittedByName}
                      {rec.reviewedByName ? ` · Reviewed by ${rec.reviewedByName}` : ''}
                    </p>
                  </div>

                  {isReviewer && (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {(['under_review', 'approved', 'in_progress', 'completed', 'rejected'] as NationalOperationStatus[])
                        .filter((st) => st !== rec.status)
                        .slice(0, 3)
                        .map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void handleStatusChange(rec.id, st)}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {st.replace(/_/g, ' ')}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
