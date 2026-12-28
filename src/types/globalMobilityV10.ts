export interface VehicleMaintenanceLog {
  id: string;
  vehicleCode: string;
  serviceType: string;
  description: string;
  odometerKm: number | null;
  costAmount: number;
  currencyCode: string;
  nextDueDate?: string;
  recordedByAccountId: string;
  serviceDate: string;
  createdAt: string;
}

export interface TrafficEventRecord {
  id: string;
  city: string;
  corridor: string;
  severity: 'low' | 'moderate' | 'severe' | 'road_closed';
  delayEstimateMin: number | null;
  causeSummary: string;
  alternativeRouteNote: string;
  sourceType: 'user_report_unverified' | 'operator_submitted' | 'official_authority_api';
  locationConsentGranted: boolean;
  lat?: number;
  lng?: number;
  status: 'active' | 'cleared';
  reportedByAccountId: string;
  reportedByName: string;
  reportedAt: string;
  clearedAt?: string;
}

export interface RoadIncidentRecord {
  id: string;
  incidentRef: string;
  city: string;
  corridorOrLocation: string;
  category: 'accident' | 'hazard' | 'obstruction' | 'signal_failure' | 'pedestrian_risk' | 'flooding' | 'other';
  severity: 'low' | 'moderate' | 'high' | 'critical';
  description: string;
  evidenceNote: string;
  evidenceSha256?: string;
  locationConsentGranted: boolean;
  lat?: number;
  lng?: number;
  assignedInstitution: string;
  status: 'REPORTED' | 'VERIFIED' | 'RESPONDING' | 'CLEARED' | 'CLOSED';
  reportedByAccountId: string;
  reportedAt: string;
  updatedAt: string;
}

export interface RoadMaintenanceReport {
  id: string;
  ticketRef: string;
  city: string;
  locationLabel: string;
  issueType: 'pothole' | 'damaged_road' | 'blocked_drainage' | 'missing_signage' | 'broken_lighting' | 'unsafe_crossing' | 'other';
  severity: 'low' | 'medium' | 'high' | 'urgent';
  description: string;
  locationConsentGranted: boolean;
  lat?: number;
  lng?: number;
  assignedAgency: string;
  repairStatus: 'REPORTED' | 'VERIFIED' | 'ASSIGNED' | 'IN REPAIR' | 'COMPLETED' | 'REJECTED';
  completionEvidenceNote?: string;
  reportedByAccountId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParkingFacilityRecord {
  id: string;
  name: string;
  city: string;
  district: string;
  totalSpaces: number;
  verifiedAvailableSpaces: number | null;
  occupancySource: 'unavailable_no_sensor' | 'operator_manual' | 'verified_iot_sensor';
  ratePerHour: number;
  currencyCode: string;
  officialTariffVerified: boolean;
  accessibleSpaces: number;
  active: boolean;
  createdAt: string;
}

export interface ParkingSessionRecord {
  id: string;
  sessionRef: string;
  facilityId: string;
  facilityName: string;
  userAccountId: string;
  vehiclePlateRef: string;
  durationHours: number;
  totalFee: number;
  currencyCode: string;
  paymentStatus: 'cash_recorded' | 'pending_provider_confirmation' | 'verified_paid';
  status: 'active' | 'completed' | 'disputed';
  receiptSha256: string;
  startedAt: string;
  endedAt?: string;
}

export interface FreightShipmentRecord {
  id: string;
  shipmentRef: string;
  ownerAccountId: string;
  ownerName: string;
  cargoSummary: string;
  originCity: string;
  destinationCity: string;
  weightKg: number | null;
  quotedCharge: number;
  additionalFees: number;
  totalEstimated: number;
  currencyCode: string;
  carrierName: string;
  paymentStatus: 'quote_only_no_online_settlement';
  status: 'REQUESTED' | 'ASSIGNED' | 'IN TRANSIT' | 'DELIVERED' | 'CANCELLED';
  createdAt: string;
  updatedAt: string;
}

export interface SchoolMobilityProfile {
  id: string;
  maskedStudentRef: string;
  guardianAccountId: string;
  schoolName: string;
  providerName: string;
  accessibilityNeeds: string;
  parentNotificationsApproved: boolean;
  publicLocationDisabled: true;
  active: boolean;
  createdAt: string;
}

export interface InstitutionalIntegrationItem {
  id: string;
  institutionType: string;
  institutionName: string;
  countryCode: string;
  protocolLabel: string;
  connectionStatus: 'awaiting_agreement_and_api' | 'sandbox_ready' | 'authorized_live';
  notes: string;
  updatedAt: string;
}

export interface MobilityV10AuditLog {
  id: string;
  actorAccountId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface GlobalMobilityV10State {
  maintenanceLogs: VehicleMaintenanceLog[];
  trafficEvents: TrafficEventRecord[];
  roadIncidents: RoadIncidentRecord[];
  roadMaintenance: RoadMaintenanceReport[];
  parkingFacilities: ParkingFacilityRecord[];
  parkingSessions: ParkingSessionRecord[];
  freightShipments: FreightShipmentRecord[];
  schoolProfiles: SchoolMobilityProfile[];
  institutionalIntegrations: InstitutionalIntegrationItem[];
  auditLogs: MobilityV10AuditLog[];
}
