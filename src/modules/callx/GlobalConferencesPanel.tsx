import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Copy,
  Globe2,
  Hand,
  Landmark,
  MessageSquare,
  Mic,
  Plus,
  Users,
  Video,
} from 'lucide-react';
import type { ConferenceRoomRecord, ConferenceScope } from '../../types/operationsRadar.ts';

interface GlobalConferencesPanelProps {
  token: string | null;
  onRequestAuth?: () => void;
  onStartGroupCall: (callType: 'group_voice' | 'video', groupId?: string) => void;
  onOpenGroupChat: (groupId: string) => void;
  onRaiseHand: (roomId: string) => void;
}

const SCOPE_META: Record<
  ConferenceScope,
  { label: string; badge: string; icon: React.ComponentType<{ className?: string }> }
> = {
  parent_school: {
    label: 'Parent ↔ School (Maatii Barataa)',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    icon: Users,
  },
  office_to_office: {
    label: 'Office ↔ Office (Waajjiraaf Waajjira)',
    badge: 'bg-blue-50 text-[#0b2d82] border-blue-300',
    icon: Building2,
  },
  institution_to_institution: {
    label: 'Institution ↔ Institution (Dhaabbata)',
    badge: 'bg-amber-50 text-amber-900 border-amber-300',
    icon: Landmark,
  },
  country_to_country: {
    label: 'Country ↔ Country (International)',
    badge: 'bg-purple-50 text-purple-900 border-purple-300',
    icon: Globe2,
  },
};

export const GlobalConferencesPanel: React.FC<GlobalConferencesPanelProps> = ({
  token,
  onRequestAuth,
  onStartGroupCall,
  onOpenGroupChat,
  onRaiseHand,
}) => {
  const [rooms, setRooms] = useState<ConferenceRoomRecord[]>([]);
  const [scope, setScope] = useState<ConferenceScope>('parent_school');
  const [title, setTitle] = useState('');
  const [hostOrg, setHostOrg] = useState('ESN-X Central Command');
  const [hostCountry, setHostCountry] = useState('Ethiopia');
  const [partnerOrgs, setPartnerOrgs] = useState('');
  const [partnerCountries, setPartnerCountries] = useState('');
  const [agenda, setAgenda] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const headers = useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const loadRooms = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/conferences', { headers: headers() });
      if (res.ok) {
        const d = await res.json();
        setRooms(d.conferences || []);
      }
    } catch {
      // ignore transient error
    }
  }, [headers, token]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/conferences', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          scope,
          title,
          hostOrganization: hostOrg,
          hostCountry,
          partnerOrganizations: partnerOrgs,
          partnerCountries,
          agenda,
          startImmediately: true,
        }),
      });
      const data = await res.json();
      if (res.ok && data.conference) {
        setFeedback(`Conference "${data.conference.title}" is LIVE — Join Code: ${data.conference.joinCode}`);
        setTitle('');
        setPartnerOrgs('');
        setPartnerCountries('');
        setAgenda('');
        await loadRooms();
      } else {
        setFeedback(data.error || 'Could not create conference room.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async (room: ConferenceRoomRecord) => {
    try {
      await navigator.clipboard.writeText(room.joinCode);
      setCopiedId(room.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleAddNote = async (roomId: string) => {
    const text = (noteDrafts[roomId] || '').trim();
    if (!text || !token) return;
    const res = await fetch(`/api/conferences/${encodeURIComponent(roomId)}/notes`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ text }),
    });
    if (res.ok) {
      setNoteDrafts((prev) => ({ ...prev, [roomId]: '' }));
      await loadRooms();
    }
  };

  const handleSetStatus = async (roomId: string, status: 'live' | 'ended') => {
    if (!token) return;
    await fetch(`/api/conferences/${encodeURIComponent(roomId)}/status`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    await loadRooms();
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {(Object.keys(SCOPE_META) as ConferenceScope[]).map((sc) => {
          const Meta = SCOPE_META[sc];
          const Icon = Meta.icon;
          const active = scope === sc;
          return (
            <button
              key={sc}
              type="button"
              onClick={() => setScope(sc)}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left text-xs transition ${
                active
                  ? 'border-[#0b2d82] bg-blue-50 text-[#0b2d82] shadow-xs dark:bg-blue-950/40 dark:text-blue-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="font-bold leading-snug">{Meta.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
          {feedback}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
      >
        <h4 className="flex items-center gap-1.5 text-sm font-bold text-[#0b2d82] dark:text-blue-300">
          <Plus className="h-4 w-4" />
          <span>Launch Multi-Level Conference Room</span>
        </h4>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Conference title / subject..."
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
          />
          <input
            value={hostCountry}
            onChange={(e) => setHostCountry(e.target.value)}
            placeholder="Host country"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            value={hostOrg}
            onChange={(e) => setHostOrg(e.target.value)}
            placeholder="Host office / school"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <input
            value={partnerOrgs}
            onChange={(e) => setPartnerOrgs(e.target.value)}
            placeholder="Partner offices / parents (comma-separated)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <input
            value={partnerCountries}
            onChange={(e) => setPartnerCountries(e.target.value)}
            placeholder="Partner countries (e.g. Kenya, USA)"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={agenda}
            onChange={(e) => setAgenda(e.target.value)}
            placeholder="Agenda / meeting goal..."
            className="flex-1 min-w-52 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {busy ? 'Starting…' : 'Create & Start Live Room'}
          </button>
        </div>
      </form>

      <div className="space-y-3">
        {rooms.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            {token
              ? 'No conference rooms created yet. Start a Parent, Office, Institution, or Country conference above.'
              : 'Sign in to create and join live conference rooms.'}
          </p>
        ) : (
          rooms.map((room) => {
            const meta = SCOPE_META[room.scope] || SCOPE_META.office_to_office;
            return (
              <div
                key={room.id}
                className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                      {meta.label}
                    </span>
                    <h5 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{room.title}</h5>
                    <p className="text-[11px] text-slate-500">
                      Host: {room.hostOrganization} ({room.hostCountry})
                      {room.partnerOrganizations.length > 0 ? ` · Partners: ${room.partnerOrganizations.join(', ')}` : ''}
                      {room.partnerCountries.length > 0 ? ` · Countries: ${room.partnerCountries.join(', ')}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(room)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 font-mono text-[10px] font-bold"
                    >
                      {copiedId === room.id ? <CheckCircle2 className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{room.joinCode}</span>
                    </button>
                    <span
                      className={`rounded px-2 py-1 font-mono text-[10px] font-bold uppercase ${
                        room.status === 'live'
                          ? 'bg-red-100 text-red-800'
                          : room.status === 'ended'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-blue-50 text-[#0b2d82]'
                      }`}
                    >
                      {room.status}
                    </span>
                  </div>
                </div>

                <p className="mt-2 text-slate-700 dark:text-slate-300">{room.agenda}</p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onStartGroupCall('video', room.linkedGroupId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0b2d82] px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    <Video className="h-3.5 w-3.5" />
                    <span>Video Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartGroupCall('group_voice', room.linkedGroupId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    <span>Voice Call</span>
                  </button>
                  {room.linkedGroupId && (
                    <button
                      type="button"
                      onClick={() => onOpenGroupChat(room.linkedGroupId!)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-bold"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Room Chat</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onRaiseHand(room.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-900"
                  >
                    <Hand className="h-3.5 w-3.5" />
                    <span>Raise Hand</span>
                  </button>
                  {room.status === 'live' ? (
                    <button
                      type="button"
                      onClick={() => void handleSetStatus(room.id, 'ended')}
                      className="rounded-lg border border-red-300 px-2.5 py-1.5 text-[10px] font-bold text-red-700"
                    >
                      End Room
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSetStatus(room.id, 'live')}
                      className="rounded-lg border border-emerald-300 px-2.5 py-1.5 text-[10px] font-bold text-emerald-700"
                    >
                      Re-Open Live
                    </button>
                  )}
                </div>

                {/* Live Minutes / Notes */}
                <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  {room.notes.slice(-3).map((n) => (
                    <p key={n.id} className="text-[11px] text-slate-600 dark:text-slate-400">
                      <strong className="text-slate-800 dark:text-slate-200">{n.authorName}:</strong> {n.text}
                    </p>
                  ))}
                  <div className="flex gap-1.5">
                    <input
                      value={noteDrafts[room.id] || ''}
                      onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [room.id]: e.target.value }))}
                      placeholder="Add meeting decision / minute..."
                      className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddNote(room.id)}
                      className="rounded bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-white"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
