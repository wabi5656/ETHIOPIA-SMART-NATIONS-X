/* ============================================================================
 * 1. UEMS – STUDENT BEHAVIOUR & CERTIFICATE INTEGRATION v2.0
 *    (Digital Student Conduct Management)
 * ========================================================================= */

export type BehaviourApprovalStatus =
  | 'draft'
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'returned_for_correction'
  | 'disputed'
  | 'removed';

export type BehaviourCategoryType = 'positive' | 'improvement';

export interface BehaviourCategoryRecord {
  id: string;
  name: string;
  type: BehaviourCategoryType;
  description: string;
  active: boolean;
  createdAt: string;
}

export interface BehaviourEvidenceRecord {
  id: string;
  behaviourRecordId: string;
  studentId: string;
  label: string;
  evidenceType: 'document_note' | 'witness_note' | 'attendance_log' | 'photo_ref' | 'other';
  referenceUrl?: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface BehaviourReviewRecord {
  id: string;
  behaviourRecordId: string;
  studentId: string;
  reviewerName: string;
  reviewerRole: string;
  action:
    | 'under_review'
    | 'approved'
    | 'rejected'
    | 'returned_for_correction'
    | 'clarification_requested'
    | 'administrative_edit'
    | 'disputed';
  previousStatus: BehaviourApprovalStatus;
  newStatus: BehaviourApprovalStatus;
  comment: string;
  reviewedAt: string;
}

export interface BehaviourApprovalRecord {
  id: string;
  behaviourRecordId: string;
  studentId: string;
  decision: 'approved' | 'rejected' | 'returned_for_correction' | 'disputed';
  officialRemarks: string;
  approvedBy: string;
  approvedByRole: string;
  approvedAt: string;
}

export interface BehaviourDisputeRecord {
  id: string;
  behaviourRecordId: string;
  studentId: string;
  requestedBy: string;
  requestedByRole: string;
  reason: string;
  requestedCorrection?: string;
  status: 'open' | 'under_review' | 'resolved_upheld' | 'resolved_amended' | 'resolved_removed';
  resolutionNote?: string;
  resolvedBy?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface StudentBehaviourRecordV2 {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  schoolId: string;
  gradeLevel: string;
  section: string;
  academicYear: string;
  categoryId: string;
  categoryName: string;
  categoryType: BehaviourCategoryType;
  description: string;
  occurrenceDate: string;
  incidentContext: string;
  observationType: 'positive' | 'improvement';
  evidenceSummary?: string;
  teacherRecommendation?: string;
  recordingTeacherId: string;
  recordingTeacherName: string;
  recordingTeacherRole: string;
  visibility: 'public_verified' | 'guardian_and_admin' | 'confidential_admin_only' | 'custom_recipient';
  status: BehaviourApprovalStatus;
  officialAdminRemarks?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  clarificationRequest?: string;
  directPublished?: boolean;
  publishedTo?: Array<'certificate' | 'report_card' | 'transcript'>;
  authorizedRecipients?: string[];
  authorizedPersons?: string[];
  authorizedInstitutions?: string[];
  autoPositiveNarrative?: string;
  removalFeeEtb?: number;
  removedBy?: string;
  removedByRole?: string;
  removedAt?: string;
  removalReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BehaviourRemovalRequest {
  id: string;
  behaviourRecordId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  schoolId: string;
  categoryName: string;
  amountEtb: number;
  currency: 'ETB';
  payerName: string;
  paymentMethod: string;
  transactionReference: string;
  reason: string;
  status: 'pending_verification' | 'verified_and_removed' | 'rejected';
  submittedBy: string;
  submittedByRole: string;
  submittedAt: string;
  verifiedBy?: string;
  verifiedByRole?: string;
  verifiedAt?: string;
  adminNote?: string;
}

export interface CharacterCertificateTemplate {
  id: string;
  name: string;
  schoolName: string;
  headerTitle: string;
  preambleText: string;
  footerTagline: string;
  primaryColor: string;
  accentColor: string;
  includeWatermark: boolean;
  includeSchoolLogo: boolean;
  isDefault: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface StudentCharacterCertificate {
  id: string;
  certificateNumber: string;
  verificationCode: string;
  studentId: string;
  studentUuid: string;
  studentCode: string;
  studentName: string;
  schoolId: string;
  schoolName: string;
  gradeLevel: string;
  section: string;
  academicYear: string;
  templateId: string;
  approvedRecordIds: string[];
  verifiedAssessmentSummary: string;
  positiveHighlights: string[];
  improvementHighlights: string[];
  officialAdminRemarks: string;
  issuedBy: string;
  issuedByRole: string;
  issuedAt: string;
  signatureHash: string;
  visibility: 'verified_public' | 'institution_only' | 'guardian_and_student';
  status: 'valid' | 'revoked';
  studentPhotoDataUrl?: string;
  authorizedPersons?: string[];
  authorizedInstitutions?: string[];
}

export interface CertificateVerificationEntry {
  id: string;
  verificationCode: string;
  certificateNumber: string;
  certificateId: string;
  studentId: string;
  studentName: string;
  schoolName: string;
  academicYear: string;
  issuedAt: string;
  signatureHash: string;
  status: 'valid' | 'revoked';
  verificationCount: number;
  lastVerifiedAt?: string;
}

export interface BehaviourAdminAuditLog {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType:
    | 'behaviour_record'
    | 'behaviour_category'
    | 'behaviour_dispute'
    | 'certificate_template'
    | 'character_certificate'
    | 'behaviour_config'
    | 'behaviour_removal_fee'
    | 'privacy_access';
  entityId: string;
  studentId?: string;
  summary: string;
  timestamp: string;
}

export interface BehaviourModuleConfig {
  teacherEntryEnabled: boolean;
  requireEvidenceForImprovement: boolean;
  directPublishEnabled?: boolean;
  removalFeeEtb?: number;
  authorizedRecipientRoles?: string[];
  authorizedTeacherNames: string[];
  reviewingAdminNames: string[];
  configuredAcademicYears: string[];
  defaultCertificateVisibility: 'verified_public' | 'institution_only' | 'guardian_and_student';
  retentionYears: number;
  allowStudentGuardianDispute: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface StudentBehaviourSuiteData {
  config: BehaviourModuleConfig;
  categories: BehaviourCategoryRecord[];
  records: StudentBehaviourRecordV2[];
  evidence: BehaviourEvidenceRecord[];
  reviews: BehaviourReviewRecord[];
  approvals: BehaviourApprovalRecord[];
  disputes: BehaviourDisputeRecord[];
  removalRequests?: BehaviourRemovalRequest[];
  templates: CharacterCertificateTemplate[];
  certificates: StudentCharacterCertificate[];
  verifications: CertificateVerificationEntry[];
  auditLogs: BehaviourAdminAuditLog[];
}

/* ============================================================================
 * 2. ETHIOPIA SMART NATIONS X — X-BUSINESS 2.0
 *    (Global Employment & Business Development Engine)
 * ========================================================================= */

export type XBusinessSectorType =
  | 'Government'
  | 'Private'
  | 'NGO'
  | 'International'
  | 'Remote'
  | 'Freelance'
  | 'Internship'
  | 'Graduate'
  | 'TVET'
  | 'Teaching'
  | 'Healthcare'
  | 'Engineering'
  | 'Agriculture'
  | 'ICT'
  | 'Business & Admin';

export interface XBusinessJobVacancy {
  id: string;
  jobCode: string;
  title: string;
  companyName: string;
  sector: XBusinessSectorType;
  employmentType: 'Full-time' | 'Part-time' | 'Contract' | 'Remote' | 'Freelance' | 'Internship';
  workLocation: string;
  requiredQualifications: string[];
  requiredSkills: string[];
  requiredExperienceYears: number;
  salaryRangeEtb?: string;
  description: string;
  applicationMethod: string;
  applicationDeadline: string;
  employerVerified: boolean;
  postedBy: string;
  status: 'active' | 'closed' | 'flagged';
  createdAt: string;
}

export interface XBusinessCvProfile {
  id: string;
  userId: string;
  fullName: string;
  educationLevel: string;
  fieldOfStudy: string;
  skills: string[];
  experienceYears: number;
  preferredLocations: string[];
  preferredWorkType: 'Any' | 'On-site' | 'Remote' | 'Hybrid';
  careerInterests: string[];
  summary: string;
  certificateRefs: string[];
  updatedAt: string;
}

export interface XBusinessJobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  companyName: string;
  applicantId: string;
  applicantName: string;
  matchScore: number;
  matchExplanation: string[];
  coverNote: string;
  status: 'submitted' | 'shortlisted' | 'interview_scheduled' | 'placed_employed' | 'withdrawn';
  interviewNote?: string;
  appliedAt: string;
  updatedAt: string;
}

export interface XBusinessStartupPlan {
  id: string;
  ownerName: string;
  businessName: string;
  category: string;
  targetMarket: string;
  customerSegments: string;
  competitors: string;
  marketingStrategy: string;
  startupCostEtb: number;
  monthlyFixedExpenseEtb: number;
  unitPriceEtb: number;
  unitVariableCostEtb: number;
  expectedMonthlyUnits: number;
  expectedMonthlyRevenueEtb: number;
  expectedMonthlyProfitEtb: number;
  breakEvenUnits: number;
  seekingPartners: boolean;
  createdAt: string;
}

export interface XBusinessMarketplaceListing {
  id: string;
  sellerName: string;
  sellerVerified: boolean;
  listingType: 'product' | 'service';
  scope: 'local' | 'national' | 'international';
  category: string;
  title: string;
  description: string;
  priceEtb: number;
  stockQty: number;
  rating: number;
  reviewsCount: number;
  createdAt: string;
}

export interface XBusinessOrder {
  id: string;
  orderNumber: string;
  listingId: string;
  listingTitle: string;
  sellerName: string;
  buyerName: string;
  quantity: number;
  totalEtb: number;
  deliveryStatus: 'pending' | 'packed' | 'in_transit' | 'delivered' | 'return_requested' | 'refunded';
  returnReason?: string;
  createdAt: string;
}

export interface XBusinessInvestmentItem {
  id: string;
  projectTitle: string;
  sector: string;
  organization: string;
  requiredCapitalEtb: number;
  businessModel: string;
  marketOpportunity: string;
  riskNotes: string;
  legalRequirements: string;
  projectStatus: 'open_due_diligence' | 'under_review' | 'closed';
  verifiedInstitution: boolean;
  disclaimer: string;
}

export interface XBusinessFundingProgram {
  id: string;
  institutionName: string;
  programType: 'Bank' | 'Microfinance' | 'Cooperative' | 'Government' | 'Grant' | 'Incubator' | 'Accelerator' | 'Competition';
  programTitle: string;
  eligibility: string;
  requiredDocuments: string[];
  applicationProcedure: string;
  deadline: string;
  officialContact: string;
  feesDisclosure: string;
  verified: boolean;
}

export interface XBusinessFreelanceGig {
  id: string;
  freelancerName: string;
  category: string;
  title: string;
  rateEtb: number;
  portfolioSummary: string;
  rating: number;
  status: 'available' | 'booked';
}

export interface XBusinessSkillCourse {
  id: string;
  title: string;
  provider: string;
  authorizedProvider: boolean;
  track: 'Digital' | 'Business' | 'Entrepreneurship' | 'Financial Literacy' | 'Technical' | 'Language' | 'Leadership';
  durationHours: number;
  freeAccess: boolean;
  enrolledCount: number;
}

export interface XBusinessTradePartner {
  id: string;
  companyName: string;
  country: string;
  tradeType: 'Export' | 'Import' | 'Diaspora Partner' | 'Manufacturer' | 'Distributor' | 'Supplier';
  sector: string;
  verified: boolean;
  contactNote: string;
}

export interface XBusinessAgriListing {
  id: string;
  producerName: string;
  region: string;
  listingType: 'Crop' | 'Livestock' | 'Seeds & Input' | 'Machinery' | 'Storage & Logistics';
  itemName: string;
  quantityLabel: string;
  priceEtb: number;
  priceSource: string;
  reportedDate: string;
}

export interface XBusinessMarketingCampaign {
  id: string;
  businessName: string;
  title: string;
  channel: 'Marketplace Featured' | 'Social Share' | 'Digital Banner' | 'Email/SMS Notice';
  budgetEtb: number;
  isPaidAd: boolean;
  status: 'active' | 'paused' | 'completed';
  createdAt: string;
}

export interface XBusinessMessage {
  id: string;
  fromName: string;
  toName: string;
  subject: string;
  body: string;
  flaggedScam: boolean;
  sentAt: string;
}

export interface XBusinessData {
  jobs: XBusinessJobVacancy[];
  savedJobIds: string[];
  cvProfiles: XBusinessCvProfile[];
  applications: XBusinessJobApplication[];
  startupPlans: XBusinessStartupPlan[];
  marketplaceListings: XBusinessMarketplaceListing[];
  orders: XBusinessOrder[];
  investments: XBusinessInvestmentItem[];
  fundingPrograms: XBusinessFundingProgram[];
  freelanceGigs: XBusinessFreelanceGig[];
  skillCourses: XBusinessSkillCourse[];
  tradePartners: XBusinessTradePartner[];
  agriListings: XBusinessAgriListing[];
  campaigns: XBusinessMarketingCampaign[];
  messages: XBusinessMessage[];
  womenYouthPrograms: Array<{
    id: string;
    title: string;
    focus: 'Women' | 'Youth' | 'Both';
    type: 'Mentorship' | 'Directory' | 'Competition' | 'Grant Info';
    description: string;
    organizer: string;
  }>;
  scamReports: Array<{
    id: string;
    targetRef: string;
    reason: string;
    reportedBy: string;
    status: 'open' | 'reviewed';
    createdAt: string;
  }>;
}

/* ============================================================================
 * 3. ETHIOPIA SMART NATIONS X — X-1.0 / ETHIOPIA 2050
 *    (National Intelligent Development Ecosystem)
 * ========================================================================= */

export interface DevIndicatorRecord {
  id: string;
  sectorCode: string;
  sectorName: string;
  indicatorName: string;
  verifiedValue: string | null; // null renders strictly as "DATA NOT AVAILABLE"
  unit: string;
  baselineYear: string;
  latestReportingDate: string | null;
  nationalTarget: string;
  actualAchievement: string;
  regionalDistribution: string;
  dataSource: string;
  responsibleInstitution: string;
  dataQualityStatus: 'verified' | 'provisional' | 'unavailable';
}

export interface DevGapRecord {
  id: string;
  gapCode: string;
  sector: string;
  location: string;
  evidence: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  rootCauseHypotheses: string;
  responsibleInstitution: string;
  recommendedIntervention: string;
  estimatedResources: string;
  timeline: string;
  expectedResult: string;
  monitoringIndicators: string;
  humanReviewStatus: 'awaiting_review' | 'validated' | 'needs_revision';
  createdAt: string;
}

export interface DevProjectRecord {
  id: string;
  projectCode: string;
  name: string;
  location: string;
  implementingInstitution: string;
  projectManager: string;
  approvedBudgetEtb: number;
  fundingSource: string;
  startDate: string;
  completionDate: string;
  milestones: string[];
  physicalProgressPct: number;
  financialProgressPct: number;
  risks: string;
  challenges: string;
  performanceIndicators: string;
  verificationDocsStatus: 'verified' | 'pending_documents';
  lastReportDate: string;
}

export interface DevCitizenFeedbackRecord {
  id: string;
  trackingCode: string;
  feedbackType: 'feedback' | 'proposal' | 'complaint' | 'survey' | 'needs_assessment';
  sector: string;
  language: 'en' | 'om' | 'am' | 'ti' | 'so' | 'aa';
  anonymous: boolean;
  submitterName: string;
  region: string;
  summary: string;
  status: 'received' | 'in_review' | 'action_planned' | 'resolved';
  createdAt: string;
}

export interface DevPerformanceDimension {
  code: string;
  name: string;
  weightPct: number;
  verifiedScore: number | null; // null shows DATA NOT AVAILABLE
  methodologyNote: string;
}

export interface Ethiopia2050Data {
  indicators: DevIndicatorRecord[];
  gaps: DevGapRecord[];
  projects: DevProjectRecord[];
  citizenFeedback: DevCitizenFeedbackRecord[];
  performanceDimensions: DevPerformanceDimension[];
}
