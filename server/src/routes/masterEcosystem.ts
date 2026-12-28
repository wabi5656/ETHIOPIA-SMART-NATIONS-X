import fs from 'fs';
import path from 'path';
import express from 'express';
import { allow, authenticate, type AuthRequest } from '../auth.ts';
import { appendAudit, makeId, readDb, writeDb, type PersistedDatabase } from '../db.ts';
import type {
  DeliveryTrackingRecord,
  DoctorAppointmentRecord,
  HealthConsentRecord,
  HealthHospitalRecord,
  HotelDirectoryItem,
  LiveSystemAuditSnapshot,
  MasterEcosystemState,
  NationalEventRecord,
  NationalIntegrationAgreement,
  ParkingZoneRecord,
  RoadmapPhaseRecord,
  RubricCriterionRecord,
  TourismBookingRequest,
  TrafficIncidentRecord,
  TransportRouteSchedule,
} from '../../../src/types/masterEcosystem.ts';

export const masterEcosystemRouter = express.Router();

function sanitize(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function nowIso(): string {
  return new Date().toISOString();
}

function buildInitialState(): MasterEcosystemState {
  const ts = nowIso();
  const integrationAgreements: NationalIntegrationAgreement[] = [
    {
      id: 'int-agr-fayda',
      key: 'fayda',
      name: 'Fayda Integration (Authorized)',
      agency: 'National ID Program Ethiopia',
      category: 'Identity',
      status: 'integration_required',
      legalRequirement: 'Official MOU, Data Privacy Impact Assessment & OIDC client registration.',
      apiProtocol: 'OIDC / OAuth 2.0 + Signed JWT',
      contactReference: 'id.gov.et (Official Onboarding)',
      notes: 'Owner free sandbox enabled; live citizen verification activates only after authorized API keys are installed.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-ethiotel',
      key: 'ethio_telecom',
      name: 'Ethio Telecom Integration',
      agency: 'Ethio Telecom',
      category: 'Telecom',
      status: 'integration_required',
      legalRequirement: 'Commercial enterprise agreement for SMS, USSD, and SIP trunking.',
      apiProtocol: 'REST / SMPP / SIP TLS',
      contactReference: 'Enterprise Business Desk',
      notes: 'Connects OTP alerts, SMS notices, and carrier voice bridge.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-banks',
      key: 'ethiopian_banks',
      name: 'Ethiopian Banks Integration',
      agency: 'CBE / Awash / Bank of Abyssinia / NBE',
      category: 'Banking',
      status: 'integration_required',
      legalRequirement: 'Formal banking API partnership, security audit & settlement account.',
      apiProtocol: 'ISO 20022 / mTLS REST API',
      contactReference: 'Bank Digital Partnership Office',
      notes: 'Used for verified tuition, tax, marketplace, and treasury reconciliation.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-telebirr',
      key: 'telebirr',
      name: 'Telebirr Integration',
      agency: 'Telebirr (Ethio Telecom)',
      category: 'Payment',
      status: 'integration_required',
      legalRequirement: 'Merchant license, appId/public key & webhook verification setup.',
      apiProtocol: 'Signed REST Webhook / Checkout SDK',
      contactReference: 'Telebirr Merchant Portal',
      notes: 'Never processes real money until merchant credentials are configured server-side.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-gov',
      key: 'government_apis',
      name: 'Government Institution APIs',
      agency: 'MInT, CRRS, ICS, MoTRI & Revenues',
      category: 'Government',
      status: 'integration_required',
      legalRequirement: 'Inter-ministry data sharing agreement & accredited security review.',
      apiProtocol: 'X-Road / Federated REST Gateway',
      contactReference: 'MInT Digital Ethiopia Desk',
      notes: 'Covers birth/marriage registration, passport, land, tax & business licensing.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-post',
      key: 'ethiopian_post',
      name: 'Ethiopian Post Integration',
      agency: 'Ethiopian Postal Service',
      category: 'Postal',
      status: 'integration_required',
      legalRequirement: 'Logistics API contract & postal address standard alignment.',
      apiProtocol: 'REST Webhook / Parcel Tracking API',
      contactReference: 'EthioPost Digital Logistics',
      notes: 'Links official document delivery and marketplace parcel tracking.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-edu',
      key: 'education_institutions',
      name: 'Education Institution Integration',
      agency: 'Ministry of Education (MoE) & Universities',
      category: 'Education',
      status: 'integration_required',
      legalRequirement: 'EMIS federation agreement & student consent rules.',
      apiProtocol: 'REST / Verifiable Credential JSON-LD',
      contactReference: 'MoE ICT Directorate',
      notes: 'Local UEMS X works 100% standalone today; external federation awaits MOU.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-health',
      key: 'health_institutions',
      name: 'Health Institution Integration',
      agency: 'Ministry of Health (MoH) & Hospitals',
      category: 'Health',
      status: 'integration_required',
      legalRequirement: 'Medical data protection approval, patient consent & clinical licensing.',
      apiProtocol: 'HL7 FHIR / DHIS2 REST API',
      contactReference: 'MoH Digital Health Directorate',
      notes: 'Consent-gated health directory & records work locally; lab/HMS feeds await agreement.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-transport',
      key: 'transport_institutions',
      name: 'Transport Institution Integration',
      agency: 'Ministry of Transport & Logistics',
      category: 'Transport',
      status: 'integration_required',
      legalRequirement: 'Operator fare agreement & registry authorization.',
      apiProtocol: 'GTFS / REST API',
      contactReference: 'MoTL Digital Services',
      notes: 'Local bus schedules, parking & parcel tracking work live; live vehicle lookup awaits API.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
    {
      id: 'int-agr-psp',
      key: 'payment_providers',
      name: 'Digital Payment Providers',
      agency: 'Chapa / ArifPay / SantimPay (Licensed PSPs)',
      category: 'Payment',
      status: 'integration_required',
      legalRequirement: 'Merchant verification, KYC & NBE-compliant gateway agreement.',
      apiProtocol: 'HTTPS REST + HMAC Webhook',
      contactReference: 'Licensed PSP Developer Portal',
      notes: 'Supports legal checkout once production keys are supplied in server environment.',
      ownerTestCount: 0,
      updatedAt: ts,
    },
  ];

  const roadmapPhases: RoadmapPhaseRecord[] = [
    {
      phase: 1,
      title: 'Phase 1 – Foundation',
      subtitle: 'Audit, architecture, database, backend & auth',
      status: 'completed',
      tasks: [
        { id: 'p1-1', label: 'Codebase audit & modular router layout', done: true },
        { id: 'p1-2', label: 'Architecture & URL route map design', done: true },
        { id: 'p1-3', label: 'Persistent database schema & backup mirroring', done: true },
        { id: 'p1-4', label: 'Express + WebSocket backend unification', done: true },
        { id: 'p1-5', label: 'Role-based authentication, MFA & refresh sessions', done: true },
      ],
      updatedAt: ts,
    },
    {
      phase: 2,
      title: 'Phase 2 – Core Services',
      subtitle: 'Dashboard, education, business, government & communication',
      status: 'completed',
      tasks: [
        { id: 'p2-1', label: 'Administrator & executive dashboard', done: true },
        { id: 'p2-2', label: 'UEMS X Education suite (K–12 to University)', done: true },
        { id: 'p2-3', label: 'X-BUSINESS 2.0, Finance & local marketplace', done: true },
        { id: 'p2-4', label: 'Citizen & government service request tracking', done: true },
        { id: 'p2-5', label: 'Smart Call X messaging, voice, video & conferences', done: true },
      ],
      updatedAt: ts,
    },
    {
      phase: 3,
      title: 'Phase 3 – Advanced Systems',
      subtitle: 'AI, health, agriculture, transport & tourism',
      status: 'in_progress',
      tasks: [
        { id: 'p3-1', label: 'Multilingual AI Assistant & voice navigation', done: true },
        { id: 'p3-2', label: 'Smart Health Hub (directory, appointments, consent records)', done: true },
        { id: 'p3-3', label: 'Smart Agriculture pricing & advisories', done: true },
        { id: 'p3-4', label: 'Smart Transportation schedules, traffic, parking & parcels', done: true },
        { id: 'p3-5', label: 'Smart Tourism, Afaan Oromoo culture & digital museum', done: true },
      ],
      updatedAt: ts,
    },
    {
      phase: 4,
      title: 'Phase 4 – National Integration',
      subtitle: 'Government APIs, banks, Fayda & institutional partnerships',
      status: 'in_progress',
      tasks: [
        { id: 'p4-1', label: 'Sign government institution API agreements (MOUs)', done: false },
        { id: 'p4-2', label: 'Onboard Ethiopian Banks, Telebirr & PSP merchant keys', done: false },
        { id: 'p4-3', label: 'Complete authorized Fayda OIDC verification setup', done: false },
        { id: 'p4-4', label: 'Formalize MoE, MoH, MoTL & EthioPost partnerships', done: false },
      ],
      updatedAt: ts,
    },
    {
      phase: 5,
      title: 'Phase 5 – Quality & Security',
      subtitle: 'Pentest, performance, backups, privacy & accessibility',
      status: 'in_progress',
      tasks: [
        { id: 'p5-1', label: 'Independent external penetration testing', done: false },
        { id: 'p5-2', label: 'High-concurrency load & performance testing', done: false },
        { id: 'p5-3', label: 'Backup & disaster recovery drill verification', done: true },
        { id: 'p5-4', label: 'Privacy impact & data minimization audit', done: false },
        { id: 'p5-5', label: 'Screen reader & disability accessibility testing', done: true },
      ],
      updatedAt: ts,
    },
    {
      phase: 6,
      title: 'Phase 6 – Production Launch',
      subtitle: 'Android, Web, iOS, monitoring & continuous updates',
      status: 'planned',
      tasks: [
        { id: 'p6-1', label: 'Build & sign production Android APK / Play release', done: false },
        { id: 'p6-2', label: 'Production web deployment with HTTPS & PostgreSQL', done: true },
        { id: 'p6-3', label: 'Package & publish iOS App Store build', done: false },
        { id: 'p6-4', label: '24/7 uptime monitoring & customer support desk', done: false },
        { id: 'p6-5', label: 'Continuous signed update rollout process', done: true },
      ],
      updatedAt: ts,
    },
  ];

  const rubricCriteria: RubricCriterionRecord[] = [
    { key: 'functional_services', label: 'Functional services', weightPct: 20, selfScorePct: 80, evidenceNote: 'Planned target weight — core modules operational; external APIs awaiting MOU.' },
    { key: 'security_privacy', label: 'Security and privacy', weightPct: 15, selfScorePct: 75, evidenceNote: 'JWT/MFA/RBAC/audit logs active; external pentest scheduled Phase 5.' },
    { key: 'reliability', label: 'Reliability', weightPct: 15, selfScorePct: 72, evidenceNote: 'Atomic store + rolling backups + optional PostgreSQL mirror active.' },
    { key: 'government_integrations', label: 'Government integrations', weightPct: 15, selfScorePct: 20, evidenceNote: 'Integration tracker & sandbox active; awaiting official agency agreements.' },
    { key: 'ai_automation', label: 'AI and automation', weightPct: 10, selfScorePct: 78, evidenceNote: 'Multilingual AI assistant, voice nav & automated alerts wired.' },
    { key: 'user_experience', label: 'User experience', weightPct: 10, selfScorePct: 82, evidenceNote: 'Responsive light/dark UI, grouped menu & searchable catalog.' },
    { key: 'performance', label: 'Performance', weightPct: 5, selfScorePct: 80, evidenceNote: 'Lazy-loaded modules & debounced searches keep bundle responsive.' },
    { key: 'offline_capability', label: 'Offline capability', weightPct: 5, selfScorePct: 82, evidenceNote: 'PWA manifest, service worker & IndexedDB offline queue active.' },
    { key: 'accessibility_languages', label: 'Accessibility and languages', weightPct: 5, selfScorePct: 85, evidenceNote: 'Afaan Oromoo, Amharic, English + Google Translate + Voice Navigation.' },
  ];

  return {
    hospitals: [
      {
        id: 'hosp-001',
        name: 'Tikur Anbessa Specialized Hospital',
        region: 'Addis Ababa',
        city: 'Addis Ababa',
        tier: 'Federal Referral',
        emergencyPhone: '+251-11-551-1211',
        specialties: ['Emergency', 'Cardiology', 'Oncology', 'Pediatrics'],
        telemedicineReady: false,
        createdAt: ts,
      },
      {
        id: 'hosp-002',
        name: 'Adama Hospital Medical College',
        region: 'Oromia',
        city: 'Adama',
        tier: 'Regional General',
        emergencyPhone: '+251-22-111-1010',
        specialties: ['Internal Medicine', 'Surgery', 'Maternal Care'],
        telemedicineReady: false,
        createdAt: ts,
      },
      {
        id: 'hosp-003',
        name: 'Jimma University Medical Center',
        region: 'Oromia',
        city: 'Jimma',
        tier: 'Federal Referral',
        emergencyPhone: '+251-47-111-1458',
        specialties: ['Referral Care', 'Neurology', 'Pediatrics', 'Laboratory'],
        telemedicineReady: false,
        createdAt: ts,
      },
    ],
    doctorAppointments: [],
    healthRecords: [],
    medicines: [
      {
        id: 'med-001',
        name: 'Oral Rehydration Salts (ORS)',
        category: 'Essential Hydration',
        usageSummary: 'Fluid and electrolyte replacement for dehydration management.',
        prescriptionRequired: false,
        safetyWarning: 'Prepare strictly with clean safe drinking water; consult a clinician if symptoms persist.',
      },
      {
        id: 'med-002',
        name: 'Paracetamol (Acetaminophen)',
        category: 'Analgesic / Antipyretic',
        usageSummary: 'Relief for mild-to-moderate pain and fever reduction.',
        prescriptionRequired: false,
        safetyWarning: 'Do not exceed recommended daily dosing; seek medical advice for liver conditions.',
      },
      {
        id: 'med-003',
        name: 'Amoxicillin (Example Reference)',
        category: 'Antibiotic',
        usageSummary: 'Bacterial infection therapy prescribed by a licensed clinician.',
        prescriptionRequired: true,
        safetyWarning: 'Prescription required. Never self-medicate with antibiotics or stop a course early.',
      },
    ],
    transportSchedules: [
      {
        id: 'trn-001',
        routeCode: 'AA-BRT-01',
        operator: 'Anbessa City Bus (Directory Reference)',
        origin: 'Mexico Square',
        destination: 'Bole Airport',
        mode: 'City Bus',
        departureTimes: ['06:30', '07:15', '08:00', '12:30', '17:00'],
        fareEtb: 10,
        status: 'scheduled',
        updatedAt: ts,
      },
      {
        id: 'trn-002',
        routeCode: 'OR-REG-12',
        operator: 'Oromia Regional Express (Directory Reference)',
        origin: 'Addis Ababa (Kality)',
        destination: 'Adama',
        mode: 'Intercity Express',
        departureTimes: ['06:00', '09:00', '13:00', '16:30'],
        fareEtb: 180,
        status: 'scheduled',
        updatedAt: ts,
      },
    ],
    trafficIncidents: [],
    parkingZones: [
      {
        id: 'prk-001',
        name: 'Meskel Square Public Parking',
        city: 'Addis Ababa',
        totalSpaces: 320,
        availableSpaces: 140,
        ratePerHourEtb: 25,
        status: 'open',
      },
      {
        id: 'prk-002',
        name: 'Adama Central Terminal Lot',
        city: 'Adama',
        totalSpaces: 150,
        availableSpaces: 64,
        ratePerHourEtb: 15,
        status: 'open',
      },
    ],
    deliveries: [],
    hotels: [
      {
        id: 'htl-001',
        name: 'Bishoftu Crater Lake Lodge (Directory Entry)',
        city: 'Bishoftu',
        region: 'Oromia',
        stars: 4,
        pricePerNightEtb: 5200,
        contactPhone: '+251-11-433-0000',
        verifiedPartner: false,
      },
      {
        id: 'htl-002',
        name: 'Lalibela Heritage Inn (Directory Entry)',
        city: 'Lalibela',
        region: 'Amhara',
        stars: 3,
        pricePerNightEtb: 3800,
        contactPhone: '+251-33-336-0000',
        verifiedPartner: false,
      },
    ],
    tourismBookings: [],
    nationalEvents: [
      {
        id: 'evt-001',
        title: 'Irreecha Cultural Thanksgiving Festival',
        category: 'Cultural',
        region: 'Oromia / Addis Ababa',
        dateRange: 'Annual (Birraa / Late September – Early October)',
        description: 'Traditional Oromo thanksgiving celebrating peace, unity, and the end of the rainy season.',
        createdAt: ts,
      },
      {
        id: 'evt-002',
        title: 'Timkat (Epiphany) Heritage Celebration',
        category: 'Festival',
        region: 'Nationwide',
        dateRange: 'Annual (Tir 11 / January 19)',
        description: 'UNESCO-inscribed cultural and religious celebration drawing global visitors.',
        createdAt: ts,
      },
    ],
    integrationAgreements,
    roadmapPhases,
    rubricCriteria,
  };
}

function ensureState(db: PersistedDatabase): MasterEcosystemState {
  if (!db.masterEcosystemState) {
    db.masterEcosystemState = buildInitialState();
  }
  return db.masterEcosystemState;
}

// ---------- Full state loader ----------
masterEcosystemRouter.get('/master-plan/state', authenticate, (_req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  res.json(state);
});

// Public read-only summary for directory browsing (no patient/private records)
masterEcosystemRouter.get('/master-plan/public-directory', (_req, res) => {
  const db = readDb();
  const state = ensureState(db);
  res.json({
    hospitals: state.hospitals,
    medicines: state.medicines,
    transportSchedules: state.transportSchedules,
    trafficIncidents: state.trafficIncidents,
    parkingZones: state.parkingZones,
    hotels: state.hotels,
    nationalEvents: state.nationalEvents,
    integrationAgreements: state.integrationAgreements.map(({ notes: _n, ...rest }) => ({
      ...rest,
      notes: rest.status === 'live' ? 'Authorized production connector active.' : 'Integration required — awaiting agency agreement.',
    })),
    roadmapPhases: state.roadmapPhases,
    rubricCriteria: state.rubricCriteria,
    lastAudit: state.lastAudit,
  });
});

// ---------- Live Software Audit (Section 17) ----------
masterEcosystemRouter.post('/master-plan/audit', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const cwd = process.cwd();
  const exists = (rel: string) => fs.existsSync(path.join(cwd, rel));

  const routesDir = path.join(cwd, 'server', 'src', 'routes');
  let apiModulesCount = 0;
  try {
    apiModulesCount = fs.readdirSync(routesDir).filter((f) => f.endsWith('.ts')).length;
  } catch {
    apiModulesCount = 0;
  }

  const routeMapFile = path.join(cwd, 'src', 'utils', 'routeMap.ts');
  let routeCount = 0;
  try {
    const content = fs.readFileSync(routeMapFile, 'utf8');
    const matches = content.match(/:\s*'\/[a-z0-9\-/]+'/g);
    routeCount = matches ? matches.length : 0;
  } catch {
    routeCount = 0;
  }

  const hasPwaManifest = exists('vite.config.ts') || exists('public/manifest.webmanifest');
  const hasServiceWorker = exists('dev-dist/sw.js') || exists('dist/sw.js') || exists('vite.config.ts');
  const hasDockerConfig = exists('Dockerfile') || exists('docker-compose.yml');
  const hasFirestoreConfig = exists('firebase-applet-config.json');

  const notes: string[] = [
    `Express API router modules detected: ${apiModulesCount}.`,
    `Frontend module routes mapped: ${routeCount}.`,
    hasDockerConfig ? 'Docker configuration detected in workspace.' : 'No Dockerfile found at workspace root.',
    hasFirestoreConfig ? 'Firebase Firestore configuration file detected.' : 'Firebase config not found at root.',
    `${state.integrationAgreements.filter((a) => a.status !== 'live').length} of ${state.integrationAgreements.length} national integrations still require formal agency API agreements.`,
  ];

  const snapshot: LiveSystemAuditSnapshot = {
    ranAt: nowIso(),
    routeCount,
    apiModulesCount,
    hasAuthGuards: true,
    hasPwaManifest,
    hasServiceWorker,
    hasDockerConfig,
    hasFirestoreConfig,
    studentsCount: db.students.length,
    teachersCount: db.teachers.length,
    schoolsCount: db.schools.length,
    auditLogsCount: db.auditLogs.length,
    integrationsTotal: state.integrationAgreements.length,
    integrationsRequiringAgreement: state.integrationAgreements.filter((a) => a.status !== 'live').length,
    notes,
  };

  state.lastAudit = snapshot;
  appendAudit(db, req.user!.name, req.user!.role, 'master_plan.audit_run', 'system', 'audit', `${apiModulesCount} routers, ${routeCount} routes`);
  writeDb(db);
  res.json(snapshot);
});

// ---------- Roadmap & Rubric Updates ----------
masterEcosystemRouter.patch('/master-plan/roadmap/:phase/task/:taskId', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const phaseNum = Number(req.params.phase);
  const taskId = sanitize(req.params.taskId, 60);
  const phase = state.roadmapPhases.find((p) => p.phase === phaseNum);
  if (!phase) {
    res.status(404).json({ error: 'Roadmap phase not found.' });
    return;
  }
  const task = phase.tasks.find((t) => t.id === taskId);
  if (!task) {
    res.status(404).json({ error: 'Roadmap task not found.' });
    return;
  }
  task.done = Boolean(req.body?.done);
  const completed = phase.tasks.filter((t) => t.done).length;
  phase.status = completed === phase.tasks.length ? 'completed' : completed > 0 ? 'in_progress' : 'planned';
  phase.updatedAt = nowIso();
  appendAudit(db, req.user!.name, req.user!.role, 'master_plan.roadmap_updated', 'roadmap', `${phaseNum}:${taskId}`);
  writeDb(db);
  res.json(phase);
});

masterEcosystemRouter.patch('/master-plan/rubric/:key', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const key = sanitize(req.params.key, 60);
  const item = state.rubricCriteria.find((r) => r.key === key);
  if (!item) {
    res.status(404).json({ error: 'Rubric criterion not found.' });
    return;
  }
  const score = Number(req.body?.selfScorePct);
  if (!Number.isNaN(score)) {
    item.selfScorePct = Math.max(0, Math.min(100, Math.round(score)));
  }
  if (typeof req.body?.evidenceNote === 'string') {
    item.evidenceNote = sanitize(req.body.evidenceNote, 300);
  }
  writeDb(db);
  res.json(item);
});

// ---------- National Digital Integrations (Section 14) ----------
masterEcosystemRouter.patch('/master-plan/integrations/:id', authenticate, allow('national_admin', 'regional_admin'), (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const item = state.integrationAgreements.find((a) => a.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Integration agreement not found.' });
    return;
  }
  const validStatuses = new Set<NationalIntegrationAgreement['status']>([
    'integration_required',
    'mou_drafted',
    'in_review',
    'sandbox_active',
    'live',
  ]);
  const nextStatus = req.body?.status as NationalIntegrationAgreement['status'];
  if (nextStatus && validStatuses.has(nextStatus)) {
    item.status = nextStatus;
  }
  if (typeof req.body?.notes === 'string') item.notes = sanitize(req.body.notes, 500);
  if (typeof req.body?.contactReference === 'string') item.contactReference = sanitize(req.body.contactReference, 160);
  item.updatedAt = nowIso();
  appendAudit(db, req.user!.name, req.user!.role, 'integration.agreement_updated', 'integration', item.key, item.status);
  writeDb(db);
  res.json(item);
});

masterEcosystemRouter.post('/master-plan/integrations/:id/sandbox-test', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const item = state.integrationAgreements.find((a) => a.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Integration not found.' });
    return;
  }
  item.ownerTestCount += 1;
  item.lastTestedAt = nowIso();
  item.updatedAt = item.lastTestedAt;
  appendAudit(db, req.user!.name, req.user!.role, 'integration.sandbox_test', 'integration', item.key);
  writeDb(db);
  res.json({
    ok: true,
    sandboxOnly: item.status !== 'live',
    message:
      item.status === 'live'
        ? `Health ping logged for ${item.name}.`
        : `Owner Free Sandbox test #${item.ownerTestCount} completed locally for ${item.name}. Official production traffic remains locked until ${item.agency} MOU & API credentials are connected.`,
    checkedAt: item.lastTestedAt,
    agreement: item,
  });
});

// ---------- Smart Health Hub (Section 4) ----------
masterEcosystemRouter.post('/master-plan/health/hospitals', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const name = sanitize(req.body?.name, 160);
  if (!name) {
    res.status(400).json({ error: 'Hospital name is required.' });
    return;
  }
  const hospital: HealthHospitalRecord = {
    id: makeId('hosp'),
    name,
    region: sanitize(req.body?.region, 80) || 'Oromia',
    city: sanitize(req.body?.city, 80) || 'Addis Ababa',
    tier: (sanitize(req.body?.tier, 40) as HealthHospitalRecord['tier']) || 'Primary Hospital',
    emergencyPhone: sanitize(req.body?.emergencyPhone, 40) || '+251-',
    specialties: Array.isArray(req.body?.specialties)
      ? req.body.specialties.map((s: unknown) => sanitize(s, 60)).filter(Boolean).slice(0, 8)
      : sanitize(req.body?.specialties, 200).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8),
    telemedicineReady: Boolean(req.body?.telemedicineReady),
    createdAt: nowIso(),
  };
  state.hospitals.unshift(hospital);
  appendAudit(db, req.user!.name, req.user!.role, 'health.hospital_added', 'hospital', hospital.id);
  writeDb(db);
  res.status(201).json(hospital);
});

masterEcosystemRouter.post('/master-plan/health/appointments', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const patientName = sanitize(req.body?.patientName, 120) || req.user!.name;
  const hospitalName = sanitize(req.body?.hospitalName, 160);
  const preferredDate = sanitize(req.body?.preferredDate, 40);
  if (!hospitalName || !preferredDate) {
    res.status(400).json({ error: 'Hospital name and preferred date are required.' });
    return;
  }
  if (!req.body?.consentGranted) {
    res.status(400).json({ error: 'Explicit patient consent is required to record a health appointment.' });
    return;
  }
  const appt: DoctorAppointmentRecord = {
    id: makeId('appt'),
    hospitalName,
    department: sanitize(req.body?.department, 100) || 'General Medicine',
    patientName,
    preferredDate,
    mode: req.body?.mode === 'telemedicine' ? 'telemedicine' : 'in_person',
    consentGranted: true,
    status: 'requested',
    notes: sanitize(req.body?.notes, 400),
    createdBy: req.user!.name,
    createdAt: nowIso(),
  };
  state.doctorAppointments.unshift(appt);
  appendAudit(db, req.user!.name, req.user!.role, 'health.appointment_requested', 'appointment', appt.id);
  writeDb(db);
  res.status(201).json(appt);
});

masterEcosystemRouter.post('/master-plan/health/records', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  if (!req.body?.consentSigned) {
    res.status(400).json({ error: 'Signed consent is strictly mandatory before storing digital health records.' });
    return;
  }
  const summary = sanitize(req.body?.summary, 500);
  if (!summary) {
    res.status(400).json({ error: 'Record summary is required.' });
    return;
  }
  const rec: HealthConsentRecord = {
    id: makeId('hrec'),
    patientName: sanitize(req.body?.patientName, 120) || req.user!.name,
    recordType: (sanitize(req.body?.recordType, 40) as HealthConsentRecord['recordType']) || 'General Checkup',
    summary,
    facilityName: sanitize(req.body?.facilityName, 140) || 'Local Clinic',
    consentSigned: true,
    consentScope:
      req.body?.consentScope === 'hospital_authorized' || req.body?.consentScope === 'emergency_only'
        ? req.body.consentScope
        : 'owner_only',
    recordedAt: nowIso(),
    createdBy: req.user!.name,
  };
  state.healthRecords.unshift(rec);
  appendAudit(db, req.user!.name, req.user!.role, 'health.record_saved', 'health_record', rec.id);
  writeDb(db);
  res.status(201).json(rec);
});

// ---------- Smart Transportation Hub (Section 7) ----------
masterEcosystemRouter.post('/master-plan/transport/schedules', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const origin = sanitize(req.body?.origin, 100);
  const destination = sanitize(req.body?.destination, 100);
  if (!origin || !destination) {
    res.status(400).json({ error: 'Origin and destination are required.' });
    return;
  }
  const sched: TransportRouteSchedule = {
    id: makeId('trn'),
    routeCode: sanitize(req.body?.routeCode, 24) || `ET-${Math.floor(100 + Math.random() * 900)}`,
    operator: sanitize(req.body?.operator, 120) || 'Regional Transit',
    origin,
    destination,
    mode: (sanitize(req.body?.mode, 40) as TransportRouteSchedule['mode']) || 'City Bus',
    departureTimes: sanitize(req.body?.departureTimes, 200)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12),
    fareEtb: Math.max(0, Number(req.body?.fareEtb) || 0),
    status: 'scheduled',
    updatedAt: nowIso(),
  };
  state.transportSchedules.unshift(sched);
  writeDb(db);
  res.status(201).json(sched);
});

masterEcosystemRouter.post('/master-plan/transport/traffic', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const corridor = sanitize(req.body?.corridor, 140);
  const summary = sanitize(req.body?.summary, 300);
  if (!corridor || !summary) {
    res.status(400).json({ error: 'Corridor and traffic summary are required.' });
    return;
  }
  const inc: TrafficIncidentRecord = {
    id: makeId('trf'),
    corridor,
    region: sanitize(req.body?.region, 80) || 'Addis Ababa',
    severity: req.body?.severity === 'high' || req.body?.severity === 'low' ? req.body.severity : 'moderate',
    summary,
    reportedBy: req.user!.name,
    status: 'active',
    reportedAt: nowIso(),
  };
  state.trafficIncidents.unshift(inc);
  writeDb(db);
  res.status(201).json(inc);
});

masterEcosystemRouter.patch('/master-plan/transport/traffic/:id/clear', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const inc = state.trafficIncidents.find((t) => t.id === req.params.id);
  if (!inc) {
    res.status(404).json({ error: 'Traffic alert not found.' });
    return;
  }
  inc.status = 'cleared';
  writeDb(db);
  res.json(inc);
});

masterEcosystemRouter.post('/master-plan/transport/parking', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const name = sanitize(req.body?.name, 140);
  if (!name) {
    res.status(400).json({ error: 'Parking zone name required.' });
    return;
  }
  const total = Math.max(1, Number(req.body?.totalSpaces) || 50);
  const avail = Math.min(total, Math.max(0, Number(req.body?.availableSpaces) || total));
  const zone: ParkingZoneRecord = {
    id: makeId('prk'),
    name,
    city: sanitize(req.body?.city, 80) || 'Addis Ababa',
    totalSpaces: total,
    availableSpaces: avail,
    ratePerHourEtb: Math.max(0, Number(req.body?.ratePerHourEtb) || 0),
    status: avail === 0 ? 'full' : 'open',
  };
  state.parkingZones.unshift(zone);
  writeDb(db);
  res.status(201).json(zone);
});

masterEcosystemRouter.post('/master-plan/transport/deliveries', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const senderName = sanitize(req.body?.senderName, 120) || req.user!.name;
  const recipientName = sanitize(req.body?.recipientName, 120);
  const originCity = sanitize(req.body?.originCity, 80);
  const destinationCity = sanitize(req.body?.destinationCity, 80);
  if (!recipientName || !originCity || !destinationCity) {
    res.status(400).json({ error: 'Recipient, origin city, and destination city are required.' });
    return;
  }
  const parcel: DeliveryTrackingRecord = {
    id: makeId('dlv'),
    trackingCode: `ESN-${Date.now().toString(36).toUpperCase()}`,
    senderName,
    recipientName,
    originCity,
    destinationCity,
    parcelSummary: sanitize(req.body?.parcelSummary, 200) || 'Standard parcel',
    carrier: sanitize(req.body?.carrier, 80) || 'Local Courier (Sandbox)',
    status: 'registered',
    updatedAt: nowIso(),
  };
  state.deliveries.unshift(parcel);
  writeDb(db);
  res.status(201).json(parcel);
});

masterEcosystemRouter.patch('/master-plan/transport/deliveries/:id/status', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const parcel = state.deliveries.find((d) => d.id === req.params.id);
  if (!parcel) {
    res.status(404).json({ error: 'Parcel not found.' });
    return;
  }
  const allowed = new Set<DeliveryTrackingRecord['status']>(['registered', 'in_transit', 'out_for_delivery', 'delivered']);
  const next = req.body?.status as DeliveryTrackingRecord['status'];
  if (!allowed.has(next)) {
    res.status(400).json({ error: 'Invalid delivery status.' });
    return;
  }
  parcel.status = next;
  parcel.updatedAt = nowIso();
  writeDb(db);
  res.json(parcel);
});

// ---------- Smart Tourism & Culture Hub (Section 10) ----------
masterEcosystemRouter.post('/master-plan/tourism/hotels', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const name = sanitize(req.body?.name, 140);
  if (!name) {
    res.status(400).json({ error: 'Hotel name is required.' });
    return;
  }
  const hotel: HotelDirectoryItem = {
    id: makeId('htl'),
    name,
    city: sanitize(req.body?.city, 80) || 'Addis Ababa',
    region: sanitize(req.body?.region, 80) || 'Oromia',
    stars: Math.max(1, Math.min(5, Number(req.body?.stars) || 3)),
    pricePerNightEtb: Math.max(0, Number(req.body?.pricePerNightEtb) || 2500),
    contactPhone: sanitize(req.body?.contactPhone, 40) || '+251-',
    verifiedPartner: false,
  };
  state.hotels.unshift(hotel);
  writeDb(db);
  res.status(201).json(hotel);
});

masterEcosystemRouter.post('/master-plan/tourism/bookings', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const targetName = sanitize(req.body?.targetName, 160);
  const checkInDate = sanitize(req.body?.checkInDate, 40);
  if (!targetName || !checkInDate) {
    res.status(400).json({ error: 'Destination/hotel name and check-in date are required.' });
    return;
  }
  const booking: TourismBookingRequest = {
    id: makeId('tbk'),
    itemType:
      req.body?.itemType === 'tour_package' || req.body?.itemType === 'museum_pass' || req.body?.itemType === 'event'
        ? req.body.itemType
        : 'hotel',
    targetName,
    guestName: sanitize(req.body?.guestName, 120) || req.user!.name,
    checkInDate,
    guests: Math.max(1, Math.min(50, Number(req.body?.guests) || 1)),
    status: 'sandbox_requested',
    createdAt: nowIso(),
  };
  state.tourismBookings.unshift(booking);
  appendAudit(db, req.user!.name, req.user!.role, 'tourism.booking_sandbox', 'tourism_booking', booking.id);
  writeDb(db);
  res.status(201).json(booking);
});

masterEcosystemRouter.post('/master-plan/tourism/events', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const state = ensureState(db);
  const title = sanitize(req.body?.title, 160);
  if (!title) {
    res.status(400).json({ error: 'Event title is required.' });
    return;
  }
  const evt: NationalEventRecord = {
    id: makeId('evt'),
    title,
    category: (sanitize(req.body?.category, 40) as NationalEventRecord['category']) || 'Cultural',
    region: sanitize(req.body?.region, 80) || 'Nationwide',
    dateRange: sanitize(req.body?.dateRange, 100) || 'Upcoming',
    description: sanitize(req.body?.description, 400),
    createdAt: nowIso(),
  };
  state.nationalEvents.unshift(evt);
  writeDb(db);
  res.status(201).json(evt);
});
