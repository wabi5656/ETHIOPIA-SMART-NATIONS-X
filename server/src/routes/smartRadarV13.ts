import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { authenticate, type AuthRequest } from '../auth.ts';
import {
  decryptSensitiveField,
  encryptSensitiveField,
  makeId,
  readDb,
  sha256Hex,
  writeDb,
  type PersistedDatabase,
} from '../db.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import type {
  RadarActionItem,
  RadarDiscussionCategory,
  RadarTranscriptSegment,
  SmartRadarSessionRecord,
  SmartRadarXState,
} from '../../../src/types/smartRadarV13.ts';

export const smartRadarV13Router = express.Router();

const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'radar-v13-write' });
const aiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'radar-v13-ai' });

const ADMIN_ROLES = new Set<string>([
  'national_admin',
  'regional_admin',
  'director',
  'school_admin',
]);

const VALID_CATEGORIES = new Set<RadarDiscussionCategory>([
  'education',
  'business',
  'transport',
  'government_services',
  'meetings',
  'consumer_complaints',
  'agriculture',
  'healthcare_admin',
  'community',
  'other',
]);

function nowIso(): string {
  return new Date().toISOString();
}

function clean(val: unknown, max = 300): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
}

function ensureState(db: PersistedDatabase): SmartRadarXState {
  if (!db.smartRadarXState) {
    db.smartRadarXState = { sessions: [], auditLogs: [] };
  }
  if (!Array.isArray(db.smartRadarXState.sessions)) db.smartRadarXState.sessions = [];
  if (!Array.isArray(db.smartRadarXState.auditLogs)) db.smartRadarXState.auditLogs = [];
  return db.smartRadarXState;
}

function logAudit(
  s: SmartRadarXState,
  req: AuthRequest,
  action: string,
  details: string,
  sessionId?: string,
) {
  s.auditLogs.unshift({
    id: makeId('rx-aud'),
    sessionId,
    actorAccountId: req.user?.sub || 'system',
    actorRole: req.user?.role || 'system',
    action,
    details: details.slice(0, 320),
    createdAt: nowIso(),
  });
  if (s.auditLogs.length > 350) s.auditLogs.length = 350;
}

function canAccessSession(session: SmartRadarSessionRecord, userSub: string, userRole: string): boolean {
  if (session.ownerAccountId === userSub) return true;
  if (session.authorizedParticipantRefs.includes(userSub)) return true;
  if (ADMIN_ROLES.has(userRole) && session.environmentType !== 'general') return true;
  return false;
}

// ---------------------------------------------------------------------------
// PURE TESTABLE HELPERS
// ---------------------------------------------------------------------------
export function extractUncertainWords(transcript: string): string[] {
  const found = new Set<string>();
  const bracketMatches = transcript.match(/\[uncertain:([^\]]+)\]/gi) || [];
  for (const m of bracketMatches) {
    const inner = m.replace(/^\[uncertain:/i, '').replace(/\]$/, '').trim();
    if (inner) found.add(inner);
  }
  const qMatches = transcript.match(/\b[\p{L}\p{N}-]+\(\?\)/gu) || [];
  for (const m of qMatches) {
    found.add(m);
  }
  return Array.from(found).slice(0, 30);
}

export function classifyDiscussionHeuristic(text: string): RadarDiscussionCategory {
  const lower = text.toLowerCase();
  if (/(school|student|teacher|exam|curriculum|barnoota|barataa|ትምህርት|ተማሪ)/.test(lower)) return 'education';
  if (/(bus|taxi|fare|traffic|road|geejjib|konkolaat|ትራንስፖርት|ታሪፍ)/.test(lower)) return 'transport';
  if (/(complaint|overcharg|refund|komii|price|scam|ቅሬታ)/.test(lower)) return 'consumer_complaints';
  if (/(crop|farm|harvest|soil|qonna|midhaan|ግብርና)/.test(lower)) return 'agriculture';
  if (/(clinic|hospital|patient|health|fayyaa|yaala|ጤና)/.test(lower)) return 'healthcare_admin';
  if (/(permit|ministry|tax|service|citizen|mootummaa|መንግስት)/.test(lower)) return 'government_services';
  if (/(invoice|sales|market|profit|business|daldala|ንግድ)/.test(lower)) return 'business';
  if (/(community|neighbor|water|hawaasa|ማህበረሰብ)/.test(lower)) return 'community';
  if (/(meeting|agenda|action item|minutes|marii|ስብሰባ)/.test(lower)) return 'meetings';
  return 'other';
}

export function extractMeetingIntelligenceHeuristic(text: string, titleHint: string) {
  const lines = text
    .split(/[\n\r]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const questionsRaised = lines.filter((l) => l.includes('?')).slice(0, 8);
  const decisionsRecorded = lines
    .filter((l) => /^(decision|agreed|resolved|murtee|ውሳኔ)\s*:/i.test(l))
    .map((l) => l.replace(/^(decision|agreed|resolved|murtee|ውሳኔ)\s*:/i, '').trim())
    .filter(Boolean)
    .slice(0, 8);

  const actionItems: RadarActionItem[] = lines
    .filter((l) => /^(action|todo|task|hojii|ተግባር)\s*:/i.test(l))
    .map((l) => {
      const cleaned = l.replace(/^(action|todo|task|hojii|ተግባር)\s*:/i, '').trim();
      const ownerMatch = cleaned.match(/owner\s*[:=]\s*([^;|,]+)/i);
      const dueMatch = cleaned.match(/due\s*[:=]\s*(\d{4}-\d{2}-\d{2})/i);
      return {
        id: makeId('act'),
        task: cleaned,
        ownerExplicit: ownerMatch ? ownerMatch[1].trim() : undefined,
        dueDateExplicit: dueMatch ? dueMatch[1].trim() : undefined,
        status: 'pending' as const,
      };
    })
    .slice(0, 10);

  const firstSentence = lines.slice(0, 2).join(' ').slice(0, 280);
  return {
    title: titleHint || lines[0]?.slice(0, 80) || 'Authorized Discussion Session',
    summary: firstSentence || 'No transcript content provided yet.',
    mainTopics: [classifyDiscussionHeuristic(text)],
    questionsRaised,
    decisionsRecorded,
    actionItems,
  };
}

function hydrateSessionForClient(session: SmartRadarSessionRecord) {
  const decrypted = session.transcriptEncrypted
    ? decryptSensitiveField(session.transcriptEncrypted)
    : '';
  return {
    ...session,
    transcriptEncrypted: undefined,
    transcriptText: session.processingStatus === 'deleted' ? '' : (decrypted || ''),
    encryptionVerified: Boolean(session.transcriptEncrypted),
  };
}

// ---------------------------------------------------------------------------
// PUBLIC STATUS (NEVER EXPOSES PRIVATE TRANSCRIPTS)
// ---------------------------------------------------------------------------
smartRadarV13Router.get('/smart-radar-x/capabilities', (_req, res) => {
  const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
  res.json({
    version: 'ESN-X v13.0 — Ethio Smart Radar X',
    consentPolicy: 'Explicit informed participant consent is mandatory before any recording or processing starts. Zero secret microphone monitoring.',
    speakerIdentificationPolicy: 'Disabled by default and strictly prohibited without explicit legal basis.',
    transcriptionProviders: {
      geminiTranscribeConfigured: hasGemini,
      browserWebSpeechNote: 'Client browser Web Speech API may be available on supported Chrome/Android devices for manual live dictation.',
      fallbackMode: 'Manual transcript input and correction always available when external ASR is unavailable.',
      externalDependencyNote: hasGemini
        ? 'GEMINI_API_KEY is configured for server-side classification, summaries, and uploaded audio transcription (gemini-3.5-transcribe).'
        : 'GEMINI_API_KEY is NOT configured; deterministic classification/extraction fallback is active and cloud STT is unavailable.',
    },
    categories: Array.from(VALID_CATEGORIES),
  });
});

// ---------------------------------------------------------------------------
// AUTHORIZED SESSIONS LIST & SEARCH
// ---------------------------------------------------------------------------
smartRadarV13Router.get('/smart-radar-x/sessions', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const q = clean(req.query.q, 120).toLowerCase();
  const cat = clean(req.query.category, 40);
  const actionFilter = clean(req.query.actionStatus, 20);

  const visible = s.sessions
    .filter((ses) => ses.processingStatus !== 'deleted' && canAccessSession(ses, req.user!.sub, req.user!.role))
    .map(hydrateSessionForClient)
    .filter((ses) => {
      if (cat && ses.category !== cat) return false;
      if (q) {
        const hay = `${ses.title} ${ses.summary} ${ses.transcriptText} ${ses.mainTopics.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (actionFilter === 'pending') {
        return ses.actionItems.some((a) => a.status === 'pending');
      }
      if (actionFilter === 'completed') {
        return ses.actionItems.length > 0 && ses.actionItems.every((a) => a.status === 'completed');
      }
      return true;
    });

  res.json({ sessions: visible, auditLogs: s.auditLogs.filter((a) => a.actorAccountId === req.user!.sub || ADMIN_ROLES.has(req.user!.role)).slice(0, 40) });
});

// ---------------------------------------------------------------------------
// CREATE SESSION (CONSENT GATE)
// ---------------------------------------------------------------------------
smartRadarV13Router.post('/smart-radar-x/sessions', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = clean(req.body?.title, 140) || 'Authorized Discussion';
  const environmentType = (['general', 'school_child_safe', 'institutional'].includes(req.body?.environmentType)
    ? req.body.environmentType
    : 'general') as SmartRadarSessionRecord['environmentType'];
  const consentObtained = req.body?.consentObtained === true;
  const consentNote = clean(req.body?.consentNote, 300);
  const transcriptionOnlyMode = environmentType === 'school_child_safe' ? true : req.body?.transcriptionOnlyMode !== false;
  const audioRetained = environmentType === 'school_child_safe' ? false : !transcriptionOnlyMode && Boolean(req.body?.audioRetained);
  const retentionDays = Math.min(365, Math.max(1, Math.round(Number(req.body?.retentionDays) || 30)));
  const category = (VALID_CATEGORIES.has(req.body?.category) ? req.body.category : 'meetings') as RadarDiscussionCategory;

  const expiresAt = new Date(Date.now() + retentionDays * 86_400_000).toISOString();
  const session: SmartRadarSessionRecord = {
    id: makeId('rx'),
    sessionCode: `SRX-${Date.now().toString(36).toUpperCase().slice(-6)}`,
    title,
    category,
    categoryVerifiedByUser: false,
    languageCode: (['om', 'am', 'en', 'other'].includes(req.body?.languageCode) ? req.body.languageCode : 'om') as SmartRadarSessionRecord['languageCode'],
    environmentType,
    consentObtained,
    consentNote: consentNote || (consentObtained ? 'Explicit participant consent recorded.' : 'Awaiting participant consent.'),
    consentParticipantCount: Math.max(0, Math.round(Number(req.body?.consentParticipantCount) || 1)),
    transcriptionOnlyMode,
    audioRetained,
    retentionDays,
    speakerIdRecognitionEnabled: false,
    processingStatus: 'idle',
    transcriptSegments: [],
    transcriptUncertainTerms: [],
    summary: '',
    mainTopics: [],
    questionsRaised: [],
    decisionsRecorded: [],
    actionItems: [],
    ownerAccountId: req.user!.sub,
    authorizedParticipantRefs: [req.user!.sub],
    expiresAt,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };

  s.sessions.unshift(session);
  logAudit(s, req, 'radar.session_created', `consent=${consentObtained}, env=${environmentType}, retention=${retentionDays}d`, session.id);
  writeDb(db);
  res.status(201).json({ session: hydrateSessionForClient(session) });
});

// ---------------------------------------------------------------------------
// EXPLICIT START / PAUSE / STOP (REJECTS WITHOUT CONSENT)
// ---------------------------------------------------------------------------
smartRadarV13Router.post('/smart-radar-x/sessions/:id/state', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ses = s.sessions.find((x) => x.id === req.params.id);
  if (!ses || ses.processingStatus === 'deleted') {
    res.status(404).json({ error: 'Radar session not found.' });
    return;
  }
  if (!canAccessSession(ses, req.user!.sub, req.user!.role)) {
    res.status(403).json({ error: 'Unauthorized access to this Radar session.' });
    return;
  }

  const nextState = clean(req.body?.status, 20);
  if (!['active', 'paused', 'stopped'].includes(nextState)) {
    res.status(400).json({ error: 'Status must be active, paused, or stopped.' });
    return;
  }
  if (nextState === 'active' && !ses.consentObtained) {
    res.status(403).json({ error: 'Participant consent MUST be verified before starting speech detection or recording.' });
    return;
  }
  if (nextState === 'active' && !ses.startedAt) ses.startedAt = nowIso();
  if (nextState === 'stopped') ses.endedAt = nowIso();
  ses.processingStatus = nextState as SmartRadarSessionRecord['processingStatus'];
  ses.updatedAt = nowIso();
  logAudit(s, req, `radar.session_${nextState}`, `status=${nextState}`, ses.id);
  writeDb(db);
  res.json({ session: hydrateSessionForClient(ses) });
});

// ---------------------------------------------------------------------------
// UPLOAD AUDIO FOR TRANSCRIPTION (ONLY IF GEMINI_API_KEY + CONSENT)
// ---------------------------------------------------------------------------
smartRadarV13Router.post('/smart-radar-x/sessions/:id/transcribe-audio', authenticate, aiLimiter, async (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ses = s.sessions.find((x) => x.id === req.params.id);
  if (!ses || ses.processingStatus === 'deleted') {
    res.status(404).json({ error: 'Radar session not found.' });
    return;
  }
  if (!canAccessSession(ses, req.user!.sub, req.user!.role)) {
    res.status(403).json({ error: 'Unauthorized access to this Radar session.' });
    return;
  }
  if (!ses.consentObtained) {
    res.status(403).json({ error: 'Cannot transcribe audio without verified participant consent.' });
    return;
  }
  const client = getGeminiClient();
  if (!client) {
    res.status(503).json({
      error: 'External speech-to-text provider (GEMINI_API_KEY) is not configured on this server. Use browser dictation or manual transcript input.',
      manualFallbackAllowed: true,
    });
    return;
  }
  const audioBase64 = clean(req.body?.audioBase64, 4_000_000);
  const mimeType = clean(req.body?.mimeType, 60) || 'audio/webm';
  if (!audioBase64) {
    res.status(400).json({ error: 'audioBase64 payload is required.' });
    return;
  }

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        { type: 'text', text: `Transcribe accurately in ${ses.languageCode}. Wrap unclear words in [uncertain: word]. Do not invent words.` },
        { type: 'audio', data: audioBase64, mime_type: mimeType },
      ] as unknown as string,
      store: false,
    });
    const transcriptText = (interaction as { output_text?: string }).output_text?.trim() || '';
    if (!transcriptText) {
      res.status(502).json({ error: 'Transcription provider returned empty output.' });
      return;
    }
    ses.transcriptEncrypted = encryptSensitiveField(transcriptText);
    ses.transcriptSha256 = sha256Hex(transcriptText);
    ses.transcriptUncertainTerms = extractUncertainWords(transcriptText);
    ses.transcriptSegments = [{ timestampSec: 0, text: transcriptText, uncertainWords: ses.transcriptUncertainTerms }];
    ses.aiProviderUsed = 'gemini-3.5-transcribe';
    ses.updatedAt = nowIso();
    logAudit(s, req, 'radar.audio_transcribed', `bytes=${audioBase64.length}, audioRetained=${ses.audioRetained}`, ses.id);
    writeDb(db);
    res.json({ session: hydrateSessionForClient(ses) });
  } catch (err) {
    console.error('Smart Radar X audio transcription error:', err);
    res.status(502).json({ error: 'Speech-to-text request failed. Try shorter audio or manual dictation.' });
  }
});

// ---------------------------------------------------------------------------
// SAVE / CORRECT TRANSCRIPT & RUN AI MEETING INTELLIGENCE
// ---------------------------------------------------------------------------
smartRadarV13Router.post('/smart-radar-x/sessions/:id/analyze', authenticate, aiLimiter, async (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ses = s.sessions.find((x) => x.id === req.params.id);
  if (!ses || ses.processingStatus === 'deleted') {
    res.status(404).json({ error: 'Radar session not found.' });
    return;
  }
  if (!canAccessSession(ses, req.user!.sub, req.user!.role)) {
    res.status(403).json({ error: 'Unauthorized access to this Radar session.' });
    return;
  }
  if (!ses.consentObtained) {
    res.status(403).json({ error: 'Participant consent must be recorded before processing transcript.' });
    return;
  }

  const incomingText = typeof req.body?.transcriptText === 'string' ? req.body.transcriptText.trim().slice(0, 20000) : '';
  const currentText = incomingText || (ses.transcriptEncrypted ? decryptSensitiveField(ses.transcriptEncrypted) || '' : '');
  if (!currentText || currentText.length < 6) {
    res.status(400).json({ error: 'Transcript text (at least 6 characters) is required to run intelligence analysis.' });
    return;
  }

  const uncertainTerms = extractUncertainWords(currentText);
  ses.transcriptEncrypted = encryptSensitiveField(currentText);
  ses.transcriptSha256 = sha256Hex(currentText);
  ses.transcriptUncertainTerms = uncertainTerms;
  ses.transcriptSegments = (currentText as string)
    .split(/\n+/)
    .map((line: string, idx: number) => ({ timestampSec: idx * 15, text: line.trim(), uncertainWords: extractUncertainWords(line) }))
    .filter((seg: RadarTranscriptSegment) => seg.text.length > 0)
    .slice(0, 120);

  let classifiedCategory = classifyDiscussionHeuristic(currentText);
  const heuristic = extractMeetingIntelligenceHeuristic(currentText, ses.title);
  let summary: string = heuristic.summary;
  let mainTopics: string[] = [...heuristic.mainTopics];
  let questionsRaised = heuristic.questionsRaised;
  let decisionsRecorded = heuristic.decisionsRecorded;
  let actionItems = heuristic.actionItems;
  let providerUsed = 'deterministic_heuristic_no_api_key';

  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = [
        `Analyze this authorized discussion transcript (language: ${ses.languageCode}).`,
        'Return STRICT JSON with keys: category (one of education,business,transport,government_services,meetings,consumer_complaints,agriculture,healthcare_admin,community,other), summary (string), mainTopics (string[]), questionsRaised (string[]), decisionsRecorded (string[] - ONLY explicitly stated decisions, else []), actionItems ({task:string, ownerExplicit?:string, dueDateExplicit?:string}[] - NEVER invent owners or dates).',
        `TRANSCRIPT:\n${currentText.slice(0, 12000)}`,
      ].join('\n\n');
      const interaction = await client.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: 'Return valid JSON only. Never invent decisions, owners, or dates not explicitly present in the transcript.',
        store: false,
      });
      const raw = (interaction as { output_text?: string }).output_text?.trim() || '';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
        if (typeof parsed.category === 'string' && VALID_CATEGORIES.has(parsed.category as RadarDiscussionCategory)) {
          classifiedCategory = parsed.category as RadarDiscussionCategory;
        }
        if (typeof parsed.summary === 'string' && parsed.summary.trim()) summary = parsed.summary.trim().slice(0, 800);
        if (Array.isArray(parsed.mainTopics)) mainTopics = parsed.mainTopics.map((x) => clean(x, 80)).filter(Boolean).slice(0, 8);
        if (Array.isArray(parsed.questionsRaised)) questionsRaised = parsed.questionsRaised.map((x) => clean(x, 220)).filter(Boolean).slice(0, 10);
        if (Array.isArray(parsed.decisionsRecorded)) decisionsRecorded = parsed.decisionsRecorded.map((x) => clean(x, 260)).filter(Boolean).slice(0, 10);
        if (Array.isArray(parsed.actionItems)) {
          actionItems = parsed.actionItems
            .map((x) => {
              const obj = x as Record<string, unknown>;
              return {
                id: makeId('act'),
                task: clean(obj?.task, 240),
                ownerExplicit: clean(obj?.ownerExplicit, 100) || undefined,
                dueDateExplicit: clean(obj?.dueDateExplicit, 20) || undefined,
                status: 'pending' as const,
              };
            })
            .filter((a) => a.task.length > 0)
            .slice(0, 12);
        }
        providerUsed = 'gemini-helium';
      }
    } catch (err) {
      console.error('Smart Radar X analysis Gemini error:', err);
    }
  }

  if (!ses.categoryVerifiedByUser) ses.category = classifiedCategory;
  ses.summary = summary;
  ses.mainTopics = mainTopics;
  ses.questionsRaised = questionsRaised;
  ses.decisionsRecorded = decisionsRecorded;
  ses.actionItems = actionItems;
  ses.processingStatus = 'processed';
  ses.aiProviderUsed = providerUsed;
  ses.updatedAt = nowIso();

  logAudit(s, req, 'radar.session_analyzed', `category=${ses.category}, provider=${providerUsed}, uncertain=${uncertainTerms.length}`, ses.id);
  writeDb(db);
  res.json({ session: hydrateSessionForClient(ses) });
});

// ---------------------------------------------------------------------------
// REVIEW / CORRECT CATEGORY & TOGGLE ACTION ITEMS
// ---------------------------------------------------------------------------
smartRadarV13Router.patch('/smart-radar-x/sessions/:id', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ses = s.sessions.find((x) => x.id === req.params.id);
  if (!ses || ses.processingStatus === 'deleted') {
    res.status(404).json({ error: 'Radar session not found.' });
    return;
  }
  if (!canAccessSession(ses, req.user!.sub, req.user!.role)) {
    res.status(403).json({ error: 'Unauthorized access.' });
    return;
  }
  if (typeof req.body?.category === 'string' && VALID_CATEGORIES.has(req.body.category as RadarDiscussionCategory)) {
    ses.category = req.body.category as RadarDiscussionCategory;
    ses.categoryVerifiedByUser = true;
  }
  if (typeof req.body?.toggleActionId === 'string') {
    const item = ses.actionItems.find((a) => a.id === req.body.toggleActionId);
    if (item) item.status = item.status === 'completed' ? 'pending' : 'completed';
  }
  ses.updatedAt = nowIso();
  logAudit(s, req, 'radar.session_updated', `category=${ses.category} (verified=${ses.categoryVerifiedByUser})`, ses.id);
  writeDb(db);
  res.json({ session: hydrateSessionForClient(ses) });
});

// ---------------------------------------------------------------------------
// PERMANENT DELETE & PURGE TRANSCRIPT
// ---------------------------------------------------------------------------
smartRadarV13Router.delete('/smart-radar-x/sessions/:id', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const ses = s.sessions.find((x) => x.id === req.params.id);
  if (!ses) {
    res.status(404).json({ error: 'Radar session not found.' });
    return;
  }
  if (ses.ownerAccountId !== req.user!.sub && !ADMIN_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Only the session owner or an authorized administrator may delete this record.' });
    return;
  }
  ses.processingStatus = 'deleted';
  ses.transcriptEncrypted = undefined;
  ses.transcriptSegments = [];
  ses.transcriptUncertainTerms = [];
  ses.summary = '';
  ses.mainTopics = [];
  ses.questionsRaised = [];
  ses.decisionsRecorded = [];
  ses.actionItems = [];
  ses.updatedAt = nowIso();
  logAudit(s, req, 'radar.session_deleted', 'Encrypted transcript and meeting content permanently purged.', ses.id);
  writeDb(db);
  res.json({ deleted: true, id: ses.id });
});
