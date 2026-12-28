export type ProblemWorkflowStage =
  | 'REPORT'
  | 'CLASSIFY'
  | 'VERIFY'
  | 'ASSIGN'
  | 'INVESTIGATE'
  | 'PROPOSE_SOLUTION'
  | 'HUMAN_APPROVAL'
  | 'ACTION'
  | 'FOLLOW_UP'
  | 'RESOLUTION_EVIDENCE'
  | 'USER_FEEDBACK'
  | 'CLOSE_CASE';

export type OperationalStatus =
  | 'IMPLEMENTED'
  | 'TESTING'
  | 'VERIFIED'
  | 'BLOCKED BY EXTERNAL DEPENDENCY'
  | 'NOT IMPLEMENTED';

export type BrainAgentKey =
  | 'education'
  | 'healthcare'
  | 'transport'
  | 'economy'
  | 'employment'
  | 'consumer_protection'
  | 'community_safety'
  | 'government_services'
  | 'cybersecurity'
  | 'system_qa';

export interface BrainAgentDefinition {
  key: BrainAgentKey;
  name: string;
  mission: string;
  permissionScope: string;
  requiresHumanApproval: true;
}

export interface EsnxV3CaseEvent {
  id: string;
  actorRole: string;
  fromStage?: ProblemWorkflowStage;
  toStage: ProblemWorkflowStage;
  note: string;
  createdAt: string;
}

export interface EsnxV3ProblemCase {
  id: string;
  caseCode: string;
  category: BrainAgentKey;
  assignedAgent: BrainAgentKey;
  title: string;
  description: string;
  locationPrecision: string;
  responsibleDepartment: string;
  workflowStage: ProblemWorkflowStage;
  proposedSolution?: string;
  humanApproved: boolean;
  approvedByRole?: string;
  resolutionEvidence?: string;
  userFeedbackRating?: number;
  userFeedbackNote?: string;
  appealed: boolean;
  appealReason?: string;
  reporterAccountId: string;
  events: EsnxV3CaseEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface EsnxV3CountryConfig {
  countryCode: string;
  countryName: string;
  defaultLanguage: string;
  supportedLanguages: string[];
  currencyCode: string;
  timeZone: string;
  calendarSystem: string;
  dataProtectionNote: string;
  updatedAt: string;
}

export interface EsnxV3ModuleStatusItem {
  moduleKey: string;
  moduleName: string;
  domainGroup: string;
  operationalStatus: OperationalStatus;
  externalDependency?: string;
  lastVerifiedAt?: string;
}

export interface EsnxV3WorkflowRun {
  id: string;
  workflowName: string;
  idempotencyKey?: string;
  status: 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed';
  attempts: number;
  lastNote: string;
  createdAt: string;
}

export interface EsnxV3BrainState {
  cases: EsnxV3ProblemCase[];
  countryConfigs: EsnxV3CountryConfig[];
  workflowRuns: EsnxV3WorkflowRun[];
}
