export type WorkPlanCadence = 'annual' | 'quarterly' | 'monthly' | 'weekly' | 'daily';

export type WorkPlanStatus = 'planned' | 'in_progress' | 'completed' | 'delayed';

export interface WorkPlanRecord {
  id: string;
  employeeAccountId: string;
  employeeName: string;
  employeeRole: string;
  sector: string;
  department: string;
  cadence: WorkPlanCadence;
  periodLabel: string;
  title: string;
  objectives: string;
  targetMetric: string;
  progressPct: number;
  status: WorkPlanStatus;
  dueDate: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkReportStatus = 'submitted' | 'reviewed' | 'approved' | 'needs_improvement';

export interface WorkReportRecord {
  id: string;
  reportNumber: string;
  employeeAccountId: string;
  employeeName: string;
  employeeRole: string;
  sector: string;
  department: string;
  cadence: WorkPlanCadence;
  linkedPlanId?: string;
  title: string;
  completedWorkSummary: string;
  outcomesAndEvidence: string;
  challenges?: string;
  nextStepPlan?: string;
  completionPct: number;
  recipientRoles: string[];
  authorizedPersons: string[];
  authorizedInstitutions: string[];
  status: WorkReportStatus;
  supervisorScore?: number;
  supervisorFeedback?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  forwardedTo: string[];
  createdAt: string;
  updatedAt: string;
}

export type EvaluationRating =
  | 'exceptional'
  | 'exceeds_expectations'
  | 'meets_expectations'
  | 'needs_improvement'
  | 'critical_action_required';

export interface SupervisorEvaluationRecord {
  id: string;
  employeeAccountId?: string;
  employeeName: string;
  employeeIdCode?: string;
  employeeRole: string;
  sector: string;
  department: string;
  periodLabel: string;
  qualityScore: number;
  speedScore: number;
  attendanceScore: number;
  accountabilityScore: number;
  overallScore: number;
  rating: EvaluationRating;
  strengths: string;
  gaps: string;
  recommendation: string;
  evaluatorAccountId: string;
  evaluatorName: string;
  evaluatorRole: string;
  createdAt: string;
}

export type WarningLevel =
  | 'verbal_notice'
  | 'first_written'
  | 'final_warning'
  | 'show_cause';

export interface StaffWarningLetter {
  id: string;
  referenceNumber: string;
  employeeAccountId?: string;
  employeeName: string;
  employeeIdCode?: string;
  employeeRole: string;
  sector: string;
  department: string;
  level: WarningLevel;
  subject: string;
  reason: string;
  negligenceEvidence: string;
  correctiveActionRequired: string;
  deadlineDate: string;
  issuedByAccountId: string;
  issuedByName: string;
  issuedByRole: string;
  issuedAt: string;
  verificationHash: string;
  acknowledgedByEmployee: boolean;
  acknowledgedAt?: string;
  employeeResponse?: string;
}

export type RadarPersonType = 'student' | 'staff' | 'visitor' | 'unknown';
export type RadarSeverity = 'low' | 'medium' | 'high' | 'critical';
export type RadarIncidentStatus = 'active' | 'escalated_admin' | 'behaviour_logged' | 'resolved';

export interface RadarDirectoryMatch {
  personType: RadarPersonType;
  personId: string;
  fullName: string;
  idCode: string;
  photoDataUrl?: string;
  subtitle: string;
  departmentOrGrade: string;
  schoolId?: string;
}

export interface RadarIncidentRecord {
  id: string;
  incidentNumber: string;
  personType: RadarPersonType;
  personId?: string;
  fullName: string;
  idCode: string;
  photoDataUrl?: string;
  evidenceSnapshotDataUrl?: string;
  departmentOrGrade: string;
  schoolId?: string;
  location: string;
  disturbanceType: string;
  severity: RadarSeverity;
  description: string;
  status: RadarIncidentStatus;
  reportedByAccountId: string;
  reportedByName: string;
  reportedByRole: string;
  escalatedTargets: string[];
  linkedBehaviourRecordId?: string;
  resolutionNote?: string;
  verificationHash: string;
  createdAt: string;
  updatedAt: string;
}

export type ConferenceScope =
  | 'parent_school'
  | 'office_to_office'
  | 'institution_to_institution'
  | 'country_to_country';

export interface ConferenceNoteItem {
  id: string;
  authorName: string;
  authorRole: string;
  text: string;
  createdAt: string;
}

export interface ConferenceRoomRecord {
  id: string;
  joinCode: string;
  scope: ConferenceScope;
  title: string;
  hostName: string;
  hostOrganization: string;
  hostCountry: string;
  partnerOrganizations: string[];
  partnerCountries: string[];
  agenda: string;
  status: 'scheduled' | 'live' | 'ended';
  linkedGroupId?: string;
  createdByAccountId: string;
  scheduledFor: string;
  notes: ConferenceNoteItem[];
  createdAt: string;
  updatedAt: string;
}

export interface OperationsRadarState {
  workPlans: WorkPlanRecord[];
  workReports: WorkReportRecord[];
  supervisorEvaluations: SupervisorEvaluationRecord[];
  staffWarnings: StaffWarningLetter[];
  radarIncidents: RadarIncidentRecord[];
  conferences: ConferenceRoomRecord[];
}
