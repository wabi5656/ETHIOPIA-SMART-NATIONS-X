import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, CheckCircle2, Info, Mic, MicOff, ShieldAlert, Sparkles, Volume2 } from 'lucide-react';
import type { AiAssistanceEntry, AuthState, Language } from '../../types/uems.ts';

interface AIAssistantViewProps {
  auth: AuthState;
  language: Language;
  aiLogs: AiAssistanceEntry[];
  onGenerateAi: (payload: {
    domain?: AiAssistanceEntry['domain'];
    taskType: AiAssistanceEntry['taskType'];
    language: Language | 'ti';
    subject: string;
    prompt: string;
  }) => Promise<{ ok: boolean; entry?: AiAssistanceEntry; error?: string }>;
  onMarkReviewed: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onRequireAuth: () => void;
}

const PRESET_PROMPTS: {
  label: string;
  domain: NonNullable<AiAssistanceEntry['domain']>;
  taskType: AiAssistanceEntry['taskType'];
  subject: string;
  prompt: string;
}[] = [
  {
    label: 'Agri: Teff Moisture & Planting',
    domain: 'agriculture',
    taskType: 'agricultural_advisory',
    subject: 'Oromia Highland Teff Agronomy',
    prompt: 'What moisture conservation and soil preparation practices support Magna White Teff under variable early rainfall?',
  },
  {
    label: 'Civic: Public Service Navigation',
    domain: 'national_services',
    taskType: 'public_service_navigation',
    subject: 'Civil Residency & Temporary Service ID',
    prompt: 'Explain how a resident without a National ID can apply for kebele residency verification using a Temporary Service ID.',
  },
  {
    label: 'Economy: Market Price Forecast',
    domain: 'economy',
    taskType: 'predictive_analytics',
    subject: 'Regional Grain & TVET Employment Trends',
    prompt: 'Summarize key uncertainty factors when interpreting regional cereal price movements and youth TVET placement demand.',
  },
  {
    label: 'Education: STEM Study Notes',
    domain: 'education',
    taskType: 'study_notes',
    subject: 'Grade 11 Physics — Electromagnetism',
    prompt: 'Create concise revision notes on Faraday law of induction with two classroom examples.',
  },
];

const SPEECH_LOCALE: Record<Language | 'ti', string> = {
  en: 'en-US',
  om: 'om-ET',
  am: 'am-ET',
  ti: 'ti-ET',
};

export const AIAssistantView: React.FC<AIAssistantViewProps> = ({
  auth,
  language,
  aiLogs,
  onGenerateAi,
  onMarkReviewed,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [domain, setDomain] = useState<NonNullable<AiAssistanceEntry['domain']>>('national_services');
  const [taskType, setTaskType] = useState<AiAssistanceEntry['taskType']>('public_service_navigation');
  const [aiLang, setAiLang] = useState<Language | 'ti'>(language);
  const [subject, setSubject] = useState('National Public Service & Agriculture Desk');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canReview = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'registrar',
    'teacher',
    'exam_officer',
    'university_admin',
  ].includes(auth.role);

  const handleTaskChange = (nextTask: AiAssistanceEntry['taskType']) => {
    setTaskType(nextTask);
    if (nextTask === 'agricultural_advisory') setDomain('agriculture');
    else if (nextTask === 'public_service_navigation' || nextTask === 'document_classification')
      setDomain('national_services');
    else if (nextTask === 'economic_analysis' || nextTask === 'predictive_analytics')
      setDomain('economy');
    else setDomain('education');
  };

  const applyPreset = (preset: (typeof PRESET_PROMPTS)[number]) => {
    setDomain(preset.domain);
    setTaskType(preset.taskType);
    setSubject(preset.subject);
    setPrompt(preset.prompt);
    setErrorMsg(null);
  };

  const handleVoiceInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNote(
        'Browser microphone speech recognition is unavailable in this environment; type your English, Afaan Oromoo, or Amharic question directly.',
      );
      return;
    }

    try {
      const recognition = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      recognition.lang = SPEECH_LOCALE[aiLang];
      recognition.interimResults = false;
      setListening(true);
      setVoiceNote(`Listening (${SPEECH_LOCALE[aiLang]})...`);
      recognition.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
          setVoiceNote('Voice prompt transcribed.');
        }
      };
      recognition.onerror = () => {
        setListening(false);
        setVoiceNote('Microphone access declined or speech recognition failed.');
      };
      recognition.onend = () => setListening(false);
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNote('Unable to start microphone input in this browser.');
    }
  };

  const handleSpeakResponse = (text: string, entryLang: Language | 'ti') => {
    if (!('speechSynthesis' in window)) {
      setVoiceNote('Browser text-to-speech playback is not supported in this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 600));
    utterance.lang = SPEECH_LOCALE[entryLang];
    window.speechSynthesis.speak(utterance);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.authenticated) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res = await onGenerateAi({
      domain,
      taskType,
      language: aiLang,
      subject,
      prompt,
    });
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'AI service could not complete this request.');
      return;
    }
    setPrompt('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t('ai.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('ai.subtitle')}
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          OM · EN · AM
        </span>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {t('common.humanReviewRequired')}
        </div>
        <p className="mt-1 leading-relaxed">
          {t('ai.uncertaintyBanner')}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('ai.quickPrompts')}</span>
          {PRESET_PROMPTS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('ai.domainLabel')}
            </label>
            <select
              value={domain}
              onChange={(e) => setDomain(e.target.value as NonNullable<AiAssistanceEntry['domain']>)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="national_services">{t('nav.national-services')}</option>
              <option value="agriculture">{t('nav.agriculture')}</option>
              <option value="economy">{t('nav.analytics')}</option>
              <option value="education">{t('nav.education-bridge')}</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('ai.modeLabel')}
            </label>
            <select
              value={taskType}
              onChange={(e) => handleTaskChange(e.target.value as AiAssistanceEntry['taskType'])}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <optgroup label="ESN-X">
                <option value="public_service_navigation">Public Service Navigation</option>
                <option value="agricultural_advisory">Agricultural Advisory</option>
                <option value="economic_analysis">Economic Data Analysis</option>
                <option value="document_classification">Document Classification</option>
                <option value="predictive_analytics">Predictive Analytics</option>
              </optgroup>
              <optgroup label="UEMS X">
                <option value="lesson_explanation">Explain Lesson Concept</option>
                <option value="study_notes">Generate Study Notes</option>
                <option value="practice_questions">Practice Questions &amp; Keys</option>
                <option value="lesson_plan">Teacher Lesson Plan</option>
                <option value="progress_analysis">Academic Progress Analysis</option>
                <option value="assessment_generation">Assessment &amp; Rubric Generator</option>
                <option value="automatic_grading">Advisory Auto-Grading (Rubric)</option>
                <option value="multilingual_translation">Multilingual Translation (OM/EN/AM/TI)</option>
                <option value="voice_assistant">Voice-Friendly Assistant</option>
                <option value="institutional_decision_support">Institutional Decision Support</option>
              </optgroup>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('ai.outputLangLabel')}
            </label>
            <select
              value={aiLang}
              onChange={(e) => setAiLang(e.target.value as Language | 'ti')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="om">Afaan Oromoo</option>
              <option value="en">English</option>
              <option value="am">አማርኛ (Amharic)</option>
              <option value="ti">ትግርኛ (Tigrinya)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('ai.subjectLabel')}
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              required
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('ai.promptLabel')}
            </label>
            <button
              type="button"
              onClick={handleVoiceInput}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                listening
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/30 dark:text-rose-300'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
              }`}
            >
              {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{listening ? t('ai.stopListening') : t('ai.voiceInput')}</span>
            </button>
          </div>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('ai.promptPlaceholder')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            required
          />
          {voiceNote && (
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{voiceNote}</p>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>{busy ? t('ai.generating') : t('ai.askAi')}</span>
          </button>
        </div>
      </form>

      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t('ai.historyTitle')} ({aiLogs.length})
        </h3>
        {aiLogs.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            {t('ai.noHistory')}
          </div>
        ) : (
          aiLogs.map((entry) => (
            <div
              key={entry.id}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Bot className="h-4 w-4 text-emerald-600" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {entry.subject}
                  </span>
                  <span className="font-mono text-xs uppercase text-slate-500 dark:text-slate-400">
                    {(entry.domain || 'education').replace(/_/g, ' ')} · {entry.taskType.replace(/_/g, ' ')} · {entry.language}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSpeakResponse(entry.response, entry.language)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {t('ai.readAloud')}
                  </button>
                  {entry.educatorReviewed ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t('ai.reviewedBy')}: {entry.reviewedBy}
                    </span>
                  ) : (
                    canReview && (
                      <button
                        type="button"
                        onClick={() => void onMarkReviewed(entry.id)}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                      >
                        {t('ai.markReviewed')}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {entry.prompt}
              </div>

              <div className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                {entry.response}
              </div>

              {entry.uncertaintyNote && (
                <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{entry.uncertaintyNote}</span>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
