export type JobVerificationStatus = 'verified_source' | 'source_not_verified';
export type JobWorkMode = 'onsite' | 'remote' | 'hybrid';

export interface JobSourceRecord {
  id: string;
  name: string;
  sourceType: 'public_json_api' | 'rss_feed' | 'authorized_api' | 'employer_direct';
  feedUrl?: string;
  enabled: boolean;
  verificationLevel: JobVerificationStatus;
  lastSyncedAt?: string;
  lastStatus: 'never_synced' | 'success' | 'failed';
  lastError?: string;
  addedCountLastRun?: number;
}

export interface JobListingRecord {
  id: string;
  fingerprint: string;
  sourceId: string;
  sourceName: string;
  title: string;
  employerName: string;
  locationLabel: string;
  country: string;
  workMode: JobWorkMode;
  employmentType: string;
  experienceLevel?: string;
  salaryText?: string;
  description: string;
  requiredSkills: string[];
  applicationUrl: string;
  verificationStatus: JobVerificationStatus;
  isNew: boolean;
  deadlineDate?: string;
  publishedAt: string;
  scamFlagScore: number;
  scamWarnings: string[];
  isActive: boolean;
  tags: string[];
  createdAt: string;
}

export interface SyncLogRecord {
  id: string;
  sourceId?: string;
  sourceName: string;
  status: 'success' | 'partial' | 'failed';
  discoveredCount: number;
  addedCount: number;
  duplicateCount: number;
  errorMessage?: string;
  syncedAt: string;
}

export interface EmployerProfileRecord {
  id: string;
  ownerAccountId: string;
  organizationName: string;
  country: string;
  city: string;
  websiteUrl?: string;
  contactEmail: string;
  representativeName: string;
  verificationStatus: 'pending_review' | 'verified' | 'suspended';
  createdAt: string;
}

export interface JobApplicantProfile {
  userAccountId: string;
  fullName: string;
  headline: string;
  educationLevel: string;
  experienceYears: number;
  skills: string[];
  preferredLocations: string[];
  languages: string[];
  cvSummary: string;
  updatedAt: string;
}

export interface JobApplicationRecord {
  id: string;
  userAccountId: string;
  jobId: string;
  jobTitle: string;
  employerName: string;
  applicationUrl: string;
  status: 'prepared' | 'opened_external_portal' | 'submitted_confirmed' | 'interview' | 'offer' | 'rejected' | 'withdrawn';
  coverLetter?: string;
  interviewDate?: string;
  notes?: string;
  timeline: Array<{ status: string; note: string; at: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface JobAlertRule {
  id: string;
  userAccountId: string;
  keywords: string[];
  preferredLocation: string;
  remoteOnly: boolean;
  channel: 'in_app' | 'email_pending_provider';
  enabled: boolean;
  createdAt: string;
}

export interface JobReportRecord {
  id: string;
  jobId?: string;
  jobTitle?: string;
  employerName?: string;
  reportedByAccountId: string;
  reportedByName: string;
  reasonCategory: string;
  details: string;
  reviewStatus: 'pending_human_review' | 'reviewed_action_taken' | 'dismissed';
  createdAt: string;
}

export interface JobRadarState {
  sources: JobSourceRecord[];
  listings: JobListingRecord[];
  syncLogs: SyncLogRecord[];
  employers: EmployerProfileRecord[];
  applicantProfiles: JobApplicantProfile[];
  savedJobIdsByUser: Record<string, string[]>;
  applications: JobApplicationRecord[];
  alerts: JobAlertRule[];
  reports: JobReportRecord[];
}

// =====================================================================
// ETHIO LIFE TRANSFORMATION ENGINE X (v4.0)
// =====================================================================
export interface RoadmapPhase {
  dayRange: string;
  title: string;
  focus: string;
  completed: boolean;
  tasks: string[];
}

export interface LifeRoadmapRecord {
  userAccountId: string;
  interests: string[];
  existingSkills: string[];
  educationLevel: string;
  experienceLevel: string;
  availableResources: string;
  goalStatement: string;
  preferredWorkMethod: string;
  plan90Days: RoadmapPhase[];
  starterChecklistCompleted: string[];
  updatedAt: string;
}

export interface SkillTrackEnrollment {
  userAccountId: string;
  trackId: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  completedLessons: string[];
  progressPct: number;
  updatedAt: string;
}

export interface FinancialLedgerEntry {
  id: string;
  userAccountId: string;
  entryType: 'income' | 'expense' | 'saving';
  category: string;
  amountEtb: number;
  note: string;
  entryDate: string;
  createdAt: string;
}

export interface CooperativeGroupRecord {
  id: string;
  name: string;
  sector: string;
  region: string;
  memberCount: number;
  sharedCatalogSummary: string;
  createdByName: string;
  createdAt: string;
}

export interface MentorListingRecord {
  id: string;
  fullName: string;
  expertise: string;
  languages: string[];
  bio: string;
  verificationStatus: 'unverified_self_listed' | 'verified';
  createdAt: string;
}

export interface MentorSessionRequest {
  id: string;
  mentorId: string;
  mentorName: string;
  requesterAccountId: string;
  requesterName: string;
  topic: string;
  preferredDate: string;
  status: 'requested' | 'scheduled' | 'completed';
  createdAt: string;
}

export interface BusinessDocumentDraft {
  id: string;
  userAccountId: string;
  docType:
    | 'Business Plan'
    | 'Invoice Template'
    | 'Receipt Template'
    | 'Quotation'
    | 'Proposal'
    | 'Marketing Plan'
    | 'CV Draft'
    | 'Cover Letter'
    | 'Sales Report';
  title: string;
  bodyText: string;
  legalLabel: 'TEMPLATE_DRAFT';
  createdAt: string;
}

export interface LifeEngineState {
  roadmaps: LifeRoadmapRecord[];
  enrollments: SkillTrackEnrollment[];
  ledgerEntries: FinancialLedgerEntry[];
  cooperatives: CooperativeGroupRecord[];
  mentors: MentorListingRecord[];
  mentorRequests: MentorSessionRequest[];
  documentDrafts: BusinessDocumentDraft[];
}
