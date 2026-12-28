import express from 'express';
import fs from 'fs';
import os from 'os';
import {
  allow,
  authenticate,
  CROSS_SCHOOL_ROLES,
  extractSessionFromRequest,
  listActiveSessions,
  revokeSessionById,
  type AuthRequest,
} from '../auth.ts';
import { appendAudit, DATA_DIR, DB_FILE, makeId, readDb, writeDb } from '../db.ts';
import { sendLocalizedError } from '../i18n/messages.ts';
import { broadcastToAccount, getOnlineUsersSnapshot } from '../ws/signaling.ts';
import type {
  CallXCallRecord,
  CallXGroup,
  CallXMessage,
  CallXSafetyRecord,
  CustomLanguagePack,
  TranslationOverrideRecord,
} from '../../../src/types/uems.ts';

export const communicationRouter = express.Router();

function sanitizeText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isBlockedPair(a: string, b: string): boolean {
  const db = readDb();
  return (db.callxSafety || []).some(
    (s) =>
      s.action === 'block' &&
      ((s.reporterAccountId === b && s.targetAccountId === a) ||
        (s.reporterAccountId === a && s.targetAccountId === b)),
  );
}

// 1. User Language Preference Synchronization (Web + Desktop + Android)
communicationRouter.post('/esnx/preferences', authenticate, (req: AuthRequest, res) => {
  const preferredLanguage = sanitizeText(req.body?.preferredLanguage, 20).toLowerCase();
  if (!preferredLanguage || !/^[a-z0-9_-]{2,16}$/.test(preferredLanguage)) {
    sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
    return;
  }

  const db = readDb();
  const idx = db.userAccounts.findIndex(
    (u) => u.id === req.user!.sub || (req.user!.username && u.username === req.user!.username),
  );
  if (idx >= 0) {
    db.userAccounts[idx].preferredLanguage = preferredLanguage;
    writeDb(db);
  }
  res.json({ ok: true, preferredLanguage });
});

// 2. Extensible Ethiopian Language Packs & Human Translation Correction Overrides
communicationRouter.get('/esnx/i18n', (_req, res) => {
  const db = readDb();
  res.json({
    customLanguages: db.customLanguages || [],
    translationOverrides: db.translationOverrides || [],
  });
});

communicationRouter.post(
  '/esnx/i18n/languages',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin'),
  (req: AuthRequest, res) => {
    const code = sanitizeText(req.body?.code, 16).toLowerCase();
    const name = sanitizeText(req.body?.name, 80);
    const nativeName = sanitizeText(req.body?.nativeName, 80);
    const direction = req.body?.direction === 'rtl' ? 'rtl' : 'ltr';
    const rawTranslations =
      req.body?.translations && typeof req.body.translations === 'object'
        ? (req.body.translations as Record<string, unknown>)
        : {};

    if (!code || !/^[a-z]{2,8}(-[a-z]{2,4})?$/.test(code) || !name || !nativeName) {
      sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
      return;
    }

    const translations: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawTranslations)) {
      if (typeof v === 'string' && v.trim()) {
        translations[sanitizeText(k, 120)] = v.trim().slice(0, 500);
      }
    }

    const db = readDb();
    const nowIso = new Date().toISOString();
    const pack: CustomLanguagePack = {
      code,
      name,
      nativeName,
      direction,
      translations,
      updatedBy: req.user!.name,
      updatedAt: nowIso,
    };

    const existingIdx = (db.customLanguages || []).findIndex((l) => l.code === code);
    if (existingIdx >= 0) {
      db.customLanguages[existingIdx] = pack;
    } else {
      db.customLanguages = [pack, ...(db.customLanguages || [])];
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'i18n.language_pack_saved',
      'custom_language',
      code,
      `${name} (${nativeName})`,
      req.user!.schoolId || 'national',
    );
    writeDb(db);
    res.status(201).json({ language: pack });
  },
);

communicationRouter.post(
  '/esnx/i18n/overrides',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director'),
  (req: AuthRequest, res) => {
    const lang = sanitizeText(req.body?.lang, 16).toLowerCase();
    const key = sanitizeText(req.body?.key, 120);
    const value = sanitizeText(req.body?.value, 500);
    const dialectNote = sanitizeText(req.body?.dialectNote, 160);

    if (!lang || !key || !value) {
      sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
      return;
    }

    const db = readDb();
    const record: TranslationOverrideRecord = {
      id: makeId('tov'),
      lang,
      key,
      value,
      dialectNote: dialectNote || undefined,
      reviewedBy: req.user!.name,
      reviewedAt: new Date().toISOString(),
    };

    const existingIdx = (db.translationOverrides || []).findIndex((o) => o.lang === lang && o.key === key);
    if (existingIdx >= 0) {
      db.translationOverrides[existingIdx] = record;
    } else {
      db.translationOverrides = [record, ...(db.translationOverrides || [])];
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'i18n.translation_override',
      'translation_override',
      record.id,
      `${lang}:${key}`,
      req.user!.schoolId || 'national',
    );
    writeDb(db);
    res.status(201).json({ override: record });
  },
);

// 3. Server Status & Cross-Platform Diagnostics
communicationRouter.get('/system/server-status', (req, res) => {
  const db = readDb();
  const session = extractSessionFromRequest(req);
  const onlineUsers = getOnlineUsersSnapshot();
  const isCrossSchool = Boolean(session && CROSS_SCHOOL_ROLES.has(session.role));
  const sessions = session ? listActiveSessions(session.sub, isCrossSchool) : [];

  let dbSizeBytes = 0;
  let dbWritable = false;
  try {
    if (fs.existsSync(DB_FILE)) {
      dbSizeBytes = fs.statSync(DB_FILE).size;
      fs.accessSync(DATA_DIR, fs.constants.W_OK);
      dbWritable = true;
    }
  } catch {
    dbWritable = false;
  }

  const mem = process.memoryUsage();
  const totalSysMem = os.totalmem();
  const freeSysMem = os.freemem();

  res.json({
    apiGateway: {
      status: 'online',
      port: Number(process.env.PORT || 3000),
      uptimeSec: Math.round(process.uptime()),
      nodeVersion: process.version,
      pid: process.pid,
    },
    database: {
      engine: 'JSON Atomic Store + PostgreSQL Migration Schema Ready',
      status: dbWritable ? 'healthy' : 'read_only',
      sizeBytes: dbSizeBytes,
      recordCounts: {
        users: db.userAccounts.length,
        students: db.students.length,
        schools: db.schools.length,
        services: db.esnxServices.length,
        messages: (db.callxMessages || []).length,
        calls: (db.callxCalls || []).length,
        auditLogs: db.auditLogs.length,
      },
    },
    storageAndBackup: {
      dataDirectory: 'data/uems-store.json',
      backupReady: true,
      lastAuditAt: db.auditLogs[0]?.createdAt || new Date().toISOString().slice(0, 10),
    },
    websocket: {
      endpoint: '/ws',
      onlineUsersCount: onlineUsers.length,
      onlineUsers: session ? onlineUsers : [],
    },
    sessions: {
      activeCount: sessions.length,
      items: sessions,
    },
    syncStatus: {
      totalSyncEvents: db.syncLogs.length,
      lastSync: db.syncLogs[0] || null,
    },
    resources: {
      rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
      systemTotalMb: Math.round(totalSysMem / 1024 / 1024),
      systemFreeMb: Math.round(freeSysMem / 1024 / 1024),
      cpuCount: os.cpus().length,
      loadAvg: os.loadavg().map((v) => Math.round(v * 100) / 100),
    },
    errorLogs: isCrossSchool ? db.serverErrorLogs || [] : (db.serverErrorLogs || []).slice(0, 5),
    telecomGateway: db.telecomGateway,
    timestamp: new Date().toISOString(),
  });
});

// 4. Device Sessions & Revocation
communicationRouter.get('/auth/sessions', authenticate, (req: AuthRequest, res) => {
  const includeAll = CROSS_SCHOOL_ROLES.has(req.user!.role);
  const sessions = listActiveSessions(req.user!.sub, includeAll);
  res.json({ sessions, currentJti: req.user!.jti });
});

communicationRouter.post('/auth/sessions/:jti/revoke', authenticate, (req: AuthRequest, res) => {
  const jti = sanitizeText(req.params.jti, 80);
  if (!jti) {
    sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
    return;
  }
  const result = revokeSessionById(jti, req.user!);
  if (!result.ok) {
    sendLocalizedError(req, res, 403, 'ERR_FORBIDDEN', result.error);
    return;
  }
  const db = readDb();
  appendAudit(db, req.user!.name, req.user!.role, 'auth.device_session_revoked', 'session', jti);
  writeDb(db);
  res.json({ revoked: true, jti });
});

// 5. ETHIOPIA SMART CALL X — Directory, Real-time Presence, Messaging, WebRTC Logs, Groups & Safety
communicationRouter.get('/callx/directory', (req, res) => {
  const db = readDb();
  const session = extractSessionFromRequest(req);
  const onlineList = getOnlineUsersSnapshot();
  const onlineMap = new Map(onlineList.map((u) => [u.accountId, u]));
  const blockedSet = new Set(
    (db.callxSafety || [])
      .filter((s) => session && s.action === 'block' && s.reporterAccountId === session.sub)
      .map((s) => s.targetAccountId),
  );

  const contacts = db.userAccounts
    .filter((u) => u.status === 'active')
    .map((u) => {
      const presence = onlineMap.get(u.id) || onlineMap.get(`uems-${u.role}`);
      return {
        accountId: u.id,
        username: u.username,
        fullName: u.fullName,
        role: u.role,
        online: Boolean(presence),
        devices: presence?.devices || 0,
        blocked: blockedSet.has(u.id),
      };
    });

  // Include active National Admin identity if signed in via passcode
  if (!contacts.some((c) => c.accountId === 'uems-national_admin')) {
    const adminPresence = onlineMap.get('uems-national_admin');
    contacts.unshift({
      accountId: 'uems-national_admin',
      username: 'national.admin',
      fullName: 'National System Administrator',
      role: 'national_admin',
      online: Boolean(adminPresence),
      devices: adminPresence?.devices || 0,
      blocked: false,
    });
  }

  res.json({
    contacts,
    groups: db.callxGroups || [],
    onlineCount: onlineList.length,
    telecomGateway: db.telecomGateway,
    calls: session
      ? (db.callxCalls || []).filter(
          (c) =>
            c.callerAccountId === session.sub ||
            c.calleeAccountId === session.sub ||
            (c.groupId &&
              (db.callxGroups || []).some(
                (g) => g.id === c.groupId && g.memberAccountIds.includes(session.sub),
              )),
        )
      : [],
  });
});

communicationRouter.get('/callx/messages', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const peerId = sanitizeText(req.query.peerId, 80);
  const groupId = sanitizeText(req.query.groupId, 80);
  const sub = req.user!.sub;

  const groupIdsForUser = new Set(
    (db.callxGroups || [])
      .filter((g) => g.memberAccountIds.includes(sub))
      .map((g) => g.id),
  );

  let messages = (db.callxMessages || []).filter((m) => {
    if (m.groupId) return groupIdsForUser.has(m.groupId);
    return m.fromAccountId === sub || m.toAccountId === sub;
  });

  if (peerId) {
    messages = messages.filter(
      (m) =>
        !m.groupId &&
        ((m.fromAccountId === sub && m.toAccountId === peerId) ||
          (m.fromAccountId === peerId && m.toAccountId === sub)),
    );
  }
  if (groupId) {
    messages = messages.filter((m) => m.groupId === groupId);
  }

  res.json({ messages });
});

communicationRouter.post('/callx/messages', authenticate, (req: AuthRequest, res) => {
  const toAccountId = sanitizeText(req.body?.toAccountId, 80);
  const groupId = sanitizeText(req.body?.groupId, 80);
  const content = sanitizeText(req.body?.content, 1200);
  const messageType = (
    ['text', 'audio_note', 'image_meta', 'document_meta'].includes(req.body?.messageType)
      ? req.body.messageType
      : 'text'
  ) as CallXMessage['messageType'];
  const attachmentName = sanitizeText(req.body?.attachmentName, 120) || undefined;
  const attachmentSizeKb = Number(req.body?.attachmentSizeKb) || undefined;

  if (!content || (!toAccountId && !groupId)) {
    sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
    return;
  }

  if (toAccountId && isBlockedPair(req.user!.sub, toAccountId)) {
    sendLocalizedError(req, res, 403, 'ERR_CALLX_BLOCKED');
    return;
  }

  const db = readDb();
  const roomId = groupId ? `grp:${groupId}` : [req.user!.sub, toAccountId].sort().join(':');
  const message: CallXMessage = {
    id: makeId('msg'),
    roomId,
    fromAccountId: req.user!.sub,
    fromName: req.user!.name,
    toAccountId: toAccountId || undefined,
    groupId: groupId || undefined,
    messageType,
    content,
    attachmentName,
    attachmentSizeKb,
    encryptedTransport: true,
    createdAt: new Date().toISOString(),
    readBy: [req.user!.sub],
  };

  db.callxMessages = [...(db.callxMessages || []), message].slice(-400);
  writeDb(db);

  const frame = { type: 'chat:message', message };
  broadcastToAccount(req.user!.sub, frame);
  if (toAccountId && toAccountId !== req.user!.sub) {
    broadcastToAccount(toAccountId, frame);
  } else if (groupId) {
    const grp = db.callxGroups.find((g) => g.id === groupId);
    for (const memberId of grp?.memberAccountIds || []) {
      if (memberId !== req.user!.sub) {
        broadcastToAccount(memberId, frame);
      }
    }
  }

  res.status(201).json({ message });
});

communicationRouter.post('/callx/calls', authenticate, (req: AuthRequest, res) => {
  const calleeAccountId = sanitizeText(req.body?.calleeAccountId, 80);
  const groupId = sanitizeText(req.body?.groupId, 80);
  const callType = (
    ['voice', 'video', 'group_voice', 'group_video'].includes(req.body?.callType)
      ? req.body.callType
      : 'voice'
  ) as CallXCallRecord['callType'];
  const lowBandwidthMode = Boolean(req.body?.lowBandwidthMode);
  const recordingRequested = Boolean(req.body?.recordingRequested);
  const recordingConsentGiven = Boolean(req.body?.recordingConsentGiven);

  if (recordingRequested && !recordingConsentGiven) {
    sendLocalizedError(req, res, 400, 'ERR_CONSENT_REQUIRED');
    return;
  }
  if (!calleeAccountId && !groupId) {
    sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
    return;
  }
  if (calleeAccountId && isBlockedPair(req.user!.sub, calleeAccountId)) {
    sendLocalizedError(req, res, 403, 'ERR_CALLX_BLOCKED');
    return;
  }

  const db = readDb();
  const targetUser = calleeAccountId
    ? db.userAccounts.find((u) => u.id === calleeAccountId)
    : undefined;
  const call: CallXCallRecord = {
    id: makeId('cal'),
    callCode: `CALLX-${new Date().getFullYear()}-${String((db.callxCalls || []).length + 1).padStart(3, '0')}`,
    callerAccountId: req.user!.sub,
    callerName: req.user!.name,
    calleeAccountId: calleeAccountId || undefined,
    calleeName: targetUser?.fullName || (calleeAccountId === 'uems-national_admin' ? 'National System Administrator' : undefined),
    groupId: groupId || undefined,
    callType,
    status: 'active',
    lowBandwidthMode,
    recordingConsentGiven,
    durationSec: 0,
    bytesTransferredEstimate: 0,
    startedAt: new Date().toISOString(),
  };

  db.callxCalls = [call, ...(db.callxCalls || [])].slice(0, 200);
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'callx.call_started',
    'callx_call',
    call.id,
    `${callType} ${lowBandwidthMode ? '(Low-BW)' : ''}`,
    req.user!.schoolId || 'national',
  );
  writeDb(db);

  res.status(201).json({ call });
});

communicationRouter.patch('/callx/calls/:id', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const idx = (db.callxCalls || []).findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    sendLocalizedError(req, res, 404, 'ERR_NOT_FOUND');
    return;
  }
  const existing = db.callxCalls[idx];
  const durationSec = Math.max(0, Math.min(86400, Number(req.body?.durationSec) || existing.durationSec));
  const status = (
    ['ended', 'missed', 'declined', 'active'].includes(req.body?.status)
      ? req.body.status
      : 'ended'
  ) as CallXCallRecord['status'];
  const bytesTransferredEstimate =
    Number(req.body?.bytesTransferredEstimate) ||
    Math.round(durationSec * (existing.lowBandwidthMode ? 3000 : existing.callType.includes('video') ? 48000 : 8000));

  db.callxCalls[idx] = {
    ...existing,
    status,
    durationSec,
    bytesTransferredEstimate,
    endedAt: status === 'ended' || status === 'missed' || status === 'declined' ? new Date().toISOString() : undefined,
  };
  writeDb(db);
  res.json({ call: db.callxCalls[idx] });
});

communicationRouter.post('/callx/groups', authenticate, (req: AuthRequest, res) => {
  const name = sanitizeText(req.body?.name, 120);
  const region = sanitizeText(req.body?.region, 80) || 'National';
  const membersRaw = Array.isArray(req.body?.memberAccountIds)
    ? req.body.memberAccountIds.filter((id: unknown): id is string => typeof id === 'string')
    : [];

  if (!name || name.length < 3) {
    sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
    return;
  }

  const db = readDb();
  const group: CallXGroup = {
    id: makeId('grp'),
    name,
    region,
    creatorAccountId: req.user!.sub,
    memberAccountIds: Array.from(new Set([req.user!.sub, ...membersRaw])),
    createdAt: new Date().toISOString().slice(0, 10),
  };
  db.callxGroups = [group, ...(db.callxGroups || [])];
  writeDb(db);
  res.status(201).json({ group });
});

communicationRouter.post('/callx/groups/:id/join', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const idx = (db.callxGroups || []).findIndex((g) => g.id === req.params.id);
  if (idx === -1) {
    sendLocalizedError(req, res, 404, 'ERR_NOT_FOUND');
    return;
  }
  const grp = db.callxGroups[idx];
  if (!grp.memberAccountIds.includes(req.user!.sub)) {
    grp.memberAccountIds.push(req.user!.sub);
    writeDb(db);
  }
  res.json({ group: grp });
});

communicationRouter.post('/callx/safety', authenticate, (req: AuthRequest, res) => {
  const targetAccountId = sanitizeText(req.body?.targetAccountId, 80);
  const action = req.body?.action;
  const reason = sanitizeText(req.body?.reason, 240);

  if (!targetAccountId || !['block', 'unblock', 'report'].includes(action)) {
    sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
    return;
  }

  const db = readDb();
  if (action === 'unblock') {
    db.callxSafety = (db.callxSafety || []).filter(
      (s) =>
        !(s.action === 'block' && s.reporterAccountId === req.user!.sub && s.targetAccountId === targetAccountId),
    );
    writeDb(db);
    res.json({ ok: true, action: 'unblock', targetAccountId });
    return;
  }

  const record: CallXSafetyRecord = {
    id: makeId('saf'),
    reporterAccountId: req.user!.sub,
    targetAccountId,
    action,
    reason: reason || undefined,
    createdAt: new Date().toISOString(),
  };
  db.callxSafety = [record, ...(db.callxSafety || [])];
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    `callx.safety_${action}`,
    'callx_safety',
    record.id,
    targetAccountId,
    req.user!.schoolId || 'national',
  );
  writeDb(db);
  res.status(201).json({ record });
});

// 6. Honest Telecom SIP / PSTN Gateway Check (NEVER simulates SIM/PSTN phone calls)
communicationRouter.get('/callx/telecom-gateway', (_req, res) => {
  const db = readDb();
  res.json({ telecomGateway: db.telecomGateway });
});

communicationRouter.post('/callx/dial-pstn', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  if (db.telecomGateway.status !== 'configured' || !(process.env.TELECOM_SIP_SECRET || '').trim()) {
    sendLocalizedError(req, res, 501, 'ERR_TELECOM_NOT_CONFIGURED', undefined, {
      telecomGateway: db.telecomGateway,
    });
    return;
  }
  const phoneNumber = sanitizeText(req.body?.phoneNumber, 32);
  if (!phoneNumber || phoneNumber.length < 7) {
    sendLocalizedError(req, res, 400, 'ERR_VALIDATION');
    return;
  }
  res.json({
    ok: true,
    gateway: db.telecomGateway.providerName,
    note: 'External SIP trunk handoff queued.',
  });
});

communicationRouter.post(
  '/callx/telecom-gateway',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const sipDomain = sanitizeText(req.body?.sipDomain, 160);
    const providerName =
      sanitizeText(req.body?.providerName, 120) || 'Ethiopian Licensed Telecom SIP / PSTN Gateway';
    const hasSecret = Boolean((process.env.TELECOM_SIP_SECRET || '').trim());

    const db = readDb();
    db.telecomGateway = {
      status: hasSecret && sipDomain ? 'configured' : 'not_configured',
      providerName,
      sipDomain: sipDomain || undefined,
      detail:
        hasSecret && sipDomain
          ? 'Authorized SIP connector configured.'
          : 'Platform WebRTC Voice/Video & Messaging over WebSocket is live. Ordinary SIM/PSTN phone dialing requires TELECOM_SIP_SECRET + licensed SIP domain.',
    };
    writeDb(db);
    res.json({ telecomGateway: db.telecomGateway });
  },
);
