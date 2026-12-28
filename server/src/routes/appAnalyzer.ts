import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { authenticate, type AuthRequest } from '../auth.ts';
import { appendAudit, readDb, writeDb } from '../db.ts';
import { getLocalizedMessage, resolveRequestLang } from '../i18n/messages.ts';
import { analyzeCodebase, type CompleteAppAnalysisReport } from '../services/appAnalyzerService.ts';

export const appAnalyzerRouter = express.Router();

function sanitizeText(value: unknown, maxLen = 400): string {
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

// Live inspection of the running workspace repository (secrets & user DBs excluded)
appAnalyzerRouter.get('/analyzer/inspect-workspace', authenticate, (req: AuthRequest, res) => {
  const report = analyzeCodebase({
    workspaceRoot: process.cwd(),
    mode: 'workspace_live',
  });
  const db = readDb();
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'analyzer.workspace_inspected',
    'application_analysis',
    report.identification.applicationName,
    `${report.architecture.totalFilesScanned} files verified`,
    req.user!.schoolId || 'national',
  );
  writeDb(db);
  res.json({ report });
});

// Inspect user-submitted Android, iOS, Web, Desktop, or Cloud source bundle
appAnalyzerRouter.post('/analyzer/inspect-custom', authenticate, (req: AuthRequest, res) => {
  const rawFiles = Array.isArray(req.body?.files) ? req.body.files : [];
  if (rawFiles.length === 0) {
    res.status(400).json({ error: 'Please submit at least one source, manifest, schema, or configuration file.' });
    return;
  }

  const files = rawFiles.slice(0, 120).map((item: unknown, idx: number) => {
    const obj = (typeof item === 'object' && item !== null ? item : {}) as { path?: unknown; content?: unknown };
    return {
      path: sanitizeText(obj.path, 200) || `file-${idx + 1}.txt`,
      content: typeof obj.content === 'string' ? obj.content.slice(0, 120_000) : '',
    };
  });

  const report = analyzeCodebase({
    workspaceRoot: process.cwd(),
    mode: 'custom_bundle',
    customInput: {
      projectName: sanitizeText(req.body?.projectName, 140),
      targetPlatform: sanitizeText(req.body?.targetPlatform, 80),
      description: sanitizeText(req.body?.description, 600),
      files,
    },
  });

  const db = readDb();
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'analyzer.custom_bundle_inspected',
    'application_analysis',
    report.identification.applicationName,
    `${report.architecture.totalFilesScanned} uploaded files verified`,
    req.user!.schoolId || 'national',
  );
  writeDb(db);
  res.json({ report });
});

// Optional AI deep explanation strictly grounded on the verified static analysis JSON
appAnalyzerRouter.post('/analyzer/ai-synthesize', authenticate, async (req: AuthRequest, res) => {
  const language = req.body?.language === 'om' ? 'om' : 'en';
  const question = sanitizeText(req.body?.question, 600);
  const report = req.body?.report as CompleteAppAnalysisReport | undefined;

  if (!report || !report.identification || !Array.isArray(report.techInspection)) {
    res.status(400).json({ error: 'Verified analysis report payload is required.' });
    return;
  }

  const client = getGeminiClient();
  if (!client) {
    const reqLang = resolveRequestLang(req);
    res.status(503).json({
      code: 'ERR_GEMINI_KEY_MISSING',
      lang: reqLang,
      error: getLocalizedMessage('ERR_GEMINI_KEY_MISSING', reqLang),
    });
    return;
  }

  const groundedDigest = {
    applicationName: report.identification.applicationName,
    category: report.identification.category,
    filesScanned: report.architecture.totalFilesScanned,
    linesScanned: report.architecture.totalLinesScanned,
    confirmedTechnologies: report.techInspection
      .filter((t) => t.status === 'confirmed')
      .map((t) => ({ name: t.name, evidenceFiles: t.evidenceFiles.slice(0, 5) })),
    notDetectedOrUnavailableTechnologies: report.techInspection
      .filter((t) => t.status !== 'confirmed')
      .map((t) => ({ name: t.name, status: t.status })),
    databaseTablesDetected: report.architecture.databaseTablesDetected,
    apiEndpointsCount: report.architecture.apiEndpointsDetected.length,
    securityFindings: report.securityAudit.map((s) => ({ domain: s.domain, status: s.status, findingEn: s.findingEn })),
    identifiedProblems: report.identifiedProblems.map((p) => p.titleEn),
    unavailableFields: report.identification.unavailableFields,
  };

  try {
    const targetLangLabel = language === 'om' ? 'clear, natural Afaan Oromoo (Wallaga Lixaa)' : 'simple, clear English';
    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction: [
        'You are APPLICATION COMPLETE ANALYSIS & EXPLANATION AI PRO.',
        `Respond strictly in ${targetLangLabel}.`,
        'CRITICAL GROUNDING RULE: Analyze ONLY the verified findings provided in the JSON input.',
        'NEVER invent technologies, files, benchmarks, passwords, secrets, or imagined features.',
        'Explicitly distinguish confirmed technologies from not_detected / unavailable items.',
      ].join(' '),
      input: `Verified Static Analysis Summary:\n${JSON.stringify(groundedDigest, null, 2)}\n\nFocus Question: ${
        question || 'Provide an accessible executive explanation, architecture walkthrough, security highlights, and priority engineering recommendations.'
      }`,
    });

    const synthesisText =
      (interaction as { output_text?: string }).output_text?.trim() ||
      'No response text returned from AI synthesizer.';

    res.json({
      language,
      model: 'gemini-4-hydrogen',
      synthesisText,
      groundedOnFilesCount: report.architecture.totalFilesScanned,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'AI synthesis failed.',
    });
  }
});
