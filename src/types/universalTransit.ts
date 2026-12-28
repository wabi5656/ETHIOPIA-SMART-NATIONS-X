export type TransitPricingModel =
  | 'distance_based'
  | 'fixed_route'
  | 'zone_based'
  | 'stage_based'
  | 'time_based'
  | 'meter_based'
  | 'provider_defined'
  | 'pass_subscription'
  | 'multi_leg';

export type GpsFreshnessStatus =
  | 'LIVE'
  | 'RECENT UPDATE'
  | 'DELAYED'
  | 'GPS SIGNAL WEAK'
  | 'GPS SIGNAL LOST'
  | 'LAST LOCATION RECEIVED'
  | 'LOCATION UNAVAILABLE';

export type ComplaintStatus =
  | 'RECEIVED'
  | 'UNDER REVIEW'
  | 'OPERATOR RESPONSE REQUIRED'
  | 'VERIFIED'
  | 'NOT SUBSTANTIATED'
  | 'RESOLVED'
  | 'CLOSED';

export interface TransportCity {
  id: string;
  code: string;
  name: string;
  localName: string;
  regionOrState: string;
  countryCode: string;
  currencyCode: string;
  status: 'pilot_reference' | 'active' | 'expansion_planned';
}

export interface TransportModeDef {
  code: string;
  name: string;
  localNameOm: string;
  categoryGroup: 'public_bus' | 'rail' | 'road_shared' | 'water' | 'special' | 'future';
  supportsDistanceFare: boolean;
  supportsFixedFare: boolean;
  supportsLiveGps: boolean;
  supportsTickets: boolean;
}

export interface TransportStop {
  id: string;
  cityId: string;
  code: string;
  name: string;
  localNameOm: string;
  zoneCode: string;
  lat: number | null;
  lng: number | null;
  dataSource: 'manual_config_not_official_api' | 'operator_submitted' | 'official_api';
}

export interface TransportRouteSegment {
  sequenceOrder: number;
  fromStopId: string;
  toStopId: string;
  distanceKm: number;
  avgDurationMin: number;
}

export interface TransportRoute {
  id: string;
  cityId: string;
  routeCode: string;
  name: string;
  modeCode: string;
  operatorName: string;
  originStopId: string;
  destinationStopId: string;
  totalDistanceKm: number;
  estimatedDurationMin: number;
  segments: TransportRouteSegment[];
  dataSource: 'manual_config_not_official_api' | 'operator_submitted' | 'official_api';
  officialVerified: boolean;
  active: boolean;
}

export interface TransportVehicle {
  id: string;
  vehicleCode: string;
  plateNumber: string;
  cityId: string;
  modeCode: string;
  operatorName: string;
  capacity: number;
  accessible: boolean;
  activeShiftId?: string;
  activeDriverName?: string;
  activeRouteId?: string;
  lastLocation?: {
    lat: number;
    lng: number;
    accuracyM: number;
    speedKmh: number;
    recordedAt: string;
  };
  freshnessStatus: GpsFreshnessStatus;
  active: boolean;
}

export interface FareTariffRule {
  id: string;
  cityId: string;
  modeCode: string;
  tariffName: string;
  authoritySource: string;
  officialVerified: boolean;
  currencyCode: string;
  pricingModel: TransitPricingModel;
  routeId?: string;
  zoneCode?: string;
  baseFare: number;
  ratePerKm: number;
  ratePerMinute: number;
  minFare: number;
  maxFare?: number;
  peakMultiplier: number;
  transferDiscountPct: number;
  effectiveFrom: string;
  versionNum: number;
  notes: string;
  active: boolean;
}

export interface FareCalculationResult {
  cityId: string;
  modeCode: string;
  pricingModel: TransitPricingModel;
  currencyCode: string;
  distanceKm: number;
  durationMin: number;
  baseFare: number;
  distanceComponent: number;
  timeComponent: number;
  subtotal: number;
  peakMultiplier: number;
  transferDiscount: number;
  totalFare: number;
  formulaText: string;
  tariffId: string;
  tariffName: string;
  authoritySource: string;
  officialVerified: boolean;
  effectiveFrom: string;
  dataSourceNote: string;
}

export interface JourneyPlanOption {
  id: string;
  routeId?: string;
  routeCode: string;
  routeName: string;
  modeCode: string;
  modeName: string;
  operatorName: string;
  fromStopName: string;
  toStopName: string;
  distanceKm: number;
  estimatedDurationMin: number;
  transfersCount: number;
  transferNotes: string;
  fareBreakdown: FareCalculationResult;
  officialVerified: boolean;
}

export interface DriverShiftRecord {
  id: string;
  driverAccountId: string;
  driverName: string;
  vehicleId: string;
  vehicleCode: string;
  routeId?: string;
  gpsConsentGranted: boolean;
  status: 'active' | 'ended';
  startedAt: string;
  endedAt?: string;
  pingsCount: number;
  lastPingAt?: string;
}

export interface DigitalTicketReceipt {
  ticketCode: string;
  receiptCode: string;
  verificationSha256: string;
  qrPayload: string;
  paymentStatus:
    | 'issued_unpaid'
    | 'payment_pending_provider'
    | 'paid_cash_recorded'
    | 'paid_provider_verified';
  providerName?: string;
  providerRef?: string;
  issuedAt: string;
}

export interface JourneySessionRecord {
  id: string;
  tripRef: string;
  userAccountId: string;
  userName: string;
  cityId: string;
  modeCode: string;
  routeId?: string;
  routeLabel: string;
  vehicleId?: string;
  vehicleCode?: string;
  boardingStopName: string;
  destinationStopName: string;
  distanceKm: number;
  durationMin: number;
  pricingModel: TransitPricingModel;
  expectedFareAmount: number;
  finalFareAmount: number;
  currencyCode: string;
  tariffName: string;
  authoritySource: string;
  officialTariffVerified: boolean;
  status: 'active' | 'destination_approaching' | 'completed' | 'cancelled';
  checkinMethod: 'manual' | 'qr' | 'gps_assisted';
  fareBreakdown: FareCalculationResult;
  ticketReceipt: DigitalTicketReceipt;
  startedAt: string;
  endedAt?: string;
}

export interface TransportPaymentRecord {
  id: string;
  journeyId: string;
  ticketCode: string;
  userAccountId: string;
  idempotencyKey: string;
  providerName: string;
  amount: number;
  currencyCode: string;
  status: 'pending_provider_confirmation' | 'recorded_cash' | 'verified_paid' | 'failed';
  note: string;
  createdAt: string;
}

export interface TransportComplaintRecord {
  id: string;
  complaintRef: string;
  reporterAccountId: string;
  reporterName: string;
  journeyId?: string;
  tripRef?: string;
  cityId: string;
  routeLabel: string;
  vehiclePlateOrId: string;
  complaintType:
    | 'fare_overcharging'
    | 'unsafe_driving'
    | 'refused_boarding'
    | 'route_deviation'
    | 'no_receipt'
    | 'accessibility'
    | 'other';
  expectedFare: number | null;
  requestedFare: number | null;
  paidFare: number | null;
  currencyCode: string;
  overchargeDifference: number | null;
  description: string;
  evidenceNote: string;
  operatorResponse?: string;
  appealNote?: string;
  status: ComplaintStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TransportAuditLogRecord {
  id: string;
  actorAccountId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface UniversalTransitState {
  cities: TransportCity[];
  modes: TransportModeDef[];
  stops: TransportStop[];
  routes: TransportRoute[];
  vehicles: TransportVehicle[];
  tariffs: FareTariffRule[];
  driverShifts: DriverShiftRecord[];
  journeys: JourneySessionRecord[];
  payments: TransportPaymentRecord[];
  complaints: TransportComplaintRecord[];
  auditLogs: TransportAuditLogRecord[];
}
