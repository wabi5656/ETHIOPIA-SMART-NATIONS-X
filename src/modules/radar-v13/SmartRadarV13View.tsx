import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  Download,
  Mic,
  MicOff,
  Pause,
  Play,
  Radar,
  Search,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react';
import type { RadarActionItem, RadarDiscussionCategory } from '../../types/smartRadarV13.ts';

interface Props {
  authToken: string | null;
  onRequireAuth: () => void;
}

interface RadarSessionView {
  id: string;
  sessionCode: string;
  title: string;
  category: RadarDiscussionCategory;
  categoryVerifiedByUser: boolean;
  languageCode: 'om' | 'am' | 'en' | 'other';
  environmentType: 'general' | 'school_child_safe' | 'institutional';
  consentObtained: boolean;
  consentNote: string;
  transcriptionOnlyMode: boolean;
  audioRetained: boolean;
  retentionDays: number;
  processingStatus: 'idle' | 'active' | 'paused' | 'stopped' | 'processed' | 'deleted';
  transcriptText: string;
  transcriptUncertainTerms: string[];
  encryptionVerified: boolean;
  summary: string;
  mainTopics: string[];
  questionsRaised: string[];
  decisionsRecorded: string[];
  actionItems: RadarActionItem[];
  aiProviderUsed?: string;
  createdAt: string;
}

interface Capabilities {
  consentPolicy: string;
  speakerIdentificationPolicy: string;
  transcriptionProviders: {
    geminiTranscribeConfigured: boolean;
    externalDependencyNote: string;
  };
  categories: RadarDiscussionCategory[];
}

export const SmartRadarV13View: React.FC<Props> = ({ authToken, onRequireAuth }) => {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [sessions, setSessions] = useState<RadarSessionView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // New session form
  const [title, setTitle] = useState('');
  const [lang, setLang] = useState<'om' | 'am' | 'en' | 'other'>('om');
  const [envType, setEnvType] = useState<'general' | 'school_child_safe' | 'institutional'>('general');
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentNote, setConsentNote] = useState('');
  const [transcriptionOnly, setTranscriptionOnly] = useState(true);
  const [retentionDays, setRetentionDays] = useState(30);

  // Live manual speech dictation (browser Web Speech API when available)
  const [micActive, setMicActive] = useState(false);
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const selected = sessions.find((s) => s.id === selectedId) || null;

  const loadCaps = useCallback(async () => {
    try {
      const res = await fetch('/api/smart-radar-x/capabilities');
      if (res.ok) setCaps(await res.json());
    } catch {
      // ignore offline
    }
  }, []);

  const loadSessions = useCallback(async () => {
    if (!authToken) return;
    const params = new URLSearchParams();
    if (searchQ.trim()) params.set('q', searchQ.trim());
    if (filterCat) params.set('category', filterCat);
    if (actionFilter) params.set('actionStatus', actionFilter);
    const res = await fetch(`/api/smart-radar-x/sessions?${params.toString()}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      const d = await res.json();
      setSessions(d.sessions || []);
    }
  }, [authToken, searchQ, filterCat, actionFilter]);

  useEffect(() => {
    void loadCaps();
  }, [loadCaps]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (selected) setTranscriptDraft(selected.transcriptText || '');
  }, [selected?.id, selected?.transcriptText]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const createSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      onRequireAuth();
      return;
    }
    setError(null);
    const res = await fetch('/api/smart-radar-x/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        title: title || 'Authorized Discussion',
        languageCode: lang,
        environmentType: envType,
        consentObtained: consentChecked,
        consentNote,
        transcriptionOnlyMode: transcriptionOnly,
        audioRetained: !transcriptionOnly,
        retentionDays,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Could not create session.');
      return;
    }
    setTitle('');
    setConsentNote('');
    setSelectedId(d.session.id);
    setMessage('Discussion session registered. Explicit consent required before starting microphone.');
    void loadSessions();
  };

  const changeState = async (id: string, status: 'active' | 'paused' | 'stopped') => {
    if (!authToken) return;
    setError(null);
    const res = await fetch(`/api/smart-radar-x/sessions/${id}/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ status }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Could not change state.');
      return;
    }
    if (status === 'active') {
      startBrowserDictation();
    } else {
      stopBrowserDictation();
    }
    void loadSessions();
  };

  const startBrowserDictation = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void };
      webkitSpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setMessage('Browser speech recognition is unavailable on this device — session is active for manual transcript entry or server audio transcription.');
      setMicActive(false);
      return;
    }
    const rec = new SR();
    rec.lang = selected?.languageCode === 'am' ? 'am-ET' : selected?.languageCode === 'om' ? 'om-ET' : 'en-US';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const pieces: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        pieces.push(ev.results[i][0].transcript);
      }
      setTranscriptDraft((prev) => `${prev ? `${prev}\n` : ''}${pieces.join(' ')}`);
    };
    rec.onerror = () => setMicActive(false);
    rec.onend = () => setMicActive(false);
    recognitionRef.current = rec;
    rec.start();
    setMicActive(true);
  };

  const stopBrowserDictation = () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setMicActive(false);
  };

  const analyzeTranscript = async () => {
    if (!authToken || !selected) return;
    setError(null);
    const res = await fetch(`/api/smart-radar-x/sessions/${selected.id}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ transcriptText: transcriptDraft }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Analysis failed.');
      return;
    }
    setMessage(`Encrypted transcript saved & analyzed (${d.session.aiProviderUsed}).`);
    void loadSessions();
  };

  const updateCategory = async (category: RadarDiscussionCategory) => {
    if (!authToken || !selected) return;
    const res = await fetch(`/api/smart-radar-x/sessions/${selected.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ category }),
    });
    if (res.ok) {
      setMessage('Discussion classification corrected and verified.');
      void loadSessions();
    }
  };

  const toggleAction = async (actionId: string) => {
    if (!authToken || !selected) return;
    const res = await fetch(`/api/smart-radar-x/sessions/${selected.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ toggleActionId: actionId }),
    });
    if (res.ok) void loadSessions();
  };

  const deleteSession = async (id: string) => {
    if (!authToken) return;
    const res = await fetch(`/api/smart-radar-x/sessions/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      stopBrowserDictation();
      if (selectedId === id) setSelectedId(null);
      setMessage('Session transcript and intelligence data permanently purged.');
      void loadSessions();
    }
  };

  const exportReport = (ses: RadarSessionView) => {
    const blob = new Blob([JSON.stringify(ses, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ses.sessionCode}-report.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 text-sm">
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Radar className="h-5 w-5 text-indigo-700 dark:text-indigo-400" />
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">ETHIO SMART RADAR X (v13.0)</h1>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${micActive ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'}`}>
            {micActive ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            {micActive ? 'MIC LIVE (Manual Session)' : 'Mic OFF'}
          </span>
        </div>
        <p className="mt-1 inline-flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
          <span>{caps?.consentPolicy || 'Explicit informed participant consent required. Zero secret monitoring. Speaker-ID voiceprint recognition is disabled.'}</span>
        </p>
        {caps && (
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{caps.transcriptionProviders.externalDependencyNote}</p>
        )}
      </div>

      {error && <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}
      {message && <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{message}</div>}

      {!authToken ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-600 dark:text-slate-400">Sign in to create authorized discussion sessions with AES-256-GCM encrypted transcripts.</p>
          <button type="button" onClick={onRequireAuth} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">Sign In to Smart Radar X</button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-2">
            <form onSubmit={createSession} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-semibold text-slate-900 dark:text-white">New Authorized Session</h2>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Discussion title" className="mt-2 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-2 dark:border-slate-700" />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <select value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-1.5 dark:border-slate-700">
                  <option value="om">Afaan Oromoo</option>
                  <option value="am">Amharic</option>
                  <option value="en">English</option>
                  <option value="other">Other</option>
                </select>
                <select value={envType} onChange={(e) => setEnvType(e.target.value as typeof envType)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-1.5 dark:border-slate-700">
                  <option value="general">General</option>
                  <option value="institutional">Institutional</option>
                  <option value="school_child_safe">School / Child-Safe</option>
                </select>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={envType === 'school_child_safe' ? true : transcriptionOnly} disabled={envType === 'school_child_safe'} onChange={(e) => setTranscriptionOnly(e.target.checked)} />
                  Transcription-only (no raw audio saved)
                </label>
                <input type="number" min={1} max={365} value={retentionDays} onChange={(e) => setRetentionDays(Number(e.target.value))} className="w-16 rounded border border-slate-300 bg-transparent px-1.5 py-1 dark:border-slate-700" title="Retention days" />
              </div>
              <label className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2 dark:border-amber-900 dark:bg-amber-950/30">
                <input type="checkbox" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} className="mt-0.5" />
                <span>I confirm explicit informed consent was obtained from all participants before any speech capture or processing.</span>
              </label>
              <input value={consentNote} onChange={(e) => setConsentNote(e.target.value)} placeholder="Consent reference / guardian approval note" className="mt-2 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700" />
              <button type="submit" className="mt-3 w-full rounded-lg bg-indigo-600 py-2 font-semibold text-white">Register Session</button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search approved transcripts & topics..." className="min-w-0 flex-1 rounded border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700" />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className="rounded border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700">
                  <option value="">All Categories</option>
                  {(caps?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="rounded border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700">
                  <option value="">All Action States</option>
                  <option value="pending">Pending Actions</option>
                  <option value="completed">Completed Actions</option>
                </select>
              </div>
              <div className="mt-3 space-y-1.5">
                {sessions.length === 0 ? (
                  <p className="text-slate-500">No discussion sessions registered yet.</p>
                ) : (
                  sessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedId(s.id)}
                      className={`w-full rounded-lg border p-2 text-left transition ${selectedId === s.id ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40' : 'border-slate-200 dark:border-slate-800'}`}
                    >
                      <div className="font-semibold text-slate-900 dark:text-white">{s.title}</div>
                      <div className="text-[10px] text-slate-500">{s.sessionCode} · {s.category} · {s.processingStatus} · {s.consentObtained ? 'Consent OK' : 'NO CONSENT'}</div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-3">
            {!selected ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                Select or register an authorized discussion session to control recording, review transcripts, and track action items.
              </div>
            ) : (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="break-words text-base font-bold text-slate-900 dark:text-white">{selected.title}</h2>
                    <div className="text-[11px] text-slate-500">
                      {selected.sessionCode} · {selected.environmentType} · Retention {selected.retentionDays}d · {selected.encryptionVerified ? 'Encrypted AES-256-GCM' : 'Pending transcript'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => exportReport(selected)} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 dark:border-slate-700">
                      <Download className="h-3 w-3" /> Export
                    </button>
                    <button type="button" onClick={() => deleteSession(selected.id)} className="inline-flex items-center gap-1 rounded border border-rose-300 px-2 py-1 text-rose-700 dark:border-rose-800 dark:text-rose-300">
                      <Trash2 className="h-3 w-3" /> Purge
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => changeState(selected.id, 'active')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white">
                    <Play className="h-3 w-3" /> Start
                  </button>
                  <button type="button" onClick={() => changeState(selected.id, 'paused')} className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-white">
                    <Pause className="h-3 w-3" /> Pause
                  </button>
                  <button type="button" onClick={() => changeState(selected.id, 'stopped')} className="inline-flex items-center gap-1 rounded-lg bg-slate-700 px-3 py-1.5 font-semibold text-white">
                    <Square className="h-3 w-3" /> Stop
                  </button>
                  <select value={selected.category} onChange={(e) => updateCategory(e.target.value as RadarDiscussionCategory)} className="rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700">
                    {(caps?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div>
                  <label className="font-semibold">Transcript (Editable — wrap unclear words in [uncertain: word])</label>
                  <textarea
                    value={transcriptDraft}
                    onChange={(e) => setTranscriptDraft(e.target.value)}
                    rows={6}
                    placeholder="Dictate via microphone (Start) or paste/correct transcript. Example:&#10;Decision: Adopt weekly review.&#10;Action: Submit report | owner: Registrar | due: 2027-01-15"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2.5 dark:border-slate-700"
                  />
                  <button type="button" onClick={analyzeTranscript} className="mt-2 rounded-lg bg-indigo-600 px-4 py-1.5 font-semibold text-white">
                    Encrypt Transcript &amp; Generate Meeting Intelligence
                  </button>
                </div>

                {selected.transcriptUncertainTerms.length > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                    Uncertain transcription terms flagged (verify before treating as fact): {selected.transcriptUncertainTerms.join(', ')}
                  </div>
                )}

                {selected.summary && (
                  <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <div><strong>Summary:</strong> {selected.summary} <span className="text-[10px] text-slate-500">({selected.aiProviderUsed})</span></div>
                    {selected.questionsRaised.length > 0 && (
                      <div><strong>Questions Raised:</strong> {selected.questionsRaised.join(' · ')}</div>
                    )}
                    {selected.decisionsRecorded.length > 0 && (
                      <div><strong>Explicit Decisions:</strong> {selected.decisionsRecorded.join(' · ')}</div>
                    )}
                    {selected.actionItems.length > 0 && (
                      <div>
                        <strong>Action Items:</strong>
                        <div className="mt-1 space-y-1">
                          {selected.actionItems.map((act) => (
                            <button key={act.id} type="button" onClick={() => toggleAction(act.id)} className="flex w-full items-center gap-2 rounded border border-slate-200 p-1.5 text-left dark:border-slate-800">
                              <CheckSquare className={`h-3.5 w-3.5 shrink-0 ${act.status === 'completed' ? 'text-emerald-600' : 'text-slate-400'}`} />
                              <span className={act.status === 'completed' ? 'line-through text-slate-400' : ''}>
                                {act.task}
                                {act.ownerExplicit ? ` (Owner: ${act.ownerExplicit})` : ''}
                                {act.dueDateExplicit ? ` (Due: ${act.dueDateExplicit})` : ''}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
