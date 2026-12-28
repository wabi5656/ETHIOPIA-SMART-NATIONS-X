import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Briefcase,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  Mic,
  MicOff,
  ShieldAlert,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import type { ModuleKey } from '../../types/uems.ts';

export interface PredictiveStats {
  students: number;
  teachers: number;
  schools: number;
  serviceRequests: number;
  feedbackTickets: number;
  auditEvents: number;
}

export const AiSuperAgentPanel: React.FC<{ onNavigate: (mod: ModuleKey) => void }> = ({ onNavigate }) => {
  const [goal, setGoal] = useState('');
  const [approved, setApproved] = useState(false);

  const plan = useMemo(() => {
    const q = goal.toLowerCase();
    const steps: { label: string; action: string; target: ModuleKey; requiresHuman: boolean }[] = [];
    if (q.includes('barataa') || q.includes('student') || q.includes('school') || q.includes('barnoota')) {
      steps.push({ label: 'Galmee barataa fi kutaalee sakatta’i', action: 'Open Students', target: 'students', requiresHuman: false });
      steps.push({ label: 'Gabaasa qormaataa fi waraqaa ragaa qopheessi', action: 'Open Results', target: 'academic-records', requiresHuman: true });
    }
    if (q.includes('fayyaa') || q.includes('health') || q.includes('hospital')) {
      steps.push({ label: 'Buufata fayyaa fi qoricha dhihoo barbaadi', action: 'Open Health Hub', target: 'smart-health-hub', requiresHuman: false });
    }
    if (q.includes('daldala') || q.includes('business') || q.includes('license')) {
      steps.push({ label: 'Karoora daldalaa fi baasii ETB shallagi', action: 'Open Business Sector', target: 'sector-b', requiresHuman: true });
    }
    if (q.includes('gabaasa') || q.includes('work') || q.includes('report') || q.includes('karoora')) {
      steps.push({ label: 'Gabaasa hojii fi karoora yeroo qopheessi', action: 'Open Work Reports', target: 'work-reports-hub', requiresHuman: true });
    }
    if (steps.length === 0) {
      steps.push(
        { label: 'Odeeffannoo fi daataa waliigalaa barbaadi', action: 'Open Analytics', target: 'analytics', requiresHuman: false },
        { label: 'Gaaffii tajaajila uummataa qopheessi', action: 'Open Citizen Services', target: 'national-services', requiresHuman: true },
        { label: 'Ragaalee kee offline irratti mirkaneeffadhu', action: 'Open Offline Settings', target: 'settings', requiresHuman: false },
      );
    }
    return steps;
  }, [goal]);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="break-words">
          Hojii murteessaa (kaffaltii, hayyama mootummaa, ykn haquu galmee) irratti AI ofumaan hin murteessu; yeroo hunda mirkaneessa namaa gaafata.
        </p>
      </div>
      <div className="space-y-2">
        <label className="block text-xs font-bold text-slate-900 dark:text-slate-100">
          Maal qindeessuu barbaadda? (Afaan Oromoo, Amaariffa ykn English)
        </label>
        <input
          type="text"
          value={goal}
          onChange={(e) => {
            setGoal(e.target.value);
            setApproved(false);
          }}
          placeholder="Fknf: galmee barataa fi gabaasa hojii qopheessi..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-950 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>
      <div className="space-y-2">
        {plan.map((s, idx) => (
          <div
            key={`${s.label}-${idx}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
          >
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-slate-950 dark:text-slate-100">
                <Bot className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span className="break-words">
                  {idx + 1}. {s.label}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                {s.requiresHuman ? 'Mirkaneessa namaa ni barbaada (Human approval required)' : 'Odeeffannoo qorachuu (Safe read/navigation)'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(s.target)}
              className="rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              {s.action}
            </button>
          </div>
        ))}
      </div>
      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <input
          type="checkbox"
          checked={approved}
          onChange={(e) => setApproved(e.target.checked)}
          className="h-4 w-4 accent-emerald-700"
        />
        Tartiiba armaan olii dubbisee mirkaneesseera (I confirm these guided steps).
      </label>
      {approved && (
        <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Tartiibni mirkanaa’eera — qajeelfama armaan oliitiin tajaajila bani.
        </div>
      )}
    </div>
  );
};

export const VoiceUniversalPanel: React.FC<{ onNavigate: (mod: ModuleKey) => void }> = ({ onNavigate }) => {
  const [text, setText] = useState('Baga gara Ethiopia Smart Nations X nagaan dhuftan.');
  const [langCode, setLangCode] = useState('om-ET');
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState('');

  const speak = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setStatus('Browser kun dubbisa sagalee (TTS) hin deeggaru.');
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = langCode;
    utt.rate = 0.95;
    window.speechSynthesis.speak(utt);
    setStatus(`Sagaleen dubbifamaa jira (${langCode}).`);
  };

  const startListening = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setStatus('Dhaggeeffannaan sagalee browser/meeshaa kana irratti hin argamne.');
      return;
    }
    const rec = new SR();
    rec.lang = langCode;
    rec.interimResults = false;
    setListening(true);
    setStatus('Dhaggeeffachaa jira... dubbadhu.');
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript || '';
      setText(spoken);
      const low = spoken.toLowerCase();
      if (low.includes('health') || low.includes('fayyaa')) onNavigate('smart-health-hub');
      else if (low.includes('student') || low.includes('barataa')) onNavigate('students');
      else if (low.includes('report') || low.includes('gabaasa')) onNavigate('work-reports-hub');
      setStatus(`Ajajni fudhatameera: "${spoken}"`);
    };
    rec.onerror = () => {
      setListening(false);
      setStatus('Sagaleen hin dhaga’amne ykn hayyamni microphone cufameera.');
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[
          { code: 'om-ET', label: 'Afaan Oromoo' },
          { code: 'am-ET', label: 'አማርኛ (Amharic)' },
          { code: 'ti-ET', label: 'ትግርኛ (Tigrigna)' },
          { code: 'en-US', label: 'English' },
        ].map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => setLangCode(l.code)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
              langCode === l.code
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>
      <textarea
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-950 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        placeholder="Barreeffama dubbifamu ykn ajaja sagalee asitti barreessi..."
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={startListening}
          className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          {listening ? 'Dhaggeeffachaa...' : 'Sagaleen Dubbadhu (STT)'}
        </button>
        <button
          type="button"
          onClick={speak}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-950 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <Volume2 className="h-4 w-4" />
          Dubbisi (TTS)
        </button>
      </div>
      {status && (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
          {status}
        </p>
      )}
    </div>
  );
};

export const DigitalTwinPanel: React.FC = () => {
  const [city, setCity] = useState('Addis Ababa');
  const [layers, setLayers] = useState({
    roads: true,
    water: true,
    power: true,
    transport: true,
    construction: false,
  });

  const toggle = (k: keyof typeof layers) => setLayers((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {['Addis Ababa', 'Adama', 'Hawassa', 'Bahir Dar', 'Mekelle', 'Dire Dawa'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCity(c)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                city === c
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {([
          ['roads', 'Daandii (Roads)'],
          ['water', 'Bishaan (Water)'],
          ['power', 'Ibsaa (Power)'],
          ['transport', 'Geejjiba (Transport)'],
          ['construction', 'Ijaarsa (Construction)'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => toggle(key)}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
              layers[key]
                ? 'border-emerald-700 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-950 p-3 dark:border-slate-700">
        <div className="mb-2 flex items-center justify-between text-[11px] font-mono text-slate-200">
          <span>3D TWIN SCHEMATIC · {city.toUpperCase()}</span>
          <span>AUTHORIZED FEED: PENDING</span>
        </div>
        <svg viewBox="0 0 600 260" className="h-56 w-full" role="img" aria-label={`Digital Twin schematic for ${city}`}>
          {/* Isometric Base Plane */}
          <polygon points="300,20 560,130 300,240 40,130" fill="#0f172a" stroke="#334155" strokeWidth="2" />
          {/* Grid */}
          <g stroke="#1e293b" strokeWidth="1">
            <line x1="170" y1="75" x2="430" y2="185" />
            <line x1="105" y1="102" x2="365" y2="212" />
            <line x1="235" y1="47" x2="495" y2="157" />
            <line x1="430" y1="75" x2="170" y2="185" />
            <line x1="495" y1="102" x2="235" y2="212" />
            <line x1="365" y1="47" x2="105" y2="157" />
          </g>
          {/* 3D Buildings */}
          <g>
            <polygon points="270,115 300,100 330,115 300,130" fill="#334155" />
            <polygon points="270,115 300,130 300,165 270,150" fill="#1e293b" />
            <polygon points="330,115 300,130 300,165 330,150" fill="#475569" />

            <polygon points="205,125 225,115 245,125 225,135" fill="#475569" />
            <polygon points="205,125 225,135 225,160 205,150" fill="#1e293b" />
            <polygon points="245,125 225,135 225,160 245,150" fill="#334155" />

            <polygon points="365,120 385,110 405,120 385,130" fill="#475569" />
            <polygon points="365,120 385,130 385,168 365,158" fill="#0f766e" fillOpacity="0.55" />
            <polygon points="405,120 385,130 385,168 405,158" fill="#14b8a6" fillOpacity="0.45" />
          </g>
          {layers.roads && (
            <g stroke="#f8fafc" strokeWidth="4" strokeOpacity="0.85" fill="none">
              <path d="M 110 155 Q 300 130 490 105" />
              <path d="M 210 65 L 395 198" strokeWidth="3" strokeDasharray="6 4" />
            </g>
          )}
          {layers.water && (
            <g stroke="#38bdf8" strokeWidth="3" fill="none">
              <path d="M 145 92 Q 250 155 445 170" strokeDasharray="4 4" />
              <circle cx="145" cy="92" r="5" fill="#38bdf8" />
            </g>
          )}
          {layers.power && (
            <g stroke="#facc15" strokeWidth="2.5" fill="none">
              <polyline points="200,82 280,102 360,92 430,122" />
              <circle cx="280" cy="102" r="4" fill="#facc15" />
              <circle cx="360" cy="92" r="4" fill="#facc15" />
            </g>
          )}
          {layers.transport && (
            <g>
              <circle cx="255" cy="136" r="6" fill="#22c55e" />
              <circle cx="348" cy="123" r="6" fill="#22c55e" />
              <text x="262" y="140" fill="#bbf7d0" fontSize="9" fontFamily="monospace">
                LRT/BUS
              </text>
            </g>
          )}
          {layers.construction && (
            <g>
              <rect x="315" y="76" width="22" height="22" fill="#f97316" fillOpacity="0.7" stroke="#fdba74" />
              <text x="342" y="90" fill="#fed7aa" fontSize="9" fontFamily="monospace">
                SITE-01
              </text>
            </g>
          )}
        </svg>
      </div>
      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
        Hubachiisa: Fakkii qophii magaalaati; daataan IoT/GIS kallattii waliigaltee waajjira magaalaa hayyamame qofaan dhufa.
      </p>
    </div>
  );
};

export const PredictiveIntelligencePanel: React.FC<{ stats: PredictiveStats }> = ({ stats }) => {
  const ratio = stats.teachers > 0 ? Math.round(stats.students / stats.teachers) : stats.students;
  const openLoad = stats.serviceRequests + stats.feedbackTickets;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { label: 'Barattoota / Barsiisaa', value: `${ratio}:1`, note: ratio > 35 ? 'Barsiisota dabalataa barbaada' : 'Sadarkaa madaalawaa' },
          { label: 'Gaaffii Tajaajilaa Banaa', value: String(openLoad), note: openLoad > 10 ? 'Xiyyeeffannoo ariifachiisaa' : 'Gahumsa gaarii' },
          { label: 'Manneen Barnootaa', value: String(stats.schools), note: 'Daataa amma jiru irratti' },
          { label: 'Sochii Odiitii', value: String(stats.auditEvents), note: 'Hordoffii nageenyaa' },
        ].map((card) => (
          <div key={card.label} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">{card.label}</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-slate-100">{card.value}</p>
            <p className="mt-0.5 text-xs font-medium text-emerald-800 dark:text-emerald-400">{card.note}</p>
          </div>
        ))}
      </div>
      <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
        <Activity className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
        <p className="break-words">
          Tilmaamni armaan olii daataa sirna keessaa dhugaa amma jiru ({stats.students} barataa, {stats.teachers} barsiisaa, {stats.serviceRequests} gaaffii tajaajilaa) irratti hundaa’a.
        </p>
      </div>
    </div>
  );
};

export const JobMatchAiPanel: React.FC = () => {
  const [skillsInput, setSkillsInput] = useState('React, Accounting, Afaan Oromoo, Excel');
  const [fullName, setFullName] = useState('');

  const jobs = useMemo(() => {
    const tokens = skillsInput
      .toLowerCase()
      .split(/[,\s]+/)
      .filter((t) => t.length >= 2);
    const catalog = [
      { title: 'Frontend / Web Developer', req: ['react', 'typescript', 'web', 'coding', 'html', 'js'] },
      { title: 'Digital Finance & Accounting Officer', req: ['accounting', 'excel', 'finance', 'budget', 'audit'] },
      { title: 'Multilingual Citizen Support Officer', req: ['oromoo', 'amharic', 'english', 'support', 'communication'] },
      { title: 'Agriculture Data & Extension Advisor', req: ['farm', 'agriculture', 'data', 'excel', 'field'] },
    ];
    return catalog
      .map((job) => {
        const hits = job.req.filter((r) => tokens.some((t) => t.includes(r) || r.includes(t)));
        const score = Math.round((hits.length / job.req.length) * 100);
        return { ...job, hits, score };
      })
      .sort((a, b) => b.score - a.score);
  }, [skillsInput]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Maqaa guutuu (CV wixineef)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
        <input
          type="text"
          value={skillsInput}
          onChange={(e) => setSkillsInput(e.target.value)}
          placeholder="Dandeettii kee comma tiin addaan baasi..."
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>
      <div className="space-y-2">
        {jobs.map((j) => (
          <div key={j.title} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-slate-100">
                <Briefcase className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                {j.title}
              </p>
              <span className="font-mono text-sm font-bold tabular-nums text-emerald-800 dark:text-emerald-400">
                {j.score}% Match
              </span>
            </div>
            <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
              Barbaachisoo: {j.req.join(', ')}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

export const DocumentAiPanel: React.FC = () => {
  const [content, setContent] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const analysis = useMemo(() => {
    const trimmed = content.trim();
    if (!trimmed) return null;
    const words = trimmed.split(/\s+/);
    const sentences = trimmed.split(/[.!?]+/).filter((s) => s.trim().length > 0);
    const freq = new Map<string, number>();
    for (const w of words) {
      const clean = w.toLowerCase().replace(/[^a-z0-9\u1200-\u137f]/g, '');
      if (clean.length >= 5) freq.set(clean, (freq.get(clean) || 0) + 1);
    }
    const keywords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
    return {
      wordCount: words.length,
      charCount: trimmed.length,
      sentenceCount: sentences.length,
      summary: sentences.slice(0, 2).join('. ').trim() + (sentences.length > 0 ? '.' : ''),
      keywords,
      checks: [
        trimmed.length < 40 ? 'Barreeffamni gabaabaadha — bal’ina itti dabali.' : 'Dheerinni barreeffamaa gaariidha.',
        /\d{4}/.test(trimmed) ? 'Guyyaan/lakkoofsi waggaa argameera.' : 'Guyyaan ykn lakkoofsi waggaa hin argamne.',
      ],
    };
  }, [content]);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.type.startsWith('text/') || f.name.endsWith('.md') || f.name.endsWith('.csv') || f.name.endsWith('.json')) {
      setContent((await f.text()).slice(0, 20000));
    } else {
      setContent(`File selected: ${f.name} (${Math.round(f.size / 1024)} KB). Paste text content here for offline analysis.`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileRef} type="file" accept=".txt,.md,.csv,.json,text/*" onChange={onFile} className="hidden" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-950 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <Upload className="h-4 w-4" />
          Faayilii Text Fe’i (.txt / .csv / .md)
        </button>
      </div>
      <textarea
        rows={5}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Sanada ykn xalayaa qorachuu barbaaddu asitti barreessi ykn maxxansi..."
        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-950 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
      />
      {analysis && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-wrap gap-4 font-mono text-xs font-bold tabular-nums text-slate-950 dark:text-slate-100">
            <span>Words: {analysis.wordCount}</span>
            <span>Sentences: {analysis.sentenceCount}</span>
            <span>Chars: {analysis.charCount}</span>
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              Gabaabina (Summary)
            </p>
            <p className="mt-1 break-words text-xs font-medium text-slate-900 dark:text-slate-200">{analysis.summary}</p>
          </div>
          {analysis.keywords.length > 0 && (
            <p className="break-words text-xs font-medium text-slate-800 dark:text-slate-300">
              <span className="font-bold">Jechoota ijoo:</span> {analysis.keywords.join(' · ')}
            </p>
          )}
          <div className="space-y-1">
            {analysis.checks.map((c) => (
              <p key={c} className="flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-200">
                <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                {c}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const OpenDataPanel: React.FC<{ stats: PredictiveStats }> = ({ stats }) => {
  const download = (format: 'json' | 'csv') => {
    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'ETHIOPIA SMART NATIONS X — Public Aggregated Stats',
      metrics: stats,
    };
    const text =
      format === 'json'
        ? JSON.stringify(payload, null, 2)
        : ['metric,value', ...Object.entries(stats).map(([k, v]) => `${k},${v}`)].join('\n');
    const blob = new Blob([text], { type: format === 'json' ? 'application/json' : 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `esnx-open-data.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {Object.entries(stats).map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[11px] font-bold uppercase text-slate-700 dark:text-slate-300">{k}</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-slate-100">{v}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => download('json')}
          className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
        >
          <Download className="h-4 w-4" />
          Download JSON
        </button>
        <button
          type="button"
          onClick={() => download('csv')}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-950 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <Download className="h-4 w-4" />
          Download CSV
        </button>
      </div>
    </div>
  );
};
