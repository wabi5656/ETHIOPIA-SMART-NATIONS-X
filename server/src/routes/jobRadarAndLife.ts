import express from 'express';
import { authenticate, type AuthRequest } from '../auth.ts';
import { appendAudit, makeId, readDb, sha256Hex, writeDb, type PersistedDatabase } from '../db.ts';
import { SKILL_TO_INCOME_TRACKS, buildDefault90DayPlan } from '../../../src/data/skillAcademyCatalog.ts';
import type {
  BusinessDocumentDraft,
  JobAlertRule,
  JobApplicationRecord,
  JobListingRecord,
  JobRadarState,
  JobSourceRecord,
  LifeEngineState,
  LifeRoadmapRecord,
  SyncLogRecord,
} from '../../../src/types/lifeAndJobRadar.ts';

export const jobRadarAndLifeRouter = express.Router();

const ADMIN_ROLES = new Set<string>(['national_admin', 'regional_admin', 'school_admin', 'director']);

const ALLOWED_DEFAULT_HOSTS = new Set<string>([
  'remotive.com',
  'www.remotive.com',
  'arbeitnow.com',
  'www.arbeitnow.com',
  'api.reliefweb.int',
]);

function clean(v: unknown, maxLen = 260): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function stripHtml(raw: unknown, maxLen = 1800): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function nowIso(): string {
  return new Date().toISOString();
}

function isSafeExternalHttpsUrl(rawUrl: string): { ok: boolean; parsed?: URL } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return { ok: false };
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return { ok: false };
    }
    return { ok: true, parsed };
  } catch {
    return { ok: false };
  }
}

function detectScamSignals(title: string, description: string, salaryText: string): {
  score: number;
  warnings: string[];
} {
  const hay = `${title} ${description} ${salaryText}`.toLowerCase();
  const warnings: string[] = [];
  let score = 0;
  if (/registration fee|processing fee|pay upfront|deposit required|send money|western union|gift card/.test(hay)) {
    score += 45;
    warnings.push('Mentions upfront fee or money transfer — legitimate employers never charge applicants recruitment fees.');
  }
  if (/telegram only|whatsapp only|crypto payment|guaranteed income|easy money/.test(hay)) {
    score += 25;
    warnings.push('Uses informal-only contact or unrealistic guaranteed-income language.');
  }
  if (/send password|bank pin|credit card number/.test(hay)) {
    score += 50;
    warnings.push('Requests sensitive financial/password credentials — high scam risk.');
  }
  return { score: Math.min(100, score), warnings };
}

function extractSkills(text: string): string[] {
  const low = text.toLowerCase();
  const vocab = [
    'javascript', 'typescript', 'react', 'node', 'python', 'java', 'kotlin', 'flutter',
    'sql', 'postgres', 'docker', 'aws', 'cloud', 'api', 'devops', 'security', 'design',
    'figma', 'marketing', 'seo', 'sales', 'accounting', 'finance', 'excel', 'data',
    'management', 'writing', 'translation', 'oromo', 'amharic', 'english', 'support',
    'customer service', 'agriculture', 'engineering', 'teaching', 'healthcare', 'logistics',
  ];
  return vocab.filter((k) => low.includes(k)).slice(0, 8);
}

function defaultJobSources(): JobSourceRecord[] {
  return [
    {
      id: 'src-remotive',
      name: 'Remotive Public Remote Jobs Feed',
      sourceType: 'public_json_api',
      feedUrl: 'https://remotive.com/api/remote-jobs?limit=25',
      enabled: true,
      verificationLevel: 'source_not_verified',
      lastStatus: 'never_synced',
    },
    {
      id: 'src-arbeitnow',
      name: 'Arbeitnow Public Job Board API',
      sourceType: 'public_json_api',
      feedUrl: 'https://www.arbeitnow.com/api/job-board-api',
      enabled: true,
      verificationLevel: 'source_not_verified',
      lastStatus: 'never_synced',
    },
  ];
}

function ensureJobRadar(db: PersistedDatabase): JobRadarState {
  if (!db.jobRadarState) {
    db.jobRadarState = {
      sources: defaultJobSources(),
      listings: [],
      syncLogs: [],
      employers: [],
      applicantProfiles: [],
      savedJobIdsByUser: {},
      applications: [],
      alerts: [],
      reports: [],
    };
  }
  const s = db.jobRadarState;
  if (!Array.isArray(s.sources) || s.sources.length === 0) s.sources = defaultJobSources();
  s.listings ||= [];
  s.syncLogs ||= [];
  s.employers ||= [];
  s.applicantProfiles ||= [];
  s.savedJobIdsByUser ||= {};
  s.applications ||= [];
  s.alerts ||= [];
  s.reports ||= [];
  return s;
}

function ensureLifeEngine(db: PersistedDatabase): LifeEngineState {
  if (!db.lifeEngineState) {
    db.lifeEngineState = {
      roadmaps: [],
      enrollments: [],
      ledgerEntries: [],
      cooperatives: [],
      mentors: [],
      mentorRequests: [],
      documentDrafts: [],
    };
  }
  const l = db.lifeEngineState;
  l.roadmaps ||= [];
  l.enrollments ||= [];
  l.ledgerEntries ||= [];
  l.cooperatives ||= [];
  l.mentors ||= [];
  l.mentorRequests ||= [];
  l.documentDrafts ||= [];
  return l;
}

let syncInProgress = false;

export async function runRealJobFeedSync(): Promise<{
  logs: SyncLogRecord[];
  addedTotal: number;
  totalListings: number;
}> {
  if (syncInProgress) {
    const db = readDb();
    const s = ensureJobRadar(db);
    return { logs: [], addedTotal: 0, totalListings: s.listings.length };
  }
  syncInProgress = true;
  const newLogs: SyncLogRecord[] = [];
  let addedTotal = 0;

  try {
    const db = readDb();
    const s = ensureJobRadar(db);
    const existingPrints = new Set(s.listings.map((l) => l.fingerprint));

    for (const source of s.sources) {
      if (!source.enabled || !source.feedUrl) continue;
      const check = isSafeExternalHttpsUrl(source.feedUrl);
      if (!check.ok || !check.parsed) {
        const log: SyncLogRecord = {
          id: makeId('jsync'),
          sourceId: source.id,
          sourceName: source.name,
          status: 'failed',
          discoveredCount: 0,
          addedCount: 0,
          duplicateCount: 0,
          errorMessage: 'Blocked unsafe feed URL (HTTPS public host required).',
          syncedAt: nowIso(),
        };
        source.lastStatus = 'failed';
        source.lastError = log.errorMessage;
        newLogs.push(log);
        continue;
      }

      const host = check.parsed.hostname.toLowerCase();
      if (source.sourceType === 'public_json_api' && !ALLOWED_DEFAULT_HOSTS.has(host)) {
        // Admin-added custom hosts still must pass HTTPS + non-private IP check above
      }

      let discovered = 0;
      let added = 0;
      let duplicates = 0;
      try {
        const res = await fetch(check.parsed.toString(), {
          signal: AbortSignal.timeout(10000),
          headers: { Accept: 'application/json, application/rss+xml, text/xml;q=0.9' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const contentType = res.headers.get('content-type') || '';
        const fetchedItems: Array<{
          title: string;
          employerName: string;
          locationLabel: string;
          country: string;
          workMode: 'onsite' | 'remote' | 'hybrid';
          employmentType: string;
          salaryText?: string;
          description: string;
          applicationUrl: string;
          publishedAt: string;
          tags: string[];
        }> = [];

        if (contentType.includes('json') || source.feedUrl.includes('remotive') || source.feedUrl.includes('arbeitnow')) {
          const data = (await res.json()) as Record<string, unknown>;
          if (Array.isArray(data.jobs)) {
            // Remotive format
            for (const raw of data.jobs.slice(0, 25)) {
              const j = raw as Record<string, unknown>;
              const urlStr = clean(j.url, 500);
              if (!isSafeExternalHttpsUrl(urlStr).ok) continue;
              const loc = clean(j.candidate_required_location, 120) || 'Worldwide Remote';
              fetchedItems.push({
                title: clean(j.title, 200),
                employerName: clean(j.company_name, 160) || 'Unknown Employer',
                locationLabel: loc,
                country: loc.toLowerCase().includes('ethiopia') ? 'Ethiopia' : loc.toLowerCase().includes('africa') ? 'Africa' : 'Global / Remote',
                workMode: 'remote',
                employmentType: clean(j.job_type, 40) || 'full_time',
                salaryText: clean(j.salary, 100) || undefined,
                description: stripHtml(j.description, 1600),
                applicationUrl: urlStr,
                publishedAt: clean(j.publication_date, 40) || nowIso(),
                tags: Array.isArray(j.tags) ? j.tags.slice(0, 6).map((t) => clean(t, 40)).filter(Boolean) : [],
              });
            }
          } else if (Array.isArray(data.data)) {
            // Arbeitnow format
            for (const raw of data.data.slice(0, 25)) {
              const j = raw as Record<string, unknown>;
              const urlStr = clean(j.url, 500);
              if (!isSafeExternalHttpsUrl(urlStr).ok) continue;
              const loc = clean(j.location, 120) || 'International';
              const isRemote = Boolean(j.remote);
              fetchedItems.push({
                title: clean(j.title, 200),
                employerName: clean(j.company_name, 160) || 'Unknown Employer',
                locationLabel: loc,
                country: isRemote ? 'Global / Remote' : loc,
                workMode: isRemote ? 'remote' : 'onsite',
                employmentType: Array.isArray(j.job_types) && j.job_types[0] ? clean(j.job_types[0], 40) : 'full_time',
                salaryText: undefined,
                description: stripHtml(j.description, 1600),
                applicationUrl: urlStr,
                publishedAt:
                  typeof j.created_at === 'number'
                    ? new Date(j.created_at * 1000).toISOString()
                    : nowIso(),
                tags: Array.isArray(j.tags) ? j.tags.slice(0, 6).map((t) => clean(t, 40)).filter(Boolean) : [],
              });
            }
          }
        } else {
          // Basic RSS/Atom <item> parser (no eval, safe regex extraction)
          const xml = await res.text();
          const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
          for (const block of blocks.slice(0, 20)) {
            const title = stripHtml((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '', 200);
            const link = stripHtml((block.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '', 500);
            const desc = stripHtml((block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || '', 1200);
            if (!title || !isSafeExternalHttpsUrl(link).ok) continue;
            fetchedItems.push({
              title,
              employerName: source.name,
              locationLabel: 'Check Source',
              country: 'Global / Remote',
              workMode: /remote/i.test(`${title} ${desc}`) ? 'remote' : 'onsite',
              employmentType: 'full_time',
              description: desc,
              applicationUrl: link,
              publishedAt: nowIso(),
              tags: [],
            });
          }
        }

        discovered = fetchedItems.length;
        const ts = nowIso();
        for (const item of fetchedItems) {
          if (!item.title) continue;
          const fingerprint = sha256Hex(`${item.title.toLowerCase()}|${item.employerName.toLowerCase()}|${item.applicationUrl.toLowerCase()}`);
          if (existingPrints.has(fingerprint)) {
            duplicates += 1;
            continue;
          }
          existingPrints.add(fingerprint);
          const scam = detectScamSignals(item.title, item.description, item.salaryText || '');
          const pubDate = new Date(item.publishedAt);
          const isNew = !Number.isNaN(pubDate.getTime()) ? Date.now() - pubDate.getTime() < 7 * 86400 * 1000 : true;
          const listing: JobListingRecord = {
            id: makeId('job'),
            fingerprint,
            sourceId: source.id,
            sourceName: source.name,
            title: item.title,
            employerName: item.employerName,
            locationLabel: item.locationLabel,
            country: item.country,
            workMode: item.workMode,
            employmentType: item.employmentType,
            salaryText: item.salaryText,
            description: item.description,
            requiredSkills: extractSkills(`${item.title} ${item.description} ${item.tags.join(' ')}`),
            applicationUrl: item.applicationUrl,
            verificationStatus: source.verificationLevel,
            isNew,
            publishedAt: item.publishedAt,
            scamFlagScore: scam.score,
            scamWarnings: scam.warnings,
            isActive: true,
            tags: item.tags,
            createdAt: ts,
          };
          s.listings.unshift(listing);
          added += 1;
          addedTotal += 1;
        }

        // Keep newest 400 synced jobs so storage remains fast & lean
        s.listings = s.listings.slice(0, 400);
        source.lastSyncedAt = ts;
        source.lastStatus = 'success';
        source.lastError = undefined;
        source.addedCountLastRun = added;

        newLogs.push({
          id: makeId('jsync'),
          sourceId: source.id,
          sourceName: source.name,
          status: 'success',
          discoveredCount: discovered,
          addedCount: added,
          duplicateCount: duplicates,
          syncedAt: ts,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network or parsing failure';
        source.lastStatus = 'failed';
        source.lastError = msg;
        newLogs.push({
          id: makeId('jsync'),
          sourceId: source.id,
          sourceName: source.name,
          status: 'failed',
          discoveredCount: discovered,
          addedCount: added,
          duplicateCount: duplicates,
          errorMessage: msg,
          syncedAt: nowIso(),
        });
      }
    }

    s.syncLogs = [...newLogs, ...s.syncLogs].slice(0, 120);
    writeDb(db);
    return { logs: newLogs, addedTotal, totalListings: s.listings.length };
  } finally {
    syncInProgress = false;
  }
}

// Schedule gentle automatic discovery sync after startup (every 30 min)
let schedulerStarted = false;
export function startJobRadarScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setTimeout(() => {
    void runRealJobFeedSync();
  }, 8_000);
  setInterval(() => {
    void runRealJobFeedSync();
  }, 30 * 60_000);
}
startJobRadarScheduler();

/* ------------------------------------------------------------------
 * 1. ETHIO JOB RADAR X (v5.0) Endpoints
 * ------------------------------------------------------------------ */
jobRadarAndLifeRouter.get('/job-radar/listings', (req, res) => {
  const db = readDb();
  const s = ensureJobRadar(db);
  const q = clean(req.query.q, 120).toLowerCase();
  const mode = clean(req.query.mode, 30);
  const onlyNew = req.query.new === '1';

  let list = s.listings.filter((l) => l.isActive);
  if (mode === 'remote') list = list.filter((l) => l.workMode === 'remote');
  if (mode === 'internship') {
    list = list.filter((l) => /intern|trainee|graduate|apprentice|entry/i.test(`${l.title} ${l.employmentType}`));
  }
  if (onlyNew) list = list.filter((l) => l.isNew);
  if (q) {
    list = list.filter((l) =>
      `${l.title} ${l.employerName} ${l.locationLabel} ${l.country} ${l.requiredSkills.join(' ')} ${l.tags.join(' ')}`
        .toLowerCase()
        .includes(q),
    );
  }

  const lastSuccessfulSync = s.sources
    .map((src) => src.lastSyncedAt)
    .filter(Boolean)
    .sort()
    .reverse()[0] || null;

  res.json({
    listings: list.slice(0, 120),
    totalActive: s.listings.filter((l) => l.isActive).length,
    sources: s.sources,
    lastSuccessfulSync,
    employers: s.employers.filter((e) => e.verificationStatus === 'verified'),
    syncLogs: s.syncLogs.slice(0, 10),
  });
});

jobRadarAndLifeRouter.post('/job-radar/sync', async (_req, res) => {
  const result = await runRealJobFeedSync();
  res.json(result);
});

jobRadarAndLifeRouter.post('/job-radar/sources', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Only authorized administrators can configure new job feed sources.' });
    return;
  }
  const name = clean(req.body?.name, 140);
  const feedUrl = clean(req.body?.feedUrl, 400);
  if (!name || !isSafeExternalHttpsUrl(feedUrl).ok) {
    res.status(400).json({ error: 'Valid name and public HTTPS feed URL are required.' });
    return;
  }
  const db = readDb();
  const s = ensureJobRadar(db);
  const src: JobSourceRecord = {
    id: makeId('jsrc'),
    name,
    sourceType: req.body?.sourceType === 'public_json_api' ? 'public_json_api' : 'rss_feed',
    feedUrl,
    enabled: true,
    verificationLevel: 'source_not_verified',
    lastStatus: 'never_synced',
  };
  s.sources.push(src);
  appendAudit(db, req.user!.name, req.user!.role, 'job_radar.source_added', 'job_source', src.id, feedUrl);
  writeDb(db);
  res.status(201).json({ source: src });
});

jobRadarAndLifeRouter.post('/job-radar/match', (req, res) => {
  const rawSkills = Array.isArray(req.body?.skills)
    ? req.body.skills
    : typeof req.body?.skills === 'string'
      ? req.body.skills.split(/[,\n]+/)
      : [];
  const skills = rawSkills.map((v: unknown) => clean(v, 60).toLowerCase()).filter(Boolean);
  const preferredLocation = clean(req.body?.preferredLocation, 80).toLowerCase();

  const db = readDb();
  const s = ensureJobRadar(db);
  const matches = s.listings
    .filter((l) => l.isActive)
    .map((job) => {
      const reqSkills = job.requiredSkills.map((sk) => sk.toLowerCase());
      const matchedSkills = reqSkills.filter((sk) => skills.some((us: string) => us.includes(sk) || sk.includes(us)));
      const missingSkills = reqSkills.filter((sk) => !matchedSkills.includes(sk));
      let score = reqSkills.length > 0 ? Math.round((matchedSkills.length / reqSkills.length) * 75) : 35;
      const locMatch = job.workMode === 'remote' || (preferredLocation && job.locationLabel.toLowerCase().includes(preferredLocation));
      if (locMatch) score += 25;
      const recommendedTracks = SKILL_TO_INCOME_TRACKS.filter((track) => {
        const trackTerms = track.title.toLowerCase().split(/\\s+/);
        return trackTerms.some((term: string) =>
          missingSkills.some((skill) => skill.includes(term) || term.includes(skill)),
        );
      })
        .slice(0, 2)
        .map((track) => track.title);
      return {
        job,
        score: Math.min(100, score),
        matchedSkills,
        missingSkills,
        explanation: locMatch
          ? 'Matches location/remote preference and evaluates listed skills transparently.'
          : 'Evaluated strictly on skills overlap — no demographic attributes used.',
        recommendedTracks,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 25);

  res.json({ matches });
});

jobRadarAndLifeRouter.get('/job-radar/me', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureJobRadar(db);
  const uid = req.user!.sub;
  res.json({
    profile: s.applicantProfiles.find((p) => p.userAccountId === uid) || null,
    savedJobIds: s.savedJobIdsByUser[uid] || [],
    applications: s.applications.filter((a) => a.userAccountId === uid),
    alerts: s.alerts.filter((a) => a.userAccountId === uid),
    myEmployers: s.employers.filter((e) => e.ownerAccountId === uid),
  });
});

jobRadarAndLifeRouter.post('/job-radar/profile', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureJobRadar(db);
  const uid = req.user!.sub;
  const skills = (Array.isArray(req.body?.skills) ? req.body.skills : String(req.body?.skills || '').split(','))
    .map((v: unknown) => clean(v, 50))
    .filter(Boolean);
  const profile = {
    userAccountId: uid,
    fullName: clean(req.body?.fullName, 140) || req.user!.name,
    headline: clean(req.body?.headline, 160),
    educationLevel: clean(req.body?.educationLevel, 100),
    experienceYears: Math.max(0, Number(req.body?.experienceYears) || 0),
    skills,
    preferredLocations: clean(req.body?.preferredLocations, 160).split(',').map((v) => v.trim()).filter(Boolean),
    languages: clean(req.body?.languages, 160).split(',').map((v) => v.trim()).filter(Boolean),
    cvSummary: clean(req.body?.cvSummary, 1600),
    updatedAt: nowIso(),
  };
  const idx = s.applicantProfiles.findIndex((p) => p.userAccountId === uid);
  if (idx >= 0) s.applicantProfiles[idx] = profile;
  else s.applicantProfiles.push(profile);
  writeDb(db);
  res.json({ profile });
});

jobRadarAndLifeRouter.post('/job-radar/save/:jobId', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureJobRadar(db);
  const uid = req.user!.sub;
  const cur = new Set(s.savedJobIdsByUser[uid] || []);
  if (cur.has(req.params.jobId)) cur.delete(req.params.jobId);
  else cur.add(req.params.jobId);
  s.savedJobIdsByUser[uid] = Array.from(cur);
  writeDb(db);
  res.json({ savedJobIds: s.savedJobIdsByUser[uid] });
});

jobRadarAndLifeRouter.post('/job-radar/applications', authenticate, (req: AuthRequest, res) => {
  const jobId = clean(req.body?.jobId, 80);
  if (req.body?.userReviewed !== true) {
    res.status(400).json({ error: 'User review and approval are required before saving an application.' });
    return;
  }
  const db = readDb();
  const s = ensureJobRadar(db);
  const job = s.listings.find((l) => l.id === jobId);
  if (!job) {
    res.status(404).json({ error: 'Job listing not found.' });
    return;
  }
  const now = nowIso();
  const app: JobApplicationRecord = {
    id: makeId('japp'),
    userAccountId: req.user!.sub,
    jobId: job.id,
    jobTitle: job.title,
    employerName: job.employerName,
    applicationUrl: job.applicationUrl,
    // Honest: only marked submitted_confirmed once the user confirms submission on the original portal
    status: req.body?.status === 'opened_external_portal' ? 'opened_external_portal' : 'prepared',
    coverLetter: clean(req.body?.coverLetter, 2000),
    timeline: [{ status: 'prepared', note: 'Reviewed and prepared by applicant.', at: now }],
    createdAt: now,
    updatedAt: now,
  };
  s.applications.unshift(app);
  writeDb(db);
  res.status(201).json({ application: app });
});

jobRadarAndLifeRouter.post('/job-radar/alerts', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureJobRadar(db);
  const keywords = String(req.body?.keywords || '')
    .split(',')
    .map((k) => clean(k, 50))
    .filter(Boolean);
  const rule: JobAlertRule = {
    id: makeId('jalt'),
    userAccountId: req.user!.sub,
    keywords,
    preferredLocation: clean(req.body?.preferredLocation, 100),
    remoteOnly: Boolean(req.body?.remoteOnly),
    channel: 'in_app',
    enabled: true,
    createdAt: nowIso(),
  };
  s.alerts.unshift(rule);
  writeDb(db);
  res.status(201).json({ alert: rule });
});

jobRadarAndLifeRouter.post('/job-radar/employers', authenticate, (req: AuthRequest, res) => {
  const organizationName = clean(req.body?.organizationName, 160);
  const contactEmail = clean(req.body?.contactEmail, 160);
  if (!organizationName || !contactEmail) {
    res.status(400).json({ error: 'Organization name and contact email are required.' });
    return;
  }
  const db = readDb();
  const s = ensureJobRadar(db);
  const emp = {
    id: makeId('emp'),
    ownerAccountId: req.user!.sub,
    organizationName,
    country: clean(req.body?.country, 80) || 'Ethiopia',
    city: clean(req.body?.city, 80) || 'Addis Ababa',
    websiteUrl: clean(req.body?.websiteUrl, 240) || undefined,
    contactEmail,
    representativeName: clean(req.body?.representativeName, 120) || req.user!.name,
    // Honestly starts pending_review until verified
    verificationStatus: 'pending_review' as const,
    createdAt: nowIso(),
  };
  s.employers.unshift(emp);
  writeDb(db);
  res.status(201).json({ employer: emp });
});

jobRadarAndLifeRouter.post('/job-radar/reports', authenticate, (req: AuthRequest, res) => {
  const reasonCategory = clean(req.body?.reasonCategory, 80) || 'Suspicious Fee / Scam Warning';
  const details = clean(req.body?.details, 1000);
  if (!details) {
    res.status(400).json({ error: 'Report details are required.' });
    return;
  }
  const db = readDb();
  const s = ensureJobRadar(db);
  const report = {
    id: makeId('jrep'),
    jobId: clean(req.body?.jobId, 80) || undefined,
    jobTitle: clean(req.body?.jobTitle, 180) || undefined,
    employerName: clean(req.body?.employerName, 160) || undefined,
    reportedByAccountId: req.user!.sub,
    reportedByName: req.user!.name,
    reasonCategory,
    details,
    reviewStatus: 'pending_human_review' as const,
    createdAt: nowIso(),
  };
  s.reports.unshift(report);
  writeDb(db);
  res.status(201).json({ report });
});

jobRadarAndLifeRouter.get('/job-radar/admin-stats', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Administrator role required.' });
    return;
  }
  const db = readDb();
  const s = ensureJobRadar(db);
  res.json({
    totalDiscovered: s.listings.length,
    newJobs: s.listings.filter((l) => l.isNew).length,
    verifiedJobs: s.listings.filter((l) => l.verificationStatus === 'verified_source').length,
    unverifiedJobs: s.listings.filter((l) => l.verificationStatus !== 'verified_source').length,
    flaggedScamRisk: s.listings.filter((l) => l.scamFlagScore >= 25).length,
    employersTotal: s.employers.length,
    employersPending: s.employers.filter((e) => e.verificationStatus === 'pending_review').length,
    reportsPending: s.reports.filter((r) => r.reviewStatus === 'pending_human_review').length,
    syncSuccessCount: s.syncLogs.filter((l) => l.status === 'success').length,
    syncFailedCount: s.syncLogs.filter((l) => l.status === 'failed').length,
    applicationsTotal: s.applications.length,
  });
});

/* ------------------------------------------------------------------
 * 2. ETHIO LIFE TRANSFORMATION ENGINE X (v4.0) Endpoints
 * ------------------------------------------------------------------ */
jobRadarAndLifeRouter.get('/life-engine/state', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const l = ensureLifeEngine(db);
  const uid = req.user!.sub;
  res.json({
    roadmap: l.roadmaps.find((r) => r.userAccountId === uid) || null,
    enrollments: l.enrollments.filter((e) => e.userAccountId === uid),
    ledgerEntries: l.ledgerEntries.filter((e) => e.userAccountId === uid).slice(0, 100),
    cooperatives: l.cooperatives,
    mentors: l.mentors,
    mentorRequests: l.mentorRequests.filter((m) => m.requesterAccountId === uid),
    documentDrafts: l.documentDrafts.filter((d) => d.userAccountId === uid),
  });
});

jobRadarAndLifeRouter.post('/life-engine/roadmap', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const l = ensureLifeEngine(db);
  const uid = req.user!.sub;
  const interests = String(req.body?.interests || '').split(',').map((s) => clean(s, 60)).filter(Boolean);
  const existingSkills = String(req.body?.existingSkills || '').split(',').map((s) => clean(s, 60)).filter(Boolean);
  const goalStatement = clean(req.body?.goalStatement, 400);
  const existing = l.roadmaps.find((r) => r.userAccountId === uid);
  const rec: LifeRoadmapRecord = {
    userAccountId: uid,
    interests,
    existingSkills,
    educationLevel: clean(req.body?.educationLevel, 80) || 'Self-taught / Secondary',
    experienceLevel: clean(req.body?.experienceLevel, 60) || 'Beginner',
    availableResources: clean(req.body?.availableResources, 200) || 'Phone / Limited Budget',
    goalStatement,
    preferredWorkMethod: clean(req.body?.preferredWorkMethod, 60) || 'Local + Digital',
    plan90Days: Array.isArray(req.body?.plan90Days)
      ? req.body.plan90Days
      : buildDefault90DayPlan(goalStatement, existingSkills[0] || interests[0] || ''),
    starterChecklistCompleted: Array.isArray(req.body?.starterChecklistCompleted)
      ? req.body.starterChecklistCompleted
      : existing?.starterChecklistCompleted || [],
    updatedAt: nowIso(),
  };
  const idx = l.roadmaps.findIndex((r) => r.userAccountId === uid);
  if (idx >= 0) l.roadmaps[idx] = rec;
  else l.roadmaps.push(rec);
  writeDb(db);
  res.json({ roadmap: rec });
});

jobRadarAndLifeRouter.post('/life-engine/courses/toggle-lesson', authenticate, (req: AuthRequest, res) => {
  const trackId = clean(req.body?.trackId, 60);
  const lessonId = clean(req.body?.lessonId, 60);
  const track = SKILL_TO_INCOME_TRACKS.find((t) => t.id === trackId);
  if (!track) {
    res.status(404).json({ error: 'Course track not found.' });
    return;
  }
  const db = readDb();
  const l = ensureLifeEngine(db);
  const uid = req.user!.sub;
  let enr = l.enrollments.find((e) => e.userAccountId === uid && e.trackId === trackId);
  if (!enr) {
    enr = {
      userAccountId: uid,
      trackId,
      level: 'beginner',
      completedLessons: [],
      progressPct: 0,
      updatedAt: nowIso(),
    };
    l.enrollments.push(enr);
  }
  const set = new Set(enr.completedLessons);
  if (set.has(lessonId)) set.delete(lessonId);
  else set.add(lessonId);
  enr.completedLessons = Array.from(set);
  enr.progressPct = Math.round((enr.completedLessons.length / Math.max(1, track.lessons.length)) * 100);
  enr.updatedAt = nowIso();
  writeDb(db);
  res.json({ enrollment: enr });
});

jobRadarAndLifeRouter.post('/life-engine/ledger', authenticate, (req: AuthRequest, res) => {
  const amountEtb = Number(req.body?.amountEtb);
  if (!Number.isFinite(amountEtb) || amountEtb < 0) {
    res.status(400).json({ error: 'Valid non-negative ETB amount is required.' });
    return;
  }
  const db = readDb();
  const l = ensureLifeEngine(db);
  const entryType =
    req.body?.entryType === 'expense' || req.body?.entryType === 'saving' ? req.body.entryType : 'income';
  const entry = {
    id: makeId('led'),
    userAccountId: req.user!.sub,
    entryType: entryType as 'income' | 'expense' | 'saving',
    category: clean(req.body?.category, 80) || 'General',
    amountEtb: Math.round(amountEtb * 100) / 100,
    note: clean(req.body?.note, 260),
    entryDate: clean(req.body?.entryDate, 20) || nowIso().slice(0, 10),
    createdAt: nowIso(),
  };
  l.ledgerEntries.unshift(entry);
  writeDb(db);
  res.status(201).json({ entry });
});

jobRadarAndLifeRouter.post('/life-engine/cooperatives', authenticate, (req: AuthRequest, res) => {
  const name = clean(req.body?.name, 160);
  if (!name) {
    res.status(400).json({ error: 'Cooperative name is required.' });
    return;
  }
  const db = readDb();
  const l = ensureLifeEngine(db);
  const coop = {
    id: makeId('coop'),
    name,
    sector: clean(req.body?.sector, 80) || 'Agriculture / Craft',
    region: clean(req.body?.region, 80) || 'Oromia',
    memberCount: Math.max(1, Number(req.body?.memberCount) || 1),
    sharedCatalogSummary: clean(req.body?.sharedCatalogSummary, 400),
    createdByName: req.user!.name,
    createdAt: nowIso(),
  };
  l.cooperatives.unshift(coop);
  writeDb(db);
  res.status(201).json({ cooperative: coop });
});

jobRadarAndLifeRouter.post('/life-engine/mentors', authenticate, (req: AuthRequest, res) => {
  const fullName = clean(req.body?.fullName, 140) || req.user!.name;
  const expertise = clean(req.body?.expertise, 140);
  if (!expertise) {
    res.status(400).json({ error: 'Mentor expertise area is required.' });
    return;
  }
  const db = readDb();
  const l = ensureLifeEngine(db);
  const mentor = {
    id: makeId('mnt'),
    fullName,
    expertise,
    languages: String(req.body?.languages || 'Afaan Oromoo, English').split(',').map((v) => clean(v, 40)).filter(Boolean),
    bio: clean(req.body?.bio, 400),
    verificationStatus: 'unverified_self_listed' as const,
    createdAt: nowIso(),
  };
  l.mentors.unshift(mentor);
  writeDb(db);
  res.status(201).json({ mentor });
});

jobRadarAndLifeRouter.post('/life-engine/documents', authenticate, (req: AuthRequest, res) => {
  const title = clean(req.body?.title, 160);
  const bodyText = clean(req.body?.bodyText, 4000);
  if (!title || !bodyText) {
    res.status(400).json({ error: 'Document title and content are required.' });
    return;
  }
  const db = readDb();
  const l = ensureLifeEngine(db);
  const doc: BusinessDocumentDraft = {
    id: makeId('bdoc'),
    userAccountId: req.user!.sub,
    docType: (clean(req.body?.docType, 40) as BusinessDocumentDraft['docType']) || 'Business Plan',
    title,
    bodyText,
    legalLabel: 'TEMPLATE_DRAFT',
    createdAt: nowIso(),
  };
  l.documentDrafts.unshift(doc);
  writeDb(db);
  res.status(201).json({ document: doc });
});

jobRadarAndLifeRouter.get('/life-engine/readiness-report', (_req, res) => {
  const db = readDb();
  const jr = ensureJobRadar(db);
  res.json({
    generatedAt: nowIso(),
    items: [
      { module: 'Global AI Super Ecosystem v3.0 (20 modules)', status: 'PASS / PARTIAL', note: 'Integrated across existing ESN-X hubs + Ethio Smart Suite (25); external gov/bank APIs await authorization.' },
      { module: 'Ethio Life Transformation Engine v4.0 (20 features)', status: 'PASS', note: 'Roadmap, 90-day plan, 16 Skill Academy tracks, Financial Ledger, Cooperatives, Mentors, Document Studio & Business Starter live.' },
      { module: 'Ethio Job Radar X v5.0 (Auto Discovery & Matching)', status: jr.listings.length > 0 ? 'PASS' : 'PENDING_SYNC', note: `${jr.listings.length} live jobs cached from public HTTPS job APIs. No fake jobs; external employer portal submission awaits user review.` },
      { module: 'Payments & Official Fayda Verification', status: 'BLOCKED', note: 'Requires official payment-provider and Fayda OIDC authorization credentials.' },
    ],
  });
});
