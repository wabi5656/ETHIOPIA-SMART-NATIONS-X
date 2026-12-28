export type EduLevelCode = 'primary' | 'secondary' | 'tvet' | 'college' | 'university';

export type EduLanguageCode = 'om' | 'am' | 'en' | 'ti' | 'so' | 'other';

export type FeatureRegistryStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'IMPLEMENTED'
  | 'TESTING'
  | 'PASSED'
  | 'BLOCKED_EXTERNAL_DEPENDENCY'
  | 'FAILED';

export interface EducationLevelItem {
  code: EduLevelCode;
  labelEn: string;
  labelOm: string;
  labelAm: string;
  grades: string[];
}

export interface EducationLearnerProfile {
  accountId: string;
  educationLevel: EduLevelCode;
  gradeLabel: string;
  preferredLanguage: EduLanguageCode;
  accessibilityTextScale: number;
  highContrast: boolean;
  lowDataMode: boolean;
  screenReaderHints: boolean;
  guardianConsentVerified: boolean;
  updatedAt: string;
}

export interface CurriculumUnitItem {
  id: string;
  educationLevelCode: EduLevelCode;
  gradeLabel: string;
  subjectName: string;
  unitNumber: number;
  title: string;
  chapters: Array<{
    id: string;
    chapterNumber: number;
    title: string;
    learningObjectives: string[];
    estimatedMinutes: number;
    sourceReference: string;
  }>;
  sourceAuthority: string;
  officialVerified: boolean;
}

export interface LearningMaterialItem {
  id: string;
  title: string;
  materialType: 'note' | 'textbook' | 'pdf' | 'audio' | 'video' | 'worksheet' | 'practice_exam' | 'reference';
  educationLevelCode: EduLevelCode;
  gradeLabel: string;
  subjectName: string;
  unitTitle: string;
  chapterTitle: string;
  languageCode: EduLanguageCode;
  academicYear: string;
  contentExcerpt: string;
  resourceUrl?: string;
  sizeKb: number;
  lowDataAvailable: boolean;
  offlineAllowed: boolean;
  copyrightStatus: 'open_license' | 'institution_owned' | 'authorized_copy' | 'restricted_do_not_distribute';
  ownerOrPublisher: string;
  officialVerified: boolean;
  createdByAccountId: string;
  createdAt: string;
}

export interface LessonPlanRecord {
  id: string;
  title: string;
  cadence: 'daily' | 'weekly' | 'semester';
  educationLevelCode: EduLevelCode;
  gradeLabel: string;
  subjectName: string;
  unitOrTopic: string;
  languageCode: EduLanguageCode;
  durationMinutes: number;
  objectives: string[];
  contentMarkdown: string;
  worksheetsSummary: string;
  activitiesSummary: string;
  homeworkSummary: string;
  aiGenerated: boolean;
  aiModelUsed?: string;
  approvalStatus: 'draft' | 'edited' | 'approved_for_distribution';
  approvedByName?: string;
  approvedAt?: string;
  createdByAccountId: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface EduQuestionItem {
  id: string;
  gradeLabel: string;
  subjectName: string;
  unitOrTopic: string;
  questionType: 'mcq' | 'true_false' | 'short_answer' | 'essay';
  prompt: string;
  options?: string[];
  answerKey: string;
  explanation: string;
  points: number;
  difficulty: 'easy' | 'medium' | 'hard';
  languageCode: EduLanguageCode;
  aiGenerated: boolean;
  approvedByTeacher: boolean;
  createdByAccountId: string;
  createdAt: string;
}

export interface EduExamSessionRecord {
  id: string;
  title: string;
  gradeLabel: string;
  subjectName: string;
  examMode: 'practice' | 'teacher_created';
  durationMinutes: number;
  randomizeQuestions: boolean;
  questionIds: string[];
  answersReleased: boolean;
  answersReleasedBy?: string;
  answersReleasedAt?: string;
  status: 'draft' | 'active' | 'closed';
  createdByAccountId: string;
  createdByName: string;
  createdAt: string;
}

export interface EduExamAttemptRecord {
  id: string;
  sessionId: string;
  sessionTitle: string;
  studentAccountId: string;
  studentName: string;
  answers: Record<string, string>;
  objectiveScore: number;
  objectiveMax: number;
  subjectiveScore: number | null;
  subjectiveMax: number;
  totalScore: number | null;
  status: 'submitted' | 'pending_subjective_grade' | 'finalized';
  gradedByName?: string;
  submittedAt: string;
  gradedAt?: string;
}

export interface EduAssignmentRecord {
  id: string;
  title: string;
  gradeLabel: string;
  subjectName: string;
  instructions: string;
  dueDate?: string;
  maxPoints: number;
  createdByAccountId: string;
  createdByName: string;
  createdAt: string;
}

export interface EduAssignmentSubmission {
  id: string;
  assignmentId: string;
  studentAccountId: string;
  studentName: string;
  responseText: string;
  score: number | null;
  teacherFeedback?: string;
  status: 'submitted' | 'graded' | 'returned';
  submittedAt: string;
  gradedAt?: string;
}

export interface LearningProgressRecord {
  id: string;
  accountId: string;
  materialId?: string;
  chapterId?: string;
  subjectName: string;
  gradeLabel: string;
  percentComplete: number;
  timeSpentMinutes: number;
  syncState: 'synced' | 'pending_sync' | 'conflict';
  updatedAt: string;
}

export interface ParentStudentLink {
  id: string;
  parentAccountId: string;
  parentName: string;
  studentId: string;
  studentCodeMasked: string;
  relationshipLabel: string;
  consentVerified: boolean;
  verifiedByName?: string;
  verifiedAt?: string;
  createdAt: string;
}

export interface EduSupportRequest {
  id: string;
  requesterAccountId: string;
  requesterName: string;
  requesterRole: string;
  category: 'academic' | 'accessibility' | 'attendance' | 'technical' | 'wellbeing';
  subjectSummary: string;
  details: string;
  status: 'open' | 'in_review' | 'resolved';
  resolutionNote?: string;
  createdAt: string;
}

export interface EduOpportunityRecord {
  id: string;
  title: string;
  opportunityType:
    | 'scholarship'
    | 'tvet'
    | 'skills_training'
    | 'university'
    | 'competition'
    | 'career_guidance'
    | 'internship'
    | 'employment';
  providerName: string;
  deadline?: string;
  sourceUrl?: string;
  summary: string;
  verificationStatus: 'verified_official' | 'user_submitted_unverified';
  createdByAccountId: string;
  createdAt: string;
}

export interface FeatureRegistryEntry {
  id: string;
  versionTag: string;
  featureKey: string;
  title: string;
  status: FeatureRegistryStatus;
  evidenceNote: string;
  externalDependency?: string;
  updatedAt: string;
}

export interface EduAuditLogEntry {
  id: string;
  actorAccountId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface SmartEducationXState {
  profiles: EducationLearnerProfile[];
  curriculumUnits: CurriculumUnitItem[];
  materials: LearningMaterialItem[];
  lessonPlans: LessonPlanRecord[];
  questions: EduQuestionItem[];
  examSessions: EduExamSessionRecord[];
  examAttempts: EduExamAttemptRecord[];
  assignments: EduAssignmentRecord[];
  submissions: EduAssignmentSubmission[];
  progress: LearningProgressRecord[];
  parentLinks: ParentStudentLink[];
  supportRequests: EduSupportRequest[];
  opportunities: EduOpportunityRecord[];
  featureRegistry: FeatureRegistryEntry[];
  auditLogs: EduAuditLogEntry[];
}
