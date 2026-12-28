export type RadarDiscussionCategory =
  | 'education'
  | 'business'
  | 'transport'
  | 'government_services'
  | 'meetings'
  | 'consumer_complaints'
  | 'agriculture'
  | 'healthcare_admin'
  | 'community'
  | 'other';

export interface RadarTranscriptSegment {
  timestampSec: number;
  text: string;
  uncertainWords: string[];
}

export interface RadarActionItem {
  id: string;
  task: string;
  ownerExplicit?: string;
  dueDateExplicit?: string;
  status: 'pending' | 'completed';
}

export interface SmartRadarSessionRecord {
  id: string;
  sessionCode: string;
  title: string;
  category: RadarDiscussionCategory;
  categoryVerifiedByUser: boolean;
  languageCode: 'om' | 'am' | 'en' | 'other';
  environmentType: 'general' | 'school_child_safe' | 'institutional';
  consentObtained: boolean;
  consentNote: string;
  consentParticipantCount: number;
  transcriptionOnlyMode: boolean;
  audioRetained: boolean;
  retentionDays: number;
  speakerIdRecognitionEnabled: false; // Strictly prohibited without explicit legal basis
  processingStatus: 'idle' | 'active' | 'paused' | 'stopped' | 'processed' | 'deleted';
  transcriptEncrypted?: string;
  transcriptSegments: RadarTranscriptSegment[];
  transcriptUncertainTerms: string[];
  transcriptSha256?: string;
  summary: string;
  mainTopics: string[];
  questionsRaised: string[];
  decisionsRecorded: string[];
  actionItems: RadarActionItem[];
  aiProviderUsed?: string;
  ownerAccountId: string;
  authorizedParticipantRefs: string[];
  startedAt?: string;
  endedAt?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SmartRadarAuditEntry {
  id: string;
  sessionId?: string;
  actorAccountId: string;
  actorRole: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface SmartRadarXState {
  sessions: SmartRadarSessionRecord[];
  auditLogs: SmartRadarAuditEntry[];
}
