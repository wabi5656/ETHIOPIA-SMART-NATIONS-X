import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  CloudOff,
  Copy,
  Database,
  Download,
  ExternalLink,
  HardDriveDownload,
  Languages,
  Link2,
  Lock,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  ApplicationLinkConfig,
  AuthState,
  Course,
  ExternalIntegrationStatus,
  LearningResource,
  PaymentSettings,
  Student,
  SubjectItem,
  SyncLogEntry,
  WorkspaceData,
} from '../../types/uems';
import {
  cacheOfflineResources,
  enqueueOfflineOperation,
  readCachedOfflineResources,
  readOfflineQueue,
  updateOfflineQueueAfterSync,
  type OfflineCachedResource,
  type OfflineQueuedItem,
} from '../../utils/offlineVault';

interface SettingsOfflineViewProps {
  mode?: 'offline' | 'config' | 'backup' | 'data';
  showQuickBar: boolean;
  onToggleQuickBar: (next: boolean) => void;
  showStatusBanners: boolean;
  onToggleStatusBanners: (next: boolean) => void;
  bannerError?: string;
  bannerSuccess?: string;
  onClearBannerError: () => void;
  onClearBannerSuccess: () => void;
  systemTestingActive?: boolean;
  onReturnHome: () => void;
  onReplayAnimation: () => void;
  onOpenInstall: () => void;
  auth: AuthState;
  workspace?: WorkspaceData;
  appLinkConfig: ApplicationLinkConfig;
  offlineSimulated: boolean;
  onToggleOfflineSimulated: (next: boolean) => void;
  students: Student[];
  subjects: SubjectItem[];
  courses: Course[];
  learningResources: LearningResource[];
  integrations: ExternalIntegrationStatus[];
  syncLogs: SyncLogEntry[];
  paymentSettings: PaymentSettings;
  onUpdateAppLink: (payload: {
    url: string;
    label: string;
  }) => Promise<{ ok: boolean; appLinkConfig?: ApplicationLinkConfig; error?: string }>;
  onValidateAppLink: (url?: string) => Promise<{ ok: boolean; error?: string }>;
  onSyncBatch: (items: OfflineQueuedItem[]) => Promise<{
    ok: boolean;
    syncedCount?: number;
    conflictCount?: number;
    results?: Array<{ clientId: string; type: string; status: string; detail: string }>;
    error?: string;
  }>;
  onAddCustomLanguage?: (payload: {
    code: string;
    name: string;
    nativeName: string;
    translations: Record<string, string>;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSaveTranslationOverride?: (payload: {
    lang: string;
    key: string;
    value: string;
    dialectNote?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRequireAuth: () => void;
}

export const SettingsOfflineView: React.FC<SettingsOfflineViewProps> = ({
  mode = 'offline',
  showQuickBar,
  onToggleQuickBar,
  showStatusBanners,
  onToggleStatusBanners,
  bannerError,
  bannerSuccess,
  onClearBannerError,
  onClearBannerSuccess,
  systemTestingActive,
  onReturnHome,
  onReplayAnimation,
  onOpenInstall,
  auth,
  workspace,
  appLinkConfig,
  offlineSimulated,
  onToggleOfflineSimulated,
  students,
  subjects,
  courses,
  learningResources,
  integrations,
  syncLogs,
  paymentSettings,
  onUpdateAppLink,
  onValidateAppLink,
  onSyncBatch,
  onAddCustomLanguage,
  onSaveTranslationOverride,
  onRequireAuth,
}) => {
  const { t, i18n } = useTranslation();
  const [queueItems, setQueueItems] = useState<OfflineQueuedItem[]>([]);
  const [cipherPreview, setCipherPreview] = useState('');
  const [cachedResources, setCachedResources] = useState<OfflineCachedResource[]>(() =>
    readCachedOfflineResources(),
  );
  const [attStudentId, setAttStudentId] = useState(students[0]?.id || '');
  const [attStatus, setAttStatus] = useState<'Present' | 'Absent' | 'Late' | 'Excused'>('Present');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [markStudentId, setMarkStudentId] = useState(students[0]?.id || '');
  const [markSubjectId, setMarkSubjectId] = useState(subjects[0]?.id || '');
  const [markScore, setMarkScore] = useState('92');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [syncResults, setSyncResults] = useState<
    Array<{ clientId: string; type: string; status: string; detail: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [appUrlInput, setAppUrlInput] = useState(appLinkConfig.url);
  const [appLabelInput, setAppLabelInput] = useState(appLinkConfig.label);
  const [linkBusy, setLinkBusy] = useState(false);
  const [newLangCode, setNewLangCode] = useState('sid');
  const [newLangName, setNewLangName] = useState('Sidaamu Afoo');
  const [newLangNative, setNewLangNative] = useState('Sidaamu Afoo');
  const [overrideLang, setOverrideLang] = useState('om');
  const [overrideKey, setOverrideKey] = useState('common.tagline');
  const [overrideValue, setOverrideValue] = useState('');
  const [overrideDialect, setOverrideDialect] = useState('Wallaga Lixaa');

  useEffect(() => {
    setAppUrlInput(appLinkConfig.url);
    setAppLabelInput(appLinkConfig.label);
  }, [appLinkConfig]);

  const loadQueue = async () => {
    const res = await readOfflineQueue();
    setQueueItems(res.items);
    setCipherPreview(res.encryptedPayloadPreview);
  };

  useEffect(() => {
    loadQueue();
  }, []);

  const handleQueueAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === attStudentId);
    const res = await enqueueOfflineOperation({
      type: 'attendance',
      label: `Attendance: ${stu?.fullName || attStudentId} (${attDate} · ${attStatus})`,
      payload: {
        studentId: attStudentId,
        date: attDate,
        status: attStatus,
      },
    });
    setQueueItems(res.items);
    setCipherPreview(res.preview);
    setFeedback({
      type: 'ok',
      text: 'Attendance record encrypted with AES-256-GCM and queued locally for later synchronization.',
    });
  };

  const handleQueueMark = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === markStudentId);
    const sub = subjects.find((s) => s.id === markSubjectId);
    const res = await enqueueOfflineOperation({
      type: 'mark',
      label: `Mark: ${stu?.fullName || markStudentId} · ${sub?.name || markSubjectId} (${markScore}/100)`,
      payload: {
        studentId: markStudentId,
        subjectId: markSubjectId,
        assessment: 'Offline Assessment',
        score: Number(markScore),
        maxScore: 100,
      },
    });
    setQueueItems(res.items);
    setCipherPreview(res.preview);
    setFeedback({
      type: 'ok',
      text: 'Mark encrypted in local vault queue. Click Sync Pending Queue when back online.',
    });
  };

  const handleCacheMaterials = () => {
    const packed: OfflineCachedResource[] = learningResources.map((r) => {
      const course = courses.find((c) => c.id === r.courseId);
      return {
        id: r.id,
        title: r.title,
        resourceType: r.resourceType,
        courseTitle: course?.title || 'Curriculum',
        cachedAt: new Date().toISOString().slice(0, 10),
      };
    });
    setCachedResources(cacheOfflineResources(packed));
    setFeedback({
      type: 'ok',
      text: `Cached ${packed.length} learning materials locally for offline classroom study.`,
    });
  };

  const handleSyncNow = async () => {
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    if (offlineSimulated) {
      setFeedback({
        type: 'err',
        text: 'Disable Offline Mode before synchronizing queued records to the central server.',
      });
      return;
    }
    if (queueItems.length === 0) {
      setFeedback({ type: 'err', text: 'Offline queue is empty.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onSyncBatch(queueItems);
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Batch sync failed.' });
      return;
    }
    setSyncResults(res.results || []);
    const updated = await updateOfflineQueueAfterSync(queueItems, res.results || []);
    await loadQueue();
    if (updated.reviewCount > 0) {
      setFeedback({
        type: 'err',
        text: `Synced ${res.syncedCount || 0} record(s). ${updated.reviewCount} record(s) require review and were kept safely in your local queue.`,
      });
    } else {
      setFeedback({
        type: 'ok',
        text: `Synchronization complete: ${res.syncedCount || 0} synced, ${res.conflictCount || 0} conflicts detected.`,
      });
    }
  };

  const handleSaveAppLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setLinkBusy(true);
    setFeedback(null);
    const res = await onUpdateAppLink({ url: appUrlInput.trim(), label: appLabelInput.trim() });
    setLinkBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Failed to update application URL.' });
      return;
    }
    const statusText =
      res.appLinkConfig?.status === 'active'
        ? `Validated active (HTTP ${res.appLinkConfig.httpStatus || 200}).`
        : `Saved, but remote reachability check returned unreachable (${res.appLinkConfig?.lastError || 'offline/blocked'}).`;
    setFeedback({ type: res.appLinkConfig?.status === 'active' ? 'ok' : 'err', text: statusText });
  };

  const handleCheckReachability = async () => {
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setLinkBusy(true);
    const res = await onValidateAppLink(appUrlInput.trim());
    setLinkBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Reachability check failed.' });
      return;
    }
    setFeedback({ type: 'ok', text: 'Application link reachability check completed.' });
  };

  const handleDownloadBackupSnapshot = () => {
    if (!workspace) return;
    const snapshot = {
      exportedAt: new Date().toISOString(),
      platform: 'ETHIOPIA SMART NATION X (ESN-X)',
      counts: {
        schools: workspace.schools.length,
        students: workspace.students.length,
        teachers: workspace.teachers.length,
        esnxServices: workspace.esnxServices.length,
        publicProjects: workspace.publicProjects.length,
        citizenFeedback: workspace.citizenFeedback.length,
        waterReports: workspace.waterReports.length,
        innovationListings: workspace.innovationListings.length,
      },
      appLinkConfig,
      paymentSettings,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `esnx-backup-manifest-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'ok', text: 'Downloaded ESN-X JSON recovery manifest.' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {mode === 'config'
              ? t('settings.titleConfig')
              : mode === 'backup'
                ? t('settings.titleBackup')
                : mode === 'data'
                  ? t('settings.titleData')
                  : t('settings.titleOffline')}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('settings.offlineSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onToggleOfflineSimulated(!offlineSimulated)}
          className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold ${
            offlineSimulated
              ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
              : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
          }`}
        >
          {offlineSimulated ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
          {offlineSimulated ? t('settings.offlineActiveBtn') : t('settings.onlineActiveBtn')}
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/30 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {mode === "offline" && (
        <section className="esnx-settings-panel rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="text-base font-bold text-slate-900 dark:text-white">Display, scrolling & animation</h3><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Control extra status messages and quick actions. Your choices stay on this device.</p></div>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">Responsive mode</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700"><input type="checkbox" checked={showQuickBar} onChange={(e) => onToggleQuickBar(e.target.checked)} className="h-4 w-4 accent-emerald-600" /><span><strong className="block text-slate-800 dark:text-slate-100">Show bottom quick-action bar</strong><small className="text-slate-500 dark:text-slate-400">Home, animation and install shortcuts</small></span></label>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700"><input type="checkbox" checked={showStatusBanners} onChange={(e) => onToggleStatusBanners(e.target.checked)} className="h-4 w-4 accent-emerald-600" /><span><strong className="block text-slate-800 dark:text-slate-100">Show top and bottom status messages</strong><small className="text-slate-500 dark:text-slate-400">Network, alerts and system-test notices</small></span></label>
          </div>
          {(bannerError || bannerSuccess || systemTestingActive) && <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/70"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Hidden workspace notices</p>
            {bannerError && <div role="alert" className="flex items-start justify-between gap-3 text-sm text-rose-700 dark:text-rose-300"><span>{bannerError}</span><button type="button" onClick={onClearBannerError} className="shrink-0 text-xs underline">Dismiss</button></div>}
            {bannerSuccess && <div role="status" className="flex items-start justify-between gap-3 text-sm text-emerald-700 dark:text-emerald-300"><span>{bannerSuccess}</span><button type="button" onClick={onClearBannerSuccess} className="shrink-0 text-xs underline">Dismiss</button></div>}
            {systemTestingActive && <p className="text-sm text-amber-700 dark:text-amber-300">System testing mode is active.</p>}
          </div>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={onReturnHome} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700">Home</button>
            <button type="button" onClick={onReplayAnimation} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Replay opening animation</button>
            <button type="button" onClick={onOpenInstall} className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">Install app</button>
          </div>
        </section>
      )}

            {/* Application Access Link Configuration Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('settings.appLinkSection')}
            </h3>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            {appLinkConfig.status === 'active' ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t('common.active')} (HTTP {appLinkConfig.httpStatus || 200})
              </span>
            ) : appLinkConfig.status === 'unreachable' ? (
              <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                <ShieldAlert className="h-3.5 w-3.5" />
                {t('common.unreachable')} ({appLinkConfig.lastError || t('common.error')})
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400">{t('common.unverified')}</span>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveAppLink} className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('settings.appUrlLabel')}
            </label>
            <input
              type="url"
              value={appUrlInput}
              onChange={(e) => setAppUrlInput(e.target.value)}
              placeholder="https://wabi5656.github.io/ETHIOPIA-SMART-NATIONS-X/"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </div>
          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('settings.appLabelInput')}
            </label>
            <input
              type="text"
              value={appLabelInput}
              onChange={(e) => setAppLabelInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="flex items-end gap-2 md:col-span-3">
            <button
              type="submit"
              disabled={linkBusy}
              className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {linkBusy ? t('common.loading') : t('settings.saveCheckLink')}
            </button>
            <button
              type="button"
              disabled={linkBusy}
              onClick={() => void handleCheckReachability()}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {t('settings.testReachability')}
            </button>
          </div>
        </form>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>
            {appLinkConfig.lastCheckedAt ? appLinkConfig.lastCheckedAt.slice(0, 19).replace('T', ' ') : t('common.unverified')}
            {appLinkConfig.updatedBy ? ` · ${appLinkConfig.updatedBy}` : ''}
          </span>
          <div className="flex items-center gap-2">
            <a
              href={appLinkConfig.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t('common.open')}
            </a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(appLinkConfig.url);
                setFeedback({ type: 'ok', text: t('common.copiedLink') });
              }}
              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline dark:text-slate-300"
            >
              <Copy className="h-3.5 w-3.5" />
              {t('common.copy')}
            </button>
          </div>
        </div>
      </div>

      {/* Extensible Ethiopian Languages & Human Translation Correction Overrides */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Languages className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('settings.languageManagerTitle')}
            </h3>
          </div>
          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
            {t('settings.translationAuditBadge')}
          </span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('settings.languageManagerDesc')}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="font-semibold">{t('settings.addLanguageBtn')}</div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={newLangCode}
                onChange={(e) => setNewLangCode(e.target.value)}
                placeholder={t('settings.langCodePlaceholder')}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono"
              />
              <input
                type="text"
                value={newLangName}
                onChange={(e) => setNewLangName(e.target.value)}
                placeholder={t('settings.langNamePlaceholder')}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
              />
              <input
                type="text"
                value={newLangNative}
                onChange={(e) => setNewLangNative(e.target.value)}
                placeholder={t('settings.langNativePlaceholder')}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!auth.authenticated) {
                  onRequireAuth();
                  return;
                }
                if (onAddCustomLanguage) {
                  const res = await onAddCustomLanguage({
                    code: newLangCode.trim(),
                    name: newLangName.trim(),
                    nativeName: newLangNative.trim(),
                    translations: { 'common.languageLabel': newLangNative.trim() },
                  });
                  setFeedback({
                    type: res.ok ? 'ok' : 'err',
                    text: res.ok ? t('common.success') : res.error || t('common.error'),
                  });
                  return;
                }
                const res = await fetch('/api/esnx/i18n/languages', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'Accept-Language': i18n.language || 'om' },
                  body: JSON.stringify({
                    code: newLangCode,
                    name: newLangName,
                    nativeName: newLangNative,
                    translations: { 'common.languageLabel': newLangNative },
                  }),
                });
                const payload = (await res.json().catch(() => ({}))) as { error?: string };
                setFeedback({
                  type: res.ok ? 'ok' : 'err',
                  text: res.ok ? t('common.success') : payload.error || t('common.error'),
                });
              }}
              className="px-3 py-1.5 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
            >
              {t('settings.addLanguageBtn')}
            </button>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="font-semibold">{t('settings.overrideSectionTitle')}</div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={overrideLang}
                onChange={(e) => setOverrideLang(e.target.value)}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
              >
                <option value="om">om (Afaan Oromoo)</option>
                <option value="en">en (English)</option>
                <option value="am">am (አማርኛ)</option>
              </select>
              <input
                type="text"
                value={overrideKey}
                onChange={(e) => setOverrideKey(e.target.value)}
                placeholder="Key (e.g. common.tagline)"
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono"
              />
              <input
                type="text"
                value={overrideDialect}
                onChange={(e) => setOverrideDialect(e.target.value)}
                placeholder="Dialect note"
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={overrideValue}
                onChange={(e) => setOverrideValue(e.target.value)}
                placeholder={t('common.edit')}
                className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!auth.authenticated) {
                    onRequireAuth();
                    return;
                  }
                  if (onSaveTranslationOverride) {
                    const res = await onSaveTranslationOverride({
                      lang: overrideLang,
                      key: overrideKey.trim(),
                      value: overrideValue.trim(),
                      dialectNote: overrideDialect.trim(),
                    });
                    setFeedback({
                      type: res.ok ? 'ok' : 'err',
                      text: res.ok ? t('common.success') : res.error || t('common.error'),
                    });
                    return;
                  }
                  const res = await fetch('/api/esnx/i18n/overrides', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept-Language': i18n.language || 'om' },
                    body: JSON.stringify({
                      lang: overrideLang,
                      key: overrideKey,
                      value: overrideValue,
                      dialectNote: overrideDialect,
                    }),
                  });
                  const payload = (await res.json().catch(() => ({}))) as { error?: string };
                  setFeedback({
                    type: res.ok ? 'ok' : 'err',
                    text: res.ok ? t('common.success') : payload.error || t('common.error'),
                  });
                }}
                className="px-3 py-1.5 rounded bg-slate-900 dark:bg-emerald-600 text-white font-semibold cursor-pointer"
              >
                {t('settings.saveOverrideBtn')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {(mode === 'backup' || mode === 'data') && workspace && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-2">
              <HardDriveDownload className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('settings.backupRecoveryTitle')}
              </h3>
            </div>
            <p className="mb-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              JSON (ESN-X + UEMS X) · PostgreSQL &amp; DR snapshot.
            </p>
            <button
              type="button"
              onClick={handleDownloadBackupSnapshot}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              {t('settings.downloadBackup')}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('settings.liveStoreTitle')}
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                <div className="text-slate-500">{t('educationBridge.connectedSchools')} / {t('dashboard.totalStudents')}</div>
                <div className="font-mono text-sm font-semibold tabular-nums">
                  {workspace.schools.length} / {workspace.students.length}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                <div className="text-slate-500">ESN-X</div>
                <div className="font-mono text-sm font-semibold tabular-nums">
                  {workspace.esnxServices.length} / {workspace.esnxServiceRequests.length}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                <div className="text-slate-500">{t('common.profile')}</div>
                <div className="font-mono text-sm font-semibold tabular-nums">
                  {workspace.userProfiles.length} / {workspace.skillsPassports.length}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                <div className="text-slate-500">W / P / S</div>
                <div className="font-mono text-sm font-semibold tabular-nums">
                  {workspace.publicProjects.length} / {workspace.waterReports.length} / {workspace.citizenFeedback.length}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Encrypted Queue & Sync Controls */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('settings.queueTitle')} ({queueItems.length})
                </h3>
              </div>
              <button
                type="button"
                disabled={busy || queueItems.length === 0}
                onClick={handleSyncNow}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t('settings.syncNow')}
              </button>
            </div>

            {cipherPreview && (
              <div className="mb-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                Encrypted Vault Envelope: {cipherPreview}
              </div>
            )}

            <div className="space-y-2">
              {queueItems.length === 0 ? (
                <div className="flex items-center gap-2 py-3 text-xs text-slate-500">
                  <CloudOff className="h-4 w-4" />
                  No pending offline records waiting to sync.
                </div>
              ) : (
                queueItems.map((item) => (
                  <div
                    key={item.clientId}
                    className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                      item.syncState === 'requires_review'
                        ? 'border-red-200 bg-red-50/40 dark:border-red-900/60 dark:bg-red-950/20'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{item.label}</span>
                      <div className="text-[11px] text-slate-500">
                        Queued {item.queuedAt.slice(0, 19).replace('T', ' ')}
                        {typeof item.retryCount === 'number' && item.retryCount > 0
                          ? ` · ${item.retryCount} retry attempt(s)`
                          : ''}
                      </div>
                      {item.lastError && (
                        <div className="mt-1 text-[11px] font-medium text-red-700 dark:text-red-300">
                          {item.lastError}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium uppercase text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                        {item.type}
                      </span>
                      {item.syncState === 'requires_review' && (
                        <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
                          Needs review
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {syncResults.length > 0 && (
              <div className="mt-4 space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Latest Sync Outcomes
                </div>
                {syncResults.map((r) => (
                  <div key={r.clientId} className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">{r.detail}</span>
                    <span
                      className={`font-semibold uppercase ${
                        r.status === 'synced' ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sync Audit History */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('settings.syncLogsTitle')} ({syncLogs.length})
            </h3>
            {syncLogs.length === 0 ? (
              <p className="text-xs text-slate-500">{t('common.noResults')}</p>
            ) : (
              <div className="space-y-2">
                {syncLogs.slice(0, 8).map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs dark:border-slate-800"
                  >
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">{log.summary}</div>
                      <div className="text-slate-500">{log.actor}</div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {log.syncedAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* External Integrations Status */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center gap-2">
              <Server className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('settings.connectorsTitle')}
              </h3>
            </div>
            <div className="space-y-2.5">
              {integrations.map((intg) => (
                <div
                  key={intg.key}
                  className="rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{intg.name}</span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-medium uppercase ${
                        intg.status === 'configured'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {intg.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-500 dark:text-slate-400">{intg.detail}</p>
                </div>
              ))}
              <div className="rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800">
                <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100">
                  <span>{paymentSettings.bankName}</span>
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  {paymentSettings.bankName} · {paymentSettings.accountNumber} · {paymentSettings.studentFee} ETB / {paymentSettings.teacherFee} ETB
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Quick Offline Capture + Cached Learning Materials */}
        <div className="space-y-6 lg:col-span-5">
          <form
            onSubmit={handleQueueAttendance}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('settings.captureAttendanceTitle')}
            </h3>
            <select
              value={attStudentId}
              onChange={(e) => setAttStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={attStatus}
                onChange={(e) =>
                  setAttStatus(e.target.value as 'Present' | 'Absent' | 'Late' | 'Excused')
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="Present">Present</option>
                <option value="Absent">Absent</option>
                <option value="Late">Late</option>
                <option value="Excused">Excused</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              {t('common.save')}
            </button>
          </form>

          <form
            onSubmit={handleQueueMark}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('settings.captureMarkTitle')}
            </h3>
            <select
              value={markStudentId}
              onChange={(e) => setMarkStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={markSubjectId}
                onChange={(e) => setMarkSubjectId(e.target.value)}
                className="col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={100}
                value={markScore}
                onChange={(e) => setMarkScore(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              {t('common.save')}
            </button>
          </form>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('settings.cachedLibraryTitle')} ({cachedResources.length})
              </h3>
              <button
                type="button"
                onClick={handleCacheMaterials}
                className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <Download className="h-3.5 w-3.5" />
                {t('settings.cacheAllBtn')}
              </button>
            </div>
            <div className="space-y-1.5">
              {cachedResources.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Click Cache All to store curriculum materials locally for zero-connectivity study.
                </p>
              ) : (
                cachedResources.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">{r.title}</span>
                    <span className="text-slate-400">{r.resourceType}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
