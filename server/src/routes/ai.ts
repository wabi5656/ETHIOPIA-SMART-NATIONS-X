import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { appendAudit, makeId, readDb, writeDb } from '../db.ts';
import { getLocalizedMessage, resolveRequestLang } from '../i18n/messages.ts';
import type { AiAssistanceEntry } from '../../../src/types/uems.ts';

export const aiRouter = express.Router();

function sanitizeText(value: unknown, maxLen = 1000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const LANGUAGE_LABELS: Record<'en' | 'om' | 'am' | 'ti', string> = {
  en: 'English',
  om: 'Afaan Oromoo',
  am: 'Amharic (አማርኛ)',
  ti: 'Tigrinya (ትግርኛ)',
};

const TASK_GUIDANCE: Record<AiAssistanceEntry['taskType'], string> = {
  lesson_explanation:
    'Explain the curriculum concept clearly step by step with concrete examples suited for Ethiopian students.',
  study_notes:
    'Create structured revision study notes with key definitions, formulas or principles, and summary takeaways.',
  practice_questions:
    'Generate 5 graded practice questions with brief answer keys so students can check understanding.',
  lesson_plan:
    'Draft a structured teacher lesson plan including learning objectives, warm-up, instruction, group activity, and formative check.',
  progress_analysis:
    'Provide advisory academic progress analysis, study recommendations, and intervention suggestions for educator review.',
  public_service_navigation:
    'Guide Ethiopian citizens clearly through public service eligibility, required documents, regional offices, and non-discriminatory support channels (including Temporary Service IDs).',
  agricultural_advisory:
    'Provide evidence-based Ethiopian agronomy guidance, crop moisture/soil management tips, and post-harvest preservation advice tailored to regional conditions. Clarify when local extension agent inspection is required.',
  economic_analysis:
    'Analyze Ethiopian sectoral, market price, or regional employment indicators objectively while stating data limitations, sample assumptions, and confidence caveats.',
  document_classification:
    'Classify and summarize administrative, educational, or cooperative request documents into structured triage categories without issuing automated service denials.',
  predictive_analytics:
    'Present scenario-based trend projections with explicit uncertainty bounds, key risk assumptions, and mandatory human officer verification before policy or allocation decisions.',
  assessment_generation:
    'Generate balanced, curriculum-aligned formative or summative assessments with clear scoring rubrics, Bloom taxonomy levels, and answer keys for human teacher approval before publishing.',
  automatic_grading:
    'Evaluate student responses against the teacher-provided rubric, return an advisory score breakdown with constructive strengths/gaps feedback, and clearly flag that final marks require human educator sign-off.',
  multilingual_translation:
    'Accurately translate educational, civic, or administrative text across English, Afaan Oromoo (Qubee standard with proper glottal apostrophes), Amharic, and Tigrinya while preserving key technical terms.',
  voice_assistant:
    'Provide a concise, spoken-friendly answer (short clear sentences, easy to read aloud via text-to-speech) tailored for hands-free navigation and visually impaired learners.',
  institutional_decision_support:
    'Synthesize school or regional operational trade-offs into structured options with evidence needed, equity risks, cost considerations, and explicit human executive oversight recommendations.',
};

const VALID_TASKS: AiAssistanceEntry['taskType'][] = [
  'lesson_explanation',
  'study_notes',
  'practice_questions',
  'lesson_plan',
  'progress_analysis',
  'public_service_navigation',
  'agricultural_advisory',
  'economic_analysis',
  'document_classification',
  'predictive_analytics',
  'assessment_generation',
  'automatic_grading',
  'multilingual_translation',
  'voice_assistant',
  'institutional_decision_support',
];

function inferDomain(
  taskType: AiAssistanceEntry['taskType'],
  requestedDomain?: unknown,
): NonNullable<AiAssistanceEntry['domain']> {
  if (
    requestedDomain === 'education' ||
    requestedDomain === 'national_services' ||
    requestedDomain === 'agriculture' ||
    requestedDomain === 'economy'
  ) {
    return requestedDomain;
  }
  if (taskType === 'agricultural_advisory') return 'agriculture';
  if (taskType === 'public_service_navigation' || taskType === 'document_classification') {
    return 'national_services';
  }
  if (taskType === 'economic_analysis' || taskType === 'predictive_analytics') {
    return 'economy';
  }
  return 'education';
}

function buildUncertaintyNote(taskType: AiAssistanceEntry['taskType']): string {
  if (taskType === 'predictive_analytics' || taskType === 'economic_analysis' || taskType === 'institutional_decision_support') {
    return 'Forecasts, executive options, and sectoral projections carry uncertainty intervals. Verify with official Ethiopian Statistical Service & human decision officers before action.';
  }
  if (taskType === 'automatic_grading' || taskType === 'assessment_generation') {
    return 'Advisory AI rubric grading and draft assessments NEVER finalize official student marks automatically. Mandatory human educator review and approval required.';
  }
  if (taskType === 'agricultural_advisory' || taskType === 'public_service_navigation' || taskType === 'document_classification') {
    return 'AI advisory is informational only and never authorizes automated denial of public services. Human officer / extension agent verification is required.';
  }
  return 'AI-generated response may contain uncertainties; verify academic grading, translations, legal/medical guidance, or official decisions with a qualified human educator or officer.';
}

aiRouter.post('/ai/assist', authenticate, async (req: AuthRequest, res) => {
  const rawTask = typeof req.body?.taskType === 'string' ? req.body.taskType : 'lesson_explanation';
  if (!VALID_TASKS.includes(rawTask as AiAssistanceEntry['taskType'])) {
    res.status(400).json({
      error: `Unsupported AI taskType. Allowed values: ${VALID_TASKS.join(', ')}`,
    });
    return;
  }

  const taskType = rawTask as AiAssistanceEntry['taskType'];
  const language = (['en', 'om', 'am', 'ti'].includes(req.body?.language) ? req.body.language : 'en') as
    | 'en'
    | 'om'
    | 'am'
    | 'ti';
  const subject = sanitizeText(req.body?.subject, 120) || 'General Context';
  const prompt = sanitizeText(req.body?.prompt, 1200);
  const domain = inferDomain(taskType, req.body?.domain);

  if (!prompt || prompt.length < 4) {
    res.status(400).json({ error: 'Please enter a topic, question, or prompt (at least 4 characters).' });
    return;
  }

  const client = getGeminiClient();
  if (!client) {
    const reqLang = resolveRequestLang(req);
    res.status(503).json({
      code: 'ERR_GEMINI_KEY_MISSING',
      lang: reqLang,
      error: getLocalizedMessage('ERR_GEMINI_KEY_MISSING', reqLang),
      oversightPolicy: {
        domain,
        humanReviewRequired: true,
        uncertaintyNote: buildUncertaintyNote(taskType),
      },
    });
    return;
  }

  try {
    const uncertaintyNote = buildUncertaintyNote(taskType);
    const systemInstruction = [
      'You are the Ethiopia Smart Nation X (ESN-X) & UEMS X Multilingual AI Assistant operating under strict human oversight.',
      `Respond clearly in ${LANGUAGE_LABELS[language]}.`,
      TASK_GUIDANCE[taskType],
      'Strict Policy: Never recommend or authorize automated denial of essential public services, scholarships, or healthcare. Always note uncertainties and direct official decisions to human educators or public officers.',
    ].join(' ');

    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `Domain: ${domain}\nSubject / Sector: ${subject}\nTask Type: ${taskType}\nRequest: ${prompt}`,
      system_instruction: systemInstruction,
      store: false,
    });

    const responseText =
      (interaction as { output_text?: string }).output_text?.trim() ||
      'No response text returned from model.';

    const entry: AiAssistanceEntry = {
      id: makeId('ai'),
      userId: req.user!.sub,
      userName: req.user!.name,
      role: req.user!.role,
      domain,
      taskType,
      language,
      subject,
      prompt,
      response: responseText,
      uncertaintyNote,
      humanReviewRequired: true,
      educatorReviewed: false,
      createdAt: new Date().toISOString(),
    };

    const db = readDb();
    db.aiLogs.unshift(entry);
    db.aiLogs = db.aiLogs.slice(0, 60);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'ai.assistance_generated',
      'ai_log',
      entry.id,
      `${domain}/${taskType} (${language}) · ${subject}`,
      req.user!.schoolId || 'national',
    );
    writeDb(db);

    res.status(201).json({ entry });
  } catch (err) {
    console.error('Gemini AI assist error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'AI service call failed.',
    });
  }
});

aiRouter.post(
  '/ai/logs/:id/review',
  authenticate,
  allow('national_admin', 'regional_admin', 'zonal_admin', 'city_admin', 'school_admin', 'director', 'registrar', 'teacher', 'exam_officer', 'university_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.aiLogs.findIndex((item) => item.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'AI assistance log not found.' });
      return;
    }
    db.aiLogs[idx] = {
      ...db.aiLogs[idx],
      educatorReviewed: true,
      reviewedBy: req.user!.name,
      reviewedAt: new Date().toISOString().slice(0, 10),
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'ai.educator_reviewed',
      'ai_log',
      db.aiLogs[idx].id,
      `${db.aiLogs[idx].subject} reviewed`,
      req.user!.schoolId || 'national',
    );
    writeDb(db);
    res.json({ entry: db.aiLogs[idx] });
  },
);
