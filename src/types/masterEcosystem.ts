import type { ModuleKey } from './uems.ts';

export type MasterItemStatus = 'live' | 'integration_required' | 'coming_soon' | 'sandbox_ready';

export type MasterProfileGroupId =
  | 'super-app-platform'
  | 'government-services'
  | 'education-uems'
  | 'health-system'
  | 'business-finance'
  | 'agriculture-system'
  | 'transport-system'
  | 'ai-intelligence'
  | 'communication-hub'
  | 'tourism-culture'
  | 'security-governance'
  | 'tech-infrastructure'
  | 'offline-sync'
  | 'national-integrations'
  | 'roadmap-rubric-audit';

export interface MasterCatalogItem {
  id: string;
  sectionNumber: number;
  label: string;
  labelOm?: string;
  status: MasterItemStatus;
  targetModule: ModuleKey;
  targetTab?: string;
  requiresAgreement?: boolean;
  agencyOrPartner?: string;
  note: string;
}

export interface MasterCatalogSection {
  sectionNumber: number;
  profileGroup: MasterProfileGroupId;
  title: string;
  titleOm: string;
  titleAm: string;
  targetModule: ModuleKey;
  priority?: 'critical' | 'core' | 'expansion';
  description: string;
  items: MasterCatalogItem[];
}

export interface HealthHospitalRecord {
  id: string;
  name: string;
  region: string;
  city: string;
  tier: 'Federal Referral' | 'Regional General' | 'Primary Hospital' | 'Health Center' | 'Specialty Clinic';
  emergencyPhone: string;
  specialties: string[];
  telemedicineReady: boolean;
  createdAt: string;
}

export interface DoctorAppointmentRecord {
  id: string;
  hospitalName: string;
  department: string;
  patientName: string;
  preferredDate: string;
  mode: 'in_person' | 'telemedicine';
  consentGranted: boolean;
  status: 'requested' | 'confirmed' | 'completed' | 'cancelled';
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface HealthConsentRecord {
  id: string;
  patientName: string;
  recordType: 'General Checkup' | 'Vaccination' | 'Laboratory Summary' | 'Prescription' | 'Allergy Profile';
  summary: string;
  facilityName: string;
  consentSigned: boolean;
  consentScope: 'owner_only' | 'hospital_authorized' | 'emergency_only';
  recordedAt: string;
  createdBy: string;
}

export interface MedicineGuideItem {
  id: string;
  name: string;
  category: string;
  usageSummary: string;
  prescriptionRequired: boolean;
  safetyWarning: string;
}

export interface TransportRouteSchedule {
  id: string;
  routeCode: string;
  operator: string;
  origin: string;
  destination: string;
  mode: 'City Bus' | 'Regional Coach' | 'Light Rail' | 'Intercity Express';
  departureTimes: string[];
  fareEtb: number;
  status: 'on_time' | 'delayed' | 'scheduled';
  updatedAt: string;
}

export interface TrafficIncidentRecord {
  id: string;
  corridor: string;
  region: string;
  severity: 'low' | 'moderate' | 'high';
  summary: string;
  reportedBy: string;
  status: 'active' | 'cleared';
  reportedAt: string;
}

export interface ParkingZoneRecord {
  id: string;
  name: string;
  city: string;
  totalSpaces: number;
  availableSpaces: number;
  ratePerHourEtb: number;
  status: 'open' | 'full' | 'maintenance';
}

export interface DeliveryTrackingRecord {
  id: string;
  trackingCode: string;
  senderName: string;
  recipientName: string;
  originCity: string;
  destinationCity: string;
  parcelSummary: string;
  carrier: string;
  status: 'registered' | 'in_transit' | 'out_for_delivery' | 'delivered';
  updatedAt: string;
}

export interface HotelDirectoryItem {
  id: string;
  name: string;
  city: string;
  region: string;
  stars: number;
  pricePerNightEtb: number;
  contactPhone: string;
  verifiedPartner: boolean;
}

export interface TourismBookingRequest {
  id: string;
  itemType: 'hotel' | 'tour_package' | 'museum_pass' | 'event';
  targetName: string;
  guestName: string;
  checkInDate: string;
  guests: number;
  status: 'sandbox_requested' | 'integration_pending' | 'confirmed';
  createdAt: string;
}

export interface NationalEventRecord {
  id: string;
  title: string;
  category: 'Cultural' | 'Festival' | 'Exhibition' | 'Sports' | 'Tech Summit';
  region: string;
  dateRange: string;
  description: string;
  createdAt: string;
}

export interface NationalIntegrationAgreement {
  id: string;
  key: string;
  name: string;
  agency: string;
  category: 'Identity' | 'Telecom' | 'Banking' | 'Payment' | 'Government' | 'Postal' | 'Education' | 'Health' | 'Transport';
  status: 'integration_required' | 'mou_drafted' | 'in_review' | 'sandbox_active' | 'live';
  legalRequirement: string;
  apiProtocol: string;
  contactReference: string;
  notes: string;
  ownerTestCount: number;
  lastTestedAt?: string;
  updatedAt: string;
}

export interface RoadmapPhaseRecord {
  phase: number;
  title: string;
  subtitle: string;
  status: 'completed' | 'in_progress' | 'planned';
  tasks: Array<{
    id: string;
    label: string;
    done: boolean;
  }>;
  updatedAt: string;
}

export interface RubricCriterionRecord {
  key: string;
  label: string;
  weightPct: number;
  selfScorePct: number;
  evidenceNote: string;
}

export interface ImmediateAuditItem {
  id: string;
  label: string;
  status: 'live' | 'partial' | 'integration_required' | 'in_progress';
  note: string;
  targetModule: ModuleKey;
}

export interface LiveSystemAuditSnapshot {
  ranAt: string;
  routeCount: number;
  apiModulesCount: number;
  hasAuthGuards: boolean;
  hasPwaManifest: boolean;
  hasServiceWorker: boolean;
  hasDockerConfig: boolean;
  hasFirestoreConfig: boolean;
  studentsCount: number;
  teachersCount: number;
  schoolsCount: number;
  auditLogsCount: number;
  integrationsTotal: number;
  integrationsRequiringAgreement: number;
  notes: string[];
}

export interface MasterEcosystemState {
  hospitals: HealthHospitalRecord[];
  doctorAppointments: DoctorAppointmentRecord[];
  healthRecords: HealthConsentRecord[];
  medicines: MedicineGuideItem[];
  transportSchedules: TransportRouteSchedule[];
  trafficIncidents: TrafficIncidentRecord[];
  parkingZones: ParkingZoneRecord[];
  deliveries: DeliveryTrackingRecord[];
  hotels: HotelDirectoryItem[];
  tourismBookings: TourismBookingRequest[];
  nationalEvents: NationalEventRecord[];
  integrationAgreements: NationalIntegrationAgreement[];
  roadmapPhases: RoadmapPhaseRecord[];
  rubricCriteria: RubricCriterionRecord[];
  lastAudit?: LiveSystemAuditSnapshot;
}
