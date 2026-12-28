import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  Bookmark,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Film,
  Flag,
  FolderArchive,
  Hash,
  Heart,
  Lock,
  MessageCircle,
  PhoneCall,
  Plus,
  Radio,
  Send,
  Share2,
  Shield,
  ShieldAlert,
  Sparkles,
  Tv,
  Upload,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  AuthState,
  FayidaKooChannel,
  FayidaKooCommunity,
  FayidaKooFileAsset,
  FayidaKooNotification,
  FayidaKooPost,
  FayidaKooProfile,
  FayidaKooReport,
  FayidaKooStory,
  FayidaKooStudioDraft,
  FayidaKooWorkspace,
  ModuleKey,
  WorkspaceData,
} from '../../types/uems.ts';
import { FayidaKooZipManagerPanel } from './FayidaKooZipManagerPanel.tsx';

interface FayidaKooViewProps {
  auth: AuthState;
  token: string | null;
  workspace: WorkspaceData;
  onNavigate: (mod: ModuleKey) => void;
  onRefresh: () => void;
  onRequestAuth: () => void;
}

type FkTab =
  | 'feed'
  | 'media'
  | 'communities'
  | 'messages'
  | 'studio'
  | 'zip'
  | 'notifications'
  | 'profile'
  | 'admin';

const BANNER_TONES: Record<FayidaKooProfile['coverBannerTone'], string> = {
  emerald: 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30',
  indigo: 'border-blue-300 bg-blue-50/70 dark:border-blue-900 dark:bg-blue-950/30',
  amber: 'border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30',
  slate: 'border-slate-300 bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/50',
};

const STORY_TONES: Record<FayidaKooStory['accentTone'], string> = {
  emerald: 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40',
  sky: 'border-sky-300 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/40',
  amber: 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40',
  rose: 'border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40',
};

export const FayidaKooView: React.FC<FayidaKooViewProps> = ({
  auth,
  token,
  workspace,
  onNavigate,
  onRefresh,
  onRequestAuth,
}) => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<FkTab>('feed');
  const [fkState, setFkState] = useState<FayidaKooWorkspace>(
    workspace.fayidaKoo || {
      profiles: [],
      posts: [],
      stories: [],
      channels: [],
      communities: [],
      files: [],
      studioDrafts: [],
      reports: [],
      notifications: [],
    },
  );
  const [myProfile, setMyProfile] = useState<FayidaKooProfile | null>(null);
  const [onlinePeersCount, setOnlinePeersCount] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [activeHashtag, setActiveHashtag] = useState<string>('');

  // Composer state
  const [postType, setPostType] = useState<FayidaKooPost['postType']>('text');
  const [postContent, setPostContent] = useState('');
  const [mediaTitle, setMediaTitle] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [captionsText, setCaptionsText] = useState('');
  const [postFileName, setPostFileName] = useState('');
  const [visibility, setVisibility] = useState<FayidaKooPost['visibility']>('public');
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [showCaptionsMap, setShowCaptionsMap] = useState<Record<string, boolean>>({});
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  // Story form
  const [storyCaption, setStoryCaption] = useState('');
  const [storyTone, setStoryTone] = useState<FayidaKooStory['accentTone']>('emerald');

  // Channel form
  const [channelName, setChannelName] = useState('');
  const [channelDesc, setChannelDesc] = useState('');
  const [channelCategory, setChannelCategory] = useState<FayidaKooChannel['category']>('Education');
  const [channelIsLive, setChannelIsLive] = useState(false);
  const [channelLiveTopic, setChannelLiveTopic] = useState('');

  // Community form
  const [comName, setComName] = useState('');
  const [comDesc, setComDesc] = useState('');
  const [comCategory, setComCategory] = useState<FayidaKooCommunity['category']>('Educators');
  const [comPrivacy, setComPrivacy] = useState<FayidaKooCommunity['privacy']>('public');
  const [annInputs, setAnnInputs] = useState<Record<string, { title: string; body: string }>>({});

  // Creator Studio & File Vault
  const [draftTitle, setDraftTitle] = useState('');
  const [draftType, setDraftType] = useState<FayidaKooStudioDraft['postType']>('video');
  const [draftBody, setDraftBody] = useState('');
  const [draftSchedule, setDraftSchedule] = useState('');
  const [fileNameInput, setFileNameInput] = useState('');
  const [fileSizeKb, setFileSizeKb] = useState(420);
  const [filePermission, setFilePermission] =
    useState<FayidaKooFileAsset['downloadPermission']>('public');

  // AI Studio
  const [aiMode, setAiMode] = useState<'rewrite' | 'translate_om' | 'captions' | 'summarize'>('rewrite');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiOutput, setAiOutput] = useState<{ suggestion: string; disclosure: string } | null>(null);

  // Unified Profile form
  const [profDisplayName, setProfDisplayName] = useState('');
  const [profHandle, setProfHandle] = useState('');
  const [profBio, setProfBio] = useState('');
  const [profPrivacy, setProfPrivacy] = useState<FayidaKooProfile['privacyLevel']>('public');
  const [profTone, setProfTone] = useState<FayidaKooProfile['coverBannerTone']>('emerald');
  const [profMinorSafe, setProfMinorSafe] = useState(false);

  const isModerator =
    auth.authenticated &&
    ['national_admin', 'regional_admin', 'director', 'school_admin'].includes(auth.role);

  const fetchFayidaWorkspace = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/fayida-koo/workspace', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        myProfile?: FayidaKooProfile;
        profiles?: FayidaKooProfile[];
        posts?: FayidaKooPost[];
        stories?: FayidaKooStory[];
        channels?: FayidaKooChannel[];
        communities?: FayidaKooCommunity[];
        files?: FayidaKooFileAsset[];
        studioDrafts?: FayidaKooStudioDraft[];
        reports?: FayidaKooReport[];
        notifications?: FayidaKooNotification[];
        onlinePeersCount?: number;
      };
      setFkState({
        profiles: data.profiles || [],
        posts: data.posts || [],
        stories: data.stories || [],
        channels: data.channels || [],
        communities: data.communities || [],
        files: data.files || [],
        studioDrafts: data.studioDrafts || [],
        reports: data.reports || [],
        notifications: data.notifications || [],
      });
      if (data.myProfile) {
        setMyProfile(data.myProfile);
        setProfDisplayName(data.myProfile.displayName);
        setProfHandle(data.myProfile.handle);
        setProfBio(data.myProfile.bio);
        setProfPrivacy(data.myProfile.privacyLevel);
        setProfTone(data.myProfile.coverBannerTone);
        setProfMinorSafe(data.myProfile.minorSafetyMode);
      }
      if (typeof data.onlinePeersCount === 'number') {
        setOnlinePeersCount(data.onlinePeersCount);
      }
    } catch {
      // Fallback cleanly to workspace preview
    }
  }, [token]);

  useEffect(() => {
    if (workspace.fayidaKoo && !token) {
      setFkState(workspace.fayidaKoo);
    }
  }, [token, workspace.fayidaKoo]);

  useEffect(() => {
    void fetchFayidaWorkspace();
  }, [fetchFayidaWorkspace]);

  const fkRequest = async <T = Record<string, unknown>>(
    path: string,
    method: 'POST' | 'PATCH' | 'GET' = 'POST',
    body?: unknown,
  ): Promise<{ ok: boolean; data?: T; error?: string }> => {
    if (!token) {
      onRequestAuth();
      return { ok: false, error: 'Authentication required.' };
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/fayida-koo${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Action failed.');
        return { ok: false, error: data.error };
      }
      await fetchFayidaWorkspace();
      onRefresh();
      return { ok: true, data };
    } catch {
      setErrorMsg('Network error communicating with FAYIDA KOO server.');
      return { ok: false, error: 'Network error' };
    } finally {
      setBusy(false);
    }
  };

  const trendingTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const post of fkState.posts) {
      for (const tag of post.hashtags) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [fkState.posts]);

  const visiblePosts = useMemo(() => {
    const activePosts = fkState.posts.filter((p) => p.status !== 'removed');
    if (!activeHashtag) return activePosts;
    return activePosts.filter((p) =>
      p.hashtags.some((h) => h.toLowerCase() === activeHashtag.toLowerCase()),
    );
  }, [activeHashtag, fkState.posts]);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fkRequest('/posts', 'POST', {
      postType,
      content: postContent,
      mediaTitle: mediaTitle || undefined,
      mediaUrl: mediaUrl || undefined,
      captionsText: captionsText || undefined,
      fileName: postFileName || undefined,
      visibility,
    });
    if (res.ok) {
      setPostContent('');
      setMediaTitle('');
      setMediaUrl('');
      setCaptionsText('');
      setPostFileName('');
      setStatusMsg('Published to FAYIDA KOO feed.');
    }
  };

  const handleAiAssistComposer = async (mode: 'rewrite' | 'translate_om' | 'captions' | 'summarize', text: string) => {
    if (!text.trim()) {
      setErrorMsg('Enter text first for AI Helper.');
      return;
    }
    const res = await fkRequest<{ suggestion: string; disclosure: string }>('/ai/assist', 'POST', {
      mode,
      text,
    });
    if (res.ok && res.data?.suggestion) {
      setAiOutput({ suggestion: res.data.suggestion, disclosure: res.data.disclosure });
      if (tab === 'feed') {
        setPostContent(res.data.suggestion);
        setStatusMsg(res.data.disclosure);
      }
    }
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fkRequest('/stories', 'POST', {
      caption: storyCaption,
      accentTone: storyTone,
      mediaType: 'text',
    });
    if (res.ok) {
      setStoryCaption('');
      setStatusMsg('24-hour FAYIDA KOO Story posted.');
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fkRequest('/channels', 'POST', {
      name: channelName,
      description: channelDesc,
      category: channelCategory,
      isLive: channelIsLive,
      liveTopic: channelLiveTopic || undefined,
    });
    if (res.ok) {
      setChannelName('');
      setChannelDesc('');
      setChannelLiveTopic('');
      setChannelIsLive(false);
      setStatusMsg('FAYIDA KOO Channel created.');
    }
  };

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fkRequest('/communities', 'POST', {
      name: comName,
      description: comDesc,
      category: comCategory,
      privacy: comPrivacy,
    });
    if (res.ok) {
      setComName('');
      setComDesc('');
      setStatusMsg('FAYIDA KOO Community launched.');
    }
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fkRequest('/studio/drafts', 'POST', {
      title: draftTitle,
      postType: draftType,
      body: draftBody,
      scheduledFor: draftSchedule || undefined,
    });
    if (res.ok) {
      setDraftTitle('');
      setDraftBody('');
      setDraftSchedule('');
      setStatusMsg('Saved to Creator Studio.');
    }
  };

  const handleUploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fkRequest('/files', 'POST', {
      fileName: fileNameInput,
      sizeKb: fileSizeKb,
      downloadPermission: filePermission,
    });
    if (res.ok) {
      setFileNameInput('');
      setStatusMsg('File metadata validated and added to FAYIDA KOO Vault.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fkRequest('/profile', 'PATCH', {
      displayName: profDisplayName,
      handle: profHandle,
      bio: profBio,
      privacyLevel: profPrivacy,
      coverBannerTone: profTone,
      minorSafetyMode: profMinorSafe,
    });
    if (res.ok) {
      setStatusMsg('Unified FAYIDA KOO profile & privacy updated.');
    }
  };

  const tabs: { key: FkTab; label: string }[] = [
    { key: 'feed', label: t('fayidaKoo.tabFeed') },
    { key: 'media', label: t('fayidaKoo.tabMedia') },
    { key: 'communities', label: t('fayidaKoo.tabCommunities') },
    { key: 'messages', label: t('fayidaKoo.tabMessages') },
    { key: 'studio', label: t('fayidaKoo.tabStudio') },
    { key: 'zip', label: 'ZIP Code & Manager' },
    { key: 'notifications', label: t('fayidaKoo.tabNotifications') },
    { key: 'profile', label: t('fayidaKoo.tabProfile') },
    ...(isModerator ? [{ key: 'admin' as const, label: t('fayidaKoo.tabAdmin') }] : []),
  ];

  return (
    <div className="space-y-6">
      {/* FAYIDA KOO Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            {/* Original FAYIDA KOO Emblem */}
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-300 bg-emerald-700 text-white dark:border-emerald-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {t('fayidaKoo.title')}
                </h2>
                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                  UNIFIED ESN-X ACCOUNT SSO
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {t('fayidaKoo.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTab('zip')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <FolderArchive className="h-3.5 w-3.5" />
              <span>ZIP Code Menu</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('smart-call-x')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <PhoneCall className="h-3.5 w-3.5 text-emerald-600" />
              <span>Smart Call X ({onlinePeersCount} online)</span>
            </button>
            {!auth.authenticated && (
              <button
                type="button"
                onClick={onRequestAuth}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{t('common.unlockAdmin')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="mt-4 flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === item.key
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
            {errorMsg}
          </div>
        )}
      </section>

      {/* TAB 1: FEED & 24H STORIES */}
      {tab === 'feed' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {/* 24-Hour Stories Bar */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Clock className="h-3.5 w-3.5 text-emerald-600" />
                  <span>24-Hour Stories ({fkState.stories.length})</span>
                </span>
                <form onSubmit={handleCreateStory} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={storyCaption}
                    onChange={(e) => setStoryCaption(e.target.value)}
                    placeholder="Share a 24h update..."
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <select
                    value={storyTone}
                    onChange={(e) => setStoryTone(e.target.value as FayidaKooStory['accentTone'])}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="emerald">Emerald</option>
                    <option value="sky">Sky</option>
                    <option value="amber">Amber</option>
                    <option value="rose">Rose</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {t('fayidaKoo.postStoryBtn')}
                  </button>
                </form>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {fkState.stories.map((story) => (
                  <button
                    key={story.id}
                    type="button"
                    onClick={() => void fkRequest(`/stories/${story.id}/view`, 'POST', { react: true })}
                    className={`rounded-lg border p-3 text-left transition-colors ${STORY_TONES[story.accentTone]}`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      <span>{story.authorName}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {story.viewerAccountIds.length} views · {story.reactionsCount} ❤
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-200">{story.caption}</p>
                    <p className="mt-1 font-mono text-[10px] text-slate-500">
                      Expires {story.expiresAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </button>
                ))}
              </div>
            </section>

            {/* Create Post Composer */}
            <form
              onSubmit={handleCreatePost}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['text', 'photo', 'video', 'short', 'file'] as const).map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => setPostType(pt)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium capitalize ${
                        postType === pt
                          ? 'border-emerald-600 bg-emerald-700 text-white'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {pt}
                    </button>
                  ))}
                </div>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as FayidaKooPost['visibility'])}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="public">Public Feed</option>
                  <option value="followers">Followers Only</option>
                  <option value="community">Community Only</option>
                </select>
              </div>

              <textarea
                rows={3}
                required
                value={postContent}
                onChange={(e) => setPostContent(e.target.value)}
                placeholder={t('fayidaKoo.createPostPlaceholder')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />

              {(postType === 'video' || postType === 'short' || postType === 'photo') && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={mediaTitle}
                    onChange={(e) => setMediaTitle(e.target.value)}
                    placeholder="Media title"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://... media URL (optional)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    value={captionsText}
                    onChange={(e) => setCaptionsText(e.target.value)}
                    placeholder="Subtitles / Captions"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              )}

              {postType === 'file' && (
                <input
                  type="text"
                  value={postFileName}
                  onChange={(e) => setPostFileName(e.target.value)}
                  placeholder="Attachment name (e.g. physics-notes.pdf, lab-slides.pptx)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAiAssistComposer('rewrite', postContent)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                  <span>{t('fayidaKoo.aiAssistBtn')}</span>
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t('fayidaKoo.publishPostBtn')}</span>
                </button>
              </div>
            </form>

            {/* Posts Feed */}
            <div className="space-y-4">
              {visiblePosts.map((post) => {
                const isSaved = myProfile?.savedPostIds.includes(post.id);
                const captionsShown = Boolean(showCaptionsMap[post.id]);
                return (
                  <article
                    key={post.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {post.authorName}
                          </span>
                          {post.authorVerified && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          )}
                          <span className="font-mono text-xs text-slate-500">{post.authorHandle}</span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-400">
                          {post.postType.toUpperCase()} · {post.visibility} · {post.createdAt.slice(0, 16).replace('T', ' ')}
                        </p>
                      </div>
                      {post.status === 'flagged' && (
                        <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Flagged for Review
                        </span>
                      )}
                    </div>

                    {post.mediaTitle && (
                      <h3 className="mt-2.5 flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Film className="h-4 w-4 text-blue-600" />
                        <span>{post.mediaTitle}</span>
                      </h3>
                    )}

                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                      {post.content}
                    </p>

                    {post.captionsText && (
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setShowCaptionsMap((prev) => ({ ...prev, [post.id]: !captionsShown }))
                          }
                          className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                        >
                          {captionsShown ? 'Hide Video Captions' : 'Show Subtitles / Captions (CC)'}
                        </button>
                        {captionsShown && (
                          <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                            {post.captionsText}
                          </p>
                        )}
                      </div>
                    )}

                    {post.fileName && (
                      <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                        <span className="flex items-center gap-2 font-mono font-medium text-slate-800 dark:text-slate-200">
                          <FileText className="h-4 w-4 text-emerald-700" />
                          {post.fileName} ({post.fileSizeKb || 100} KB)
                        </span>
                        {post.fileAssetId && (
                          <button
                            type="button"
                            onClick={() => void fkRequest(`/files/${post.fileAssetId}/download`, 'POST')}
                            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Record Download</span>
                          </button>
                        )}
                      </div>
                    )}

                    {post.hashtags.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {post.hashtags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setActiveHashtag(activeHashtag === tag ? '' : tag)}
                            className="font-mono text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => void fkRequest(`/posts/${post.id}/react`, 'POST', { reaction: 'like' })}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-emerald-700 dark:text-slate-300"
                      >
                        <Heart className="h-3.5 w-3.5" />
                        <span className="font-mono tabular-nums">{post.likesCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void fkRequest(`/posts/${post.id}/react`, 'POST', { reaction: 'celebrate' })
                        }
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 dark:text-slate-300"
                      >
                        <Award className="h-3.5 w-3.5" />
                        <span className="font-mono tabular-nums">{post.reactions?.celebrate || 0}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void fkRequest(`/posts/${post.id}/share`, 'POST')}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span className="font-mono tabular-nums">{post.sharesCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void fkRequest(`/posts/${post.id}/save`, 'POST')}
                        className={`inline-flex items-center gap-1 ${
                          isSaved ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Bookmark className="h-3.5 w-3.5" />
                        <span>{isSaved ? 'Saved' : 'Save'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setReportingPostId(reportingPostId === post.id ? null : post.id)
                        }
                        className="ml-auto inline-flex items-center gap-1 text-slate-400 hover:text-red-600"
                      >
                        <Flag className="h-3.5 w-3.5" />
                        <span>Report</span>
                      </button>
                    </div>

                    {reportingPostId === post.id && (
                      <div className="mt-3 flex gap-2">
                        <input
                          type="text"
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          placeholder="Reason for reporting this post to moderators..."
                          className="flex-1 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs dark:border-red-900 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await fkRequest(`/posts/${post.id}/report`, 'POST', {
                              reason: reportReason,
                            });
                            if (r.ok) {
                              setReportingPostId(null);
                              setReportReason('');
                              setStatusMsg('Post reported to FAYIDA KOO moderation queue.');
                            }
                          }}
                          className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800"
                        >
                          Submit Report
                        </button>
                      </div>
                    )}

                    {/* Comments */}
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      {post.comments.map((c) => (
                        <div key={c.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {c.authorName}
                          </span>{' '}
                          <span className="font-mono text-[10px] text-slate-400">{c.authorHandle}</span>
                          <p className="mt-0.5 text-slate-700 dark:text-slate-300">{c.content}</p>
                        </div>
                      ))}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={commentInputs[post.id] || ''}
                          onChange={(e) =>
                            setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))
                          }
                          placeholder="Write a comment..."
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const text = commentInputs[post.id] || '';
                            if (!text.trim()) return;
                            const r = await fkRequest(`/posts/${post.id}/comments`, 'POST', {
                              content: text,
                            });
                            if (r.ok) {
                              setCommentInputs((prev) => ({ ...prev, [post.id]: '' }));
                            }
                          }}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                        >
                          Comment
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Right Rail: Unified Identity & Trending Topics */}
          <aside className="space-y-4 lg:col-span-4">
            <div
              className={`rounded-xl border p-4 ${
                BANNER_TONES[myProfile?.coverBannerTone || 'emerald']
              }`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Unified FAYIDA KOO Identity
              </p>
              <p className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                {myProfile?.displayName || auth.userName || 'Ethiopian Citizen'}
              </p>
              <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
                {myProfile?.handle || '@esnx_member'} · {auth.role}
              </p>
              {myProfile?.minorSafetyMode && (
                <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                  <Shield className="h-3.5 w-3.5" />
                  <span>Youth Safety & Quiet Hours Active</span>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Hash className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Trending Hashtags</span>
                </h3>
                {activeHashtag && (
                  <button
                    type="button"
                    onClick={() => setActiveHashtag('')}
                    className="text-[11px] font-medium text-blue-700 hover:underline"
                  >
                    Clear (#{activeHashtag})
                  </button>
                )}
              </div>
              <div className="mt-3 space-y-2">
                {trendingTags.map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => setActiveHashtag(item.tag)}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                      #{item.tag}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">{item.count} posts</span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 2: VIDEOS, CHANNELS & LIVE STREAMING */}
      {tab === 'media' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateChannel}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4"
          >
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <Tv className="h-4 w-4 text-emerald-600" />
              <span>Launch FAYIDA KOO Channel</span>
            </h3>
            <input
              type="text"
              required
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              placeholder="Channel name (e.g. Oromia STEM Classroom)"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={channelCategory}
              onChange={(e) => setChannelCategory(e.target.value as FayidaKooChannel['category'])}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="Education">Education</option>
              <option value="Civic Media">Civic Media</option>
              <option value="Technology">Technology</option>
              <option value="Agriculture">Agriculture</option>
              <option value="Youth & Culture">Youth & Culture</option>
            </select>
            <textarea
              rows={2}
              required
              value={channelDesc}
              onChange={(e) => setChannelDesc(e.target.value)}
              placeholder="Channel mission & playlist focus..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={channelIsLive}
                onChange={(e) => setChannelIsLive(e.target.checked)}
              />
              <span>Broadcast Live Session Now</span>
            </label>
            {channelIsLive && (
              <input
                type="text"
                value={channelLiveTopic}
                onChange={(e) => setChannelLiveTopic(e.target.value)}
                placeholder="Live broadcast topic"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Create Channel
            </button>
          </form>

          <div className="space-y-4 lg:col-span-8">
            {fkState.channels.map((chn) => {
              const isSubscribed = myProfile?.subscribedChannelIds.includes(chn.id);
              return (
                <section
                  key={chn.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {chn.name}
                        </h3>
                        {chn.isLive && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                            <Radio className="h-3 w-3" />
                            LIVE · {chn.liveViewers || 1} watching
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs text-slate-500">
                        {chn.handle} · {chn.category} · {chn.subscriberCount} subscribers · {chn.videosCount} videos
                      </p>
                      <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">{chn.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void fkRequest(`/channels/${chn.id}/subscribe`, 'POST')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
                        isSubscribed
                          ? 'border border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                          : 'bg-emerald-700 text-white hover:bg-emerald-800'
                      }`}
                    >
                      {isSubscribed ? 'Subscribed' : 'Subscribe'}
                    </button>
                  </div>

                  {chn.liveTopic && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                      <Video className="h-4 w-4 text-red-600" />
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        Live Topic: {chn.liveTopic}
                      </span>
                    </div>
                  )}

                  {chn.playlists.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {chn.playlists.map((pl) => (
                        <div
                          key={pl.id}
                          className="rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                        >
                          <p className="font-medium text-slate-900 dark:text-slate-100">{pl.title}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {pl.itemCount} lessons · {pl.durationLabel}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {chn.polls.map((poll) => (
                    <div
                      key={poll.id}
                      className="mt-4 rounded-lg border border-blue-200 bg-blue-50/40 p-3 dark:border-blue-900/50 dark:bg-blue-950/20"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Live Audience Poll: {poll.question}
                      </p>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {poll.options.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              void fkRequest(`/channels/${chn.id}/polls/${poll.id}/vote`, 'POST', {
                                optionId: opt.id,
                              })
                            }
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                          >
                            <span>{opt.label}</span>
                            <span className="font-mono font-semibold text-blue-700 tabular-nums dark:text-blue-400">
                              {opt.votes}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: COMMUNITIES & GROUPS */}
      {tab === 'communities' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateCommunity}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4"
          >
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <Users className="h-4 w-4 text-emerald-600" />
              <span>Create Community Group</span>
            </h3>
            <input
              type="text"
              required
              value={comName}
              onChange={(e) => setComName(e.target.value)}
              placeholder="Community name"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={comCategory}
                onChange={(e) => setComCategory(e.target.value as FayidaKooCommunity['category'])}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="Educators">Educators</option>
                <option value="School Alumni">School Alumni</option>
                <option value="Regional Hub">Regional Hub</option>
                <option value="STEM & Research">STEM & Research</option>
                <option value="Youth Civic">Youth Civic</option>
              </select>
              <select
                value={comPrivacy}
                onChange={(e) => setComPrivacy(e.target.value as FayidaKooCommunity['privacy'])}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="public">Public Group</option>
                <option value="private">Private (Admin Approval)</option>
              </select>
            </div>
            <textarea
              rows={3}
              required
              value={comDesc}
              onChange={(e) => setComDesc(e.target.value)}
              placeholder="Community guidelines and focus..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Launch Community
            </button>
          </form>

          <div className="space-y-4 lg:col-span-8">
            {fkState.communities.map((com) => {
              const isMember = auth.userId ? com.memberAccountIds.includes(auth.userId) : false;
              const isPending = auth.userId ? com.pendingRequestAccountIds.includes(auth.userId) : false;
              const canAdminCom =
                (auth.userId && com.adminAccountId === auth.userId) || auth.role === 'national_admin';
              const draftAnn = annInputs[com.id] || { title: '', body: '' };

              return (
                <section
                  key={com.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {com.name}
                        </h3>
                        <span className="rounded border border-slate-200 px-2 py-0.5 font-mono text-[10px] uppercase text-slate-600 dark:border-slate-700 dark:text-slate-300">
                          {com.privacy}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-slate-500">
                        {com.category} · {com.memberAccountIds.length} members · Admin: {com.adminName}
                      </p>
                      <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">{com.description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isMember || isPending}
                      onClick={() => void fkRequest(`/communities/${com.id}/join`, 'POST')}
                      className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-300"
                    >
                      {isMember
                        ? 'Joined'
                        : isPending
                          ? 'Pending Approval'
                          : com.privacy === 'private'
                            ? 'Request to Join'
                            : 'Join Community'}
                    </button>
                  </div>

                  {canAdminCom && com.pendingRequestAccountIds.length > 0 && (
                    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/30">
                      <p className="font-semibold text-amber-900 dark:text-amber-200">
                        Pending Join Requests ({com.pendingRequestAccountIds.length})
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {com.pendingRequestAccountIds.map((accId) => (
                          <button
                            key={accId}
                            type="button"
                            onClick={() =>
                              void fkRequest(`/communities/${com.id}/approve-member`, 'POST', {
                                accountId: accId,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white"
                          >
                            <UserCheck className="h-3 w-3" />
                            <span>Approve {accId}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {com.announcements.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {com.announcements.map((ann) => (
                        <div
                          key={ann.id}
                          className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                        >
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{ann.title}</p>
                          <p className="mt-0.5 text-slate-700 dark:text-slate-300">{ann.body}</p>
                          <p className="mt-1 font-mono text-[10px] text-slate-400">
                            {ann.authorName} · {ann.createdAt}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {(isMember || auth.role === 'national_admin') && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <input
                        type="text"
                        value={draftAnn.title}
                        onChange={(e) =>
                          setAnnInputs((prev) => ({
                            ...prev,
                            [com.id]: { ...draftAnn, title: e.target.value },
                          }))
                        }
                        placeholder="Announcement title"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <input
                        type="text"
                        value={draftAnn.body}
                        onChange={(e) =>
                          setAnnInputs((prev) => ({
                            ...prev,
                            [com.id]: { ...draftAnn, body: e.target.value },
                          }))
                        }
                        placeholder="Details..."
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await fkRequest(`/communities/${com.id}/announcements`, 'POST', draftAnn);
                          if (r.ok) {
                            setAnnInputs((prev) => ({ ...prev, [com.id]: { title: '', body: '' } }));
                          }
                        }}
                        className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        Post Notice
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: MESSAGES & SMART CALL X BRIDGE */}
      {tab === 'messages' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <MessageCircle className="h-5 w-5 text-emerald-600" />
                <span>Real-Time Direct Messaging, Group Chats & Ethiopia Smart Call X</span>
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                FAYIDA KOO shares your live WebSocket presence ({onlinePeersCount} online), end-to-end encrypted chat outbox, and WebRTC Audio/Video calls directly with Ethiopia Smart Call X.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('smart-call-x')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-800"
            >
              <PhoneCall className="h-4 w-4" />
              <span>Open Full Call X Studio & Messenger</span>
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {(workspace.callxMessages || []).slice(0, 6).map((msg) => (
              <div key={msg.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{msg.fromName}</p>
                  <p className="text-slate-600 dark:text-slate-300">{msg.content}</p>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {msg.createdAt.slice(0, 16).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 5: CREATOR STUDIO & VALIDATED FILE VAULT */}
      {tab === 'studio' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Creator Studio Drafts & Publishing */}
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <Plus className="h-4 w-4 text-emerald-600" />
              <span>Creator Studio (Drafts & Scheduled Posts)</span>
            </h3>
            <form onSubmit={handleSaveDraft} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Draft headline"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={draftType}
                  onChange={(e) => setDraftType(e.target.value as FayidaKooStudioDraft['postType'])}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="video">Video Lesson</option>
                  <option value="short">Short Reel</option>
                  <option value="text">Article / Update</option>
                  <option value="file">Document Release</option>
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                placeholder="Write content with #hashtags..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="datetime-local"
                  value={draftSchedule}
                  onChange={(e) => setDraftSchedule(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="ml-auto rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  Save Draft
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 border-t border-slate-100 pt-3 dark:divide-slate-800 dark:border-slate-800">
              {fkState.studioDrafts.map((drf) => (
                <div key={drf.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{drf.title}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {drf.postType} · {drf.status} {drf.scheduledFor ? `· ${drf.scheduledFor}` : ''}
                    </p>
                  </div>
                  {drf.status !== 'published' && (
                    <button
                      type="button"
                      onClick={() => void fkRequest(`/studio/publish/${drf.id}`, 'POST')}
                      className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      Publish Now
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Secure Digital File Vault */}
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <FolderArchive className="h-4 w-4 text-blue-600" />
              <span>Digital File Sharing Vault (Strict Format & Size Validation)</span>
            </h3>
            <form onSubmit={handleUploadFile} className="space-y-3">
              <input
                type="text"
                required
                value={fileNameInput}
                onChange={(e) => setFileNameInput(e.target.value)}
                placeholder="Filename (PDF, DOCX, PPTX, XLSX, PNG, JPG, MP4, MP3)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  max={51200}
                  value={fileSizeKb}
                  onChange={(e) => setFileSizeKb(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={filePermission}
                  onChange={(e) =>
                    setFilePermission(e.target.value as FayidaKooFileAsset['downloadPermission'])
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="public">Public Download</option>
                  <option value="members_only">Members Only</option>
                  <option value="private">Private Owner Only</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Validate & Register File</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100 border-t border-slate-100 pt-3 dark:divide-slate-800 dark:border-slate-800">
              {fkState.files.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {f.fileName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {f.ownerName} · {f.sizeKb} KB · {f.downloadPermission} ·{' '}
                      <span className="tabular-nums">{f.downloadsCount} downloads</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fkRequest(`/files/${f.id}/download`, 'POST')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: NOTIFICATIONS & AI CONTENT ASSISTANT */}
      {tab === 'notifications' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <Bell className="h-4 w-4 text-emerald-600" />
              <span>FAYIDA KOO Smart Notifications ({fkState.notifications.length})</span>
            </h3>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {fkState.notifications.length === 0 ? (
                <p className="py-6 text-xs text-slate-500">No new notifications.</p>
              ) : (
                fkState.notifications.map((n) => (
                  <div key={n.id} className="py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{n.title}</span>
                      <span className="font-mono text-[10px] uppercase text-slate-400">{n.category}</span>
                    </div>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{n.body}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-blue-600" />
              <span>FAYIDA KOO Multilingual & Creator AI Helper</span>
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'rewrite', label: 'Polish Post' },
                  { id: 'translate_om', label: 'Translate Afaan Oromoo' },
                  { id: 'captions', label: 'Video Captions' },
                  { id: 'summarize', label: 'Summarize' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAiMode(m.id)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    aiMode === m.id
                      ? 'border-blue-600 bg-blue-700 text-white'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Paste educational text, script, or post draft to rewrite, caption, or translate..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAiAssistComposer(aiMode, aiPrompt)}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              Generate AI Draft
            </button>
            {aiOutput && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs dark:border-blue-900 dark:bg-blue-950/30">
                <p className="font-mono text-[10px] font-semibold text-blue-700 dark:text-blue-400">
                  {aiOutput.disclosure}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                  {aiOutput.suggestion}
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 7: UNIFIED PROFILE, PRIVACY & YOUTH SAFETY */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
            <Shield className="h-4 w-4 text-emerald-600" />
            <span>Unified Profile, Privacy Controls & Youth Safety Mode</span>
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Display Name
              </label>
              <input
                type="text"
                value={profDisplayName}
                onChange={(e) => setProfDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Unique FAYIDA KOO Handle
              </label>
              <input
                type="text"
                value={profHandle}
                onChange={(e) => setProfHandle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Profile Privacy Scope
              </label>
              <select
                value={profPrivacy}
                onChange={(e) => setProfPrivacy(e.target.value as FayidaKooProfile['privacyLevel'])}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="public">Public (Verified ESN-X Network)</option>
                <option value="community_only">Community Members Only</option>
                <option value="private">Private</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Banner Accent Tone
              </label>
              <select
                value={profTone}
                onChange={(e) => setProfTone(e.target.value as FayidaKooProfile['coverBannerTone'])}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="emerald">Ethiopian Emerald</option>
                <option value="indigo">Cobalt Slate</option>
                <option value="amber">Gold Sunburst</option>
                <option value="slate">Classic Slate</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Bio
            </label>
            <textarea
              rows={2}
              value={profBio}
              onChange={(e) => setProfBio(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <label className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs font-medium text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <input
              type="checkbox"
              checked={profMinorSafe}
              onChange={(e) => setProfMinorSafe(e.target.checked)}
            />
            <span>
              Youth & Student Safety Mode (Restricts stranger DMs & enforces study quiet hours)
            </span>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-emerald-700 px-5 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Save Unified Profile
          </button>
        </form>
      )}

      {/* TAB 8: FAYIDA KOO ADMIN MODERATION CENTER (RBAC) */}
      {tab === 'admin' && isModerator && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
            <ShieldAlert className="h-4 w-4 text-red-600" />
            <span>FAYIDA KOO Content Moderation Queue ({fkState.reports.length})</span>
          </h3>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {fkState.reports.length === 0 ? (
              <p className="py-6 text-xs text-slate-500">No reported content in queue.</p>
            ) : (
              fkState.reports.map((rep) => (
                <div key={rep.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {rep.targetType.toUpperCase()} ({rep.targetId}) ·{' '}
                      <span className="font-mono text-amber-700 dark:text-amber-400">{rep.status}</span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">
                      Reason: {rep.reason} (Reported by {rep.reporterName})
                    </p>
                  </div>
                  {rep.status === 'pending_review' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void fkRequest(`/admin/reports/${rep.id}/resolve`, 'POST', {
                            decision: 'dismissed',
                          })
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        Dismiss Report
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void fkRequest(`/admin/reports/${rep.id}/resolve`, 'POST', {
                            decision: 'content_removed',
                          })
                        }
                        className="rounded-lg bg-red-700 px-3 py-1 text-xs font-medium text-white hover:bg-red-800"
                      >
                        Remove Content
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}
      {tab === 'zip' && <FayidaKooZipManagerPanel onNavigate={onNavigate} />}
    </div>
  );
};
