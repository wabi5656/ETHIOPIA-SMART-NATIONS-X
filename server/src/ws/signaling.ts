import type http from 'http';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { detectDeviceLabel, verifySessionToken, type SessionPayload } from '../auth.ts';
import { makeId, readDb, writeDb } from '../db.ts';
import type { CallXMessage } from '../../../src/types/uems.ts';

interface ConnectedPeer {
  ws: WebSocket;
  session: SessionPayload;
  deviceLabel: string;
  connectedAt: string;
}

const peersByAccount = new Map<string, Set<ConnectedPeer>>();

function isBlockedBetween(a: string, b: string): boolean {
  const db = readDb();
  return (db.callxSafety || []).some(
    (s) =>
      s.action === 'block' &&
      ((s.reporterAccountId === b && s.targetAccountId === a) ||
        (s.reporterAccountId === a && s.targetAccountId === b)),
  );
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function broadcastToAccount(accountId: string, payload: unknown) {
  const set = peersByAccount.get(accountId);
  if (!set) return;
  for (const peer of set) {
    sendJson(peer.ws, payload);
  }
}

export function broadcastSmartAttendanceEvent(schoolId: string, payload: unknown) {
  for (const set of peersByAccount.values()) {
    for (const peer of set) {
      if (!peer.session.schoolId || peer.session.schoolId === schoolId || peer.session.role === 'national_admin' || peer.session.role === 'regional_admin') {
        sendJson(peer.ws, payload);
      }
    }
  }
}

export function broadcastGlobalEvent(payload: unknown) {
  for (const set of peersByAccount.values()) {
    for (const peer of set) {
      sendJson(peer.ws, payload);
    }
  }
}

export function broadcastPresenceUpdate() {
  const online = getOnlineUsersSnapshot();
  const frame = {
    type: 'presence:update',
    onlineUsers: online,
    timestamp: new Date().toISOString(),
  };
  for (const set of peersByAccount.values()) {
    for (const peer of set) {
      sendJson(peer.ws, frame);
    }
  }
}

export function getOnlineUsersSnapshot(): Array<{
  accountId: string;
  userName: string;
  role: string;
  devices: number;
  connectedAt: string;
}> {
  const list: Array<{
    accountId: string;
    userName: string;
    role: string;
    devices: number;
    connectedAt: string;
  }> = [];
  for (const [accountId, set] of peersByAccount.entries()) {
    if (set.size === 0) continue;
    const first = Array.from(set)[0];
    list.push({
      accountId,
      userName: first.session.name,
      role: first.session.role,
      devices: set.size,
      connectedAt: first.connectedAt,
    });
  }
  return list;
}

export function attachWebSocketServer(httpServer: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url || '/';
    if (!rawUrl.startsWith('/ws')) {
      return;
    }

    let token = '';
    try {
      const parsed = new URL(rawUrl, 'http://localhost');
      token = parsed.searchParams.get('token') || '';
    } catch {
      token = '';
    }

    if (!token && typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.slice('Bearer '.length).trim();
    }

    const session = token ? verifySessionToken(token) : null;
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, session);
    });
  });

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage, session: SessionPayload) => {
    const peer: ConnectedPeer = {
      ws,
      session,
      deviceLabel: detectDeviceLabel(req.headers['user-agent']),
      connectedAt: new Date().toISOString(),
    };

    const existing = peersByAccount.get(session.sub) || new Set<ConnectedPeer>();
    existing.add(peer);
    peersByAccount.set(session.sub, existing);

    sendJson(ws, {
      type: 'ws:connected',
      accountId: session.sub,
      userName: session.name,
      role: session.role,
      onlineUsers: getOnlineUsersSnapshot(),
    });
    broadcastPresenceUpdate();

    ws.on('message', (raw: RawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'ping') {
        sendJson(ws, { type: 'pong', timestamp: new Date().toISOString() });
        return;
      }

      if (type === 'chat:send') {
        const toAccountId = typeof msg.toAccountId === 'string' ? msg.toAccountId.trim() : '';
        const groupId = typeof msg.groupId === 'string' ? msg.groupId.trim() : '';
        const content = typeof msg.content === 'string' ? msg.content.trim().slice(0, 1200) : '';
        const messageType = (
          ['text', 'audio_note', 'image_meta', 'document_meta'].includes(String(msg.messageType))
            ? msg.messageType
            : 'text'
        ) as CallXMessage['messageType'];
        const attachmentName =
          typeof msg.attachmentName === 'string' ? msg.attachmentName.trim().slice(0, 120) : undefined;
        const attachmentSizeKb =
          typeof msg.attachmentSizeKb === 'number' && Number.isFinite(msg.attachmentSizeKb)
            ? msg.attachmentSizeKb
            : undefined;

        if (!content || (!toAccountId && !groupId)) {
          sendJson(ws, { type: 'ws:error', code: 'ERR_VALIDATION', message: 'Message content and target required.' });
          return;
        }
        if (toAccountId && isBlockedBetween(session.sub, toAccountId)) {
          sendJson(ws, { type: 'ws:error', code: 'ERR_CALLX_BLOCKED', message: 'Recipient blocked communication.' });
          return;
        }

        const roomId = groupId
          ? `grp:${groupId}`
          : [session.sub, toAccountId].sort().join(':');

        const record: CallXMessage = {
          id: makeId('msg'),
          roomId,
          fromAccountId: session.sub,
          fromName: session.name,
          toAccountId: toAccountId || undefined,
          groupId: groupId || undefined,
          messageType,
          content,
          attachmentName,
          attachmentSizeKb,
          encryptedTransport: true,
          createdAt: new Date().toISOString(),
          readBy: [session.sub],
        };

        const db = readDb();
        db.callxMessages.push(record);
        if (db.callxMessages.length > 400) {
          db.callxMessages = db.callxMessages.slice(-400);
        }
        writeDb(db);

        const frame = { type: 'chat:message', message: record };
        broadcastToAccount(session.sub, frame);
        if (toAccountId && toAccountId !== session.sub) {
          broadcastToAccount(toAccountId, frame);
        } else if (groupId) {
          const grp = db.callxGroups.find((g) => g.id === groupId);
          for (const memberId of grp?.memberAccountIds || []) {
            if (memberId !== session.sub) {
              broadcastToAccount(memberId, frame);
            }
          }
        }
        return;
      }

      if (
        type === 'call:invite' ||
        type === 'call:offer' ||
        type === 'call:answer' ||
        type === 'call:ice' ||
        type === 'call:hangup'
      ) {
        const toAccountId = typeof msg.toAccountId === 'string' ? msg.toAccountId.trim() : '';
        const groupId = typeof msg.groupId === 'string' ? msg.groupId.trim() : '';
        if (toAccountId && isBlockedBetween(session.sub, toAccountId)) {
          sendJson(ws, { type: 'ws:error', code: 'ERR_CALLX_BLOCKED', message: 'Blocked by privacy policy.' });
          return;
        }
        const signalFrame = {
          type,
          fromAccountId: session.sub,
          fromName: session.name,
          callId: typeof msg.callId === 'string' ? msg.callId : undefined,
          callType: typeof msg.callType === 'string' ? msg.callType : 'voice',
          lowBandwidthMode: Boolean(msg.lowBandwidthMode),
          sdp: msg.sdp,
          candidate: msg.candidate,
          groupId: groupId || undefined,
          timestamp: new Date().toISOString(),
        };
        if (toAccountId) {
          broadcastToAccount(toAccountId, signalFrame);
        } else if (groupId) {
          const db = readDb();
          const grp = db.callxGroups.find((g) => g.id === groupId);
          for (const memberId of grp?.memberAccountIds || []) {
            if (memberId !== session.sub) {
              broadcastToAccount(memberId, signalFrame);
            }
          }
        }
        return;
      }

      if (type === 'conference:signal') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim().slice(0, 120) : '';
        const action = typeof msg.action === 'string' ? msg.action.trim().slice(0, 60) : '';
        const note = typeof msg.note === 'string' ? msg.note.trim().slice(0, 300) : undefined;
        if (!roomId || !action) return;
        broadcastGlobalEvent({
          type: 'conference:signal',
          roomId,
          action,
          note,
          fromAccountId: session.sub,
          fromName: session.name,
          fromRole: session.role,
          timestamp: new Date().toISOString(),
        });
      }
    });

    ws.on('close', () => {
      const set = peersByAccount.get(session.sub);
      if (set) {
        set.delete(peer);
        if (set.size === 0) {
          peersByAccount.delete(session.sub);
        }
      }
      broadcastPresenceUpdate();
    });
  });

  return wss;
}
