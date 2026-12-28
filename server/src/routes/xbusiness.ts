import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { allow, authenticate, extractSessionFromRequest, type AuthRequest } from '../auth.ts';
import { makeId, readDb, writeDb } from '../db.ts';
import {
  buildDefaultXBusinessData,
  XBUSINESS_25_CATEGORIES,
} from '../behaviourBusiness2050Defaults.ts';
import type {
  XBusinessCvProfile,
  XBusinessData,
  XBusinessJobApplication,
  XBusinessJobVacancy,
  XBusinessMarketplaceListing,
  XBusinessOrder,
  XBusinessStartupPlan,
} from '../../../src/types/behaviourBusiness2050.ts';

export const xbusinessRouter = express.Router();

const ADMIN_ROLES = [
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'university_admin',
] as const;

function sanitize(v: unknown, maxLen = 400): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function getX(db: ReturnType<typeof readDb>): XBusinessData {
  if (!db.xbusiness) {
    const created = buildDefaultXBusinessData();
    db.xbusiness = created;
    return created;
  }
  return db.xbusiness;
}

function isJobActive(job: XBusinessJobVacancy): boolean {
  const today = new Date().toISOString().slice(0, 10);
  return job.status === 'active' && job.applicationDeadline >= today;
}

function computeJobMatch(cv: XBusinessCvProfile, job: XBusinessJobVacancy): {
  score: number;
  explanation: string[];
} {
  const explanations: string[] = [];
  let score = 0;

  // Qualification-based, strictly non-discriminatory matching (no age, gender, ethnicity, religion)
  const cvSkillsLower = cv.skills.map((s) => s.toLowerCase().trim());
  const matchedSkills = job.requiredSkills.filter((sk) =>
    cvSkillsLower.some((cs) => cs.includes(sk.toLowerCase()) || sk.toLowerCase().includes(cs)),
  );
  if (job.requiredSkills.length > 0) {
    const skillPts = Math.round((matchedSkills.length / job.requiredSkills.length) * 55);
    score += skillPts;
    explanations.push(
      matchedSkills.length > 0
        ? `Matched ${matchedSkills.length}/${job.requiredSkills.length} skills: ${matchedSkills.join(', ')}.`
        : 'Consider building listed job skills to strengthen your match.',
    );
  }

  if (cv.experienceYears >= job.requiredExperienceYears) {
    score += 25;
    explanations.push(`Meets required experience (${cv.experienceYears} yr vs ${job.requiredExperienceYears} yr).`);
  } else {
    const partial = job.requiredExperienceYears > 0 ? Math.round((cv.experienceYears / job.requiredExperienceYears) * 20) : 25;
    score += partial;
    explanations.push(`Partial experience match (${cv.experienceYears} yr vs ${job.requiredExperienceYears} yr requested).`);
  }

  const locMatch =
    job.employmentType === 'Remote' ||
    cv.preferredWorkType === 'Any' ||
    cv.preferredLocations.some((l) => job.workLocation.toLowerCase().includes(l.toLowerCase()));
  if (locMatch) {
    score += 12;
    explanations.push('Matches your stated work location / remote preference.');
  }

  const interestMatch = cv.careerInterests.some((ci) =>
    `${job.title} ${job.sector} ${job.description}`.toLowerCase().includes(ci.toLowerCase()),
  );
  if (interestMatch) {
    score += 8;
    explanations.push('Aligns with your stated career interest area.');
  }

  return { score: Math.min(100, score), explanation: explanations };
}

// 1. Overview (live verified metrics — never counts applications as placements!)
xbusinessRouter.get('/xbusiness/overview', (_req, res) => {
  const db = readDb();
  const x = getX(db);
  const activeJobs = x.jobs.filter(isJobActive);
  const placements = x.applications.filter((a) => a.status === 'placed_employed').length;
  const totalSalesEtb = x.orders
    .filter((o) => o.deliveryStatus !== 'refunded')
    .reduce((sum, o) => sum + o.totalEtb, 0);

  res.json({
    categories25: XBUSINESS_25_CATEGORIES,
    activeJobs,
    expiredOrClosedCount: x.jobs.length - activeJobs.length,
    savedJobIds: x.savedJobIds,
    cvProfiles: x.cvProfiles,
    applications: x.applications,
    startupPlans: x.startupPlans,
    marketplaceListings: x.marketplaceListings,
    orders: x.orders,
    investments: x.investments,
    fundingPrograms: x.fundingPrograms,
    freelanceGigs: x.freelanceGigs,
    skillCourses: x.skillCourses,
    tradePartners: x.tradePartners,
    agriListings: x.agriListings,
    campaigns: x.campaigns,
    messages: x.messages,
    womenYouthPrograms: x.womenYouthPrograms,
    scamReports: x.scamReports,
    intelligence: {
      reportingDate: new Date().toISOString().slice(0, 10),
      registeredJobSeekers: x.cvProfiles.length,
      verifiedActiveVacancies: activeJobs.filter((j) => j.employerVerified).length,
      totalActiveVacancies: activeJobs.length,
      totalApplicationsSubmitted: x.applications.length,
      verifiedEmploymentPlacements: placements, // STRICT: never conflated with applications!
      marketplaceOrdersCount: x.orders.length,
      marketplaceRevenueEtb: totalSalesEtb,
      startupPlansCount: x.startupPlans.length,
      note: 'Applications are tracked separately and NEVER counted as employment placements.',
    },
  });
});

// 2. Post Job Vacancy (with strict deadline check)
xbusinessRouter.post('/xbusiness/jobs', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const b = req.body || {};
  const title = sanitize(b.title, 120);
  const companyName = sanitize(b.companyName, 120);
  const deadline = sanitize(b.applicationDeadline, 20);
  const today = new Date().toISOString().slice(0, 10);
  if (!title || !companyName) {
    res.status(400).json({ error: 'Job title and company name are required.' });
    return;
  }
  if (!deadline || deadline < today) {
    res.status(400).json({ error: 'Application deadline must be today or a future date (expired vacancies cannot be posted as active).' });
    return;
  }
  const job: XBusinessJobVacancy = {
    id: makeId('xjob'),
    jobCode: `ESN-JOB-${x.jobs.length + 101}`,
    title,
    companyName,
    sector: (sanitize(b.sector, 40) || 'Private') as XBusinessJobVacancy['sector'],
    employmentType: (sanitize(b.employmentType, 30) || 'Full-time') as XBusinessJobVacancy['employmentType'],
    workLocation: sanitize(b.workLocation, 100) || 'Addis Ababa',
    requiredQualifications: Array.isArray(b.requiredQualifications)
      ? b.requiredQualifications.map((s: unknown) => sanitize(s, 100)).filter(Boolean)
      : [sanitize(b.requiredQualifications, 160) || 'Relevant qualification'],
    requiredSkills: Array.isArray(b.requiredSkills)
      ? b.requiredSkills.map((s: unknown) => sanitize(s, 60)).filter(Boolean)
      : sanitize(b.requiredSkills, 240)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
    requiredExperienceYears: Math.max(0, Number(b.requiredExperienceYears) || 0),
    salaryRangeEtb: sanitize(b.salaryRangeEtb, 80) || undefined,
    description: sanitize(b.description, 600) || 'Verified vacancy listing.',
    applicationMethod: sanitize(b.applicationMethod, 120) || 'Direct ESN-X Portal Application',
    applicationDeadline: deadline,
    employerVerified: (ADMIN_ROLES as readonly string[]).includes(req.user!.role),
    postedBy: req.user!.name,
    status: 'active',
    createdAt: today,
  };
  x.jobs.unshift(job);
  writeDb(db);
  res.status(201).json({ job });
});

// 3. Save / Update Professional CV Profile & AI Job Matching
xbusinessRouter.post('/xbusiness/cv', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const b = req.body || {};
  const skills = Array.isArray(b.skills)
    ? b.skills.map((s: unknown) => sanitize(s, 60)).filter(Boolean)
    : sanitize(b.skills, 400)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  const preferredLocations = Array.isArray(b.preferredLocations)
    ? b.preferredLocations.map((s: unknown) => sanitize(s, 60)).filter(Boolean)
    : sanitize(b.preferredLocations, 200)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  const careerInterests = Array.isArray(b.careerInterests)
    ? b.careerInterests.map((s: unknown) => sanitize(s, 60)).filter(Boolean)
    : sanitize(b.careerInterests, 200)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  const userId = req.user!.sub || req.user!.name;
  const existingIdx = x.cvProfiles.findIndex((c) => c.userId === userId);
  const cv: XBusinessCvProfile = {
    id: existingIdx >= 0 ? x.cvProfiles[existingIdx].id : makeId('xcv'),
    userId,
    fullName: sanitize(b.fullName, 120) || req.user!.name,
    educationLevel: sanitize(b.educationLevel, 80) || 'Bachelor Degree',
    fieldOfStudy: sanitize(b.fieldOfStudy, 100) || 'General',
    skills,
    experienceYears: Math.max(0, Number(b.experienceYears) || 0),
    preferredLocations: preferredLocations.length ? preferredLocations : ['Addis Ababa'],
    preferredWorkType: (['Any', 'On-site', 'Remote', 'Hybrid'].includes(b.preferredWorkType)
      ? b.preferredWorkType
      : 'Any') as XBusinessCvProfile['preferredWorkType'],
    careerInterests,
    summary: sanitize(b.summary, 400),
    certificateRefs: Array.isArray(b.certificateRefs)
      ? b.certificateRefs.map((c: unknown) => sanitize(c, 80)).filter(Boolean)
      : [],
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  if (existingIdx >= 0) x.cvProfiles[existingIdx] = cv;
  else x.cvProfiles.unshift(cv);
  writeDb(db);

  const recommendations = x.jobs
    .filter(isJobActive)
    .map((job) => ({ job, ...computeJobMatch(cv, job) }))
    .sort((a, b2) => b2.score - a.score);

  res.json({ cv, recommendations });
});

xbusinessRouter.post('/xbusiness/match', (req, res) => {
  const db = readDb();
  const x = getX(db);
  const b = req.body || {};
  const syntheticCv: XBusinessCvProfile = {
    id: 'tmp',
    userId: 'tmp',
    fullName: sanitize(b.fullName, 80) || 'Job Seeker',
    educationLevel: sanitize(b.educationLevel, 80) || 'Degree',
    fieldOfStudy: sanitize(b.fieldOfStudy, 80) || '',
    skills: sanitize(b.skills, 400)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    experienceYears: Math.max(0, Number(b.experienceYears) || 0),
    preferredLocations: sanitize(b.preferredLocations, 200)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    preferredWorkType: 'Any',
    careerInterests: sanitize(b.careerInterests, 200)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    summary: '',
    certificateRefs: [],
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  const recommendations = x.jobs
    .filter(isJobActive)
    .map((job) => ({ job, ...computeJobMatch(syntheticCv, job) }))
    .sort((a, b2) => b2.score - a.score);
  res.json({ recommendations, nonDiscriminatoryNotice: 'Matching uses only job-related skills, experience, location, and stated career interests.' });
});

xbusinessRouter.post('/xbusiness/jobs/:id/apply', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const job = x.jobs.find((j) => j.id === req.params.id);
  if (!job || !isJobActive(job)) {
    res.status(404).json({ error: 'Active vacancy not found or application deadline has passed.' });
    return;
  }
  const userId = req.user!.sub || req.user!.name;
  if (x.applications.some((a) => a.jobId === job.id && a.applicantId === userId)) {
    res.status(409).json({ error: 'You have already applied for this vacancy.' });
    return;
  }
  const cv = x.cvProfiles.find((c) => c.userId === userId);
  const match = cv ? computeJobMatch(cv, job) : { score: 50, explanation: ['Complete your CV profile for personalized matching.'] };
  const today = new Date().toISOString().slice(0, 10);
  const app: XBusinessJobApplication = {
    id: makeId('xapp'),
    jobId: job.id,
    jobTitle: job.title,
    companyName: job.companyName,
    applicantId: userId,
    applicantName: req.user!.name,
    matchScore: match.score,
    matchExplanation: match.explanation,
    coverNote: sanitize(req.body?.coverNote, 500) || 'Submitted via ESN-X National Job Center.',
    status: 'submitted',
    appliedAt: today,
    updatedAt: today,
  };
  x.applications.unshift(app);
  writeDb(db);
  res.status(201).json({ application: app });
});

xbusinessRouter.post('/xbusiness/jobs/:id/save', (req, res) => {
  const db = readDb();
  const x = getX(db);
  const id = req.params.id;
  if (x.savedJobIds.includes(id)) x.savedJobIds = x.savedJobIds.filter((s) => s !== id);
  else x.savedJobIds.push(id);
  writeDb(db);
  res.json({ savedJobIds: x.savedJobIds });
});

xbusinessRouter.patch(
  '/xbusiness/applications/:id',
  authenticate,
  allow(...ADMIN_ROLES),
  (req: AuthRequest, res) => {
    const db = readDb();
    const x = getX(db);
    const app = x.applications.find((a) => a.id === req.params.id);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const status = req.body?.status;
    if (!['submitted', 'shortlisted', 'interview_scheduled', 'placed_employed', 'withdrawn'].includes(status)) {
      res.status(400).json({ error: 'Invalid application status.' });
      return;
    }
    app.status = status;
    app.interviewNote = sanitize(req.body?.interviewNote, 240) || app.interviewNote;
    app.updatedAt = new Date().toISOString().slice(0, 10);
    writeDb(db);
    res.json({ application: app });
  },
);

// 4. Business Creation Center (25 Categories + Break-even Planner)
xbusinessRouter.post('/xbusiness/plans', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const b = req.body || {};
  const businessName = sanitize(b.businessName, 120);
  if (!businessName) {
    res.status(400).json({ error: 'Business name is required.' });
    return;
  }
  const startupCostEtb = Math.max(0, Number(b.startupCostEtb) || 0);
  const monthlyFixedExpenseEtb = Math.max(0, Number(b.monthlyFixedExpenseEtb) || 0);
  const unitPriceEtb = Math.max(0, Number(b.unitPriceEtb) || 0);
  const unitVariableCostEtb = Math.max(0, Number(b.unitVariableCostEtb) || 0);
  const expectedMonthlyUnits = Math.max(0, Number(b.expectedMonthlyUnits) || 0);
  const contribution = unitPriceEtb - unitVariableCostEtb;
  const breakEvenUnits = contribution > 0 ? Math.ceil(monthlyFixedExpenseEtb / contribution) : 0;
  const expectedMonthlyRevenueEtb = unitPriceEtb * expectedMonthlyUnits;
  const expectedMonthlyProfitEtb = expectedMonthlyRevenueEtb - (monthlyFixedExpenseEtb + unitVariableCostEtb * expectedMonthlyUnits);

  const plan: XBusinessStartupPlan = {
    id: makeId('xplan'),
    ownerName: req.user!.name,
    businessName,
    category: XBUSINESS_25_CATEGORIES.includes(b.category) ? b.category : 'Other innovative businesses',
    targetMarket: sanitize(b.targetMarket, 240) || 'Local & regional customers',
    customerSegments: sanitize(b.customerSegments, 240) || 'SMEs & households',
    competitors: sanitize(b.competitors, 240) || 'Conventional suppliers',
    marketingStrategy: sanitize(b.marketingStrategy, 240) || 'Digital catalog & community outreach',
    startupCostEtb,
    monthlyFixedExpenseEtb,
    unitPriceEtb,
    unitVariableCostEtb,
    expectedMonthlyUnits,
    expectedMonthlyRevenueEtb,
    expectedMonthlyProfitEtb,
    breakEvenUnits,
    seekingPartners: Boolean(b.seekingPartners),
    createdAt: new Date().toISOString().slice(0, 10),
  };
  x.startupPlans.unshift(plan);
  writeDb(db);
  res.status(201).json({ plan });
});

// 5. Smart Digital Marketplace (Listings + Orders + Inventory)
xbusinessRouter.post('/xbusiness/marketplace', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const b = req.body || {};
  const title = sanitize(b.title, 120);
  const priceEtb = Math.max(0, Number(b.priceEtb) || 0);
  if (!title || priceEtb <= 0) {
    res.status(400).json({ error: 'Listing title and positive price are required.' });
    return;
  }
  const listing: XBusinessMarketplaceListing = {
    id: makeId('xmkt'),
    sellerName: req.user!.name,
    sellerVerified: (ADMIN_ROLES as readonly string[]).includes(req.user!.role),
    listingType: b.listingType === 'service' ? 'service' : 'product',
    scope: ['local', 'national', 'international'].includes(b.scope) ? b.scope : 'national',
    category: sanitize(b.category, 60) || 'Retail',
    title,
    description: sanitize(b.description, 400) || 'Digital marketplace listing.',
    priceEtb,
    stockQty: Math.max(1, Math.round(Number(b.stockQty) || 10)),
    rating: 0,
    reviewsCount: 0,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  x.marketplaceListings.unshift(listing);
  writeDb(db);
  res.status(201).json({ listing });
});

xbusinessRouter.post('/xbusiness/orders', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const listing = x.marketplaceListings.find((l) => l.id === req.body?.listingId);
  const qty = Math.max(1, Math.round(Number(req.body?.quantity) || 1));
  if (!listing) {
    res.status(404).json({ error: 'Marketplace listing not found.' });
    return;
  }
  if (listing.stockQty < qty) {
    res.status(400).json({ error: `Only ${listing.stockQty} item(s) left in stock.` });
    return;
  }
  listing.stockQty -= qty;
  const order: XBusinessOrder = {
    id: makeId('xord'),
    orderNumber: `ORD-${Date.now().toString().slice(-6)}`,
    listingId: listing.id,
    listingTitle: listing.title,
    sellerName: listing.sellerName,
    buyerName: req.user!.name,
    quantity: qty,
    totalEtb: qty * listing.priceEtb,
    deliveryStatus: 'pending',
    createdAt: new Date().toISOString().slice(0, 10),
  };
  x.orders.unshift(order);
  writeDb(db);
  res.status(201).json({ order, listing });
});

// 6. AI Business Consultant (Multilingual OM / AM / EN — distinguishes estimates vs actuals!)
xbusinessRouter.post('/xbusiness/consultant', (req, res) => {
  const lang = req.body?.language === 'om' ? 'om' : req.body?.language === 'am' ? 'am' : 'en';
  const topic = sanitize(req.body?.question, 400);
  const monthlyExpense = Number(req.body?.monthlyExpenseEtb) || 25000;
  const unitPrice = Number(req.body?.unitPriceEtb) || 500;
  const unitCost = Number(req.body?.unitCostEtb) || 300;
  const margin = unitPrice > 0 ? Number((((unitPrice - unitCost) / unitPrice) * 100).toFixed(1)) : 0;
  const breakEven = unitPrice - unitCost > 0 ? Math.ceil(monthlyExpense / (unitPrice - unitCost)) : 0;

  const replyMap = {
    en: `Business Guidance (ESTIMATE — verify against actual local receipts):\n• Topic: "${topic || 'Startup growth & profitability'}"\n• Estimated unit gross margin: ${margin}% (${Math.max(0, unitPrice - unitCost)} ETB per unit)\n• Estimated break-even volume: ${breakEven} units/month to cover ${monthlyExpense.toLocaleString()} ETB fixed expenses.\n• Next steps: Validate customer demand with 10–20 paying pilot buyers, keep expenses separated from personal cash, and list verified products on the ESN-X Marketplace.`,
    om: `Gorsa Daldalaa (TILMAAMA — qabatamaa baasii keetiin mirkaneessi):\n• Mata duree: "${topic || 'Jalqabbii fi guddina daldalaa'}"\n• Tilmaama bu'aa qeenxee: ${margin}% (${Math.max(0, unitPrice - unitCost)} ETB tokkotti)\n• Qabxii walqixxummaa (Break-even): ji'atti yoo xiqqaate ${breakEven} gurguruun baasii ${monthlyExpense.toLocaleString()} ETB ni uwwisa.\n• Tarkaanfii itti aanu: Maamiltoota yaalii 10–20 argachuun fedhii mirkaneessi, herrega daldalaa fi dhuunfaa addaan baasi.`,
    am: `የንግድ ምክር (ግምት — በትክክለኛ የገበያ መረጃ ያረጋግጡ):\n• ርዕስ፡ "${topic || 'የንግድ ጅምር እና እድገት'}"\n• የተገመተ የአንድ እቃ ትርፍ ህዳግ፡ ${margin}% (${Math.max(0, unitPrice - unitCost)} ብር)\n• የወጪ መመለሻ ነጥብ (Break-even)፡ ${monthlyExpense.toLocaleString()} ብር ቋሚ ወጪ ለመሸፈን በወር ${breakEven} እቃ መሸጥ ያስፈልጋል።\n• ቀጣይ እርምጃ፡ በ10–20 የሙከራ ደንበኞች ፍላጎትን ያረጋግጡ እና ንግድዎን በESN-X ገበያ ያስተዋውቁ።`,
  };

  res.json({
    language: lang,
    advice: replyMap[lang],
    estimateNotice: 'Computed figures are mathematical estimates, NOT guaranteed actual outcomes.',
    metrics: { marginPercent: margin, breakEvenUnits: breakEven },
  });
});

// 7. Scam Reporting, Messaging, Marketing & Skill Enrollment
xbusinessRouter.post('/xbusiness/scam-report', (req, res) => {
  const db = readDb();
  const x = getX(db);
  const session = extractSessionFromRequest(req);
  const targetRef = sanitize(req.body?.targetRef, 120);
  const reason = sanitize(req.body?.reason, 400);
  if (!targetRef || reason.length < 6) {
    res.status(400).json({ error: 'Please specify the listing/vacancy reference and reason.' });
    return;
  }
  const report = {
    id: makeId('xscam'),
    targetRef,
    reason,
    reportedBy: session?.name || 'Citizen Reporter',
    status: 'open' as const,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  x.scamReports.unshift(report);
  writeDb(db);
  res.status(201).json({ report });
});

xbusinessRouter.post('/xbusiness/courses/:id/enroll', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const course = x.skillCourses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'Course not found.' });
    return;
  }
  course.enrolledCount += 1;
  writeDb(db);
  res.json({ course });
});

xbusinessRouter.post('/xbusiness/messages', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const toName = sanitize(req.body?.toName, 120) || 'ESN-X Business Partner';
  const subject = sanitize(req.body?.subject, 120);
  const body = sanitize(req.body?.body, 600);
  if (!subject || !body) {
    res.status(400).json({ error: 'Subject and message body are required.' });
    return;
  }
  const flaggedScam = /guaranteed profit|send registration fee|western union|wire crypto/i.test(body);
  const msg = {
    id: makeId('xmsg'),
    fromName: req.user!.name,
    toName,
    subject,
    body,
    flaggedScam,
    sentAt: new Date().toISOString(),
  };
  x.messages.unshift(msg);
  writeDb(db);
  res.status(201).json({ message: msg });
});

xbusinessRouter.post('/xbusiness/campaigns', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const x = getX(db);
  const title = sanitize(req.body?.title, 120);
  if (!title) {
    res.status(400).json({ error: 'Campaign title is required.' });
    return;
  }
  const camp = {
    id: makeId('xcmp'),
    businessName: sanitize(req.body?.businessName, 120) || req.user!.name,
    title,
    channel: (req.body?.channel || 'Marketplace Featured') as 'Marketplace Featured' | 'Social Share' | 'Digital Banner' | 'Email/SMS Notice',
    budgetEtb: Math.max(0, Number(req.body?.budgetEtb) || 0),
    isPaidAd: (Number(req.body?.budgetEtb) || 0) > 0,
    status: 'active' as const,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  x.campaigns.unshift(camp);
  writeDb(db);
  res.status(201).json({ campaign: camp });
});

// Simple in-memory rate limiter for AI endpoints (15 requests / 60s per IP)
const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkAiRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = aiRateBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    aiRateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 15) return false;
  bucket.count += 1;
  return true;
}

// 8. Fayida Koo AI Customer Support (live server-side Gemini if configured, honest FAQ fallback otherwise)
xbusinessRouter.post('/ai/customer', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAiRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many AI requests. Please wait a minute and try again.' });
    return;
  }
  const message = sanitize(req.body?.message, 1500);
  if (message.length < 1) {
    res.status(400).json({ error: 'Write a message first.' });
    return;
  }

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents:
          'You are Fayida Koo customer support inside Ethiopia Smart Nations X. Be polite, concise, and honest. ' +
          'Never promise jobs, income, refunds, or payments. Never request passwords, PINs, or OTPs. ' +
          'Explain that payments are only real when a verified provider confirms them.\n\n' +
          `Customer message: ${message}`,
      });
      const reply = (response.text || '').trim();
      if (reply) {
        res.json({ reply, mode: 'live-ai' });
        return;
      }
    } catch {
      // Fall through cleanly to labeled FAQ fallback
    }
  }

  const s = message.toLowerCase();
  let reply =
    'Welcome to Fayida Koo. I can help explain services, jobs, selling, and account safety. Live AI is not configured on this server yet.';
  if (/job|work|employment|hojii/.test(s)) {
    reply =
      'Visit the Jobs section to view opportunities. Verify employers independently and never pay money to secure a job.';
  } else if (/payment|pay|money|fee|kaffaltii/.test(s)) {
    reply =
      'Check displayed prices and terms before paying. This demo does not process real payments. Never share your PIN, password, or one-time code.';
  } else if (/sell|product|shop|gurgur/.test(s)) {
    reply =
      'Publish accurate product details, honest pricing, and a safe contact method in the marketplace.';
  } else if (/service|tajaajil/.test(s)) {
    reply =
      'Browse the Services section or publish a service listing with a clear description and price.';
  }
  res.json({ reply, mode: 'faq-fallback' });
});

// 9. X BUSINESS 2.0 — Jobs & Commerce AI Planner (drafts only; zero social login or auto-posting)
xbusinessRouter.post('/ai/business', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAiRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many AI requests. Please wait a minute and try again.' });
    return;
  }
  const goal = sanitize(req.body?.goal, 160) || 'Grow income safely';
  const market = sanitize(req.body?.market, 80) || 'Ethiopia (Local & Online)';
  const offer = sanitize(req.body?.offer, 1200);
  const platform = sanitize(req.body?.platform, 80) || 'Telegram';
  const language = sanitize(req.body?.language, 40) || 'English';

  if (offer.length < 3) {
    res.status(400).json({ error: 'Describe your skills, product, or service (at least 3 characters).' });
    return;
  }

  const instructions =
    `You are X BUSINESS 2.0, a careful global jobs and commerce coach inside Fayida Koo. Reply in ${language}. ` +
    `Build a practical, honest action plan for Goal: ${goal}; Target market: ${market}; Social channel: ${platform}; Skills/product/service: ${offer}. ` +
    `Include: (1) three realistic income pathways (not guaranteed), (2) first 5 actions to take this week, ` +
    `(3) a platform-appropriate social post draft with call-to-action and relevant hashtags, ` +
    `(4) how to find customers/employers safely, (5) costs/risks and scam warnings. ` +
    `Do not promise or guarantee income, jobs, sales, virality, or investment returns. Do not invent job openings, prices, or credentials. ` +
    `Never advise spam, scraping private data, fake engagement, or bypassing platform rules. ` +
    `Clearly state that the user must review/approve content and connect accounts via official OAuth/API permissions before any publishing.`;

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: instructions,
      });
      const plan = (response.text || '').trim();
      if (plan) {
        res.json({
          plan,
          mode: 'live-ai',
          safetyNotice:
            'Draft only — review before sharing. No social account has been accessed or posted to.',
        });
        return;
      }
    } catch {
      // Fall through cleanly to clearly-labeled starter template
    }
  }

  const langLower = language.toLowerCase();
  let plan = '';
  if (langLower.includes('orom')) {
    plan =
      `X BUSINESS 2.0 — KAROORA JALQABAA (STARTER TEMPLATE)\n` +
      `Kaayyoo: ${goal}\nGabaa: ${market}\n\n` +
      `Karaalee galii 3 (mirkanaa'e miti / hin waadaamamu):\n` +
      `1. Ogummaa ykn oomisha "${offer}" kallattiin maamiltootaaf dhiheessi.\n` +
      `2. ${platform} irratti qabiyyee faayidaa qabu qopheessuun gara liistii Fayida Koo keetitti qajeelchi.\n` +
      `3. Hojiiwwan mirkanaa'an irratti iyyadhu ykn tajaajila freelance kenni.\n\n` +
      `Tarkaanfilee 5 torban kanaa:\n` +
      `1. Fakkeenya ykn suuraa hojii keetii 3 qopheessi.\n` +
      `2. Liistii tajaajilaa/oomishaa gatii qulqulluu qabu uumi.\n` +
      `3. Profaayilii gabaabaa muuxannoo fi naannoo tajaajilaa ibsu barreessi.\n` +
      `4. ${platform} irratti beeksisa dhugaa fi gargaaraa tokko maxxansi.\n` +
      `5. Gaaffilee dhugaa deebisi, baasii fi gurgurtaa galmeessi.\n\n` +
      `WIXINEE POOSTII (${platform}):\n` +
      `"${offer}" barbaaddaa? Qulqullinaa fi gatii ifa ta'een ni dhiheessa. Odeeffannoo dabalataaf na qunnamaa! #FayidaKoo #EthiopiaSmartNationsX #XBusiness\n\n` +
      `Of-eeggannoo: Qacarootaa fi maamiltoota addaan baafadhu; hojii argachuuf maallaqa hin kaffalin; jecha iccitii, PIN ykn OTP hin qoodin. Kun wixinee qofa — akkaawuntiin hawaasummaa kamuu hin banamne.`;
  } else if (langLower.includes('amhar') || langLower.includes('አማር')) {
    plan =
      `X BUSINESS 2.0 — የመጀመሪያ እቅድ (STARTER TEMPLATE)\n` +
      `ግብ: ${goal}\nገበያ: ${market}\n\n` +
      `3 የገቢ መንገዶች (የተረጋገጠ አይደለም):\n` +
      `1. "${offer}" ክህሎት ወይም ምርትን በቀጥታ ለደንበኞች ያቅርቡ።\n` +
      `2. በ${platform} ጠቃሚ መረጃ በማጋራት ወደ Fayida Koo ማስታወቂያዎ ይምሩ።\n` +
      `3. የተረጋገጡ ስራዎችን ያመልክቱ ወይም በፍሪላንስ አገልግሎት ይስጡ።\n\n` +
      `የዚህ ሳምንት 5 እርምጃዎች:\n` +
      `1. 3 የስራ ምሳሌዎችን ወይም ፎቶዎችን ያዘጋጁ።\n` +
      `2. ግልጽ ዋጋ ያለው የምርት/አገልግሎት ማስታወቂያ ይፍጠሩ።\n` +
      `3. ልምድዎን እና የሚያገለግሉበትን አካባቢ የሚገልጽ መግለጫ ይጻፉ።\n` +
      `4. በ${platform} አንድ እውነተኛ እና ጠቃሚ ልጥፍ ያድርጉ።\n` +
      `5. ወጪዎችን እና ሽያጮችን በመዝገብ ይያዙ።\n\n` +
      `የማህበራዊ ሚዲያ ረቂቅ (${platform}):\n` +
      `"${offer}" ይፈልጋሉ? በግልጽ ዋጋ እና በጥራት እናቀርባለን። ለዝርዝር መረጃ ያነጋግሩን! #FayidaKoo #EthiopiaSmartNationsX #XBusiness\n\n` +
      `ጥንቃቄ: ቀጣሪዎችን ያረጋግጡ፣ ለስራ ገንዘብ አይክፈሉ፣ የይለፍ ቃል/PIN/OTP አያጋሩ። ይህ ረቂቅ ብቻ ነው — ምንም ማህበራዊ መለያ አልተደረሰም።`;
  } else {
    plan =
      `X BUSINESS 2.0 — STARTER PLAN (NOT GUARANTEED INCOME)\n` +
      `Goal: ${goal}\nMarket: ${market}\n\n` +
      `3 Possible Income Pathways (not guaranteed):\n` +
      `1. Offer "${offer}" directly to verified local or remote customers.\n` +
      `2. Share useful, honest content on ${platform} directing inquiries to your Fayida Koo listing.\n` +
      `3. Apply to verified jobs or offer scoped freelance deliverables on reputable platforms.\n\n` +
      `First 5 Actions This Week:\n` +
      `1. Prepare 3 clear examples or photos of your work.\n` +
      `2. Publish a transparent service/product listing with honest pricing or quote terms.\n` +
      `3. Write a concise profile highlighting your experience and delivery area.\n` +
      `4. Review and post one helpful, truthful update on your own ${platform} account.\n` +
      `5. Track expenses, sales, inquiries, and follow-ups in a written ledger.\n\n` +
      `SOCIAL POST DRAFT (${platform}):\n` +
      `Looking for ${offer}? I deliver reliable ${offer} with transparent pricing and clear timelines. Message me to discuss scope and availability. #FayidaKoo #EthiopiaSmartNationsX #XBusiness\n\n` +
      `Safety & Costs: Verify employers and buyers, never pay money to get a job, never share PIN/OTP/passwords, and test demand with minimal upfront cost. This is a draft only — no social account has been accessed or posted to; official OAuth/API permissions are required for any future publishing.`;
  }

  res.json({
    plan,
    mode: 'starter-template',
    safetyNotice:
      'Draft only — starter template (server GEMINI_API_KEY not configured). No social account accessed or posted to.',
  });
});

// 10. Honest Payment Placeholder (deliberately returns HTTP 501 — no money collected)
xbusinessRouter.post('/payments/checkout', authenticate, (_req, res) => {
  res.status(501).json({
    error:
      'Payments are not enabled. Choose and contract with a supported payment provider, then implement verified server-side checkout and signed webhook handling.',
  });
});

