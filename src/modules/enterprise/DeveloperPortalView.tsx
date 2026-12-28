import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Code2,
  RotateCcw,
  Search,
  UserPlus,
} from 'lucide-react';
import type {
  AuthState,
  DeveloperFeatureRecord,
  DeveloperMemberRecord,
  DeveloperPortalRole,
  WorkspaceData,
} from '../../types/uems.ts';

interface DeveloperPortalViewProps {
  workspace: WorkspaceData;
  authState: AuthState;
  authToken: string | null;
}

export const DeveloperPortalView: React.FC<DeveloperPortalViewProps> = ({
  workspace,
  authState,
  authToken,
}) => {
  const { t } = useTranslation();
  const [features, setFeatures] = useState<DeveloperFeatureRecord[]>(
    workspace.enterprise?.developerFeatures || [],
  );
  const [members, setMembers] = useState<DeveloperMemberRecord[]>(
    workspace.enterprise?.developerMembers || [],
  );
  const [stages, setStages] = useState<string[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [newFeature, setNewFeature] = useState({
    featureCode: '',
    name: '',
    description: '',
    versionNumber: '1.0.0',
    targetScope: 'all_users' as DeveloperFeatureRecord['targetScope'],
  });
  const [newMember, setNewMember] = useState({
    username: '',
    fullName: '',
    developerRole: 'authorized_developer' as DeveloperPortalRole,
  });

  const headers = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadPortal = useCallback(async () => {
    if (authToken) {
      const res = await fetch('/api/enterprise/developer/overview', { headers: headers() });
      if (res.ok) {
        const d = (await res.json()) as {
          features: DeveloperFeatureRecord[];
          members: DeveloperMemberRecord[];
          stages: string[];
        };
        setFeatures(d.features || []);
        setMembers(d.members || []);
        setStages(d.stages || []);
        return;
      }
    }
    const pubRes = await fetch('/api/enterprise/developer/explore');
    if (pubRes.ok) {
      const d = (await pubRes.json()) as { features: DeveloperFeatureRecord[] };
      setFeatures(d.features || []);
    }
  }, [authToken, headers]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const isGlobalOwner = authState.role === 'national_admin';

  const handleSubmitFeature = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch('/api/enterprise/developer/features', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(newFeature),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.error || 'Could not submit feature.' });
      return;
    }
    setNewFeature({ featureCode: '', name: '', description: '', versionNumber: '1.0.0', targetScope: 'all_users' });
    setFeedback({ kind: 'ok', text: 'Feature submitted into the 10-stage approval pipeline.' });
    await loadPortal();
  };

  const handleAdvance = async (id: string) => {
    setFeedback(null);
    const res = await fetch(`/api/enterprise/developer/features/${encodeURIComponent(id)}/advance`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; feature?: DeveloperFeatureRecord };
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.error || 'Only the Global Platform Owner can approve production deployment.' });
      return;
    }
    setFeedback({
      kind: 'ok',
      text: `Feature advanced to ${data.feature?.stage.replace(/_/g, ' ')}.`,
    });
    await loadPortal();
  };

  const handleRollback = async (id: string) => {
    setFeedback(null);
    const res = await fetch(`/api/enterprise/developer/features/${encodeURIComponent(id)}/rollback`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ reason: 'Owner initiated safe rollback' }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.error || 'Rollback could not proceed.' });
      return;
    }
    setFeedback({ kind: 'ok', text: 'Feature safely rolled back to previous stable baseline.' });
    await loadPortal();
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/enterprise/developer/members', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(newMember),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.error || 'Could not approve developer.' });
      return;
    }
    setNewMember({ username: '', fullName: '', developerRole: 'authorized_developer' });
    setFeedback({ kind: 'ok', text: 'Developer account approved and recorded.' });
    await loadPortal();
  };

  const filtered = features.filter((f) => {
    if (!searchQ.trim()) return true;
    const q = searchQ.toLowerCase();
    return `${f.name} ${f.description} ${f.featureCode} ${f.versionNumber}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t('devPortal.title')}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t('devPortal.subtitle')}</p>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Build New Features Submission */}
      {authToken && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Code2 className="h-4 w-4 text-emerald-600" />
            <span>Build New Features — Submit to Registry</span>
          </h3>
          <form onSubmit={(e) => void handleSubmitFeature(e)} className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              required
              placeholder="Feature Code (e.g. FEAT-QUIZ-24)"
              value={newFeature.featureCode}
              onChange={(e) => setNewFeature({ ...newFeature, featureCode: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              placeholder="Feature Name"
              value={newFeature.name}
              onChange={(e) => setNewFeature({ ...newFeature, name: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              placeholder="Version (e.g. 2.4.0)"
              value={newFeature.versionNumber}
              onChange={(e) => setNewFeature({ ...newFeature, versionNumber: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={newFeature.targetScope}
              onChange={(e) =>
                setNewFeature({
                  ...newFeature,
                  targetScope: e.target.value as DeveloperFeatureRecord['targetScope'],
                })
              }
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all_users">All Users</option>
              <option value="all_institutions">All Institutions</option>
              <option value="teachers">Teachers</option>
              <option value="students">Students</option>
              <option value="admins">Administrators</option>
              <option value="developers">Developers</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              Submit Feature
            </button>
            <input
              type="text"
              required
              placeholder="Description, API specs & documentation summary"
              value={newFeature.description}
              onChange={(e) => setNewFeature({ ...newFeature, description: e.target.value })}
              className="md:col-span-2 lg:col-span-5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </form>
        </section>
      )}

      {/* Explore New UEMS Features */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Explore New UEMS Features ({filtered.length})
          </h3>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search registry..."
              className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="space-y-3">
          {filtered.map((feat) => {
            const stageIdx = stages.indexOf(feat.stage);
            return (
              <div
                key={feat.id}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {feat.name} · v{feat.versionNumber}
                    </p>
                    <p className="text-xs text-slate-500">
                      {feat.featureCode} · {feat.developerName} · {feat.targetScope.replace(/_/g, ' ')} · {feat.activationStatus}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{feat.description}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {feat.stage !== 'feature_activation' && (
                      <button
                        type="button"
                        disabled={!authToken}
                        onClick={() => void handleAdvance(feat.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
                      >
                        <span>Advance Stage</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                    {isGlobalOwner && feat.activationStatus === 'active' && (
                      <button
                        type="button"
                        onClick={() => void handleRollback(feat.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Rollback</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-3 text-[11px] text-slate-500">
                  Pipeline Stage{stageIdx >= 0 ? ` ${stageIdx + 1}/${stages.length}` : ''}:{' '}
                  <strong className="text-slate-700 dark:text-slate-300">
                    {feat.stage.replace(/_/g, ' ')}
                  </strong>
                  {' · '}Security: {feat.securityStatus} · Compatibility: {feat.compatibilityStatus}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Authorized Developer Roster (Global Owner Control) */}
      {isGlobalOwner && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <UserPlus className="h-4 w-4 text-emerald-600" />
            <span>Authorized Developers (Global Owner Approval)</span>
          </h3>
          <form onSubmit={(e) => void handleAddMember(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              placeholder="Username"
              value={newMember.username}
              onChange={(e) => setNewMember({ ...newMember, username: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              placeholder="Full Name"
              value={newMember.fullName}
              onChange={(e) => setNewMember({ ...newMember, fullName: e.target.value })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={newMember.developerRole}
              onChange={(e) => setNewMember({ ...newMember, developerRole: e.target.value as DeveloperPortalRole })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="chief_technical_admin">Chief Technical Administrator</option>
              <option value="authorized_developer">Authorized Developer</option>
              <option value="feature_reviewer">Feature Reviewer</option>
              <option value="security_auditor">Security Auditor</option>
              <option value="release_manager">Release Manager</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              Approve Developer
            </button>
          </form>
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{m.fullName}</span>
                  <span className="ml-2 font-mono text-slate-500">{m.username}</span>
                </div>
                <span className="text-slate-600 dark:text-slate-300">
                  {m.developerRole.replace(/_/g, ' ')} · {m.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
