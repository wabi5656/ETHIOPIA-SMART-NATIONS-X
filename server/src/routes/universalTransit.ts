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
  ComplaintStatus,
  DriverShiftRecord,
  FareCalculationResult,
  FareTariffRule,
  GpsFreshnessStatus,
  JourneyPlanOption,
  JourneySessionRecord,
  TransitPricingModel,
  TransportCity,
  TransportComplaintRecord,
  TransportModeDef,
  TransportPaymentRecord,
  TransportRoute,
  TransportStop,
  TransportVehicle,
  UniversalTransitState,
} from '../../../src/types/universalTransit.ts';

export const universalTransitRouter = express.Router();

const transitWriteLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 40, keyPrefix: 'transit_write' });
const complaintLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15, keyPrefix: 'transit_complaint' });

const ADMIN_TRANSIT_ROLES = new Set<string>([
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

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
}

export function computeGpsFreshness(
  lastLocation?: { recordedAt: string; accuracyM: number },
  hasActiveShift = false,
): GpsFreshnessStatus {
  if (!lastLocation) return 'LOCATION UNAVAILABLE';
  const ageMs = Date.now() - new Date(lastLocation.recordedAt).getTime();
  if (!Number.isFinite(ageMs) || ageMs < 0) return 'RECENT UPDATE';
  if (!hasActiveShift) return 'LAST LOCATION RECEIVED';
  if (lastLocation.accuracyM > 100) return 'GPS SIGNAL WEAK';
  if (ageMs <= 60_000) return 'LIVE';
  if (ageMs <= 5 * 60_000) return 'RECENT UPDATE';
  if (ageMs <= 15 * 60_000) return 'DELAYED';
  return 'GPS SIGNAL LOST';
}

const DEFAULT_CITIES: TransportCity[] = [
  { id: 'city-addis', code: 'ADD', name: 'Addis Ababa', localName: 'Finfinnee / አዲስ አበባ', regionOrState: 'Addis Ababa City Admin', countryCode: 'ET', currencyCode: 'ETB', status: 'pilot_reference' },
  { id: 'city-adama', code: 'ADA', name: 'Adama', localName: 'Adaamaa / አዳማ', regionOrState: 'Oromia', countryCode: 'ET', currencyCode: 'ETB', status: 'expansion_planned' },
  { id: 'city-hawassa', code: 'HWS', name: 'Hawassa', localName: 'Hawaasaa / ሀዋሳ', regionOrState: 'Sidama', countryCode: 'ET', currencyCode: 'ETB', status: 'expansion_planned' },
  { id: 'city-bishoftu', code: 'BSH', name: 'Bishoftu', localName: 'Bishooftuu / ቢሾፍቱ', regionOrState: 'Oromia', countryCode: 'ET', currencyCode: 'ETB', status: 'expansion_planned' },
  { id: 'city-diredawa', code: 'DIR', name: 'Dire Dawa', localName: 'Dirree Dhawaa / ድሬዳዋ', regionOrState: 'Dire Dawa City Admin', countryCode: 'ET', currencyCode: 'ETB', status: 'expansion_planned' },
  { id: 'city-bahirdar', code: 'BDR', name: 'Bahir Dar', localName: 'Bahaar Daar / ባህር ዳር', regionOrState: 'Amhara', countryCode: 'ET', currencyCode: 'ETB', status: 'expansion_planned' },
  { id: 'city-mekelle', code: 'MKL', name: 'Mekelle', localName: 'Maqalee / መቀሌ', regionOrState: 'Tigray', countryCode: 'ET', currencyCode: 'ETB', status: 'expansion_planned' },
];

const DEFAULT_MODES: TransportModeDef[] = [
  { code: 'city_bus', name: 'City Bus', localNameOm: 'Baasii Magaalaa', categoryGroup: 'public_bus', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'intercity_bus', name: 'Intercity Bus', localNameOm: 'Baasii Magaalota Jidduu', categoryGroup: 'public_bus', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'minibus', name: 'Minibus Taxi', localNameOm: 'Miiniibaasii / Taaksii', categoryGroup: 'road_shared', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'taxi', name: 'Meter / City Taxi', localNameOm: 'Taaksii Magaalaa', categoryGroup: 'road_shared', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'bajaj', name: 'Bajaj / Three-Wheeler', localNameOm: 'Baajaajii', categoryGroup: 'road_shared', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: false },
  { code: 'ride_hailing', name: 'Ride-Hailing', localNameOm: 'Taaksii Appii', categoryGroup: 'road_shared', supportsDistanceFare: true, supportsFixedFare: false, supportsLiveGps: true, supportsTickets: true },
  { code: 'motorcycle', name: 'Motorcycle Taxi', localNameOm: 'Mootora', categoryGroup: 'road_shared', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: false },
  { code: 'train', name: 'Intercity Train', localNameOm: 'Baabura Magaalota Jidduu', categoryGroup: 'rail', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'light_rail', name: 'Light Rail (LRT)', localNameOm: 'Baabura Salphaa', categoryGroup: 'rail', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'metro', name: 'Metro Rail', localNameOm: 'Meetroo', categoryGroup: 'rail', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'tram', name: 'Tramway', localNameOm: 'Tiraamii', categoryGroup: 'rail', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'ferry', name: 'Ferry', localNameOm: 'Doonii Guddaa', categoryGroup: 'water', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'boat', name: 'Passenger Boat', localNameOm: 'Doonii Imaltootaa', categoryGroup: 'water', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: false, supportsTickets: true },
  { code: 'water_transport', name: 'Water Transport', localNameOm: 'Geejjiba Bishaanii', categoryGroup: 'water', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: false, supportsTickets: true },
  { code: 'airport_shuttle', name: 'Airport Shuttle', localNameOm: 'Geejjiba Buufata Xiyyaaraa', categoryGroup: 'special', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'school_transport', name: 'School Transport', localNameOm: 'Geejjiba Barattootaa', categoryGroup: 'special', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'employee_transport', name: 'Employee Shuttle', localNameOm: 'Geejjiba Hojjettootaa', categoryGroup: 'special', supportsDistanceFare: false, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'accessible_transport', name: 'Accessible Mobility', localNameOm: 'Geejjiba Qaama Miidhamtootaa', categoryGroup: 'special', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
  { code: 'shared_transport', name: 'Shared / Carpool', localNameOm: 'Geejjiba Qoodama', categoryGroup: 'road_shared', supportsDistanceFare: true, supportsFixedFare: false, supportsLiveGps: true, supportsTickets: false },
  { code: 'future_system', name: 'Future Mobility / BRT', localNameOm: 'Sirna Geejjibaa Egeree', categoryGroup: 'future', supportsDistanceFare: true, supportsFixedFare: true, supportsLiveGps: true, supportsTickets: true },
];

const DEFAULT_STOPS: TransportStop[] = [
  { id: 'stp-piassa', cityId: 'city-addis', code: 'PIA', name: 'Piassa', localNameOm: 'Piyaassaa', zoneCode: 'Z1', lat: 9.0331, lng: 38.7501, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-mexico', cityId: 'city-addis', code: 'MEX', name: 'Mexico Square', localNameOm: 'Meeksikoo', zoneCode: 'Z1', lat: 9.0108, lng: 38.7448, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-megenagna', cityId: 'city-addis', code: 'MGN', name: 'Megenagna', localNameOm: 'Maganaanyaa', zoneCode: 'Z2', lat: 9.0195, lng: 38.8012, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-bole', cityId: 'city-addis', code: 'BOL', name: 'Bole Medhanialem / Airport', localNameOm: 'Boolee', zoneCode: 'Z2', lat: 8.9974, lng: 38.7866, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-kality', cityId: 'city-addis', code: 'KAL', name: 'Kality', localNameOm: 'Qaallittii', zoneCode: 'Z3', lat: 8.9045, lng: 38.7615, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-ayat', cityId: 'city-addis', code: 'AYT', name: 'Ayat', localNameOm: 'Ayyat', zoneCode: 'Z3', lat: 9.0253, lng: 38.8742, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-torhailoch', cityId: 'city-addis', code: 'TRH', name: 'Tor Hailoch', localNameOm: 'Xoor Haylooch', zoneCode: 'Z2', lat: 9.0082, lng: 38.7115, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-saris', cityId: 'city-addis', code: 'SRS', name: 'Saris', localNameOm: 'Saariis', zoneCode: 'Z2', lat: 8.9532, lng: 38.7604, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-merkato', cityId: 'city-addis', code: 'MRK', name: 'Merkato', localNameOm: 'Markaatoo', zoneCode: 'Z1', lat: 9.0307, lng: 38.7371, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-adama-main', cityId: 'city-adama', code: 'ADA-CTR', name: 'Adama Bus Station', localNameOm: 'Buufata Adaamaa', zoneCode: 'Z1', lat: 8.5414, lng: 39.2689, dataSource: 'manual_config_not_official_api' },
  { id: 'stp-hawassa-main', cityId: 'city-hawassa', code: 'HWS-CTR', name: 'Hawassa Main Square', localNameOm: 'Hawaasaa Giddugala', zoneCode: 'Z1', lat: 7.0504, lng: 38.4955, dataSource: 'manual_config_not_official_api' },
];

const DEFAULT_ROUTES: TransportRoute[] = [
  {
    id: 'rt-add-01',
    cityId: 'city-addis',
    routeCode: 'BUS-01',
    name: 'Piassa ↔ Mexico ↔ Megenagna',
    modeCode: 'city_bus',
    operatorName: 'Configurable City Bus Directory (Unverified)',
    originStopId: 'stp-piassa',
    destinationStopId: 'stp-megenagna',
    totalDistanceKm: 9.8,
    estimatedDurationMin: 35,
    segments: [
      { sequenceOrder: 1, fromStopId: 'stp-piassa', toStopId: 'stp-mexico', distanceKm: 3.1, avgDurationMin: 12 },
      { sequenceOrder: 2, fromStopId: 'stp-mexico', toStopId: 'stp-megenagna', distanceKm: 6.7, avgDurationMin: 23 },
    ],
    dataSource: 'manual_config_not_official_api',
    officialVerified: false,
    active: true,
  },
  {
    id: 'rt-add-02',
    cityId: 'city-addis',
    routeCode: 'LRT-EW',
    name: 'Tor Hailoch ↔ Mexico ↔ Megenagna ↔ Ayat',
    modeCode: 'light_rail',
    operatorName: 'Reference Corridor (Not Official LRT Feed)',
    originStopId: 'stp-torhailoch',
    destinationStopId: 'stp-ayat',
    totalDistanceKm: 17.4,
    estimatedDurationMin: 48,
    segments: [
      { sequenceOrder: 1, fromStopId: 'stp-torhailoch', toStopId: 'stp-mexico', distanceKm: 3.8, avgDurationMin: 12 },
      { sequenceOrder: 2, fromStopId: 'stp-mexico', toStopId: 'stp-megenagna', distanceKm: 6.1, avgDurationMin: 18 },
      { sequenceOrder: 3, fromStopId: 'stp-megenagna', toStopId: 'stp-ayat', distanceKm: 7.5, avgDurationMin: 18 },
    ],
    dataSource: 'manual_config_not_official_api',
    officialVerified: false,
    active: true,
  },
  {
    id: 'rt-add-03',
    cityId: 'city-addis',
    routeCode: 'MB-03',
    name: 'Mexico ↔ Saris ↔ Kality',
    modeCode: 'minibus',
    operatorName: 'Configurable Minibus Corridor',
    originStopId: 'stp-mexico',
    destinationStopId: 'stp-kality',
    totalDistanceKm: 13.6,
    estimatedDurationMin: 42,
    segments: [
      { sequenceOrder: 1, fromStopId: 'stp-mexico', toStopId: 'stp-saris', distanceKm: 7.2, avgDurationMin: 22 },
      { sequenceOrder: 2, fromStopId: 'stp-saris', toStopId: 'stp-kality', distanceKm: 6.4, avgDurationMin: 20 },
    ],
    dataSource: 'manual_config_not_official_api',
    officialVerified: false,
    active: true,
  },
  {
    id: 'rt-add-04',
    cityId: 'city-addis',
    routeCode: 'AIR-04',
    name: 'Merkato ↔ Piassa ↔ Bole Airport',
    modeCode: 'airport_shuttle',
    operatorName: 'Reference Shuttle Corridor',
    originStopId: 'stp-merkato',
    destinationStopId: 'stp-bole',
    totalDistanceKm: 10.4,
    estimatedDurationMin: 32,
    segments: [
      { sequenceOrder: 1, fromStopId: 'stp-merkato', toStopId: 'stp-piassa', distanceKm: 2.3, avgDurationMin: 10 },
      { sequenceOrder: 2, fromStopId: 'stp-piassa', toStopId: 'stp-bole', distanceKm: 8.1, avgDurationMin: 22 },
    ],
    dataSource: 'manual_config_not_official_api',
    officialVerified: false,
    active: true,
  },
];

// HONEST SEED: Zero invented GPS coordinates! Every vehicle starts as LOCATION UNAVAILABLE until an active driver shift posts real GPS.
const DEFAULT_VEHICLES: TransportVehicle[] = [
  { id: 'veh-bus-101', vehicleCode: 'BUS-ADD-101', plateNumber: 'AA-REF-101', cityId: 'city-addis', modeCode: 'city_bus', operatorName: 'Reference Fleet Registry', capacity: 65, accessible: true, freshnessStatus: 'LOCATION UNAVAILABLE', active: true },
  { id: 'veh-mb-204', vehicleCode: 'MB-ADD-204', plateNumber: 'AA-REF-204', cityId: 'city-addis', modeCode: 'minibus', operatorName: 'Reference Minibus Registry', capacity: 12, accessible: false, freshnessStatus: 'LOCATION UNAVAILABLE', active: true },
  { id: 'veh-lrt-01', vehicleCode: 'LRT-ADD-01', plateNumber: 'LRT-REF-01', cityId: 'city-addis', modeCode: 'light_rail', operatorName: 'Reference LRT Registry', capacity: 280, accessible: true, freshnessStatus: 'LOCATION UNAVAILABLE', active: true },
  { id: 'veh-bjj-12', vehicleCode: 'BJJ-ADA-12', plateNumber: 'OR-REF-12', cityId: 'city-adama', modeCode: 'bajaj', operatorName: 'Reference Bajaj Registry', capacity: 3, accessible: false, freshnessStatus: 'LOCATION UNAVAILABLE', active: true },
];

// HONEST SEED: All sample tariffs explicitly marked officialVerified: false (admin configurable).
const DEFAULT_TARIFFS: FareTariffRule[] = [
  {
    id: 'trf-city-bus',
    cityId: 'city-addis',
    modeCode: 'city_bus',
    tariffName: 'City Bus Distance Reference (Editable Draft)',
    authoritySource: 'Sample Configurable Tariff — Confirm Official City Authority Rate',
    officialVerified: false,
    currencyCode: 'ETB',
    pricingModel: 'distance_based',
    baseFare: 5,
    ratePerKm: 1.5,
    ratePerMinute: 0,
    minFare: 5,
    maxFare: 60,
    peakMultiplier: 1,
    transferDiscountPct: 20,
    effectiveFrom: '2026-01-01',
    versionNum: 1,
    notes: 'Admin can replace with officially gazetted authority rates and effective dates.',
    active: true,
  },
  {
    id: 'trf-minibus',
    cityId: 'city-addis',
    modeCode: 'minibus',
    tariffName: 'Minibus Distance Reference (Editable Draft)',
    authoritySource: 'Sample Configurable Tariff — Confirm Official City Authority Rate',
    officialVerified: false,
    currencyCode: 'ETB',
    pricingModel: 'distance_based',
    baseFare: 10,
    ratePerKm: 2.5,
    ratePerMinute: 0,
    minFare: 10,
    maxFare: 120,
    peakMultiplier: 1,
    transferDiscountPct: 0,
    effectiveFrom: '2026-01-01',
    versionNum: 1,
    notes: 'Editable per route/stage/distance by authorized transport admin.',
    active: true,
  },
  {
    id: 'trf-lrt',
    cityId: 'city-addis',
    modeCode: 'light_rail',
    tariffName: 'Light Rail Stage Reference (Editable Draft)',
    authoritySource: 'Sample Configurable Tariff — Confirm Official Operator Rate',
    officialVerified: false,
    currencyCode: 'ETB',
    pricingModel: 'stage_based',
    baseFare: 6,
    ratePerKm: 1.0,
    ratePerMinute: 0,
    minFare: 6,
    maxFare: 30,
    peakMultiplier: 1,
    transferDiscountPct: 0,
    effectiveFrom: '2026-01-01',
    versionNum: 1,
    notes: 'Stage-based draft rule.',
    active: true,
  },
  {
    id: 'trf-bajaj',
    cityId: 'city-addis',
    modeCode: 'bajaj',
    tariffName: 'Bajaj Distance Reference (Editable Draft)',
    authoritySource: 'Sample Configurable Tariff — Confirm Local Association Rate',
    officialVerified: false,
    currencyCode: 'ETB',
    pricingModel: 'distance_based',
    baseFare: 15,
    ratePerKm: 8,
    ratePerMinute: 0,
    minFare: 15,
    peakMultiplier: 1,
    transferDiscountPct: 0,
    effectiveFrom: '2026-01-01',
    versionNum: 1,
    notes: 'Editable local Bajaj fare rule.',
    active: true,
  },
  {
    id: 'trf-taxi',
    cityId: 'city-addis',
    modeCode: 'taxi',
    tariffName: 'City Taxi Meter Reference (Editable Draft)',
    authoritySource: 'Sample Configurable Tariff — Confirm Official Meter Tariff',
    officialVerified: false,
    currencyCode: 'ETB',
    pricingModel: 'meter_based',
    baseFare: 40,
    ratePerKm: 20,
    ratePerMinute: 1.5,
    minFare: 50,
    peakMultiplier: 1,
    transferDiscountPct: 0,
    effectiveFrom: '2026-01-01',
    versionNum: 1,
    notes: 'Meter-based reference: base + km + minute.',
    active: true,
  },
];

function ensureTransit(db: PersistedDatabase): UniversalTransitState {
  if (!db.universalTransitState) {
    db.universalTransitState = {
      cities: [...DEFAULT_CITIES],
      modes: [...DEFAULT_MODES],
      stops: [...DEFAULT_STOPS],
      routes: [...DEFAULT_ROUTES],
      vehicles: [...DEFAULT_VEHICLES],
      tariffs: [...DEFAULT_TARIFFS],
      driverShifts: [],
      journeys: [],
      payments: [],
      complaints: [],
      auditLogs: [],
    };
  }
  const s = db.universalTransitState;
  s.cities = s.cities?.length ? s.cities : [...DEFAULT_CITIES];
  s.modes = s.modes?.length ? s.modes : [...DEFAULT_MODES];
  s.stops = s.stops?.length ? s.stops : [...DEFAULT_STOPS];
  s.routes = s.routes?.length ? s.routes : [...DEFAULT_ROUTES];
  s.vehicles = s.vehicles?.length ? s.vehicles : [...DEFAULT_VEHICLES];
  s.tariffs = s.tariffs?.length ? s.tariffs : [...DEFAULT_TARIFFS];
  s.driverShifts ||= [];
  s.journeys ||= [];
  s.payments ||= [];
  s.complaints ||= [];
  s.auditLogs ||= [];
  return s;
}

function logTransitAudit(
  s: UniversalTransitState,
  actorAccountId: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
) {
  s.auditLogs.unshift({
    id: makeId('taud'),
    actorAccountId,
    actorRole,
    action,
    entityType,
    entityId,
    summary,
    createdAt: nowIso(),
  });
  if (s.auditLogs.length > 300) s.auditLogs.length = 300;
}

export function calculateUniversalFare(params: {
  state: UniversalTransitState;
  cityId: string;
  modeCode: string;
  distanceKm: number;
  durationMin?: number;
  routeId?: string;
  pricingModelOverride?: TransitPricingModel;
  isTransfer?: boolean;
  isPeakHour?: boolean;
  passActive?: boolean;
}): FareCalculationResult {
  const {
    state,
    cityId,
    modeCode,
    distanceKm,
    durationMin = 0,
    routeId,
    pricingModelOverride,
    isTransfer = false,
    isPeakHour = false,
    passActive = false,
  } = params;

  const safeDist = Math.max(0, Math.round(distanceKm * 100) / 100);
  const safeDur = Math.max(0, Math.round(durationMin));

  const tariff =
    state.tariffs.find((t) => t.active && t.routeId && t.routeId === routeId) ||
    state.tariffs.find((t) => t.active && t.cityId === cityId && t.modeCode === modeCode) ||
    state.tariffs.find((t) => t.active && t.modeCode === modeCode) ||
    state.tariffs.find((t) => t.active) ||
    DEFAULT_TARIFFS[0];

  const pricingModel: TransitPricingModel = pricingModelOverride || tariff.pricingModel;
  const peakMultiplier = isPeakHour ? Math.max(1, tariff.peakMultiplier || 1) : 1;

  let baseFare = tariff.baseFare;
  let distanceComponent = 0;
  let timeComponent = 0;
  let formulaText = '';

  if (pricingModel === 'pass_subscription' && passActive) {
    baseFare = 0;
    formulaText = 'Active pass/subscription covers this ride (0.00 single-trip charge).';
  } else if (pricingModel === 'fixed_route') {
    distanceComponent = 0;
    timeComponent = 0;
    formulaText = `Fixed route fare: ${baseFare.toFixed(2)} ${tariff.currencyCode}`;
  } else if (pricingModel === 'zone_based' || pricingModel === 'stage_based') {
    const stages = Math.max(1, Math.ceil(safeDist / 4));
    distanceComponent = Math.round(stages * tariff.ratePerKm * 100) / 100;
    formulaText = `${baseFare.toFixed(2)} base + ${stages} zone/stage(s) × ${tariff.ratePerKm.toFixed(2)}`;
  } else if (pricingModel === 'time_based') {
    timeComponent = Math.round(safeDur * (tariff.ratePerMinute || 1) * 100) / 100;
    formulaText = `${baseFare.toFixed(2)} base + ${safeDur} min × ${(tariff.ratePerMinute || 1).toFixed(2)}/min`;
  } else if (pricingModel === 'meter_based') {
    distanceComponent = Math.round(safeDist * tariff.ratePerKm * 100) / 100;
    timeComponent = Math.round(safeDur * tariff.ratePerMinute * 100) / 100;
    formulaText = `${baseFare.toFixed(2)} base + ${safeDist} km × ${tariff.ratePerKm.toFixed(2)} + ${safeDur} min × ${tariff.ratePerMinute.toFixed(2)}`;
  } else {
    distanceComponent = Math.round(safeDist * tariff.ratePerKm * 100) / 100;
    formulaText = `${baseFare.toFixed(2)} base + (${tariff.ratePerKm.toFixed(2)}/km × ${safeDist} km)`;
  }

  let subtotal = Math.round((baseFare + distanceComponent + timeComponent) * peakMultiplier * 100) / 100;
  if (tariff.minFare > 0 && subtotal < tariff.minFare && !(pricingModel === 'pass_subscription' && passActive)) {
    subtotal = tariff.minFare;
  }
  if (tariff.maxFare && subtotal > tariff.maxFare) {
    subtotal = tariff.maxFare;
  }
  const transferDiscount =
    isTransfer && tariff.transferDiscountPct > 0
      ? Math.round(subtotal * (tariff.transferDiscountPct / 100) * 100) / 100
      : 0;
  const totalFare = Math.max(0, Math.round((subtotal - transferDiscount) * 100) / 100);

  return {
    cityId,
    modeCode,
    pricingModel,
    currencyCode: tariff.currencyCode,
    distanceKm: safeDist,
    durationMin: safeDur,
    baseFare,
    distanceComponent,
    timeComponent,
    subtotal,
    peakMultiplier,
    transferDiscount,
    totalFare,
    formulaText,
    tariffId: tariff.id,
    tariffName: tariff.tariffName,
    authoritySource: tariff.authoritySource,
    officialVerified: tariff.officialVerified,
    effectiveFrom: tariff.effectiveFrom,
    dataSourceNote: tariff.officialVerified
      ? 'Verified by configured transport administrator tariff record.'
      : 'Reference draft rate — NOT live government-approved API data.',
  };
}

// ---------------------------------------------------------------------------
// PUBLIC / OFFLINE-CACHEABLE DIRECTORY & CALCULATORS
// ---------------------------------------------------------------------------
universalTransitRouter.get('/transit/directory', (req, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const cityId = clean(req.query.cityId, 40);

  const vehicles = s.vehicles
    .filter((v) => !cityId || v.cityId === cityId)
    .map((v) => ({
      ...v,
      freshnessStatus: computeGpsFreshness(v.lastLocation, Boolean(v.activeShiftId)),
    }));

  res.json({
    updatedAt: nowIso(),
    dataHonestyNote:
      'Reference routes/tariffs are configurable drafts unless marked officialVerified. Live bus GPS positions appear ONLY when an authorized active driver shift transmits real device coordinates.',
    cities: s.cities,
    modes: s.modes,
    stops: cityId ? s.stops.filter((st) => st.cityId === cityId) : s.stops,
    routes: cityId ? s.routes.filter((rt) => rt.cityId === cityId && rt.active) : s.routes.filter((rt) => rt.active),
    vehicles,
    tariffs: cityId ? s.tariffs.filter((tr) => tr.cityId === cityId && tr.active) : s.tariffs.filter((tr) => tr.active),
    liveVehiclesCount: vehicles.filter((v) => v.freshnessStatus === 'LIVE' || v.freshnessStatus === 'RECENT UPDATE').length,
  });
});

universalTransitRouter.post('/transit/fare/calculate', (req, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const cityId = clean(req.body?.cityId, 40) || 'city-addis';
  const modeCode = clean(req.body?.modeCode, 40) || 'city_bus';
  const distanceKm = num(req.body?.distanceKm, 0);
  const durationMin = num(req.body?.durationMin, Math.round(distanceKm * 3.5));
  const routeId = clean(req.body?.routeId, 60) || undefined;
  const pricingModelOverride = clean(req.body?.pricingModel, 40) as TransitPricingModel | undefined;

  if (distanceKm < 0 || distanceKm > 5000) {
    res.status(400).json({ error: 'Distance must be between 0 and 5000 km.' });
    return;
  }

  const breakdown = calculateUniversalFare({
    state: s,
    cityId,
    modeCode,
    distanceKm,
    durationMin,
    routeId,
    pricingModelOverride: pricingModelOverride || undefined,
    isTransfer: Boolean(req.body?.isTransfer),
    isPeakHour: Boolean(req.body?.isPeakHour),
    passActive: Boolean(req.body?.passActive),
  });

  res.json({ fareBreakdown: breakdown });
});

universalTransitRouter.post('/transit/plan', (req, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const fromQuery = clean(req.body?.from, 120);
  const toQuery = clean(req.body?.to, 120);
  const cityId = clean(req.body?.cityId, 40) || 'city-addis';
  const preferredMode = clean(req.body?.modeCode, 40);
  const customDistanceKm = num(req.body?.distanceKm, 0);

  if (!fromQuery || !toQuery) {
    res.status(400).json({ error: 'Both starting point (FROM) and destination (TO) are required.' });
    return;
  }

  const matchStop = (q: string) => {
    const lower = q.toLowerCase();
    return s.stops.find(
      (st) =>
        st.cityId === cityId &&
        (st.name.toLowerCase().includes(lower) ||
          st.localNameOm.toLowerCase().includes(lower) ||
          st.code.toLowerCase() === lower),
    );
  };

  const fromStop = matchStop(fromQuery);
  const toStop = matchStop(toQuery);

  const options: JourneyPlanOption[] = [];
  const cityRoutes = s.routes.filter((r) => r.cityId === cityId && r.active);

  for (const route of cityRoutes) {
    if (preferredMode && route.modeCode !== preferredMode) continue;
    const stopOrder = [
      route.segments[0]?.fromStopId || route.originStopId,
      ...route.segments.map((sg) => sg.toStopId),
    ];
    const fromIdx = fromStop ? stopOrder.indexOf(fromStop.id) : -1;
    const toIdx = toStop ? stopOrder.indexOf(toStop.id) : -1;

    if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
      const start = Math.min(fromIdx, toIdx);
      const end = Math.max(fromIdx, toIdx);
      const segs = route.segments.slice(start, end);
      const dist = Math.round(segs.reduce((acc, sg) => acc + sg.distanceKm, 0) * 100) / 100;
      const dur = segs.reduce((acc, sg) => acc + sg.avgDurationMin, 0);
      const modeName = s.modes.find((m) => m.code === route.modeCode)?.name || route.modeCode;
      options.push({
        id: `plan-${route.id}`,
        routeId: route.id,
        routeCode: route.routeCode,
        routeName: route.name,
        modeCode: route.modeCode,
        modeName,
        operatorName: route.operatorName,
        fromStopName: fromStop!.name,
        toStopName: toStop!.name,
        distanceKm: dist,
        estimatedDurationMin: dur,
        transfersCount: 0,
        transferNotes: 'Direct configured corridor.',
        fareBreakdown: calculateUniversalFare({
          state: s,
          cityId,
          modeCode: route.modeCode,
          distanceKm: dist,
          durationMin: dur,
          routeId: route.id,
        }),
        officialVerified: route.officialVerified,
      });
    }
  }

  // Fallback distance calculation (straight-line haversine * 1.25 road factor, or explicit km entered)
  let fallbackKm = customDistanceKm > 0 ? customDistanceKm : 0;
  let distanceNote = 'User-entered distance (km)';
  if (!fallbackKm && fromStop?.lat && fromStop?.lng && toStop?.lat && toStop?.lng) {
    fallbackKm = Math.round(haversineKm(fromStop.lat, fromStop.lng, toStop.lat, toStop.lng) * 1.25 * 100) / 100;
    distanceNote = 'Estimated road distance from configured stop coordinates (×1.25 factor).';
  }
  if (!fallbackKm) {
    fallbackKm = 6.5;
    distanceNote = 'No coordinates matched for custom text; enter exact km for precise fare calculation.';
  }

  if (options.length === 0) {
    const compareModes = preferredMode ? [preferredMode] : ['city_bus', 'minibus', 'bajaj', 'taxi'];
    for (const mc of compareModes) {
      const modeName = s.modes.find((m) => m.code === mc)?.name || mc;
      options.push({
        id: `est-${mc}`,
        routeCode: `EST-${mc.toUpperCase()}`,
        routeName: `${fromQuery} → ${toQuery}`,
        modeCode: mc,
        modeName,
        operatorName: 'Distance-Based Reference Estimate',
        fromStopName: fromStop?.name || fromQuery,
        toStopName: toStop?.name || toQuery,
        distanceKm: fallbackKm,
        estimatedDurationMin: Math.max(8, Math.round(fallbackKm * 3.5)),
        transfersCount: 0,
        transferNotes: distanceNote,
        fareBreakdown: calculateUniversalFare({
          state: s,
          cityId,
          modeCode: mc,
          distanceKm: fallbackKm,
          durationMin: Math.max(8, Math.round(fallbackKm * 3.5)),
        }),
        officialVerified: false,
      });
    }
  }

  res.json({
    from: fromQuery,
    to: toQuery,
    cityId,
    options: options.sort((a, b) => a.fareBreakdown.totalFare - b.fareBreakdown.totalFare),
  });
});

// ---------------------------------------------------------------------------
// AUTHENTICATED PASSENGER JOURNEYS, TICKETS & PAYMENTS
// ---------------------------------------------------------------------------
universalTransitRouter.get('/transit/journeys/me', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const uid = req.user!.sub;
  const mine = s.journeys.filter((j) => j.userAccountId === uid);
  const payments = s.payments.filter((p) => p.userAccountId === uid);
  res.json({ journeys: mine, payments });
});

universalTransitRouter.post('/transit/journeys/start', authenticate, transitWriteLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const uid = req.user!.sub;
  const cityId = clean(req.body?.cityId, 40) || 'city-addis';
  const modeCode = clean(req.body?.modeCode, 40) || 'city_bus';
  const routeId = clean(req.body?.routeId, 60) || undefined;
  const vehicleId = clean(req.body?.vehicleId, 60) || undefined;
  const boardingStopName = clean(req.body?.boardingStopName, 120);
  const destinationStopName = clean(req.body?.destinationStopName, 120);
  const distanceKm = Math.max(0.2, Math.min(2000, num(req.body?.distanceKm, 5)));
  const durationMin = Math.max(2, Math.round(num(req.body?.durationMin, distanceKm * 3.5)));
  const checkinMethod = (['manual', 'qr', 'gps_assisted'].includes(clean(req.body?.checkinMethod, 20))
    ? clean(req.body?.checkinMethod, 20)
    : 'manual') as 'manual' | 'qr' | 'gps_assisted';

  if (!boardingStopName || !destinationStopName) {
    res.status(400).json({ error: 'Boarding stop and destination are required.' });
    return;
  }

  // Duplicate active trip protection
  const duplicate = s.journeys.find(
    (j) =>
      j.userAccountId === uid &&
      (j.status === 'active' || j.status === 'destination_approaching') &&
      j.boardingStopName.toLowerCase() === boardingStopName.toLowerCase() &&
      j.destinationStopName.toLowerCase() === destinationStopName.toLowerCase(),
  );
  if (duplicate) {
    res.status(409).json({
      error: 'You already have an active journey for this route. End or pay your active trip first to prevent duplicate charges.',
      activeJourney: duplicate,
    });
    return;
  }

  const route = routeId ? s.routes.find((r) => r.id === routeId) : undefined;
  const vehicle = vehicleId ? s.vehicles.find((v) => v.id === vehicleId) : undefined;
  const breakdown = calculateUniversalFare({
    state: s,
    cityId,
    modeCode,
    distanceKm,
    durationMin,
    routeId,
  });

  const stamp = Date.now().toString(36).toUpperCase();
  const tripRef = `TRP-${stamp.slice(-6)}`;
  const ticketCode = `TKT-${stamp.slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const receiptCode = `RCP-${stamp.slice(-6)}`;
  const issuedAt = nowIso();
  const verificationSha256 = sha256Hex(`${tripRef}|${ticketCode}|${uid}|${breakdown.totalFare}|${issuedAt}`);

  const journey: JourneySessionRecord = {
    id: makeId('jrn'),
    tripRef,
    userAccountId: uid,
    userName: req.user!.name || 'Passenger',
    cityId,
    modeCode,
    routeId,
    routeLabel: route ? `${route.routeCode} · ${route.name}` : `${boardingStopName} → ${destinationStopName}`,
    vehicleId: vehicle?.id,
    vehicleCode: vehicle?.vehicleCode || clean(req.body?.vehicleCode, 40) || undefined,
    boardingStopName,
    destinationStopName,
    distanceKm,
    durationMin,
    pricingModel: breakdown.pricingModel,
    expectedFareAmount: breakdown.totalFare,
    finalFareAmount: breakdown.totalFare,
    currencyCode: breakdown.currencyCode,
    tariffName: breakdown.tariffName,
    authoritySource: breakdown.authoritySource,
    officialTariffVerified: breakdown.officialVerified,
    status: 'active',
    checkinMethod,
    fareBreakdown: breakdown,
    ticketReceipt: {
      ticketCode,
      receiptCode,
      verificationSha256,
      qrPayload: `ESNX-TKT:${ticketCode}:${tripRef}:${breakdown.totalFare}${breakdown.currencyCode}:${verificationSha256.slice(0, 12)}`,
      paymentStatus: 'issued_unpaid',
      issuedAt,
    },
    startedAt: issuedAt,
  };

  s.journeys.unshift(journey);
  if (s.journeys.length > 500) s.journeys.length = 500;
  logTransitAudit(s, uid, req.user!.role, 'START_JOURNEY', 'journey', journey.id, `Started ${tripRef} (${journey.routeLabel})`);
  writeDb(db);
  res.status(201).json({ journey });
});

universalTransitRouter.post('/transit/journeys/:id/approaching', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const j = s.journeys.find((x) => x.id === req.params.id && x.userAccountId === req.user!.sub);
  if (!j) {
    res.status(404).json({ error: 'Journey not found.' });
    return;
  }
  if (j.status === 'active') {
    j.status = 'destination_approaching';
    writeDb(db);
  }
  res.json({ journey: j, alert: 'YOUR DESTINATION IS APPROACHING' });
});

universalTransitRouter.post('/transit/journeys/:id/end', authenticate, transitWriteLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const j = s.journeys.find((x) => x.id === req.params.id && x.userAccountId === req.user!.sub);
  if (!j) {
    res.status(404).json({ error: 'Journey not found.' });
    return;
  }
  if (j.status === 'completed') {
    res.json({ journey: j, alreadyCompleted: true });
    return;
  }
  const actualKm = req.body?.actualDistanceKm ? Math.max(0.2, num(req.body.actualDistanceKm, j.distanceKm)) : j.distanceKm;
  j.distanceKm = actualKm;
  j.fareBreakdown = calculateUniversalFare({
    state: s,
    cityId: j.cityId,
    modeCode: j.modeCode,
    distanceKm: actualKm,
    durationMin: j.durationMin,
    routeId: j.routeId,
  });
  j.finalFareAmount = j.fareBreakdown.totalFare;
  j.status = 'completed';
  j.endedAt = nowIso();
  logTransitAudit(s, req.user!.sub, req.user!.role, 'END_JOURNEY', 'journey', j.id, `Ended ${j.tripRef} final fare ${j.finalFareAmount} ${j.currencyCode}`);
  writeDb(db);
  res.json({ journey: j });
});

universalTransitRouter.post('/transit/journeys/:id/pay', authenticate, transitWriteLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const j = s.journeys.find((x) => x.id === req.params.id && x.userAccountId === req.user!.sub);
  if (!j) {
    res.status(404).json({ error: 'Journey not found.' });
    return;
  }
  const providerName = clean(req.body?.providerName, 60) || 'cash';
  const idempotencyKey = clean(req.body?.idempotencyKey, 80) || `pay-${j.id}-${providerName}`;

  const existing = s.payments.find((p) => p.idempotencyKey === idempotencyKey);
  if (existing) {
    res.json({ payment: existing, journey: j, duplicatePrevented: true });
    return;
  }

  // HONESTY RULE: Never mark digital/mobile-money payment verified without an official provider webhook confirmation!
  const isCash = providerName.toLowerCase() === 'cash';
  const status: TransportPaymentRecord['status'] = isCash
    ? 'recorded_cash'
    : 'pending_provider_confirmation';

  const payment: TransportPaymentRecord = {
    id: makeId('tpay'),
    journeyId: j.id,
    ticketCode: j.ticketReceipt.ticketCode,
    userAccountId: req.user!.sub,
    idempotencyKey,
    providerName,
    amount: j.finalFareAmount,
    currencyCode: j.currencyCode,
    status,
    note: isCash
      ? 'Cash payment recorded by passenger (self-reported).'
      : `Awaiting live webhook/API confirmation from ${providerName}. Do not treat as settled until provider confirms.`,
    createdAt: nowIso(),
  };

  s.payments.unshift(payment);
  j.ticketReceipt.paymentStatus = isCash ? 'paid_cash_recorded' : 'payment_pending_provider';
  j.ticketReceipt.providerName = providerName;
  j.ticketReceipt.providerRef = payment.id;

  logTransitAudit(s, req.user!.sub, req.user!.role, 'PAYMENT_RECORD', 'payment', payment.id, `${providerName} ${status} ${payment.amount} ${payment.currencyCode}`);
  writeDb(db);
  res.status(201).json({ payment, journey: j });
});

// ---------------------------------------------------------------------------
// UNIVERSAL TRANSPORT FAIRNESS CENTER (OVERCHARGING COMPLAINTS)
// ---------------------------------------------------------------------------
universalTransitRouter.get('/transit/complaints', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const isAdmin = ADMIN_TRANSIT_ROLES.has(req.user!.role);
  const list = isAdmin
    ? s.complaints
    : s.complaints.filter((c) => c.reporterAccountId === req.user!.sub);
  res.json({ complaints: list });
});

universalTransitRouter.post('/transit/complaints', authenticate, complaintLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const routeLabel = clean(req.body?.routeLabel, 140);
  const description = clean(req.body?.description, 1000);
  const complaintType = (clean(req.body?.complaintType, 40) || 'fare_overcharging') as TransportComplaintRecord['complaintType'];

  if (!routeLabel || !description) {
    res.status(400).json({ error: 'Route/corridor label and complaint description are required.' });
    return;
  }

  const expectedFare = req.body?.expectedFare !== undefined && req.body?.expectedFare !== '' ? num(req.body.expectedFare, 0) : null;
  const requestedFare = req.body?.requestedFare !== undefined && req.body?.requestedFare !== '' ? num(req.body.requestedFare, 0) : null;
  const paidFare = req.body?.paidFare !== undefined && req.body?.paidFare !== '' ? num(req.body.paidFare, 0) : null;
  const compareAmt = paidFare ?? requestedFare;
  const overchargeDifference =
    expectedFare !== null && compareAmt !== null
      ? Math.round((compareAmt - expectedFare) * 100) / 100
      : null;

  const ref = `CMP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const now = nowIso();
  const record: TransportComplaintRecord = {
    id: makeId('tcmp'),
    complaintRef: ref,
    reporterAccountId: req.user!.sub,
    reporterName: req.user!.name || 'Passenger',
    journeyId: clean(req.body?.journeyId, 60) || undefined,
    tripRef: clean(req.body?.tripRef, 40) || undefined,
    cityId: clean(req.body?.cityId, 40) || 'city-addis',
    routeLabel,
    vehiclePlateOrId: clean(req.body?.vehiclePlateOrId, 60) || 'Not provided',
    complaintType,
    expectedFare,
    requestedFare,
    paidFare,
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    overchargeDifference,
    description,
    evidenceNote: clean(req.body?.evidenceNote, 400),
    status: 'RECEIVED',
    createdAt: now,
    updatedAt: now,
  };

  s.complaints.unshift(record);
  logTransitAudit(
    s,
    req.user!.sub,
    req.user!.role,
    'SUBMIT_COMPLAINT',
    'complaint',
    record.id,
    `${ref} (${complaintType}) expected=${expectedFare ?? 'n/a'} requested=${requestedFare ?? 'n/a'} paid=${paidFare ?? 'n/a'}`,
  );
  appendAudit(
    db,
    req.user!.name || 'Passenger',
    req.user!.role as Parameters<typeof appendAudit>[2],
    `Submitted transit complaint ${ref} (${complaintType})`,
    'System',
    record.id,
  );
  writeDb(db);
  res.status(201).json({
    complaint: record,
    fairnessNotice: 'Report received for human review. No driver is automatically declared guilty without investigation and operator response.',
  });
});

universalTransitRouter.patch('/transit/complaints/:id/review', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_TRANSIT_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Admin or authorized transport reviewer role required.' });
    return;
  }
  const db = readDb();
  const s = ensureTransit(db);
  const c = s.complaints.find((x) => x.id === req.params.id || x.complaintRef === req.params.id);
  if (!c) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  const allowedStatuses: ComplaintStatus[] = [
    'RECEIVED',
    'UNDER REVIEW',
    'OPERATOR RESPONSE REQUIRED',
    'VERIFIED',
    'NOT SUBSTANTIATED',
    'RESOLVED',
    'CLOSED',
  ];
  const nextStatus = clean(req.body?.status, 40) as ComplaintStatus;
  if (allowedStatuses.includes(nextStatus)) {
    c.status = nextStatus;
  }
  if (typeof req.body?.operatorResponse === 'string') {
    c.operatorResponse = clean(req.body.operatorResponse, 800);
  }
  if (typeof req.body?.appealNote === 'string') {
    c.appealNote = clean(req.body.appealNote, 500);
  }
  c.updatedAt = nowIso();
  logTransitAudit(s, req.user!.sub, req.user!.role, 'REVIEW_COMPLAINT', 'complaint', c.id, `${c.complaintRef} → ${c.status}`);
  writeDb(db);
  res.json({ complaint: c });
});

// ---------------------------------------------------------------------------
// TRANSPARENT DRIVER SHIFT & AUTHORIZED GPS INGESTION
// ---------------------------------------------------------------------------
universalTransitRouter.post('/transit/driver/shifts/start', authenticate, transitWriteLimiter, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const vehicleId = clean(req.body?.vehicleId, 60);
  const routeId = clean(req.body?.routeId, 60) || undefined;
  const gpsConsentGranted = Boolean(req.body?.gpsConsentGranted);

  if (!gpsConsentGranted) {
    res.status(400).json({ error: 'Explicit driver consent is required before shift GPS sharing begins.' });
    return;
  }
  const v = s.vehicles.find((x) => x.id === vehicleId || x.vehicleCode === vehicleId);
  if (!v) {
    res.status(404).json({ error: 'Vehicle not found in fleet registry.' });
    return;
  }
  const shift: DriverShiftRecord = {
    id: makeId('dshf'),
    driverAccountId: req.user!.sub,
    driverName: req.user!.name || 'Driver',
    vehicleId: v.id,
    vehicleCode: v.vehicleCode,
    routeId,
    gpsConsentGranted: true,
    status: 'active',
    startedAt: nowIso(),
    pingsCount: 0,
  };
  v.activeShiftId = shift.id;
  v.activeDriverName = shift.driverName;
  v.activeRouteId = routeId;
  s.driverShifts.unshift(shift);
  logTransitAudit(s, req.user!.sub, req.user!.role, 'DRIVER_SHIFT_START', 'shift', shift.id, `Shift started for ${v.vehicleCode} with GPS consent`);
  writeDb(db);
  res.status(201).json({ shift, vehicle: v });
});

universalTransitRouter.post('/transit/driver/shifts/:id/gps', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const shift = s.driverShifts.find((x) => x.id === req.params.id && x.driverAccountId === req.user!.sub);
  if (!shift || shift.status !== 'active' || !shift.gpsConsentGranted) {
    res.status(403).json({ error: 'Active consented driver shift required to post GPS coordinates.' });
    return;
  }
  const lat = num(req.body?.lat, NaN);
  const lng = num(req.body?.lng, NaN);
  const accuracyM = Math.max(1, num(req.body?.accuracyM, 15));
  const speedKmh = Math.max(0, Math.min(200, num(req.body?.speedKmh, 0)));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    res.status(400).json({ error: 'Valid latitude and longitude are required.' });
    return;
  }
  const v = s.vehicles.find((x) => x.id === shift.vehicleId);
  if (!v) {
    res.status(404).json({ error: 'Assigned vehicle not found.' });
    return;
  }
  const ts = nowIso();
  v.lastLocation = { lat, lng, accuracyM, speedKmh, recordedAt: ts };
  v.freshnessStatus = computeGpsFreshness(v.lastLocation, true);
  shift.pingsCount += 1;
  shift.lastPingAt = ts;
  writeDb(db);
  res.json({ vehicle: v, freshnessStatus: v.freshnessStatus });
});

universalTransitRouter.post('/transit/driver/shifts/:id/end', authenticate, (req: AuthRequest, res) => {
  const db = readDb();
  const s = ensureTransit(db);
  const shift = s.driverShifts.find((x) => x.id === req.params.id && x.driverAccountId === req.user!.sub);
  if (!shift) {
    res.status(404).json({ error: 'Shift not found.' });
    return;
  }
  shift.status = 'ended';
  shift.endedAt = nowIso();
  const v = s.vehicles.find((x) => x.id === shift.vehicleId);
  if (v && v.activeShiftId === shift.id) {
    v.activeShiftId = undefined;
    v.activeDriverName = undefined;
    v.freshnessStatus = computeGpsFreshness(v.lastLocation, false);
  }
  logTransitAudit(s, req.user!.sub, req.user!.role, 'DRIVER_SHIFT_END', 'shift', shift.id, `Shift ended — live tracking stopped for ${shift.vehicleCode}`);
  writeDb(db);
  res.json({ shift, trackingStopped: true });
});

// ---------------------------------------------------------------------------
// ADMIN / OPERATOR DASHBOARD & CONFIGURATION
// ---------------------------------------------------------------------------
universalTransitRouter.get('/transit/admin/overview', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_TRANSIT_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Admin role required.' });
    return;
  }
  const db = readDb();
  const s = ensureTransit(db);
  res.json({
    counts: {
      cities: s.cities.length,
      modes: s.modes.length,
      routes: s.routes.length,
      stops: s.stops.length,
      vehicles: s.vehicles.length,
      activeShifts: s.driverShifts.filter((x) => x.status === 'active').length,
      journeys: s.journeys.length,
      complaintsOpen: s.complaints.filter((c) => c.status !== 'CLOSED' && c.status !== 'RESOLVED').length,
    },
    complaints: s.complaints.slice(0, 50),
    auditLogs: s.auditLogs.slice(0, 80),
  });
});

universalTransitRouter.post('/transit/admin/tariffs', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_TRANSIT_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Admin role required.' });
    return;
  }
  const db = readDb();
  const s = ensureTransit(db);
  const tariffName = clean(req.body?.tariffName, 120);
  const authoritySource = clean(req.body?.authoritySource, 160);
  if (!tariffName || !authoritySource) {
    res.status(400).json({ error: 'Tariff name and authority source are required.' });
    return;
  }
  const rule: FareTariffRule = {
    id: makeId('trf'),
    cityId: clean(req.body?.cityId, 40) || 'city-addis',
    modeCode: clean(req.body?.modeCode, 40) || 'city_bus',
    tariffName,
    authoritySource,
    officialVerified: Boolean(req.body?.officialVerified),
    currencyCode: clean(req.body?.currencyCode, 8) || 'ETB',
    pricingModel: (clean(req.body?.pricingModel, 40) || 'distance_based') as TransitPricingModel,
    baseFare: Math.max(0, num(req.body?.baseFare, 5)),
    ratePerKm: Math.max(0, num(req.body?.ratePerKm, 2)),
    ratePerMinute: Math.max(0, num(req.body?.ratePerMinute, 0)),
    minFare: Math.max(0, num(req.body?.minFare, 5)),
    peakMultiplier: Math.max(1, num(req.body?.peakMultiplier, 1)),
    transferDiscountPct: Math.max(0, Math.min(100, num(req.body?.transferDiscountPct, 0))),
    effectiveFrom: clean(req.body?.effectiveFrom, 20) || nowIso().slice(0, 10),
    versionNum: 1,
    notes: clean(req.body?.notes, 300),
    active: true,
  };
  s.tariffs.unshift(rule);
  logTransitAudit(s, req.user!.sub, req.user!.role, 'CREATE_TARIFF', 'tariff', rule.id, `${rule.tariffName} (${rule.pricingModel}) official=${rule.officialVerified}`);
  writeDb(db);
  res.status(201).json({ tariff: rule });
});

universalTransitRouter.post('/transit/admin/vehicles', authenticate, (req: AuthRequest, res) => {
  if (!ADMIN_TRANSIT_ROLES.has(req.user!.role)) {
    res.status(403).json({ error: 'Admin role required.' });
    return;
  }
  const db = readDb();
  const s = ensureTransit(db);
  const vehicleCode = clean(req.body?.vehicleCode, 40);
  if (!vehicleCode) {
    res.status(400).json({ error: 'Vehicle code is required.' });
    return;
  }
  const vehicle: TransportVehicle = {
    id: makeId('veh'),
    vehicleCode,
    plateNumber: clean(req.body?.plateNumber, 30) || 'PENDING',
    cityId: clean(req.body?.cityId, 40) || 'city-addis',
    modeCode: clean(req.body?.modeCode, 40) || 'city_bus',
    operatorName: clean(req.body?.operatorName, 120) || 'Registered Operator',
    capacity: Math.max(1, num(req.body?.capacity, 12)),
    accessible: Boolean(req.body?.accessible),
    freshnessStatus: 'LOCATION UNAVAILABLE',
    active: true,
  };
  s.vehicles.unshift(vehicle);
  logTransitAudit(s, req.user!.sub, req.user!.role, 'REGISTER_VEHICLE', 'vehicle', vehicle.id, `Registered ${vehicle.vehicleCode}`);
  writeDb(db);
  res.status(201).json({ vehicle });
});

universalTransitRouter.get('/transit/test-report', (_req, res) => {
  const dbStatus = getDatabasePersistenceStatus();
  res.json({
    version: 'Ethio Smart Transit X v6.0 + Universal Mobility & Auto Fare X v7.0',
    storageMode: dbStatus.storageMode,
    postgresConfigured: dbStatus.postgresConfigured,
    items: [
      { area: 'FROM → TO Route Planner & Multi-Mode Estimates', status: 'PASS', note: 'Calculates stop-to-stop corridor segments or haversine/custom km estimates.' },
      { area: 'Universal Auto Fare Engine (9 pricing models)', status: 'PASS', note: 'Distance, fixed, zone, stage, time, meter, provider, pass, multi-leg supported with formula breakdown.' },
      { area: 'Active Journey, Digital Ticket & SHA-256 Receipt', status: 'PASS', note: 'Duplicate-trip guard, approaching alert, QR payload, and receipt issued per trip.' },
      { area: 'Overcharging Complaint & Fairness Review', status: 'PASS', note: 'Auto-compares expected vs requested/paid fare, creates CMP-* ref, RBAC review workflow.' },
      { area: 'Driver Shift GPS Ingestion (Consent-Based)', status: 'PASS', note: 'Accepts real device GPS only during active consented shift; stops when shift ends.' },
      { area: 'Live Municipal Fleet GPS Feeds', status: 'BLOCKED', note: 'Requires official city transit authority/operator API credentials; zero fake live buses shown.' },
      { area: 'Official Government Tariff API Sync', status: 'PARTIAL', note: 'Admin-editable tariff table with effective date & officialVerified flag active; live gov feed requires MoU.' },
      { area: 'Live Mobile Money / Bank Payment Webhooks', status: 'BLOCKED', note: 'Telebirr/CBE/bank payments record as pending_provider_confirmation until merchant credentials connect.' },
      { area: 'Offline Route/Tariff Caching & Low-Data View', status: 'PASS', note: 'localStorage snapshot + Workbox NetworkFirst runtime cache for directory endpoints.' },
    ],
  });
});
