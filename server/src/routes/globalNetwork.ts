import crypto from 'node:crypto';
import express from 'express';
import { allow, authenticate, CROSS_SCHOOL_ROLES, extractSessionFromRequest, type AuthRequest } from '../auth.ts';
import { appendAudit, buildDefaultGlobalNetwork, makeId, readDb, sha256Hex, writeDb } from '../db.ts';
import type {
  AiAssistanceEntry,
  DataRetentionRequest,
  GlobalInstitutionEntry,
  GlobalNetworkData,
  GlobalPrivacyConsent,
  GlobalRegionId,
  GlobalWebhookSubscription,
  ModuleKey,
  VerifiableCredentialEnvelope,
} from '../../../src/types/uems.ts';

export const globalNetworkRouter = express.Router();

const ADMIN_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
] as const;

const GLOBAL_ADMIN_ROLES = ['national_admin', 'regional_admin', 'university_admin'] as const;

const STAFF_ROLES = [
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
] as const;

const VALID_REGIONS: GlobalRegionId[] = [
  'africa',
  'europe',
  'asia',
  'north-america',
  'south-america',
  'middle-east',
  'oceania',
];

const VALID_WEBHOOK_TOPICS = [
  'credential.issued',
  'credential.revoked',
  'institution.verified',
  'student.enrolled',
  'attendance.verified',
  'region.status_changed',
] as const;

function sanitizeText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function getGlobalSlice(db: ReturnType<typeof readDb>): GlobalNetworkData {
  if (!db.globalNetwork) {
    db.globalNetwork = buildDefaultGlobalNetwork(db.schools);
  }
  return db.globalNetwork;
}

const EPHEMERAL_CREDENTIAL_KEY = crypto.randomBytes(32).toString('hex');
function getCredentialSigningKey(): string {
  return (process.env.UEMS_CREDENTIAL_SIGNING_KEY || process.env.JWT_SECRET || EPHEMERAL_CREDENTIAL_KEY).trim();
}

function canonicalCredentialPayload(env: Omit<VerifiableCredentialEnvelope, 'signatureHex' | 'status' | 'revokedReason' | 'revokedBy' | 'revokedAt'>): string {
  return JSON.stringify({
    id: env.id,
    credentialCode: env.credentialCode,
    issuerInstitutionId: env.issuerInstitutionId,
    issuerName: env.issuerName,
    subjectId: env.subjectId,
    subjectName: env.subjectName,
    credentialType: env.credentialType,
    title: env.title,
    regionId: env.regionId,
    issuedAt: env.issuedAt,
    expiresAt: env.expiresAt || null,
    context: env.context,
    credentialSubject: env.credentialSubject,
  });
}

function signCredential(canonical: string): string {
  return crypto.createHmac('sha256', getCredentialSigningKey()).update(canonical).digest('hex');
}

function safeCompareHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function isSafeWebhookUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isSafeWebsiteUrl(raw: string): boolean {
  if (!raw) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// 20 Global AI roles cleanly mapped onto the existing live /api/ai/assist engine (zero duplication!)
const GLOBAL_AI_ROLES: Array<{
  id: number;
  name: string;
  taskType: AiAssistanceEntry['taskType'];
  domain: NonNullable<AiAssistanceEntry['domain']>;
}> = [
  { id: 1, name: 'Universal AI Education Engine', taskType: 'lesson_explanation', domain: 'education' },
  { id: 2, name: 'Global AI Teacher Assistant', taskType: 'lesson_plan', domain: 'education' },
  { id: 3, name: 'Global AI Student Tutor', taskType: 'lesson_explanation', domain: 'education' },
  { id: 4, name: 'AI Parent Assistant', taskType: 'progress_analysis', domain: 'education' },
  { id: 5, name: 'AI School Administrator', taskType: 'institutional_decision_support', domain: 'education' },
  { id: 6, name: 'AI University Assistant', taskType: 'institutional_decision_support', domain: 'education' },
  { id: 7, name: 'AI Educational Research Assistant', taskType: 'economic_analysis', domain: 'economy' },
  { id: 8, name: 'AI Curriculum Development', taskType: 'study_notes', domain: 'education' },
  { id: 9, name: 'AI Lesson Plan Generator', taskType: 'lesson_plan', domain: 'education' },
  { id: 10, name: 'AI Examination Generator', taskType: 'assessment_generation', domain: 'education' },
  { id: 11, name: 'AI Automatic Assessment (Advisory)', taskType: 'automatic_grading', domain: 'education' },
  { id: 12, name: 'AI Multilingual Translation', taskType: 'multilingual_translation', domain: 'education' },
  { id: 13, name: 'AI Voice & Speech Engine', taskType: 'voice_assistant', domain: 'education' },
  { id: 14, name: 'AI Personalized Learning', taskType: 'practice_questions', domain: 'education' },
  { id: 15, name: 'AI Education Analytics', taskType: 'predictive_analytics', domain: 'economy' },
  { id: 16, name: 'AI Educational Recommendation', taskType: 'progress_analysis', domain: 'education' },
  { id: 17, name: 'AI Accessibility Assistant', taskType: 'voice_assistant', domain: 'education' },
  { id: 18, name: 'AI Knowledge Discovery', taskType: 'study_notes', domain: 'education' },
  { id: 19, name: 'AI Educational Decision Support', taskType: 'institutional_decision_support', domain: 'education' },
  { id: 20, name: 'AI Learning Content Generator', taskType: 'lesson_explanation', domain: 'education' },
];

// 1. Overview: 7 Divisions, 20 AI Roles, 7 Regions, Live Counts & Honest Runtime Disclosure
globalNetworkRouter.get('/global-network/overview', (req, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const eco = db.superEcosystem;
  const session = extractSessionFromRequest(req);
  const isAdmin = !!session && (ADMIN_ROLES as readonly string[]).includes(session.role);

  const divisions: Array<{
    code: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
    name: string;
    capabilitiesCount: number;
    moduleKey: ModuleKey;
    summary: string;
  }> = [
    { code: 'A', name: 'Global Education Intelligence', capabilitiesCount: 20, moduleKey: 'ai-assistant', summary: '20 AI roles mapped onto live Gemini /api/ai/assist with human oversight' },
    { code: 'B', name: 'Universal Student Ecosystem', capabilitiesCount: 20, moduleKey: 'students', summary: `${db.students.length} students · records, smart attendance, exams, passport, library` },
    { code: 'C', name: 'Universal Teacher Ecosystem', capabilitiesCount: 15, moduleKey: 'teachers', summary: `${db.teachers.length} teachers · portfolios, planning, HR & professional growth` },
    { code: 'D', name: 'Universal Institution Management', capabilitiesCount: 20, moduleKey: 'global-network', summary: `${g.institutions.length} directory institutions across 7 sovereign regions` },
    { code: 'E', name: 'Global Digital Identity & Credentials', capabilitiesCount: 13, moduleKey: 'global-network', summary: `${g.verifiableCredentials.length} signed VCs · ${db.certificates.length} certificates · QR verification` },
    { code: 'F', name: 'Global Communication Network', capabilitiesCount: 13, moduleKey: 'smart-call-x', summary: 'WebRTC voice/video, multilingual alerts, emergency broadcasts' },
    { code: 'G', name: 'Global Opportunity Network', capabilitiesCount: 10, moduleKey: 'super-ecosystem', summary: `${db.scholarshipPrograms.length} scholarships · ${eco?.careerOpportunities.length || 0} careers · ${eco?.researchProjects.length || 0} research` },
  ];

  res.json({
    vision: 'Education Without Borders — One Planet, One Digital Education Network',
    runtimeDisclosure:
      'Live single-node Node.js + Express + React 19 sandbox running in europe-west1. Multi-region PostgreSQL/Redis clusters, Kubernetes autoscaling, Flutter native apps, and C++20 Drogon microservices are target external deployment architectures documented in migration 015 and OpenAPI 3.1.',
    divisions,
    aiRoles: GLOBAL_AI_ROLES,
    regions: g.regions.map((r) => ({
      ...r,
      institutionCount: g.institutions.filter((i) => i.regionId === r.id).length,
    })),
    totals: {
      regionsConfigured: g.regions.length,
      regionsActiveInSandbox: g.regions.filter((r) => r.status === 'active').length,
      institutionsTotal: g.institutions.length,
      institutionsVerified: g.institutions.filter((i) => i.verificationStatus === 'verified').length,
      countriesRepresented: new Set(g.institutions.map((i) => i.countryCode)).size,
      verifiableCredentialsActive: g.verifiableCredentials.filter((c) => c.status === 'active').length,
      webhooksActive: isAdmin ? g.webhooks.filter((w) => w.active).length : 0,
      privacyConsentsRecorded: g.privacyConsents.length,
      openRetentionRequests: isAdmin ? g.retentionRequests.filter((r) => r.status !== 'completed' && r.status !== 'declined').length : 0,
    },
  });
});

// 2. Multi-Region Control Plane (Residency & Cross-Region Exchange Policies)
globalNetworkRouter.get('/global-network/regions', (_req, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  res.json({
    regions: g.regions.map((r) => ({
      ...r,
      institutionCount: g.institutions.filter((i) => i.regionId === r.id).length,
    })),
  });
});

globalNetworkRouter.put(
  '/global-network/regions/:id',
  authenticate,
  allow(...GLOBAL_ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const g = getGlobalSlice(db);
    const region = g.regions.find((r) => r.id === req.params.id);
    if (!region) {
      res.status(404).json({ error: 'Global region not found.' });
      return;
    }
    if (typeof req.body?.crossRegionExchange === 'boolean') {
      region.crossRegionExchange = req.body.crossRegionExchange;
    }
    if (['active', 'degraded', 'maintenance', 'planned_external'].includes(req.body?.status)) {
      region.status = req.body.status;
    }
    if (typeof req.body?.dataResidencyPolicy === 'string' && req.body.dataResidencyPolicy.trim()) {
      region.dataResidencyPolicy = sanitizeText(req.body.dataResidencyPolicy, 320);
    }
    if (Number.isFinite(Number(req.body?.targetRtoMinutes))) {
      region.targetRtoMinutes = Math.max(1, Math.min(1440, Math.floor(Number(req.body.targetRtoMinutes))));
    }
    if (Number.isFinite(Number(req.body?.targetRpoMinutes))) {
      region.targetRpoMinutes = Math.max(0, Math.min(1440, Math.floor(Number(req.body.targetRpoMinutes))));
    }
    region.updatedBy = req.user!.name;
    region.updatedAt = new Date().toISOString();

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_region.updated',
      'global_region',
      region.id,
      `status=${region.status}, crossRegionExchange=${region.crossRegionExchange}`,
      'national',
    );
    writeDb(db);
    res.json({ region });
  },
);

// 3. Global Institutional Directory & Verification
globalNetworkRouter.get('/global-network/institutions', (req, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const regionFilter = sanitizeText(req.query.region, 32).toLowerCase();
  const q = sanitizeText(req.query.q, 80).toLowerCase();

  const institutions = g.institutions.filter((inst) => {
    if (regionFilter && regionFilter !== 'all' && inst.regionId !== regionFilter) return false;
    if (q) {
      return `${inst.name} ${inst.institutionCode} ${inst.countryName} ${inst.city} ${inst.institutionType}`
        .toLowerCase()
        .includes(q);
    }
    return true;
  });
  res.json({ institutions });
});

globalNetworkRouter.post(
  '/global-network/institutions',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const g = getGlobalSlice(db);
    const institutionCode = sanitizeText(req.body?.institutionCode, 32).toUpperCase();
    const name = sanitizeText(req.body?.name, 160);
    const countryCode = sanitizeText(req.body?.countryCode, 4).toUpperCase();
    const countryName = sanitizeText(req.body?.countryName, 80);
    const city = sanitizeText(req.body?.city, 80);
    const regionId = (VALID_REGIONS.includes(req.body?.regionId) ? req.body.regionId : 'africa') as GlobalRegionId;
    const dataResidencyRegion = (VALID_REGIONS.includes(req.body?.dataResidencyRegion)
      ? req.body.dataResidencyRegion
      : regionId) as GlobalRegionId;
    const institutionType = (['school', 'college', 'university', 'tvet', 'ministry', 'research_center'].includes(
      req.body?.institutionType,
    )
      ? req.body.institutionType
      : 'school') as GlobalInstitutionEntry['institutionType'];
    const websiteUrl = sanitizeText(req.body?.websiteUrl, 240);
    const accreditationRef = sanitizeText(req.body?.accreditationRef, 80);

    if (!institutionCode || !name || !countryCode || !countryName || !city) {
      res.status(400).json({ error: 'institutionCode, name, countryCode, countryName, and city are required.' });
      return;
    }
    if (!isSafeWebsiteUrl(websiteUrl)) {
      res.status(400).json({ error: 'websiteUrl must start with https:// or http://.' });
      return;
    }
    if (g.institutions.some((i) => i.institutionCode === institutionCode)) {
      res.status(409).json({ error: `Institution code ${institutionCode} already exists in the global directory.` });
      return;
    }

    const institution: GlobalInstitutionEntry = {
      id: makeId('ginst'),
      institutionCode,
      name,
      institutionType,
      countryCode,
      countryName,
      regionId,
      city,
      dataResidencyRegion,
      accreditationRef: accreditationRef || undefined,
      websiteUrl: websiteUrl || undefined,
      verificationStatus: 'pending',
      isPartnerDirectory: false,
      createdBy: req.user!.name,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    g.institutions.unshift(institution);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'global_institution.registered',
      'global_institution',
      institution.id,
      `${institutionCode} (${countryCode}/${regionId})`,
      'national',
    );
    writeDb(db);
    res.status(201).json({ institution });
  },
);

globalNetworkRouter.post(
  '/global-network/institutions/:id/verify',
  authenticate,
  allow(...GLOBAL_ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const g = getGlobalSlice(db);
    const inst = g.institutions.find((i) => i.id === req.params.id);
    if (!inst) {
      res.status(404).json({ error: 'Global institution not found.' });
      return;
    }
    const status = (['verified', 'suspended', 'pending'].includes(req.body?.status)
      ? req.body.status
      : 'verified') as GlobalInstitutionEntry['verificationStatus'];
    inst.verificationStatus = status;
    inst.verifiedBy = req.user!.name;
    inst.verifiedAt = new Date().toISOString().slice(0, 10);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `global_institution.${status}`,
      'global_institution',
      inst.id,
      `${inst.institutionCode} -> ${status}`,
      'national',
    );
    writeDb(db);
    res.json({ institution: inst });
  },
);

// 4. Verifiable Digital Credentials (W3C VC JSON-LD compatible + HMAC-SHA256 verification)
globalNetworkRouter.get('/global-network/credentials', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const canAll = (STAFF_ROLES as readonly string[]).includes(req.user!.role);
  const list = g.verifiableCredentials.filter((vc) => {
    if (canAll) return true;
    return vc.subjectId === req.user!.sub || vc.subjectId === req.user!.studentId;
  });
  res.json({ credentials: list });
});

globalNetworkRouter.post(
  '/global-network/credentials/issue',
  authenticate,
  allow(...STAFF_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const g = getGlobalSlice(db);
    const subjectId = sanitizeText(req.body?.subjectId, 80);
    const subjectName = sanitizeText(req.body?.subjectName, 140);
    const title = sanitizeText(req.body?.title, 180);
    const issuerInstitutionId = sanitizeText(req.body?.issuerInstitutionId, 80) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
    const matchedInst = g.institutions.find((i) => i.id === issuerInstitutionId || i.institutionCode === issuerInstitutionId);
    const matchedSchool = db.schools.find((s) => s.id === issuerInstitutionId);
    const issuerName = sanitizeText(req.body?.issuerName, 160) || matchedInst?.name || matchedSchool?.name || db.institutionName;
    const regionId = (VALID_REGIONS.includes(req.body?.regionId)
      ? req.body.regionId
      : matchedInst?.regionId || 'africa') as GlobalRegionId;
    const credentialType = ([
      'StudentDigitalID',
      'TeacherDigitalID',
      'DigitalDiploma',
      'DigitalCertificate',
      'DigitalTranscript',
      'EducationPassport',
    ].includes(req.body?.credentialType)
      ? req.body.credentialType
      : 'DigitalCertificate') as VerifiableCredentialEnvelope['credentialType'];

    if (!subjectId || !subjectName || !title) {
      res.status(400).json({ error: 'subjectId, subjectName, and title are required.' });
      return;
    }

    const baseEnv = {
      id: makeId('vc'),
      credentialCode: `UEMS-VC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      issuerInstitutionId,
      issuerName,
      subjectId,
      subjectName,
      credentialType,
      title,
      regionId,
      issuedAt: new Date().toISOString(),
      expiresAt: sanitizeText(req.body?.expiresAt, 32) || undefined,
      context: ['https://www.w3.org/2018/credentials/v1', 'https://uems.global/credentials/v1'],
      credentialSubject: {
        id: `urn:uems:subject:${subjectId}`,
        name: subjectName,
        title,
        institution: issuerName,
        region: regionId,
        gradeOrProgram: sanitizeText(req.body?.gradeOrProgram, 80) || undefined,
        academicYear: sanitizeText(req.body?.academicYear, 20) || db.academicYear,
      },
      signatureAlg: 'HMAC-SHA256' as const,
    };

    const signatureHex = signCredential(canonicalCredentialPayload(baseEnv));
    const credential: VerifiableCredentialEnvelope = {
      ...baseEnv,
      signatureHex,
      status: 'active',
    };

    g.verifiableCredentials.unshift(credential);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'verifiable_credential.issued',
      'verifiable_credential',
      credential.id,
      `${credential.credentialCode} · ${credentialType} -> ${subjectName}`,
      issuerInstitutionId,
    );
    writeDb(db);
    res.status(201).json({ credential });
  },
);

globalNetworkRouter.post('/global-network/credentials/verify', (req, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const credentialCode = sanitizeText(req.body?.credentialCode, 64).toUpperCase();
  const suppliedEnvelope = req.body?.envelope as Partial<VerifiableCredentialEnvelope> | undefined;

  if (suppliedEnvelope && typeof suppliedEnvelope === 'object') {
    const candidate = {
      id: String(suppliedEnvelope.id || ''),
      credentialCode: String(suppliedEnvelope.credentialCode || ''),
      issuerInstitutionId: String(suppliedEnvelope.issuerInstitutionId || ''),
      issuerName: String(suppliedEnvelope.issuerName || ''),
      subjectId: String(suppliedEnvelope.subjectId || ''),
      subjectName: String(suppliedEnvelope.subjectName || ''),
      credentialType: (suppliedEnvelope.credentialType || 'DigitalCertificate') as VerifiableCredentialEnvelope['credentialType'],
      title: String(suppliedEnvelope.title || ''),
      regionId: (suppliedEnvelope.regionId || 'africa') as GlobalRegionId,
      issuedAt: String(suppliedEnvelope.issuedAt || ''),
      expiresAt: suppliedEnvelope.expiresAt,
      context: Array.isArray(suppliedEnvelope.context) ? suppliedEnvelope.context : [],
      credentialSubject: suppliedEnvelope.credentialSubject || {},
      signatureAlg: 'HMAC-SHA256' as const,
    };
    const expectedSig = signCredential(canonicalCredentialPayload(candidate));
    const sigValid = safeCompareHex(expectedSig, String(suppliedEnvelope.signatureHex || ''));
    const stored = g.verifiableCredentials.find((c) => c.credentialCode === candidate.credentialCode);
    const revoked = stored?.status === 'revoked';
    res.json({
      valid: sigValid && !revoked,
      signatureValid: sigValid,
      revoked,
      reason: !sigValid
        ? 'Cryptographic signature mismatch — credential payload may have been altered.'
        : revoked
          ? `Credential was revoked (${stored?.revokedReason || 'administrative action'}).`
          : 'Cryptographic signature verified.',
      credential: stored || null,
    });
    return;
  }

  if (!credentialCode) {
    res.status(400).json({ error: 'Provide credentialCode or full envelope JSON to verify.' });
    return;
  }

  const stored = g.verifiableCredentials.find((c) => c.credentialCode.toUpperCase() === credentialCode);
  if (!stored) {
    res.status(404).json({
      valid: false,
      signatureValid: false,
      revoked: false,
      reason: 'Credential code not found in registry.',
    });
    return;
  }

  const { signatureHex, status, revokedReason: _rr, revokedBy: _rb, revokedAt: _ra, ...unsigned } = stored;
  const expectedSig = signCredential(canonicalCredentialPayload(unsigned));
  const sigValid = safeCompareHex(expectedSig, signatureHex);
  const revoked = status === 'revoked';
  res.json({
    valid: sigValid && !revoked,
    signatureValid: sigValid,
    revoked,
    reason: revoked
      ? `Credential was revoked (${stored.revokedReason || 'administrative action'}).`
      : sigValid
        ? 'Cryptographic signature verified against central registry.'
        : 'Stored signature integrity check failed.',
    credential: stored,
  });
});

globalNetworkRouter.post(
  '/global-network/credentials/:id/revoke',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const g = getGlobalSlice(db);
    const vc = g.verifiableCredentials.find((c) => c.id === req.params.id || c.credentialCode === req.params.id);
    if (!vc) {
      res.status(404).json({ error: 'Verifiable credential not found.' });
      return;
    }
    vc.status = 'revoked';
    vc.revokedReason = sanitizeText(req.body?.reason, 240) || 'Revoked by authorized administrator';
    vc.revokedBy = req.user!.name;
    vc.revokedAt = new Date().toISOString();
    appendAudit(db, req.user!.name, req.user!.role, 'verifiable_credential.revoked', 'verifiable_credential', vc.id, vc.revokedReason, vc.issuerInstitutionId);
    writeDb(db);
    res.json({ credential: vc });
  },
);

// 5. Global Interoperability Standards: OneRoster v1.1, LTI 1.3 Readiness, OpenAPI 3.1 & Webhooks
globalNetworkRouter.get(
  '/global-network/oneroster/orgs',
  authenticate,
  allow(...STAFF_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const g = getGlobalSlice(db);
    const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
    const orgs = g.institutions
      .filter((inst) => canCross || inst.id === `ginst-${req.user!.schoolId}` || inst.isPartnerDirectory)
      .map((inst) => ({
        sourcedId: inst.id,
        status: inst.verificationStatus === 'suspended' ? 'tobedeleted' : 'active',
        dateLastModified: inst.verifiedAt || inst.createdAt,
        name: inst.name,
        type: inst.institutionType === 'school' ? 'school' : 'district',
        identifier: inst.institutionCode,
        metadata: {
          countryCode: inst.countryCode,
          regionId: inst.regionId,
          dataResidencyRegion: inst.dataResidencyRegion,
        },
      }));
    res.json({ standard: 'OneRoster v1.1 (JSON projection)', orgs });
  },
);

globalNetworkRouter.get(
  '/global-network/oneroster/users',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
    const students = db.students.filter((s) => canCross || !req.user!.schoolId || s.schoolId === req.user!.schoolId);
    const teachers = db.teachers.filter((t) => canCross || !req.user!.schoolId || t.schoolId === req.user!.schoolId);
    const users = [
      ...students.map((s) => ({
        sourcedId: s.studentUuid,
        status: s.status === 'Suspended' ? 'tobedeleted' : 'active',
        username: s.username || s.studentCode.toLowerCase(),
        givenName: s.firstName || s.fullName.split(' ')[0] || s.fullName,
        familyName: s.lastName || s.fullName.split(' ').slice(1).join(' ') || '',
        role: 'student',
        identifier: s.studentCode,
        orgs: [{ sourcedId: `ginst-${s.schoolId}`, type: 'org' }],
      })),
      ...teachers.map((t) => ({
        sourcedId: t.id,
        status: t.status === 'Active' ? 'active' : 'tobedeleted',
        username: t.username || t.staffCode.toLowerCase(),
        givenName: t.fullName.split(' ')[0] || t.fullName,
        familyName: t.fullName.split(' ').slice(1).join(' ') || '',
        role: 'teacher',
        identifier: t.staffCode,
        orgs: [{ sourcedId: `ginst-${t.schoolId}`, type: 'org' }],
      })),
    ];
    res.json({ standard: 'OneRoster v1.1 (JSON projection, RBAC-scoped)', count: users.length, users });
  },
);

globalNetworkRouter.get('/global-network/lti/metadata', (_req, res) => {
  res.json({
    standard: 'LTI 1.3 / OpenID Connect Integration Readiness',
    status: 'metadata_ready_external_platform_binding_required',
    issuer: 'https://uems.global',
    supportedCapabilities: ['OIDC Login Initiation', 'Deep Linking Readiness', 'OneRoster v1.1 JSON', 'SCORM Content Linking'],
    note: 'Connect an external LMS platform client_id and RSA public JWKS via server environment secrets before live production LTI launches.',
  });
});

globalNetworkRouter.get('/global-network/openapi.json', (_req, res) => {
  res.json({
    openapi: '3.1.0',
    info: {
      title: 'UEMS ∞ GLOBAL Interoperability API',
      version: '1.0.0',
      description: 'Live REST API specification for UEMS ∞ GLOBAL multi-region registry, directory, verifiable credentials, OneRoster projections, privacy consents, webhooks, and anonymized analytics.',
    },
    servers: [{ url: '/api', description: 'Active UEMS ∞ GLOBAL API Node' }],
    paths: {
      '/global-network/overview': { get: { summary: '7 divisions, 20 AI roles, 7 regions, and live counts' } },
      '/global-network/regions': { get: { summary: 'List global regional nodes & residency policies' } },
      '/global-network/regions/{id}': { put: { summary: 'Update region residency/exchange settings (Global Admin RBAC)' } },
      '/global-network/institutions': { get: { summary: 'Search global institutional directory' }, post: { summary: 'Register institution in directory (Admin RBAC)' } },
      '/global-network/institutions/{id}/verify': { post: { summary: 'Verify or suspend institutional directory entry (Global Admin RBAC)' } },
      '/global-network/credentials': { get: { summary: 'List authorized verifiable digital credentials' } },
      '/global-network/credentials/issue': { post: { summary: 'Issue HMAC-SHA256 signed W3C-compatible credential (Staff RBAC)' } },
      '/global-network/credentials/verify': { post: { summary: 'Cryptographically verify credential code or JSON envelope' } },
      '/global-network/credentials/{id}/revoke': { post: { summary: 'Revoke a verifiable credential (Admin RBAC)' } },
      '/global-network/oneroster/orgs': { get: { summary: 'OneRoster v1.1 orgs JSON export (Staff RBAC)' } },
      '/global-network/oneroster/users': { get: { summary: 'OneRoster v1.1 users JSON export (Admin RBAC)' } },
      '/global-network/webhooks': { get: { summary: 'List webhook subscriptions (Admin RBAC)' }, post: { summary: 'Register SSRF-safe HTTPS webhook (Admin RBAC)' } },
      '/global-network/privacy/consent': { get: { summary: 'Read current user consent & minor-protection flags' }, put: { summary: 'Update consent preferences' } },
      '/global-network/privacy/export-me': { get: { summary: 'Export authenticated user personal data bundle' } },
      '/global-network/privacy/retention-requests': { post: { summary: 'Submit export, erasure, correction, or residency-transfer request' } },
      '/global-network/analytics/summary': { get: { summary: 'K-threshold anonymized global/regional education analytics' } },
    },
  });
});

globalNetworkRouter.get('/global-network/webhooks', authenticate, allow(...ADMIN_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
  const hooks = g.webhooks
    .filter((w) => canCross || w.ownerUserId === req.user!.sub)
    .map(({ signingSecretHash: _omit, ...safe }) => safe);
  res.json({ webhooks: hooks, supportedTopics: VALID_WEBHOOK_TOPICS });
});

globalNetworkRouter.post('/global-network/webhooks', authenticate, allow(...ADMIN_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const label = sanitizeText(req.body?.label, 100);
  const targetUrl = sanitizeText(req.body?.targetUrl, 300);
  const rawTopics: unknown[] = Array.isArray(req.body?.eventTopics) ? req.body.eventTopics : [];
  const eventTopics = rawTopics.filter((t: unknown): t is string =>
    (VALID_WEBHOOK_TOPICS as readonly string[]).includes(String(t)),
  );

  if (!label || !targetUrl) {
    res.status(400).json({ error: 'label and targetUrl are required.' });
    return;
  }
  if (!isSafeWebhookUrl(targetUrl)) {
    res.status(400).json({
      error: 'Webhook targetUrl must use HTTPS and cannot point to localhost or private/internal IP ranges.',
    });
    return;
  }
  const secretOnce = `whsec_${crypto.randomBytes(18).toString('hex')}`;
  const hook: GlobalWebhookSubscription = {
    id: makeId('wh'),
    ownerUserId: req.user!.sub,
    institutionId: req.user!.schoolId || 'national',
    label,
    targetUrl,
    eventTopics: eventTopics.length ? eventTopics : ['credential.issued'],
    signingSecretHash: sha256Hex(secretOnce),
    secretPrefix: `${secretOnce.slice(0, 12)}...`,
    active: true,
    createdAt: new Date().toISOString(),
  };
  g.webhooks.unshift(hook);
  appendAudit(db, req.user!.name, req.user!.role, 'global_webhook.created', 'global_webhook', hook.id, `${label} -> ${targetUrl}`, hook.institutionId);
  writeDb(db);
  const { signingSecretHash: _omit, ...safeHook } = hook;
  res.status(201).json({ webhook: safeHook, signingSecretShownOnce: secretOnce });
});

globalNetworkRouter.delete('/global-network/webhooks/:id', authenticate, allow(...ADMIN_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const idx = g.webhooks.findIndex((w) => w.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Webhook subscription not found.' });
    return;
  }
  const hook = g.webhooks[idx];
  if (!CROSS_SCHOOL_ROLES.has(req.user!.role) && hook.ownerUserId !== req.user!.sub) {
    res.status(403).json({ error: 'Cannot delete another institution webhook.' });
    return;
  }
  g.webhooks.splice(idx, 1);
  appendAudit(db, req.user!.name, req.user!.role, 'global_webhook.deleted', 'global_webhook', hook.id, hook.label, hook.institutionId);
  writeDb(db);
  res.json({ ok: true, deletedId: hook.id });
});

// 6. Privacy, Consent, Minor Protection & Right-to-Export / Retention Requests
globalNetworkRouter.get('/global-network/privacy/consent', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const existing = g.privacyConsents.find((c) => c.userId === req.user!.sub);
  const consent: GlobalPrivacyConsent = existing || {
    userId: req.user!.sub,
    userName: req.user!.name,
    isMinor: req.user!.role === 'student',
    guardianVerified: false,
    allowCrossRegionExchange: false,
    allowAiPersonalization: true,
    allowAnonymizedAnalytics: true,
    allowResearchAggregation: false,
    dataResidencyRegion: 'africa',
    updatedAt: new Date().toISOString(),
  };
  const myRequests = g.retentionRequests.filter((r) =>
    (ADMIN_ROLES as readonly string[]).includes(req.user!.role) || r.requesterUserId === req.user!.sub,
  );
  res.json({ consent, retentionRequests: myRequests });
});

globalNetworkRouter.put('/global-network/privacy/consent', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const isMinor = typeof req.body?.isMinor === 'boolean' ? req.body.isMinor : req.user!.role === 'student';
  const guardianVerified = typeof req.body?.guardianVerified === 'boolean' ? req.body.guardianVerified : false;

  // Minor protection safeguard: disallow cross-region exchange without guardian verification
  if (isMinor && req.body?.allowCrossRegionExchange === true && !guardianVerified) {
    res.status(403).json({
      error: 'Minor protection safeguard: verified guardian consent is required before enabling cross-region data exchange.',
    });
    return;
  }

  const residency = (VALID_REGIONS.includes(req.body?.dataResidencyRegion)
    ? req.body.dataResidencyRegion
    : 'africa') as GlobalRegionId;

  const updated: GlobalPrivacyConsent = {
    userId: req.user!.sub,
    userName: req.user!.name,
    isMinor,
    guardianVerified,
    allowCrossRegionExchange: Boolean(req.body?.allowCrossRegionExchange),
    allowAiPersonalization: req.body?.allowAiPersonalization !== false,
    allowAnonymizedAnalytics: req.body?.allowAnonymizedAnalytics !== false,
    allowResearchAggregation: Boolean(req.body?.allowResearchAggregation),
    dataResidencyRegion: residency,
    updatedAt: new Date().toISOString(),
  };
  const idx = g.privacyConsents.findIndex((c) => c.userId === req.user!.sub);
  if (idx >= 0) g.privacyConsents[idx] = updated;
  else g.privacyConsents.unshift(updated);

  appendAudit(db, req.user!.name, req.user!.role, 'privacy.consent_updated', 'privacy_consent', req.user!.sub, `residency=${residency}, crossRegion=${updated.allowCrossRegionExchange}`, req.user!.schoolId || 'national');
  writeDb(db);
  res.json({ consent: updated });
});

globalNetworkRouter.get('/global-network/privacy/export-me', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const sub = req.user!.sub;
  const studentRecord = req.user!.studentId
    ? db.students.find((s) => s.id === req.user!.studentId) || null
    : null;
  const bundle = {
    exportedAt: new Date().toISOString(),
    dataController: 'UEMS ∞ GLOBAL',
    accountSummary: {
      userId: sub,
      username: req.user!.username,
      fullName: req.user!.name,
      role: req.user!.role,
      schoolId: req.user!.schoolId || null,
    },
    privacyConsent: g.privacyConsents.find((c) => c.userId === sub) || null,
    retentionRequests: g.retentionRequests.filter((r) => r.requesterUserId === sub),
    verifiableCredentials: g.verifiableCredentials.filter(
      (c) => c.subjectId === sub || (req.user!.studentId && c.subjectId === req.user!.studentId),
    ),
    aiPromptsCount: db.aiLogs.filter((l) => l.userId === sub).length,
    studentRecord: studentRecord
      ? {
          studentCode: studentRecord.studentCode,
          fullName: studentRecord.fullName,
          gradeLevel: studentRecord.gradeLevel,
          section: studentRecord.section,
          status: studentRecord.status,
        }
      : null,
  };
  res.json(bundle);
});

globalNetworkRouter.post('/global-network/privacy/retention-requests', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const requestType = (['export', 'erasure', 'correction', 'residency_transfer'].includes(req.body?.requestType)
    ? req.body.requestType
    : 'export') as DataRetentionRequest['requestType'];
  const reason = sanitizeText(req.body?.reason, 500);
  if (!reason) {
    res.status(400).json({ error: 'Please provide a brief reason for your data request.' });
    return;
  }
  const nowIso = new Date().toISOString();
  const record: DataRetentionRequest = {
    id: makeId('drq'),
    requesterUserId: req.user!.sub,
    requesterName: req.user!.name,
    requestType,
    reason,
    status: 'submitted',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  g.retentionRequests.unshift(record);
  appendAudit(db, req.user!.name, req.user!.role, `privacy.request_${requestType}`, 'data_retention_request', record.id, reason, req.user!.schoolId || 'national');
  writeDb(db);
  res.status(201).json({ request: record });
});

// 7. Anonymized & K-Thresholded Global Education Intelligence Analytics
globalNetworkRouter.get('/global-network/analytics/summary', (_req, res) => {
  const db = readDb();
  const g = getGlobalSlice(db);
  const K_THRESHOLD = 2;

  const byRegion = g.regions.map((reg) => {
    const insts = g.institutions.filter((i) => i.regionId === reg.id);
    const verifiedCount = insts.filter((i) => i.verificationStatus === 'verified').length;
    const credsCount = g.verifiableCredentials.filter((c) => c.regionId === reg.id && c.status === 'active').length;
    const suppressed = insts.length > 0 && insts.length < K_THRESHOLD;
    return {
      regionId: reg.id,
      displayName: reg.displayName,
      status: reg.status,
      institutionsCount: insts.length,
      verifiedInstitutions: suppressed ? null : verifiedCount,
      activeCredentials: suppressed ? null : credsCount,
      privacySuppressed: suppressed,
    };
  });

  const totalAtt = db.attendance.length;
  const presentAtt = db.attendance.filter((a) => a.status === 'Present' || a.status === 'Late').length;
  const avgAttendancePct = totalAtt >= K_THRESHOLD ? Math.round((presentAtt / totalAtt) * 100) : null;

  const totalMarks = db.marks.length;
  const avgScore =
    totalMarks >= K_THRESHOLD
      ? Number(
          (
            db.marks.reduce((acc, m) => acc + (m.maxScore > 0 ? (m.score / m.maxScore) * 100 : 0), 0) /
            totalMarks
          ).toFixed(1),
        )
      : null;

  res.json({
    privacyPolicy: `Aggregated and anonymized with k-anonymity threshold k=${K_THRESHOLD}. No student PII is exposed.`,
    globalSummary: {
      totalInstitutions: g.institutions.length,
      totalCountries: new Set(g.institutions.map((i) => i.countryCode)).size,
      totalStudentsEnrolled: db.students.length,
      totalTeachersActive: db.teachers.length,
      anonymizedAttendanceRatePct: avgAttendancePct,
      anonymizedNormalizedExamAvgPct: avgScore,
      activeScholarshipPrograms: db.scholarshipPrograms.filter((s) => s.status === 'open').length,
      activeVerifiableCredentials: g.verifiableCredentials.filter((c) => c.status === 'active').length,
    },
    byRegion,
  });
});
