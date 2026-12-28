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
  FreightShipmentRecord,
  GlobalMobilityV10State,
  InstitutionalIntegrationItem,
  ParkingFacilityRecord,
  ParkingSessionRecord,
  RoadIncidentRecord,
  RoadMaintenanceReport,
  SchoolMobilityProfile,
  TrafficEventRecord,
  VehicleMaintenanceLog,
} from '../../../src/types/globalMobilityV10.ts';

export const globalMobilityV10Router = express.Router();

const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 40, keyPrefix: 'mob10_write' });
const safetyLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'mob10_safety' });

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

const DEFAULT_INTEGRATIONS: InstitutionalIntegrationItem[] = [
  { id: 'int-transport-auth', institutionType: 'Transport Authority', institutionName: 'Federal / City Transport Authority', countryCode: 'ET', protocolLabel: 'REST/OpenAPI + Mutual TLS', connectionStatus: 'awaiting_agreement_and_api', notes: 'Official fare tariff feeds & operator licensing require signed agreement.', updatedAt: nowIso() },
  { id: 'int-municipal', institutionType: 'Municipal Administration', institutionName: 'City Traffic & Urban Administration', countryCode: 'ET', protocolLabel: 'Webhook / GTFS-RT', connectionStatus: 'awaiting_agreement_and_api', notes: 'Traffic camera & signal feeds require municipal authorization.', updatedAt: nowIso() },
  { id: 'int-road-agency', institutionType: 'Road Agency', institutionName: 'National / City Roads Authority', countryCode: 'ET', protocolLabel: 'Work-Order REST API', connectionStatus: 'awaiting_agreement_and_api', notes: 'Automatic dispatch of pothole/drainage tickets requires agency integration.', updatedAt: nowIso() },
  { id: 'int-operators', institutionType: 'Public Operators', institutionName: 'City Bus / LRT / Rail Operators', countryCode: 'ET', protocolLabel: 'GTFS / Vehicle Telemetry GPS', connectionStatus: 'awaiting_agreement_and_api', notes: 'Live fleet locations require approved operator GPS hardware feeds.', updatedAt: nowIso() },
  { id: 'int-payments', institutionType: 'Payment Providers', institutionName: 'Authorized Mobile Money & Banks', countryCode: 'ET', protocolLabel: 'Signed Webhook Checkout API', connectionStatus: 'awaiting_agreement_and_api', notes: 'Real settlement requires live merchant credentials.', updatedAt: nowIso() },
  { id: 'int-emergency', institutionType: 'Emergency Response', institutionName: 'Police / Ambulance / Fire Dispatch', countryCode: 'ET', protocolLabel: 'Authorized CAD Relay', connectionStatus: 'awaiting_agreement_and_api', notes: 'ESN-X does NOT replace emergency services. Dial official local emergency numbers directly.', updatedAt: nowIso() },
];

function ensureState(db: PersistedDatabase): GlobalMobilityV10State {
  if (!db.globalMobilityV10State) {
    db.globalMobilityV10State = {
      maintenanceLogs: [],
      trafficEvents: [],
      roadIncidents: [],
      roadMaintenance: [],
      parkingFacilities: [],
      parkingSessions: [],
      freightShipments: [],
      schoolProfiles: [],
      institutionalIntegrations: [...DEFAULT_INTEGRATIONS],
      auditLogs: [],
    };
  }
  const s = db.globalMobilityV10State;
  s.maintenanceLogs ||= [];
  s.trafficEvents ||= [];
  s.roadIncidents ||= [];
  s.roadMaintenance ||= [];
  s.parkingFacilities ||= [];
  s.parkingSessions ||= [];
  s.freightShipments ||= [];
  s.schoolProfiles ||= [];
  s.institutionalIntegrations = s.institutionalIntegrations?.length ? s.institutionalIntegrations : [...DEFAULT_INTEGRATIONS];
  s.auditLogs ||= [];
  return s;
}

function logMobility(
  s: GlobalMobilityV10State,
  actorAccountId: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  s.auditLogs.unshift({
    id: makeId('m10aud'),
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

export function buildTransportIntelligenceSnapshot(db: PersistedDatabase) {
  const m = ensureState(db);
  const transit = db.universalTransitState;

  const corridorCounts = new Map<string, number>();
  for (const inc of m.roadIncidents) {
    const key = `${inc.city} — ${inc.corridorOrLocation}`;
    corridorCounts.set(key, (corridorCounts.get(key) || 0) + 1);
  }
  const recurringIncidentLocations = Array.from(corridorCounts.entries())
    .map(([location, count]) => ({ location, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const openMaintenance = m.roadMaintenance.filter((r) => r.repairStatus !== 'COMPLETED' && r.repairStatus !== 'REJECTED').length;
  const activeTraffic = m.trafficEvents.filter((t) => t.status === 'active').length;
  const activeJourneys = transit?.journeys?.length || 0;
  const fareComplaints = transit?.complaints?.length || 0;

  const recommendations: string[] = [];
  if (recurringIncidentLocations.length > 0 && recurringIncidentLocations[0].count >= 2) {
    recommendations.push(`Prioritize road-safety inspection at ${recurringIncidentLocations[0].location} (${recurringIncidentLocations[0].count} reported incidents).`);
  }
  if (openMaintenance > 0) {
    recommendations.push(`${openMaintenance} open road maintenance ticket(s) awaiting assignment or repair completion.`);
  }
  if (fareComplaints > 0) {
    recommendations.push(`${fareComplaints} transit fare complaint(s) recorded — review route tariffs and operator compliance.`);
  }
  if (recommendations.length === 0) {
    recommendations.push('Insufficient real operational records yet to generate demand or congestion predictions. Submit verified reports to populate insights.');
  }

  return {
    metrics: {
      activeTrafficReports: activeTraffic,
      totalRoadIncidents: m.roadIncidents.length,
      openRoadMaintenance: openMaintenance,
      parkingFacilities: m.parkingFacilities.length,
      freightShipments: m.freightShipments.length,
      trackedTransitJourneys: activeJourneys,
      fareDiscrepancyComplaints: fareComplaints,
      fleetMaintenanceLogs: m.maintenanceLogs.length,
    },
    recurringIncidentLocations,
    recommendations,
    dataLimitationNotice:
      'Analytics strictly reflect records stored inside ESN-X. Zero simulated live traffic, GPS, or occupancy telemetry is included.',
  };
}

// ---------------------------------------------------------------------------
// PUBLIC / OFFLINE-CACHEABLE
// ---------------------------------------------------------------------------
globalMobilityV10Router.get('/mobility-v10/public-overview', (_req, res) => {
  const db = readDb();
  const s = ensureState(db);
  res.json({
    updatedAt: nowIso(),
    honestyNotice:
      'Live traffic, fleet telemetry, parking occupancy, and institutional integrations appear ONLY when verified data or official APIs are connected. Zero fabricated live feeds.',
    trafficEvents: s.trafficEvents.slice(0, 60).map((t) => ({ ...t, reportedByAccountId: undefined })),
    roadIncidents: s.roadIncidents.slice(0, 60).map((i) => ({ ...i, reportedByAccountId: undefined })),
    roadMaintenance: s.roadMaintenance.slice(0, 60).map((r) => ({ ...r, reportedByAccountId: undefined })),
    parkingFacilities: s.parkingFacilities.filter((f) => f.active),
    institutionalIntegrations: s.institutionalIntegrations,
    intelligence: buildTransportIntelligenceSnapshot(db),
  });
});

// ---------------------------------------------------------------------------
// MODULE 3: TRAFFIC EVENTS
// ---------------------------------------------------------------------------
globalMobilityV10Router.post('/mobility-v10/traffic', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const city = clean(req.body?.city, 80) || 'Addis Ababa';
  const corridor = clean(req.body?.corridor, 140);
  const causeSummary = clean(req.body?.causeSummary, 300);
  if (!corridor || !causeSummary) {
    res.status(400).json({ error: 'Corridor and cause summary are required.' });
    return;
  }
  const consent = Boolean(req.body?.locationConsentGranted);
  const rec: TrafficEventRecord = {
    id: makeId('trfe'),
    city,
    corridor,
    severity: (clean(req.body?.severity, 20) || 'moderate') as TrafficEventRecord['severity'],
    delayEstimateMin: req.body?.delayEstimateMin ? Math.max(0, Math.round(num(req.body.delayEstimateMin, 0))) : null,
    causeSummary,
    alternativeRouteNote: clean(req.body?.alternativeRouteNote, 240),
    sourceType: ADMIN_ROLES.has(req.user!.role) ? 'operator_submitted' : 'user_report_unverified',
    locationConsentGranted: consent,
    lat: consent && req.body?.lat !== undefined ? num(req.body.lat, undefined as unknown as number) : undefined,
    lng: consent && req.body?.lng !== undefined ? num(req.body.lng, undefined as unknown as number) : undefined,
    status: 'active',
    reportedByAccountId: req.user!.sub,
    reportedByName: req.user!.name || 'Reporter',
    reportedAt: nowIso(),
  };
  s.trafficEvents.unshift(rec);
  logMobility(s, req.user!.sub, req.user!.role, 'REPORT_TRAFFIC', 'traffic_event', rec.id, `${city} / ${corridor} (${rec.severity})`);
  writeDb(db);
  res.status(201).json({ trafficEvent: rec });
});

// ---------------------------------------------------------------------------
// MODULE 5: ROAD SAFETY & INCIDENTS
// ---------------------------------------------------------------------------
globalMobilityV10Router.post('/mobility-v10/incidents', authenticate, safetyLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const city = clean(req.body?.city, 80) || 'Addis Ababa';
  const corridorOrLocation = clean(req.body?.corridorOrLocation, 160);
  const description = clean(req.body?.description, 800);
  if (!corridorOrLocation || !description) {
    res.status(400).json({ error: 'Location and description are required.' });
    return;
  }
  const consent = Boolean(req.body?.locationConsentGranted);
  const evidenceNote = clean(req.body?.evidenceNote, 400);
  const ref = `INC-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const now = nowIso();
  const rec: RoadIncidentRecord = {
    id: makeId('rinc'),
    incidentRef: ref,
    city,
    corridorOrLocation,
    category: (clean(req.body?.category, 30) || 'hazard') as RoadIncidentRecord['category'],
    severity: (clean(req.body?.severity, 20) || 'moderate') as RoadIncidentRecord['severity'],
    description,
    evidenceNote,
    evidenceSha256: evidenceNote ? sha256Hex(`${ref}|${evidenceNote}|${now}`) : undefined,
    locationConsentGranted: consent,
    lat: consent && req.body?.lat !== undefined ? num(req.body.lat, undefined as unknown as number) : undefined,
    lng: consent && req.body?.lng !== undefined ? num(req.body.lng, undefined as unknown as number) : undefined,
    assignedInstitution: 'Pending Authorized Traffic/Safety Review (Does NOT replace 991/911 emergency dispatch)',
    status: 'REPORTED',
    reportedByAccountId: req.user!.sub,
    reportedAt: now,
    updatedAt: now,
  };
  s.roadIncidents.unshift(rec);
  logMobility(s, req.user!.sub, req.user!.role, 'REPORT_INCIDENT', 'road_incident', rec.id, `${ref} ${rec.category} @ ${city}`);
  writeDb(db);
  res.status(201).json({
    incident: rec,
    emergencyReminder: 'For active emergencies or injuries, contact official local emergency services immediately — ESN-X does not replace emergency dispatch.',
  });
});

// ---------------------------------------------------------------------------
// MODULE 6: SMART ROAD MAINTENANCE
// ---------------------------------------------------------------------------
globalMobilityV10Router.post('/mobility-v10/maintenance', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const city = clean(req.body?.city, 80) || 'Addis Ababa';
  const locationLabel = clean(req.body?.locationLabel, 160);
  const description = clean(req.body?.description, 600);
  if (!locationLabel || !description) {
    res.status(400).json({ error: 'Road location and description are required.' });
    return;
  }
  const consent = Boolean(req.body?.locationConsentGranted);
  const ref = `RDM-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const now = nowIso();
  const rec: RoadMaintenanceReport = {
    id: makeId('rmnt'),
    ticketRef: ref,
    city,
    locationLabel,
    issueType: (clean(req.body?.issueType, 30) || 'pothole') as RoadMaintenanceReport['issueType'],
    severity: (clean(req.body?.severity, 20) || 'medium') as RoadMaintenanceReport['severity'],
    description,
    locationConsentGranted: consent,
    lat: consent && req.body?.lat !== undefined ? num(req.body.lat, undefined as unknown as number) : undefined,
    lng: consent && req.body?.lng !== undefined ? num(req.body.lng, undefined as unknown as number) : undefined,
    assignedAgency: 'Pending Road Authority Assignment',
    repairStatus: 'REPORTED',
    reportedByAccountId: req.user!.sub,
    createdAt: now,
    updatedAt: now,
  };
  s.roadMaintenance.unshift(rec);
  logMobility(s, req.user!.sub, req.user!.role, 'REPORT_ROAD_MAINTENANCE', 'road_maintenance', rec.id, `${ref} ${rec.issueType} @ ${city}`);
  writeDb(db);
  res.status(201).json({ report: rec });
});

globalMobilityV10Router.patch('/mobility-v10/maintenance/:id/status', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Authorized road agency/admin role required.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  const r = s.roadMaintenance.find((x) => x.id === req.params.id || x.ticketRef === req.params.id);
  if (!r) {
    res.status(404).json({ error: 'Maintenance report not found.' });
    return;
  }
  const nextStatus = clean(req.body?.repairStatus, 20) as RoadMaintenanceReport['repairStatus'];
  if (['REPORTED', 'VERIFIED', 'ASSIGNED', 'IN REPAIR', 'COMPLETED', 'REJECTED'].includes(nextStatus)) {
    r.repairStatus = nextStatus;
  }
  if (typeof req.body?.assignedAgency === 'string' && req.body.assignedAgency.trim()) {
    r.assignedAgency = clean(req.body.assignedAgency, 120);
  }
  if (typeof req.body?.completionEvidenceNote === 'string') {
    r.completionEvidenceNote = clean(req.body.completionEvidenceNote, 400);
  }
  r.updatedAt = nowIso();
  logMobility(s, req.user!.sub, req.user!.role, 'UPDATE_ROAD_MAINTENANCE', 'road_maintenance', r.id, `${r.ticketRef} → ${r.repairStatus}`);
  writeDb(db);
  res.json({ report: r });
});

// ---------------------------------------------------------------------------
// MODULE 7: SMART PARKING
// ---------------------------------------------------------------------------
globalMobilityV10Router.post('/mobility-v10/parking/facilities', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Admin or authorized parking operator role required.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  const name = clean(req.body?.name, 120);
  const city = clean(req.body?.city, 80) || 'Addis Ababa';
  if (!name) {
    res.status(400).json({ error: 'Facility name is required.' });
    return;
  }
  const fac: ParkingFacilityRecord = {
    id: makeId('pfac'),
    name,
    city,
    district: clean(req.body?.district, 80),
    totalSpaces: Math.max(1, Math.round(num(req.body?.totalSpaces, 50))),
    verifiedAvailableSpaces: null,
    occupancySource: 'unavailable_no_sensor',
    ratePerHour: Math.max(0, num(req.body?.ratePerHour, 20)),
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    officialTariffVerified: Boolean(req.body?.officialTariffVerified),
    accessibleSpaces: Math.max(0, Math.round(num(req.body?.accessibleSpaces, 2))),
    active: true,
    createdAt: nowIso(),
  };
  s.parkingFacilities.unshift(fac);
  writeDb(db);
  res.status(201).json({ facility: fac });
});

globalMobilityV10Router.post('/mobility-v10/parking/sessions', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const fac = s.parkingFacilities.find((f) => f.id === req.body?.facilityId);
  if (!fac) {
    res.status(404).json({ error: 'Parking facility not found.' });
    return;
  }
  const durationHours = Math.max(0.5, Math.min(72, num(req.body?.durationHours, 1)));
  const totalFee = Math.round(durationHours * fac.ratePerHour * 100) / 100;
  const provider = clean(req.body?.paymentMethod, 30) || 'cash';
  const ref = `PRK-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const now = nowIso();
  const session: ParkingSessionRecord = {
    id: makeId('pses'),
    sessionRef: ref,
    facilityId: fac.id,
    facilityName: fac.name,
    userAccountId: req.user!.sub,
    vehiclePlateRef: clean(req.body?.vehiclePlateRef, 30) || 'N/A',
    durationHours,
    totalFee,
    currencyCode: fac.currencyCode,
    paymentStatus: provider === 'cash' ? 'cash_recorded' : 'pending_provider_confirmation',
    status: 'active',
    receiptSha256: sha256Hex(`${ref}|${fac.id}|${totalFee}|${now}`),
    startedAt: now,
  };
  s.parkingSessions.unshift(session);
  writeDb(db);
  res.status(201).json({ session });
});

// ---------------------------------------------------------------------------
// MODULE 8: FREIGHT & LOGISTICS
// ---------------------------------------------------------------------------
globalMobilityV10Router.get('/mobility-v10/freight', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const list = ADMIN_ROLES.has(req.user!.role)
    ? s.freightShipments
    : s.freightShipments.filter((f) => f.ownerAccountId === req.user!.sub);
  res.json({ shipments: list });
});

globalMobilityV10Router.post('/mobility-v10/freight', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const cargoSummary = clean(req.body?.cargoSummary, 200);
  const originCity = clean(req.body?.originCity, 80);
  const destinationCity = clean(req.body?.destinationCity, 80);
  if (!cargoSummary || !originCity || !destinationCity) {
    res.status(400).json({ error: 'Cargo summary, origin city, and destination city are required.' });
    return;
  }
  const quotedCharge = Math.max(0, num(req.body?.quotedCharge, 0));
  const additionalFees = Math.max(0, num(req.body?.additionalFees, 0));
  const ref = `FRT-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const now = nowIso();
  const rec: FreightShipmentRecord = {
    id: makeId('frt'),
    shipmentRef: ref,
    ownerAccountId: req.user!.sub,
    ownerName: req.user!.name || 'Cargo Owner',
    cargoSummary,
    originCity,
    destinationCity,
    weightKg: req.body?.weightKg ? Math.max(1, num(req.body.weightKg, 1)) : null,
    quotedCharge,
    additionalFees,
    totalEstimated: Math.round((quotedCharge + additionalFees) * 100) / 100,
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    carrierName: clean(req.body?.carrierName, 120) || 'Pending Verified Carrier',
    paymentStatus: 'quote_only_no_online_settlement',
    status: 'REQUESTED',
    createdAt: now,
    updatedAt: now,
  };
  s.freightShipments.unshift(rec);
  logMobility(s, req.user!.sub, req.user!.role, 'CREATE_FREIGHT', 'freight', rec.id, `${ref} ${originCity} → ${destinationCity}`);
  writeDb(db);
  res.status(201).json({ shipment: rec });
});

// ---------------------------------------------------------------------------
// MODULE 9: SCHOOL & ACCESSIBLE MOBILITY (STRICT CHILD PRIVACY!)
// ---------------------------------------------------------------------------
globalMobilityV10Router.get('/mobility-v10/school-mobility', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const list = ADMIN_ROLES.has(req.user!.role)
    ? s.schoolProfiles
    : s.schoolProfiles.filter((p) => p.guardianAccountId === req.user!.sub);
  res.json({ profiles: list });
});

globalMobilityV10Router.post('/mobility-v10/school-mobility', authenticate, writeLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureState(db);
  const schoolName = clean(req.body?.schoolName, 140);
  if (!schoolName) {
    res.status(400).json({ error: 'School name is required.' });
    return;
  }
  const maskedRef = `STU-MASK-${sha256Hex(`${req.user!.sub}|${Date.now()}`).slice(0, 6).toUpperCase()}`;
  const rec: SchoolMobilityProfile = {
    id: makeId('smob'),
    maskedStudentRef: maskedRef,
    guardianAccountId: req.user!.sub,
    schoolName,
    providerName: clean(req.body?.providerName, 120) || 'Pending Verified School Operator',
    accessibilityNeeds: clean(req.body?.accessibilityNeeds, 240) || 'None specified',
    parentNotificationsApproved: Boolean(req.body?.parentNotificationsApproved),
    publicLocationDisabled: true, // HARD PRIVACY INVARIANT: never expose children's live locations publicly!
    active: true,
    createdAt: nowIso(),
  };
  s.schoolProfiles.unshift(rec);
  logMobility(s, req.user!.sub, req.user!.role, 'CREATE_SCHOOL_MOBILITY', 'school_mobility', rec.id, `Created masked child mobility profile ${maskedRef}`);
  writeDb(db);
  res.status(201).json({ profile: rec });
});

// ---------------------------------------------------------------------------
// MODULE 2: VEHICLE MAINTENANCE LOGS
// ---------------------------------------------------------------------------
globalMobilityV10Router.post('/mobility-v10/fleet-maintenance', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Admin or authorized fleet operator role required.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  const vehicleCode = clean(req.body?.vehicleCode, 40);
  const serviceType = clean(req.body?.serviceType, 80);
  if (!vehicleCode || !serviceType) {
    res.status(400).json({ error: 'Vehicle code and service type are required.' });
    return;
  }
  const log: VehicleMaintenanceLog = {
    id: makeId('vmlog'),
    vehicleCode,
    serviceType,
    description: clean(req.body?.description, 400),
    odometerKm: req.body?.odometerKm ? Math.max(0, num(req.body.odometerKm, 0)) : null,
    costAmount: Math.max(0, num(req.body?.costAmount, 0)),
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    nextDueDate: clean(req.body?.nextDueDate, 20) || undefined,
    recordedByAccountId: req.user!.sub,
    serviceDate: clean(req.body?.serviceDate, 20) || nowIso().slice(0, 10),
    createdAt: nowIso(),
  };
  s.maintenanceLogs.unshift(log);
  writeDb(db);
  res.status(201).json({ log });
});

// ---------------------------------------------------------------------------
// MODULE 13: NATIONAL CONTROL DASHBOARD (RBAC)
// ---------------------------------------------------------------------------
globalMobilityV10Router.get('/mobility-v10/admin/dashboard', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Administrator role required.' });
    return;
  }
  const db = readDb();
  const s = ensureState(db);
  appendAudit(db, req.user!.name || 'Admin', req.user!.role as Parameters<typeof appendAudit>[2], 'Viewed Mobility v10 National Control Dashboard', 'System');
  writeDb(db);
  res.json({
    intelligence: buildTransportIntelligenceSnapshot(db),
    maintenanceLogs: s.maintenanceLogs.slice(0, 40),
    auditLogs: s.auditLogs.slice(0, 60),
    schoolProfilesCount: s.schoolProfiles.length,
  });
});

// ---------------------------------------------------------------------------
// MODULE 17: 5-CATEGORY HONEST IMPLEMENTATION REPORT
// ---------------------------------------------------------------------------
globalMobilityV10Router.get('/mobility-v10/implementation-report', (_req, res) => {
  const dbStatus = getDatabasePersistenceStatus();
  res.json({
    version: 'ESN-X v10.0 — Global Smart Mobility & Transport Intelligence Ecosystem',
    storageMode: dbStatus.storageMode,
    postgresConfigured: dbStatus.postgresConfigured,
    categories: [
      {
        category: '1. Implemented and Tested',
        items: [
          'Universal Transport Discovery, 20 modes & Auto Fare Engine (linked to Ethio Smart Transit X v6/v7)',
          'Traffic event & congestion reporting (consent-based location, zero fake live feeds)',
          'Road safety incident reporting with SHA-256 evidence note & hotspot detection',
          'Smart road maintenance ticket & agency assignment workflow',
          'Parking facility registry & transparent session receipt builder',
          'Freight & logistics request tracker with transparent quote breakdown',
          'School & accessible mobility profiles with strict masked child privacy',
          'Fleet maintenance log registry & AI Transport Intelligence Brain over real DB records',
          'Migration 006 PostgreSQL schema + offline caching + RBAC audit logs',
        ],
      },
      {
        category: '2. Requires Hardware',
        items: [
          'Automated parking bay occupancy IoT sensors (facilities currently show unavailable_no_sensor)',
          'Dedicated onboard vehicle GPS trackers / telematics units',
          'NFC smart-card readers for bus/rail tap-in boarding',
        ],
      },
      {
        category: '3. Requires Operator Data',
        items: [
          'Live GTFS-RT bus, light-rail, and train schedules & vehicle positions',
          'Verified carrier capacity & dynamic freight pricing catalogs',
          'Historical operator delay and on-time performance logs',
        ],
      },
      {
        category: '4. Requires Government Authorization',
        items: [
          'Official municipal traffic camera/signal feeds & road authority work-order APIs',
          'Officially gazetted national/city fare & parking tariff API feeds',
          'Live Telebirr/bank payment webhooks & emergency CAD dispatch integration',
        ],
      },
      {
        category: '5. Not Yet Available',
        items: [
          'Automated satellite/computer-vision road-surface pothole detection',
          'Cross-border international rail/aviation GDS booking connections',
          'Real-time predictive AI traffic forecasting (requires historical verified sensor streams)',
        ],
      },
    ],
  });
});
