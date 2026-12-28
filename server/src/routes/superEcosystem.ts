import express from 'express';
import { performance } from 'node:perf_hooks';
import { allow, authenticate, CROSS_SCHOOL_ROLES, extractSessionFromRequest, type AuthRequest } from '../auth.ts';
import { appendAudit, buildDefaultSuperEcosystem, makeId, readDb, writeDb } from '../db.ts';
import type {
  CareerApplication,
  CareerOpportunity,
  EcosystemSearchResult,
  InnovationProposal,
  LibraryItem,
  LibraryLoan,
  MarketplaceListing,
  MarketplaceOrder,
  ResearchProject,
  SuperEcosystemData,
  TransportBoardingLog,
  TransportRoute,
} from '../../../src/types/uems.ts';

export const superEcosystemRouter = express.Router();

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

const ADMIN_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
] as const;

function sanitizeText(value: unknown, maxLen = 240): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function assertSchoolScope(req: AuthRequest, targetSchoolId: string): boolean {
  if (!req.user) return false;
  if (targetSchoolId === 'national') return true;
  if (CROSS_SCHOOL_ROLES.has(req.user.role)) return true;
  return !req.user.schoolId || req.user.schoolId === targetSchoolId;
}

function getEcosystemSlice(db: ReturnType<typeof readDb>): SuperEcosystemData {
  if (!db.superEcosystem) {
    db.superEcosystem = buildDefaultSuperEcosystem(db.schools, db.students);
  }
  return db.superEcosystem;
}

function measureSingleNodeLatency() {
  const t0 = performance.now();
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const readMs = performance.now() - t0;

  const t1 = performance.now();
  const totalEntities =
    db.students.length +
    db.teachers.length +
    db.courses.length +
    eco.libraryItems.length +
    eco.marketplaceListings.length +
    eco.researchProjects.length +
    eco.careerOpportunities.length +
    eco.transportRoutes.length +
    eco.innovationProposals.length;
  const aggMs = performance.now() - t1;

  const t2 = performance.now();
  const payloadBytes = Buffer.byteLength(
    JSON.stringify({
      schools: db.schools.length,
      students: db.students.length,
      teachers: db.teachers.length,
      library: eco.libraryItems.length,
      marketplace: eco.marketplaceListings.length,
      research: eco.researchProjects.length,
      careers: eco.careerOpportunities.length,
      transport: eco.transportRoutes.length,
      innovation: eco.innovationProposals.length,
    }),
    'utf8',
  );
  const serializeMs = performance.now() - t2;

  return {
    runtime: 'Single-node Node.js + Express + JSON Store (dev/sandbox)',
    measuredAt: new Date().toISOString(),
    readStoreMs: Number(readMs.toFixed(3)),
    aggregateScanMs: Number(aggMs.toFixed(3)),
    serializeProbeMs: Number(serializeMs.toFixed(3)),
    totalIndexedEntities: totalEntities,
    samplePayloadBytes: payloadBytes,
    capacityTarget: 'UNLIMITED CAPACITY TARGET',
    scalabilityHonestyNote:
      'These are measured single-node in-process timings only. UNLIMITED capacity is a target, not a verified result. Reaching very high concurrent-user capacity requires deploying PostgreSQL (using migrations 001–014), Redis caching, stateless multi-node horizontal scaling, CDN static assets, and running distributed load tests (k6/Locust) outside this single-container sandbox.',
    technicalClarification:
      'The word “UNLIMITED” describes the intended capacity goal. It does not mean that the current single-node sandbox has unlimited users, storage, or processing capacity. Actual capacity must be established through production deployment, monitoring, and verified load testing.',
  };
}

// 1. Overview & 24-System Connected Matrix
superEcosystemRouter.get('/super-ecosystem/overview', (req, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const session = extractSessionFromRequest(req);
  const canCrossSchool = !session || CROSS_SCHOOL_ROLES.has(session.role);
  const effectiveSchool = canCrossSchool ? null : session?.schoolId || null;
  const scoped = <T extends { schoolId: string }>(arr: T[]) =>
    effectiveSchool ? arr.filter((item) => item.schoolId === 'national' || item.schoolId === effectiveSchool) : arr;

  const benchmark = measureSingleNodeLatency();

  const systems = [
    { id: 1, name: 'UEMS AI Smart Intelligence', status: 'live', moduleKey: 'ai-assistant', metric: `${db.aiLogs.length} logs · 15 AI tasks`, scope: 'Reused & Expanded' },
    { id: 2, name: 'Smart Student Success Center', status: 'live', moduleKey: 'students', metric: `${scoped(db.students).length} students`, scope: 'Reused Core' },
    { id: 3, name: 'Smart Teacher Professional Center', status: 'live', moduleKey: 'teachers', metric: `${scoped(db.teachers).length} teachers`, scope: 'Reused Core' },
    { id: 4, name: 'Smart School Administration', status: 'live', moduleKey: 'school-registration', metric: `${db.schools.length} schools`, scope: 'Reused Core' },
    { id: 5, name: 'Smart Human Resource Management', status: 'live', moduleKey: 'uems-infinity', metric: `${(db.universalEmployees || []).length} staff`, scope: 'Reused Core' },
    { id: 6, name: 'Smart Finance & Resource Center', status: 'live', moduleKey: 'finance', metric: `${scoped(db.invoices).length} invoices`, scope: 'Reused Core' },
    { id: 7, name: 'Smart Digital Identity', status: 'live', moduleKey: 'national-id', metric: `${(db.idCards || []).length} ID cards`, scope: 'Reused Core' },
    { id: 8, name: 'Smart Attendance & Sensor Integration', status: 'live', moduleKey: 'biometric', metric: `${(db.attendanceSensorEvents || []).length} sensor · ${eco.gpsCheckins.length} GPS`, scope: 'Reused & Expanded' },
    { id: 9, name: 'Smart Communication & Collaboration', status: 'live', moduleKey: 'parent-comm', metric: `${scoped(db.notifications).length} alerts`, scope: 'Reused Core' },
    { id: 10, name: 'Global Digital Education Passport', status: 'live', moduleKey: 'global-passport', metric: `${(db.passportPortfolios || []).length} records`, scope: 'Reused Core' },
    { id: 11, name: 'Global Education Analytics', status: 'live', moduleKey: 'analytics', metric: `${scoped(db.marks).length} marks`, scope: 'Reused Core' },
    { id: 12, name: 'Smart Examination & Assessment', status: 'live', moduleKey: 'examinations', metric: `${scoped(db.examinations).length} exams`, scope: 'Reused Core' },
    { id: 13, name: 'Smart Education Marketplace', status: 'live', moduleKey: 'super-ecosystem', tab: 'marketplace', metric: `${scoped(eco.marketplaceListings).length} listings`, scope: 'New Live System' },
    { id: 14, name: 'Research & Innovation Center', status: 'live', moduleKey: 'super-ecosystem', tab: 'research', metric: `${scoped(eco.researchProjects).length} projects`, scope: 'New Live System' },
    { id: 15, name: 'Security, Trust & Governance', status: 'live', moduleKey: 'security', metric: `${db.auditLogs.length} audit logs`, scope: 'Reused Core' },
    { id: 16, name: 'Global Integration Gateway & Scale', status: 'live', moduleKey: 'super-ecosystem', tab: 'gateway', metric: `${benchmark.readStoreMs}ms single-node`, scope: 'New Live System' },
    { id: 17, name: 'Digital Library Hub', status: 'live', moduleKey: 'super-ecosystem', tab: 'library', metric: `${scoped(eco.libraryItems).length} items`, scope: 'New Live System' },
    { id: 18, name: 'Scholarships & Financial Aid', status: 'live', moduleKey: 'scholarships', metric: `${db.scholarshipPrograms.length} programs`, scope: 'Reused Core' },
    { id: 19, name: 'Career Connect & Internships', status: 'live', moduleKey: 'super-ecosystem', tab: 'careers', metric: `${scoped(eco.careerOpportunities).length} open`, scope: 'New Live System' },
    { id: 20, name: 'Smart Certificates & Verification', status: 'live', moduleKey: 'certificates', metric: `${scoped(db.certificates).length} certs`, scope: 'Reused Core' },
    { id: 21, name: 'Smart School Transport', status: 'live', moduleKey: 'super-ecosystem', tab: 'transport', metric: `${scoped(eco.transportRoutes).length} routes`, scope: 'New Live System' },
    { id: 22, name: 'Support Center & Accessibility', status: 'live', moduleKey: 'support-center', metric: `${(db.supportTickets || []).length} tickets`, scope: 'Reused Core' },
    { id: 23, name: 'Open Innovation Platform', status: 'live', moduleKey: 'super-ecosystem', tab: 'innovation', metric: `${scoped(eco.innovationProposals).length} proposals`, scope: 'New Live System' },
    { id: 24, name: 'Multilingual & Voice UX (OM/EN/AM/TI)', status: 'live', moduleKey: 'super-ecosystem', tab: 'overview', metric: '4 languages · Voice + Font', scope: 'New Live System' },
  ];

  const architectureMatrix = [
    { layer: 'Web Frontend (React 19 + Vite + Tailwind + i18next)', status: 'running_in_sandbox' },
    { layer: 'Backend REST + WebSocket API (Node.js + Express + ws)', status: 'running_in_sandbox' },
    { layer: 'Gemini Live AI Engine (@google/genai Interactions API)', status: process.env.GEMINI_API_KEY ? 'configured_live' : 'needs_api_key' },
    { layer: 'PostgreSQL Relational Schema (Migrations 001–014)', status: 'schema_ready_external_db' },
    { layer: 'Redis Distributed Cache & Rate-Limit Store', status: 'target_blueprint_external' },
    { layer: 'Flutter Mobile App (Android / iOS)', status: 'target_blueprint_external' },
    { layer: 'C++20 Drogon High-Throughput Core', status: 'target_blueprint_external' },
    { layer: 'Kubernetes Multi-Node Autoscaling & k6 100K+ Load Test', status: 'target_blueprint_external' },
  ];

  res.json({
    systems,
    totals: {
      schools: db.schools.length,
      libraryItems: scoped(eco.libraryItems).length,
      libraryLoansActive: scoped(eco.libraryLoans).filter((l) => l.status === 'borrowed').length,
      marketplaceListings: scoped(eco.marketplaceListings).length,
      marketplaceOrders: scoped(eco.marketplaceOrders).length,
      researchProjects: scoped(eco.researchProjects).length,
      careerOpportunities: scoped(eco.careerOpportunities).length,
      careerApplications: eco.careerApplications.length,
      transportRoutes: scoped(eco.transportRoutes).length,
      transportLogs: scoped(eco.transportBoardingLogs).length,
      innovationProposals: scoped(eco.innovationProposals).length,
      gpsCheckins: scoped(eco.gpsCheckins).length,
    },
    benchmark,
    architectureMatrix,
  });
});

// 2. Honest Measured Single-Node Benchmark
superEcosystemRouter.get('/super-ecosystem/benchmark', authenticate, (_req: AuthRequest, res) => {
  res.json({ benchmark: measureSingleNodeLatency() });
});

// 3. Universal RBAC-Scoped Search
superEcosystemRouter.get('/super-ecosystem/search', (req, res) => {
  const q = sanitizeText(req.query.q, 80).toLowerCase();
  if (!q) {
    res.json({ query: q, results: [] as EcosystemSearchResult[] });
    return;
  }
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const session = extractSessionFromRequest(req);
  const canCrossSchool = !!session && CROSS_SCHOOL_ROLES.has(session.role);
  const isStaff = !!session && (STAFF_ROLES as readonly string[]).includes(session.role);
  const isCitizenLike = !session || ['citizen', 'farmer', 'entrepreneur', 'investor', 'researcher', 'healthcare_pro', 'organization', 'viewer'].includes(session.role);
  const userSchool = session?.schoolId || null;

  const schoolMatch = (schoolId: string) =>
    schoolId === 'national' || canCrossSchool || (userSchool ? schoolId === userSchool : true);

  const results: EcosystemSearchResult[] = [];
  const pushIfMatch = (item: EcosystemSearchResult, haystack: string) => {
    if (results.length >= 40) return;
    if (haystack.toLowerCase().includes(q)) {
      results.push(item);
    }
  };

  // Students — strict RBAC (staff in school, parent own child, student self; NEVER citizens/unauth)
  if (session && !isCitizenLike) {
    const allowedStudents = db.students.filter((st) => {
      if (session.role === 'student') return st.id === (session.studentId || 'stu-001');
      if (session.role === 'parent') return st.parentUserId === session.parentUserId;
      return isStaff && schoolMatch(st.schoolId);
    });
    for (const st of allowedStudents) {
      pushIfMatch(
        {
          id: st.id,
          entityType: 'student',
          title: st.fullName,
          subtitle: `${st.studentCode} · ${st.gradeLevel}-${st.section}`,
          schoolId: st.schoolId,
          moduleKey: 'students',
          status: st.status,
        },
        `${st.fullName} ${st.studentCode} ${st.gradeLevel} ${st.studentUuid}`,
      );
    }
  }

  // Teachers — staff only within school scope
  if (isStaff) {
    for (const t of db.teachers.filter((tch) => schoolMatch(tch.schoolId))) {
      pushIfMatch(
        {
          id: t.id,
          entityType: 'teacher',
          title: t.fullName,
          subtitle: `${t.staffCode} · ${t.department}`,
          schoolId: t.schoolId,
          moduleKey: 'teachers',
          status: t.status,
        },
        `${t.fullName} ${t.staffCode} ${t.department} ${t.subjects.join(' ')}`,
      );
    }
  }

  // Courses
  for (const c of db.courses.filter((co) => !isCitizenLike && schoolMatch(co.schoolId))) {
    pushIfMatch(
      {
        id: c.id,
        entityType: 'course',
        title: c.title,
        subtitle: `${c.grade} · ${c.teacherName}`,
        schoolId: c.schoolId,
        moduleKey: 'e-learning',
      },
      `${c.title} ${c.description} ${c.grade} ${c.teacherName}`,
    );
  }

  // Library
  for (const lib of eco.libraryItems.filter((item) => schoolMatch(item.schoolId))) {
    pushIfMatch(
      {
        id: lib.id,
        entityType: 'library',
        title: lib.title,
        subtitle: `${lib.author} · ${lib.category} (${lib.availableCopies}/${lib.totalCopies})`,
        schoolId: lib.schoolId,
        moduleKey: 'super-ecosystem',
        status: lib.mediaFormat,
      },
      `${lib.title} ${lib.author} ${lib.isbnOrCode} ${lib.category} ${lib.language}`,
    );
  }

  // Marketplace
  for (const m of eco.marketplaceListings.filter((item) =>
    item.status === 'approved' || isStaff ? schoolMatch(item.schoolId) : false,
  )) {
    pushIfMatch(
      {
        id: m.id,
        entityType: 'marketplace',
        title: m.title,
        subtitle: `${m.category} · ${m.priceEtb.toLocaleString()} ETB`,
        schoolId: m.schoolId,
        moduleKey: 'super-ecosystem',
        status: m.status,
      },
      `${m.title} ${m.description} ${m.category} ${m.sellerName}`,
    );
  }

  // Research
  for (const r of eco.researchProjects.filter((item) => schoolMatch(item.schoolId))) {
    pushIfMatch(
      {
        id: r.id,
        entityType: 'research',
        title: r.title,
        subtitle: `${r.discipline} · ${r.authors.join(', ')}`,
        schoolId: r.schoolId,
        moduleKey: 'super-ecosystem',
        status: r.status,
      },
      `${r.title} ${r.abstract} ${r.discipline} ${r.authors.join(' ')}`,
    );
  }

  // Career Connect
  for (const c of eco.careerOpportunities.filter((item) => schoolMatch(item.schoolId))) {
    pushIfMatch(
      {
        id: c.id,
        entityType: 'career',
        title: c.title,
        subtitle: `${c.organization} · ${c.region}`,
        schoolId: c.schoolId,
        moduleKey: 'super-ecosystem',
        status: c.status,
      },
      `${c.title} ${c.organization} ${c.region} ${c.requirements} ${c.opportunityType}`,
    );
  }

  // Transport (restricted to authenticated school members/staff)
  if (session && !isCitizenLike) {
    for (const tr of eco.transportRoutes.filter((item) => schoolMatch(item.schoolId))) {
      pushIfMatch(
        {
          id: tr.id,
          entityType: 'transport',
          title: `${tr.routeCode} — ${tr.routeName}`,
          subtitle: `${tr.driverName} · ${tr.vehiclePlate}`,
          schoolId: tr.schoolId,
          moduleKey: 'super-ecosystem',
          status: tr.status,
        },
        `${tr.routeCode} ${tr.routeName} ${tr.driverName} ${tr.vehiclePlate} ${tr.stops.join(' ')}`,
      );
    }
  }

  // Open Innovation
  for (const inv of eco.innovationProposals) {
    pushIfMatch(
      {
        id: inv.id,
        entityType: 'innovation',
        title: inv.title,
        subtitle: `${inv.category} · ${inv.voterUserIds.length} votes`,
        schoolId: inv.schoolId,
        moduleKey: 'super-ecosystem',
        status: inv.status,
      },
      `${inv.title} ${inv.problemStatement} ${inv.proposedSolution} ${inv.category}`,
    );
  }

  res.json({ query: q, count: results.length, results });
});

// =========================================================================
// SYSTEM 17: DIGITAL LIBRARY
// =========================================================================
superEcosystemRouter.get('/super-ecosystem/library', (req, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const session = extractSessionFromRequest(req);
  const canCross = !session || CROSS_SCHOOL_ROLES.has(session.role);
  const q = sanitizeText(req.query.q, 80).toLowerCase();
  const items = eco.libraryItems.filter((item) => {
    if (!canCross && session?.schoolId && item.schoolId !== session.schoolId) return false;
    if (q) {
      return `${item.title} ${item.author} ${item.category} ${item.isbnOrCode}`.toLowerCase().includes(q);
    }
    return true;
  });
  const loans = session
    ? eco.libraryLoans.filter((loan) => {
        if (canCross || (STAFF_ROLES as readonly string[]).includes(session.role)) {
          return canCross || !session.schoolId || loan.schoolId === session.schoolId;
        }
        return loan.borrowerUserId === session.sub;
      })
    : [];
  res.json({ items, loans });
});

superEcosystemRouter.post('/super-ecosystem/library', authenticate, allow(...STAFF_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const schoolId = sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
  if (!assertSchoolScope(req, schoolId)) {
    res.status(403).json({ error: 'Cannot add library item to another school.' });
    return;
  }
  const title = sanitizeText(req.body?.title, 180);
  const author = sanitizeText(req.body?.author, 140);
  const category = sanitizeText(req.body?.category, 80) || 'General';
  const isbnOrCode = sanitizeText(req.body?.isbnOrCode, 60) || makeId('LIB').toUpperCase();
  const language = (['om', 'en', 'am', 'ti'].includes(req.body?.language) ? req.body.language : 'om') as LibraryItem['language'];
  const mediaFormat = (['book', 'ebook', 'journal', 'video', 'audio'].includes(req.body?.mediaFormat)
    ? req.body.mediaFormat
    : 'ebook') as LibraryItem['mediaFormat'];
  const totalCopies = Math.max(1, Math.min(1000, Math.floor(Number(req.body?.totalCopies) || 1)));
  const resourceUrl = sanitizeText(req.body?.resourceUrl, 300);

  if (!title || !author) {
    res.status(400).json({ error: 'Title and author are required.' });
    return;
  }
  if (resourceUrl && !isSafeHttpUrl(resourceUrl)) {
    res.status(400).json({ error: 'Resource URL must start with http:// or https://.' });
    return;
  }

  const item: LibraryItem = {
    id: makeId('lib'),
    schoolId,
    isbnOrCode,
    title,
    author,
    category,
    language,
    mediaFormat,
    totalCopies,
    availableCopies: totalCopies,
    resourceUrl: resourceUrl || undefined,
    addedBy: req.user!.name,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  eco.libraryItems.unshift(item);
  appendAudit(db, req.user!.name, req.user!.role, 'library.item_created', 'library_item', item.id, title, schoolId);
  writeDb(db);
  res.status(201).json({ item });
});

superEcosystemRouter.post('/super-ecosystem/library/:id/borrow', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const item = eco.libraryItems.find((i) => i.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Library item not found.' });
    return;
  }
  if (!assertSchoolScope(req, item.schoolId)) {
    res.status(403).json({ error: 'Cannot borrow item from another school library.' });
    return;
  }
  if (item.availableCopies < 1) {
    res.status(409).json({ error: 'No copies currently available to borrow.' });
    return;
  }
  const activeLoan = eco.libraryLoans.find(
    (l) => l.itemId === item.id && l.borrowerUserId === req.user!.sub && l.status === 'borrowed',
  );
  if (activeLoan) {
    res.status(409).json({ error: 'You already have an active loan for this item.' });
    return;
  }
  item.availableCopies -= 1;
  const dueDate = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const loan: LibraryLoan = {
    id: makeId('loan'),
    schoolId: item.schoolId,
    itemId: item.id,
    itemTitle: item.title,
    borrowerUserId: req.user!.sub,
    borrowerName: req.user!.name,
    borrowerRole: req.user!.role,
    borrowedAt: new Date().toISOString(),
    dueDate,
    status: 'borrowed',
  };
  eco.libraryLoans.unshift(loan);
  appendAudit(db, req.user!.name, req.user!.role, 'library.borrowed', 'library_loan', loan.id, item.title, item.schoolId);
  writeDb(db);
  res.status(201).json({ loan, item });
});

superEcosystemRouter.post('/super-ecosystem/library/:id/return', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const loan = eco.libraryLoans.find((l) => l.id === req.params.id || (l.itemId === req.params.id && l.borrowerUserId === req.user!.sub && l.status === 'borrowed'));
  if (!loan) {
    res.status(404).json({ error: 'Active library loan not found.' });
    return;
  }
  const isStaff = (STAFF_ROLES as readonly string[]).includes(req.user!.role);
  if (loan.borrowerUserId !== req.user!.sub && !isStaff) {
    res.status(403).json({ error: 'Only the borrower or school staff can mark this loan returned.' });
    return;
  }
  if (loan.status === 'returned') {
    res.status(409).json({ error: 'Loan is already marked as returned.' });
    return;
  }
  loan.status = 'returned';
  loan.returnedAt = new Date().toISOString();
  const item = eco.libraryItems.find((i) => i.id === loan.itemId);
  if (item && item.availableCopies < item.totalCopies) {
    item.availableCopies += 1;
  }
  appendAudit(db, req.user!.name, req.user!.role, 'library.returned', 'library_loan', loan.id, loan.itemTitle, loan.schoolId);
  writeDb(db);
  res.json({ loan, item });
});

// =========================================================================
// SYSTEM 13: SMART EDUCATION MARKETPLACE
// =========================================================================
superEcosystemRouter.get('/super-ecosystem/marketplace', (req, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const session = extractSessionFromRequest(req);
  const isAdmin = !!session && (ADMIN_ROLES as readonly string[]).includes(session.role);
  const listings = eco.marketplaceListings.filter((l) => isAdmin || l.status === 'approved' || l.sellerUserId === session?.sub);
  const orders = session
    ? eco.marketplaceOrders.filter((o) => isAdmin || o.buyerUserId === session.sub)
    : [];
  res.json({ listings, orders });
});

superEcosystemRouter.post('/super-ecosystem/marketplace', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const schoolId = sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
  const title = sanitizeText(req.body?.title, 180);
  const description = sanitizeText(req.body?.description, 500);
  const category = (['textbooks', 'devices', 'uniforms', 'courses', 'lab_kits', 'software'].includes(req.body?.category)
    ? req.body.category
    : 'textbooks') as MarketplaceListing['category'];
  const priceEtb = Number(req.body?.priceEtb);
  const stockQty = Math.max(1, Math.min(10000, Math.floor(Number(req.body?.stockQty) || 1)));

  if (!title || !description || !Number.isFinite(priceEtb) || priceEtb < 0) {
    res.status(400).json({ error: 'Title, description, and non-negative ETB price are required.' });
    return;
  }
  const listing: MarketplaceListing = {
    id: makeId('mkt'),
    schoolId,
    sellerUserId: req.user!.sub,
    sellerName: req.user!.name,
    title,
    category,
    description,
    priceEtb: Number(priceEtb.toFixed(2)),
    stockQty,
    status: 'pending_approval',
    createdAt: new Date().toISOString().slice(0, 10),
  };
  eco.marketplaceListings.unshift(listing);
  appendAudit(db, req.user!.name, req.user!.role, 'marketplace.listing_submitted', 'marketplace_listing', listing.id, title, schoolId);
  writeDb(db);
  res.status(201).json({ listing });
});

superEcosystemRouter.post('/super-ecosystem/marketplace/:id/approve', authenticate, allow(...ADMIN_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const listing = eco.marketplaceListings.find((l) => l.id === req.params.id);
  if (!listing) {
    res.status(404).json({ error: 'Marketplace listing not found.' });
    return;
  }
  const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
  listing.status = decision;
  listing.approvedBy = req.user!.name;
  listing.approvedAt = new Date().toISOString().slice(0, 10);
  appendAudit(db, req.user!.name, req.user!.role, `marketplace.${decision}`, 'marketplace_listing', listing.id, listing.title, listing.schoolId);
  writeDb(db);
  res.json({ listing });
});

superEcosystemRouter.post('/super-ecosystem/marketplace/:id/order', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const listing = eco.marketplaceListings.find((l) => l.id === req.params.id);
  if (!listing) {
    res.status(404).json({ error: 'Marketplace listing not found.' });
    return;
  }
  if (listing.status !== 'approved') {
    res.status(409).json({ error: 'Only approved listings can be ordered.' });
    return;
  }
  const quantity = Math.max(1, Math.min(100, Math.floor(Number(req.body?.quantity) || 1)));
  if (listing.stockQty < quantity) {
    res.status(409).json({ error: `Only ${listing.stockQty} units available in stock.` });
    return;
  }
  listing.stockQty -= quantity;
  if (listing.stockQty === 0) listing.status = 'sold_out';
  const order: MarketplaceOrder = {
    id: makeId('ord'),
    listingId: listing.id,
    listingTitle: listing.title,
    schoolId: listing.schoolId,
    buyerUserId: req.user!.sub,
    buyerName: req.user!.name,
    quantity,
    totalEtb: Number((listing.priceEtb * quantity).toFixed(2)),
    status: 'placed',
    createdAt: new Date().toISOString(),
  };
  eco.marketplaceOrders.unshift(order);
  appendAudit(db, req.user!.name, req.user!.role, 'marketplace.order_placed', 'marketplace_order', order.id, `${listing.title} x${quantity}`, listing.schoolId);
  writeDb(db);
  res.status(201).json({ order, listing });
});

// =========================================================================
// SYSTEM 14: RESEARCH & INNOVATION CENTER
// =========================================================================
superEcosystemRouter.get('/super-ecosystem/research', (_req, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  res.json({ projects: eco.researchProjects });
});

superEcosystemRouter.post('/super-ecosystem/research', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const schoolId = sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
  const title = sanitizeText(req.body?.title, 200);
  const abstract = sanitizeText(req.body?.abstract, 1000);
  const discipline = sanitizeText(req.body?.discipline, 100) || 'Education Technology';
  const academicYear = sanitizeText(req.body?.academicYear, 20) || db.academicYear || '2025/2026';
  const rawAuthors = Array.isArray(req.body?.authors)
    ? req.body.authors.map((a: unknown) => sanitizeText(a, 100)).filter(Boolean)
    : sanitizeText(req.body?.authors, 240)
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean);

  if (!title || !abstract) {
    res.status(400).json({ error: 'Research title and abstract are required.' });
    return;
  }

  const project: ResearchProject = {
    id: makeId('res'),
    schoolId,
    title,
    abstract,
    authors: rawAuthors.length ? rawAuthors : [req.user!.name],
    discipline,
    academicYear,
    citationsCount: 0,
    status: 'submitted',
    submittedBy: req.user!.name,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  eco.researchProjects.unshift(project);
  appendAudit(db, req.user!.name, req.user!.role, 'research.submitted', 'research_project', project.id, title, schoolId);
  writeDb(db);
  res.status(201).json({ project });
});

superEcosystemRouter.post('/super-ecosystem/research/:id/review', authenticate, allow(...STAFF_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const project = eco.researchProjects.find((p) => p.id === req.params.id);
  if (!project) {
    res.status(404).json({ error: 'Research project not found.' });
    return;
  }
  const status = (['under_review', 'published', 'revision_requested'].includes(req.body?.status)
    ? req.body.status
    : 'under_review') as ResearchProject['status'];
  project.status = status;
  project.reviewedBy = req.user!.name;
  project.reviewNote = sanitizeText(req.body?.reviewNote, 400) || undefined;
  if (status === 'published') {
    project.publishedAt = new Date().toISOString().slice(0, 10);
  }
  appendAudit(db, req.user!.name, req.user!.role, `research.${status}`, 'research_project', project.id, project.title, project.schoolId);
  writeDb(db);
  res.json({ project });
});

// =========================================================================
// SYSTEM 19: CAREER CONNECT
// =========================================================================
superEcosystemRouter.get('/super-ecosystem/careers', (req, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const session = extractSessionFromRequest(req);
  const isStaff = !!session && (ADMIN_ROLES as readonly string[]).includes(session.role);
  const applications = session
    ? eco.careerApplications.filter((a) => isStaff || a.applicantUserId === session.sub)
    : [];
  res.json({ opportunities: eco.careerOpportunities, applications });
});

superEcosystemRouter.post('/super-ecosystem/careers', authenticate, allow(...ADMIN_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const title = sanitizeText(req.body?.title, 180);
  const organization = sanitizeText(req.body?.organization, 140);
  const opportunityType = (['internship', 'apprenticeship', 'job', 'fellowship'].includes(req.body?.opportunityType)
    ? req.body.opportunityType
    : 'internship') as CareerOpportunity['opportunityType'];
  const region = sanitizeText(req.body?.region, 80) || 'National';
  const deadline = sanitizeText(req.body?.deadline, 20) || new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const requirements = sanitizeText(req.body?.requirements, 500) || 'See opportunity description.';
  const stipendRaw = Number(req.body?.stipendEtb);

  if (!title || !organization) {
    res.status(400).json({ error: 'Title and organization are required.' });
    return;
  }

  const opportunity: CareerOpportunity = {
    id: makeId('car'),
    schoolId: sanitizeText(req.body?.schoolId, 40) || 'national',
    title,
    organization,
    opportunityType,
    region,
    stipendEtb: Number.isFinite(stipendRaw) && stipendRaw > 0 ? stipendRaw : undefined,
    deadline,
    requirements,
    status: 'open',
    postedBy: req.user!.name,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  eco.careerOpportunities.unshift(opportunity);
  appendAudit(db, req.user!.name, req.user!.role, 'career.opportunity_created', 'career_opportunity', opportunity.id, title, opportunity.schoolId);
  writeDb(db);
  res.status(201).json({ opportunity });
});

superEcosystemRouter.post('/super-ecosystem/careers/:id/apply', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const opp = eco.careerOpportunities.find((o) => o.id === req.params.id);
  if (!opp) {
    res.status(404).json({ error: 'Career opportunity not found.' });
    return;
  }
  if (opp.status !== 'open') {
    res.status(409).json({ error: 'This career opportunity is closed.' });
    return;
  }
  const duplicate = eco.careerApplications.find(
    (a) => a.opportunityId === opp.id && a.applicantUserId === req.user!.sub,
  );
  if (duplicate) {
    res.status(409).json({ error: 'Duplicate application blocked: you have already applied for this opportunity.' });
    return;
  }
  const educationSummary = sanitizeText(req.body?.educationSummary, 300);
  const motivation = sanitizeText(req.body?.motivation, 600);
  if (!educationSummary || !motivation) {
    res.status(400).json({ error: 'Education summary and motivation statement are required.' });
    return;
  }
  const application: CareerApplication = {
    id: makeId('capp'),
    opportunityId: opp.id,
    opportunityTitle: opp.title,
    applicantUserId: req.user!.sub,
    applicantName: req.user!.name,
    applicantRole: req.user!.role,
    educationSummary,
    motivation,
    status: 'submitted',
    submittedAt: new Date().toISOString(),
  };
  eco.careerApplications.unshift(application);
  appendAudit(db, req.user!.name, req.user!.role, 'career.applied', 'career_application', application.id, opp.title, opp.schoolId);
  writeDb(db);
  res.status(201).json({ application });
});

// =========================================================================
// SYSTEM 21: SMART SCHOOL TRANSPORT
// =========================================================================
superEcosystemRouter.get('/super-ecosystem/transport', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const canCross = CROSS_SCHOOL_ROLES.has(req.user!.role);
  const routes = eco.transportRoutes.filter((r) => canCross || !req.user!.schoolId || r.schoolId === req.user!.schoolId);
  const logs = eco.transportBoardingLogs.filter((l) => {
    if (req.user!.role === 'parent') {
      const stu = db.students.find((s) => s.id === l.studentId);
      return stu?.parentUserId === req.user!.parentUserId;
    }
    if (req.user!.role === 'student') {
      return l.studentId === (req.user!.studentId || 'stu-001');
    }
    return canCross || !req.user!.schoolId || l.schoolId === req.user!.schoolId;
  });
  res.json({ routes, logs: logs.slice(0, 80) });
});

superEcosystemRouter.post('/super-ecosystem/transport/routes', authenticate, allow(...STAFF_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const schoolId = sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || db.schools[0]?.id || 'sch-001';
  if (!assertSchoolScope(req, schoolId)) {
    res.status(403).json({ error: 'Cannot create transport route for another school.' });
    return;
  }
  const routeCode = sanitizeText(req.body?.routeCode, 24).toUpperCase();
  const routeName = sanitizeText(req.body?.routeName, 140);
  const driverName = sanitizeText(req.body?.driverName, 120);
  const driverPhone = sanitizeText(req.body?.driverPhone, 32);
  const vehiclePlate = sanitizeText(req.body?.vehiclePlate, 32).toUpperCase();
  const capacity = Math.max(4, Math.min(120, Math.floor(Number(req.body?.capacity) || 40)));
  const morningDeparture = sanitizeText(req.body?.morningDeparture, 12) || '06:45';
  const eveningReturn = sanitizeText(req.body?.eveningReturn, 12) || '16:15';
  const stops = Array.isArray(req.body?.stops)
    ? req.body.stops.map((s: unknown) => sanitizeText(s, 80)).filter(Boolean)
    : sanitizeText(req.body?.stops, 400)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  if (!routeCode || !routeName || !driverName || !vehiclePlate) {
    res.status(400).json({ error: 'Route code, route name, driver name, and vehicle plate are required.' });
    return;
  }
  if (eco.transportRoutes.some((r) => r.schoolId === schoolId && r.routeCode.toUpperCase() === routeCode)) {
    res.status(409).json({ error: `Route code ${routeCode} already exists for this school.` });
    return;
  }
  const route: TransportRoute = {
    id: makeId('trn'),
    schoolId,
    routeCode,
    routeName,
    driverName,
    driverPhone: driverPhone || 'N/A',
    vehiclePlate,
    capacity,
    morningDeparture,
    eveningReturn,
    stops: stops.length ? stops : ['Main Gate'],
    status: 'active',
    createdAt: new Date().toISOString().slice(0, 10),
  };
  eco.transportRoutes.unshift(route);
  appendAudit(db, req.user!.name, req.user!.role, 'transport.route_created', 'transport_route', route.id, `${routeCode} · ${routeName}`, schoolId);
  writeDb(db);
  res.status(201).json({ route });
});

superEcosystemRouter.post('/super-ecosystem/transport/routes/:id/board', authenticate, allow(...STAFF_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const route = eco.transportRoutes.find((r) => r.id === req.params.id);
  if (!route) {
    res.status(404).json({ error: 'Transport route not found.' });
    return;
  }
  if (!assertSchoolScope(req, route.schoolId)) {
    res.status(403).json({ error: 'Cannot log transport boarding for another school.' });
    return;
  }
  const studentRef = sanitizeText(req.body?.studentId, 64);
  const student = db.students.find(
    (s) => s.id === studentRef || s.studentCode === studentRef || s.studentUuid === studentRef,
  );
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  const eventType = req.body?.eventType === 'alighted' ? 'alighted' : 'boarded';
  const stopName = sanitizeText(req.body?.stopName, 100) || route.stops[0] || 'Main Gate';
  const nowIso = new Date().toISOString();

  const log: TransportBoardingLog = {
    id: makeId('tlog'),
    schoolId: route.schoolId,
    routeId: route.id,
    routeCode: route.routeCode,
    studentId: student.id,
    studentName: student.fullName,
    eventType,
    stopName,
    parentNotified: true,
    recordedBy: req.user!.name,
    recordedAt: nowIso,
  };
  eco.transportBoardingLogs.unshift(log);

  const notification = {
    id: makeId('ntf'),
    schoolId: route.schoolId,
    recipientRole: 'parent' as const,
    recipientParentId: student.parentUserId,
    title: `Transport Update: ${student.fullName} ${eventType === 'boarded' ? 'Boarded' : 'Alighted'}`,
    message: `${student.fullName} (${student.studentCode}) ${eventType} bus ${route.routeCode} (${route.vehiclePlate}) at "${stopName}".`,
    relatedStudentId: student.id,
    read: false,
    createdAt: nowIso.slice(0, 10),
  };
  db.notifications.unshift(notification);

  appendAudit(
    db,
    req.user!.name,
    req.user!.role,
    `transport.${eventType}`,
    'transport_boarding_log',
    log.id,
    `${student.fullName} · ${route.routeCode} @ ${stopName}`,
    route.schoolId,
  );
  writeDb(db);
  res.status(201).json({ log, parentNotification: notification });
});

// =========================================================================
// SYSTEM 23: OPEN INNOVATION PLATFORM
// =========================================================================
superEcosystemRouter.get('/super-ecosystem/innovation', (_req, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  res.json({ proposals: eco.innovationProposals });
});

superEcosystemRouter.post('/super-ecosystem/innovation', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const title = sanitizeText(req.body?.title, 180);
  const problemStatement = sanitizeText(req.body?.problemStatement, 600);
  const proposedSolution = sanitizeText(req.body?.proposedSolution, 800);
  const category = (['edtech', 'accessibility', 'sustainability', 'curriculum', 'administration', 'connectivity'].includes(req.body?.category)
    ? req.body.category
    : 'edtech') as InnovationProposal['category'];

  if (!title || !problemStatement || !proposedSolution) {
    res.status(400).json({ error: 'Title, problem statement, and proposed solution are required.' });
    return;
  }
  const proposal: InnovationProposal = {
    id: makeId('inv'),
    schoolId: sanitizeText(req.body?.schoolId, 40) || req.user!.schoolId || 'national',
    title,
    category,
    problemStatement,
    proposedSolution,
    submittedById: req.user!.sub,
    submittedByName: req.user!.name,
    voterUserIds: [req.user!.sub],
    status: 'open',
    createdAt: new Date().toISOString().slice(0, 10),
  };
  eco.innovationProposals.unshift(proposal);
  appendAudit(db, req.user!.name, req.user!.role, 'innovation.submitted', 'innovation_proposal', proposal.id, title, proposal.schoolId);
  writeDb(db);
  res.status(201).json({ proposal });
});

superEcosystemRouter.post('/super-ecosystem/innovation/:id/vote', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const proposal = eco.innovationProposals.find((p) => p.id === req.params.id);
  if (!proposal) {
    res.status(404).json({ error: 'Innovation proposal not found.' });
    return;
  }
  if (proposal.voterUserIds.includes(req.user!.sub)) {
    res.status(409).json({ error: 'One vote per user: you have already voted for this proposal.' });
    return;
  }
  proposal.voterUserIds.push(req.user!.sub);
  appendAudit(db, req.user!.name, req.user!.role, 'innovation.voted', 'innovation_proposal', proposal.id, `votes=${proposal.voterUserIds.length}`, proposal.schoolId);
  writeDb(db);
  res.json({ proposal, voteCount: proposal.voterUserIds.length });
});

superEcosystemRouter.post('/super-ecosystem/innovation/:id/review', authenticate, allow(...ADMIN_ROLES), (req: AuthRequest, res) => {
  const db = readDb();
  const eco = getEcosystemSlice(db);
  const proposal = eco.innovationProposals.find((p) => p.id === req.params.id);
  if (!proposal) {
    res.status(404).json({ error: 'Innovation proposal not found.' });
    return;
  }
  proposal.status = (['open', 'shortlisted', 'piloting', 'archived'].includes(req.body?.status)
    ? req.body.status
    : 'shortlisted') as InnovationProposal['status'];
  proposal.reviewedBy = req.user!.name;
  proposal.reviewNote = sanitizeText(req.body?.reviewNote, 400) || undefined;
  appendAudit(db, req.user!.name, req.user!.role, 'innovation.reviewed', 'innovation_proposal', proposal.id, `${proposal.status}`, proposal.schoolId);
  writeDb(db);
  res.json({ proposal });
});
