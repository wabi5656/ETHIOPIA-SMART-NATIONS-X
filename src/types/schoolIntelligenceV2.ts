export type AcademicCalendarType = 'ethiopian' | 'gregorian' | 'international';

export type SupervisionHierarchyRole =
  | 'teacher'
  | 'department_head'
  | 'school_supervisor'
  | 'senior_supervisor'
  | 'school_director'
  | 'education_office_admin'
  | 'regional_admin';

export type EvaluationDimension =
  | 'lesson_planning'
  | 'curriculum_coverage'
  | 'lesson_implementation'
  | 'student_engagement'
  | 'assessment_quality'
  | 'feedback_quality'
  | 'student_progress'
  | 'classroom_management'
  | 'professional_development'
  | 'supervisor_observations'
  | 'timely_reporting';

export interface ClassroomBeaconRecord {
  id: string;
  schoolId: string;
  roomCode: string;
  beaconUuid: string;
  major: number;
  minor: number;
  targetRangeMeters: number;
  calibrationRssi: number;
  hardwareStatus: 'awaiting_hardware_api' | 'configured_unverified';
  active: boolean;
  createdAt: string;
}

export interface AcademicCalendarRecord {
  id: string;
  schoolId: string;
  calendarType: AcademicCalendarType;
  academicYearLabel: string;
  termName: string;
  startsOn: string;
  endsOn: string;
  examWindowNote: string;
  countryCode: string;
  createdAt: string;
}

export interface WeeklyLessonPlan {
  id: string;
  schoolId: string;
  teacherAccountId: string;
  teacherName: string;
  gradeLabel: string;
  sectionLabel: string;
  subjectName: string;
  weekNumber: number;
  topic: string;
  subtopics: string;
  learningObjectives: string;
  teachingMethods: string;
  learningMaterials: string;
  classroomActivities: string;
  assessmentActivities: string;
  homework: string;
  progressPct: number;
  aiSuggested: boolean;
  approvalStatus: 'draft' | 'teacher_approved' | 'supervisor_approved' | 'revision_requested';
  approvedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonthlyAcademicPlan {
  id: string;
  schoolId: string;
  teacherAccountId: string;
  monthLabel: string;
  subjectName: string;
  plannedTopics: number;
  completedTopics: number;
  delayedTopics: number;
  assessmentSummary: string;
  learningDifficulties: string;
  remedialActivities: string;
  requiredImprovements: string;
  createdAt: string;
}

export interface AnnualAcademicPlan {
  id: string;
  schoolId: string;
  academicYearLabel: string;
  calendarType: AcademicCalendarType;
  subjectName: string;
  curriculumCoveragePct: number;
  annualTargets: string;
  termScheduleNote: string;
  examScheduleNote: string;
  teacherWorkloadNote: string;
  performanceSummary: string;
  createdAt: string;
}

export interface SupervisorHierarchyEntry {
  id: string;
  schoolId: string;
  accountId: string;
  fullName: string;
  hierarchyRole: SupervisionHierarchyRole;
  reportsToAccountId?: string;
  scopeLabel: string;
  active: boolean;
  createdAt: string;
}

export interface TeacherEvaluationEvidence {
  id: string;
  dimension: EvaluationDimension;
  score: number; // 1..5
  evidenceNote: string;
  verifiedByRole: string;
  createdAt: string;
}

export interface TeacherEvaluationRecord {
  id: string;
  schoolId: string;
  teacherAccountId: string;
  teacherName: string;
  evaluationPeriod: 'monthly' | 'quarterly' | 'annual';
  periodLabel: string;
  evidence: TeacherEvaluationEvidence[];
  compositeScore: number; // 0..100
  improvementRecommendations: string;
  teacherSelfAssessment: string;
  teacherAppealNote?: string;
  appealStatus: 'none' | 'submitted' | 'under_human_review' | 'resolved';
  humanReviewRequired: true;
  status: 'draft' | 'shared_with_teacher' | 'reviewed_by_human';
  createdByRole: string;
  createdAt: string;
}

export interface SupervisorObservation {
  id: string;
  schoolId: string;
  teacherAccountId: string;
  teacherName: string;
  supervisorAccountId: string;
  supervisorName: string;
  supervisorRole: string;
  subjectName: string;
  scheduledFor: string;
  transparentNoticeConfirmed: true;
  observationNotes: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  createdAt: string;
}

export interface AcademicFeedbackItem {
  id: string;
  schoolId: string;
  targetAccountId: string;
  authorRole: string;
  authorName: string;
  feedbackType: 'lesson_review' | 'observation' | 'missing_report_request' | 'commendation';
  message: string;
  createdAt: string;
}

export interface ImprovementActionItem {
  id: string;
  schoolId: string;
  ownerName: string;
  actionTitle: string;
  dueDate?: string;
  status: 'open' | 'in_progress' | 'completed_verified';
  evidenceNote?: string;
  createdAt: string;
}

export interface StudentRecoveryRequest {
  id: string;
  studentId: string;
  schoolId: string;
  contactMasked: string;
  reason: string;
  status: 'pending_human_verification' | 'approved' | 'rejected';
  reviewedByRole?: string;
  createdAt: string;
}

export interface SchoolIntelligenceAuditEntry {
  id: string;
  actorAccountId: string;
  actorRole: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface SchoolIntelligenceV2State {
  beacons: ClassroomBeaconRecord[];
  calendars: AcademicCalendarRecord[];
  weeklyPlans: WeeklyLessonPlan[];
  monthlyPlans: MonthlyAcademicPlan[];
  annualPlans: AnnualAcademicPlan[];
  hierarchy: SupervisorHierarchyEntry[];
  evaluations: TeacherEvaluationRecord[];
  observations: SupervisorObservation[];
  feedback: AcademicFeedbackItem[];
  improvementActions: ImprovementActionItem[];
  recoveryRequests: StudentRecoveryRequest[];
  auditLogs: SchoolIntelligenceAuditEntry[];
}
