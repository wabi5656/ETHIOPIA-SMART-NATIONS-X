import type { ModuleKey } from './uems.ts';

export type SmartSuiteToolId =
  | 'ai-super-agent'
  | 'voice-universal'
  | 'digital-life-wallet'
  | 'digital-twin'
  | 'predictive-intelligence'
  | 'one-click-life'
  | 'uems-global-learning'
  | 'health-connect'
  | 'farmer-ai'
  | 'business-launchpad'
  | 'job-match-ai'
  | 'mobility'
  | 'document-ai'
  | 'trust-esign'
  | 'citizen-voice'
  | 'offline-first'
  | 'smart-queue'
  | 'tour-ai'
  | 'supply-chain'
  | 'climate-disaster'
  | 'access-for-all'
  | 'open-data'
  | 'skills-passport'
  | 'innovation-market'
  | 'life-command-center';

export type SmartSuiteCategory =
  | 'ai-voice'
  | 'identity-trust'
  | 'life-services'
  | 'economy-jobs'
  | 'cities-climate'
  | 'offline-access';

export interface SmartSuiteCatalogEntry {
  number: number;
  id: SmartSuiteToolId;
  name: string;
  titleOm: string;
  descriptionOm: string;
  category: SmartSuiteCategory;
  matchingProfile: string;
  status: 'live' | 'offline_ready' | 'integration_required';
  targetModule?: ModuleKey;
  honestyNote?: string;
}

export interface WalletDocumentItem {
  id: string;
  title: string;
  docType: 'Identity Card' | 'Permit' | 'Certificate' | 'Receipt' | 'Health Card' | 'Land/Property Ref' | 'Other';
  issuer: string;
  referenceNumber: string;
  verifiedByGovernment: boolean;
  notes: string;
  syncStatus: 'synced' | 'pending_server_confirmation';
  createdAt: string;
}

export interface SmartQueueTicket {
  id: string;
  ticketNumber: string;
  centerName: string;
  serviceType: string;
  appointmentDate: string;
  estimatedWaitMin: number;
  status: 'waiting' | 'called' | 'completed' | 'pending_server_confirmation';
  createdBy: string;
  createdAt: string;
}

export interface SupplyChainBatch {
  id: string;
  batchCode: string;
  productName: string;
  originFarmOrFactory: string;
  currentLocation: string;
  stage: 'production' | 'warehouse' | 'transport' | 'retail' | 'delivered';
  quantityLabel: string;
  updatedAt: string;
}

export interface BusinessPlanDraft {
  id: string;
  businessName: string;
  sector: string;
  startupBudgetEtb: number;
  monthlyRevenueTargetEtb: number;
  monthlyCostEstimateEtb: number;
  marketStrategy: string;
  createdAt: string;
}

export interface LifeCommandTask {
  id: string;
  title: string;
  category: 'Appointment' | 'Daily Task' | 'Payment Reminder' | 'Education' | 'Work' | 'Document';
  dueDate: string;
  completed: boolean;
  createdAt: string;
}

export interface OneClickServiceBundle {
  id: string;
  bundleName: string;
  stepsCompleted: string[];
  totalSteps: number;
  status: 'draft_offline' | 'submitted_pending_agency' | 'in_review';
  applicantName: string;
  createdAt: string;
}

export interface ClimateAlertItem {
  id: string;
  region: string;
  alertType: 'Rainfall' | 'Drought Watch' | 'Flood Warning' | 'Heat Advisory' | 'Preparedness';
  severity: 'info' | 'watch' | 'urgent';
  sourceAgency: string;
  officialVerified: boolean;
  summary: string;
  issuedAt: string;
}

export interface SignedDocumentRecord {
  id: string;
  documentTitle: string;
  signerName: string;
  signatureHash: string;
  qrCodeRef: string;
  legalScope: 'internal_draft' | 'authorized_institution';
  signedAt: string;
}

export interface InnovationProjectItem {
  id: string;
  title: string;
  builderName: string;
  category: 'App' | 'API' | 'AI Model' | 'Civic Tool' | 'Hardware/IoT';
  summary: string;
  apiOrDemoLink: string;
  createdAt: string;
}

export interface SmartSuiteState {
  walletDocuments: WalletDocumentItem[];
  queueTickets: SmartQueueTicket[];
  supplyBatches: SupplyChainBatch[];
  businessPlans: BusinessPlanDraft[];
  lifeTasks: LifeCommandTask[];
  oneClickBundles: OneClickServiceBundle[];
  climateAlerts: ClimateAlertItem[];
  signedDocuments: SignedDocumentRecord[];
  innovationProjects: InnovationProjectItem[];
}
