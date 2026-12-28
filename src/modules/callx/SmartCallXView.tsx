import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  FileText,
  Globe2,
  Hand,
  Home,
  Lock,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneCall,
  PhoneOff,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  UserCheck,
  Users,
  Video,
  VideoOff,
  Wifi,
} from 'lucide-react';
import { GlobalConferencesPanel } from './GlobalConferencesPanel.tsx';
import type {
  AuthState,
  CallXCallRecord,
  CallXGroup,
  CallXMessage,
  DeviceSessionInfo,
  NotificationItem,
  TelecomGatewayConfig,
  UserRole,
} from '../../types/uems.ts';

type CallXScreen =
  | 'home'
  | 'contacts'
  | 'recent'
  | 'dialpad'
  | 'voice'
  | 'video'
  | 'messages'
  | 'groups'
  | 'conferences'
  | 'notifications'
  | 'settings'
  | 'data'
  | 'privacy';

interface CallXDirectoryContact {
  accountId: string;
  username: string;
  fullName: string;
  role: UserRole;
  online: boolean;
  devices: number;
  blocked: boolean;
}

interface SmartCallXViewProps {
  auth: AuthState;
  token: string | null;
  notifications: NotificationItem[];
  callxMessages: CallXMessage[];
  callxCalls: CallXCallRecord[];
  callxGroups: CallXGroup[];
  telecomGateway?: TelecomGatewayConfig;
  onRefresh: () => void;
  onRequestAuth: () => void;
}

export const SmartCallXView: React.FC<SmartCallXViewProps> = ({
  auth,
  token,
  notifications,
  callxMessages: initialMessages,
  callxCalls: initialCalls,
  callxGroups: initialGroups,
  telecomGateway: initialGateway,
  onRefresh,
  onRequestAuth,
}) => {
  const { t, i18n } = useTranslation();
  const [screen, setScreen] = useState<CallXScreen>('home');
  const [contacts, setContacts] = useState<CallXDirectoryContact[]>([]);
  const [messages, setMessages] = useState<CallXMessage[]>(initialMessages);
  const [calls, setCalls] = useState<CallXCallRecord[]>(initialCalls);
  const [groups, setGroups] = useState<CallXGroup[]>(initialGroups);
  const [gateway, setGateway] = useState<TelecomGatewayConfig | undefined>(initialGateway);
  const [sessions, setSessions] = useState<DeviceSessionInfo[]>([]);
  const [currentJti, setCurrentJti] = useState<string>('');

  const [wsConnected, setWsConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(0);

  // Messaging state
  const [selectedPeerId, setSelectedPeerId] = useState<string>('');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(initialGroups[0]?.id || 'grp-001');
  const [draftMessage, setDraftMessage] = useState('');
  const [messageType, setMessageType] = useState<CallXMessage['messageType']>('text');

  // Dial pad state
  const [dialInput, setDialInput] = useState('');
  const [dialFeedback, setDialFeedback] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  // Call & WebRTC state
  const [activeCall, setActiveCall] = useState<CallXCallRecord | null>(null);
  const [incomingInvite, setIncomingInvite] = useState<{
    fromAccountId: string;
    fromName: string;
    callType: 'voice' | 'video';
    sdp?: RTCSessionDescriptionInit;
  } | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [callElapsedSec, setCallElapsedSec] = useState(0);
  const [liveBytesEstimate, setLiveBytesEstimate] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);

  // Settings & Privacy toggles
  const [lowBandwidthMode, setLowBandwidthMode] = useState(true);
  const [wifiOnlyCalls, setWifiOnlyCalls] = useState(false);
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [recordingConsentGiven, setRecordingConsentGiven] = useState(false);

  // Group creation
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupRegion, setNewGroupRegion] = useState('Oromia');

  // Status banner & Offline Outbox
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [simulateOfflineChat, setSimulateOfflineChat] = useState(false);
  const [offlineOutbox, setOfflineOutbox] = useState<
    Array<{
      clientTempId: string;
      toAccountId?: string;
      groupId?: string;
      content: string;
      messageType: CallXMessage['messageType'];
      status: 'pending' | 'sent' | 'delivered';
      createdAt: string;
    }>
  >(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem('esnx_callx_outbox_v1') : null;
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('esnx_callx_outbox_v1', JSON.stringify(offlineOutbox));
      }
    } catch {
      // ignore storage limits
    }
  }, [offlineOutbox]);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setMessages(initialMessages);
  }, [initialMessages]);

  useEffect(() => {
    setCalls(initialCalls);
  }, [initialCalls]);

  useEffect(() => {
    setGroups(initialGroups);
  }, [initialGroups]);

  const loadDirectory = useCallback(async () => {
    try {
      const headers: Record<string, string> = { 'Accept-Language': i18n.language || 'om' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/callx/directory', { headers });
      if (res.ok) {
        const data = (await res.json()) as {
          contacts: CallXDirectoryContact[];
          groups: CallXGroup[];
          onlineCount: number;
          telecomGateway?: TelecomGatewayConfig;
          calls?: CallXCallRecord[];
        };
        setContacts(data.contacts || []);
        setGroups(data.groups || []);
        setOnlineCount(data.onlineCount || 0);
        if (data.telecomGateway) setGateway(data.telecomGateway);
        if (data.calls) setCalls(data.calls);
      }
      if (token) {
        const msgRes = await fetch('/api/callx/messages', { headers });
        if (msgRes.ok) {
          const msgData = (await msgRes.json()) as { messages: CallXMessage[] };
          setMessages(msgData.messages || []);
        }
        const sessRes = await fetch('/api/auth/sessions', { headers });
        if (sessRes.ok) {
          const sessData = (await sessRes.json()) as { sessions: DeviceSessionInfo[]; currentJti?: string };
          setSessions(sessData.sessions || []);
          setCurrentJti(sessData.currentJti || '');
        }
      }
    } catch {
      // Offline / transient network tolerance
    }
  }, [token, i18n.language]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const stopMediaAndPeer = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  }, []);

  const setupPeerConnection = useCallback(
    async (targetAccountId: string, withVideo: boolean) => {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pcRef.current = pc;

      pc.onicecandidate = (ev) => {
        if (ev.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'call:ice',
              toAccountId: targetAccountId,
              candidate: ev.candidate,
            }),
          );
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (!stream) return;
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = stream;
        if (remoteAudioRef.current) remoteAudioRef.current.srcObject = stream;
      };

      try {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: withVideo && !lowBandwidthMode ? { width: 640, height: 360, frameRate: 18 } : false,
          });
          localStreamRef.current = stream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
          stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        }
      } catch {
        // Environment without camera/mic hardware still maintains signaling + UI controls
      }

      return pc;
    },
    [lowBandwidthMode],
  );

  // Authenticated WebSocket Connection on /ws
  useEffect(() => {
    if (!auth.authenticated || !token) {
      setWsConnected(false);
      return;
    }

    let closedIntentionally = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${proto}://${window.location.host}/ws?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = async (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (payload.type === 'ws:connected' || payload.type === 'presence:update') {
            const online = Array.isArray(payload.onlineUsers) ? payload.onlineUsers : [];
            setOnlineCount(online.length);
            void loadDirectory();
          } else if (payload.type === 'chat:message' && payload.message) {
            const incoming = payload.message as CallXMessage;
            setMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
            );
          } else if (payload.type === 'call:offer' && payload.sdp) {
            setIncomingInvite({
              fromAccountId: String(payload.fromAccountId || ''),
              fromName: String(payload.fromName || 'Caller'),
              callType: payload.callType === 'video' ? 'video' : 'voice',
              sdp: payload.sdp as RTCSessionDescriptionInit,
            });
          } else if (payload.type === 'call:answer' && payload.sdp && pcRef.current) {
            await pcRef.current.setRemoteDescription(
              new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit),
            );
          } else if (payload.type === 'call:ice' && payload.candidate && pcRef.current) {
            await pcRef.current.addIceCandidate(
              new RTCIceCandidate(payload.candidate as RTCIceCandidateInit),
            );
          } else if (payload.type === 'call:hangup') {
            stopMediaAndPeer();
            setActiveCall(null);
            setIncomingInvite(null);
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedIntentionally && autoReconnect) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      };
    };

    connect();

    return () => {
      closedIntentionally = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [auth.authenticated, token, autoReconnect, loadDirectory, stopMediaAndPeer]);

  // Live Call Timer & WebRTC getStats estimate
  useEffect(() => {
    if (!activeCall) {
      setCallElapsedSec(0);
      setLiveBytesEstimate(0);
      return;
    }
    const timer = window.setInterval(async () => {
      setCallElapsedSec((s) => s + 1);
      if (pcRef.current) {
        try {
          const stats = await pcRef.current.getStats();
          let bytes = 0;
          stats.forEach((report) => {
            if (report.type === 'outbound-rtp' || report.type === 'inbound-rtp') {
              const r = report as { bytesSent?: number; bytesReceived?: number };
              bytes += (r.bytesSent || 0) + (r.bytesReceived || 0);
            }
          });
          if (bytes > 0) {
            setLiveBytesEstimate(bytes);
            return;
          }
        } catch {
          // Fallback estimate
        }
      }
      const perSec = activeCall.lowBandwidthMode
        ? 3000
        : activeCall.callType.includes('video')
          ? 42000
          : 8000;
      setLiveBytesEstimate((b) => b + perSec);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [activeCall]);

  const startCall = async (
    targetAccountId: string | undefined,
    callType: CallXCallRecord['callType'],
    groupId?: string,
  ) => {
    if (!token) {
      onRequestAuth();
      return;
    }
    setCallError(null);
    const isVideo = callType.includes('video');
    setScreen(isVideo ? 'video' : 'voice');

    try {
      const res = await fetch('/api/callx/calls', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Accept-Language': i18n.language || 'om',
        },
        body: JSON.stringify({
          calleeAccountId: targetAccountId,
          groupId,
          callType,
          lowBandwidthMode,
          recordingConsentGiven,
        }),
      });
      const data = (await res.json()) as { call?: CallXCallRecord; error?: string };
      if (!res.ok || !data.call) {
        setCallError(data.error || t('common.error'));
        return;
      }
      setActiveCall(data.call);

      if (targetAccountId) {
        const pc = await setupPeerConnection(targetAccountId, isVideo);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'call:offer',
              toAccountId: targetAccountId,
              callId: data.call.id,
              callType,
              lowBandwidthMode,
              sdp: offer,
            }),
          );
        }
      }
      void loadDirectory();
    } catch {
      setCallError(t('common.networkError'));
    }
  };

  const acceptIncomingCall = async () => {
    if (!incomingInvite || !token) return;
    const isVideo = incomingInvite.callType === 'video' && !lowBandwidthMode;
    setScreen(isVideo ? 'video' : 'voice');
    try {
      const pc = await setupPeerConnection(incomingInvite.fromAccountId, isVideo);
      if (incomingInvite.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(incomingInvite.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'call:answer',
              toAccountId: incomingInvite.fromAccountId,
              sdp: answer,
            }),
          );
        }
      }
      setActiveCall({
        id: `live-${Date.now()}`,
        callCode: 'CALLX-LIVE',
        callerAccountId: incomingInvite.fromAccountId,
        callerName: incomingInvite.fromName,
        calleeAccountId: auth.userId,
        calleeName: auth.userName,
        callType: incomingInvite.callType,
        status: 'active',
        lowBandwidthMode,
        recordingConsentGiven,
        durationSec: 0,
        bytesTransferredEstimate: 0,
        startedAt: new Date().toISOString(),
      });
      setIncomingInvite(null);
    } catch {
      setIncomingInvite(null);
    }
  };

  const hangupCall = async () => {
    if (activeCall && token) {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'call:hangup',
            toAccountId: activeCall.calleeAccountId || activeCall.callerAccountId,
            groupId: activeCall.groupId,
          }),
        );
      }
      if (!activeCall.id.startsWith('live-')) {
        await fetch(`/api/callx/calls/${activeCall.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status: 'ended',
            durationSec: callElapsedSec,
            bytesTransferredEstimate: liveBytesEstimate,
          }),
        }).catch(() => undefined);
      }
    }
    stopMediaAndPeer();
    setActiveCall(null);
    void loadDirectory();
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const toggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((tr) => {
      tr.enabled = !next;
    });
  };

  const syncOfflineOutbox = useCallback(async () => {
    if (!token || simulateOfflineChat) return;
    const pendingItems = offlineOutbox.filter((o) => o.status === 'pending' || o.status === 'sent');
    if (pendingItems.length === 0) return;
    try {
      setOfflineOutbox((prev) =>
        prev.map((item) => (item.status === 'pending' ? { ...item, status: 'sent' } : item)),
      );
      const res = await fetch('/api/v1/communication/messages/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: pendingItems.map((p) => ({
            clientTempId: p.clientTempId,
            toAccountId: p.toAccountId,
            groupId: p.groupId,
            content: p.content,
          })),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          synced?: Array<{ clientTempId: string; id: string; deliveryStatus: 'delivered' }>;
        };
        const syncedIds = new Set((data.synced || []).map((s) => s.clientTempId));
        setOfflineOutbox((prev) =>
          prev.map((item) =>
            syncedIds.has(item.clientTempId) ? { ...item, status: 'delivered' } : item,
          ),
        );
        void loadDirectory();
      }
    } catch {
      // Keep pending in outbox for retry
    }
  }, [token, simulateOfflineChat, offlineOutbox, loadDirectory]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    const content = draftMessage.trim();
    if (!content) return;
    if (!selectedPeerId && !selectedGroupId) return;

    const isOfflineNow =
      simulateOfflineChat || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (isOfflineNow) {
      const queued = {
        clientTempId: `out-${Date.now()}`,
        toAccountId: selectedPeerId || undefined,
        groupId: selectedPeerId ? undefined : selectedGroupId,
        content,
        messageType,
        status: 'pending' as const,
        createdAt: new Date().toISOString(),
      };
      setOfflineOutbox((prev) => [...prev, queued]);
      setDraftMessage('');
      setStatusBanner(`${t('callX.statusPending')}: ${content}`);
      return;
    }

    try {
      const res = await fetch('/api/callx/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Accept-Language': i18n.language || 'om',
        },
        body: JSON.stringify({
          toAccountId: selectedPeerId || undefined,
          groupId: selectedPeerId ? undefined : selectedGroupId,
          messageType,
          content,
          attachmentName:
            messageType === 'audio_note'
              ? 'voice-note.ogg'
              : messageType === 'image_meta'
                ? 'photo-share.jpg'
                : messageType === 'document_meta'
                  ? 'official-doc.pdf'
                  : undefined,
          attachmentSizeKb: messageType === 'text' ? undefined : 48,
        }),
      });
      const data = (await res.json()) as { message?: CallXMessage; error?: string };
      if (!res.ok) {
        setStatusBanner(data.error || t('common.error'));
        return;
      }
      if (data.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!],
        );
      }
      setDraftMessage('');
      setStatusBanner(null);
    } catch {
      const queued = {
        clientTempId: `out-${Date.now()}`,
        toAccountId: selectedPeerId || undefined,
        groupId: selectedPeerId ? undefined : selectedGroupId,
        content,
        messageType,
        status: 'pending' as const,
        createdAt: new Date().toISOString(),
      };
      setOfflineOutbox((prev) => [...prev, queued]);
      setDraftMessage('');
      setStatusBanner(t('callX.statusPending'));
    }
  };

  const handleDialPstn = async () => {
    if (!token) {
      onRequestAuth();
      return;
    }
    setDialFeedback(null);
    try {
      const res = await fetch('/api/callx/dial-pstn', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Accept-Language': i18n.language || 'om',
        },
        body: JSON.stringify({ phoneNumber: dialInput }),
      });
      const data = (await res.json()) as { error?: string; note?: string };
      if (!res.ok) {
        setDialFeedback({ kind: 'error', text: data.error || t('callX.telecomNotConfigured') });
      } else {
        setDialFeedback({ kind: 'info', text: data.note || t('common.success') });
      }
    } catch {
      setDialFeedback({ kind: 'error', text: t('common.networkError') });
    }
  };

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    if (!newGroupName.trim()) return;
    const res = await fetch('/api/callx/groups', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Accept-Language': i18n.language || 'om',
      },
      body: JSON.stringify({ name: newGroupName.trim(), region: newGroupRegion.trim() }),
    });
    if (res.ok) {
      const data = (await res.json()) as { group: CallXGroup };
      setGroups((prev) => [data.group, ...prev]);
      setSelectedGroupId(data.group.id);
      setNewGroupName('');
      onRefresh();
    }
  };

  const handleSafetyAction = async (targetAccountId: string, action: 'block' | 'unblock' | 'report') => {
    if (!token) {
      onRequestAuth();
      return;
    }
    const res = await fetch('/api/callx/safety', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Accept-Language': i18n.language || 'om',
      },
      body: JSON.stringify({ targetAccountId, action, reason: 'User safety control' }),
    });
    if (res.ok) {
      setStatusBanner(`${t('common.success')}: ${action.toUpperCase()}`);
      void loadDirectory();
    }
  };

  const revokeSession = async (jti: string) => {
    if (!token) return;
    const res = await fetch(`/api/auth/sessions/${jti}/revoke`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Accept-Language': i18n.language || 'om',
      },
    });
    if (res.ok) {
      setStatusBanner(t('common.sessionRevoked'));
      void loadDirectory();
    }
  };

  const totalBytesUsed = useMemo(
    () => calls.reduce((acc, c) => acc + (c.bytesTransferredEstimate || 0), 0) + liveBytesEstimate,
    [calls, liveBytesEstimate],
  );

  const visibleMessages = useMemo(() => {
    if (selectedPeerId) {
      return messages.filter(
        (m) => !m.groupId && (m.fromAccountId === selectedPeerId || m.toAccountId === selectedPeerId),
      );
    }
    return messages.filter((m) => m.groupId === selectedGroupId || !m.toAccountId);
  }, [messages, selectedPeerId, selectedGroupId]);

  const screens: Array<{ id: CallXScreen; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: t('callX.screens.home'), icon: Home },
    { id: 'contacts', label: t('callX.screens.contacts'), icon: UserCheck },
    { id: 'recent', label: t('callX.screens.recent'), icon: PhoneCall },
    { id: 'dialpad', label: t('callX.screens.dialpad'), icon: Phone },
    { id: 'voice', label: t('callX.screens.voice'), icon: Mic },
    { id: 'video', label: t('callX.screens.video'), icon: Video },
    { id: 'messages', label: t('callX.screens.messages'), icon: FileText },
    { id: 'groups', label: t('callX.screens.groups'), icon: Users },
    { id: 'conferences', label: 'Conferences', icon: Globe2 },
    { id: 'notifications', label: t('callX.screens.notifications'), icon: Bell },
    { id: 'settings', label: t('callX.screens.settings'), icon: Settings },
    { id: 'data', label: t('callX.screens.data'), icon: Database },
    { id: 'privacy', label: t('callX.screens.privacy'), icon: Shield },
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-xl border border-emerald-500/30 bg-white dark:bg-slate-900 p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <PhoneCall className="w-4 h-4 shrink-0" />
              <span>{t('callX.title')}</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{t('callX.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium whitespace-nowrap ${
                wsConnected
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              {wsConnected ? t('callX.wsConnected') : t('callX.wsDisconnected')}
            </span>
            <span className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
              {onlineCount} {t('callX.onlineCount')}
            </span>
            {!auth.authenticated && (
              <button
                type="button"
                onClick={onRequestAuth}
                className="min-h-9 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap cursor-pointer"
              >
                {t('common.login')}
              </button>
            )}
          </div>
        </div>

        {/* Explicit Offline Calling & PSTN Disclosure */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{t('callX.offlineCallingWarning')}</span>
          </div>
          <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={simulateOfflineChat}
              onChange={(e) => setSimulateOfflineChat(e.target.checked)}
              className="rounded border-amber-400"
            />
            <span>{t('callX.simulateOfflineChat')}</span>
          </label>
        </div>

        {/* Incoming Call Banner */}
        {incomingInvite && (
          <div className="mt-4 p-3 rounded-lg border border-sky-400 bg-sky-50 dark:bg-sky-950/50 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-semibold text-sky-900 dark:text-sky-100">
              {incomingInvite.fromName} — {incomingInvite.callType.toUpperCase()}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={acceptIncomingCall}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
              >
                {t('common.confirm')}
              </button>
              <button
                type="button"
                onClick={() => setIncomingInvite(null)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        )}

        {statusBanner && (
          <div className="mt-3 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100">
            {statusBanner}
          </div>
        )}
      </div>

      {/* 12-Screen Navigation Strip */}
      <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
        {screens.map((item) => {
          const Icon = item.icon;
          const active = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
              className={`min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Screen Content */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
        {screen === 'home' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t('callX.screens.contacts')}</div>
                <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                  {contacts.length}
                </div>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t('callX.screens.messages')}</div>
                <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                  {messages.length}
                </div>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t('callX.screens.groups')}</div>
                <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                  {groups.length}
                </div>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t('callX.screens.recent')}</div>
                <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                  {calls.length}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">{gateway?.providerName || t('callX.screens.dialpad')}</div>
                <p className="mt-1">{t('callX.telecomNotConfigured')}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setScreen('messages')}
                className="min-h-10 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                {t('callX.screens.messages')}
              </button>
              <button
                type="button"
                onClick={() => setScreen('contacts')}
                className="min-h-10 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                {t('callX.screens.contacts')}
              </button>
              <button
                type="button"
                onClick={() => setScreen('groups')}
                className="min-h-10 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                {t('callX.screens.groups')}
              </button>
            </div>
          </div>
        )}

        {screen === 'contacts' && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('callX.screens.contacts')}</h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {contacts.map((c) => (
                <div key={c.accountId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${c.online ? 'bg-emerald-500' : 'bg-slate-400'}`}
                      />
                      <span>{c.fullName}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      @{c.username} · {c.role} · {c.online ? t('callX.wsConnected') : t('common.inactive')}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPeerId(c.accountId);
                        setScreen('messages');
                      }}
                      className="min-h-9 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                    >
                      {t('callX.screens.messages')}
                    </button>
                    <button
                      type="button"
                      disabled={c.blocked}
                      onClick={() => void startCall(c.accountId, 'voice')}
                      className="min-h-9 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                    >
                      {t('callX.startVoiceCall')}
                    </button>
                    <button
                      type="button"
                      disabled={c.blocked}
                      onClick={() => void startCall(c.accountId, 'video')}
                      className="min-h-9 px-2.5 py-1 rounded-lg bg-sky-600 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                    >
                      {t('callX.startVideoCall')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSafetyAction(c.accountId, c.blocked ? 'unblock' : 'block')}
                      className="min-h-9 px-2.5 py-1 rounded-lg border border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300 text-xs font-medium cursor-pointer"
                    >
                      {c.blocked ? t('common.confirm') : t('callX.blockUser')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {screen === 'recent' && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('callX.screens.recent')}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">{t('auth.fullNamePlaceholder')}</th>
                    <th className="py-2 pr-3">{t('callX.screens.voice')}</th>
                    <th className="py-2 pr-3">{t('callX.callDuration')}</th>
                    <th className="py-2 pr-3">{t('callX.dataSavedLabel')}</th>
                    <th className="py-2">{t('common.allStatuses')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {calls.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 pr-3">{c.callCode}</td>
                      <td className="py-2 pr-3 font-sans">{c.calleeName || c.callerName}</td>
                      <td className="py-2 pr-3 font-sans">{c.callType}</td>
                      <td className="py-2 pr-3">{c.durationSec}s</td>
                      <td className="py-2 pr-3">{Math.round((c.bytesTransferredEstimate || 0) / 1024)} KB</td>
                      <td className="py-2 font-sans">{c.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {screen === 'dialpad' && (
          <div className="max-w-md space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('callX.screens.dialpad')}</h3>
            <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
              {gateway?.detail || t('callX.telecomNotConfigured')}
            </div>
            <input
              type="tel"
              value={dialInput}
              onChange={(e) => setDialInput(e.target.value)}
              placeholder="+251 9XX XXX XXX"
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-base"
            />
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => setDialInput((prev) => `${prev}${digit}`)}
                  className="min-h-11 rounded-lg border border-slate-200 dark:border-slate-700 font-mono text-base font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {digit}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDialPstn}
                className="flex-1 min-h-11 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                {t('callX.startVoiceCall')}
              </button>
              <button
                type="button"
                onClick={() => setDialInput('')}
                className="min-h-11 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                {t('common.cancel')}
              </button>
            </div>
            {dialFeedback && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  dialFeedback.kind === 'error'
                    ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                }`}
              >
                {dialFeedback.text}
              </div>
            )}
          </div>
        )}

        {(screen === 'voice' || screen === 'video') && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {screen === 'video' ? t('callX.screens.video') : t('callX.screens.voice')}
              </h3>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordingConsentGiven}
                  onChange={(e) => setRecordingConsentGiven(e.target.checked)}
                />
                <span>{t('callX.recordingConsentLabel')}</span>
              </label>
            </div>

            {callError && (
              <div className="p-3 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 text-xs">
                {callError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl bg-slate-950 text-white p-4 min-h-48 flex flex-col justify-between relative overflow-hidden">
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className={screen === 'video' && activeCall ? 'w-full h-44 object-cover rounded-lg' : 'hidden'}
                />
                <audio ref={remoteAudioRef} autoPlay className="hidden" />
                <div>
                  <div className="text-xs text-emerald-400 font-semibold">
                    {activeCall ? activeCall.callCode : t('callX.startVoiceCall')}
                  </div>
                  <div className="text-lg font-bold mt-1">
                    {activeCall ? activeCall.calleeName || activeCall.callerName : auth.userName}
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-300 mt-4">
                  <span>
                    {t('callX.callDuration')}: {callElapsedSec}s
                  </span>
                  <span>{Math.round(liveBytesEstimate / 1024)} KB</span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={screen === 'video' && activeCall ? 'w-full h-32 object-cover rounded-lg bg-slate-900' : 'hidden'}
                />
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {lowBandwidthMode ? t('callX.lowBandwidthMode') : t('callX.screens.video')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!activeCall ? (
                    contacts.slice(0, 3).map((c) => (
                      <button
                        key={c.accountId}
                        type="button"
                        onClick={() => void startCall(c.accountId, screen === 'video' ? 'video' : 'voice')}
                        className="min-h-10 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {c.fullName}
                      </button>
                    ))
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={toggleMic}
                        className="min-h-10 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        <span>{micMuted ? 'Muted' : 'Mic On'}</span>
                      </button>
                      {screen === 'video' && (
                        <>
                          <button
                            type="button"
                            onClick={toggleCam}
                            className="min-h-10 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                          >
                            {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                            <span>{camOff ? 'Cam Off' : 'Cam On'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void (async () => {
                                try {
                                  const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
                                  const track = display.getVideoTracks()[0];
                                  if (!track) return;
                                  const sender = pcRef.current
                                    ?.getSenders()
                                    .find((s) => s.track && s.track.kind === 'video');
                                  if (sender) await sender.replaceTrack(track);
                                  if (localVideoRef.current) localVideoRef.current.srcObject = display;
                                  setStatusBanner('Screen sharing active.');
                                } catch {
                                  setStatusBanner('Screen sharing canceled or unavailable on this browser.');
                                }
                              })();
                            }}
                            className="min-h-10 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 bg-blue-50 text-[#0b2d82] text-xs font-semibold cursor-pointer"
                          >
                            <MonitorUp className="w-4 h-4" />
                            <span>Share Screen</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (wsRef.current?.readyState === WebSocket.OPEN) {
                            wsRef.current.send(
                              JSON.stringify({
                                type: 'conference:signal',
                                roomId: activeCall.groupId || activeCall.id,
                                action: 'raise_hand',
                              }),
                            );
                          }
                          setStatusBanner('Hand raised in live conference.');
                        }}
                        className="min-h-10 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-400 bg-amber-50 text-amber-900 text-xs font-semibold cursor-pointer"
                      >
                        <Hand className="w-4 h-4" />
                        <span>Raise Hand</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void hangupCall()}
                        className="min-h-10 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <PhoneOff className="w-4 h-4" />
                        <span>{t('callX.endCall')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {screen === 'messages' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="space-y-2 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 pb-4 lg:pb-0 lg:pr-4">
              <div className="text-xs font-semibold text-slate-500 uppercase">{t('callX.screens.groups')}</div>
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setSelectedPeerId('');
                    setSelectedGroupId(g.id);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                    !selectedPeerId && selectedGroupId === g.id
                      ? 'bg-emerald-600 text-white'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {g.name}
                </button>
              ))}
              <div className="text-xs font-semibold text-slate-500 uppercase pt-2">{t('callX.screens.contacts')}</div>
              {contacts.map((c) => (
                <button
                  key={c.accountId}
                  type="button"
                  onClick={() => setSelectedPeerId(c.accountId)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between cursor-pointer ${
                    selectedPeerId === c.accountId
                      ? 'bg-emerald-600 text-white'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{c.fullName}</span>
                  <span className={`w-2 h-2 rounded-full ${c.online ? 'bg-emerald-400' : 'bg-slate-400'}`} />
                </button>
              ))}
            </div>

            <div className="lg:col-span-2 flex flex-col justify-between min-h-80 space-y-3">
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {visibleMessages.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{m.fromName}</span>
                      <span className="font-mono">
                        {m.createdAt.slice(11, 16)} · {t('callX.statusDelivered')}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 dark:text-slate-100 mt-1">{m.content}</p>
                    {m.attachmentName && (
                      <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                        [{m.messageType}] {m.attachmentName} ({m.attachmentSizeKb} KB)
                      </div>
                    )}
                  </div>
                ))}

                {offlineOutbox.length > 0 && (
                  <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-amber-900 dark:text-amber-200">
                      <span>{t('callX.offlineOutboxTitle')} ({offlineOutbox.length})</span>
                      <button
                        type="button"
                        onClick={() => void syncOfflineOutbox()}
                        disabled={simulateOfflineChat}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium disabled:opacity-50"
                      >
                        {t('callX.syncOutboxBtn')}
                      </button>
                    </div>
                    {offlineOutbox.map((item) => (
                      <div key={item.clientTempId} className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200">
                        <span className="truncate pr-2">{item.content}</span>
                        <span className="font-mono uppercase text-[11px] font-semibold">
                          {item.status === 'pending'
                            ? t('callX.statusPending')
                            : item.status === 'sent'
                              ? t('callX.statusSent')
                              : t('callX.statusDelivered')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form onSubmit={sendMessage} className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <select
                  value={messageType}
                  onChange={(e) => setMessageType(e.target.value as CallXMessage['messageType'])}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="text">Text</option>
                  <option value="audio_note">{t('callX.audioNote')}</option>
                  <option value="image_meta">Image</option>
                  <option value="document_meta">Document</option>
                </select>
                <input
                  type="text"
                  value={draftMessage}
                  onChange={(e) => setDraftMessage(e.target.value)}
                  placeholder={t('callX.messagePlaceholder')}
                  className="flex-1 min-w-44 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-10 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t('callX.sendMessage')}</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {screen === 'groups' && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('callX.screens.groups')}</h3>
            <form onSubmit={createGroup} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder={t('callX.createGroup')}
                className="flex-1 min-w-52 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="text"
                value={newGroupRegion}
                onChange={(e) => setNewGroupRegion(e.target.value)}
                placeholder={t('services.applicantRegion')}
                className="w-40 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button
                type="submit"
                className="min-h-10 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                {t('callX.createGroup')}
              </button>
            </form>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {groups.map((g) => (
                <div key={g.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{g.name}</div>
                  <div className="text-xs text-slate-500">
                    {g.region} · {g.memberAccountIds.length} members
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void startCall(undefined, 'group_voice', g.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('callX.startVoiceCall')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPeerId('');
                        setSelectedGroupId(g.id);
                        setScreen('messages');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      {t('callX.screens.messages')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {screen === 'conferences' && (
          <GlobalConferencesPanel
            token={token}
            onRequestAuth={onRequestAuth}
            onStartGroupCall={(callType, groupId) => {
              setScreen(callType === 'video' ? 'video' : 'voice');
              void startCall(undefined, callType, groupId);
            }}
            onOpenGroupChat={(groupId) => {
              setSelectedPeerId('');
              setSelectedGroupId(groupId);
              setScreen('messages');
            }}
            onRaiseHand={(roomId) => {
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(
                  JSON.stringify({
                    type: 'conference:signal',
                    roomId,
                    action: 'raise_hand',
                  }),
                );
              }
              setStatusBanner('Hand raised — sent live to conference participants.');
            }}
          />
        )}

        {screen === 'notifications' && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('callX.screens.notifications')}</h3>
            {notifications.map((n) => (
              <div key={n.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white">{n.title}</div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{n.message}</p>
              </div>
            ))}
          </div>
        )}

        {screen === 'settings' && (
          <div className="space-y-4 max-w-lg">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('callX.screens.settings')}</h3>
            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="text-sm text-slate-800 dark:text-slate-100">{t('callX.lowBandwidthMode')}</span>
              <input
                type="checkbox"
                checked={lowBandwidthMode}
                onChange={(e) => setLowBandwidthMode(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="text-sm text-slate-800 dark:text-slate-100">{t('callX.wifiOnlyMode')}</span>
              <input
                type="checkbox"
                checked={wifiOnlyCalls}
                onChange={(e) => setWifiOnlyCalls(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <span className="text-sm text-slate-800 dark:text-slate-100">Auto-Reconnect WebSocket (/ws)</span>
              <input
                type="checkbox"
                checked={autoReconnect}
                onChange={(e) => setAutoReconnect(e.target.checked)}
              />
            </label>
          </div>
        )}

        {screen === 'data' && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('callX.screens.data')}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">{t('callX.dataSavedLabel')}</div>
                <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                  {(totalBytesUsed / (1024 * 1024)).toFixed(2)} MB
                </div>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">{t('callX.lowBandwidthMode')}</div>
                <div className="text-lg font-semibold mt-1 text-emerald-700 dark:text-emerald-400">
                  {lowBandwidthMode ? t('common.active') : t('common.inactive')}
                </div>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500">{t('callX.screens.recent')}</div>
                <div className="text-2xl font-bold font-mono tabular-nums mt-1">{calls.length}</div>
              </div>
            </div>
          </div>
        )}

        {screen === 'privacy' && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('callX.screens.privacy')}</h3>
            <div className="p-4 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-900 dark:text-emerald-200 space-y-1.5">
              <div className="font-semibold flex items-center gap-1.5">
                <Lock className="w-4 h-4" />
                <span>{t('callX.noSecretRecordingNotice')}</span>
              </div>
              <p className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>WebRTC DTLS-SRTP + TLS WSS transport active.</span>
              </p>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase mb-2">
                {t('serverStatus.activeSessions')}
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {sessions.map((s) => (
                  <div key={s.jti} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold">{s.userName}</span> · {s.deviceLabel}
                      {s.jti === currentJti && <span className="ml-2 text-emerald-600">(Current)</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => void revokeSession(s.jti)}
                      className="px-2.5 py-1 rounded border border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300 cursor-pointer"
                    >
                      {t('serverStatus.revokeSession')}
                    </button>
                  </div>
                ))}
                {sessions.length === 0 && (
                  <div className="text-xs text-slate-500 py-2 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    <span>{t('common.login')}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
