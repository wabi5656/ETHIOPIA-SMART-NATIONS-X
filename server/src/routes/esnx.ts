import crypto from 'crypto';
import express from 'express';
import {
  allow,
  authenticate,
  extractSessionFromRequest,
  type AuthRequest,
} from '../auth.ts';
import { appendAudit, makeId, readDb, writeDb } from '../db.ts';
import {
  renderServiceRequestNotification,
  resolveRequestLang,
  sendLocalizedError,
} from '../i18n/messages.ts';
import type {
  AgriAdvisory,
  AgriMarketPrice,
  EmploymentApplication,
  EmploymentOpportunity,
  EsnxSector,
  ServiceRequestRecord,
  UserRole,
} from '../../../src/types/uems.ts';

export const esnxRouter = express.Router();

function sanitizeText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

const VALID_SECTORS = new Set<EsnxSector>([
  'government',
  'agriculture',
  'healthcare',
  'education',
  'employment',
  'industry',
  'transportation',
  'energy',
  'environment',
  'disaster',
  'finance',
  'innovation',
  'statistics',
  'ai',
  'transparency',
]);

const OFFICER_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
  'university_admin',
] as const;

// 1. Public National Service Directory (searchable/filterable across 15 ESN-X sectors)
esnxRouter.get('/esnx/services', (req, res) => {
  const db = readDb();
  const sector = sanitizeText(req.query.sector, 32) as EsnxSector | '';
  const query = sanitizeText(req.query.q, 100).toLowerCase();

  let services = db.esnxServices;
  if (sector && VALID_SECTORS.has(sector)) {
    services = services.filter((s) => s.sector === sector);
  }
  if (query) {
    services = services.filter(
      (s) =>
        s.title.toLowerCase().includes(query) ||
        s.summary.toLowerCase().includes(query) ||
        s.ministryOrAgency.toLowerCase().includes(query) ||
        s.serviceCode.toLowerCase().includes(query),
    );
  }

  res.json({ services, total: services.length });
});

// 2. Submit Citizen / Institutional Service Request (supports Temporary Service ID, never auto-denies)
esnxRouter.post('/esnx/services/:id/request', (req, res) => {
  const db = readDb();
  const service = db.esnxServices.find((s) => s.id === req.params.id);
  if (!service) {
    res.status(404).json({ error: 'Requested national service was not found.' });
    return;
  }

  const session = extractSessionFromRequest(req);
  const applicantName =
    sanitizeText(req.body?.applicantName, 120) || session?.name || '';
  const applicantRegion = sanitizeText(req.body?.applicantRegion, 100) || 'Addis Ababa / Finfinne';
  const summary = sanitizeText(req.body?.summary, 500);
  const suppliedTempId = sanitizeText(req.body?.temporaryServiceId, 48);

  if (!applicantName || summary.length < 8) {
    res.status(400).json({
      error: 'Applicant name and a brief service request description (at least 8 characters) are required.',
    });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const seq = 101 + db.esnxServiceRequests.length;
  const temporaryServiceId =
    suppliedTempId ||
    `TMP-ESN-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;

  const requestRecord: ServiceRequestRecord = {
    id: makeId('sreq'),
    trackingCode: `ESN-REQ-${new Date().getFullYear()}-${seq}`,
    serviceId: service.id,
    serviceTitle: service.title,
    sector: service.sector,
    applicantName,
    applicantRegion,
    temporaryServiceId,
    summary,
    status: 'submitted',
    humanOversightConfirmed: true,
    createdAt: today,
    updatedAt: today,
  };

  db.esnxServiceRequests.unshift(requestRecord);
  const reqLang = resolveRequestLang(req);
  const localizedNotif = renderServiceRequestNotification(
    reqLang,
    requestRecord.trackingCode,
    applicantName,
    applicantRegion,
    service.title,
  );
  db.notifications.unshift({
    id: makeId('ntf'),
    schoolId: 'national',
    recipientRole: 'national_admin',
    title: localizedNotif.title,
    message: localizedNotif.message,
    read: false,
    createdAt: today,
  });

  appendAudit(
    db,
    session?.name || applicantName,
    session?.role || 'viewer',
    'esnx.service_requested',
    'esnx_service_request',
    requestRecord.id,
    `${requestRecord.trackingCode} · ${service.serviceCode}`,
    session?.schoolId || 'national',
  );
  writeDb(db);

  res.status(201).json({ request: requestRecord });
});

// 3. Human Officer Review of Service Request (strictly forbids automated/unassisted denial)
esnxRouter.post(
  '/esnx/service-requests/:id/review',
  authenticate,
  allow(...OFFICER_ROLES),
  (req: AuthRequest, res) => {
    const decision = sanitizeText(req.body?.status || req.body?.decision, 32);
    const reviewNote = sanitizeText(req.body?.reviewNote, 300);

    if (decision === 'denied' || decision === 'rejected') {
      sendLocalizedError(req, res, 400, 'ERR_AUTO_DENIAL_PROHIBITED');
      return;
    }

    if (!['in_review', 'approved', 'clarification_requested'].includes(decision)) {
      res.status(400).json({
        error: 'Status must be in_review, approved, or clarification_requested.',
      });
      return;
    }

    const db = readDb();
    const idx = db.esnxServiceRequests.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Service request not found.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    db.esnxServiceRequests[idx] = {
      ...db.esnxServiceRequests[idx],
      status: decision as ServiceRequestRecord['status'],
      reviewedBy: req.user!.name,
      reviewNote: reviewNote || db.esnxServiceRequests[idx].reviewNote,
      humanOversightConfirmed: true,
      updatedAt: today,
    };

    const updated = db.esnxServiceRequests[idx];
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `esnx.service_${decision}`,
      'esnx_service_request',
      updated.id,
      `${updated.trackingCode} -> ${decision}`,
      req.user!.schoolId || 'national',
    );
    writeDb(db);

    res.json({ request: updated });
  },
);

// 4. Smart Agriculture: Update or Add Market Price (DEMO DATA)
esnxRouter.post(
  '/esnx/agriculture/prices',
  authenticate,
  allow(...OFFICER_ROLES, 'finance'),
  (req: AuthRequest, res) => {
    const commodity = sanitizeText(req.body?.commodity, 100);
    const category = (
      ['Grain', 'Pulse', 'Oilseed', 'Coffee & Spice', 'Horticulture', 'Livestock'].includes(
        req.body?.category,
      )
        ? req.body.category
        : 'Grain'
    ) as AgriMarketPrice['category'];
    const marketName = sanitizeText(req.body?.marketName, 120);
    const region = sanitizeText(req.body?.region, 80);
    const unit = sanitizeText(req.body?.unit, 60) || '100 kg (Quintal)';
    const priceEtb = Number(req.body?.priceEtb);

    if (!commodity || !marketName || !region || !Number.isFinite(priceEtb) || priceEtb <= 0) {
      res.status(400).json({
        error: 'Commodity, market name, region, and positive ETB price are required.',
      });
      return;
    }

    const db = readDb();
    const today = new Date().toISOString().slice(0, 10);
    const existingIdx = db.agriPrices.findIndex(
      (p) =>
        p.commodity.toLowerCase() === commodity.toLowerCase() &&
        p.marketName.toLowerCase() === marketName.toLowerCase(),
    );

    let saved: AgriMarketPrice;
    if (existingIdx >= 0) {
      const prev = db.agriPrices[existingIdx];
      const pct = prev.priceEtb > 0 ? Number((((priceEtb - prev.priceEtb) / prev.priceEtb) * 100).toFixed(1)) : 0;
      const trend: AgriMarketPrice['trend'] = pct > 0.2 ? 'up' : pct < -0.2 ? 'down' : 'stable';
      saved = {
        ...prev,
        category,
        region,
        unit,
        priceEtb,
        trend,
        changePct: pct,
        updatedAt: today,
        sourceLabel: 'DEMO DATA',
      };
      db.agriPrices[existingIdx] = saved;
    } else {
      const trend = (['up', 'stable', 'down'].includes(req.body?.trend)
        ? req.body.trend
        : 'stable') as AgriMarketPrice['trend'];
      const changePct = Number.isFinite(Number(req.body?.changePct))
        ? Number(req.body.changePct)
        : 0;
      saved = {
        id: makeId('agr'),
        commodity,
        category,
        marketName,
        region,
        unit,
        priceEtb,
        trend,
        changePct,
        updatedAt: today,
        sourceLabel: 'DEMO DATA',
      };
      db.agriPrices.unshift(saved);
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'esnx.agri_price_updated',
      'agri_market_price',
      saved.id,
      `${saved.commodity} (${saved.marketName}): ETB ${saved.priceEtb}`,
      'national',
    );
    writeDb(db);

    res.status(existingIdx >= 0 ? 200 : 201).json({ price: saved });
  },
);

// 5. Smart Agriculture: Publish Regional Advisory (DEMO DATA)
esnxRouter.post(
  '/esnx/agriculture/advisories',
  authenticate,
  allow(...OFFICER_ROLES, 'teacher'),
  (req: AuthRequest, res) => {
    const title = sanitizeText(req.body?.title, 160);
    const region = sanitizeText(req.body?.region, 100);
    const cropFocus = sanitizeText(req.body?.cropFocus, 80) || 'Mixed Crops';
    const severity = (['advisory', 'watch', 'urgent'].includes(req.body?.severity)
      ? req.body.severity
      : 'advisory') as AgriAdvisory['severity'];
    const summary = sanitizeText(req.body?.summary, 400);
    const recommendedAction = sanitizeText(req.body?.recommendedAction, 400);

    if (!title || !region || !summary || !recommendedAction) {
      res.status(400).json({
        error: 'Title, region, summary, and recommended field action are required.',
      });
      return;
    }

    const db = readDb();
    const today = new Date().toISOString().slice(0, 10);
    const advisory: AgriAdvisory = {
      id: makeId('adv'),
      title,
      region,
      cropFocus,
      severity,
      summary,
      recommendedAction,
      issuedBy: req.user!.name,
      issuedAt: today,
      sourceLabel: 'DEMO DATA',
    };

    db.agriAdvisories.unshift(advisory);
    db.notifications.unshift({
      id: makeId('ntf'),
      schoolId: 'national',
      recipientRole: 'national_admin',
      title: `Agri ${severity.toUpperCase()}: ${title}`,
      message: `${region} (${cropFocus}) — ${recommendedAction}`,
      read: false,
      createdAt: today,
    });

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'esnx.agri_advisory_published',
      'agri_advisory',
      advisory.id,
      `${title} · ${region}`,
      'national',
    );
    writeDb(db);

    res.status(201).json({ advisory });
  },
);

// 6. Employment & Skills: Post Opportunity (DEMO DATA)
esnxRouter.post(
  '/esnx/employment/opportunities',
  authenticate,
  allow(...OFFICER_ROLES),
  (req: AuthRequest, res) => {
    const title = sanitizeText(req.body?.title, 160);
    const organization = sanitizeText(req.body?.organization, 140);
    const category = (
      [
        'Digital & ICT',
        'Agriculture & Agri-Tech',
        'TVET & Manufacturing',
        'Healthcare',
        'Education',
        'Public Service',
      ].includes(req.body?.category)
        ? req.body.category
        : 'Digital & ICT'
    ) as EmploymentOpportunity['category'];
    const opportunityType = (['job', 'training', 'apprenticeship'].includes(req.body?.opportunityType)
      ? req.body.opportunityType
      : 'job') as EmploymentOpportunity['opportunityType'];
    const region = sanitizeText(req.body?.region, 100) || 'Addis Ababa / Finfinne';
    const deadline = sanitizeText(req.body?.deadline, 20) || '2027-06-30';
    const slots = Math.max(1, Math.min(5000, Number(req.body?.slots) || 10));
    const salaryOrStipendEtb = Number.isFinite(Number(req.body?.salaryOrStipendEtb))
      ? Number(req.body.salaryOrStipendEtb)
      : undefined;

    if (!title || !organization) {
      res.status(400).json({ error: 'Opportunity title and host organization are required.' });
      return;
    }

    const db = readDb();
    const prefix = opportunityType === 'job' ? 'JOB' : opportunityType === 'training' ? 'TRN' : 'APP';
    const opportunity: EmploymentOpportunity = {
      id: makeId('emp'),
      code: `${prefix}-ESN-${new Date().getFullYear()}-${String(db.employmentOpportunities.length + 1).padStart(2, '0')}`,
      title,
      organization,
      category,
      opportunityType,
      region,
      salaryOrStipendEtb,
      deadline,
      slots,
      status: 'open',
      sourceLabel: 'DEMO DATA',
    };

    db.employmentOpportunities.unshift(opportunity);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'esnx.employment_posted',
      'employment_opportunity',
      opportunity.id,
      `${opportunity.code} · ${title}`,
      'national',
    );
    writeDb(db);

    res.status(201).json({ opportunity });
  },
);

// 7. Employment & Skills: Submit Application
esnxRouter.post('/esnx/employment/:id/apply', (req, res) => {
  const db = readDb();
  const opportunity = db.employmentOpportunities.find((o) => o.id === req.params.id);
  if (!opportunity) {
    res.status(404).json({ error: 'Opportunity not found.' });
    return;
  }
  if (opportunity.status !== 'open') {
    res.status(400).json({ error: 'Applications are closed for this opportunity.' });
    return;
  }

  const session = extractSessionFromRequest(req);
  const applicantName = sanitizeText(req.body?.applicantName, 120) || session?.name || '';
  const region = sanitizeText(req.body?.region, 100) || 'Oromia';
  const contactInfo = sanitizeText(req.body?.contactInfo, 120);
  const skillSummary = sanitizeText(req.body?.skillSummary, 400);

  if (!applicantName || !contactInfo || skillSummary.length < 8) {
    res.status(400).json({
      error: 'Applicant name, contact reference, and skill/education summary (min 8 chars) are required.',
    });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const application: EmploymentApplication = {
    id: makeId('eapp'),
    opportunityId: opportunity.id,
    opportunityTitle: opportunity.title,
    applicantName,
    region,
    contactInfo,
    skillSummary,
    status: 'submitted',
    submittedAt: today,
  };

  db.employmentApplications.unshift(application);
  db.notifications.unshift({
    id: makeId('ntf'),
    schoolId: 'national',
    recipientRole: 'national_admin',
    title: `Employment Application: ${opportunity.code}`,
    message: `${applicantName} (${region}) applied for ${opportunity.title}.`,
    read: false,
    createdAt: today,
  });

  appendAudit(
    db,
    session?.name || applicantName,
    session?.role || 'viewer',
    'esnx.employment_applied',
    'employment_application',
    application.id,
    `${opportunity.code} · ${applicantName}`,
    'national',
  );
  writeDb(db);

  res.status(201).json({ application });
});

// 8. Employment & Skills: Human Officer Review
esnxRouter.post(
  '/esnx/employment/applications/:id/review',
  authenticate,
  allow(...OFFICER_ROLES),
  (req: AuthRequest, res) => {
    const status = sanitizeText(req.body?.status, 32);
    const reviewNote = sanitizeText(req.body?.reviewNote, 240);
    if (!['shortlisted', 'accepted', 'clarification_requested'].includes(status)) {
      res.status(400).json({
        error: 'Status must be shortlisted, accepted, or clarification_requested.',
      });
      return;
    }

    const db = readDb();
    const idx = db.employmentApplications.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Employment application not found.' });
      return;
    }

    db.employmentApplications[idx] = {
      ...db.employmentApplications[idx],
      status: status as EmploymentApplication['status'],
      reviewedBy: req.user!.name,
      reviewNote: reviewNote || db.employmentApplications[idx].reviewNote,
    };

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `esnx.employment_${status}`,
      'employment_application',
      db.employmentApplications[idx].id,
      `${db.employmentApplications[idx].applicantName} -> ${status}`,
      'national',
    );
    writeDb(db);

    res.json({ application: db.employmentApplications[idx] });
  },
);

// 9. National Notification Broadcast (Citizen, Agricultural, Disaster, or Institutional Alerts)
esnxRouter.post(
  '/esnx/notifications',
  authenticate,
  allow(...OFFICER_ROLES, 'teacher'),
  (req: AuthRequest, res) => {
    const title = sanitizeText(req.body?.title, 140);
    const message = sanitizeText(req.body?.message, 400);
    const recipientRole = (sanitizeText(req.body?.recipientRole, 32) || 'national_admin') as UserRole;
    const schoolId = sanitizeText(req.body?.schoolId, 40) || 'national';

    if (!title || !message) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }

    const db = readDb();
    const notification = {
      id: makeId('ntf'),
      schoolId,
      recipientRole,
      title,
      message,
      read: false,
      createdAt: new Date().toISOString().slice(0, 10),
    };

    db.notifications.unshift(notification);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'esnx.notification_broadcast',
      'notification',
      notification.id,
      `${recipientRole}: ${title}`,
      schoolId,
    );
    writeDb(db);

    res.status(201).json({ notification });
  },
);

// 10. SSRF-Safe Application Link Validation & Configuration
function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '');
  if (clean === '::1' || clean === '::' || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) {
    return true;
  }
  const parts = clean.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export async function validateSafePublicUrl(rawUrl: string): Promise<{
  validFormat: boolean;
  ssrfBlocked?: boolean;
  error?: string;
  normalizedUrl?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { validFormat: false, error: 'Please provide a valid HTTP or HTTPS URL.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { validFormat: false, ssrfBlocked: true, error: 'Only HTTP or HTTPS URLs are permitted.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return {
      validFormat: false,
      ssrfBlocked: true,
      error: 'Internal, localhost, or cloud metadata hostnames are blocked by security policy.',
    };
  }

  // Reject literal IPv4/IPv6 in private/reserved ranges directly
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    if (isPrivateOrBlockedIp(host.replace(/^\[|\]$/g, ''))) {
      return {
        validFormat: false,
        ssrfBlocked: true,
        error: 'Private, loopback, and link-local IP addresses are blocked.',
      };
    }
  } else {
    try {
      const dns = await import('dns/promises');
      const resolved = await dns.lookup(host, { all: true });
      if (resolved.some((entry) => isPrivateOrBlockedIp(entry.address))) {
        return {
          validFormat: false,
          ssrfBlocked: true,
          error: 'Resolved destination IP belongs to a restricted private network.',
        };
      }
    } catch {
      // DNS resolution may fail in offline sandboxes; handled honestly during HTTP reachability check
    }
  }

  return { validFormat: true, normalizedUrl: parsed.toString().replace(/\/$/, '') };
}

async function checkUrlReachability(url: string): Promise<{
  status: 'active' | 'unreachable';
  httpStatus?: number;
  lastCheckedAt: string;
  lastError?: string;
}> {
  const checkedAt = new Date().toISOString();
  try {
    let response = await fetch(url, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(4500),
    });
    if (response.status === 405 || response.status === 501) {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(4500),
      });
    }
    if (response.status >= 500) {
      return {
        status: 'unreachable',
        httpStatus: response.status,
        lastCheckedAt: checkedAt,
        lastError: `Remote server returned HTTP ${response.status}`,
      };
    }
    return {
      status: 'active',
      httpStatus: response.status,
      lastCheckedAt: checkedAt,
    };
  } catch (err) {
    return {
      status: 'unreachable',
      lastCheckedAt: checkedAt,
      lastError: err instanceof Error ? err.message : 'Unable to reach remote URL from server.',
    };
  }
}

esnxRouter.get('/esnx/app-link', (_req, res) => {
  const db = readDb();
  res.json({ appLinkConfig: db.appLinkConfig });
});

esnxRouter.post(
  '/esnx/app-link/validate',
  authenticate,
  allow('national_admin', 'regional_admin'),
  async (req: AuthRequest, res) => {
    const db = readDb();
    const candidateUrl = sanitizeText(req.body?.url, 320) || db.appLinkConfig.url;
    const safety = await validateSafePublicUrl(candidateUrl);
    if (!safety.validFormat || !safety.normalizedUrl) {
      res.status(400).json({ error: safety.error || 'Invalid URL.' });
      return;
    }
    const reach = await checkUrlReachability(safety.normalizedUrl);
    if (candidateUrl === db.appLinkConfig.url) {
      db.appLinkConfig = {
        ...db.appLinkConfig,
        status: reach.status,
        httpStatus: reach.httpStatus,
        lastCheckedAt: reach.lastCheckedAt,
        lastError: reach.lastError,
      };
      writeDb(db);
    }
    res.json({
      url: safety.normalizedUrl,
      reachable: reach.status === 'active',
      ...reach,
    });
  },
);

esnxRouter.patch(
  '/esnx/app-link',
  authenticate,
  allow('national_admin', 'regional_admin'),
  async (req: AuthRequest, res) => {
    const rawUrl = sanitizeText(req.body?.url, 320);
    const label = sanitizeText(req.body?.label, 140) || 'ETHIOPIA SMART NATION X (ESN-X)';
    const safety = await validateSafePublicUrl(rawUrl);
    if (!safety.validFormat || !safety.normalizedUrl) {
      res.status(400).json({ error: safety.error || 'Invalid application URL.' });
      return;
    }

    const reach = await checkUrlReachability(safety.normalizedUrl);
    const db = readDb();
    db.appLinkConfig = {
      url: safety.normalizedUrl,
      label,
      status: reach.status,
      httpStatus: reach.httpStatus,
      lastCheckedAt: reach.lastCheckedAt,
      lastError: reach.lastError,
      updatedBy: req.user!.name,
    };

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'esnx.app_link_updated',
      'app_config',
      'appLinkConfig',
      `${safety.normalizedUrl} (${reach.status})`,
      'national',
    );
    writeDb(db);

    res.json({ appLinkConfig: db.appLinkConfig });
  },
);

// 11. Expanded User Profiles & Consent-Gated Skills Passport
esnxRouter.get('/esnx/profiles', (req, res) => {
  const db = readDb();
  const session = extractSessionFromRequest(req);
  const isAdmin = Boolean(session && ['national_admin', 'regional_admin'].includes(session.role));

  const profiles = db.userProfiles.filter((p) => {
    if (isAdmin) return true;
    if (session && (p.accountId === session.sub || p.username === session.username)) return true;
    return p.consentProfileSharing;
  });

  res.json({ profiles });
});

esnxRouter.post('/esnx/profiles/me', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const today = new Date().toISOString().slice(0, 10);
  const idx = db.userProfiles.findIndex(
    (p) => p.accountId === req.user!.sub || (req.user!.username && p.username === req.user!.username),
  );

  const isOwnerOrSuper = req.user!.role === 'national_admin';
  const fullName = sanitizeText(req.body?.fullName, 140);
  const region = sanitizeText(req.body?.region, 100) || 'Addis Ababa / Finfinne';
  const sectorFocus = sanitizeText(req.body?.sectorFocus, 140) || 'National Digital Services';
  const bio = sanitizeText(req.body?.bio, 400);
  const skillsSummary = sanitizeText(req.body?.skillsSummary, 240);
  const organizationName = sanitizeText(req.body?.organizationName, 160) || undefined;
  const consentProfileSharing = Boolean(req.body?.consentProfileSharing);
  const consentSkillsPassport = Boolean(req.body?.consentSkillsPassport);
  const dataMinimizationEnabled =
    req.body?.dataMinimizationEnabled === undefined ? true : Boolean(req.body?.dataMinimizationEnabled);

  if (idx >= 0) {
    db.userProfiles[idx] = {
      ...db.userProfiles[idx],
      fullName: fullName || db.userProfiles[idx].fullName,
      region,
      sectorFocus,
      bio: bio || db.userProfiles[idx].bio,
      skillsSummary: skillsSummary || db.userProfiles[idx].skillsSummary,
      organizationName,
      consentProfileSharing,
      consentSkillsPassport,
      dataMinimizationEnabled,
      verificationStatus: isOwnerOrSuper ? 'verified_account' : db.userProfiles[idx].verificationStatus,
      updatedAt: today,
    };
  } else {
    db.userProfiles.unshift({
      id: makeId('prof'),
      accountId: req.user!.sub,
      username: req.user!.username || req.user!.sub,
      fullName: fullName || req.user!.name,
      role: req.user!.role,
      region,
      sectorFocus,
      bio: bio || `${req.user!.role.replace(/_/g, ' ')} profile on ESN-X.`,
      skillsSummary: skillsSummary || 'Digital Collaboration',
      organizationName,
      consentProfileSharing,
      consentSkillsPassport,
      dataMinimizationEnabled,
      verificationStatus: 'verified_account',
      updatedAt: today,
    });
  }

  const savedProfile = idx >= 0 ? db.userProfiles[idx] : db.userProfiles[0];
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'esnx.profile_updated',
    'user_profile',
    savedProfile.id,
    `Consent sharing=${consentProfileSharing}, skills=${consentSkillsPassport}`,
    req.user!.schoolId || 'national',
  );
  writeDb(db);

  res.json({ profile: savedProfile });
});

esnxRouter.patch(
  '/esnx/profiles/:id',
  authenticate,
  allow('national_admin', 'regional_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const today = new Date().toISOString().slice(0, 10);
    const idx = db.userProfiles.findIndex(
      (p) => p.id === req.params.id || p.accountId === req.params.id,
    );
    if (idx === -1) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }
    const existing = db.userProfiles[idx];
    const nextVerification = (
      ['verified_account', 'pending_verification', 'unverified'].includes(req.body?.verificationStatus)
        ? req.body.verificationStatus
        : existing.verificationStatus
    ) as 'verified_account' | 'pending_verification' | 'unverified';

    db.userProfiles[idx] = {
      ...existing,
      fullName: sanitizeText(req.body?.fullName, 140) || existing.fullName,
      region: sanitizeText(req.body?.region, 100) || existing.region,
      sectorFocus: sanitizeText(req.body?.sectorFocus, 140) || existing.sectorFocus,
      bio: req.body?.bio !== undefined ? sanitizeText(req.body.bio, 400) : existing.bio,
      skillsSummary:
        req.body?.skillsSummary !== undefined ? sanitizeText(req.body.skillsSummary, 240) : existing.skillsSummary,
      organizationName:
        req.body?.organizationName !== undefined
          ? sanitizeText(req.body.organizationName, 160) || undefined
          : existing.organizationName,
      consentProfileSharing:
        req.body?.consentProfileSharing !== undefined
          ? Boolean(req.body.consentProfileSharing)
          : existing.consentProfileSharing,
      consentSkillsPassport:
        req.body?.consentSkillsPassport !== undefined
          ? Boolean(req.body.consentSkillsPassport)
          : existing.consentSkillsPassport,
      dataMinimizationEnabled:
        req.body?.dataMinimizationEnabled !== undefined
          ? Boolean(req.body.dataMinimizationEnabled)
          : existing.dataMinimizationEnabled,
      verificationStatus: nextVerification,
      updatedAt: today,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'owner.profile_modified',
      'user_profile',
      db.userProfiles[idx].id,
      `${db.userProfiles[idx].username} updated by ${req.user!.role}`,
      'national',
    );
    writeDb(db);
    res.json({ profile: db.userProfiles[idx] });
  },
);

esnxRouter.patch(
  '/esnx/accounts/:id',
  authenticate,
  allow('national_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.userAccounts.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const existing = db.userAccounts[idx];
    const requestedRole = sanitizeText(req.body?.role, 40) as Exclude<UserRole, 'viewer'>;
    const validRoleSet = new Set<string>([
      'national_admin',
      'regional_admin',
      'zonal_admin',
      'city_admin',
      'school_admin',
      'director',
      'registrar',
      'teacher',
      'exam_officer',
      'finance',
      'student',
      'parent',
      'university_admin',
      'citizen',
      'farmer',
      'entrepreneur',
      'investor',
      'researcher',
      'healthcare_pro',
      'public_servant',
      'organization',
    ]);
    const nextRole = requestedRole && validRoleSet.has(requestedRole) ? requestedRole : existing.role;
    const nextStatus =
      req.body?.status === 'locked' ? 'locked' : req.body?.status === 'active' ? 'active' : existing.status;

    const isDemotingOrDisablingSuperAdmin =
      existing.role === 'national_admin' &&
      existing.status === 'active' &&
      !existing.blockedAt &&
      (nextRole !== 'national_admin' || nextStatus !== 'active');
    if (isDemotingOrDisablingSuperAdmin) {
      const remainingActiveSuperAdmins = db.userAccounts.filter(
        (u) => u.id !== existing.id && u.role === 'national_admin' && u.status === 'active' && !u.blockedAt,
      ).length;
      if (remainingActiveSuperAdmins === 0) {
        res.status(409).json({
          error: 'Cannot demote, disable, or lock the last active Super Admin account.',
          code: 'ERR_LAST_SUPER_ADMIN',
        });
        return;
      }
    }

    db.userAccounts[idx] = {
      ...existing,
      fullName: sanitizeText(req.body?.fullName, 140) || existing.fullName,
      email: sanitizeText(req.body?.email, 160).toLowerCase() || existing.email,
      role: nextRole,
      schoolId:
        req.body?.schoolId !== undefined ? sanitizeText(req.body.schoolId, 40) || undefined : existing.schoolId,
      status: nextStatus,
    };

    const profIdx = db.userProfiles.findIndex(
      (p) => p.accountId === existing.id || p.username === existing.username,
    );
    if (profIdx >= 0) {
      db.userProfiles[profIdx] = {
        ...db.userProfiles[profIdx],
        fullName: db.userAccounts[idx].fullName,
        role: nextRole,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
    }

    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'owner.account_modified',
      'user_account',
      db.userAccounts[idx].id,
      `${existing.username}: role=${existing.role}->${nextRole}, status=${nextStatus}`,
      'national',
    );
    writeDb(db);
    const { salt: _s, hash: _h, mfaSecretEncrypted: _m, resetTokenHash: _rt, ...safeAccount } =
      db.userAccounts[idx];
    res.json({ account: safeAccount });
  },
);

esnxRouter.post(
  '/esnx/accounts/:id/status',
  authenticate,
  allow('national_admin', 'regional_admin'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.userAccounts.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const status = req.body?.status === 'locked' ? 'locked' : 'active';
    const targetAcc = db.userAccounts[idx];
    if (targetAcc.username === 'national.admin' && status === 'locked') {
      res.status(400).json({ error: 'Primary national.admin account cannot be self-locked.' });
      return;
    }
    if (targetAcc.role === 'national_admin' && status !== 'active') {
      const remainingActiveSuperAdmins = db.userAccounts.filter(
        (u) => u.id !== targetAcc.id && u.role === 'national_admin' && u.status === 'active' && !u.blockedAt,
      ).length;
      if (remainingActiveSuperAdmins === 0) {
        res.status(409).json({
          error: 'Cannot lock the last active Super Admin account.',
          code: 'ERR_LAST_SUPER_ADMIN',
        });
        return;
      }
    }
    db.userAccounts[idx] = { ...targetAcc, status };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `admin.account_${status}`,
      'user_account',
      db.userAccounts[idx].id,
      db.userAccounts[idx].username,
      'national',
    );
    writeDb(db);
    res.json({ id: db.userAccounts[idx].id, status });
  },
);

esnxRouter.post('/esnx/skills-passport/consent', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const consentGranted = Boolean(req.body?.consentGranted);
  const educationLevel = sanitizeText(req.body?.educationLevel, 80) || 'Verified Lifelong Learner';
  const verifiedCredentialsSummary =
    sanitizeText(req.body?.verifiedCredentialsSummary, 240) ||
    'Consent-verified skills & credential summary bridged with UEMS X';
  const rawSkills = Array.isArray(req.body?.skills)
    ? req.body.skills.map((s: unknown) => sanitizeText(s, 60)).filter(Boolean)
    : sanitizeText(req.body?.skills, 240)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  const today = new Date().toISOString().slice(0, 10);
  const existingIdx = db.skillsPassports.findIndex((p) => p.userId === req.user!.sub);
  if (existingIdx >= 0) {
    db.skillsPassports[existingIdx] = {
      ...db.skillsPassports[existingIdx],
      educationLevel,
      verifiedCredentialsSummary,
      skills: rawSkills.length ? rawSkills : db.skillsPassports[existingIdx].skills,
      consentGranted,
      issuedAt: today,
    };
  } else {
    db.skillsPassports.unshift({
      id: makeId('skp'),
      passportCode: `ESN-SKP-${new Date().getFullYear()}-${String(db.skillsPassports.length + 1).padStart(3, '0')}`,
      userId: req.user!.sub,
      fullName: req.user!.name,
      role: req.user!.role,
      educationLevel,
      verifiedCredentialsSummary,
      skills: rawSkills.length ? rawSkills : ['Digital Literacy'],
      consentGranted,
      uemsStudentUuid: req.user!.studentId
        ? db.students.find((s) => s.id === req.user!.studentId)?.studentUuid
        : undefined,
      issuedAt: today,
    });
  }

  const passport = existingIdx >= 0 ? db.skillsPassports[existingIdx] : db.skillsPassports[0];
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'esnx.skills_passport_updated',
    'skills_passport',
    passport.id,
    `consentGranted=${consentGranted}`,
    'national',
  );
  writeDb(db);
  res.json({ passport });
});

// 12. Innovation Marketplace, Research Hub, Public Project Tracker, Water Monitor, Feedback, Local Products
esnxRouter.post('/esnx/innovations', authenticate, (req: AuthRequest, res) => {
  const track = (['innovation', 'research', 'investment'].includes(req.body?.track)
    ? req.body.track
    : 'innovation') as 'innovation' | 'research' | 'investment';
  const title = sanitizeText(req.body?.title, 180);
  const organization = sanitizeText(req.body?.organization, 160) || 'Independent / University Lab';
  const region = sanitizeText(req.body?.region, 100) || 'Addis Ababa / Finfinne';
  const sector = sanitizeText(req.body?.sector, 100) || 'Innovation & Technology Hub';
  const stage = (['Idea', 'Prototype', 'Pilot', 'Scale-Up', 'Research Paper'].includes(req.body?.stage)
    ? req.body.stage
    : 'Prototype') as 'Idea' | 'Prototype' | 'Pilot' | 'Scale-Up' | 'Research Paper';
  const summary = sanitizeText(req.body?.summary, 450);
  const fundingNeededEtb = Number.isFinite(Number(req.body?.fundingNeededEtb))
    ? Number(req.body.fundingNeededEtb)
    : undefined;

  if (!title || summary.length < 10) {
    res.status(400).json({ error: 'Title and project summary (at least 10 characters) are required.' });
    return;
  }

  const db = readDb();
  const prefix = track === 'research' ? 'RND' : track === 'investment' ? 'BIZ' : 'INN';
  const listing = {
    id: makeId('inv'),
    code: `${prefix}-${new Date().getFullYear()}-${String(db.innovationListings.length + 1).padStart(2, '0')}`,
    track,
    title,
    proposerName: req.user!.name,
    organization,
    region,
    sector,
    stage,
    summary,
    fundingNeededEtb,
    status: 'submitted' as const,
    createdAt: new Date().toISOString().slice(0, 10),
    sourceLabel: 'DEMO DATA' as const,
  };

  db.innovationListings.unshift(listing);
  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    'esnx.innovation_submitted',
    'innovation_listing',
    listing.id,
    `${listing.code} · ${title}`,
    'national',
  );
  writeDb(db);
  res.status(201).json({ listing });
});

esnxRouter.post(
  '/esnx/projects',
  authenticate,
  allow(...OFFICER_ROLES, 'public_servant'),
  (req: AuthRequest, res) => {
    const title = sanitizeText(req.body?.title, 180);
    const sector = sanitizeText(req.body?.sector, 100) || 'Smart City & Urban Development';
    const region = sanitizeText(req.body?.region, 100) || 'Oromia';
    const implementingAgency = sanitizeText(req.body?.implementingAgency, 160) || 'Regional Development Bureau';
    const budgetEtb = Number(req.body?.budgetEtb);
    const progressPct = Math.max(0, Math.min(100, Math.round(Number(req.body?.progressPct) || 0)));
    const status = (['planned', 'in_progress', 'completed', 'delayed'].includes(req.body?.status)
      ? req.body.status
      : 'in_progress') as 'planned' | 'in_progress' | 'completed' | 'delayed';
    const expectedCompletion = sanitizeText(req.body?.expectedCompletion, 20) || '2027-12-31';

    if (!title || !Number.isFinite(budgetEtb) || budgetEtb <= 0) {
      res.status(400).json({ error: 'Project title and positive ETB budget are required.' });
      return;
    }

    const db = readDb();
    const today = new Date().toISOString().slice(0, 10);
    const project = {
      id: makeId('prj'),
      projectCode: `PRJ-ETH-${String(db.publicProjects.length + 1).padStart(3, '0')}`,
      title,
      sector,
      region,
      implementingAgency,
      budgetEtb,
      progressPct,
      status,
      expectedCompletion,
      updatedAt: today,
      sourceLabel: 'DEMO DATA' as const,
    };

    db.publicProjects.unshift(project);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'esnx.public_project_added',
      'public_project',
      project.id,
      `${project.projectCode} (${progressPct}%)`,
      'national',
    );
    writeDb(db);
    res.status(201).json({ project });
  },
);

esnxRouter.post('/esnx/water-reports', (req, res) => {
  const session = extractSessionFromRequest(req);
  const stationOrSite = sanitizeText(req.body?.stationOrSite, 160);
  const region = sanitizeText(req.body?.region, 100) || 'Oromia';
  const resourceType = (
    ['River Basin', 'Community Borehole', 'Reservoir', 'Urban Supply'].includes(req.body?.resourceType)
      ? req.body.resourceType
      : 'Community Borehole'
  ) as 'River Basin' | 'Community Borehole' | 'Reservoir' | 'Urban Supply';
  const qualityStatus = (['safe', 'advisory', 'critical'].includes(req.body?.qualityStatus)
    ? req.body.qualityStatus
    : 'advisory') as 'safe' | 'advisory' | 'critical';
  const issueSummary = sanitizeText(req.body?.issueSummary, 400);
  const reportedBy = sanitizeText(req.body?.reportedBy, 120) || session?.name || '';

  if (!stationOrSite || !reportedBy || issueSummary.length < 8) {
    res.status(400).json({ error: 'Site name, reporter name, and water report summary are required.' });
    return;
  }

  const db = readDb();
  const today = new Date().toISOString().slice(0, 10);
  const report = {
    id: makeId('wat'),
    reportCode: `WTR-${new Date().getFullYear()}-${String(db.waterReports.length + 1).padStart(2, '0')}`,
    stationOrSite,
    region,
    resourceType,
    qualityStatus,
    issueSummary,
    reportedBy,
    status: 'open' as const,
    reportedAt: today,
    sourceLabel: 'DEMO DATA' as const,
  };
  db.waterReports.unshift(report);
  appendAudit(
    db,
    reportedBy,
    session?.role || 'viewer',
    'esnx.water_report_submitted',
    'water_report',
    report.id,
    `${report.reportCode} (${qualityStatus})`,
    'national',
  );
  writeDb(db);
  res.status(201).json({ report });
});

esnxRouter.post(
  '/esnx/water-reports/:id/resolve',
  authenticate,
  allow(...OFFICER_ROLES, 'public_servant'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.waterReports.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Water monitoring report not found.' });
      return;
    }
    const status = req.body?.status === 'investigating' ? 'investigating' : 'resolved';
    db.waterReports[idx] = { ...db.waterReports[idx], status };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `esnx.water_report_${status}`,
      'water_report',
      db.waterReports[idx].id,
      db.waterReports[idx].reportCode,
      'national',
    );
    writeDb(db);
    res.json({ report: db.waterReports[idx] });
  },
);

esnxRouter.post('/esnx/feedback', (req, res) => {
  const session = extractSessionFromRequest(req);
  const category = (
    ['suggestion', 'service_issue', 'complaint', 'compliment'].includes(req.body?.category)
      ? req.body.category
      : 'suggestion'
  ) as 'suggestion' | 'service_issue' | 'complaint' | 'compliment';
  const sector = sanitizeText(req.body?.sector, 100) || 'Public Participation & Feedback';
  const region = sanitizeText(req.body?.region, 100) || 'Addis Ababa / Finfinne';
  const submitterName = sanitizeText(req.body?.submitterName, 120) || session?.name || '';
  const subject = sanitizeText(req.body?.subject, 160);
  const details = sanitizeText(req.body?.details, 500);

  if (!submitterName || !subject || details.length < 8) {
    res.status(400).json({ error: 'Submitter name, subject, and feedback details are required.' });
    return;
  }

  const db = readDb();
  const item = {
    id: makeId('fbk'),
    ticketCode: `FBK-${new Date().getFullYear()}-${101 + db.citizenFeedback.length}`,
    category,
    sector,
    region,
    submitterName,
    subject,
    details,
    status: 'received' as const,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  db.citizenFeedback.unshift(item);
  appendAudit(
    db,
    submitterName,
    session?.role || 'viewer',
    'esnx.feedback_submitted',
    'citizen_feedback',
    item.id,
    `${item.ticketCode} · ${category}`,
    'national',
  );
  writeDb(db);
  res.status(201).json({ feedback: item });
});

esnxRouter.post(
  '/esnx/feedback/:id/respond',
  authenticate,
  allow(...OFFICER_ROLES, 'public_servant'),
  (req: AuthRequest, res) => {
    const db = readDb();
    const idx = db.citizenFeedback.findIndex((f) => f.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Citizen feedback item not found.' });
      return;
    }
    const status = (['in_review', 'resolved'].includes(req.body?.status)
      ? req.body.status
      : 'resolved') as 'in_review' | 'resolved';
    const officerResponse = sanitizeText(req.body?.officerResponse, 400);
    if (!officerResponse) {
      res.status(400).json({ error: 'Officer response text is required.' });
      return;
    }
    db.citizenFeedback[idx] = {
      ...db.citizenFeedback[idx],
      status,
      officerResponse,
      respondedBy: req.user!.name,
    };
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      `esnx.feedback_${status}`,
      'citizen_feedback',
      db.citizenFeedback[idx].id,
      db.citizenFeedback[idx].ticketCode,
      'national',
    );
    writeDb(db);
    res.json({ feedback: db.citizenFeedback[idx] });
  },
);

esnxRouter.post(
  '/esnx/products',
  authenticate,
  allow(...OFFICER_ROLES, 'entrepreneur', 'farmer', 'organization'),
  (req: AuthRequest, res) => {
    const name = sanitizeText(req.body?.name, 160);
    const producerName = sanitizeText(req.body?.producerName, 140) || req.user!.name;
    const category = (
      ['Agri-Produce', 'Textiles & Leather', 'Handicrafts', 'Clean Tech', 'Food Processing'].includes(
        req.body?.category,
      )
        ? req.body.category
        : 'Agri-Produce'
    ) as 'Agri-Produce' | 'Textiles & Leather' | 'Handicrafts' | 'Clean Tech' | 'Food Processing';
    const region = sanitizeText(req.body?.region, 100) || 'Oromia';
    const unit = sanitizeText(req.body?.unit, 40) || 'Unit';
    const priceEtb = Number(req.body?.priceEtb);

    if (!name || !Number.isFinite(priceEtb) || priceEtb <= 0) {
      res.status(400).json({ error: 'Product name and positive ETB price are required.' });
      return;
    }

    const db = readDb();
    const product = {
      id: makeId('prd'),
      sku: `ETH-MKT-${String(db.localProducts.length + 1).padStart(3, '0')}`,
      name,
      producerName,
      category,
      region,
      unit,
      priceEtb,
      inStock: true,
      createdAt: new Date().toISOString().slice(0, 10),
      sourceLabel: 'DEMO DATA' as const,
    };
    db.localProducts.unshift(product);
    appendAudit(
      db,
      req.user!.name,
      req.user!.role,
      'esnx.product_listed',
      'local_product',
      product.id,
      `${product.sku} · ${name}`,
      'national',
    );
    writeDb(db);
    res.status(201).json({ product });
  },
);

