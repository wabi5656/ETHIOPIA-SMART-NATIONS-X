import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileSignature, FlaskConical, RefreshCw, ShieldAlert } from 'lucide-react';
import type { NationalIntegrationAgreement } from '../../types/masterEcosystem.ts';

interface NationalIntegrationsViewProps {
  authToken: string | null;
  isAdmin: boolean;
  onRequireAuth: () => void;
}

const STATUS_LABELS: Record<NationalIntegrationAgreement['status'], string> = {
  integration_required: 'Integration Required',
  mou_drafted: 'MOU Drafted',
  in_review: 'Agency Review',
  sandbox_active: 'Owner Sandbox Active',
  live: 'Live Authorized',
};

export const NationalIntegrationsView: React.FC<NationalIntegrationsViewProps> = ({
  authToken,
  isAdmin,
  onRequireAuth,
}) => {
  const [items, setItems] = useState<NationalIntegrationAgreement[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const endpoint = authToken ? '/api/master-plan/state' : '/api/master-plan/public-directory';
      const res = await fetch(endpoint, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const data = await res.json();
      setItems(data.integrationAgreements || []);
    } catch {
      setError('Could not load national integration registry.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const categories = ['All', ...Array.from(new Set(items.map((i) => i.category)))];
  const visible = selectedCategory === 'All' ? items : items.filter((i) => i.category === selectedCategory);

  const runSandboxTest = async (item: NationalIntegrationAgreement) => {
    setError(null);
    setTestResult(null);
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/master-plan/integrations/${item.id}/sandbox-test`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Sandbox test failed.');
      } else {
        setTestResult(data.message || 'Owner sandbox test logged.');
        await loadData();
      }
    } finally {
      setBusyId(null);
    }
  };

  const updateStatus = async (item: NationalIntegrationAgreement, status: NationalIntegrationAgreement['status']) => {
    setError(null);
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/master-plan/integrations/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not update agreement status.');
      } else {
        await loadData();
      }
    } finally {
      setBusyId(null);
    }
  };

  const liveCount = items.filter((i) => i.status === 'live').length;
  const reqCount = items.filter((i) => i.status !== 'live').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Section 14 · National Digital Integration Hub
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Agency API Agreements &amp; Owner Free Sandbox
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track official legal approvals, MOUs, and API credentials for Fayda, Ethio Telecom, Ethiopian Banks, Telebirr, Ministries, and partner institutions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Total Connectors</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {items.length}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Integration Required</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {reqCount}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">Live Authorized</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {liveCount}
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
        <strong>Honest Integration Policy:</strong> External connectors never transmit or simulate fake official government/bank approvals. Until a formal MOU and authorized server-side API credentials are supplied, each connector clearly displays <strong>Integration Required</strong> while offering a free local sandbox test for the Application Owner.
      </div>

      {testResult && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{testResult}</span>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedCategory === cat
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Loading national integration agreements…
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {visible.map((item) => (
            <div key={item.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {item.agency} · {item.category} · {item.apiProtocol} · Status:{' '}
                    <span
                      className={
                        item.status === 'live'
                          ? 'font-medium text-emerald-700 dark:text-emerald-400'
                          : 'font-medium text-amber-700 dark:text-amber-400'
                      }
                    >
                      {STATUS_LABELS[item.status]}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isAdmin && (
                    <select
                      disabled={busyId === item.id}
                      value={item.status}
                      onChange={(e) =>
                        void updateStatus(item, e.target.value as NationalIntegrationAgreement['status'])
                      }
                      aria-label={`Update agreement status for ${item.name}`}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                    >
                      <option value="integration_required">Integration Required</option>
                      <option value="mou_drafted">MOU Drafted</option>
                      <option value="in_review">Agency Review</option>
                      <option value="sandbox_active">Owner Sandbox Active</option>
                      <option value="live">Live Authorized</option>
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void runSandboxTest(item)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    <span>{busyId === item.id ? 'Testing…' : 'Free Owner Sandbox Test'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs text-slate-600 md:grid-cols-2 dark:text-slate-300">
                <p>
                  <FileSignature className="mr-1 inline h-3.5 w-3.5 text-slate-400" />
                  <strong>Legal / API Requirement:</strong> {item.legalRequirement}
                </p>
                <p>
                  <strong>Contact / Reference:</strong> {item.contactReference} · Sandbox tests run:{' '}
                  <span className="font-mono tabular-nums">{item.ownerTestCount}</span>
                </p>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{item.notes}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
