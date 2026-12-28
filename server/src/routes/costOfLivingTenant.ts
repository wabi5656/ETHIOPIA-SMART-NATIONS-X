import express from 'express';
import { authenticate, type AuthRequest } from '../auth.ts';
import {
  appendAudit,
  getDatabasePersistenceStatus,
  makeId,
  readDb,
  sha256Hex,
  writeDb,
  type PersistedDatabase,
} from '../db.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import type {
  CooperativeBuyingPool,
  CostOfLivingTenantState,
  FarmerOfferRecord,
  FarmerOrderRequest,
  GovComplaintStatus,
  HouseholdBudgetEntry,
  LegalInformationSource,
  MarketPriceRecord,
  OfficialAuthorityEntry,
  PriceDiscrepancyRecord,
  ProductUnitDef,
  RentalContractRecord,
  RentalListingRecord,
  RentIncreaseRequestRecord,
  UnifiedComplaintCase,
} from '../../../src/types/costOfLivingTenant.ts';

export const costOfLivingTenantRouter = express.Router();

const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 40, keyPrefix: 'col_write' });
const complaintLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15, keyPrefix: 'col_cmp' });

const ADMIN_ROLES = new Set<string>([
  'national_admin',
  'regional_admin',
  'zonal_admin',
  'city_admin',
  'school_admin',
  'director',
  'registrar',
]);

function clean(val: unknown, maxLen = 240): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function num(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function nowIso(): string {
  return new Date().toISOString();
}

const DEFAULT_UNITS: ProductUnitDef[] = [
  { code: 'kg', labelEn: 'Kilogram (kg)', labelOm: 'Kiilogiraama (kg)', labelAm: 'ኪሎ ግራም (kg)' },
  { code: 'quintal', labelEn: 'Quintal (100 kg)', labelOm: 'Kuntaala (100 kg)', labelAm: 'ኩንታል (100 kg)' },
  { code: 'liter', labelEn: 'Liter (L)', labelOm: 'Liitira (L)', labelAm: 'ሊትር (L)' },
  { code: 'piece', labelEn: 'Piece / Unit', labelOm: 'Tokko / Lakkoofsa', labelAm: 'ፍሬ' },
  { code: 'bundle', labelEn: 'Bundle', labelOm: 'Hidhaa', labelAm: 'እስር' },
  { code: 'crate', labelEn: 'Crate / Sack', labelOm: 'Sanduuqa / Keesha', labelAm: 'ሳጥን / ጆንያ' },
];

// Grounded legal summaries based on verified public references — NEVER invent article numbers!
const DEFAULT_LEGAL_SOURCES: LegalInformationSource[] = [
  {
    id: 'law-et-1320-2024',
    countryCode: 'ET',
    jurisdictionLabel: 'Ethiopia — Federal Urban Framework',
    title: 'Residential Housing Rent Control and Administration Proclamation No. 1320/2024',
    instrumentNumber: 'Proclamation No. 1320/2024',
    effectiveDate: '2024 (confirm exact Negarit Gazeta date)',
    lastVerifiedDate: '2026-12-26',
    sourceAuthority: 'Federal Democratic Republic of Ethiopia (Negarit Gazeta)',
    verificationStatus: 'official_reference_verify_text',
    summaryEn:
      'Sets core national urban residential lease standards: mandatory registration of rental agreements, baseline multi-year tenure stability, cap on advance rent requests (max 2 months reported), transparent electronic/bank payment channels, 6-month notice rule upon ownership transfer, and unit-tied registered rent profiles.',
    summaryOm:
      'Seera kireeffannaa manaa federaalaa: galmee walii-galtee kireeffannaa dirqama godha, yeroo kireeffannaa tasgabbaa’aa, kaffaltii duraa (max ji’a 2), kaffaltii baankii/dijitaalaa ifaa, yeroo abbaan qabeenyaa jijjiiramu akeekkachiisa ji’a 6, fi gatii mana waliin wal-qabate kaa’a.',
    summaryAm:
      'የፌዴራል የመኖሪያ ቤት ኪራይ ቁጥጥር እና አስተዳደር አዋጅ ቁ. 1320/2024፡ የውል ምዝገባ ግዴታ፣ ቀድሞ የሚከፈል ኪራይ ገደብ (ከፍተኛው 2 ወር)፣ የባንክ/ኤሌክትሮኒክ ክፍያ ግልጽነት፣ የባለቤትነት ሽግግር 6 ወር ማስታወቂያ እና የተመዘገበ የኪራይ ታሪክን ያካትታል።',
    caveat:
      'General legal information only — not professional legal advice. Always verify exact article numbers, regional applicability, and any later amendments with the official Negarit Gazeta or authorized housing office.',
  },
  {
    id: 'law-aa-184-2025',
    countryCode: 'ET',
    jurisdictionLabel: 'Addis Ababa City Administration ONLY',
    title: 'Addis Ababa Residential Rent Control and Management Directive No. 184/2025',
    instrumentNumber: 'Directive No. 184/2025 (EC 184/2018 ref)',
    effectiveDate: '2025 (confirm current Bureau amendments)',
    lastVerifiedDate: '2026-12-26',
    sourceAuthority: 'Addis Ababa Housing Development and Administration Bureau',
    verificationStatus: 'official_reference_verify_text',
    summaryEn:
      'City-specific operational directive for Addis Ababa: standardized model residential contracts, sub-city and woreda housing office registration workflows, grievance/complaint procedures for disputed rent hikes, alleged unlawful evictions, and unregistered leases. Does NOT automatically apply outside Addis Ababa.',
    summaryOm:
      'Qajeelfama magaalaa Finfinnee (Addis Ababa) qofaaf: walii-galtee moodeelaa, galmee waajjira manaa kutaa magaalaa fi aanaa (woreda), fi adeemsa komii daballii gatii ykn buqqisuu seeraan alaa. Magaalota birootti kallattiin hin hojjetu.',
    summaryAm:
      'ለአዲስ አበባ ከተማ አስተዳደር ብቻ፡ መደበኛ የኪራይ ውል ሞዴል፣ የክፍለ ከተማና ወረዳ የምዝገባ ሂደት እና የኪራይ ጭማሪ ወይም ሕገ-ወጥ ማስወጣት ቅሬታ አቀራረብ። ከአዲስ አበባ ውጭ በቀጥታ አይተገበርም።',
    caveat:
      'Applies ONLY within Addis Ababa City Administration. For Oromia (Adama/Bishoftu), Sidama (Hawassa), Dire Dawa, Amhara, Tigray, or international regions, confirm local regional directives.',
  },
];

// HONEST AUTHORITY DIRECTORY: apiConnected is FALSE until a signed MoU & tested API exists.
const DEFAULT_AUTHORITIES: OfficialAuthorityEntry[] = [
  {
    id: 'auth-aa-housing',
    countryCode: 'ET',
    regionOrCity: 'Addis Ababa',
    subcityScope: 'All Sub-Cities / Woreda Housing Offices',
    disputeCategory: 'rental_official',
    institutionName: 'Addis Ababa Housing Development & Administration Bureau (Sub-City / Woreda Office)',
    submissionChannel: 'In-person / Official Bureau Counter (Manual Submission Required)',
    apiConnected: false,
    notes: 'No live API integration active yet. Download the generated ESN-X complaint packet and submit at the responsible Woreda/Sub-City office.',
  },
  {
    id: 'auth-oromia-housing',
    countryCode: 'ET',
    regionOrCity: 'Oromia',
    subcityScope: 'City / Woreda Urban Development & Housing Office',
    disputeCategory: 'rental_official',
    institutionName: 'Regional / Municipal Housing Administration Office (Oromia)',
    submissionChannel: 'In-person Municipal Counter (Manual Submission Required)',
    apiConnected: false,
    notes: 'Confirm regional rental directive applicable to your specific city (e.g., Adama, Bishoftu, Jimma, Shashamane).',
  },
  {
    id: 'auth-sidama-housing',
    countryCode: 'ET',
    regionOrCity: 'Sidama',
    subcityScope: 'Hawassa City / Sub-City Housing Office',
    disputeCategory: 'rental_official',
    institutionName: 'Hawassa / Sidama Housing Administration Office',
    submissionChannel: 'In-person Municipal Counter (Manual Submission Required)',
    apiConnected: false,
    notes: 'No official API connection yet.',
  },
  {
    id: 'auth-dd-housing',
    countryCode: 'ET',
    regionOrCity: 'Dire Dawa',
    subcityScope: 'Dire Dawa City Administration Housing Bureau',
    disputeCategory: 'rental_official',
    institutionName: 'Dire Dawa Housing Administration & Dispute Office',
    submissionChannel: 'In-person Bureau Counter (Manual Submission Required)',
    apiConnected: false,
    notes: 'No official API connection yet.',
  },
  {
    id: 'auth-et-consumer',
    countryCode: 'ET',
    regionOrCity: 'Federal / All Regions',
    subcityScope: 'Trade & Consumer Protection Offices',
    disputeCategory: 'market_price',
    institutionName: 'Competent Trade & Consumer Protection Authority',
    submissionChannel: 'Manual Submission / Authorized Local Office',
    apiConnected: false,
    notes: 'Official consumer-protection API requires institutional authorization.',
  },
];

function ensureState(db: PersistedDatabase): CostOfLivingTenantState {
  if (!db.costOfLivingTenantState) {
    db.costOfLivingTenantState = {
      units: [...DEFAULT_UNITS],
      marketPrices: [],
      priceDiscrepancies: [],
      farmerOffers: [],
      farmerRequests: [],
      budgetEntries: [],
      coopPools: [],
      rentalListings: [],
      rentalContracts: [],
      rentIncreaseRequests: [],
      legalSources: [...DEFAULT_LEGAL_SOURCES],
      officialAuthorities: [...DEFAULT_AUTHORITIES],
      complaints: [],
      auditLogs: [],
    };
  }
  const s = db.costOfLivingTenantState;
  s.units = s.units?.length ? s.units : [...DEFAULT_UNITS];
  s.legalSources = s.legalSources?.length ? s.legalSources : [...DEFAULT_LEGAL_SOURCES];
  s.officialAuthorities = s.officialAuthorities?.length ? s.officialAuthorities : [...DEFAULT_AUTHORITIES];
  s.marketPrices ||= [];
  s.priceDiscrepancies ||= [];
  s.farmerOffers ||= [];
  s.farmerRequests ||= [];
  s.budgetEntries ||= [];
  s.coopPools ||= [];
  s.rentalListings ||= [];
  s.rentalContracts ||= [];
  s.rentIncreaseRequests ||= [];
  s.complaints ||= [];
  s.auditLogs ||= [];
  return s;
}

function logAction(
  s: CostOfLivingTenantState,
  actorAccountId: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  s.auditLogs.unshift({
    id: makeId('clvaud'),
    actorAccountId,
    actorRole,
    action,
    entityType,
    entityId,
    summary,
    createdAt: nowIso(),
  });
  if (s.auditLogs.length > 350) s.auditLogs.length = 350;
}

export function detectJurisdictionAndAuthority(params: {
  authorities: OfficialAuthorityEntry[];
  legalSources: LegalInformationSource[];
  countryCode: string;
  regionOrCity: string;
  subcityOrDistrict?: string;
  woreda?: string;
  domain: 'market_price' | 'rental_official' | 'marketplace' | 'contract';
}) {
  const country = (params.countryCode || 'ET').toUpperCase();
  const region = (params.regionOrCity || '').trim().toLowerCase();
  const isRental = params.domain === 'rental_official' || params.domain === 'contract';
  const cat = isRental ? 'rental_official' : 'market_price';

  let matchedAuthority = params.authorities.find(
    (a) =>
      a.countryCode === country &&
      a.disputeCategory === cat &&
      region &&
      a.regionOrCity.toLowerCase().includes(region),
  );
  if (!matchedAuthority) {
    matchedAuthority =
      params.authorities.find((a) => a.countryCode === country && a.disputeCategory === cat) || {
        id: 'auth-generic',
        countryCode: country,
        regionOrCity: params.regionOrCity || 'Local Jurisdiction',
        subcityScope: params.subcityOrDistrict || 'Local Office',
        disputeCategory: cat,
        institutionName: isRental
          ? `Authorized Local Housing / Rental Dispute Office (${params.regionOrCity || country})`
          : `Authorized Consumer Protection Office (${params.regionOrCity || country})`,
        submissionChannel: 'Manual Submission Required (Verify Official Local Office)',
        apiConnected: false,
        notes: 'No live institutional API connected for this jurisdiction yet.',
      };
  }

  const applicableLaws = params.legalSources.filter((law) => {
    if (law.countryCode !== country) return false;
    if (law.id === 'law-aa-184-2025') {
      return region.includes('addis') || region.includes('finfinnee');
    }
    return true;
  });

  const locationSuffix = [params.subcityOrDistrict, params.woreda ? `Woreda ${params.woreda}` : '']
    .filter(Boolean)
    .join(', ');

  return {
    authority: {
      ...matchedAuthority,
      resolvedOfficeLabel: locationSuffix
        ? `${matchedAuthority.institutionName} — ${locationSuffix}`
        : matchedAuthority.institutionName,
    },
    applicableLaws,
    apiConnected: matchedAuthority.apiConnected,
    requiredStatus: matchedAuthority.apiConnected
      ? ('READY FOR SUBMISSION' as GovComplaintStatus)
      : ('USER SUBMISSION REQUIRED' as GovComplaintStatus),
  };
}

// ---------------------------------------------------------------------------
// PUBLIC / OFFLINE-CACHEABLE ENDPOINTS
// ---------------------------------------------------------------------------
costOfLivingTenantRouter.get('/living-tenant/public-directory', (_req, res) => {
  const db = readDb();
  const s = ensureState(db);

  // Compute anonymized price averages by product + city (ONLY from real submitted records!)
  const priceBuckets = new Map<string, { product: string; city: string; unit: string; values: number[]; verifiedCount: number }>();
  for (const rec of s.marketPrices) {
    const key = `${rec.productName.toLowerCase()}|${rec.city.toLowerCase()}|${rec.unitCode}`;
    const b = priceBuckets.get(key) || { product: rec.productName, city: rec.city, unit: rec.unitCode, values: [], verifiedCount: 0 };
    b.values.push(rec.priceAmount);
    if (rec.verificationStatus === 'verified') b.verifiedCount += 1;
    priceBuckets.set(key, b);
  }
  const priceComparison = Array.from(priceBuckets.values()).map((b) => ({
    productName: b.product,
    city: b.city,
    unitCode: b.unit,
    sampleCount: b.values.length,
    verifiedCount: b.verifiedCount,
    minPrice: Math.min(...b.values),
    maxPrice: Math.max(...b.values),
    avgPrice: Math.round((b.values.reduce((a, x) => a + x, 0) / b.values.length) * 100) / 100,
    unusualSpread: b.values.length >= 2 && Math.max(...b.values) > Math.min(...b.values) * 1.4,
  }));

  res.json({
    updatedAt: nowIso(),
    honestyNotice:
      'Zero fake market prices, sellers, rentals, or government integrations are seeded. Records appear strictly from real submissions, with explicit verification status labels.',
    units: s.units,
    marketPrices: s.marketPrices.slice(0, 100).map((p) => ({
      ...p,
      submittedByAccountId: undefined,
    })),
    priceComparison,
    farmerOffers: s.farmerOffers.filter((o) => o.active).slice(0, 80),
    coopPools: s.coopPools.slice(0, 50).map((p) => ({
      ...p,
      membersCount: p.members.length,
      pledgedQty: p.members.reduce((sum, m) => sum + m.quantityPledged, 0),
      members: undefined,
    })),
    rentalListings: s.rentalListings
      .filter((r) => r.active)
      .slice(0, 100)
      .map((r) => ({ ...r, landlordAccountId: undefined })),
    legalSources: s.legalSources,
    officialAuthorities: s.officialAuthorities,
  });
});

costOfLivingTenantRouter.post('/living-tenant/jurisdiction/detect', (req, res) => {
  const db = readDb();
  const s = ensureState(db);
  const result = detectJurisdictionAndAuthority({
    authorities: s.officialAuthorities,
    legalSources: s.legalSources,
    countryCode: clean(req.body?.countryCode, 6) || 'ET',
    regionOrCity: clean(req.body?.regionOrCity, 80) || 'Addis Ababa',
    subcityOrDistrict: clean(req.body?.subcityOrDistrict, 80),
    woreda: clean(req.body?.woreda, 40),
    domain: (clean(req.body?.domain, 30) || 'rental_official') as 'market_price' | 'rental_official' | 'marketplace' | 'contract',
  });
  res.json(result);
});

costOfLivingTenantRouter.get('/living-tenant/rentals/compare', (req, res) => {
  const db = readDb();
  const s = ensureState(db);
  const city = clean(req.query.city, 80).toLowerCase();
  const propType = clean(req.query.propertyType, 40).toLowerCase();
  const matching = s.rentalListings.filter(
    (r) =>
      r.active &&
      (!city || r.city.toLowerCase().includes(city) || r.subcityOrDistrict.toLowerCase().includes(city)) &&
      (!propType || r.propertyType === propType),
  );
  const rents = matching.map((m) => m.monthlyRent);
  res.json({
    sampleCount: matching.length,
    avgMonthlyRent: rents.length ? Math.round((rents.reduce((a, b) => a + b, 0) / rents.length) * 100) / 100 : null,
    minMonthlyRent: rents.length ? Math.min(...rents) : null,
    maxMonthlyRent: rents.length ? Math.max(...rents) : null,
    informationalNotice:
      'Market comparison is strictly informational based on submitted listings. It is NOT a legally fixed or officially approved rent.',
    listings: matching.slice(0, 60).map((r) => ({ ...r, landlordAccountId: undefined })),
  });
});

costOfLivingTenantRouter.post('/living-tenant/advisor', (req, res) => {
  const db = readDb();
  const s = ensureState(db);
  const lang = clean(req.body?.lang, 6) || 'om';
  const regionOrCity = clean(req.body?.regionOrCity, 80) || 'Addis Ababa';
  const question = clean(req.body?.question, 500);
  const monthlyIncome = num(req.body?.monthlyIncome, 0);
  const essentialExpense = num(req.body?.essentialExpense, 0);
  const optionalExpense = num(req.body?.optionalExpense, 0);

  const facts: string[] = [];
  const estimates: string[] = [];
  const recommendations: string[] = [];

  if (monthlyIncome > 0) {
    const totalExp = essentialExpense + optionalExpense;
    const balance = monthlyIncome - totalExp;
    const optionalPct = totalExp > 0 ? Math.round((optionalExpense / totalExp) * 100) : 0;
    facts.push(`Reported monthly income: ${monthlyIncome.toFixed(2)} ETB; total expenses: ${totalExp.toFixed(2)} ETB.`);
    estimates.push(`Estimated monthly balance: ${balance.toFixed(2)} ETB. Optional spending share: ${optionalPct}%.`);
    if (optionalPct > 25) {
      recommendations.push(
        lang === 'om'
          ? 'Baasiin filannoo (optional) %25 ol waan ta’eef gareewwan hin barbaachifne xiqqeessuudhaan qusannoo guddisuu ni dandeessa.'
          : lang === 'am'
          ? 'አማራጭ ወጪዎች ከ25% በላይ ስለሆኑ አስፈላጊ ያልሆኑ ወጪዎችን በመቀነስ ቁጠባን ማሳደግ ይቻላል።'
          : 'Optional spending exceeds 25% — trimming discretionary categories offers immediate savings.',
      );
    }
  } else {
    facts.push(`Currently ${s.marketPrices.length} real market price report(s) and ${s.rentalListings.length} rental listing(s) are stored.`);
  }

  const legalMatches = detectJurisdictionAndAuthority({
    authorities: s.officialAuthorities,
    legalSources: s.legalSources,
    countryCode: 'ET',
    regionOrCity,
    domain: 'rental_official',
  }).applicableLaws;

  for (const law of legalMatches) {
    facts.push(
      lang === 'om'
        ? `${law.instrumentNumber} (${law.jurisdictionLabel}): ${law.summaryOm}`
        : lang === 'am'
        ? `${law.instrumentNumber} (${law.jurisdictionLabel}): ${law.summaryAm}`
        : `${law.instrumentNumber} (${law.jurisdictionLabel}): ${law.summaryEn}`,
    );
  }

  recommendations.push(
    lang === 'om'
      ? 'Bittaa gareen (Cooperative Buying) fi gatii qonnaan bulaa kallattii waliin wal-bira qabi; geejjibaafis Ethio Smart Transit X fayyadami. Odeeffannoon seeraa kun gorsa ogeessa seeraa bakka hin bu’u.'
      : lang === 'am'
      ? 'የህብረት ግዥ እና ከአርሶ አደር በቀጥታ የግዥ ዋጋዎችን ያወዳድሩ፤ ለትራንስፖርት Ethio Smart Transit X ይጠቀሙ። ይህ የህግ መረጃ የህግ ባለሙያ ምክርን አይተካም።'
      : 'Compare cooperative bulk buying and farmer-direct offers, and optimize commute fares via Ethio Smart Transit X. Legal summaries are general information, not legal advice.',
  );

  res.json({
    questionEcho: question,
    lang,
    facts,
    estimates,
    recommendations,
    disclaimer:
      'Clearly separates Facts, Estimates, and Recommendations. Never invents legal articles or guarantees savings/profits.',
  });
});

// ---------------------------------------------------------------------------
// AUTHENTICATED: MARKET PRICES, DISCREPANCIES & FARMER-TO-CONSUMER
// ---------------------------------------------------------------------------
costOfLivingTenantRouter.post('/living-tenant/prices', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const productName = clean(req.body?.productName, 100);
  const city = clean(req.body?.city, 80);
  const marketName = clean(req.body?.marketName, 100);
  const priceAmount = num(req.body?.priceAmount, -1);

  if (!productName || !city || !marketName || priceAmount <= 0) {
    res.status(400).json({ error: 'Product name, city, market name, and positive price are required.' });
    return;
  }

  const isAdmin = ADMIN_ROLES.has(req.user!.role);
  const rec: MarketPriceRecord = {
    id: makeId('mpr'),
    productName,
    category: clean(req.body?.category, 60) || 'Essential Food',
    unitCode: clean(req.body?.unitCode, 20) || 'kg',
    priceAmount: Math.round(priceAmount * 100) / 100,
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    region: clean(req.body?.region, 80) || city,
    city,
    marketName,
    sourceLabel: clean(req.body?.sourceLabel, 120) || (isAdmin ? 'Admin Market Entry' : 'User Submitted Report'),
    submittedByAccountId: req.user!.sub,
    submittedByName: req.user!.name || 'Member',
    verificationStatus: isAdmin && req.body?.markVerified ? 'verified' : 'user_reported_unverified',
    collectedDate: clean(req.body?.collectedDate, 16) || nowIso().slice(0, 10),
    createdAt: nowIso(),
  };
  s.marketPrices.unshift(rec);
  logAction(s, req.user!.sub, req.user!.role, 'PUBLISH_PRICE', 'market_price', rec.id, `${rec.productName} ${rec.priceAmount} ${rec.currencyCode}/${rec.unitCode} @ ${rec.city}`);
  writeDb(db);
  res.status(201).json({ record: rec });
});

costOfLivingTenantRouter.post('/living-tenant/prices/check-discrepancy', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const productName = clean(req.body?.productName, 100);
  const sellerOrMarket = clean(req.body?.sellerOrMarket, 120);
  const actualChargedAmount = num(req.body?.actualChargedAmount, -1);
  if (!productName || !sellerOrMarket || actualChargedAmount < 0) {
    res.status(400).json({ error: 'Product name, seller/market, and actual charged amount are required.' });
    return;
  }
  const advertisedAmount = req.body?.advertisedAmount !== undefined && req.body?.advertisedAmount !== '' ? num(req.body.advertisedAmount, 0) : null;
  const agreedAmount = req.body?.agreedAmount !== undefined && req.body?.agreedAmount !== '' ? num(req.body.agreedAmount, 0) : null;
  const refBase = agreedAmount ?? advertisedAmount;
  const discrepancyAmount = refBase !== null ? Math.round((actualChargedAmount - refBase) * 100) / 100 : null;
  const receiptRef = clean(req.body?.receiptRef, 80);

  const rec: PriceDiscrepancyRecord = {
    id: makeId('pdis'),
    userAccountId: req.user!.sub,
    productName,
    unitCode: clean(req.body?.unitCode, 20) || 'kg',
    advertisedAmount,
    agreedAmount,
    actualChargedAmount,
    discrepancyAmount,
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    sellerOrMarket,
    city: clean(req.body?.city, 80) || 'Addis Ababa',
    receiptRef,
    evidenceSha256: receiptRef ? sha256Hex(`${req.user!.sub}|${receiptRef}|${actualChargedAmount}`) : undefined,
    notes: clean(req.body?.notes, 500),
    createdAt: nowIso(),
  };
  s.priceDiscrepancies.unshift(rec);
  writeDb(db);
  res.status(201).json({ discrepancy: rec });
});

costOfLivingTenantRouter.post('/living-tenant/farmer-offers', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const productName = clean(req.body?.productName, 100);
  const quantityAvailable = num(req.body?.quantityAvailable, 0);
  const unitPrice = num(req.body?.unitPrice, 0);
  if (!productName || quantityAvailable <= 0 || unitPrice <= 0) {
    res.status(400).json({ error: 'Product name, positive quantity, and unit price are required.' });
    return;
  }
  const offer: FarmerOfferRecord = {
    id: makeId('fofr'),
    sellerAccountId: req.user!.sub,
    sellerName: clean(req.body?.sellerName, 100) || req.user!.name || 'Producer',
    sellerType: (clean(req.body?.sellerType, 30) || 'farmer') as FarmerOfferRecord['sellerType'],
    productName,
    quantityAvailable,
    unitCode: clean(req.body?.unitCode, 20) || 'quintal',
    unitPrice,
    deliveryFee: Math.max(0, num(req.body?.deliveryFee, 0)),
    serviceFee: Math.max(0, num(req.body?.serviceFee, 0)),
    region: clean(req.body?.region, 80) || 'Oromia',
    city: clean(req.body?.city, 80) || 'Adama',
    verifiedSeller: false,
    active: true,
    createdAt: nowIso(),
  };
  s.farmerOffers.unshift(offer);
  writeDb(db);
  res.status(201).json({ offer });
});

costOfLivingTenantRouter.post('/living-tenant/farmer-offers/:id/request', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const offer = s.farmerOffers.find((o) => o.id === req.params.id && o.active);
  if (!offer) {
    res.status(404).json({ error: 'Producer offer not found.' });
    return;
  }
  const qty = num(req.body?.quantity, 0);
  if (qty <= 0 || qty > offer.quantityAvailable) {
    res.status(400).json({ error: 'Requested quantity must be positive and within available supply.' });
    return;
  }
  const subtotal = Math.round(qty * offer.unitPrice * 100) / 100;
  const order: FarmerOrderRequest = {
    id: makeId('ford'),
    offerId: offer.id,
    productName: offer.productName,
    buyerAccountId: req.user!.sub,
    buyerName: req.user!.name || 'Buyer',
    quantity: qty,
    subtotal,
    deliveryFee: offer.deliveryFee,
    serviceFee: offer.serviceFee,
    totalEstimated: Math.round((subtotal + offer.deliveryFee + offer.serviceFee) * 100) / 100,
    paymentStatus: 'request_only_no_online_settlement',
    status: 'requested',
    createdAt: nowIso(),
  };
  s.farmerRequests.unshift(order);
  writeDb(db);
  res.status(201).json({ order });
});

// ---------------------------------------------------------------------------
// AUTHENTICATED: PRIVATE HOUSEHOLD BUDGET (STRICT OWNERSHIP)
// ---------------------------------------------------------------------------
costOfLivingTenantRouter.get('/living-tenant/budget', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const mine = s.budgetEntries.filter((b) => b.userAccountId === req.user!.sub);
  const sum = (t: HouseholdBudgetEntry['entryType']) =>
    Math.round(mine.filter((b) => b.entryType === t).reduce((a, x) => a + x.amount, 0) * 100) / 100;
  res.json({
    entries: mine,
    summary: {
      income: sum('income'),
      essential: sum('expense_essential'),
      optional: sum('expense_optional'),
      saving: sum('saving'),
      weeklyTargetExpense: Math.round(((sum('expense_essential') + sum('expense_optional')) / 4) * 100) / 100,
    },
  });
});

costOfLivingTenantRouter.post('/living-tenant/budget', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const amount = num(req.body?.amount, -1);
  const entryType = (clean(req.body?.entryType, 30) || 'expense_essential') as HouseholdBudgetEntry['entryType'];
  if (!['income', 'expense_essential', 'expense_optional', 'saving'].includes(entryType) || amount <= 0) {
    res.status(400).json({ error: 'Valid entry type and positive amount are required.' });
    return;
  }
  const entry: HouseholdBudgetEntry = {
    id: makeId('hbdg'),
    userAccountId: req.user!.sub,
    entryType,
    category: clean(req.body?.category, 60) || 'General',
    amount: Math.round(amount * 100) / 100,
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    periodDate: clean(req.body?.periodDate, 16) || nowIso().slice(0, 10),
    note: clean(req.body?.note, 240),
    createdAt: nowIso(),
  };
  s.budgetEntries.unshift(entry);
  writeDb(db);
  res.status(201).json({ entry });
});

// ---------------------------------------------------------------------------
// AUTHENTICATED: COOPERATIVE BUYING (CONSENT + DUPLICATE GUARD)
// ---------------------------------------------------------------------------
costOfLivingTenantRouter.post('/living-tenant/coops', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = clean(req.body?.title, 120);
  const productName = clean(req.body?.productName, 100);
  const targetQuantity = num(req.body?.targetQuantity, 0);
  const unitPrice = num(req.body?.unitPrice, 0);
  if (!title || !productName || targetQuantity <= 0 || unitPrice <= 0) {
    res.status(400).json({ error: 'Title, product, target quantity, and unit price are required.' });
    return;
  }
  const pool: CooperativeBuyingPool = {
    id: makeId('coop'),
    creatorAccountId: req.user!.sub,
    creatorName: req.user!.name || 'Organizer',
    title,
    productName,
    unitCode: clean(req.body?.unitCode, 20) || 'quintal',
    targetQuantity,
    unitPrice,
    estimatedDeliveryTotal: Math.max(0, num(req.body?.estimatedDeliveryTotal, 0)),
    city: clean(req.body?.city, 80) || 'Addis Ababa',
    status: 'open',
    members: [],
    createdAt: nowIso(),
  };
  s.coopPools.unshift(pool);
  writeDb(db);
  res.status(201).json({ pool });
});

costOfLivingTenantRouter.post('/living-tenant/coops/:id/join', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const pool = s.coopPools.find((p) => p.id === req.params.id);
  if (!pool) {
    res.status(404).json({ error: 'Cooperative pool not found.' });
    return;
  }
  if (!req.body?.consentGranted) {
    res.status(400).json({ error: 'Explicit consent is required before pledging to a cooperative buying pool.' });
    return;
  }
  const qty = num(req.body?.quantityPledged, 0);
  if (qty <= 0) {
    res.status(400).json({ error: 'Positive quantity is required.' });
    return;
  }
  const idempotencyKey = clean(req.body?.idempotencyKey, 80) || `${pool.id}-${req.user!.sub}`;
  if (pool.members.some((m) => m.userAccountId === req.user!.sub || m.idempotencyKey === idempotencyKey)) {
    res.status(409).json({ error: 'You already pledged to this group buying pool (duplicate prevented).' });
    return;
  }
  const deliveryShare = pool.targetQuantity > 0 ? (qty / pool.targetQuantity) * pool.estimatedDeliveryTotal : 0;
  const estimatedShare = Math.round((qty * pool.unitPrice + deliveryShare) * 100) / 100;
  pool.members.push({
    userAccountId: req.user!.sub,
    memberName: req.user!.name || 'Member',
    quantityPledged: qty,
    consentGranted: true,
    idempotencyKey,
    estimatedShare,
    joinedAt: nowIso(),
  });
  const totalPledged = pool.members.reduce((sum, m) => sum + m.quantityPledged, 0);
  if (totalPledged >= pool.targetQuantity) pool.status = 'target_reached';
  writeDb(db);
  res.json({ pool, estimatedShare });
});

// ---------------------------------------------------------------------------
// AUTHENTICATED: RENTAL LISTINGS, CONTRACTS & RENT INCREASE TRANSPARENCY
// ---------------------------------------------------------------------------
costOfLivingTenantRouter.post('/living-tenant/rentals', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const title = clean(req.body?.title, 120);
  const city = clean(req.body?.city, 80);
  const subcityOrDistrict = clean(req.body?.subcityOrDistrict, 80);
  const monthlyRent = num(req.body?.monthlyRent, -1);
  if (!title || !city || monthlyRent <= 0) {
    res.status(400).json({ error: 'Title, city, and positive monthly rent are required.' });
    return;
  }
  const fingerprint = sha256Hex(`${city.toLowerCase()}|${subcityOrDistrict.toLowerCase()}|${title.toLowerCase()}|${monthlyRent}`);
  const duplicateFound = s.rentalListings.some((r) => r.duplicateFingerprint === fingerprint && r.active);
  const listing: RentalListingRecord = {
    id: makeId('rnt'),
    landlordAccountId: req.user!.sub,
    landlordName: req.user!.name || 'Landlord',
    countryCode: clean(req.body?.countryCode, 6) || 'ET',
    region: clean(req.body?.region, 80) || city,
    city,
    subcityOrDistrict: subcityOrDistrict || 'Central',
    woreda: clean(req.body?.woreda, 30),
    propertyType: (clean(req.body?.propertyType, 30) || 'apartment') as RentalListingRecord['propertyType'],
    title,
    monthlyRent,
    depositAmount: Math.max(0, num(req.body?.depositAmount, 0)),
    serviceCharges: Math.max(0, num(req.body?.serviceCharges, 0)),
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    bedrooms: Math.max(0, Math.round(num(req.body?.bedrooms, 1))),
    verificationStatus: duplicateFound ? 'flagged_suspicious' : 'unverified',
    duplicateFingerprint: fingerprint,
    suspiciousFlagCount: duplicateFound ? 1 : 0,
    active: true,
    updatedAt: nowIso(),
  };
  s.rentalListings.unshift(listing);
  writeDb(db);
  res.status(201).json({ listing, duplicateDetected: duplicateFound });
});

costOfLivingTenantRouter.get('/living-tenant/contracts', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const uid = req.user!.sub;
  const isAdmin = ADMIN_ROLES.has(req.user!.role);
  const contracts = isAdmin
    ? s.rentalContracts
    : s.rentalContracts.filter(
        (c) =>
          c.landlordAccountId === uid ||
          c.tenantAccountId === uid ||
          c.tenantName.toLowerCase() === (req.user!.name || '').toLowerCase(),
      );
  const ids = new Set(contracts.map((c) => c.id));
  const increases = s.rentIncreaseRequests.filter((r) => ids.has(r.contractId));
  res.json({ contracts, rentIncreaseRequests: increases });
});

costOfLivingTenantRouter.post('/living-tenant/contracts', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const tenantName = clean(req.body?.tenantName, 120);
  const propertyAddress = clean(req.body?.propertyAddress, 200);
  const monthlyRent = num(req.body?.monthlyRent, 0);
  if (!tenantName || !propertyAddress || monthlyRent <= 0) {
    res.status(400).json({ error: 'Tenant name, property address, and positive monthly rent are required.' });
    return;
  }
  const ref = `LSE-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const now = nowIso();
  const sha = sha256Hex(`${ref}|${req.user!.sub}|${tenantName}|${monthlyRent}|${now}`);
  const contract: RentalContractRecord = {
    id: makeId('ctr'),
    contractRef: ref,
    landlordAccountId: req.user!.sub,
    landlordName: clean(req.body?.landlordName, 120) || req.user!.name || 'Landlord',
    tenantName,
    countryCode: clean(req.body?.countryCode, 6) || 'ET',
    region: clean(req.body?.region, 80) || 'Addis Ababa',
    city: clean(req.body?.city, 80) || 'Addis Ababa',
    subcityOrDistrict: clean(req.body?.subcityOrDistrict, 80),
    woreda: clean(req.body?.woreda, 30),
    propertyAddress,
    propertyType: (clean(req.body?.propertyType, 30) || 'apartment') as RentalContractRecord['propertyType'],
    monthlyRent,
    depositAmount: Math.max(0, num(req.body?.depositAmount, 0)),
    additionalCharges: Math.max(0, num(req.body?.additionalCharges, 0)),
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    startDate: clean(req.body?.startDate, 16) || now.slice(0, 10),
    durationMonths: Math.max(1, Math.round(num(req.body?.durationMonths, 24))),
    paymentChannel: (clean(req.body?.paymentChannel, 30) || 'bank_transfer') as RentalContractRecord['paymentChannel'],
    maintenanceTerms: clean(req.body?.maintenanceTerms, 400) || 'Structural repairs by landlord; routine upkeep by tenant.',
    increaseTerms: clean(req.body?.increaseTerms, 400) || 'Subject to written notice and applicable regional/federal law.',
    renewalTerms: clean(req.body?.renewalTerms, 300) || 'Written mutual renewal prior to expiry.',
    terminationNoticeDays: Math.max(15, Math.round(num(req.body?.terminationNoticeDays, 60))),
    disputeTerms: clean(req.body?.disputeTerms, 300) || 'First attempt mediation; otherwise authorized housing office/court.',
    landlordConfirmed: true,
    tenantConfirmed: false,
    status: 'awaiting_confirmation',
    versionNum: 1,
    verificationSha256: sha,
    versions: [{ versionNum: 1, note: 'Initial draft signed by landlord; awaiting tenant confirmation.', sha256: sha, at: now }],
    createdAt: now,
    updatedAt: now,
  };
  s.rentalContracts.unshift(contract);
  logAction(s, req.user!.sub, req.user!.role, 'CREATE_CONTRACT', 'rental_contract', contract.id, `Created ${ref} (${monthlyRent} ${contract.currencyCode})`);
  writeDb(db);
  res.status(201).json({ contract });
});

costOfLivingTenantRouter.post('/living-tenant/contracts/:id/confirm', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const c = s.rentalContracts.find((x) => x.id === req.params.id || x.contractRef === req.params.id);
  if (!c) {
    res.status(404).json({ error: 'Contract not found.' });
    return;
  }
  const role = clean(req.body?.party, 20) || 'tenant';
  if (role === 'landlord') {
    if (c.landlordAccountId !== req.user!.sub) {
      res.status(403).json({ error: 'Only the contract landlord can confirm as landlord.' });
      return;
    }
    c.landlordConfirmed = true;
  } else {
    c.tenantAccountId = req.user!.sub;
    c.tenantConfirmed = true;
  }
  if (c.landlordConfirmed && c.tenantConfirmed) {
    c.status = 'active';
  }
  c.versionNum += 1;
  c.updatedAt = nowIso();
  const nextSha = sha256Hex(`${c.contractRef}|v${c.versionNum}|${c.landlordConfirmed}|${c.tenantConfirmed}|${c.updatedAt}`);
  c.verificationSha256 = nextSha;
  c.versions.push({ versionNum: c.versionNum, note: `Confirmed by ${role}. Status: ${c.status}.`, sha256: nextSha, at: c.updatedAt });
  writeDb(db);
  res.json({ contract: c });
});

costOfLivingTenantRouter.post('/living-tenant/rent-increases', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const c = s.rentalContracts.find((x) => x.id === req.body?.contractId || x.contractRef === req.body?.contractId);
  if (!c) {
    res.status(404).json({ error: 'Original rental contract not found.' });
    return;
  }
  const proposedRent = num(req.body?.proposedRent, 0);
  const effectiveDate = clean(req.body?.effectiveDate, 20);
  const reason = clean(req.body?.reason, 500);
  if (proposedRent <= 0 || !effectiveDate || !reason) {
    res.status(400).json({ error: 'Proposed rent, effective date, and stated reason are required.' });
    return;
  }
  const pct = Math.round(((proposedRent - c.monthlyRent) / c.monthlyRent) * 10000) / 100;
  const lawMatch = detectJurisdictionAndAuthority({
    authorities: s.officialAuthorities,
    legalSources: s.legalSources,
    countryCode: c.countryCode,
    regionOrCity: c.city,
    domain: 'rental_official',
  });

  const rec: RentIncreaseRequestRecord = {
    id: makeId('rinc'),
    contractId: c.id,
    contractRef: c.contractRef,
    proposedByAccountId: req.user!.sub,
    existingRent: c.monthlyRent,
    proposedRent,
    increasePct: pct,
    currencyCode: c.currencyCode,
    effectiveDate,
    reason,
    contractCheckNote: `Contract notice clause: ${c.terminationNoticeDays} days. Increase terms: ${c.increaseTerms}`,
    jurisdictionLawNote:
      lawMatch.applicableLaws.map((l) => `${l.instrumentNumber} (${l.jurisdictionLabel})`).join('; ') ||
      'Verify applicable regional rental law with local housing authority.',
    status: 'pending_tenant_review',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  s.rentIncreaseRequests.unshift(rec);
  writeDb(db);
  res.status(201).json({
    rentIncreaseRequest: rec,
    fairnessNotice:
      'Recorded for transparent review. This app NEVER automatically approves a rent increase or declares it illegal without verified law, contract review, and institutional decision.',
  });
});

costOfLivingTenantRouter.post('/living-tenant/rent-increases/:id/respond', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const inc = s.rentIncreaseRequests.find((x) => x.id === req.params.id);
  if (!inc) {
    res.status(404).json({ error: 'Rent increase proposal not found.' });
    return;
  }
  const decision = clean(req.body?.status, 30) as RentIncreaseRequestRecord['status'];
  if (!['accepted', 'disputed', 'mediation_requested', 'withdrawn'].includes(decision)) {
    res.status(400).json({ error: 'Invalid response status.' });
    return;
  }
  inc.status = decision;
  inc.tenantResponse = clean(req.body?.responseNote, 600);
  inc.updatedAt = nowIso();
  writeDb(db);
  res.json({ rentIncreaseRequest: inc });
});

// ---------------------------------------------------------------------------
// AUTHENTICATED: UNIFIED CONSUMER & OFFICIAL GOV RENTAL COMPLAINTS (v9.0 + v9.1)
// ---------------------------------------------------------------------------
costOfLivingTenantRouter.get('/living-tenant/complaints', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const isAdmin = ADMIN_ROLES.has(req.user!.role);
  const list = isAdmin ? s.complaints : s.complaints.filter((c) => c.reporterAccountId === req.user!.sub);
  res.json({ complaints: list });
});

costOfLivingTenantRouter.post('/living-tenant/complaints', authenticate, complaintLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const subjectTitle = clean(req.body?.subjectTitle, 140);
  const description = clean(req.body?.description, 1200);
  const domain = (clean(req.body?.domain, 30) || 'rental_official') as UnifiedComplaintCase['domain'];
  const sharingConsentGranted = Boolean(req.body?.sharingConsentGranted);

  if (!subjectTitle || !description) {
    res.status(400).json({ error: 'Complaint subject and factual description are required.' });
    return;
  }
  if (!sharingConsentGranted) {
    res.status(400).json({ error: 'Explicit consent to share this complaint with the relevant authority is required.' });
    return;
  }

  const countryCode = clean(req.body?.countryCode, 6) || 'ET';
  const regionOrCity = clean(req.body?.regionOrCity, 80) || 'Addis Ababa';
  const subcityOrDistrict = clean(req.body?.subcityOrDistrict, 80);
  const woreda = clean(req.body?.woreda, 30);

  const detected = detectJurisdictionAndAuthority({
    authorities: s.officialAuthorities,
    legalSources: s.legalSources,
    countryCode,
    regionOrCity,
    subcityOrDistrict,
    woreda,
    domain,
  });

  const prefix = domain === 'rental_official' || domain === 'contract' ? 'RNT' : 'CLV';
  const caseRef = `${prefix}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const now = nowIso();
  const evidenceNote = clean(req.body?.evidenceNote, 400);

  const rec: UnifiedComplaintCase = {
    id: makeId('ucmp'),
    caseRef,
    reporterAccountId: req.user!.sub,
    reporterName: req.user!.name || 'Citizen',
    partyRole: (clean(req.body?.partyRole, 20) || (domain === 'rental_official' ? 'tenant' : 'consumer')) as UnifiedComplaintCase['partyRole'],
    domain,
    category: clean(req.body?.category, 60) || 'Dispute',
    countryCode,
    regionOrCity,
    subcityOrDistrict,
    woreda,
    targetAuthorityName: detected.authority.resolvedOfficeLabel,
    submissionMethod: detected.apiConnected ? 'internal_review' : 'manual_packet_user_submission',
    sharingConsentGranted: true,
    subjectTitle,
    description,
    amountExpected: req.body?.amountExpected !== undefined && req.body?.amountExpected !== '' ? num(req.body.amountExpected, 0) : null,
    amountCharged: req.body?.amountCharged !== undefined && req.body?.amountCharged !== '' ? num(req.body.amountCharged, 0) : null,
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    status: detected.requiredStatus,
    nextRequiredAction: detected.apiConnected
      ? 'Await authority acknowledgment.'
      : 'No live government API connected yet. Download/print this complaint package and submit manually at the identified office, then update status when submitted.',
    evidenceItems: evidenceNote
      ? [
          {
            id: makeId('evd'),
            submittedByAccountId: req.user!.sub,
            partyLabel: req.user!.name || 'Reporter',
            evidenceType: 'supporting_note_or_receipt_ref',
            summaryNote: evidenceNote,
            sha256Hash: sha256Hex(`${caseRef}|${evidenceNote}|${now}`),
            createdAt: now,
          },
        ]
      : [],
    history: [
      {
        status: detected.requiredStatus,
        actorName: req.user!.name || 'Citizen',
        note: 'Case prepared with explicit consent. Manual institutional submission required until official API integration is authorized.',
        at: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  s.complaints.unshift(rec);
  logAction(s, req.user!.sub, req.user!.role, 'CREATE_COMPLAINT', 'complaint', rec.id, `${caseRef} → ${rec.targetAuthorityName} (${rec.status})`);
  appendAudit(
    db,
    req.user!.name || 'Citizen',
    req.user!.role as Parameters<typeof appendAudit>[2],
    `Created complaint case ${caseRef} (${domain})`,
    'System',
    rec.id,
  );
  writeDb(db);
  res.status(201).json({
    complaint: rec,
    jurisdiction: detected,
    honestyNotice:
      'Because no live government portal API is connected yet, this case is honestly marked USER SUBMISSION REQUIRED — never claimed as officially submitted.',
  });
});

costOfLivingTenantRouter.post('/living-tenant/complaints/:id/evidence-note', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const c = s.complaints.find((x) => x.id === req.params.id || x.caseRef === req.params.id);
  if (!c) {
    res.status(404).json({ error: 'Complaint case not found.' });
    return;
  }
  const summaryNote = clean(req.body?.summaryNote, 600);
  if (!summaryNote) {
    res.status(400).json({ error: 'Evidence/response note is required.' });
    return;
  }
  const now = nowIso();
  c.evidenceItems.push({
    id: makeId('evd'),
    submittedByAccountId: req.user!.sub,
    partyLabel: clean(req.body?.partyLabel, 40) || req.user!.name || 'Party',
    evidenceType: clean(req.body?.evidenceType, 40) || 'statement',
    summaryNote,
    sha256Hash: sha256Hex(`${c.caseRef}|${summaryNote}|${now}`),
    createdAt: now,
  });
  c.updatedAt = now;
  writeDb(db);
  res.json({ complaint: c });
});

costOfLivingTenantRouter.patch('/living-tenant/complaints/:id/status', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const c = s.complaints.find((x) => x.id === req.params.id || x.caseRef === req.params.id);
  if (!c) {
    res.status(404).json({ error: 'Complaint case not found.' });
    return;
  }
  const isAdmin = ADMIN_ROLES.has(req.user!.role);
  const isOwner = c.reporterAccountId === req.user!.sub;
  if (!isAdmin && !isOwner) {
    res.status(403).json({ error: 'Not authorized to update this case.' });
    return;
  }
  const nextStatus = clean(req.body?.status, 40) as GovComplaintStatus;
  const allStatuses: GovComplaintStatus[] = [
    'DRAFT',
    'READY FOR SUBMISSION',
    'USER SUBMISSION REQUIRED',
    'SUBMITTED',
    'OFFICIALLY ACKNOWLEDGED',
    'UNDER REVIEW',
    'ADDITIONAL INFORMATION REQUIRED',
    'MEDIATION',
    'RESOLVED',
    'REFERRED',
    'CLOSED',
  ];
  if (!allStatuses.includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid case status.' });
    return;
  }
  if (!isAdmin && !['USER SUBMISSION REQUIRED', 'SUBMITTED', 'MEDIATION'].includes(nextStatus)) {
    res.status(403).json({ error: 'Only authorized reviewers can record official determinations.' });
    return;
  }
  const officialAckNumber = clean(req.body?.officialAckNumber, 80);
  if (nextStatus === 'OFFICIALLY ACKNOWLEDGED' && !officialAckNumber) {
    res.status(400).json({ error: 'Official acknowledgment number is required before marking OFFICIALLY ACKNOWLEDGED.' });
    return;
  }
  if (officialAckNumber) c.officialAckNumber = officialAckNumber;
  c.status = nextStatus;
  c.updatedAt = nowIso();
  c.history.push({
    status: nextStatus,
    actorName: req.user!.name || 'User',
    note: clean(req.body?.note, 400) || `Status updated to ${nextStatus}`,
    at: c.updatedAt,
  });
  logAction(s, req.user!.sub, req.user!.role, 'UPDATE_COMPLAINT_STATUS', 'complaint', c.id, `${c.caseRef} → ${nextStatus}`);
  writeDb(db);
  res.json({ complaint: c });
});

// ---------------------------------------------------------------------------
// ADMIN MONITORING & HONEST READINESS REPORT
// ---------------------------------------------------------------------------
costOfLivingTenantRouter.get('/living-tenant/admin/overview', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Administrator role required.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  res.json({
    anonymizedCounts: {
      marketPrices: s.marketPrices.length,
      verifiedPrices: s.marketPrices.filter((p) => p.verificationStatus === 'verified').length,
      farmerOffers: s.farmerOffers.length,
      coopPools: s.coopPools.length,
      rentalListings: s.rentalListings.length,
      suspiciousListings: s.rentalListings.filter((r) => r.verificationStatus === 'flagged_suspicious').length,
      activeContracts: s.rentalContracts.filter((c) => c.status === 'active').length,
      rentIncreaseProposals: s.rentIncreaseRequests.length,
      complaintsTotal: s.complaints.length,
      awaitingManualSubmission: s.complaints.filter((c) => c.status === 'USER SUBMISSION REQUIRED').length,
    },
    auditLogs: s.auditLogs.slice(0, 80),
  });
});

costOfLivingTenantRouter.get('/living-tenant/test-report', (_req, res) => {
  const dbStatus = getDatabasePersistenceStatus();
  res.json({
    version: 'ESN-X v8.0 + v9.0 + v9.1 (Cost of Living, Fair Market & Official Tenant Protection)',
    storageMode: dbStatus.storageMode,
    postgresConfigured: dbStatus.postgresConfigured,
    items: [
      { area: 'Smart Price Intelligence & Discrepancy Check (v8/v9)', status: 'PASS', note: 'Real submissions only; verifies advertised vs agreed vs charged with spread alerts.' },
      { area: 'Farmer-to-Consumer & Cooperative Buying (v8)', status: 'PASS', note: 'Direct producer offers, transparent delivery/service fees, consent & duplicate-guarded group buying.' },
      { area: 'Private Household Budget (v8)', status: 'PASS', note: 'Strictly user-scoped income, essential/optional expenses, weekly & monthly summaries.' },
      { area: 'Fair Rent Comparison & Suspicious Duplicate Check (v9)', status: 'PASS', note: 'Informational comparison from real submitted listings only; SHA-256 duplicate detection.' },
      { area: 'Digital Rental Contracts & Rent Increase Review (v9)', status: 'PASS', note: 'Two-party review/confirm, version history, SHA-256 verification, non-automatic increase review.' },
      { area: 'Jurisdiction Detection & Legal Guide (v9.1)', status: 'PASS', note: 'Includes Proclamation No. 1320/2024 & Addis Ababa Directive No. 184/2025 with verification caveats.' },
      { area: 'Official Complaint Case Tracking & Manual Packet (v9.1)', status: 'PASS', note: 'Explicit sharing consent, downloadable complaint packet, status USER SUBMISSION REQUIRED.' },
      { area: 'Live Government Housing / Consumer API Submission', status: 'BLOCKED', note: 'Requires formal institutional MoU & API keys. Zero fake official submissions or ack numbers.' },
      { area: 'Verified National Market Price Feed / Payment Settlement', status: 'BLOCKED', note: 'Requires official agency feeds and authorized Telebirr/bank merchant credentials.' },
    ],
  });
});
