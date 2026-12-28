export type Language = 'en' | 'om' | 'am';

export type UserRole =
  | 'national_admin'
  | 'regional_admin'
  | 'zonal_admin'
  | 'city_admin'
  | 'school_admin'
  | 'director'
  | 'registrar'
  | 'teacher'
  | 'exam_officer'
  | 'finance'
  | 'student'
  | 'parent'
  | 'university_admin'
  | 'citizen'
  | 'farmer'
  | 'entrepreneur'
  | 'investor'
  | 'researcher'
  | 'healthcare_pro'
  | 'public_servant'
  | 'organization'
  | 'viewer';

export type InstitutionTier =
  | 'kindergarten'
  | 'primary'
  | 'secondary'
  | 'preparatory'
  | 'tvet'
  | 'college'
  | 'university'
  | 'masters'
  | 'phd'
  | 'continuing_education';

export const EDUCATION_LEVELS = [
  'Kindergarten',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
  'TVET',
  'College',
  "Bachelor's Degree",
  "Master's Degree",
  'PhD',
  'Continuing Education',
] as const;

export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export type ModuleKey =
  | 'dashboard'
  | 'national-services'
  | 'agriculture'
  | 'employment'
  | 'education-bridge'
  | 'notifications'
  | 'registration'
  | 'students'
  | 'school-registration'
  | 'institutions'
  | 'teachers'
  | 'classes'
  | 'academics'
  | 'biometric'
  | 'examinations'
  | 'academic-records'
  | 'e-learning'
  | 'ai-assistant'
  | 'national-id'
  | 'certificates'
  | 'parent-comm'
  | 'scholarships'
  | 'finance'
  | 'analytics'
  | 'command-center'
  | 'settings'
  | 'security'
  | 'sector-b'
  | 'sector-h'
  | 'sector-i'
  | 'sector-j'
  | 'sector-l'
  | 'sector-m'
  | 'sector-o'
  | 'sector-p'
  | 'sector-q'
  | 'sector-r'
  | 'sector-s'
  | 'sector-t'
  | 'sector-u'
  | 'sector-v'
  | 'sector-w'
  | 'sector-x'
  | 'sector-y'
  | 'sector-z'
  | 'admin-accounts'
  | 'backup-recovery'
  | 'data-management'
  | 'admin-reports'
  | 'admin-settings'
  | 'smart-call-x'
  | 'global-passport'
  | 'server-status'
  | 'app-analyzer'
  | 'offline-dev-studio'
  | 'master-governance'
  | 'support-center'
  | 'about-legal'
  | 'system-testing'
  | 'fayida-koo'
  | 'uems-infinity'
  | 'super-ecosystem'
  | 'global-network'
  | 'enterprise-control'
  | 'smart-documents'
  | 'attendance-security'
  | 'developer-portal'
  | 'student-behaviour'
  | 'xbusiness'
  | 'ethiopia-2050'
  | 'online-data-storage'
  | 'public-safety-vault'
  | 'device-protect-x'
  | 'ethio-job-radar'
  | 'life-transformation-engine'
  | 'zip-center'
  | 'all-app-zip'
  | 'github-center'
  | 'app-update'
  | 'devops-center'
  | 'student-protection'
  | 'cloud-account-link'
  | 'developer-master-spec'
  | 'work-reports-hub'
  | 'radar-security'
  | 'master-ecosystem'
  | 'national-integrations'
  | 'smart-health-hub'
  | 'smart-transport-hub'
  | 'ethio-smart-transit'
  | 'global-mobility-x'
  | 'smart-education-x'
  | 'smart-radar-x'
  | 'safety-radar-v135'
  | 'qr-attendance-x'
  | 'school-intelligence-v2'
  | 'esnx-v3-brain'
  | 'smart-mark-list'
  | 'install-hub'
  | 'menu-control'
  | 'cost-of-living-tenant'
  | 'tourism-culture-hub'
  | 'ethio-smart-suite';

export type AcademicSubTab =
  | 'mark-list'
  | 'roster'
  | 'transcript'
  | 'transfer-sheet'
  | 'certificate'
  | 'id-card'
  | 'section-analysis'
  | 'behavior'
  | 'student-report'
  | 'report-card'
  | 'med-final-analysis';

export type StudentStatus =
  | 'Active'
  | 'Probation'
  | 'Graduated'
  | 'Suspended'
  | 'pending_payment'
  | 'pending_school_approval'
  | 'Archived';

export type TeacherStatus =
  | 'Active'
  | 'On Leave'
  | 'Visiting'
  | 'pending_payment'
  | 'pending_school_approval';

export type InvoiceStatus = 'Paid' | 'Partial' | 'Pending' | 'Overdue';
export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';
export type AttendanceMethod =
  | 'manual'
  | 'fingerprint'
  | 'face'
  | 'offline_sync'
  | 'uwb_sensor'
  | 'qr_fallback'
  | 'gps_verified';
export type DocumentType = 'roster' | 'transcript' | 'transfer-sheet' | 'certificate' | 'student-report';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface School {
  id: string;
  schoolCode: string;
  name: string;
  institutionTier: InstitutionTier;
  region: string;
  zone: string;
  woreda: string;
  city?: string;
  address: string;
  contactPhone?: string;
  contactEmail?: string;
  status: 'active' | 'inactive';
}

export interface EducationHistoryEntry {
  schoolId: string;
  schoolName: string;
  institutionTier: InstitutionTier;
  academicYear: string;
  gradeLevel: string;
  status: string;
}

export interface NationalIdentityProfile {
  studentUuid: string;
  studentId: string;
  identityType: 'national_id' | 'temporary_edu_id';
  nationalIdMasked?: string;
  temporaryEduId?: string;
  faydaAdapterStatus?: 'not_configured' | 'pending_gateway_verification' | 'temporary_exempt';
  nidVerificationStatus:
    | 'unverified'
    | 'pending_authorized_gateway'
    | 'verified_manual_doc'
    | 'temporary_exempt';
  consentRecorded: boolean;
  guardianConsentRef?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EducationTransferRecord {
  id: string;
  studentUuid: string;
  studentId: string;
  studentName: string;
  fromSchoolId: string;
  fromSchoolName: string;
  toSchoolId: string;
  toSchoolName: string;
  fromTier: InstitutionTier;
  toTier: InstitutionTier;
  gradeCompleted: string;
  targetGrade: string;
  transferReason: string;
  status: 'requested' | 'approved' | 'rejected';
  requestedBy: string;
  approvedBy?: string;
  requestedAt: string;
  approvedAt?: string;
}

export type EsnxSector =
  | 'government'
  | 'agriculture'
  | 'healthcare'
  | 'education'
  | 'employment'
  | 'industry'
  | 'transportation'
  | 'energy'
  | 'environment'
  | 'disaster'
  | 'finance'
  | 'innovation'
  | 'statistics'
  | 'ai'
  | 'transparency';

export interface NationalServiceItem {
  id: string;
  serviceCode: string;
  title: string;
  sector: EsnxSector;
  ministryOrAgency: string;
  summary: string;
  eligibility: string;
  processingTime: string;
  feeEtb: number;
  onlineAvailable: boolean;
  isEssentialPublicService: boolean;
  status: 'pilot_demo' | 'live_uems_bridge' | 'planned_phase_2';
  sourceLabel: 'DEMO DATA' | 'LIVE UEMS X BRIDGE';
}

export interface ServiceRequestRecord {
  id: string;
  trackingCode: string;
  serviceId: string;
  serviceTitle: string;
  sector: EsnxSector;
  applicantName: string;
  applicantRegion: string;
  temporaryServiceId: string;
  summary: string;
  status: 'submitted' | 'in_review' | 'approved' | 'clarification_requested';
  reviewedBy?: string;
  reviewNote?: string;
  humanOversightConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AgriMarketPrice {
  id: string;
  commodity: string;
  category: 'Grain' | 'Pulse' | 'Oilseed' | 'Coffee & Spice' | 'Horticulture' | 'Livestock';
  marketName: string;
  region: string;
  unit: string;
  priceEtb: number;
  trend: 'up' | 'stable' | 'down';
  changePct: number;
  updatedAt: string;
  sourceLabel: 'DEMO DATA';
}

export interface AgriAdvisory {
  id: string;
  title: string;
  region: string;
  cropFocus: string;
  severity: 'advisory' | 'watch' | 'urgent';
  summary: string;
  recommendedAction: string;
  issuedBy: string;
  issuedAt: string;
  sourceLabel: 'DEMO DATA';
}

export interface EmploymentOpportunity {
  id: string;
  code: string;
  title: string;
  organization: string;
  category:
    | 'Digital & ICT'
    | 'Agriculture & Agri-Tech'
    | 'TVET & Manufacturing'
    | 'Healthcare'
    | 'Education'
    | 'Public Service';
  opportunityType: 'job' | 'training' | 'apprenticeship';
  region: string;
  salaryOrStipendEtb?: number;
  deadline: string;
  slots: number;
  status: 'open' | 'closed';
  sourceLabel: 'DEMO DATA';
}

export interface EmploymentApplication {
  id: string;
  opportunityId: string;
  opportunityTitle: string;
  applicantName: string;
  region: string;
  contactInfo: string;
  skillSummary: string;
  status: 'submitted' | 'shortlisted' | 'accepted' | 'clarification_requested';
  reviewedBy?: string;
  reviewNote?: string;
  submittedAt: string;
}

export interface ExternalIntegrationStatus {
  key:
    | 'government_nid'
    | 'payment_gateway'
    | 'messaging_sms'
    | 'ai_assistant'
    | 'agri_telemetry'
    | 'disaster_feed';
  name: string;
  status: 'not_configured' | 'manual_workflow_only' | 'planned_phase_5' | 'configured';
  detail: string;
}

export interface AcademicYearRecord {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status?: 'active' | 'planned' | 'closed';
}

export interface SemesterRecord {
  id: string;
  academicYearId: string;
  name: string;
  status: 'active' | 'closed' | 'upcoming';
}

export interface ClassSectionRecord {
  id: string;
  schoolId: string;
  schoolName?: string;
  gradeLevel: string;
  sectionName: string;
  homeroomTeacherId?: string;
  homeroomTeacherName?: string;
  capacity: number;
}

export interface TeacherAssignmentRecord {
  id: string;
  schoolId: string;
  teacherId: string;
  teacherName: string;
  subjectId: string;
  subjectName: string;
  gradeLevel: string;
  sectionName: string;
  academicYear: string;
}

export type InstitutionScopeLevel =
  | 'federal'
  | 'regional'
  | 'city'
  | 'zonal'
  | 'woreda'
  | 'government_school'
  | 'private_school';

export interface ExaminationRecord {
  id: string;
  schoolId: string;
  schoolName?: string;
  institutionLevel?: InstitutionScopeLevel;
  title: string;
  subjectId: string;
  subjectName: string;
  gradeLevel: string;
  academicYear: string;
  semester: string;
  examDate: string;
  maxScore: number;
  targetRole?: 'student' | 'teacher' | 'all';
  status: 'draft' | 'approved' | 'published' | 'reopened' | 'cancelled' | 'archived' | 'deleted';
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
  publishedBy?: string;
  publishedAt?: string;
  reopenedBy?: string;
  reopenedAt?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  cancelledReason?: string;
  archivedBy?: string;
  archivedAt?: string;
  deletedBy?: string;
  deletedAt?: string;
  deletionReason?: string;
  lastEditedBy?: string;
  lastEditedAt?: string;
}

export interface ExaminationAttemptHistoryEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorUsername?: string;
  actorRole: UserRole;
  action:
    | 'CREATED'
    | 'REGISTERED'
    | 'EDITED'
    | 'SUBMITTED'
    | 'APPROVED'
    | 'REJECTED'
    | 'REOPENED'
    | 'DELETED'
    | 'RESTORED'
    | 'PERMANENTLY_DELETED';
  previousState?: Record<string, unknown>;
  updatedState?: Record<string, unknown>;
  reason?: string;
}

export interface ExaminationAttemptRecord {
  id: string;
  attemptCode: string;
  examinationId: string;
  examinationTitle: string;
  schoolId: string;
  schoolName?: string;
  institutionLevel?: InstitutionScopeLevel;
  participantId: string;
  participantType: 'student' | 'teacher';
  participantName: string;
  gradeLevel?: string;
  section?: string;
  attemptNumber: number;
  score: number;
  maxScore: number;
  status: 'registered' | 'in_progress' | 'submitted' | 'approved' | 'rejected' | 'reopened' | 'deleted';
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedBy?: string;
  updatedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  reopenedBy?: string;
  reopenedAt?: string;
  deletedBy?: string;
  deletedAt?: string;
  deletionReason?: string;
  history: ExaminationAttemptHistoryEntry[];
}

export interface CertificateSignature {
  roleTitle: string;
  signerName: string;
  signedAt: string;
}

export interface CertificateAuditAction {
  id: string;
  action:
    | 'issued'
    | 'school_approved'
    | 'district_verified'
    | 'regional_verified'
    | 'central_verified'
    | 'corrected'
    | 'revoked';
  actorName: string;
  actorRole: UserRole;
  reason: string;
  timestamp: string;
}

export interface DigitalCertificateRecord {
  id: string;
  certificateNumber: string;
  verificationCode: string;
  studentUuid: string;
  studentId: string;
  studentName: string;
  schoolId: string;
  schoolName: string;
  gradeLevel?: string;
  academicYear?: string;
  photoDataUrl?: string;
  certificateType: 'transcript' | 'graduation_certificate' | 'achievement';
  title: string;
  academicSummary: string;
  issuedBy: string;
  issuedAt: string;
  status: 'valid' | 'revoked';
  signatureHash: string;
  locked?: boolean;
  approvalStage?:
    | 'pending_school'
    | 'school_approved'
    | 'district_verified'
    | 'regional_verified'
    | 'central_verified';
  districtVerifiedBy?: string;
  regionalVerifiedBy?: string;
  centralVerifiedBy?: string;
  authorizedSignatures?: CertificateSignature[];
  correctionReason?: string;
  supersededById?: string;
  history?: CertificateAuditAction[];
}

export interface ScholarshipProgram {
  id: string;
  title: string;
  provider: string;
  targetLevel: string;
  awardAmountEtb: number;
  deadline: string;
  status: 'open' | 'closed';
}

export interface ScholarshipApplication {
  id: string;
  programId: string;
  programTitle: string;
  studentUuid: string;
  studentId: string;
  studentName: string;
  schoolId: string;
  gpaOrAverage: number;
  statement: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  submittedAt: string;
}

export interface AiAssistanceEntry {
  id: string;
  userId: string;
  userName: string;
  role: UserRole;
  domain?: 'education' | 'national_services' | 'agriculture' | 'economy';
  taskType:
    | 'lesson_explanation'
    | 'study_notes'
    | 'practice_questions'
    | 'lesson_plan'
    | 'progress_analysis'
    | 'public_service_navigation'
    | 'agricultural_advisory'
    | 'economic_analysis'
    | 'document_classification'
    | 'predictive_analytics'
    | 'assessment_generation'
    | 'automatic_grading'
    | 'multilingual_translation'
    | 'voice_assistant'
    | 'institutional_decision_support';
  language: Language | 'ti';
  subject: string;
  prompt: string;
  response: string;
  uncertaintyNote?: string;
  humanReviewRequired?: boolean;
  educatorReviewed: boolean;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface SyncLogEntry {
  id: string;
  syncedAt: string;
  actor: string;
  syncedCount: number;
  conflictCount: number;
  summary: string;
}

export interface PublicUserAccount {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: Exclude<UserRole, 'viewer'>;
  schoolId?: string;
  status: 'active' | 'locked' | 'blocked';
  mfaEnabled: boolean;
  createdAt: string;
}

export interface PaymentSettings {
  bankName: string;
  accountNumber: string;
  studentFee: number;
  teacherFee: number;
  updatedBy?: string;
  updatedAt: string;
}

export interface RegistrationPayment {
  id: string;
  schoolId: string;
  personType: 'student' | 'teacher';
  personId: string;
  personName: string;
  username: string;
  amount: number;
  currency: 'ETB';
  bankName: string;
  paymentReference: string;
  status: 'pending' | 'verified' | 'rejected';
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
}

export interface BiometricDevice {
  id: string;
  schoolId: string;
  deviceCode: string;
  deviceName: string;
  deviceType: 'fingerprint' | 'face' | 'multi';
  status: 'active' | 'disabled';
  lastSeenAt?: string;
  createdAt: string;
}

export interface BiometricConsent {
  id: string;
  schoolId: string;
  studentId: string;
  guardianName: string;
  guardianRelationship: string;
  consentStatus: 'granted' | 'withdrawn';
  consentMethod: 'signed_form' | 'in_person' | 'verified_digital';
  recordedBy: string;
  consentedAt: string;
  withdrawnAt?: string;
}

export interface StudentBiometric {
  id: string;
  schoolId: string;
  studentId: string;
  method: 'fingerprint' | 'face';
  vendorReference: string;
  status: 'active' | 'revoked';
  createdAt: string;
}

export interface Student {
  id: string;
  studentUuid: string;
  schoolId: string;
  studentCode: string;
  username?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  fullName: string;
  dateOfBirth?: string;
  gender: 'Female' | 'Male';
  gradeLevel: string;
  section: string;
  academicYear: string;
  parentUserId?: string;
  guardianName: string;
  guardianPhone: string;
  email: string;
  enrollmentDate: string;
  status: StudentStatus;
  photoDataUrl?: string;
  studentNumber?: string;
  identityType?: 'national_id' | 'temporary_edu_id';
  nationalIdMasked?: string;
  temporaryEduId?: string;
  educationHistory?: EducationHistoryEntry[];
  approvedBy?: string;
  approvedAt?: string;
  // Permanent Student Registration Protection metadata
  isArchived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archivedByRole?: UserRole;
  archiveReason?: string;
  previousStatus?: StudentStatus;
  integrityHash?: string;
  protectedFieldsLocked?: boolean;
}

export interface Teacher {
  id: string;
  schoolId: string;
  staffCode: string;
  username?: string;
  fullName: string;
  department: string;
  subjects: string[];
  assignedClasses: string[];
  qualification: string;
  email: string;
  phone: string;
  weeklyHours: number;
  status: TeacherStatus;
  approvedBy?: string;
  approvedAt?: string;
}

export interface SubjectItem {
  id: string;
  code: string;
  name: string;
  department: string;
}

export interface ContinuousAssessmentBreakdown {
  assessment: number; // default /5
  quiz: number; // default /5
  classActivity: number; // default /10
  examination: number; // default /5
  presentation: number; // default /10
  project: number; // default /5 -> total 40
}

export interface MarkEntry {
  id: string;
  schoolId: string;
  examinationId?: string;
  studentId: string;
  subjectId: string;
  subjectName: string;
  academicYear: string;
  term: string;
  assessment: string;
  score: number;
  maxScore: number;
  letterGrade?: string;
  published?: boolean;
  submissionStatus?: 'draft' | 'submitted' | 'approved' | 'rejected';
  caBreakdown?: ContinuousAssessmentBreakdown;
  midScore?: number;
  finalScore?: number;
  rejectionReason?: string;
  previousScore?: number;
  approvedBy?: string;
  approvedAt?: string;
  enteredBy: string;
  updatedAt: string;
}

export interface BehaviourNote {
  id: string;
  schoolId: string;
  studentId: string;
  category: 'Commendation' | 'Attendance Follow-up' | 'Academic Support' | 'Conduct';
  characterGrade?: 'A' | 'B' | 'C';
  subjectOrContext?: string;
  factualNote: string;
  followUp?: string;
  visibility: 'parent_director_admin' | 'director_admin_only';
  reviewStatus?: 'pending' | 'approved' | 'rejected' | 'correction_requested';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  studentFeedback?: string;
  includeInOfficialDocs?: boolean;
  directPublished?: boolean;
  linkedBehaviourRecordId?: string;
  autoPositiveStatement?: string;
  removedBy?: string;
  removedAt?: string;
  removalFeeEtb?: number;
  enteredBy: string;
  createdAt: string;
}

export interface DocumentApproval {
  id: string;
  schoolId: string;
  studentId: string;
  documentType: 'transfer-sheet' | 'certificate';
  status: ApprovalStatus;
  requestedBy: string;
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface FeeInvoice {
  id: string;
  schoolId: string;
  invoiceNumber: string;
  studentId: string;
  term: string;
  category: 'Tuition' | 'Laboratory' | 'Library & ICT' | 'Transport' | 'Examination';
  amountDue: number;
  amountPaid: number;
  dueDate: string;
  status: InvoiceStatus;
  lastPaymentDate?: string;
}

export interface FinanceTransaction {
  id: string;
  schoolId: string;
  transactionType: 'income' | 'expense';
  category: string;
  description: string;
  amount: number;
  currency: 'ETB' | 'USD';
  transactionDate: string;
  enteredBy: string;
}

export interface Course {
  id: string;
  schoolId: string;
  title: string;
  description: string;
  grade: string;
  teacherName: string;
  createdAt: string;
}

export interface LearningResource {
  id: string;
  courseId: string;
  title: string;
  resourceType: 'Digital Book' | 'Lecture Notes' | 'Video Lesson' | 'Lab Guide';
  resourceUrl: string;
  offlineCached?: boolean;
  createdAt: string;
}

export interface CourseAssignment {
  id: string;
  courseId: string;
  title: string;
  instructions: string;
  dueAt: string;
  maxPoints: number;
}

export interface AttendanceRecord {
  id: string;
  schoolId: string;
  studentId: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  method?: AttendanceMethod;
  deviceId?: string;
  status: AttendanceStatus;
}

export interface AcademicNotice {
  id: string;
  schoolId: string;
  title: string;
  category: 'Academic' | 'Finance' | 'Examination' | 'Administration';
  date: string;
  author: string;
  summary: string;
}

export interface NotificationItem {
  id: string;
  schoolId: string;
  recipientRole: UserRole;
  recipientParentId?: string;
  title: string;
  message: string;
  relatedStudentId?: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  schoolId?: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
  previousHash?: string;
  entryHash?: string;
  createdAt: string;
}

export interface ApplicationLinkConfig {
  url: string;
  label: string;
  status: 'active' | 'unreachable' | 'unverified';
  httpStatus?: number;
  lastCheckedAt?: string;
  lastError?: string;
  updatedBy?: string;
}

export interface UserProfileRecord {
  id: string;
  accountId: string;
  username: string;
  fullName: string;
  role: Exclude<UserRole, 'viewer'>;
  region: string;
  sectorFocus: string;
  bio: string;
  skillsSummary: string;
  organizationName?: string;
  consentProfileSharing: boolean;
  consentSkillsPassport: boolean;
  dataMinimizationEnabled: boolean;
  verificationStatus: 'verified_account' | 'pending_verification' | 'unverified';
  updatedAt: string;
}

export interface SkillsPassportRecord {
  id: string;
  passportCode: string;
  userId: string;
  fullName: string;
  role: Exclude<UserRole, 'viewer'>;
  educationLevel: string;
  verifiedCredentialsSummary: string;
  skills: string[];
  consentGranted: boolean;
  uemsStudentUuid?: string;
  issuedAt: string;
}

export interface InnovationListing {
  id: string;
  code: string;
  track: 'innovation' | 'research' | 'investment';
  title: string;
  proposerName: string;
  organization: string;
  region: string;
  sector: string;
  stage: 'Idea' | 'Prototype' | 'Pilot' | 'Scale-Up' | 'Research Paper';
  summary: string;
  fundingNeededEtb?: number;
  status: 'submitted' | 'featured' | 'partner_review';
  createdAt: string;
  sourceLabel: 'DEMO DATA';
}

export interface PublicProjectItem {
  id: string;
  projectCode: string;
  title: string;
  sector: string;
  region: string;
  implementingAgency: string;
  budgetEtb: number;
  progressPct: number;
  status: 'planned' | 'in_progress' | 'completed' | 'delayed';
  expectedCompletion: string;
  updatedAt: string;
  sourceLabel: 'DEMO DATA';
}

export interface WaterReportItem {
  id: string;
  reportCode: string;
  stationOrSite: string;
  region: string;
  resourceType: 'River Basin' | 'Community Borehole' | 'Reservoir' | 'Urban Supply';
  qualityStatus: 'safe' | 'advisory' | 'critical';
  issueSummary: string;
  reportedBy: string;
  status: 'open' | 'investigating' | 'resolved';
  reportedAt: string;
  sourceLabel: 'DEMO DATA';
}

export interface CitizenFeedbackItem {
  id: string;
  ticketCode: string;
  category: 'suggestion' | 'service_issue' | 'complaint' | 'compliment';
  sector: string;
  region: string;
  submitterName: string;
  subject: string;
  details: string;
  status: 'received' | 'in_review' | 'resolved';
  officerResponse?: string;
  respondedBy?: string;
  createdAt: string;
}

export interface LocalProductItem {
  id: string;
  sku: string;
  name: string;
  producerName: string;
  category: 'Agri-Produce' | 'Textiles & Leather' | 'Handicrafts' | 'Clean Tech' | 'Food Processing';
  region: string;
  unit: string;
  priceEtb: number;
  inStock: boolean;
  createdAt: string;
  sourceLabel: 'DEMO DATA';
}

export interface TourismSiteItem {
  id: string;
  siteCode: string;
  name: string;
  region: string;
  category: 'UNESCO Heritage' | 'National Park' | 'Cultural & Historical' | 'Eco-Tourism';
  heritageStatus: string;
  summary: string;
  bestSeason: string;
  sourceLabel: 'DEMO DATA';
}

export interface CustomLanguagePack {
  code: string;
  name: string;
  nativeName: string;
  direction: 'ltr' | 'rtl';
  translations: Record<string, string>;
  updatedBy: string;
  updatedAt: string;
}

export interface TranslationOverrideRecord {
  id: string;
  lang: string;
  key: string;
  value: string;
  dialectNote?: string;
  reviewedBy: string;
  reviewedAt: string;
}

export interface CallXMessage {
  id: string;
  roomId: string;
  fromAccountId: string;
  fromName: string;
  toAccountId?: string;
  groupId?: string;
  messageType: 'text' | 'audio_note' | 'image_meta' | 'document_meta';
  content: string;
  attachmentName?: string;
  attachmentSizeKb?: number;
  encryptedTransport: boolean;
  createdAt: string;
  readBy: string[];
}

export interface CallXCallRecord {
  id: string;
  callCode: string;
  callerAccountId: string;
  callerName: string;
  calleeAccountId?: string;
  calleeName?: string;
  groupId?: string;
  callType: 'voice' | 'video' | 'group_voice' | 'group_video';
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined';
  lowBandwidthMode: boolean;
  recordingConsentGiven: boolean;
  durationSec: number;
  bytesTransferredEstimate: number;
  startedAt: string;
  endedAt?: string;
}

export interface CallXGroup {
  id: string;
  name: string;
  region: string;
  creatorAccountId: string;
  memberAccountIds: string[];
  createdAt: string;
}

export interface CallXSafetyRecord {
  id: string;
  reporterAccountId: string;
  targetAccountId: string;
  action: 'block' | 'report';
  reason?: string;
  createdAt: string;
}

export interface TelecomGatewayConfig {
  status: 'not_configured' | 'configured';
  providerName: string;
  sipDomain?: string;
  detail: string;
}

export interface DeviceSessionInfo {
  jti: string;
  sub: string;
  username?: string;
  userName: string;
  role: UserRole;
  deviceLabel: string;
  issuedAt: string;
  expiresAt: string;
  active: boolean;
}

export interface ServerErrorLog {
  id: string;
  level: 'error' | 'warn';
  path: string;
  code: string;
  message: string;
  timestamp: string;
}

export interface FaydaTestVerifyResult {
  status: 'TEST VERIFIED' | 'VERIFIED';
  badge: string;
  adapterMode: 'demo_test_adapter' | 'official_oidc';
  simulated: boolean;
  maskedReference: string;
  disclosure: string;
  verifiedAt: string;
}

export interface FaydaVerificationLogEntry {
  id: string;
  accountId: string;
  adapterName: string;
  simulated: boolean;
  outcome: string;
  maskedReference: string;
  createdAt: string;
}

export interface SystemModuleFlag {
  key: 'national_identity' | 'uems_nsid' | 'global_passport' | 'smart_call_x' | 'ai_assistant' | 'offline_sync';
  name: string;
  enabled: boolean;
  adapterMode: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface InfrastructureCostItem {
  id: string;
  category: 'Hosting & Compute' | 'PostgreSQL Database' | 'Object Storage & Backups' | 'Messaging & WebRTC' | 'Security & TLS';
  provider: string;
  monthlyUsd: number;
  billingStatus: 'active' | 'planned' | 'sandbox_free_tier';
  notes: string;
  updatedAt: string;
}

export interface InternationalUniversityItem {
  id: string;
  name: string;
  country: string;
  region: string;
  levelsSupported: string[];
  acceptsDigitalPassport: boolean;
  scholarshipAvailable: boolean;
  researchFocus: string;
  portalUrl: string;
}

export interface GlobalPassportPortfolioItem {
  id: string;
  studentUuid: string;
  accountId?: string;
  itemType: 'course' | 'training' | 'research' | 'international_course' | 'skill_badge';
  title: string;
  provider: string;
  educationLevel: string;
  completedDate: string;
  credits?: number;
  verificationCode: string;
}

export interface PassportShareConsentItem {
  id: string;
  studentUuid: string;
  recipientOrg: string;
  sharedScopes: string[];
  active: boolean;
  updatedAt: string;
}

export interface ConsentRecordItem {
  id: string;
  accountId: string;
  scope: string;
  granted: boolean;
  purpose: string;
  updatedAt: string;
}

export interface WorkspaceData {
  institutionName: string;
  academicYear: string;
  currentTerm: string;
  banks: string[];
  paymentSettings: PaymentSettings;
  appLinkConfig: ApplicationLinkConfig;
  integrations: ExternalIntegrationStatus[];
  customLanguages: CustomLanguagePack[];
  translationOverrides: TranslationOverrideRecord[];
  callxMessages: CallXMessage[];
  callxCalls: CallXCallRecord[];
  callxGroups: CallXGroup[];
  callxSafety: CallXSafetyRecord[];
  telecomGateway: TelecomGatewayConfig;
  moduleFlags?: SystemModuleFlag[];
  infrastructureCosts?: InfrastructureCostItem[];
  internationalUniversities?: InternationalUniversityItem[];
  passportPortfolios?: GlobalPassportPortfolioItem[];
  passportShareConsents?: PassportShareConsentItem[];
  consentRecords?: ConsentRecordItem[];
  faydaDemoLogs?: FaydaVerificationLogEntry[];
  esnxServices: NationalServiceItem[];
  esnxServiceRequests: ServiceRequestRecord[];
  agriPrices: AgriMarketPrice[];
  agriAdvisories: AgriAdvisory[];
  employmentOpportunities: EmploymentOpportunity[];
  employmentApplications: EmploymentApplication[];
  userProfiles: UserProfileRecord[];
  skillsPassports: SkillsPassportRecord[];
  innovationListings: InnovationListing[];
  publicProjects: PublicProjectItem[];
  waterReports: WaterReportItem[];
  citizenFeedback: CitizenFeedbackItem[];
  localProducts: LocalProductItem[];
  tourismSites: TourismSiteItem[];
  schools: School[];
  nationalIdentities: NationalIdentityProfile[];
  transfers: EducationTransferRecord[];
  academicYears: AcademicYearRecord[];
  semesters: SemesterRecord[];
  sections: ClassSectionRecord[];
  teacherAssignments: TeacherAssignmentRecord[];
  examinations: ExaminationRecord[];
  examinationAttempts?: ExaminationAttemptRecord[];
  certificates: DigitalCertificateRecord[];
  scholarshipPrograms: ScholarshipProgram[];
  scholarshipApplications: ScholarshipApplication[];
  aiLogs: AiAssistanceEntry[];
  syncLogs: SyncLogEntry[];
  userAccounts: PublicUserAccount[];
  students: Student[];
  teachers: Teacher[];
  registrationPayments: RegistrationPayment[];
  biometricDevices: BiometricDevice[];
  biometricConsents: BiometricConsent[];
  studentBiometrics: StudentBiometric[];
  subjects: SubjectItem[];
  marks: MarkEntry[];
  behaviourNotes: BehaviourNote[];
  documentApprovals: DocumentApproval[];
  invoices: FeeInvoice[];
  financeTransactions: FinanceTransaction[];
  courses: Course[];
  learningResources: LearningResource[];
  assignments: CourseAssignment[];
  attendance: AttendanceRecord[];
  notices: AcademicNotice[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  idCards?: StudentIdCardRecord[];
  assessmentConfigs?: AssessmentConfiguration[];
  gradingRules?: GradingRule[];
  adminHierarchy?: AdminHierarchyNode[];
  adminCreationRequests?: AdminCreationRequest[];
  hierarchicalComments?: HierarchicalComment[];
  centralCommentArchive?: CentralCommentArchiveEvent[];
  outboxEvents?: OutboxEventRecord[];
  moduleGovernance?: ModuleGovernanceRecord[];
  moduleAssignments?: ModuleAssignmentRecord[];
  supportTickets?: SupportTicketRecord[];
  markChangeHistory?: MarkChangeHistoryEntry[];
  identityFraudIncidents?: IdentityFraudIncident[];
  systemTestingState?: SystemTestingSandboxState;
  fayidaKoo?: FayidaKooWorkspace;
  serverErrorLogs?: ServerErrorLog[];
  identityAppeals?: IdentityCorrectionAppeal[];
  bleCalibrations?: BleSchoolCalibration[];
  studentBleTokens?: PublicStudentBleToken[];
  smartAttendanceSessions?: SmartAttendanceSession[];
  smartAttendanceEntries?: SmartAttendanceEntry[];
  attendanceAudioAlerts?: AttendanceAudioAlertEvent[];
  territorialUnits?: TerritorialUnit[];
  nationalInstitutions?: NationalInstitutionRecord[];
  universalEmployees?: UniversalEmployeeRecord[];
  employeeMovements?: EmployeeMovementRecord[];
  employeeActivities?: EmployeeActivityEntry[];
  smartScoreBoxes?: SmartScoreBoxEntry[];
  infinityApprovals?: InfinityApprovalRequest[];
  globalTenants?: GlobalTenantRecord[];
  globalCustomRoles?: GlobalCustomRole[];
  dynamicPermissionGrants?: DynamicPermissionGrant[];
  emergencyAccessLogs?: EmergencyAccessLog[];
  approvalWorkflowConfigs?: ApprovalWorkflowConfig[];
  universalApprovalRequests?: UniversalApprovalRequest[];
  frontendErrorReports?: FrontendErrorReport[];
  signedReleaseProposals?: SignedReleaseProposal[];
  backupSnapshots?: EncryptedBackupSnapshot[];
  attendanceSensorConfigs?: AttendanceSensorConfig[];
  attendanceSensorEvents?: AttendanceSensorEvent[];
  superEcosystem?: SuperEcosystemData;
  globalNetwork?: GlobalNetworkData;
  enterprise?: EnterpriseData;
  studentBehaviourSuite?: import('./behaviourBusiness2050.ts').StudentBehaviourSuiteData;
  xbusiness?: import('./behaviourBusiness2050.ts').XBusinessData;
  ethiopia2050?: import('./behaviourBusiness2050.ts').Ethiopia2050Data;
  studentProtection?: StudentProtectionSummary;
}

export interface AssessmentConfiguration {
  id: string;
  schoolId: string;
  academicYear: string;
  name: string;
  totalScale: 40 | 60 | 100;
  components: {
    assessment: number;
    quiz: number;
    classActivity: number;
    examination: number;
    presentation: number;
    project: number;
  };
  updatedBy: string;
  updatedAt: string;
}

export interface GradingRule {
  id: string;
  minScore: number;
  maxScore: number;
  label: string;
  letterGrade: string;
  gpaPoints: number;
}

export interface StudentIdCardRecord {
  id: string;
  cardNumber: string;
  verificationCode: string;
  studentId: string;
  studentUuid: string;
  studentName: string;
  photoDataUrl?: string;
  schoolId: string;
  schoolName: string;
  gradeLevel: string;
  section: string;
  academicYear: string;
  issuedBy: string;
  issuedAt: string;
  expiresAt: string;
  status: 'valid' | 'revoked';
  approvalStage?:
    | 'pending_school'
    | 'school_approved'
    | 'district_verified'
    | 'regional_verified'
    | 'central_verified';
  approvedBy?: string;
  approvedAt?: string;
  districtVerifiedBy?: string;
  regionalVerifiedBy?: string;
  centralVerifiedBy?: string;
  version?: number;
  correctionHistory?: Array<{
    id: string;
    action: 'issued' | 'approved' | 'verified' | 'corrected' | 'revoked';
    actorName: string;
    actorRole: UserRole;
    reason: string;
    timestamp: string;
  }>;
}

export interface AdminHierarchyNode {
  adminUuid: string;
  code: string; // e.g., ADMIN-A, ADMIN-B, ADMIN-B1
  fullName: string;
  email: string;
  roleTitle: string;
  scopeType: 'GLOBAL' | 'REGION' | 'ZONE' | 'CITY' | 'SCHOOL';
  scopeName: string;
  parentAdminUuid: string | null;
  hierarchyLevel: number;
  hierarchyPath: string[];
  delegationGrantedByA: boolean;
  canCreateSubAdmins: boolean;
  status: 'ACTIVE' | 'PENDING_APPROVAL' | 'SUSPENDED' | 'REVOKED';
  createdAt: string;
}

export interface AdminCreationRequest {
  id: string;
  requestedByAdminUuid: string;
  proposedParentAdminUuid: string;
  proposedCode: string;
  fullName: string;
  email: string;
  roleTitle: string;
  scopeType: 'REGION' | 'ZONE' | 'CITY' | 'SCHOOL';
  scopeName: string;
  canCreateSubAdminsRequested: boolean;
  justification: string;
  status: 'PENDING_ADMIN_A_APPROVAL' | 'APPROVED' | 'REJECTED';
  reviewedByAdminUuid?: string;
  reviewNote?: string;
  createdAdminUuid?: string;
  createdAt: string;
  reviewedAt?: string;
}

export type CommentStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'RECEIVED'
  | 'UNDER_REVIEW'
  | 'REPLIED'
  | 'FORWARDED'
  | 'ESCALATED'
  | 'RESOLVED'
  | 'REJECTED'
  | 'ARCHIVED'
  | 'DELETION_REQUESTED'
  | 'SOFT_DELETED';

export interface HierarchicalComment {
  commentUuid: string;
  parentCommentUuid: string | null;
  threadRootUuid: string;
  senderAdminUuid: string;
  senderCode: string;
  senderName: string;
  senderHierarchyPath: string[];
  recipientChain: string[];
  subject: string;
  body: string;
  category: 'ACADEMIC' | 'OPERATIONS' | 'DISCIPLINE' | 'SECURITY' | 'SUPPORT' | 'GENERAL';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
  status: CommentStatus;
  localSoftDeleted?: boolean;
  localDeletedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CentralCommentArchiveEvent {
  archiveEventUuid: string;
  commentUuid: string;
  threadRootUuid: string;
  actionType:
    | 'CREATED'
    | 'REPLIED'
    | 'FORWARDED'
    | 'STATUS_CHANGED'
    | 'DELETION_REQUESTED'
    | 'SOFT_DELETED';
  actorAdminUuid: string;
  actorCode: string;
  recipientChain: string[];
  payloadSnapshot: Record<string, unknown>;
  payloadSha256: string;
  previousArchiveHash: string;
  eventHash: string;
  recordedAt: string;
}

export interface OutboxEventRecord {
  id: string;
  eventType: string;
  entityUuid: string;
  deliveryStatus: 'PENDING' | 'DELIVERED' | 'FAILED';
  attempts: number;
  lastAttemptAt?: string;
  createdAt: string;
}

export type ModuleLifecycleStatus =
  | 'DEVELOPMENT'
  | 'TESTING'
  | 'SECURITY_REVIEW'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'ACTIVE'
  | 'MAINTENANCE'
  | 'SUSPENDED'
  | 'DISABLED'
  | 'ARCHIVED';

export type RbacPermission =
  | 'VIEW'
  | 'CREATE'
  | 'EDIT'
  | 'DELETE'
  | 'APPROVE'
  | 'REJECT'
  | 'EXPORT'
  | 'MANAGE_USERS'
  | 'MANAGE_ADMINS'
  | 'MANAGE_MODULES'
  | 'FULL_CONTROL';

export interface ModuleGovernanceRecord {
  moduleKey: ModuleKey;
  displayName: string;
  category: 'SECTOR_AZ' | 'SYSTEM_ADMIN' | 'UEMS_CORE' | 'SUPPORT';
  routePath: string;
  lifecycleStatus: ModuleLifecycleStatus;
  testsPassed: boolean;
  securityApproved: boolean;
  approvedBy?: string;
  approvedAt?: string;
  updatedAt: string;
}

export interface ModuleAssignmentRecord {
  id: string;
  assigneeAccountId?: string;
  assigneeUsername: string;
  assigneeAdminUuid?: string;
  moduleKey: ModuleKey;
  permissions: RbacPermission[];
  scopeRegion?: string;
  expiresAt?: string;
  active: boolean;
  assignedBy: string;
  createdAt: string;
}

export type SupportTicketStatus =
  | 'OPEN'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'WAITING_FOR_USER'
  | 'RESOLVED'
  | 'CLOSED';

export interface SupportTicketMessage {
  id: string;
  senderAccountId: string;
  senderName: string;
  senderRole: UserRole;
  message: string;
  createdAt: string;
}

export interface SupportTicketRecord {
  id: string;
  ticketCode: string;
  creatorAccountId: string;
  creatorUsername: string;
  creatorName: string;
  category: 'BUG_REPORT' | 'FEATURE_REQUEST' | 'ACCOUNT_RECOVERY' | 'MODULE_HELP' | 'USER_GUIDE';
  relatedModuleKey?: ModuleKey;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  subject: string;
  description: string;
  status: SupportTicketStatus;
  assignedOfficerId?: string;
  assignedOfficerName?: string;
  messages: SupportTicketMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AuthState {
  configured: boolean;
  envManaged: boolean;
  authenticated: boolean;
  mfaEnabled: boolean;
  ownerVerified?: boolean;
  hasRegisteredAccounts?: boolean;
  hasUserAccounts?: boolean;
  hasOwnerAccount?: boolean;
  setupTokenRequired?: boolean;
  role: UserRole;
  userId?: string;
  userName: string;
  username?: string;
  schoolId?: string;
  parentUserId?: string;
  preferredLanguage?: string;
  expiresAt?: number;
}

// =========================================================================
// UEMS NATIONAL EDITION: AUDIT HISTORY, QR FRAUD PREVENTION, SYSTEM TESTING
// =========================================================================

export interface MarkChangeHistoryEntry {
  id: string;
  markId: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  subjectId: string;
  subjectName: string;
  academicYear: string;
  term: string;
  assessment: string;
  previousScore: number | null;
  newScore: number;
  maxScore: number;
  submissionStatus: string;
  changedBy: string;
  changedByRole: UserRole;
  changedAt: string;
  reason?: string;
}

export type FraudIncidentType =
  | 'duplicate_id'
  | 'expired_card'
  | 'invalid_qr'
  | 'photo_mismatch'
  | 'proxy_id_holder'
  | 'impossible_multi_station'
  | 'unauthorized_transfer';

export interface IdentityFraudIncident {
  id: string;
  schoolId: string;
  stationCode: string;
  scannedCode: string;
  studentId?: string;
  studentUuid?: string;
  registeredStudentName?: string;
  suspectedHolderStudentId?: string;
  suspectedHolderName?: string;
  suspectedHolderCode?: string;
  suspectedHolderGradeSection?: string;
  aiHolderAnalysis?: string;
  aiModel?: string;
  incidentType: FraudIncidentType;
  severity: 'medium' | 'high' | 'critical';
  description: string;
  detectedBy: string;
  detectedAt: string;
  status: 'pending_human_review' | 'cleared' | 'confirmed_fraud';
  reviewedBy?: string;
  reviewedAt?: string;
  resolutionNote?: string;
}

export interface SystemTestingRunLog {
  id: string;
  executedBy: string;
  executedAt: string;
  mode: 'SYSTEM_TESTING_ISOLATED';
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  latencyMs: number;
  liveDbMutated: boolean;
  summary: string;
  checks: Array<{
    key: string;
    label: string;
    passed: boolean;
    detail: string;
  }>;
}

export interface SystemReleaseDecision {
  id: string;
  versionTag: string;
  decision: 'APPROVED' | 'REJECTED';
  decidedBy: string;
  decidedAt: string;
  note: string;
}

export interface SystemTestingSandboxState {
  active: boolean;
  testingRuns: SystemTestingRunLog[];
  releaseDecisions: SystemReleaseDecision[];
  sandboxDemoAccounts: Array<{
    id: string;
    name: string;
    role: UserRole;
    schoolName: string;
    status: string;
  }>;
}

// =========================================================================
// FAYIDA KOO: UNIFIED SOCIAL, MEDIA, COMMUNITIES & DIGITAL ECOSYSTEM
// =========================================================================

export interface FayidaKooProfile {
  accountId: string;
  username: string;
  handle: string;
  displayName: string;
  role: UserRole;
  bio: string;
  avatarUrl?: string;
  coverBannerTone: 'emerald' | 'indigo' | 'amber' | 'slate';
  verified: boolean;
  minorSafetyMode: boolean;
  privacyLevel: 'public' | 'community_only' | 'private';
  followersCount: number;
  followingCount: number;
  savedPostIds: string[];
  subscribedChannelIds: string[];
  joinedCommunityIds: string[];
  notificationPrefs: {
    socialInteractions: boolean;
    communityUpdates: boolean;
    liveBroadcasts: boolean;
    quietHoursEnabled: boolean;
    quietHoursRange: string;
  };
  updatedAt: string;
}

export interface FayidaKooComment {
  id: string;
  authorAccountId: string;
  authorName: string;
  authorHandle: string;
  content: string;
  createdAt: string;
}

export interface FayidaKooPost {
  id: string;
  authorAccountId: string;
  authorName: string;
  authorHandle: string;
  authorRole: UserRole;
  authorVerified: boolean;
  postType: 'text' | 'photo' | 'video' | 'file' | 'short';
  content: string;
  mediaTitle?: string;
  mediaUrl?: string;
  captionsText?: string;
  fileAssetId?: string;
  fileName?: string;
  fileExt?: string;
  fileSizeKb?: number;
  hashtags: string[];
  mentions: string[];
  communityId?: string;
  visibility: 'public' | 'community' | 'followers';
  likesCount: number;
  likedBy: string[];
  reactions: Record<'like' | 'celebrate' | 'insightful', number>;
  sharesCount: number;
  comments: FayidaKooComment[];
  status: 'published' | 'flagged' | 'removed';
  createdAt: string;
}

export interface FayidaKooStory {
  id: string;
  authorAccountId: string;
  authorName: string;
  authorHandle: string;
  mediaType: 'text' | 'photo' | 'video';
  caption: string;
  accentTone: 'emerald' | 'sky' | 'amber' | 'rose';
  audience: 'public' | 'followers' | 'community';
  viewerAccountIds: string[];
  reactionsCount: number;
  createdAt: string;
  expiresAt: string;
}

export interface FayidaKooChannelPoll {
  id: string;
  question: string;
  options: Array<{ id: string; label: string; votes: number }>;
  votedAccountIds: string[];
}

export interface FayidaKooChannel {
  id: string;
  handle: string;
  name: string;
  category: 'Education' | 'Civic Media' | 'Technology' | 'Agriculture' | 'Youth & Culture';
  ownerAccountId: string;
  ownerName: string;
  description: string;
  subscriberCount: number;
  isLive: boolean;
  liveTopic?: string;
  liveViewers?: number;
  videosCount: number;
  playlists: Array<{
    id: string;
    title: string;
    itemCount: number;
    durationLabel: string;
  }>;
  polls: FayidaKooChannelPoll[];
  createdAt: string;
}

export interface FayidaKooCommunity {
  id: string;
  name: string;
  slug: string;
  category: 'School Alumni' | 'Educators' | 'Regional Hub' | 'STEM & Research' | 'Youth Civic';
  privacy: 'public' | 'private';
  description: string;
  adminAccountId: string;
  adminName: string;
  memberAccountIds: string[];
  pendingRequestAccountIds: string[];
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    authorName: string;
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    title: string;
    eventDate: string;
    locationOrLink: string;
  }>;
  createdAt: string;
}

export interface FayidaKooFileAsset {
  id: string;
  ownerAccountId: string;
  ownerName: string;
  fileName: string;
  fileExt: 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'png' | 'jpg' | 'mp4' | 'mp3';
  mimeType: string;
  sizeKb: number;
  downloadPermission: 'public' | 'members_only' | 'private';
  downloadsCount: number;
  uploadedAt: string;
}

export interface FayidaKooStudioDraft {
  id: string;
  authorAccountId: string;
  title: string;
  postType: 'text' | 'video' | 'short' | 'file';
  body: string;
  captionsText?: string;
  scheduledFor?: string;
  status: 'draft' | 'scheduled' | 'published';
  updatedAt: string;
}

export interface FayidaKooReport {
  id: string;
  targetType: 'post' | 'comment' | 'community' | 'file';
  targetId: string;
  reason: string;
  reporterAccountId: string;
  reporterName: string;
  status: 'pending_review' | 'dismissed' | 'content_removed';
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface FayidaKooNotification {
  id: string;
  recipientAccountId: string;
  category: 'social' | 'community' | 'broadcast' | 'safety';
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface FayidaKooWorkspace {
  profiles: FayidaKooProfile[];
  posts: FayidaKooPost[];
  stories: FayidaKooStory[];
  channels: FayidaKooChannel[];
  communities: FayidaKooCommunity[];
  files: FayidaKooFileAsset[];
  studioDrafts: FayidaKooStudioDraft[];
  reports: FayidaKooReport[];
  notifications: FayidaKooNotification[];
}

// =========================================================================
// ADVANCED STUDENT IDENTITY APPEALS & SMART 20-METER BLE ATTENDANCE
// =========================================================================

export interface IdentityCorrectionAppeal {
  id: string;
  incidentId?: string;
  studentId?: string;
  schoolId: string;
  studentName: string;
  studentCode: string;
  appealType:
    | 'duplicate_id_conflict'
    | 'photo_mismatch'
    | 'paused_registration'
    | 'certificate_correction';
  requestedChange: string;
  evidenceNote: string;
  submittedBy: string;
  submittedRole: UserRole;
  submittedAt: string;
  status: 'pending' | 'under_review' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedRole?: UserRole;
  reviewedAt?: string;
  decisionNote?: string;
}

export interface BleSchoolCalibration {
  id: string;
  schoolId: string;
  roomOrZoneName: string;
  nominalRadiusMeters: number;
  txPowerDbm: number;
  rssiThresholdPresentDbm: number;
  rssiThresholdUncertainDbm: number;
  pathLossExponent: number;
  updatedBy: string;
  updatedAt: string;
}

export interface PublicStudentBleToken {
  id: string;
  studentId: string;
  studentUuid: string;
  schoolId: string;
  tokenPublicId: string;
  keyEpoch: number;
  status: 'active' | 'revoked' | 'conflict_suspended';
  boundDeviceLabel?: string;
  rotatedAt: string;
  expiresAt: string;
}

export interface SmartAttendanceSession {
  id: string;
  schoolId: string;
  teacherId: string;
  teacherName: string;
  gradeLevel: string;
  section: string;
  subjectId: string;
  subjectName: string;
  zoneName: string;
  status: 'idle' | 'active' | 'paused' | 'stopped';
  nominalZoneMeters: 20;
  startedAt?: string;
  pausedAt?: string;
  stoppedAt?: string;
  createdAt: string;
  totalRegistered: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  unverifiedCount: number;
}

export interface SmartAttendanceAuditEntry {
  id: string;
  previousStatus: AttendanceStatus | null;
  nextStatus: AttendanceStatus;
  actorName: string;
  actorRole: UserRole;
  reason: string;
  timestamp: string;
}

export interface SmartAttendanceEntry {
  id: string;
  sessionId: string;
  schoolId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  gradeLevel: string;
  section: string;
  status: AttendanceStatus;
  detectionMethod: 'ble_proximity' | 'manual_teacher' | 'qr_fallback';
  bleSignalRssiDbm?: number;
  signalConfidence: 'strong_in_zone' | 'uncertain_boundary' | 'manual_override';
  requiresTeacherConfirmation: boolean;
  verifiedIdentity: boolean;
  alertType?: 'duplicate_id' | 'uncertain_identity' | 'manual_confirmation';
  teacherConfirmedBy?: string;
  timestamp: string;
  auditHistory: SmartAttendanceAuditEntry[];
}

export interface AttendanceAudioAlertEvent {
  id: string;
  sessionId: string;
  schoolId: string;
  alertType: 'duplicate_id' | 'uncertain_identity' | 'manual_confirmation';
  message: string;
  anonymousCueCode: string;
  acknowledged: boolean;
  createdAt: string;
}

// =========================================================================
// UEMS ∞ — NATIONAL DIGITAL EDUCATION INTELLIGENCE & PHASE 1 ENGINE
// =========================================================================

export interface TerritorialUnit {
  id: string;
  unitCode: string;
  unitName: string;
  level: 'federal' | 'region' | 'zone' | 'woreda';
  parentUnitId?: string;
  status: 'active' | 'pending_approval' | 'inactive';
  createdBy: string;
  approvedBy?: string;
  createdAt: string;
}

export interface NationalInstitutionRecord {
  id: string;
  institutionCode: string;
  institutionName: string;
  institutionLevel: 'federal' | 'regional' | 'zonal' | 'woreda' | 'school' | 'university' | 'tvet';
  territorialUnitId?: string;
  region: string;
  zone: string;
  woreda: string;
  schoolId?: string;
  ownershipType: 'government' | 'private' | 'public_partner';
  approvalStatus: 'pending_super_admin' | 'approved' | 'rejected' | 'suspended';
  registeredBy: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UniversalEmployeeRecord {
  id: string;
  employeeId: string;
  employeeCode: string;
  fullName: string;
  gender: 'Male' | 'Female';
  positionTitle: string;
  department: string;
  institutionId: string;
  institutionName: string;
  institutionCode: string;
  region: string;
  zone: string;
  woreda: string;
  schoolId?: string;
  schoolName: string;
  phoneNumber: string;
  email: string;
  employmentStatus: 'active' | 'on_leave' | 'transferred' | 'retired' | 'suspended';
  registrationDate: string;
  accountStatus: 'pending_approval' | 'active' | 'locked' | 'disabled';
  assignedClasses: string[];
  assignedSubjects: string[];
  linkedStudentIds: string[];
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeMovementRecord {
  id: string;
  employeeRecordId: string;
  employeeCode: string;
  employeeName: string;
  movementType: 'transfer' | 'promotion' | 'reassignment';
  previousInstitutionCode: string;
  previousInstitutionName: string;
  previousPosition: string;
  previousDepartment: string;
  newInstitutionCode: string;
  newInstitutionName: string;
  newPosition: string;
  newDepartment: string;
  effectiveDate: string;
  reason: string;
  recordedBy: string;
  approvedBy?: string;
  createdAt: string;
}

export interface EmployeeActivityEntry {
  id: string;
  employeeRecordId: string;
  action: string;
  detail: string;
  actorName: string;
  actorRole: UserRole;
  recordedAt: string;
}

export type SmartScoreIndicator = 'green' | 'yellow' | 'red' | 'blue';

export interface SmartScoreBoxEntry {
  id: string;
  schoolId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  subjectId: string;
  subjectName: string;
  gradeLevel: string;
  section: string;
  academicYear: string;
  term: string;
  assessmentScore: number | null;
  quizScore: number | null;
  medScore: number | null;
  finalScore: number | null;
  totalScore: number;
  percentage: number;
  gradeLetter: string;
  resultStatus: 'Pass' | 'Fail' | 'Incomplete';
  validationIndicator: SmartScoreIndicator;
  approvalState: 'draft' | 'saved' | 'approved';
  locked: boolean;
  teacherId?: string;
  updatedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  updatedAt: string;
}

export interface InfinityApprovalRequest {
  id: string;
  entityType: 'institution' | 'territorial_unit' | 'employee' | 'system_release';
  entityId: string;
  entityLabel: string;
  requestedBy: string;
  status: 'pending' | 'approved' | 'rejected';
  decisionNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface IntelligenceInsight {
  id: string;
  category:
    | 'duplicate_student'
    | 'missing_marks'
    | 'unusual_score_change'
    | 'attendance_irregularity'
    | 'learning_difficulty_prediction'
    | 'performance_summary';
  severity: 'info' | 'warning' | 'high';
  title: string;
  detail: string;
  recommendation: string;
  entityId?: string;
  entityLabel?: string;
  humanDecisionRequired: true;
}

// =========================================================================
// UEMS ∞ GLOBAL — UNIVERSAL SUPER ADMINISTRATION & SYSTEM GOVERNANCE ENGINE
// =========================================================================

export interface GlobalTenantRecord {
  id: string;
  tenantCode: string;
  displayName: string;
  countryCode: string;
  privacyRegime: string;
  status: 'active' | 'suspended' | 'archived';
  createdAt: string;
}

export interface GlobalCustomRole {
  id: string;
  tenantCode: string;
  roleCode: string;
  displayName: string;
  description: string;
  baseRole: UserRole;
  allowedModules: ModuleKey[];
  actions: RbacPermission[];
  isSystemRole: boolean;
  status: 'active' | 'deprecated' | 'disabled';
  createdBy: string;
  createdAt: string;
}

export interface AbacAttributesPredicate {
  countryCode?: string;
  region?: string;
  institutionId?: string;
  department?: string;
  clearanceLevel?: 'standard' | 'elevated' | 'restricted' | 'top_secret';
}

export interface DynamicPermissionGrant {
  id: string;
  subjectUsername: string;
  customRoleCode?: string;
  moduleKey: ModuleKey;
  actions: RbacPermission[];
  abacAttributes: AbacAttributesPredicate;
  delegatedBy: string;
  temporaryAccess: boolean;
  expiresAt?: string;
  status: 'active' | 'revoked' | 'expired';
  reviewNote?: string;
  revokedBy?: string;
  revokedAt?: string;
  createdAt: string;
}

export interface EmergencyAccessLog {
  id: string;
  granteeUsername: string;
  granteeName: string;
  scopeModules: ModuleKey[];
  reason: string;
  authorizedBy: string;
  grantedAt: string;
  expiresAt: string;
  revokedAt?: string;
  revokedBy?: string;
  immutableDigest: string;
}

export interface ApprovalWorkflowStepTemplate {
  stepOrder: number;
  stepLabel: string;
  requiredRole: UserRole;
}

export interface ApprovalWorkflowConfig {
  id: string;
  workflowCode: string;
  name: string;
  operationType: string;
  institutionId?: string;
  approvalMode: 'single_level' | 'multi_level' | 'auto_routed';
  steps: ApprovalWorkflowStepTemplate[];
  conflictOfInterestGuard: boolean;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

export interface UniversalApprovalStep {
  id: string;
  stepOrder: number;
  stepLabel: string;
  requiredRole: UserRole;
  delegatedToUsername?: string;
  status: 'pending' | 'approved' | 'rejected' | 'returned_for_correction' | 'delegated';
}

export interface UniversalApprovalDecision {
  id: string;
  stepOrder: number;
  decision: 'approved' | 'rejected' | 'returned_for_correction' | 'delegated';
  actorUsername: string;
  actorName: string;
  comment: string;
  decidedAt: string;
}

export interface UniversalApprovalRequest {
  id: string;
  workflowId: string;
  workflowCode: string;
  operationType: string;
  resourceType: string;
  resourceId: string;
  title: string;
  payloadSummary: string;
  requesterUsername: string;
  requesterName: string;
  institutionId?: string;
  currentStepOrder: number;
  status: 'pending' | 'in_review' | 'approved' | 'rejected' | 'returned_for_correction';
  steps: UniversalApprovalStep[];
  decisions: UniversalApprovalDecision[];
  createdAt: string;
  updatedAt: string;
}

export interface FrontendErrorReport {
  id: string;
  moduleKey?: ModuleKey;
  routePath: string;
  errorMessage: string;
  componentStack?: string;
  userAgent?: string;
  reportedBy: string;
  severity: 'warn' | 'error' | 'fatal';
  resolved: boolean;
  reportedAt: string;
}

export interface SignedReleaseProposal {
  id: string;
  versionTag: string;
  targetModule: ModuleKey;
  changeSummary: string;
  configDiff: Record<string, unknown>;
  stagingTestsPassed: boolean;
  securityScanPassed: boolean;
  rollbackVersionTag: string;
  status: 'staging_review' | 'approved' | 'deployed' | 'rejected' | 'rolled_back';
  submittedBy: string;
  approvedBy?: string;
  signatureDigest?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EncryptedBackupSnapshot {
  id: string;
  snapshotCode: string;
  encryptionCipher: 'AES-256-GCM';
  storageTarget: string;
  recordCount: number;
  sizeBytes: number;
  sha256Checksum: string;
  verificationStatus: 'verified' | 'restore_tested' | 'corrupted';
  createdBy: string;
  createdAt: string;
}

// =========================================================================
// UEMS ∞ — AUTOMATIC UWB 5-METER ATTENDANCE SENSOR & ROLLUP TELEMETRY
// =========================================================================

export interface AttendanceSensorConfig {
  id: string;
  schoolId: string;
  mode: 'automatic' | 'manual';
  enabled: boolean;
  sensor: {
    type: 'UWB' | 'BLE';
    enabled: boolean;
    radiusMeters: number;
    distanceUnit: 'meters';
  };
  verification: {
    requireRegisteredStudent: boolean;
    requireRegisteredDevice: boolean;
    requireAuthenticatedSensor: boolean;
    duplicatePrevention: boolean;
  };
  recording: {
    daily: boolean;
    weekly: boolean;
    monthly: boolean;
    annual: boolean;
    storeEntryTime: boolean;
    storeExitTime: boolean;
  };
  fallback: {
    enabled: boolean;
    methods: Array<'QR' | 'TEACHER_ENTRY'>;
  };
  updatedBy: string;
  updatedAt: string;
}

export interface AttendanceSensorEvent {
  id: string;
  eventId: string;
  schoolId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  deviceId: string;
  sensorId: string;
  distanceMeters: number;
  eventType: 'ENTRY' | 'EXIT' | 'QR_FALLBACK' | 'TEACHER_ENTRY';
  verified: boolean;
  entryTime?: string;
  exitTime?: string;
  note?: string;
  recordedAt: string;
}

// =========================================================================
// UEMS X — SUPER ECOSYSTEM (SYSTEMS 13, 14, 16, 17, 19, 21, 23)
// =========================================================================

export interface LibraryItem {
  id: string;
  schoolId: string;
  isbnOrCode: string;
  title: string;
  author: string;
  category: string;
  language: 'om' | 'en' | 'am' | 'ti';
  mediaFormat: 'book' | 'ebook' | 'journal' | 'video' | 'audio';
  totalCopies: number;
  availableCopies: number;
  resourceUrl?: string;
  addedBy: string;
  createdAt: string;
}

export interface LibraryLoan {
  id: string;
  schoolId: string;
  itemId: string;
  itemTitle: string;
  borrowerUserId: string;
  borrowerName: string;
  borrowerRole: UserRole;
  borrowedAt: string;
  dueDate: string;
  returnedAt?: string;
  status: 'borrowed' | 'returned' | 'overdue';
}

export interface MarketplaceListing {
  id: string;
  schoolId: string;
  sellerUserId: string;
  sellerName: string;
  title: string;
  category: 'textbooks' | 'devices' | 'uniforms' | 'courses' | 'lab_kits' | 'software';
  description: string;
  priceEtb: number;
  stockQty: number;
  status: 'pending_approval' | 'approved' | 'rejected' | 'sold_out';
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface MarketplaceOrder {
  id: string;
  listingId: string;
  listingTitle: string;
  schoolId: string;
  buyerUserId: string;
  buyerName: string;
  quantity: number;
  totalEtb: number;
  status: 'placed' | 'confirmed' | 'fulfilled' | 'cancelled';
  createdAt: string;
}

export interface ResearchProject {
  id: string;
  schoolId: string;
  title: string;
  abstract: string;
  authors: string[];
  discipline: string;
  academicYear: string;
  citationsCount: number;
  status: 'submitted' | 'under_review' | 'published' | 'revision_requested';
  submittedBy: string;
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  publishedAt?: string;
}

export interface CareerOpportunity {
  id: string;
  schoolId: string;
  title: string;
  organization: string;
  opportunityType: 'internship' | 'apprenticeship' | 'job' | 'fellowship';
  region: string;
  stipendEtb?: number;
  deadline: string;
  requirements: string;
  status: 'open' | 'closed';
  postedBy: string;
  createdAt: string;
}

export interface CareerApplication {
  id: string;
  opportunityId: string;
  opportunityTitle: string;
  applicantUserId: string;
  applicantName: string;
  applicantRole: UserRole;
  educationSummary: string;
  motivation: string;
  status: 'submitted' | 'shortlisted' | 'accepted' | 'declined';
  submittedAt: string;
}

export interface TransportRoute {
  id: string;
  schoolId: string;
  routeCode: string;
  routeName: string;
  driverName: string;
  driverPhone: string;
  vehiclePlate: string;
  capacity: number;
  morningDeparture: string;
  eveningReturn: string;
  stops: string[];
  status: 'active' | 'maintenance' | 'suspended';
  createdAt: string;
}

export interface TransportBoardingLog {
  id: string;
  schoolId: string;
  routeId: string;
  routeCode: string;
  studentId: string;
  studentName: string;
  eventType: 'boarded' | 'alighted';
  stopName: string;
  parentNotified: boolean;
  recordedBy: string;
  recordedAt: string;
}

export interface InnovationProposal {
  id: string;
  schoolId: string;
  title: string;
  category: 'edtech' | 'accessibility' | 'sustainability' | 'curriculum' | 'administration' | 'connectivity';
  problemStatement: string;
  proposedSolution: string;
  submittedById: string;
  submittedByName: string;
  voterUserIds: string[];
  status: 'open' | 'shortlisted' | 'piloting' | 'archived';
  reviewNote?: string;
  reviewedBy?: string;
  createdAt: string;
}

export interface CampusGeofenceConfig {
  schoolId: string;
  campusName: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface GpsAttendanceCheckin {
  id: string;
  eventId: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  campusRadiusMeters: number;
  verified: boolean;
  source: 'gps_live' | 'offline_queue';
  recordedBy: string;
  recordedAt: string;
}

export interface EcosystemSearchResult {
  id: string;
  entityType:
    | 'student'
    | 'teacher'
    | 'course'
    | 'library'
    | 'marketplace'
    | 'research'
    | 'career'
    | 'transport'
    | 'innovation';
  title: string;
  subtitle: string;
  schoolId: string;
  moduleKey: ModuleKey;
  status?: string;
}

export interface SuperEcosystemData {
  libraryItems: LibraryItem[];
  libraryLoans: LibraryLoan[];
  marketplaceListings: MarketplaceListing[];
  marketplaceOrders: MarketplaceOrder[];
  researchProjects: ResearchProject[];
  careerOpportunities: CareerOpportunity[];
  careerApplications: CareerApplication[];
  transportRoutes: TransportRoute[];
  transportBoardingLogs: TransportBoardingLog[];
  innovationProposals: InnovationProposal[];
  campusGeofences: CampusGeofenceConfig[];
  gpsCheckins: GpsAttendanceCheckin[];
}

// =========================================================================
// UEMS ∞ GLOBAL — MULTI-REGION, DIRECTORY, VERIFIABLE CREDENTIALS, INTEROP
// =========================================================================

export type GlobalRegionId =
  | 'africa'
  | 'europe'
  | 'asia'
  | 'north-america'
  | 'south-america'
  | 'middle-east'
  | 'oceania';

export interface GlobalRegionNode {
  id: GlobalRegionId;
  displayName: string;
  primaryHub: string;
  dataResidencyPolicy: string;
  status: 'active' | 'degraded' | 'maintenance' | 'planned_external';
  crossRegionExchange: boolean;
  targetRtoMinutes: number;
  targetRpoMinutes: number;
  targetAvailabilityPct: number;
  complianceFrameworks: string[];
  runtimeHostNote: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface GlobalInstitutionEntry {
  id: string;
  institutionCode: string;
  name: string;
  institutionType: 'school' | 'college' | 'university' | 'tvet' | 'ministry' | 'research_center';
  countryCode: string;
  countryName: string;
  regionId: GlobalRegionId;
  city: string;
  dataResidencyRegion: GlobalRegionId;
  accreditationRef?: string;
  websiteUrl?: string;
  verificationStatus: 'pending' | 'verified' | 'suspended';
  isPartnerDirectory: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface VerifiableCredentialEnvelope {
  id: string;
  credentialCode: string;
  issuerInstitutionId: string;
  issuerName: string;
  subjectId: string;
  subjectName: string;
  credentialType:
    | 'StudentDigitalID'
    | 'TeacherDigitalID'
    | 'DigitalDiploma'
    | 'DigitalCertificate'
    | 'DigitalTranscript'
    | 'EducationPassport';
  title: string;
  regionId: GlobalRegionId;
  issuedAt: string;
  expiresAt?: string;
  context: string[];
  credentialSubject: Record<string, string | number | boolean | undefined>;
  signatureAlg: 'HMAC-SHA256';
  signatureHex: string;
  status: 'active' | 'revoked';
  revokedReason?: string;
  revokedBy?: string;
  revokedAt?: string;
}

export interface GlobalWebhookSubscription {
  id: string;
  ownerUserId: string;
  institutionId: string;
  label: string;
  targetUrl: string;
  eventTopics: string[];
  signingSecretHash: string;
  secretPrefix: string;
  active: boolean;
  createdAt: string;
}

export interface GlobalPrivacyConsent {
  userId: string;
  userName: string;
  isMinor: boolean;
  guardianVerified: boolean;
  allowCrossRegionExchange: boolean;
  allowAiPersonalization: boolean;
  allowAnonymizedAnalytics: boolean;
  allowResearchAggregation: boolean;
  dataResidencyRegion: GlobalRegionId;
  updatedAt: string;
}

export interface DataRetentionRequest {
  id: string;
  requesterUserId: string;
  requesterName: string;
  requestType: 'export' | 'erasure' | 'correction' | 'residency_transfer';
  reason: string;
  status: 'submitted' | 'in_review' | 'completed' | 'declined';
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GlobalNetworkData {
  regions: GlobalRegionNode[];
  institutions: GlobalInstitutionEntry[];
  verifiableCredentials: VerifiableCredentialEnvelope[];
  webhooks: GlobalWebhookSubscription[];
  privacyConsents: GlobalPrivacyConsent[];
  retentionRequests: DataRetentionRequest[];
}

export type InstitutionAdminTier =
  | 'institution_admin'
  | 'assistant_admin'
  | 'department_admin'
  | 'staff_manager';

export interface InstitutionAdminAssignment {
  id: string;
  schoolId: string;
  schoolName: string;
  userId?: string;
  username: string;
  fullName: string;
  adminTier: InstitutionAdminTier;
  department?: string;
  permissions: string[];
  status: 'active' | 'suspended';
  assignedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileAdminMenuPermission {
  menuKey: string;
  label: string;
  moduleKey: ModuleKey;
  enabledGlobally: boolean;
  disabledSchoolIds: string[];
  allowedRoles: UserRole[];
  updatedBy: string;
  updatedAt: string;
}

export interface InstitutionalPolicyConfig {
  schoolId: string;
  schoolName: string;
  countryCode: string;
  educationSystem: string;
  academicCalendar: string;
  gradingSystem: string;
  currencyCode: string;
  defaultLanguage: string;
  updatedBy: string;
  updatedAt: string;
}

export interface SecurityIncidentRecord {
  id: string;
  schoolId?: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  category: string;
  summary: string;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  reportedBy: string;
  resolvedBy?: string;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnterpriseBackupRecord {
  id: string;
  label: string;
  fileName: string;
  sizeBytes: number;
  sha256Hash: string;
  createdBy: string;
  createdAt: string;
  verifiedAt?: string;
  restoredAt?: string;
}

export type DocumentVerificationStatus =
  | 'uploaded'
  | 'processing'
  | 'pending_verification'
  | 'verified'
  | 'rejected'
  | 'requires_correction';

export interface TranscriptExtractionDraft {
  extractedAt: string;
  extractionMethod: 'structured_text_parser' | 'gemini_ai_assisted' | 'manual_review';
  requiresHumanVerification: true;
  confidenceNote: string;
  studentName?: string;
  previousSchool?: string;
  gradeLevel?: string;
  academicYear?: string;
  studentIdCode?: string;
  subjects: Array<{ subject: string; score: string }>;
}

export interface DigitalDocumentRecord {
  id: string;
  schoolId: string;
  ownerUserId: string;
  ownerName: string;
  ownerType: 'student' | 'teacher' | 'employee' | 'institution';
  category:
    | 'transcript'
    | 'academic_record'
    | 'leaving_certificate'
    | 'transfer_certificate'
    | 'birth_certificate'
    | 'identity_doc'
    | 'passport_photo'
    | 'qualification'
    | 'certification'
    | 'other';
  title: string;
  fileName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  sha256Hash: string;
  version: number;
  previousVersionId?: string;
  verificationStatus: DocumentVerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  verificationNote?: string;
  sourceServer?: string;
  storedDataUrl?: string;
  transcriptDraft?: TranscriptExtractionDraft;
  createdAt: string;
}

export type IdentityInvestigationStatus =
  | 'new_alert'
  | 'pending_review'
  | 'additional_verification_required'
  | 'confirmed_identity_mismatch'
  | 'false_alarm'
  | 'resolved';

export interface SmartIdentityInvestigationRecord {
  id: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  classroomName: string;
  attendanceSessionId?: string;
  alertType:
    | 'card_owner_mismatch'
    | 'duplicate_registration'
    | 'conflicting_session'
    | 'unauthorized_classroom'
    | 'expired_or_revoked_id'
    | 'repeated_attempt';
  neutralMessage: string;
  status: IdentityInvestigationStatus;
  investigatingAdmin?: string;
  investigationResult?: string;
  detectedAt: string;
  resolvedAt?: string;
}

export type DeveloperPortalRole =
  | 'global_platform_owner'
  | 'chief_technical_admin'
  | 'authorized_developer'
  | 'feature_reviewer'
  | 'security_auditor'
  | 'release_manager';

export interface DeveloperMemberRecord {
  id: string;
  userId?: string;
  username: string;
  fullName: string;
  developerRole: DeveloperPortalRole;
  status: 'active' | 'revoked';
  approvedBy: string;
  createdAt: string;
}

export type FeatureApprovalStage =
  | 'feature_submitted'
  | 'initial_review'
  | 'technical_review'
  | 'security_review'
  | 'compatibility_testing'
  | 'performance_testing'
  | 'final_approval'
  | 'production_deployment'
  | 'user_notification'
  | 'feature_activation';

export interface DeveloperFeatureRecord {
  id: string;
  featureCode: string;
  name: string;
  description: string;
  developerName: string;
  versionNumber: string;
  previousVersion?: string;
  stage: FeatureApprovalStage;
  securityStatus: 'pending' | 'passed' | 'flagged';
  compatibilityStatus: 'pending' | 'passed' | 'failed';
  activationStatus: 'inactive' | 'active' | 'rolled_back' | 'suspended';
  targetScope:
    | 'all_users'
    | 'all_institutions'
    | 'selected_institutions'
    | 'teachers'
    | 'students'
    | 'admins'
    | 'developers';
  targetRoles: UserRole[];
  targetSchoolIds: string[];
  apiSpecSummary?: string;
  migrationNotes?: string;
  documentation?: string;
  rolloutPercent: number;
  stageHistory: Array<{
    stage: FeatureApprovalStage;
    actor: string;
    note?: string;
    at: string;
  }>;
  submittedAt: string;
  deployedAt?: string;
}

export interface EnterpriseData {
  institutionAdmins: InstitutionAdminAssignment[];
  profileMenuPermissions: ProfileAdminMenuPermission[];
  institutionalPolicies: InstitutionalPolicyConfig[];
  securityIncidents: SecurityIncidentRecord[];
  backups: EnterpriseBackupRecord[];
  documents: DigitalDocumentRecord[];
  identityInvestigations: SmartIdentityInvestigationRecord[];
  developerMembers: DeveloperMemberRecord[];
  developerFeatures: DeveloperFeatureRecord[];
}

export type StudentDeletionRequestStatus =
  | 'pending_super_admin'
  | 'approved_permanently_deleted'
  | 'rejected'
  | 'cancelled'
  | 'restored';

export interface StudentDeletionRequest {
  id: string;
  studentId: string;
  studentUuid: string;
  studentCode: string;
  studentName: string;
  schoolId: string;
  requestedBy: string;
  requestedById: string;
  requestedByRole: UserRole;
  reason: string;
  status: StudentDeletionRequestStatus;
  createdAt: string;
  reviewedBy?: string;
  reviewedById?: string;
  reviewedAt?: string;
  reviewReason?: string;
  mfaVerifiedAt?: string;
  passwordVerifiedAt?: string;
  snapshotBackupId?: string;
}

export type StudentProtectionAuditAction =
  | 'STUDENT_REGISTERED'
  | 'STUDENT_MODIFIED'
  | 'PROTECTED_FIELD_MODIFIED'
  | 'PROTECTED_FIELD_BLOCKED'
  | 'STUDENT_SOFT_ARCHIVED'
  | 'STUDENT_RESTORED'
  | 'DELETION_REQUESTED'
  | 'DELETION_REQUEST_REJECTED'
  | 'UNAUTHORIZED_DELETE_BLOCKED'
  | 'PERMANENT_DELETE_APPROVED'
  | 'BACKUP_CREATED'
  | 'BACKUP_VERIFIED'
  | 'BACKUP_RESTORED';

export interface StudentProtectionAuditEntry {
  id: string;
  action: StudentProtectionAuditAction;
  studentId?: string;
  studentUuid?: string;
  studentCode?: string;
  studentName?: string;
  schoolId?: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole | 'system';
  reason: string;
  timestamp: string;
  ipHint?: string;
  blocked?: boolean;
  severity: 'info' | 'warning' | 'critical';
  details?: string;
}

export interface StudentEncryptedBackupRecord {
  id: string;
  label: string;
  createdAt: string;
  createdBy: string;
  createdByRole: UserRole | 'system';
  trigger: 'manual' | 'auto_registration' | 'pre_permanent_delete' | 'scheduled_check';
  studentCount: number;
  archivedCount: number;
  sha256Checksum: string;
  encryptionAlg: 'AES-256-GCM';
  byteLength: number;
  lastVerifiedAt?: string;
  lastVerifyStatus?: 'valid' | 'corrupted' | 'missing';
  restoreTestCount: number;
}

export interface StudentProtectionSummary {
  totalRegistered: number;
  activeCount: number;
  archivedCount: number;
  pendingDeletionRequests: number;
  blockedAttemptsCount: number;
  backupCount: number;
  lastAutoBackupAt?: string;
  autoBackupEnabled: boolean;
}

export interface StudentProtectionState {
  deletionRequests: StudentDeletionRequest[];
  auditEntries: StudentProtectionAuditEntry[];
  encryptedBackups: StudentEncryptedBackupRecord[];
  autoBackupEnabled: boolean;
  lastAutoBackupAt?: string;
}

export type NationalOperationSector =
  | 'education'
  | 'health'
  | 'agriculture'
  | 'finance'
  | 'trade'
  | 'transport'
  | 'energy'
  | 'water'
  | 'justice'
  | 'public-safety'
  | 'infrastructure'
  | 'employment'
  | 'tourism'
  | 'environment'
  | 'technology'
  | 'public-service'
  | 'industry'
  | 'disaster-response';

export type NationalOperationPriority = 'low' | 'normal' | 'high' | 'critical';

export type NationalOperationStatus =
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'rejected';

export interface NationalOperationHistoryEntry {
  status: NationalOperationStatus;
  actorName: string;
  actorRole: UserRole;
  note: string;
  at: string;
}

export interface NationalOperationRecord {
  id: string;
  sector: NationalOperationSector;
  title: string;
  description: string;
  region: string;
  location: string;
  priority: NationalOperationPriority;
  status: NationalOperationStatus;
  submittedByUserId: string;
  submittedByName: string;
  submittedByRole: UserRole;
  reviewedByName?: string;
  reviewedByRole?: UserRole;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
  history: NationalOperationHistoryEntry[];
}
