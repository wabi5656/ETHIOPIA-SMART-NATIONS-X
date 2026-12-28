import crypto from 'crypto';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { appendAudit, makeId, readDb, writeDb } from '../db.ts';
import { broadcastToAccount, getOnlineUsersSnapshot } from '../ws/signaling.ts';
import type {
  FayidaKooChannel,
  FayidaKooComment,
  FayidaKooCommunity,
  FayidaKooFileAsset,
  FayidaKooPost,
  FayidaKooProfile,
  FayidaKooReport,
  FayidaKooStory,
  FayidaKooStudioDraft,
  FayidaKooWorkspace,
} from '../../../src/types/uems.ts';

export const fayidaKooRouter = express.Router();

const ALLOWED_FILE_EXTS = new Set(['pdf', 'docx', 'pptx', 'xlsx', 'png', 'jpg', 'mp4', 'mp3']);
const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  png: 'image/png',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
};
const MAX_FILE_SIZE_KB = 51_200; // 50 MB ceiling

function sanitizeText(value: unknown, maxLen = 400): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isSafeMediaUrl(raw: string): boolean {
  if (!raw) return true;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractHashtags(text: string): string[] {
  const matches = text.match(/#[A-Za-z0-9_]{2,32}/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1)))).slice(0, 12);
}

function extractMentions(text: string): string[] {
  const matches = text.match(/@[A-Za-z0-9_]{2,32}/g) || [];
  return Array.from(new Set(matches)).slice(0, 12);
}

function ensureFayidaWorkspace(db: ReturnType<typeof readDb>): FayidaKooWorkspace {
  if (!db.fayidaKoo) {
    db.fayidaKoo = {
      profiles: [],
      posts: [],
      stories: [],
      channels: [],
      communities: [],
      files: [],
      studioDrafts: [],
      reports: [],
      notifications: [],
    };
  }
  return db.fayidaKoo;
}

function ensureProfileForUser(
  fk: FayidaKooWorkspace,
  user: NonNullable<AuthRequest['user']>,
): FayidaKooProfile {
  const existing = fk.profiles.find(
    (p) =>
      p.accountId === user.sub ||
      (user.username && p.username.toLowerCase() === user.username.toLowerCase()),
  );
  if (existing) return existing;

  const isMinor = user.role === 'student';
  const cleanHandle = `@${(user.username || user.name).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`;
  const profile: FayidaKooProfile = {
    accountId: user.sub,
    username: user.username || user.role,
    handle: cleanHandle,
    displayName: user.name,
    role: user.role,
    bio: `${user.name} · Unified Ethiopia Smart Nation X / FAYIDA KOO account`,
    coverBannerTone: isMinor ? 'amber' : 'emerald',
    verified: user.role === 'national_admin' || user.role === 'director' || user.role === 'teacher',
    minorSafetyMode: isMinor,
    privacyLevel: isMinor ? 'community_only' : 'public',
    followersCount: 1,
    followingCount: 1,
    savedPostIds: [],
    subscribedChannelIds: [],
    joinedCommunityIds: ['fkcom-001'],
    notificationPrefs: {
      socialInteractions: true,
      communityUpdates: true,
      liveBroadcasts: true,
      quietHoursEnabled: isMinor,
      quietHoursRange: '21:00 - 06:30',
    },
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  fk.profiles.unshift(profile);
  return profile;
}

function pruneExpiredStories(fk: FayidaKooWorkspace) {
  const nowMs = Date.now();
  fk.stories = fk.stories.filter((s) => {
    const exp = Date.parse(s.expiresAt);
    return Number.isFinite(exp) ? exp > nowMs : false;
  });
}

// 1. Get FAYIDA KOO Workspace (auto-expires 24h stories & provisions unified profile)
fayidaKooRouter.get('/fayida-koo/workspace', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  pruneExpiredStories(fk);
  const myProfile = ensureProfileForUser(fk, req.user!);
  writeDb(db);

  const isModerator = ['national_admin', 'regional_admin', 'director', 'school_admin'].includes(req.user!.role);
  const visiblePosts = fk.posts.filter((p) => p.status !== 'removed');
  const hashtagCounts = new Map<string, number>();
  for (const post of visiblePosts) {
    for (const tag of post.hashtags) {
      hashtagCounts.set(tag, (hashtagCounts.get(tag) || 0) + 1);
    }
  }
  const trendingHashtags = Array.from(hashtagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  res.json({
    myProfile,
    profiles: fk.profiles,
    posts: visiblePosts,
    stories: fk.stories,
    channels: fk.channels,
    communities: fk.communities,
    files: fk.files,
    studioDrafts: fk.studioDrafts.filter((d) => d.authorAccountId === req.user!.sub || isModerator),
    reports: isModerator ? fk.reports : fk.reports.filter((r) => r.reporterAccountId === req.user!.sub),
    notifications: fk.notifications.filter((n) => n.recipientAccountId === req.user!.sub || isModerator),
    trendingHashtags,
    onlinePeersCount: getOnlineUsersSnapshot().length,
  });
});

// 2. Update Unified FAYIDA KOO Profile & Youth/Privacy Preferences
fayidaKooRouter.patch('/fayida-koo/profile', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);

  const displayName = sanitizeText(req.body?.displayName, 120);
  const handleInput = sanitizeText(req.body?.handle, 40);
  const bio = sanitizeText(req.body?.bio, 300);
  const privacyLevel = ['public', 'community_only', 'private'].includes(req.body?.privacyLevel)
    ? (req.body.privacyLevel as FayidaKooProfile['privacyLevel'])
    : profile.privacyLevel;
  const coverBannerTone = ['emerald', 'indigo', 'amber', 'slate'].includes(req.body?.coverBannerTone)
    ? (req.body.coverBannerTone as FayidaKooProfile['coverBannerTone'])
    : profile.coverBannerTone;

  if (handleInput) {
    const cleanHandle = handleInput.startsWith('@') ? handleInput : `@${handleInput}`;
    const conflict = fk.profiles.find(
      (p) => p.accountId !== profile.accountId && p.handle.toLowerCase() === cleanHandle.toLowerCase(),
    );
    if (conflict) {
      res.status(409).json({ error: 'This FAYIDA KOO handle is already claimed by another user.' });
      return;
    }
    profile.handle = cleanHandle;
  }

  if (displayName) profile.displayName = displayName;
  if (bio) profile.bio = bio;
  profile.privacyLevel = privacyLevel;
  profile.coverBannerTone = coverBannerTone;
  if (typeof req.body?.minorSafetyMode === 'boolean') {
    profile.minorSafetyMode = req.body.minorSafetyMode;
  }
  if (req.body?.notificationPrefs && typeof req.body.notificationPrefs === 'object') {
    profile.notificationPrefs = {
      ...profile.notificationPrefs,
      socialInteractions: Boolean(req.body.notificationPrefs.socialInteractions ?? profile.notificationPrefs.socialInteractions),
      communityUpdates: Boolean(req.body.notificationPrefs.communityUpdates ?? profile.notificationPrefs.communityUpdates),
      liveBroadcasts: Boolean(req.body.notificationPrefs.liveBroadcasts ?? profile.notificationPrefs.liveBroadcasts),
      quietHoursEnabled: Boolean(req.body.notificationPrefs.quietHoursEnabled ?? profile.notificationPrefs.quietHoursEnabled),
      quietHoursRange: sanitizeText(req.body.notificationPrefs.quietHoursRange, 32) || profile.notificationPrefs.quietHoursRange,
    };
  }
  profile.updatedAt = new Date().toISOString().slice(0, 10);

  writeDb(db);
  res.json({ profile });
});

// 3. Social Feed: Posts, Reactions, Comments, Shares, Bookmarks, Reports
fayidaKooRouter.post('/fayida-koo/posts', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);

  const content = sanitizeText(req.body?.content, 1200);
  const postType = (
    ['text', 'photo', 'video', 'file', 'short'].includes(req.body?.postType)
      ? req.body.postType
      : 'text'
  ) as FayidaKooPost['postType'];
  const mediaTitle = sanitizeText(req.body?.mediaTitle, 160);
  const mediaUrl = sanitizeText(req.body?.mediaUrl, 400);
  const captionsText = sanitizeText(req.body?.captionsText, 600);
  const communityId = sanitizeText(req.body?.communityId, 48);
  const visibility = (
    ['public', 'community', 'followers'].includes(req.body?.visibility)
      ? req.body.visibility
      : 'public'
  ) as FayidaKooPost['visibility'];

  if (!content) {
    res.status(400).json({ error: 'Post content is required.' });
    return;
  }
  if (!isSafeMediaUrl(mediaUrl)) {
    res.status(400).json({ error: 'Media URL must use https:// or http:// protocol.' });
    return;
  }

  let fileMeta: Pick<FayidaKooPost, 'fileAssetId' | 'fileName' | 'fileExt' | 'fileSizeKb'> = {};
  const fileName = sanitizeText(req.body?.fileName, 140);
  if (fileName) {
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_FILE_EXTS.has(ext)) {
      res.status(400).json({ error: `Unsupported file format (.${ext}). Allowed: PDF, DOCX, PPTX, XLSX, PNG, JPG, MP4, MP3.` });
      return;
    }
    const sizeKb = Math.min(MAX_FILE_SIZE_KB, Math.max(1, Number(req.body?.fileSizeKb) || 240));
    const fileAsset: FayidaKooFileAsset = {
      id: makeId('fkfile'),
      ownerAccountId: req.user!.sub,
      ownerName: profile.displayName,
      fileName,
      fileExt: ext as FayidaKooFileAsset['fileExt'],
      mimeType: MIME_BY_EXT[ext] || 'application/octet-stream',
      sizeKb,
      downloadPermission: visibility === 'community' ? 'members_only' : 'public',
      downloadsCount: 0,
      uploadedAt: new Date().toISOString().slice(0, 10),
    };
    fk.files.unshift(fileAsset);
    fileMeta = {
      fileAssetId: fileAsset.id,
      fileName: fileAsset.fileName,
      fileExt: fileAsset.fileExt,
      fileSizeKb: fileAsset.sizeKb,
    };
  }

  const post: FayidaKooPost = {
    id: makeId('fkpost'),
    authorAccountId: req.user!.sub,
    authorName: profile.displayName,
    authorHandle: profile.handle,
    authorRole: req.user!.role,
    authorVerified: profile.verified,
    postType,
    content,
    mediaTitle: mediaTitle || undefined,
    mediaUrl: mediaUrl || undefined,
    captionsText: captionsText || undefined,
    ...fileMeta,
    hashtags: extractHashtags(content),
    mentions: extractMentions(content),
    communityId: communityId || undefined,
    visibility,
    likesCount: 0,
    likedBy: [],
    reactions: { like: 0, celebrate: 0, insightful: 0 },
    sharesCount: 0,
    comments: [],
    status: 'published',
    createdAt: new Date().toISOString(),
  };

  fk.posts.unshift(post);
  appendAudit(db, req.user!.name, req.user!.role, 'fayida_koo.post_created', 'fayida_koo_post', post.id, postType);
  writeDb(db);

  for (const peer of getOnlineUsersSnapshot()) {
    if (peer.accountId !== req.user!.sub) {
      broadcastToAccount(peer.accountId, { type: 'fayida_koo:post', postId: post.id, authorName: profile.displayName });
    }
  }

  res.status(201).json({ post });
});

fayidaKooRouter.post('/fayida-koo/posts/:id/react', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const post = fk.posts.find((p) => p.id === req.params.id);
  if (!post || post.status === 'removed') {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const kind = (['like', 'celebrate', 'insightful'].includes(req.body?.reaction)
    ? req.body.reaction
    : 'like') as 'like' | 'celebrate' | 'insightful';

  const alreadyLiked = post.likedBy.includes(req.user!.sub);
  if (alreadyLiked) {
    post.likedBy = post.likedBy.filter((id) => id !== req.user!.sub);
    post.likesCount = Math.max(0, post.likesCount - 1);
    post.reactions[kind] = Math.max(0, (post.reactions[kind] || 1) - 1);
  } else {
    post.likedBy.push(req.user!.sub);
    post.likesCount += 1;
    post.reactions[kind] = (post.reactions[kind] || 0) + 1;
  }
  writeDb(db);
  res.json({ post });
});

fayidaKooRouter.post('/fayida-koo/posts/:id/comments', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  const post = fk.posts.find((p) => p.id === req.params.id);
  if (!post || post.status === 'removed') {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const content = sanitizeText(req.body?.content, 500);
  if (!content) {
    res.status(400).json({ error: 'Comment text is required.' });
    return;
  }
  const comment: FayidaKooComment = {
    id: makeId('fkc'),
    authorAccountId: req.user!.sub,
    authorName: profile.displayName,
    authorHandle: profile.handle,
    content,
    createdAt: new Date().toISOString(),
  };
  post.comments.push(comment);
  if (post.authorAccountId !== req.user!.sub) {
    fk.notifications.unshift({
      id: makeId('fkntf'),
      recipientAccountId: post.authorAccountId,
      category: 'social',
      title: `${profile.displayName} commented on your post`,
      body: content.slice(0, 120),
      read: false,
      createdAt: new Date().toISOString(),
    });
  }
  writeDb(db);
  res.status(201).json({ comment, post });
});

fayidaKooRouter.post('/fayida-koo/posts/:id/save', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  const exists = fk.posts.some((p) => p.id === req.params.id && p.status !== 'removed');
  if (!exists) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const saved = profile.savedPostIds.includes(req.params.id);
  profile.savedPostIds = saved
    ? profile.savedPostIds.filter((id) => id !== req.params.id)
    : [req.params.id, ...profile.savedPostIds];
  writeDb(db);
  res.json({ saved: !saved, savedPostIds: profile.savedPostIds });
});

fayidaKooRouter.post('/fayida-koo/posts/:id/share', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const post = fk.posts.find((p) => p.id === req.params.id && p.status !== 'removed');
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  post.sharesCount += 1;
  writeDb(db);
  res.json({ post });
});

fayidaKooRouter.post('/fayida-koo/posts/:id/report', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const post = fk.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  const reason = sanitizeText(req.body?.reason, 240);
  if (reason.length < 4) {
    res.status(400).json({ error: 'Please specify a reason for reporting this content.' });
    return;
  }
  post.status = 'flagged';
  const report: FayidaKooReport = {
    id: makeId('fkrep'),
    targetType: 'post',
    targetId: post.id,
    reason,
    reporterAccountId: req.user!.sub,
    reporterName: req.user!.name,
    status: 'pending_review',
    createdAt: new Date().toISOString(),
  };
  fk.reports.unshift(report);
  appendAudit(db, req.user!.name, req.user!.role, 'fayida_koo.post_reported', 'fayida_koo_report', report.id, reason);
  writeDb(db);
  res.status(201).json({ report });
});

// 4. Stories (24h Auto-Expiration, Views & Reactions)
fayidaKooRouter.post('/fayida-koo/stories', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  pruneExpiredStories(fk);

  const caption = sanitizeText(req.body?.caption, 280);
  if (!caption) {
    res.status(400).json({ error: 'Story caption or update text is required.' });
    return;
  }
  const story: FayidaKooStory = {
    id: makeId('fkstr'),
    authorAccountId: req.user!.sub,
    authorName: profile.displayName,
    authorHandle: profile.handle,
    mediaType: (['text', 'photo', 'video'].includes(req.body?.mediaType) ? req.body.mediaType : 'text') as FayidaKooStory['mediaType'],
    caption,
    accentTone: (['emerald', 'sky', 'amber', 'rose'].includes(req.body?.accentTone) ? req.body.accentTone : 'emerald') as FayidaKooStory['accentTone'],
    audience: (['public', 'followers', 'community'].includes(req.body?.audience) ? req.body.audience : 'public') as FayidaKooStory['audience'],
    viewerAccountIds: [req.user!.sub],
    reactionsCount: 0,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  };
  fk.stories.unshift(story);
  writeDb(db);
  res.status(201).json({ story });
});

fayidaKooRouter.post('/fayida-koo/stories/:id/view', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  pruneExpiredStories(fk);
  const story = fk.stories.find((s) => s.id === req.params.id);
  if (!story) {
    res.status(404).json({ error: 'Story expired or not found.' });
    return;
  }
  if (!story.viewerAccountIds.includes(req.user!.sub)) {
    story.viewerAccountIds.push(req.user!.sub);
  }
  if (req.body?.react) {
    story.reactionsCount += 1;
  }
  writeDb(db);
  res.json({ story });
});

// 5. Communities (Public/Private, Membership Approval, Announcements, Events)
fayidaKooRouter.post('/fayida-koo/communities', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  const name = sanitizeText(req.body?.name, 120);
  const description = sanitizeText(req.body?.description, 360);
  if (!name || !description) {
    res.status(400).json({ error: 'Community name and description are required.' });
    return;
  }
  const community: FayidaKooCommunity = {
    id: makeId('fkcom'),
    name,
    slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${crypto.randomInt(10, 99)}`,
    category: (['School Alumni', 'Educators', 'Regional Hub', 'STEM & Research', 'Youth Civic'].includes(req.body?.category)
      ? req.body.category
      : 'Regional Hub') as FayidaKooCommunity['category'],
    privacy: req.body?.privacy === 'private' ? 'private' : 'public',
    description,
    adminAccountId: req.user!.sub,
    adminName: profile.displayName,
    memberAccountIds: [req.user!.sub],
    pendingRequestAccountIds: [],
    announcements: [],
    events: [],
    createdAt: new Date().toISOString().slice(0, 10),
  };
  fk.communities.unshift(community);
  if (!profile.joinedCommunityIds.includes(community.id)) {
    profile.joinedCommunityIds.push(community.id);
  }
  writeDb(db);
  res.status(201).json({ community });
});

fayidaKooRouter.post('/fayida-koo/communities/:id/join', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  const com = fk.communities.find((c) => c.id === req.params.id);
  if (!com) {
    res.status(404).json({ error: 'Community not found.' });
    return;
  }
  if (com.memberAccountIds.includes(req.user!.sub)) {
    res.json({ status: 'member', community: com });
    return;
  }
  if (com.privacy === 'private') {
    if (!com.pendingRequestAccountIds.includes(req.user!.sub)) {
      com.pendingRequestAccountIds.push(req.user!.sub);
    }
    writeDb(db);
    res.json({ status: 'pending_approval', community: com });
    return;
  }
  com.memberAccountIds.push(req.user!.sub);
  if (!profile.joinedCommunityIds.includes(com.id)) {
    profile.joinedCommunityIds.push(com.id);
  }
  writeDb(db);
  res.json({ status: 'member', community: com });
});

fayidaKooRouter.post('/fayida-koo/communities/:id/approve-member', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const com = fk.communities.find((c) => c.id === req.params.id);
  if (!com) {
    res.status(404).json({ error: 'Community not found.' });
    return;
  }
  const isAdmin = com.adminAccountId === req.user!.sub || req.user!.role === 'national_admin';
  if (!isAdmin) {
    res.status(403).json({ error: 'Only the community administrator may approve pending members.' });
    return;
  }
  const memberAccountId = sanitizeText(req.body?.accountId, 64);
  com.pendingRequestAccountIds = com.pendingRequestAccountIds.filter((id) => id !== memberAccountId);
  if (memberAccountId && !com.memberAccountIds.includes(memberAccountId)) {
    com.memberAccountIds.push(memberAccountId);
  }
  writeDb(db);
  res.json({ community: com });
});

fayidaKooRouter.post('/fayida-koo/communities/:id/announcements', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const com = fk.communities.find((c) => c.id === req.params.id);
  if (!com) {
    res.status(404).json({ error: 'Community not found.' });
    return;
  }
  if (!com.memberAccountIds.includes(req.user!.sub) && req.user!.role !== 'national_admin') {
    res.status(403).json({ error: 'Must be a community member to publish an announcement.' });
    return;
  }
  const title = sanitizeText(req.body?.title, 120);
  const body = sanitizeText(req.body?.body, 400);
  if (!title || !body) {
    res.status(400).json({ error: 'Announcement title and body are required.' });
    return;
  }
  com.announcements.unshift({
    id: makeId('fkann'),
    title,
    body,
    authorName: req.user!.name,
    createdAt: new Date().toISOString().slice(0, 10),
  });
  writeDb(db);
  res.status(201).json({ community: com });
});

// 6. Channels, Live Broadcast Toggle & Channel Polls
fayidaKooRouter.post('/fayida-koo/channels', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  const name = sanitizeText(req.body?.name, 120);
  const description = sanitizeText(req.body?.description, 320);
  if (!name || !description) {
    res.status(400).json({ error: 'Channel name and description are required.' });
    return;
  }
  const channel: FayidaKooChannel = {
    id: makeId('fkchn'),
    handle: `@${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 20)}`,
    name,
    category: (['Education', 'Civic Media', 'Technology', 'Agriculture', 'Youth & Culture'].includes(req.body?.category)
      ? req.body.category
      : 'Education') as FayidaKooChannel['category'],
    ownerAccountId: req.user!.sub,
    ownerName: profile.displayName,
    description,
    subscriberCount: 1,
    isLive: Boolean(req.body?.isLive),
    liveTopic: sanitizeText(req.body?.liveTopic, 140) || undefined,
    liveViewers: req.body?.isLive ? 1 : 0,
    videosCount: 0,
    playlists: [],
    polls: [],
    createdAt: new Date().toISOString().slice(0, 10),
  };
  fk.channels.unshift(channel);
  writeDb(db);
  res.status(201).json({ channel });
});

fayidaKooRouter.post('/fayida-koo/channels/:id/subscribe', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  const chn = fk.channels.find((c) => c.id === req.params.id);
  if (!chn) {
    res.status(404).json({ error: 'Channel not found.' });
    return;
  }
  const isSub = profile.subscribedChannelIds.includes(chn.id);
  if (isSub) {
    profile.subscribedChannelIds = profile.subscribedChannelIds.filter((id) => id !== chn.id);
    chn.subscriberCount = Math.max(0, chn.subscriberCount - 1);
  } else {
    profile.subscribedChannelIds.push(chn.id);
    chn.subscriberCount += 1;
  }
  writeDb(db);
  res.json({ subscribed: !isSub, channel: chn });
});

fayidaKooRouter.post('/fayida-koo/channels/:id/polls/:pollId/vote', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const chn = fk.channels.find((c) => c.id === req.params.id);
  const poll = chn?.polls.find((p) => p.id === req.params.pollId);
  if (!chn || !poll) {
    res.status(404).json({ error: 'Channel poll not found.' });
    return;
  }
  if (poll.votedAccountIds.includes(req.user!.sub)) {
    res.status(409).json({ error: 'You have already voted in this channel poll.' });
    return;
  }
  const opt = poll.options.find((o) => o.id === req.body?.optionId);
  if (!opt) {
    res.status(400).json({ error: 'Valid poll optionId is required.' });
    return;
  }
  opt.votes += 1;
  poll.votedAccountIds.push(req.user!.sub);
  writeDb(db);
  res.json({ poll, channel: chn });
});

// 7. Creator Studio Drafts & Publishing + Validated File Vault
fayidaKooRouter.post('/fayida-koo/studio/drafts', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const title = sanitizeText(req.body?.title, 140);
  const body = sanitizeText(req.body?.body, 1200);
  if (!title || !body) {
    res.status(400).json({ error: 'Draft title and body are required.' });
    return;
  }
  const draft: FayidaKooStudioDraft = {
    id: makeId('fkdrf'),
    authorAccountId: req.user!.sub,
    title,
    postType: (['text', 'video', 'short', 'file'].includes(req.body?.postType) ? req.body.postType : 'video') as FayidaKooStudioDraft['postType'],
    body,
    captionsText: sanitizeText(req.body?.captionsText, 500) || undefined,
    scheduledFor: sanitizeText(req.body?.scheduledFor, 32) || undefined,
    status: req.body?.scheduledFor ? 'scheduled' : 'draft',
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  fk.studioDrafts.unshift(draft);
  writeDb(db);
  res.status(201).json({ draft });
});

fayidaKooRouter.post('/fayida-koo/studio/publish/:id', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  const idx = fk.studioDrafts.findIndex((d) => d.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Creator Studio draft not found.' });
    return;
  }
  const draft = fk.studioDrafts[idx];
  if (draft.authorAccountId !== req.user!.sub && req.user!.role !== 'national_admin') {
    res.status(403).json({ error: 'Only the draft owner may publish this draft.' });
    return;
  }
  draft.status = 'published';
  draft.updatedAt = new Date().toISOString().slice(0, 10);
  const post: FayidaKooPost = {
    id: makeId('fkpost'),
    authorAccountId: req.user!.sub,
    authorName: profile.displayName,
    authorHandle: profile.handle,
    authorRole: req.user!.role,
    authorVerified: profile.verified,
    postType: draft.postType,
    mediaTitle: draft.title,
    content: draft.body,
    captionsText: draft.captionsText,
    hashtags: extractHashtags(draft.body),
    mentions: extractMentions(draft.body),
    visibility: 'public',
    likesCount: 0,
    likedBy: [],
    reactions: { like: 0, celebrate: 0, insightful: 0 },
    sharesCount: 0,
    comments: [],
    status: 'published',
    createdAt: new Date().toISOString(),
  };
  fk.posts.unshift(post);
  writeDb(db);
  res.json({ draft, post });
});

fayidaKooRouter.post('/fayida-koo/files', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const profile = ensureProfileForUser(fk, req.user!);
  const fileName = sanitizeText(req.body?.fileName, 160);
  const sizeKb = Number(req.body?.sizeKb);
  const downloadPermission = (
    ['public', 'members_only', 'private'].includes(req.body?.downloadPermission)
      ? req.body.downloadPermission
      : 'public'
  ) as FayidaKooFileAsset['downloadPermission'];

  if (!fileName) {
    res.status(400).json({ error: 'File name is required.' });
    return;
  }
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (!ALLOWED_FILE_EXTS.has(ext)) {
    res.status(400).json({
      error: `Blocked unsafe file extension (.${ext}). Allowed: PDF, DOCX, PPTX, XLSX, PNG, JPG, MP4, MP3.`,
    });
    return;
  }
  if (!Number.isFinite(sizeKb) || sizeKb <= 0 || sizeKb > MAX_FILE_SIZE_KB) {
    res.status(400).json({ error: `File size must be between 1 KB and ${MAX_FILE_SIZE_KB} KB (50 MB).` });
    return;
  }

  const asset: FayidaKooFileAsset = {
    id: makeId('fkfile'),
    ownerAccountId: req.user!.sub,
    ownerName: profile.displayName,
    fileName,
    fileExt: ext as FayidaKooFileAsset['fileExt'],
    mimeType: MIME_BY_EXT[ext],
    sizeKb: Math.round(sizeKb),
    downloadPermission,
    downloadsCount: 0,
    uploadedAt: new Date().toISOString().slice(0, 10),
  };
  fk.files.unshift(asset);
  writeDb(db);
  res.status(201).json({ file: asset });
});

fayidaKooRouter.post('/fayida-koo/files/:id/download', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const fk = ensureFayidaWorkspace(db);
  const file = fk.files.find((f) => f.id === req.params.id);
  if (!file) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  if (file.downloadPermission === 'private' && file.ownerAccountId !== req.user!.sub && req.user!.role !== 'national_admin') {
    res.status(403).json({ error: 'This file is set to private download permissions.' });
    return;
  }
  file.downloadsCount += 1;
  writeDb(db);
  res.json({ file });
});

// 8. FAYIDA KOO Admin Moderation Center (RBAC-Protected)
fayidaKooRouter.post(
  '/fayida-koo/admin/reports/:id/resolve',
  authenticate,
  allow('national_admin', 'regional_admin', 'director', 'school_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const fk = ensureFayidaWorkspace(db);
    const report = fk.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Moderation report not found.' });
      return;
    }
    const decision = req.body?.decision === 'content_removed' ? 'content_removed' : 'dismissed';
    report.status = decision;
    report.reviewedBy = req.user!.name;
    report.reviewedAt = new Date().toISOString();

    if (report.targetType === 'post') {
      const post = fk.posts.find((p) => p.id === report.targetId);
      if (post) {
        post.status = decision === 'content_removed' ? 'removed' : 'published';
      }
    }
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `fayida_koo.moderation_${decision}`,
      'fayida_koo_report',
      report.id,
      report.reason,
    );
    writeDb(db);
    res.json({ report });
  },
);

// 9. FAYIDA KOO Optional AI Writing / Captioning / Multilingual Helper
fayidaKooRouter.post('/fayida-koo/ai/assist', authenticate, async (req: AuthRequest, res) => {
  const mode = (['rewrite', 'translate_om', 'captions', 'summarize'].includes(req.body?.mode)
    ? req.body.mode
    : 'rewrite') as 'rewrite' | 'translate_om' | 'captions' | 'summarize';
  const promptText = sanitizeText(req.body?.text, 800);
  if (promptText.length < 4) {
    res.status(400).json({ error: 'Please supply text for FAYIDA KOO AI assistance.' });
    return;
  }

  let suggestion = '';
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const instruction =
        mode === 'translate_om'
          ? 'Translate clearly into natural Afaan Oromoo:'
          : mode === 'captions'
            ? 'Create concise timestamped video caption highlights for:'
            : mode === 'summarize'
              ? 'Summarize into 2 crisp educational sentences:'
              : 'Polish this community post with clear Ethiopian educational tone and 2 relevant hashtags:';
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `${instruction}\n\n${promptText}`,
      });
      suggestion = (response.text || '').trim();
    } catch {
      suggestion = '';
    }
  }

  if (!suggestion) {
    if (mode === 'translate_om') {
      suggestion = `[Afaan Oromoo Draft] ${promptText} — Qabiyyee barumsaa fi hawaasummaa FAYIDA KOO irratti qophaa'e.`;
    } else if (mode === 'captions') {
      suggestion = `00:00 Seensa · ${promptText.slice(0, 70)} | 01:30 Qabxii Ijoo fi Guduunfaa`;
    } else if (mode === 'summarize') {
      suggestion = `Summary: ${promptText.slice(0, 160)}${promptText.length > 160 ? '...' : ''}`;
    } else {
      suggestion = `${promptText} #FayidaKoo #EthiopiaSmartNation`;
    }
  }

  res.json({
    aiGenerated: true,
    disclosure: 'AI-assisted draft — please review before publishing.',
    mode,
    suggestion,
  });
});
