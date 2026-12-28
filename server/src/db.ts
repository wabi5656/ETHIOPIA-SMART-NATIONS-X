import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  buildDefaultEthiopia2050Data,
  buildDefaultStudentBehaviourSuite,
  buildDefaultXBusinessData,
} from './behaviourBusiness2050Defaults.ts';
import {
  defaultPostgresAdapter,
  getPostgresConfigError,
  isPostgresConfigured,
  SerializedPostgresWriter,
  type PostgresStateAdapter,
} from './postgresStore.ts';
import type {
  AcademicNotice,
  AcademicYearRecord,
  AdminCreationRequest,
  AdminHierarchyNode,
  AgriAdvisory,
  AgriMarketPrice,
  AiAssistanceEntry,
  ApplicationLinkConfig,
  ApprovalWorkflowConfig,
  AssessmentConfiguration,
  AttendanceAudioAlertEvent,
  AttendanceRecord,
  AttendanceSensorConfig,
  AttendanceSensorEvent,
  AuditLogEntry,
  BehaviourNote,
  BiometricConsent,
  BiometricDevice,
  BleSchoolCalibration,
  CallXCallRecord,
  CallXGroup,
  CallXMessage,
  CallXSafetyRecord,
  CentralCommentArchiveEvent,
  CitizenFeedbackItem,
  ClassSectionRecord,
  ConsentRecordItem,
  Course,
  CourseAssignment,
  CustomLanguagePack,
  DigitalCertificateRecord,
  DocumentApproval,
  DynamicPermissionGrant,
  EducationTransferRecord,
  EmergencyAccessLog,
  EmployeeActivityEntry,
  EmployeeMovementRecord,
  EmploymentApplication,
  EmploymentOpportunity,
  EncryptedBackupSnapshot,
  EnterpriseData,
  ExaminationAttemptRecord,
  ExaminationRecord,
  ExternalIntegrationStatus,
  FaydaVerificationLogEntry,
  FayidaKooWorkspace,
  FeeInvoice,
  FinanceTransaction,
  FrontendErrorReport,
  GlobalCustomRole,
  GlobalNetworkData,
  GlobalPassportPortfolioItem,
  GlobalRegionId,
  GlobalTenantRecord,
  GradingRule,
  HierarchicalComment,
  IdentityCorrectionAppeal,
  IdentityFraudIncident,
  InfinityApprovalRequest,
  InfrastructureCostItem,
  InnovationListing,
  InternationalUniversityItem,
  LearningResource,
  LocalProductItem,
  MarkChangeHistoryEntry,
  MarkEntry,
  ModuleAssignmentRecord,
  ModuleGovernanceRecord,
  ModuleKey,
  NationalIdentityProfile,
  NationalInstitutionRecord,
  NationalServiceItem,
  NotificationItem,
  OutboxEventRecord,
  PassportShareConsentItem,
  PaymentSettings,
  PublicProjectItem,
  PublicStudentBleToken,
  PublicUserAccount,
  RegistrationPayment,
  ScholarshipApplication,
  ScholarshipProgram,
  School,
  SemesterRecord,
  ServerErrorLog,
  ServiceRequestRecord,
  SignedReleaseProposal,
  SkillsPassportRecord,
  SmartAttendanceEntry,
  SmartAttendanceSession,
  SmartScoreBoxEntry,
  Student,
  StudentBiometric,
  StudentIdCardRecord,
  StudentProtectionAuditAction,
  StudentProtectionState,
  StudentProtectionSummary,
  SubjectItem,
  SuperEcosystemData,
  SupportTicketRecord,
  SyncLogEntry,
  SystemModuleFlag,
  SystemTestingSandboxState,
  Teacher,
  TeacherAssignmentRecord,
  TelecomGatewayConfig,
  TerritorialUnit,
  TourismSiteItem,
  TranslationOverrideRecord,
  UniversalApprovalRequest,
  UniversalEmployeeRecord,
  UserProfileRecord,
  UserRole,
  WaterReportItem,
  WorkspaceData,
} from '../../src/types/uems.ts';
import { getModuleCategory, MODULE_ROUTE_MAP } from '../../src/utils/routeMap.ts';
import { getFaydaAdapterStatus } from './services/faydaAdapter.ts';

export const ETHIOPIAN_BANKS: string[] = [
  'Commercial Bank of Ethiopia',
  'Awash Bank',
  'Dashen Bank',
  'Bank of Abyssinia',
  'Cooperative Bank of Oromia',
  'Nib International Bank',
  'Hibret Bank',
  'Wegagen Bank',
  'Zemen Bank',
  'Oromia Bank',
  'Bunna Bank',
  'Berhan Bank',
  'Abay Bank',
  'Addis International Bank',
  'Debub Global Bank',
  'Enat Bank',
  'Lion International Bank',
  'ZamZam Bank',
  'Hijra Bank',
  'Siinqee Bank',
  'Tsehay Bank',
  'Ahadu Bank',
  'Goh Betoch Bank',
  'Shabelle Bank',
  'Tsedey Bank',
  'Amhara Bank',
];

export interface AdminCredential {
  salt: string;
  hash: string;
  updatedAt: string;
}

export interface MfaCredential {
  enabled: boolean;
  secretEncrypted?: string;
  pendingSecretEncrypted?: string;
  enrolledAt?: string;
}

export interface PersonCredential {
  personType: 'student' | 'teacher';
  personId: string;
  username: string;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface BiometricDeviceRecord extends BiometricDevice {
  tokenHash: string;
}

export interface BiometricEventLog {
  id: string;
  deviceId: string;
  eventId: string;
  studentId?: string;
  method: 'fingerprint' | 'face' | 'manual';
  status: 'accepted' | 'rejected';
  reason?: string;
  receivedAt: string;
}

export interface NationalIdentityRecord extends NationalIdentityProfile {
  nationalIdEncrypted?: string;
  nationalIdHmac?: string;
}

export interface UserAccountRecord extends PublicUserAccount {
  salt: string;
  hash: string;
  phone?: string;
  parentUserId?: string;
  studentId?: string;
  preferredLanguage?: string;
  mfaSecretEncrypted?: string;
  resetTokenHash?: string;
  resetTokenExpiresAt?: string;
  lastPasswordResetAt?: string;
  failedLoginCount?: number;
  lockedUntil?: string;
  blockedAt?: string;
  securityStage?: number;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt?: string;
  createdAt: string;
}

export interface OwnerRecoveryCodeRecord {
  id: string;
  userId: string;
  codeHash: string;
  usedAt?: string;
  createdAt: string;
}

export interface SecurityAlertOutboxRecord {
  id: string;
  dedupeKey: string;
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  recipientMasked: string;
  subject: string;
  body: string;
  status: 'pending' | 'sent' | 'retry' | 'failed';
  attempts: number;
  lastError?: string;
  createdAt: string;
  sentAt?: string;
}

export interface RevokedTokenRecord {
  jti: string;
  exp: number;
}

export interface RefreshTokenRecord {
  id: string;
  tokenHash: string;
  accountId: string;
  role: Exclude<UserRole, 'viewer'>;
  username: string;
  name: string;
  schoolId?: string;
  expiresAt: string;
  revokedAt?: string;
  replacedByHash?: string;
  createdAt: string;
}

export interface StudentBleTokenRecord extends PublicStudentBleToken {
  tokenSecretHash: string;
}

export interface PersistedDatabase
  extends Omit<
    WorkspaceData,
    'biometricDevices' | 'nationalIdentities' | 'integrations' | 'userAccounts' | 'studentBleTokens'
  > {
  adminCredential: AdminCredential | null;
  mfaCredential: MfaCredential | null;
  personCredentials: PersonCredential[];
  userAccounts: UserAccountRecord[];
  revokedTokens: RevokedTokenRecord[];
  refreshTokens: RefreshTokenRecord[];
  passwordResetTokens?: PasswordResetTokenRecord[];
  ownerRecoveryCodes?: OwnerRecoveryCodeRecord[];
  securityAlertsOutbox?: SecurityAlertOutboxRecord[];
  biometricDevices: BiometricDeviceRecord[];
  biometricEventLogs: BiometricEventLog[];
  nationalIdentities: NationalIdentityRecord[];
  serverErrorLogs: ServerErrorLog[];
  studentBleTokens?: StudentBleTokenRecord[];
  studentProtectionState?: StudentProtectionState;
  prosperityState?: import('../../src/types/prosperity.ts').ProsperityEngineState;
  nationalOperations?: import('../../src/types/uems.ts').NationalOperationRecord[];
  operationsRadarState?: import('../../src/types/operationsRadar.ts').OperationsRadarState;
  masterEcosystemState?: import('../../src/types/masterEcosystem.ts').MasterEcosystemState;
  smartSuiteState?: import('../../src/types/ethioSmartSuite.ts').SmartSuiteState;
  safetyAndDeviceState?: import('../../src/types/safetyAndDevice.ts').SafetyAndDeviceState;
  jobRadarState?: import('../../src/types/lifeAndJobRadar.ts').JobRadarState;
  lifeEngineState?: import('../../src/types/lifeAndJobRadar.ts').LifeEngineState;
  universalTransitState?: import('../../src/types/universalTransit.ts').UniversalTransitState;
  costOfLivingTenantState?: import('../../src/types/costOfLivingTenant.ts').CostOfLivingTenantState;
  globalMobilityV10State?: import('../../src/types/globalMobilityV10.ts').GlobalMobilityV10State;
  smartEducationXState?: import('../../src/types/smartEducationV12.ts').SmartEducationXState;
  smartRadarXState?: import('../../src/types/smartRadarV13.ts').SmartRadarXState;
  safetyRadarV135State?: import('../../src/types/safetyRadarV135.ts').SafetyRadarV135State;
  qrClassroomAttendanceState?: import('../../src/types/qrClassroomAttendance.ts').QrClassroomAttendanceState;
  schoolIntelligenceV2State?: import('../../src/types/schoolIntelligenceV2.ts').SchoolIntelligenceV2State;
  esnxV3BrainState?: import('../../src/types/esnxV3Brain.ts').EsnxV3BrainState;
  menuPermissionState?: import('../../src/types/menuControl.ts').MenuPermissionState;
  smartMarkRecords?: import('../../src/types/smartMarks.ts').SmartMarkRecord[];
  smartMarkWeights?: Record<string, import('../../src/types/smartMarks.ts').AssessmentWeights>;
  syncedClientIds?: string[];
  idempotencyRecords?: Array<{
    key: string;
    entityType: string;
    entityId: string;
    statusCode: number;
    createdAt: string;
    responseSummary: Record<string, unknown>;
  }>;
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_FILE = path.join(DATA_DIR, 'uems-store.json');

const EPHEMERAL_AES_KEY = crypto.randomBytes(32);

function getFieldEncryptionKey(): Buffer {
  const envKey = (process.env.UEMS_FIELD_ENCRYPTION_KEY || '').trim();
  if (envKey) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  return EPHEMERAL_AES_KEY;
}

export function encryptSensitiveField(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getFieldEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${encrypted.toString('hex')}`;
}

export function decryptSensitiveField(ciphertext: string): string | null {
  try {
    const parts = ciphertext.split('.');
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, encHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getFieldEncryptionKey(),
      Buffer.from(ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

const EPHEMERAL_NID_PEPPER = crypto.randomBytes(32).toString('hex');

export function hmacLookupKey(rawValue: string): string {
  const normalized = rawValue.trim().toUpperCase().replace(/\s+/g, '');
  const key = (process.env.UEMS_NID_HMAC_PEPPER || '').trim() || EPHEMERAL_NID_PEPPER;
  return crypto.createHmac('sha256', key).update(normalized).digest('hex');
}

export function maskIdentifier(rawValue: string): string {
  const clean = rawValue.trim();
  if (clean.length <= 4) return '****';
  return `${clean.slice(0, 3)}-****-${clean.slice(-4)}`;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getPastIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

export function hashSecret(secret: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(32).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifySecret(secret: string, salt: string, expectedHashHex: string): boolean {
  const derived = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function computeStudentIntegrityHash(student: Pick<Student, 'studentUuid' | 'studentCode' | 'fullName' | 'enrollmentDate' | 'schoolId'>): string {
  const canonical = [
    student.studentUuid || '',
    student.studentCode || '',
    student.fullName || '',
    student.enrollmentDate || '',
    student.schoolId || '',
  ].join('|');
  return sha256Hex(canonical);
}

export function ensureStudentProtectionState(db: PersistedDatabase): StudentProtectionState {
  if (!db.studentProtectionState) {
    db.studentProtectionState = {
      deletionRequests: [],
      auditEntries: [],
      encryptedBackups: [],
      autoBackupEnabled: true,
    };
  }
  if (!Array.isArray(db.studentProtectionState.deletionRequests)) {
    db.studentProtectionState.deletionRequests = [];
  }
  if (!Array.isArray(db.studentProtectionState.auditEntries)) {
    db.studentProtectionState.auditEntries = [];
  }
  if (!Array.isArray(db.studentProtectionState.encryptedBackups)) {
    db.studentProtectionState.encryptedBackups = [];
  }
  if (typeof db.studentProtectionState.autoBackupEnabled !== 'boolean') {
    db.studentProtectionState.autoBackupEnabled = true;
  }
  return db.studentProtectionState;
}

export function appendStudentProtectionAudit(
  db: PersistedDatabase,
  entry: {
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
    ipHint?: string;
    blocked?: boolean;
    severity?: 'info' | 'warning' | 'critical';
    details?: string;
  },
) {
  const state = ensureStudentProtectionState(db);
  const record = {
    id: makeId('spaud'),
    timestamp: new Date().toISOString(),
    severity: entry.severity || (entry.blocked ? 'critical' : 'info'),
    ...entry,
  };
  state.auditEntries = [record, ...state.auditEntries].slice(0, 1000);
  return record;
}

export function getStudentProtectionSummary(db: PersistedDatabase): StudentProtectionSummary {
  const state = ensureStudentProtectionState(db);
  const students = db.students || [];
  const archivedCount = students.filter((s) => s.isArchived || s.status === 'Archived').length;
  const activeCount = students.length - archivedCount;
  const pendingDeletionRequests = state.deletionRequests.filter(
    (r) => r.status === 'pending_super_admin',
  ).length;
  const blockedAttemptsCount = state.auditEntries.filter((e) => e.blocked).length;
  return {
    totalRegistered: students.length,
    activeCount,
    archivedCount,
    pendingDeletionRequests,
    blockedAttemptsCount,
    backupCount: state.encryptedBackups.length,
    lastAutoBackupAt: state.lastAutoBackupAt,
    autoBackupEnabled: state.autoBackupEnabled,
  };
}

export function getExternalIntegrationsStatus(): ExternalIntegrationStatus[] {
  const fayda = getFaydaAdapterStatus();
  const paymentGatewayConfigured = Boolean((process.env.PAYMENT_GATEWAY_API_KEY || '').trim());
  const messagingConfigured = Boolean((process.env.SMS_GATEWAY_API_KEY || '').trim());
  const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());

  return [
    {
      key: 'government_nid',
      name: 'Fayda National ID Verification Service',
      status: fayda.configured ? 'configured' : 'not_configured',
      detail: fayda.detail,
    },
    {
      key: 'payment_gateway',
      name: 'Automated Bank & Mobile Payment Gateway',
      status: paymentGatewayConfigured ? 'not_configured' : 'manual_workflow_only',
      detail:
        'Manual bank transfer reference workflow active (26 Ethiopian banks). Automated gateway webhook awaiting authorized bank connector.',
    },
    {
      key: 'messaging_sms',
      name: 'National SMS / Email Notification Dispatch',
      status: 'not_configured',
      detail: messagingConfigured
        ? 'Gateway variable set; live carrier verification pending.'
        : 'In-app Parent & Director notifications active; external SMS/email dispatch awaiting carrier gateway setup.',
    },
    {
      key: 'ai_assistant',
      name: 'Ethiopian Multilingual AI Assistant (Advisory)',
      status: geminiConfigured ? 'configured' : 'not_configured',
      detail: geminiConfigured
        ? 'Gemini API connected server-side for English, Afaan Oromoo & Amharic Q&A, agriculture, public services, and education with human oversight.'
        : 'Server GEMINI_API_KEY not configured yet. Configure GEMINI_API_KEY in Secrets to activate live AI responses.',
    },
    {
      key: 'agri_telemetry',
      name: 'Regional Agricultural Market & Weather Feed',
      status: 'not_configured',
      detail:
        'Prototype uses clearly labelled DEMO DATA. Live ECX / Ministry of Agriculture / NMI weather API requires authorized production credentials (Phase 4).',
    },
    {
      key: 'disaster_feed',
      name: 'National Disaster Early Warning & Sensor Telemetry',
      status: 'planned_phase_5',
      detail:
        'Prototype alert dispatch active locally; live EDRMC hydrological/seismic feeds planned for Phase 4-5 authorized integration.',
    },
  ];
}

function computeAuditEntryHash(entry: {
  previousHash: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
  schoolId?: string;
  createdAt: string;
}): string {
  const payload = JSON.stringify({
    previousHash: entry.previousHash,
    actorName: entry.actorName,
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId || '',
    details: entry.details || '',
    schoolId: entry.schoolId || '',
    createdAt: entry.createdAt,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function appendAudit(
  db: PersistedDatabase,
  actorName: string,
  actorRole: UserRole,
  action: string,
  entityType: string,
  entityId?: string,
  details?: string,
  schoolId?: string,
) {
  const createdAt = new Date().toISOString();
  const previousHash = db.auditLogs[0]?.entryHash || 'GENESIS';
  const entryHash = computeAuditEntryHash({
    previousHash,
    actorName,
    actorRole,
    action,
    entityType,
    entityId,
    details,
    schoolId,
    createdAt,
  });
  db.auditLogs.unshift({
    id: makeId('aud'),
    schoolId,
    actorName,
    actorRole,
    action,
    entityType,
    entityId,
    details,
    previousHash,
    entryHash,
    createdAt,
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
}

export function verifyAuditChain(auditLogs: PersistedDatabase['auditLogs']): {
  valid: boolean;
  checkedEntries: number;
  brokenAtIndex: number | null;
  reason: string;
} {
  const chained = auditLogs.filter((entry) => Boolean(entry.entryHash));
  if (chained.length === 0) {
    return {
      valid: true,
      checkedEntries: 0,
      brokenAtIndex: null,
      reason: 'No hash-chained entries recorded yet.',
    };
  }
  for (let i = 0; i < chained.length; i += 1) {
    const cur = chained[i];
    const expectedHash = computeAuditEntryHash({
      previousHash: cur.previousHash || 'GENESIS',
      actorName: cur.actorName,
      actorRole: cur.actorRole,
      action: cur.action,
      entityType: cur.entityType,
      entityId: cur.entityId,
      details: cur.details,
      schoolId: cur.schoolId,
      createdAt: cur.createdAt,
    });
    if (expectedHash !== cur.entryHash) {
      return {
        valid: false,
        checkedEntries: i + 1,
        brokenAtIndex: i,
        reason: `Entry hash mismatch detected at audit record ${cur.id}.`,
      };
    }
    if (i < chained.length - 1 && cur.previousHash && cur.previousHash !== 'GENESIS') {
      const prev = chained[i + 1];
      if (prev.entryHash && cur.previousHash !== prev.entryHash) {
        return {
          valid: false,
          checkedEntries: i + 1,
          brokenAtIndex: i,
          reason: `Hash chain link broken between ${cur.id} and ${prev.id}.`,
        };
      }
    }
  }
  return {
    valid: true,
    checkedEntries: chained.length,
    brokenAtIndex: null,
    reason: `All ${chained.length} hash-chained audit entries verified intact.`,
  };
}

export function buildDefaultEnterpriseData(schools: School[]): EnterpriseData {
  const nowIso = new Date().toISOString();
  const adminRoles: UserRole[] = [
    'national_admin',
    'regional_admin',
    'zonal_admin',
    'city_admin',
    'school_admin',
    'director',
    'university_admin',
  ];
  const staffRoles: UserRole[] = [...adminRoles, 'registrar', 'teacher', 'exam_officer', 'finance'];

  return {
    institutionAdmins: schools.slice(0, 1).map((s) => ({
      id: `iadm-${s.id}`,
      schoolId: s.id,
      schoolName: s.name,
      username: 'school.admin',
      fullName: `School Administrator (${s.name})`,
      adminTier: 'institution_admin',
      department: 'Executive Administration',
      permissions: ['users', 'staff', 'students', 'teachers', 'departments', 'academics', 'reports'],
      status: 'active',
      assignedBy: 'Barsiisaa Mitiku Mamo Nagari',
      createdAt: nowIso.slice(0, 10),
      updatedAt: nowIso.slice(0, 10),
    })),
    profileMenuPermissions: [
      { menuKey: 'institution_admin', label: 'Institution Administration', moduleKey: 'enterprise-control', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: adminRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'user_management', label: 'User Management', moduleKey: 'admin-accounts', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: adminRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'staff_management', label: 'Staff Management', moduleKey: 'uems-infinity', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: adminRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'student_management', label: 'Student Management', moduleKey: 'students', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: staffRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'teacher_management', label: 'Teacher Management', moduleKey: 'teachers', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: adminRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'department_management', label: 'Department Management', moduleKey: 'academics', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: adminRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'academic_management', label: 'Academic Management', moduleKey: 'academics', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: staffRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'permission_management', label: 'Permission Management', moduleKey: 'master-governance', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: ['national_admin', 'regional_admin'], updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'security_dashboard', label: 'Security Dashboard', moduleKey: 'security', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: adminRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'activity_monitoring', label: 'Activity Monitoring', moduleKey: 'enterprise-control', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: adminRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'backup_recovery', label: 'Data Backup and Recovery', moduleKey: 'enterprise-control', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: ['national_admin', 'regional_admin'], updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'institutional_settings', label: 'Institutional Settings', moduleKey: 'enterprise-control', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: adminRoles, updatedBy: 'System', updatedAt: nowIso },
      { menuKey: 'reports_analytics', label: 'Reports and Analytics', moduleKey: 'analytics', enabledGlobally: true, disabledSchoolIds: [], allowedRoles: staffRoles, updatedBy: 'System', updatedAt: nowIso },
    ],
    institutionalPolicies: schools.map((s) => ({
      schoolId: s.id,
      schoolName: s.name,
      countryCode: 'ET',
      educationSystem: 'Ethiopian National Curriculum',
      academicCalendar: 'Ethiopian (13-Month)',
      gradingSystem: 'Percentage / Letter (A-F)',
      currencyCode: 'ETB',
      defaultLanguage: 'om',
      updatedBy: 'System',
      updatedAt: nowIso,
    })),
    securityIncidents: [],
    backups: [],
    documents: [],
    identityInvestigations: [],
    developerMembers: [
      {
        id: 'dev-owner-01',
        username: 'national.admin',
        fullName: 'Barsiisaa Mitiku Mamo Nagari',
        developerRole: 'global_platform_owner',
        status: 'active',
        approvedBy: 'Platform Genesis',
        createdAt: nowIso.slice(0, 10),
      },
    ],
    developerFeatures: [
      {
        id: 'feat-smart-analytics-21',
        featureCode: 'FEAT-SMART-ANALYTICS-21',
        name: 'Smart Academic Analytics',
        description: 'Automated class performance comparisons, continuous assessment summaries, and privacy-preserving regional trend reports.',
        developerName: 'Barsiisaa Mitiku Mamo Nagari',
        versionNumber: '2.1.0',
        previousVersion: '2.0.0',
        stage: 'feature_activation',
        securityStatus: 'passed',
        compatibilityStatus: 'passed',
        activationStatus: 'active',
        targetScope: 'all_users',
        targetRoles: [],
        targetSchoolIds: [],
        apiSpecSummary: 'GET /api/global-network/analytics/summary',
        migrationNotes: 'Additive read-only analytics projection (no destructive schema changes).',
        documentation: 'Available to all authorized educators and administrators under Reports & Global Analytics.',
        rolloutPercent: 100,
        stageHistory: [
          { stage: 'feature_submitted', actor: 'Barsiisaa Mitiku Mamo Nagari', at: nowIso },
          { stage: 'final_approval', actor: 'Barsiisaa Mitiku Mamo Nagari', note: 'Verified baseline release', at: nowIso },
          { stage: 'feature_activation', actor: 'Barsiisaa Mitiku Mamo Nagari', at: nowIso },
        ],
        submittedAt: nowIso,
        deployedAt: nowIso,
      },
      {
        id: 'feat-transcript-idp-22',
        featureCode: 'FEAT-TRANSCRIPT-IDP-22',
        name: 'Smart Transcript Review Queue',
        description: 'Extracts draft student transcript fields for human verification before official enrollment approval.',
        developerName: 'UEMS Engineering Team',
        versionNumber: '2.2.0-rc1',
        previousVersion: '2.1.0',
        stage: 'technical_review',
        securityStatus: 'pending',
        compatibilityStatus: 'passed',
        activationStatus: 'inactive',
        targetScope: 'admins',
        targetRoles: ['school_admin', 'director', 'registrar', 'national_admin'],
        targetSchoolIds: [],
        apiSpecSummary: 'POST /api/enterprise/documents/:id/extract-transcript',
        migrationNotes: 'Uses additive digital_documents table from migration 016.',
        documentation: 'Never auto-approves extracted academic records; always requires authorized officer review.',
        rolloutPercent: 25,
        stageHistory: [
          { stage: 'feature_submitted', actor: 'UEMS Engineering Team', at: nowIso },
          { stage: 'initial_review', actor: 'Feature Reviewer', at: nowIso },
          { stage: 'technical_review', actor: 'Chief Technical Administrator', at: nowIso },
        ],
        submittedAt: nowIso,
      },
    ],
  };
}

function buildDefaultTerritorialUnits(): TerritorialUnit[] {
  const today = getTodayIso();
  return [
    {
      id: 'tu-fed-01',
      unitCode: 'ETH-FED',
      unitName: 'Federal Ministry of Education (Ethiopia)',
      level: 'federal',
      status: 'active',
      createdBy: 'Barsiisaa Mitiku Mamo Nagari',
      approvedBy: 'Super Administrator',
      createdAt: today,
    },
    {
      id: 'tu-reg-orm',
      unitCode: 'ETH-REG-ORM',
      unitName: 'Oromia National Regional State',
      level: 'region',
      parentUnitId: 'tu-fed-01',
      status: 'active',
      createdBy: 'Super Administrator',
      approvedBy: 'Super Administrator',
      createdAt: today,
    },
    {
      id: 'tu-reg-aa',
      unitCode: 'ETH-REG-FIN',
      unitName: 'Addis Ababa / Finfinne City Administration',
      level: 'region',
      parentUnitId: 'tu-fed-01',
      status: 'active',
      createdBy: 'Super Administrator',
      approvedBy: 'Super Administrator',
      createdAt: today,
    },
    {
      id: 'tu-zn-fin',
      unitCode: 'ORM-ZN-FIN',
      unitName: 'Finfinne Surrounding Special Zone',
      level: 'zone',
      parentUnitId: 'tu-reg-orm',
      status: 'active',
      createdBy: 'Regional Administrator',
      approvedBy: 'Super Administrator',
      createdAt: today,
    },
    {
      id: 'tu-zn-ws',
      unitCode: 'ORM-ZN-WSH',
      unitName: 'West Shewa Zone',
      level: 'zone',
      parentUnitId: 'tu-reg-orm',
      status: 'active',
      createdBy: 'Regional Administrator',
      approvedBy: 'Super Administrator',
      createdAt: today,
    },
    {
      id: 'tu-wor-bur',
      unitCode: 'ORM-WOR-BUR',
      unitName: 'Burayu Woreda Education Office',
      level: 'woreda',
      parentUnitId: 'tu-zn-fin',
      status: 'active',
      createdBy: 'Zonal Administrator',
      approvedBy: 'Super Administrator',
      createdAt: today,
    },
    {
      id: 'tu-wor-amb',
      unitCode: 'ORM-WOR-AMB',
      unitName: 'Ambo Woreda Education Office',
      level: 'woreda',
      parentUnitId: 'tu-zn-ws',
      status: 'active',
      createdBy: 'Zonal Administrator',
      approvedBy: 'Super Administrator',
      createdAt: today,
    },
  ];
}

function buildDefaultNationalInstitutions(schools: School[]): NationalInstitutionRecord[] {
  const today = getTodayIso();
  const base: NationalInstitutionRecord[] = [
    {
      id: 'inst-fed-001',
      institutionCode: 'INST-ETH-MOE-001',
      institutionName: 'Federal Ministry of Education HQ',
      institutionLevel: 'federal',
      territorialUnitId: 'tu-fed-01',
      region: 'Federal',
      zone: 'Federal HQ',
      woreda: 'Arada',
      ownershipType: 'government',
      approvalStatus: 'approved',
      registeredBy: 'Barsiisaa Mitiku Mamo Nagari',
      approvedBy: 'Super Administrator',
      createdAt: today,
      updatedAt: today,
    },
    {
      id: 'inst-reg-orm',
      institutionCode: 'INST-ORM-OEB-001',
      institutionName: 'Oromia Education Bureau',
      institutionLevel: 'regional',
      territorialUnitId: 'tu-reg-orm',
      region: 'Oromia',
      zone: 'Finfinne Special Zone',
      woreda: 'Finfinne',
      ownershipType: 'government',
      approvalStatus: 'approved',
      registeredBy: 'Regional Administrator',
      approvedBy: 'Super Administrator',
      createdAt: today,
      updatedAt: today,
    },
  ];
  const fromSchools: NationalInstitutionRecord[] = schools.map((sch) => ({
    id: `inst-${sch.id}`,
    institutionCode: sch.schoolCode,
    institutionName: sch.name,
    institutionLevel:
      sch.institutionTier === 'university' || sch.institutionTier === 'masters' || sch.institutionTier === 'phd'
        ? 'university'
        : sch.institutionTier === 'tvet'
          ? 'tvet'
          : 'school',
    territorialUnitId: 'tu-wor-bur',
    region: sch.region,
    zone: sch.zone,
    woreda: sch.woreda,
    schoolId: sch.id,
    ownershipType: 'government',
    approvalStatus: 'approved',
    registeredBy: 'Super Administrator',
    approvedBy: 'Super Administrator',
    createdAt: today,
    updatedAt: today,
  }));
  return [...base, ...fromSchools];
}

function buildDefaultUniversalEmployees(
  schools: School[],
  teachers: Teacher[],
  students: Student[],
): UniversalEmployeeRecord[] {
  const today = getTodayIso();
  const schoolById = new Map(schools.map((s) => [s.id, s]));
  return teachers.map((tch, idx) => {
    const sch = schoolById.get(tch.schoolId) || schools[0];
    const linkedStudentIds = students
      .filter((st) => st.schoolId === tch.schoolId)
      .slice(0, 6)
      .map((st) => st.id);
    return {
      id: `uemp-${tch.id}`,
      employeeId: `EMP-ETH-${String(1001 + idx)}`,
      employeeCode: tch.staffCode,
      fullName: tch.fullName,
      gender: idx % 2 === 0 ? 'Male' : 'Female',
      positionTitle: idx === 0 ? 'Senior Academic Instructor' : 'Classroom Teacher',
      department: tch.department,
      institutionId: `inst-${sch.id}`,
      institutionName: sch.name,
      institutionCode: sch.schoolCode,
      region: sch.region,
      zone: sch.zone,
      woreda: sch.woreda,
      schoolId: sch.id,
      schoolName: sch.name,
      phoneNumber: tch.phone,
      email: tch.email,
      employmentStatus: tch.status === 'On Leave' ? 'on_leave' : 'active',
      registrationDate: tch.approvedAt || today,
      accountStatus: 'active',
      assignedClasses: tch.assignedClasses,
      assignedSubjects: tch.subjects,
      linkedStudentIds,
      approvedBy: tch.approvedBy || 'Super Administrator',
      approvedAt: tch.approvedAt || today,
      createdAt: today,
      updatedAt: today,
    };
  });
}

function buildDefaultSmartScoreBoxes(
  students: Student[],
  subjects: SubjectItem[],
): SmartScoreBoxEntry[] {
  const today = getTodayIso();
  const primarySubject = subjects[0] || { id: 'sub-001', name: 'Mathematics' };
  const targetStudents = students.filter((s) => s.schoolId === (students[0]?.schoolId || 'sch-001')).slice(0, 6);
  return targetStudents.map((stu, idx) => {
    const incomplete = idx === targetStudents.length - 1;
    const assessmentScore = 17 - (idx % 3);
    const quizScore = 8 + (idx % 2);
    const medScore = 24 - (idx % 4);
    const finalScore = incomplete ? null : 35 - (idx % 5);
    const totalScore =
      assessmentScore + quizScore + medScore + (finalScore ?? 0);
    const percentage = Number(totalScore.toFixed(1));
    const gradeLetter = incomplete
      ? 'INC'
      : percentage >= 90
        ? 'A+'
        : percentage >= 85
          ? 'A'
          : percentage >= 75
            ? 'B'
            : percentage >= 60
              ? 'C'
              : percentage >= 50
                ? 'D'
                : 'F';
    return {
      id: `smb-${stu.id}-${primarySubject.id}`,
      schoolId: stu.schoolId,
      studentId: stu.id,
      studentCode: stu.studentCode,
      studentName: stu.fullName,
      subjectId: primarySubject.id,
      subjectName: primarySubject.name,
      gradeLevel: stu.gradeLevel,
      section: stu.section,
      academicYear: stu.academicYear || '2026/2027',
      term: 'Semester 1',
      assessmentScore,
      quizScore,
      medScore,
      finalScore,
      totalScore,
      percentage,
      gradeLetter,
      resultStatus: incomplete ? 'Incomplete' : percentage >= 50 ? 'Pass' : 'Fail',
      validationIndicator: incomplete ? 'yellow' : idx === 0 ? 'blue' : 'green',
      approvalState: idx === 0 ? 'approved' : incomplete ? 'draft' : 'saved',
      locked: idx === 0,
      updatedBy: 'Dr. Tola Mosisa',
      approvedBy: idx === 0 ? 'National Administrator' : undefined,
      approvedAt: idx === 0 ? today : undefined,
      updatedAt: today,
    };
  });
}

function createInitialSeed(): PersistedDatabase {
  const today = getTodayIso();
  const yesterday = getPastIso(1);
  const twoDaysAgo = getPastIso(2);

  const schools: School[] = [
    {
      id: 'sch-001',
      schoolCode: 'ORM-FIN-001',
      name: 'Oromia Universal Academy',
      institutionTier: 'preparatory',
      region: 'Oromia',
      zone: 'Finfinne Special Zone',
      woreda: 'Bole',
      city: 'Finfinne',
      address: 'Bole Sub-City, Campus 1',
      status: 'active',
    },
    {
      id: 'sch-002',
      schoolCode: 'ORM-ADA-002',
      name: 'Adama Science Model School',
      institutionTier: 'secondary',
      region: 'Oromia',
      zone: 'East Shewa',
      woreda: 'Adama',
      city: 'Adama',
      address: 'Adama Kebele 04, STEM Block',
      status: 'active',
    },
    {
      id: 'sch-003',
      schoolCode: 'ORM-JIM-003',
      name: 'Jimma TVET & STEM Institute',
      institutionTier: 'tvet',
      region: 'Oromia',
      zone: 'Jimma',
      woreda: 'Jimma Town',
      city: 'Jimma',
      address: 'Mentina Avenue, Campus B',
      status: 'active',
    },
    {
      id: 'sch-004',
      schoolCode: 'NAT-FIN-004',
      name: 'Finfinne National University',
      institutionTier: 'university',
      region: 'Addis Ababa / Finfinne',
      zone: 'Central University Zone',
      woreda: 'Yeka',
      city: 'Finfinne',
      address: 'University Main Campus, Graduate Wing',
      status: 'active',
    },
    {
      id: 'sch-005',
      schoolCode: 'ORM-BIS-005',
      name: 'Bishoftu Early Childhood Academy',
      institutionTier: 'kindergarten',
      region: 'Oromia',
      zone: 'East Shewa',
      woreda: 'Bishoftu',
      city: 'Bishoftu',
      address: 'Hora Lake District, KG Wing',
      status: 'active',
    },
    {
      id: 'sch-006',
      schoolCode: 'ORM-ADA-P06',
      name: 'Adama Universal Academy — Primary School',
      institutionTier: 'primary',
      region: 'Oromia',
      zone: 'East Shewa',
      woreda: 'Adama',
      city: 'Adama',
      address: 'Adama City, Universal Campus — Primary Wing',
      status: 'active',
    },
    {
      id: 'sch-007',
      schoolCode: 'ORM-ADA-S07',
      name: 'Adama Universal Academy — Secondary School',
      institutionTier: 'secondary',
      region: 'Oromia',
      zone: 'East Shewa',
      woreda: 'Adama',
      city: 'Adama',
      address: 'Adama City, Universal Campus — Secondary Wing',
      status: 'active',
    },
  ];

  const paymentSettings: PaymentSettings = {
    bankName: 'Commercial Bank of Ethiopia',
    accountNumber: '1000757142906',
    studentFee: 50,
    teacherFee: 20,
    updatedBy: 'National Admin',
    updatedAt: twoDaysAgo,
  };

  const students: Student[] = [
    {
      id: 'stu-001',
      studentUuid: 'a1010001-4b22-4d91-9f01-000000000101',
      schoolId: 'sch-001',
      studentCode: 'UEMS-2026-0101',
      username: 'ST101001',
      fullName: 'Bontu Tadesse',
      gender: 'Female',
      gradeLevel: 'Grade 12',
      section: 'A',
      academicYear: '2026/2027',
      parentUserId: 'parent-tadesse',
      guardianName: 'Tadesse Galata',
      guardianPhone: '+251 911 402 819',
      email: 'bontu.tadesse@uems.edu',
      enrollmentDate: '2023-09-11',
      status: 'Active',
      identityType: 'national_id',
      nationalIdMasked: 'ETN-****-4410',
      educationHistory: [
        {
          schoolId: 'sch-002',
          schoolName: 'Adama Science Model School',
          institutionTier: 'secondary',
          academicYear: '2022/2023',
          gradeLevel: 'Grade 10',
          status: 'Completed',
        },
      ],
      approvedBy: 'School Director',
      approvedAt: '2023-09-11',
    },
    {
      id: 'stu-002',
      studentUuid: 'a1010002-4b22-4d91-9f01-000000000102',
      schoolId: 'sch-001',
      studentCode: 'UEMS-2026-0102',
      username: 'ST101002',
      fullName: 'Chala Gemechu',
      gender: 'Male',
      gradeLevel: 'Grade 12',
      section: 'A',
      academicYear: '2026/2027',
      parentUserId: 'parent-gemechu',
      guardianName: 'Gemechu Bikila',
      guardianPhone: '+251 912 715 304',
      email: 'chala.gemechu@uems.edu',
      enrollmentDate: '2023-09-11',
      status: 'Active',
      identityType: 'national_id',
      nationalIdMasked: 'ETN-****-8821',
      educationHistory: [],
      approvedBy: 'School Director',
      approvedAt: '2023-09-11',
    },
    {
      id: 'stu-003',
      studentUuid: 'a1010003-4b22-4d91-9f01-000000000103',
      schoolId: 'sch-001',
      studentCode: 'UEMS-2026-0103',
      username: 'ST101003',
      fullName: 'Lensa Bekele',
      gender: 'Female',
      gradeLevel: 'Grade 11',
      section: 'B',
      academicYear: '2026/2027',
      parentUserId: 'parent-tadesse',
      guardianName: 'Tadesse Galata',
      guardianPhone: '+251 911 402 819',
      email: 'lensa.bekele@uems.edu',
      enrollmentDate: '2024-09-09',
      status: 'Active',
      identityType: 'temporary_edu_id',
      temporaryEduId: 'TMP-ORM-2024-0103',
      educationHistory: [],
      approvedBy: 'School Director',
      approvedAt: '2024-09-09',
    },
    {
      id: 'stu-004',
      studentUuid: 'a1010004-4b22-4d91-9f01-000000000104',
      schoolId: 'sch-001',
      studentCode: 'UEMS-2026-0104',
      username: 'ST101004',
      fullName: 'Roba Abdi',
      gender: 'Male',
      gradeLevel: 'Grade 11',
      section: 'A',
      academicYear: '2026/2027',
      parentUserId: 'parent-abdi',
      guardianName: 'Abdi Hassan',
      guardianPhone: '+251 911 663 905',
      email: 'roba.abdi@uems.edu',
      enrollmentDate: '2024-09-10',
      status: 'Active',
      identityType: 'temporary_edu_id',
      temporaryEduId: 'TMP-ORM-2024-0104',
      educationHistory: [],
    },
    {
      id: 'stu-005',
      studentUuid: 'a1010005-4b22-4d91-9f01-000000000105',
      schoolId: 'sch-001',
      studentCode: 'UEMS-2026-0105',
      username: 'ST101005',
      fullName: 'Meti Girma',
      gender: 'Female',
      gradeLevel: 'Grade 10',
      section: 'A',
      academicYear: '2026/2027',
      parentUserId: 'parent-girma',
      guardianName: 'Girma Tolosa',
      guardianPhone: '+251 920 331 447',
      email: 'meti.girma@uems.edu',
      enrollmentDate: '2025-09-08',
      status: 'Active',
      identityType: 'national_id',
      nationalIdMasked: 'ETN-****-5120',
      educationHistory: [],
    },
    {
      id: 'stu-006',
      studentUuid: 'a1010006-4b22-4d91-9f01-000000000106',
      schoolId: 'sch-001',
      studentCode: 'UEMS-2026-0106',
      username: 'ST101006',
      fullName: 'Dawit Mekonnen',
      gender: 'Male',
      gradeLevel: 'Grade 10',
      section: 'B',
      academicYear: '2026/2027',
      parentUserId: 'parent-mekonnen',
      guardianName: 'Mekonnen Alemu',
      guardianPhone: '+251 911 290 512',
      email: 'dawit.mekonnen@uems.edu',
      enrollmentDate: '2025-09-08',
      status: 'Probation',
      identityType: 'temporary_edu_id',
      temporaryEduId: 'TMP-ORM-2025-0106',
      educationHistory: [],
    },
    {
      id: 'stu-007',
      studentUuid: 'a1010007-4b22-4d91-9f01-000000000201',
      schoolId: 'sch-002',
      studentCode: 'UEMS-2026-0201',
      username: 'ST201007',
      fullName: 'Sifan Merga',
      gender: 'Female',
      gradeLevel: 'Grade 9',
      section: 'A',
      academicYear: '2026/2027',
      parentUserId: 'parent-merga',
      guardianName: 'Merga Hundessa',
      guardianPhone: '+251 917 509 882',
      email: 'sifan.merga@uems.edu',
      enrollmentDate: '2026-09-07',
      status: 'Active',
      identityType: 'temporary_edu_id',
      temporaryEduId: 'TMP-ORM-2026-0201',
      educationHistory: [],
    },
    {
      id: 'stu-008',
      studentUuid: 'a1010008-4b22-4d91-9f01-000000000202',
      schoolId: 'sch-002',
      studentCode: 'UEMS-2026-0202',
      username: 'ST201008',
      fullName: 'Beka Feyisa',
      gender: 'Male',
      gradeLevel: 'Grade 9',
      section: 'B',
      academicYear: '2026/2027',
      parentUserId: 'parent-feyisa',
      guardianName: 'Feyisa Daba',
      guardianPhone: '+251 914 778 216',
      email: 'beka.feyisa@uems.edu',
      enrollmentDate: '2026-09-07',
      status: 'Active',
      identityType: 'national_id',
      nationalIdMasked: 'ETN-****-9182',
      educationHistory: [],
    },
    {
      id: 'stu-009',
      studentUuid: 'a1010009-4b22-4d91-9f01-000000000301',
      schoolId: 'sch-003',
      studentCode: 'UEMS-2026-0301',
      username: 'ST301009',
      fullName: 'Halima Mohammed',
      gender: 'Female',
      gradeLevel: 'Level IV TVET',
      section: 'B',
      academicYear: '2026/2027',
      parentUserId: 'parent-mohammed',
      guardianName: 'Mohammed Yusuf',
      guardianPhone: '+251 915 119 640',
      email: 'halima.mohammed@uems.edu',
      enrollmentDate: '2023-09-12',
      status: 'Active',
      identityType: 'national_id',
      nationalIdMasked: 'ETN-****-3319',
      educationHistory: [],
    },
    {
      id: 'stu-010',
      studentUuid: 'a1010010-4b22-4d91-9f01-000000000110',
      schoolId: 'sch-001',
      studentCode: 'UEMS-2026-0110',
      username: 'ST101010',
      fullName: 'Kenenisa Worku',
      gender: 'Male',
      gradeLevel: 'Grade 11',
      section: 'B',
      academicYear: '2026/2027',
      parentUserId: 'parent-worku',
      guardianName: 'Worku Tesfaye',
      guardianPhone: '+251 918 422 731',
      email: 'kenenisa.worku@uems.edu',
      enrollmentDate: '2024-09-10',
      status: 'pending_school_approval',
      identityType: 'temporary_edu_id',
      temporaryEduId: 'TMP-ORM-2026-0110',
      educationHistory: [],
    },
    {
      id: 'stu-011',
      studentUuid: 'a1010011-4b22-4d91-9f01-000000000111',
      schoolId: 'sch-004',
      studentCode: 'UEMS-2026-0401',
      username: 'ST401011',
      fullName: 'Gutu Dinka',
      gender: 'Male',
      gradeLevel: 'M.Sc. Computer Science',
      section: 'Year 1',
      academicYear: '2026/2027',
      parentUserId: 'parent-dinka',
      guardianName: 'Dinka Tulu',
      guardianPhone: '+251 912 880 341',
      email: 'gutu.dinka@uems.edu',
      enrollmentDate: today,
      status: 'pending_payment',
      identityType: 'national_id',
      nationalIdMasked: 'ETN-****-7704',
      educationHistory: [],
    },
  ];

  const nationalIdentities: NationalIdentityRecord[] = students.map((s) => ({
    studentUuid: s.studentUuid,
    studentId: s.id,
    identityType: s.identityType || 'temporary_edu_id',
    nationalIdMasked: s.nationalIdMasked,
    nationalIdHmac: s.nationalIdMasked ? hmacLookupKey(`SEED-${s.id}-${s.nationalIdMasked}`) : undefined,
    nationalIdEncrypted: s.nationalIdMasked
      ? encryptSensitiveField(`SEED-${s.id}-${s.nationalIdMasked}`)
      : undefined,
    temporaryEduId: s.temporaryEduId,
    nidVerificationStatus:
      s.identityType === 'national_id' ? 'pending_authorized_gateway' : 'temporary_exempt',
    consentRecorded: true,
    guardianConsentRef: `REG-${s.studentCode}`,
    createdAt: s.enrollmentDate,
    updatedAt: today,
  }));

  const transfers: EducationTransferRecord[] = [
    {
      id: 'trn-001',
      studentUuid: 'a1010001-4b22-4d91-9f01-000000000101',
      studentId: 'stu-001',
      studentName: 'Bontu Tadesse',
      fromSchoolId: 'sch-002',
      fromSchoolName: 'Adama Science Model School',
      toSchoolId: 'sch-001',
      toSchoolName: 'Oromia Universal Academy',
      fromTier: 'secondary',
      toTier: 'preparatory',
      gradeCompleted: 'Grade 10',
      targetGrade: 'Grade 11',
      transferReason: 'Preparatory STEM track progression',
      status: 'approved',
      requestedBy: 'Registrar Office',
      approvedBy: 'School Director',
      requestedAt: '2023-09-04',
      approvedAt: '2023-09-09',
    },
    {
      id: 'trn-002',
      studentUuid: 'a1010002-4b22-4d91-9f01-000000000102',
      studentId: 'stu-002',
      studentName: 'Chala Gemechu',
      fromSchoolId: 'sch-001',
      fromSchoolName: 'Oromia Universal Academy',
      toSchoolId: 'sch-004',
      toSchoolName: 'Finfinne National University',
      fromTier: 'preparatory',
      toTier: 'university',
      gradeCompleted: 'Grade 12',
      targetGrade: 'Year 1 · Engineering',
      transferReason: 'Undergraduate university placement dossier',
      status: 'requested',
      requestedBy: 'Registrar Office',
      requestedAt: today,
    },
  ];

  const teachers: Teacher[] = [
    {
      id: 'tch-001',
      schoolId: 'sch-001',
      staffCode: 'FAC-101',
      username: 'TC101001',
      fullName: 'Dr. Tola Mosisa',
      department: 'Mathematics & CS',
      subjects: ['Mathematics', 'Computer Science'],
      assignedClasses: ['Grade 11-A', 'Grade 12-A', 'Grade 12-B'],
      qualification: 'Ph.D. Applied Mathematics',
      email: 'tola.mosisa@uems.edu',
      phone: '+251 911 840 112',
      weeklyHours: 20,
      status: 'Active',
    },
    {
      id: 'tch-002',
      schoolId: 'sch-001',
      staffCode: 'FAC-102',
      username: 'TC101002',
      fullName: 'Mardiyya Kemal',
      department: 'Natural Sciences',
      subjects: ['Physics'],
      assignedClasses: ['Grade 10-A', 'Grade 11-A', 'Grade 12-A'],
      qualification: 'M.Sc. Theoretical Physics',
      email: 'mardiyya.kemal@uems.edu',
      phone: '+251 912 310 908',
      weeklyHours: 18,
      status: 'Active',
    },
    {
      id: 'tch-003',
      schoolId: 'sch-001',
      staffCode: 'FAC-103',
      username: 'TC101003',
      fullName: 'Gadisa Olana',
      department: 'Languages & Literature',
      subjects: ['Afaan Oromo', 'English', 'Amharic'],
      assignedClasses: ['Grade 9-A', 'Grade 10-B', 'Grade 11-B'],
      qualification: 'M.A. Applied Linguistics',
      email: 'gadisa.olana@uems.edu',
      phone: '+251 913 921 445',
      weeklyHours: 22,
      status: 'Active',
    },
    {
      id: 'tch-004',
      schoolId: 'sch-002',
      staffCode: 'FAC-201',
      username: 'TC201004',
      fullName: 'Aster Kebede',
      department: 'Natural Sciences',
      subjects: ['Chemistry', 'Biology'],
      assignedClasses: ['Grade 9-B', 'Grade 11-B', 'Grade 12-B'],
      qualification: 'M.Sc. Biochemistry',
      email: 'aster.kebede@uems.edu',
      phone: '+251 911 557 320',
      weeklyHours: 18,
      status: 'Active',
    },
    {
      id: 'tch-005',
      schoolId: 'sch-004',
      staffCode: 'FAC-401',
      username: 'TC401005',
      fullName: 'Prof. Yonas Berhanu',
      department: 'Economics & Governance',
      subjects: ['Econometrics', 'Public Policy'],
      assignedClasses: ['Year 3', 'M.Sc. Cohort'],
      qualification: 'Ph.D. Development Economics',
      email: 'yonas.berhanu@uems.edu',
      phone: '+251 916 203 771',
      weeklyHours: 16,
      status: 'Active',
    },
    {
      id: 'tch-006',
      schoolId: 'sch-003',
      staffCode: 'FAC-301',
      username: 'TC301006',
      fullName: 'Chaltu Deressa',
      department: 'TVET Engineering & ICT',
      subjects: ['Industrial Automation', 'Database Systems'],
      assignedClasses: ['Level III', 'Level IV TVET'],
      qualification: 'M.Sc. Software Engineering',
      email: 'chaltu.deressa@uems.edu',
      phone: '+251 919 642 019',
      weeklyHours: 20,
      status: 'Active',
    },
  ];

  const registrationPayments: RegistrationPayment[] = [
    {
      id: 'pay-001',
      schoolId: 'sch-001',
      personType: 'student',
      personId: 'stu-010',
      personName: 'Kenenisa Worku',
      username: 'ST101010',
      amount: 50,
      currency: 'ETB',
      bankName: 'Commercial Bank of Ethiopia',
      paymentReference: 'FT26348CBE9011',
      status: 'verified',
      verifiedBy: 'Bursar & Finance Officer',
      verifiedAt: yesterday,
      createdAt: twoDaysAgo,
    },
    {
      id: 'pay-002',
      schoolId: 'sch-004',
      personType: 'student',
      personId: 'stu-011',
      personName: 'Gutu Dinka',
      username: 'ST401011',
      amount: 50,
      currency: 'ETB',
      bankName: 'Cooperative Bank of Oromia',
      paymentReference: 'CBO26349REF772',
      status: 'pending',
      createdAt: today,
    },
  ];

  const biometricDevices: BiometricDeviceRecord[] = [
    {
      id: 'dev-001',
      schoolId: 'sch-001',
      deviceCode: 'BIO-FIN-GATE01',
      deviceName: 'Main Gate Dual Terminal',
      deviceType: 'multi',
      status: 'active',
      tokenHash: sha256Hex('demo-seed-token-not-used-for-login'),
      lastSeenAt: today,
      createdAt: twoDaysAgo,
    },
    {
      id: 'dev-002',
      schoolId: 'sch-002',
      deviceCode: 'BIO-ADA-LAB01',
      deviceName: 'Adama Science Block Reader',
      deviceType: 'fingerprint',
      status: 'active',
      tokenHash: sha256Hex('demo-seed-token-2'),
      lastSeenAt: yesterday,
      createdAt: twoDaysAgo,
    },
    {
      id: 'dev-uwb-01',
      schoolId: 'sch-001',
      deviceCode: 'UWB-GATE-01',
      deviceName: 'Main Block UWB 10m Precision Sensor',
      deviceType: 'multi',
      status: 'active',
      tokenHash: sha256Hex('demo-uwb-sensor-token-1'),
      lastSeenAt: today,
      createdAt: twoDaysAgo,
    },
    {
      id: 'dev-uwb-02',
      schoolId: 'sch-002',
      deviceCode: 'UWB-ADA-01',
      deviceName: 'Adama Block UWB 10m Precision Sensor',
      deviceType: 'multi',
      status: 'active',
      tokenHash: sha256Hex('demo-uwb-sensor-token-2'),
      lastSeenAt: today,
      createdAt: twoDaysAgo,
    },
  ];

  const biometricConsents: BiometricConsent[] = [
    {
      id: 'con-001',
      schoolId: 'sch-001',
      studentId: 'stu-001',
      guardianName: 'Tadesse Galata',
      guardianRelationship: 'Father',
      consentStatus: 'granted',
      consentMethod: 'signed_form',
      recordedBy: 'School Director',
      consentedAt: twoDaysAgo,
    },
    {
      id: 'con-002',
      schoolId: 'sch-001',
      studentId: 'stu-002',
      guardianName: 'Gemechu Bikila',
      guardianRelationship: 'Father',
      consentStatus: 'granted',
      consentMethod: 'in_person',
      recordedBy: 'School Director',
      consentedAt: yesterday,
    },
  ];

  const studentBiometrics: StudentBiometric[] = [
    {
      id: 'bio-001',
      schoolId: 'sch-001',
      studentId: 'stu-001',
      method: 'fingerprint',
      vendorReference: 'ZK-FIN-99201',
      status: 'active',
      createdAt: twoDaysAgo,
    },
    {
      id: 'bio-002',
      schoolId: 'sch-001',
      studentId: 'stu-002',
      method: 'face',
      vendorReference: 'FACE-FIN-44108',
      status: 'active',
      createdAt: yesterday,
    },
  ];

  const subjects: SubjectItem[] = [
    { id: 'sub-math', code: 'MATH', name: 'Mathematics', department: 'Mathematics & CS' },
    { id: 'sub-phys', code: 'PHYS', name: 'Physics', department: 'Natural Sciences' },
    { id: 'sub-chem', code: 'CHEM', name: 'Chemistry', department: 'Natural Sciences' },
    { id: 'sub-afan', code: 'OROM', name: 'Afaan Oromo', department: 'Languages & Literature' },
    { id: 'sub-eng', code: 'ENGL', name: 'English', department: 'Languages & Literature' },
    { id: 'sub-cs', code: 'COMP', name: 'Computer Science', department: 'Mathematics & CS' },
  ];

  const marks: MarkEntry[] = [
    { id: 'mrk-01', schoolId: 'sch-001', studentId: 'stu-001', subjectId: 'sub-math', subjectName: 'Mathematics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 94, maxScore: 100, enteredBy: 'Dr. Tola Mosisa', updatedAt: yesterday },
    { id: 'mrk-02', schoolId: 'sch-001', studentId: 'stu-001', subjectId: 'sub-phys', subjectName: 'Physics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 91, maxScore: 100, enteredBy: 'Mardiyya Kemal', updatedAt: yesterday },
    { id: 'mrk-03', schoolId: 'sch-001', studentId: 'stu-001', subjectId: 'sub-afan', subjectName: 'Afaan Oromo', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 96, maxScore: 100, enteredBy: 'Gadisa Olana', updatedAt: yesterday },
    { id: 'mrk-04', schoolId: 'sch-001', studentId: 'stu-001', subjectId: 'sub-cs', subjectName: 'Computer Science', academicYear: '2026/2027', term: 'Term 1', assessment: 'Final Project', score: 95, maxScore: 100, enteredBy: 'Chaltu Deressa', updatedAt: today },

    { id: 'mrk-05', schoolId: 'sch-001', studentId: 'stu-002', subjectId: 'sub-math', subjectName: 'Mathematics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 86, maxScore: 100, enteredBy: 'Dr. Tola Mosisa', updatedAt: yesterday },
    { id: 'mrk-06', schoolId: 'sch-001', studentId: 'stu-002', subjectId: 'sub-phys', subjectName: 'Physics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 82, maxScore: 100, enteredBy: 'Mardiyya Kemal', updatedAt: yesterday },
    { id: 'mrk-07', schoolId: 'sch-001', studentId: 'stu-002', subjectId: 'sub-afan', subjectName: 'Afaan Oromo', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 88, maxScore: 100, enteredBy: 'Gadisa Olana', updatedAt: yesterday },

    { id: 'mrk-08', schoolId: 'sch-003', studentId: 'stu-009', subjectId: 'sub-math', subjectName: 'Mathematics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 89, maxScore: 100, enteredBy: 'Dr. Tola Mosisa', updatedAt: yesterday },
    { id: 'mrk-09', schoolId: 'sch-003', studentId: 'stu-009', subjectId: 'sub-chem', subjectName: 'Chemistry', academicYear: '2026/2027', term: 'Term 1', assessment: 'Lab Practical', score: 93, maxScore: 100, enteredBy: 'Aster Kebede', updatedAt: today },

    { id: 'mrk-10', schoolId: 'sch-001', studentId: 'stu-003', subjectId: 'sub-math', subjectName: 'Mathematics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 88, maxScore: 100, enteredBy: 'Dr. Tola Mosisa', updatedAt: yesterday },
    { id: 'mrk-11', schoolId: 'sch-001', studentId: 'stu-003', subjectId: 'sub-cs', subjectName: 'Computer Science', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 95, maxScore: 100, enteredBy: 'Chaltu Deressa', updatedAt: yesterday },
    { id: 'mrk-12', schoolId: 'sch-001', studentId: 'stu-003', subjectId: 'sub-eng', subjectName: 'English', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 90, maxScore: 100, enteredBy: 'Gadisa Olana', updatedAt: yesterday },

    { id: 'mrk-13', schoolId: 'sch-001', studentId: 'stu-004', subjectId: 'sub-math', subjectName: 'Mathematics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 74, maxScore: 100, enteredBy: 'Dr. Tola Mosisa', updatedAt: yesterday },
    { id: 'mrk-14', schoolId: 'sch-001', studentId: 'stu-004', subjectId: 'sub-phys', subjectName: 'Physics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 78, maxScore: 100, enteredBy: 'Mardiyya Kemal', updatedAt: yesterday },

    { id: 'mrk-15', schoolId: 'sch-001', studentId: 'stu-010', subjectId: 'sub-math', subjectName: 'Mathematics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 84, maxScore: 100, enteredBy: 'Dr. Tola Mosisa', updatedAt: yesterday },
    { id: 'mrk-16', schoolId: 'sch-001', studentId: 'stu-010', subjectId: 'sub-cs', subjectName: 'Computer Science', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 90, maxScore: 100, enteredBy: 'Chaltu Deressa', updatedAt: yesterday },

    { id: 'mrk-17', schoolId: 'sch-001', studentId: 'stu-005', subjectId: 'sub-phys', subjectName: 'Physics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Lab Practical', score: 87, maxScore: 100, enteredBy: 'Mardiyya Kemal', updatedAt: today },
    { id: 'mrk-18', schoolId: 'sch-001', studentId: 'stu-006', subjectId: 'sub-phys', subjectName: 'Physics', academicYear: '2026/2027', term: 'Term 1', assessment: 'Lab Practical', score: 58, maxScore: 100, enteredBy: 'Mardiyya Kemal', updatedAt: today },
    { id: 'mrk-19', schoolId: 'sch-002', studentId: 'stu-007', subjectId: 'sub-afan', subjectName: 'Afaan Oromo', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 91, maxScore: 100, enteredBy: 'Gadisa Olana', updatedAt: today },
    { id: 'mrk-20', schoolId: 'sch-002', studentId: 'stu-008', subjectId: 'sub-cs', subjectName: 'Computer Science', academicYear: '2026/2027', term: 'Term 1', assessment: 'Midterm', score: 81, maxScore: 100, enteredBy: 'Chaltu Deressa', updatedAt: today },
  ];

  const behaviourNotes: BehaviourNote[] = [
    {
      id: 'beh-01',
      schoolId: 'sch-001',
      studentId: 'stu-001',
      category: 'Commendation',
      characterGrade: 'A',
      subjectOrContext: 'Physics & STEM Lab',
      factualNote: 'Led the Grade 12 STEM peer tutoring session and submitted all lab protocols ahead of schedule.',
      followUp: 'Recommended for Science Olympiad team.',
      visibility: 'parent_director_admin',
      reviewStatus: 'approved',
      reviewedBy: 'School Director',
      reviewedAt: yesterday,
      includeInOfficialDocs: true,
      enteredBy: 'Mardiyya Kemal',
      createdAt: yesterday,
    },
    {
      id: 'beh-02',
      schoolId: 'sch-001',
      studentId: 'stu-006',
      category: 'Academic Support',
      characterGrade: 'B',
      subjectOrContext: 'Physics Lab',
      factualNote: 'Missed two morning practical classes this week; requires structured catch-up schedule.',
      followUp: 'Scheduled afternoon tutoring with Physics department; guardian notified.',
      visibility: 'parent_director_admin',
      reviewStatus: 'approved',
      reviewedBy: 'School Director',
      reviewedAt: today,
      includeInOfficialDocs: false,
      enteredBy: 'Mardiyya Kemal',
      createdAt: today,
    },
    {
      id: 'beh-03',
      schoolId: 'sch-001',
      studentId: 'stu-003',
      category: 'Commendation',
      characterGrade: 'A',
      subjectOrContext: 'Computer Science',
      factualNote: 'Demonstrated strong leadership during the Grade 11 Software Design showcase.',
      visibility: 'parent_director_admin',
      reviewStatus: 'pending',
      includeInOfficialDocs: false,
      enteredBy: 'Chaltu Deressa',
      createdAt: twoDaysAgo,
    },
  ];

  const documentApprovals: DocumentApproval[] = [
    {
      id: 'apr-01',
      schoolId: 'sch-001',
      studentId: 'stu-001',
      documentType: 'certificate',
      status: 'approved',
      requestedBy: 'Dr. Tola Mosisa',
      requestedAt: twoDaysAgo,
      reviewedBy: 'School Director',
      reviewedAt: yesterday,
      reviewNote: 'Verified Term 1 distinction record.',
    },
    {
      id: 'apr-02',
      schoolId: 'sch-001',
      studentId: 'stu-002',
      documentType: 'transfer-sheet',
      status: 'pending',
      requestedBy: 'Gadisa Olana',
      requestedAt: today,
    },
  ];

  const invoices: FeeInvoice[] = [
    { id: 'inv-001', schoolId: 'sch-001', invoiceNumber: 'INV-2026-401', studentId: 'stu-001', term: 'Term 1 · 2026', category: 'Tuition', amountDue: 14500, amountPaid: 14500, dueDate: '2026-10-15', status: 'Paid', lastPaymentDate: '2026-10-08' },
    { id: 'inv-002', schoolId: 'sch-001', invoiceNumber: 'INV-2026-402', studentId: 'stu-002', term: 'Term 1 · 2026', category: 'Tuition', amountDue: 14500, amountPaid: 10000, dueDate: '2026-12-20', status: 'Partial', lastPaymentDate: '2026-11-04' },
    { id: 'inv-003', schoolId: 'sch-001', invoiceNumber: 'INV-2026-403', studentId: 'stu-003', term: 'Term 1 · 2026', category: 'Tuition', amountDue: 13200, amountPaid: 13200, dueDate: '2026-10-15', status: 'Paid', lastPaymentDate: '2026-10-11' },
    { id: 'inv-004', schoolId: 'sch-001', invoiceNumber: 'INV-2026-404', studentId: 'stu-004', term: 'Term 1 · 2026', category: 'Laboratory', amountDue: 3200, amountPaid: 0, dueDate: '2026-11-30', status: 'Overdue' },
    { id: 'inv-005', schoolId: 'sch-001', invoiceNumber: 'INV-2026-405', studentId: 'stu-005', term: 'Term 1 · 2026', category: 'Tuition', amountDue: 12000, amountPaid: 12000, dueDate: '2026-10-15', status: 'Paid', lastPaymentDate: '2026-10-14' },
    { id: 'inv-006', schoolId: 'sch-001', invoiceNumber: 'INV-2026-406', studentId: 'stu-006', term: 'Term 1 · 2026', category: 'Tuition', amountDue: 12000, amountPaid: 4500, dueDate: '2026-11-25', status: 'Overdue', lastPaymentDate: '2026-10-19' },
    { id: 'inv-007', schoolId: 'sch-002', invoiceNumber: 'INV-2026-407', studentId: 'stu-007', term: 'Term 1 · 2026', category: 'Library & ICT', amountDue: 2400, amountPaid: 2400, dueDate: '2026-10-20', status: 'Paid', lastPaymentDate: '2026-10-18' },
    { id: 'inv-008', schoolId: 'sch-002', invoiceNumber: 'INV-2026-408', studentId: 'stu-008', term: 'Term 1 · 2026', category: 'Tuition', amountDue: 11500, amountPaid: 0, dueDate: '2026-12-28', status: 'Pending' },
    { id: 'inv-009', schoolId: 'sch-003', invoiceNumber: 'INV-2026-409', studentId: 'stu-009', term: 'Term 1 · 2026', category: 'Examination', amountDue: 1850, amountPaid: 1850, dueDate: '2026-11-10', status: 'Paid', lastPaymentDate: '2026-11-02' },
    { id: 'inv-010', schoolId: 'sch-001', invoiceNumber: 'INV-2026-410', studentId: 'stu-010', term: 'Term 1 · 2026', category: 'Tuition', amountDue: 13200, amountPaid: 8500, dueDate: '2026-12-22', status: 'Partial', lastPaymentDate: '2026-11-18' },
  ];

  const financeTransactions: FinanceTransaction[] = [
    { id: 'fin-01', schoolId: 'sch-001', transactionType: 'income', category: 'Tuition Settlement', description: 'Term 1 Tuition Collections (Batch A)', amount: 410000, currency: 'ETB', transactionDate: twoDaysAgo, enteredBy: 'Finance Office' },
    { id: 'fin-02', schoolId: 'sch-002', transactionType: 'income', category: 'STEM Grant', description: 'Regional Digital Lab Modernization Grant', amount: 185000, currency: 'ETB', transactionDate: yesterday, enteredBy: 'Finance Office' },
    { id: 'fin-03', schoolId: 'sch-001', transactionType: 'expense', category: 'Faculty Payroll', description: 'Monthly Academic & Support Staff Payroll', amount: 274000, currency: 'ETB', transactionDate: yesterday, enteredBy: 'Finance Office' },
    { id: 'fin-04', schoolId: 'sch-001', transactionType: 'expense', category: 'Laboratory Supplies', description: 'Physics & Chemistry Reagent Replenishment', amount: 38500, currency: 'ETB', transactionDate: today, enteredBy: 'Finance Office' },
  ];

  const courses: Course[] = [
    {
      id: 'crs-01',
      schoolId: 'sch-001',
      title: 'Advanced Calculus & Analytical Geometry',
      description: 'Derivatives, integrals, and differential models for Grade 12 STEM stream.',
      grade: 'Grade 12',
      teacherName: 'Dr. Tola Mosisa',
      createdAt: twoDaysAgo,
    },
    {
      id: 'crs-02',
      schoolId: 'sch-001',
      title: 'Electromagnetism & Modern Physics',
      description: 'Maxwell equations, wave optics, and laboratory instrumentation.',
      grade: 'Grade 11',
      teacherName: 'Mardiyya Kemal',
      createdAt: yesterday,
    },
    {
      id: 'crs-03',
      schoolId: 'sch-003',
      title: 'Industrial SQL & Embedded Telemetry (TVET Level IV)',
      description: 'Relational data architectures and instrumentation diagnostics.',
      grade: 'Level IV TVET',
      teacherName: 'Chaltu Deressa',
      createdAt: today,
    },
  ];

  const learningResources: LearningResource[] = [
    { id: 'lrs-01', courseId: 'crs-01', title: 'Calculus Workbook Chapter 4 (Digital Book)', resourceType: 'Digital Book', resourceUrl: 'https://openstax.org/subjects/math', createdAt: yesterday },
    { id: 'lrs-02', courseId: 'crs-02', title: 'Circuit Analysis Lab Manual', resourceType: 'Lab Guide', resourceUrl: 'https://phet.colorado.edu', createdAt: today },
    { id: 'lrs-03', courseId: 'crs-03', title: 'Relational SQL & Normalization Slides', resourceType: 'Lecture Notes', resourceUrl: 'https://postgresql.org/docs/', createdAt: today },
  ];

  const assignments: CourseAssignment[] = [
    { id: 'asg-01', courseId: 'crs-01', title: 'Optimization Problem Set 3', instructions: 'Solve problems 1–12 showing complete derivative tests.', dueAt: getPastIso(-5), maxPoints: 100 },
    { id: 'asg-02', courseId: 'crs-03', title: 'School Library Schema Design', instructions: 'Submit normalized ER diagram and SQL DDL script.', dueAt: getPastIso(-3), maxPoints: 100 },
  ];

  const attendance: AttendanceRecord[] = [
    { id: 'att-01', schoolId: 'sch-001', studentId: 'stu-001', date: today, checkIn: `${today}T07:52:10Z`, method: 'fingerprint', deviceId: 'dev-001', status: 'Present' },
    { id: 'att-02', schoolId: 'sch-001', studentId: 'stu-002', date: today, checkIn: `${today}T07:54:42Z`, method: 'face', deviceId: 'dev-001', status: 'Present' },
    { id: 'att-03', schoolId: 'sch-001', studentId: 'stu-003', date: today, checkIn: `${today}T07:58:00Z`, method: 'manual', status: 'Present' },
    { id: 'att-04', schoolId: 'sch-001', studentId: 'stu-004', date: today, checkIn: `${today}T08:19:00Z`, method: 'manual', status: 'Late' },
    { id: 'att-05', schoolId: 'sch-001', studentId: 'stu-005', date: today, checkIn: `${today}T07:48:00Z`, method: 'manual', status: 'Present' },
    { id: 'att-06', schoolId: 'sch-001', studentId: 'stu-006', date: today, method: 'manual', status: 'Absent' },
    { id: 'att-07', schoolId: 'sch-002', studentId: 'stu-007', date: today, checkIn: `${today}T07:50:15Z`, method: 'manual', status: 'Present' },
    { id: 'att-08', schoolId: 'sch-002', studentId: 'stu-008', date: today, checkIn: `${today}T07:53:09Z`, method: 'manual', status: 'Present' },
    { id: 'att-09', schoolId: 'sch-003', studentId: 'stu-009', date: today, checkIn: `${today}T07:55:21Z`, method: 'manual', status: 'Present' },
    { id: 'att-10', schoolId: 'sch-001', studentId: 'stu-010', date: today, method: 'manual', status: 'Excused' },
    { id: 'att-11', schoolId: 'sch-001', studentId: 'stu-001', date: yesterday, checkIn: `${yesterday}T07:51:04Z`, method: 'fingerprint', deviceId: 'dev-001', status: 'Present' },
    { id: 'att-12', schoolId: 'sch-001', studentId: 'stu-002', date: yesterday, checkIn: `${yesterday}T07:56:12Z`, method: 'face', deviceId: 'dev-001', status: 'Present' },
    { id: 'att-13', schoolId: 'sch-001', studentId: 'stu-003', date: yesterday, method: 'manual', status: 'Present' },
    { id: 'att-14', schoolId: 'sch-001', studentId: 'stu-006', date: yesterday, method: 'manual', status: 'Late' },
  ];

  const notices: AcademicNotice[] = [
    { id: 'not-001', schoolId: 'sch-001', title: 'UEMS X Phase 1 National Identity Registry Active', category: 'Administration', date: today, author: 'National Registration Office', summary: 'One-Student-One-Profile UUID issuance, duplicate ID protection, and temporary Education IDs are now live.' },
    { id: 'not-002', schoolId: 'sch-001', title: 'Registration Fee Verification & School Approval Active', category: 'Finance', date: yesterday, author: 'National Finance Desk', summary: 'Student (50 ETB) and Teacher (20 ETB) bank references are verified by Finance before Director activation.' },
    { id: 'not-003', schoolId: 'sch-001', title: 'Official Transfer & Certificate Approval Gate Active', category: 'Examination', date: twoDaysAgo, author: 'Director Office', summary: 'All transfer sheets and certificates require verified Director or Admin sign-off before printing.' },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'ntf-01',
      schoolId: 'sch-001',
      recipientRole: 'parent',
      recipientParentId: 'parent-tadesse',
      title: 'Student record updated',
      message: 'A commendation record was added for Bontu Tadesse in Grade 12 STEM peer tutoring.',
      relatedStudentId: 'stu-001',
      read: false,
      createdAt: yesterday,
    },
    {
      id: 'ntf-02',
      schoolId: 'sch-001',
      recipientRole: 'director',
      title: 'School Activation Pending',
      message: 'Kenenisa Worku (50 ETB payment verified) is awaiting Director school approval.',
      relatedStudentId: 'stu-010',
      read: false,
      createdAt: today,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-01',
      schoolId: 'sch-001',
      actorName: 'National Registration Office',
      actorRole: 'national_admin',
      action: 'identity.registry_initialized',
      entityType: 'national_student_identity',
      details: 'Initialized One-Student-One-Profile UUID registry with AES-256-GCM field encryption',
      createdAt: yesterday,
    },
    {
      id: 'aud-02',
      schoolId: 'sch-001',
      actorName: 'Bursar & Finance Officer',
      actorRole: 'finance',
      action: 'payment.verified',
      entityType: 'registration_payment',
      entityId: 'pay-001',
      details: 'Verified FT26348CBE9011 (ETB 50) for Kenenisa Worku',
      createdAt: yesterday,
    },
    {
      id: 'aud-03',
      schoolId: 'sch-001',
      actorName: 'School Director',
      actorRole: 'director',
      action: 'document.approved',
      entityType: 'certificate',
      entityId: 'stu-001',
      details: 'Approved Term 1 Honor Certificate for Bontu Tadesse',
      createdAt: yesterday,
    },
  ];

  const academicYears: AcademicYearRecord[] = [
    { id: 'ay-2026', name: '2026 / 2027', startDate: '2026-09-14', endDate: '2027-06-30', isCurrent: true },
    { id: 'ay-2025', name: '2025 / 2026', startDate: '2025-09-15', endDate: '2026-06-28', isCurrent: false },
  ];

  const semesters: SemesterRecord[] = [
    { id: 'sem-1', academicYearId: 'ay-2026', name: 'Semester 1 / Term 1', status: 'active' },
    { id: 'sem-2', academicYearId: 'ay-2026', name: 'Semester 2 / Term 2', status: 'upcoming' },
  ];

  const sections: ClassSectionRecord[] = [
    { id: 'sec-1', schoolId: 'sch-001', gradeLevel: 'Grade 11', sectionName: 'A', homeroomTeacherId: 'tch-001', homeroomTeacherName: 'Dr. Tola Mosisa', capacity: 45 },
    { id: 'sec-2', schoolId: 'sch-001', gradeLevel: 'Grade 10', sectionName: 'A', homeroomTeacherId: 'tch-002', homeroomTeacherName: 'W/ro Tigist Haile', capacity: 45 },
    { id: 'sec-3', schoolId: 'sch-005', gradeLevel: 'Kindergarten', sectionName: 'KG-2', capacity: 30 },
    { id: 'sec-4', schoolId: 'sch-004', gradeLevel: "Bachelor's Degree", sectionName: 'CS-Y1', capacity: 60 },
  ];

  const teacherAssignments: TeacherAssignmentRecord[] = [
    { id: 'ta-01', schoolId: 'sch-001', teacherId: 'tch-001', teacherName: 'Dr. Tola Mosisa', subjectId: 'sub-math', subjectName: 'Mathematics', gradeLevel: 'Grade 11', sectionName: 'A', academicYear: '2026 / 2027' },
    { id: 'ta-02', schoolId: 'sch-001', teacherId: 'tch-002', teacherName: 'W/ro Tigist Haile', subjectId: 'sub-eng', subjectName: 'English Literature', gradeLevel: 'Grade 10', sectionName: 'A', academicYear: '2026 / 2027' },
  ];

  const examinations: ExaminationRecord[] = [
    {
      id: 'exm-001',
      schoolId: 'sch-001',
      schoolName: schools[0].name,
      institutionLevel: 'government_school',
      title: 'Term 1 Mathematics Midterm',
      subjectId: 'sub-math',
      subjectName: 'Mathematics',
      gradeLevel: 'Grade 11',
      academicYear: '2026 / 2027',
      semester: 'Semester 1 / Term 1',
      examDate: yesterday,
      maxScore: 100,
      targetRole: 'student',
      status: 'published',
      createdBy: 'Dr. Tola Mosisa',
      approvedBy: 'School Director',
      approvedAt: yesterday,
      publishedBy: 'School Director',
      publishedAt: yesterday,
    },
    {
      id: 'exm-002',
      schoolId: 'sch-001',
      schoolName: schools[0].name,
      institutionLevel: 'government_school',
      title: 'Term 1 Physics Practical Assessment',
      subjectId: 'sub-phys',
      subjectName: 'Physics',
      gradeLevel: 'Grade 11',
      academicYear: '2026 / 2027',
      semester: 'Semester 1 / Term 1',
      examDate: today,
      maxScore: 100,
      targetRole: 'student',
      status: 'draft',
      createdBy: 'Dr. Tola Mosisa',
    },
  ];

  const examinationAttempts: ExaminationAttemptRecord[] = [
    {
      id: 'attm-001',
      attemptCode: 'ATT-2026-0001',
      examinationId: 'exm-001',
      examinationTitle: 'Term 1 Mathematics Midterm',
      schoolId: 'sch-001',
      schoolName: schools[0].name,
      institutionLevel: 'government_school',
      participantId: 'stu-001',
      participantType: 'student',
      participantName: 'Bontu Tadesse',
      gradeLevel: 'Grade 12',
      section: 'A',
      attemptNumber: 1,
      score: 94,
      maxScore: 100,
      status: 'approved',
      notes: 'Completed verified sitting under STEM proctor.',
      createdBy: 'Dr. Tola Mosisa',
      createdAt: yesterday,
      updatedBy: 'School Director',
      updatedAt: yesterday,
      approvedBy: 'School Director',
      approvedAt: yesterday,
      history: [
        {
          id: 'atth-001',
          timestamp: yesterday,
          actorName: 'Dr. Tola Mosisa',
          actorUsername: 'teacher.tola',
          actorRole: 'teacher',
          action: 'CREATED',
          updatedState: { status: 'submitted', score: 94 },
          reason: 'Initial midterm grading recorded.',
        },
        {
          id: 'atth-002',
          timestamp: yesterday,
          actorName: 'School Director',
          actorUsername: 'director.finfinne',
          actorRole: 'director',
          action: 'APPROVED',
          previousState: { status: 'submitted', score: 94 },
          updatedState: { status: 'approved', score: 94 },
          reason: 'Director sign-off completed.',
        },
      ],
    },
    {
      id: 'attm-002',
      attemptCode: 'ATT-2026-0002',
      examinationId: 'exm-002',
      examinationTitle: 'Term 1 Physics Practical Assessment',
      schoolId: 'sch-001',
      schoolName: schools[0].name,
      institutionLevel: 'government_school',
      participantId: 'stu-002',
      participantType: 'student',
      participantName: 'Gemechu Bikila',
      gradeLevel: 'Grade 11',
      section: 'A',
      attemptNumber: 1,
      score: 82,
      maxScore: 100,
      status: 'submitted',
      notes: 'Awaiting committee or administrator approval.',
      createdBy: 'Dr. Tola Mosisa',
      createdAt: today,
      updatedBy: 'Dr. Tola Mosisa',
      updatedAt: today,
      history: [
        {
          id: 'atth-003',
          timestamp: today,
          actorName: 'Dr. Tola Mosisa',
          actorUsername: 'teacher.tola',
          actorRole: 'teacher',
          action: 'SUBMITTED',
          updatedState: { status: 'submitted', score: 82 },
          reason: 'Lab practical evaluated and submitted.',
        },
      ],
    },
  ];

  const certCode = 'UEMS-CERT-2026-8841';
  const certificates: DigitalCertificateRecord[] = [
    {
      id: 'crt-001',
      certificateNumber: certCode,
      verificationCode: 'VRF-8841-FINFINNE-2026',
      studentUuid: students[0].studentUuid,
      studentId: students[0].id,
      studentName: students[0].fullName,
      schoolId: 'sch-001',
      schoolName: schools[0].name,
      certificateType: 'transcript',
      title: 'Grade 11 Natural Sciences Official Transcript',
      academicSummary: 'Cumulative standing: 3.92 GPA (94.0%) · Honors Standing',
      issuedBy: 'School Director',
      issuedAt: yesterday,
      status: 'valid',
      signatureHash: 'uems-hmac-sha256-seed-8841',
    },
  ];

  const scholarshipPrograms: ScholarshipProgram[] = [
    {
      id: 'schl-01',
      title: 'National STEM Excellence Fellowship',
      provider: 'Federal Ministry of Education',
      targetLevel: 'Grade 12',
      awardAmountEtb: 25000,
      deadline: '2027-03-31',
      status: 'open',
    },
    {
      id: 'schl-02',
      title: 'Regional TVET & Engineering Innovation Grant',
      provider: 'Oromia Education & Innovation Bureau',
      targetLevel: 'TVET',
      awardAmountEtb: 18000,
      deadline: '2027-04-15',
      status: 'open',
    },
  ];

  const scholarshipApplications: ScholarshipApplication[] = [
    {
      id: 'sapp-01',
      programId: 'schl-01',
      programTitle: 'National STEM Excellence Fellowship',
      studentUuid: students[0].studentUuid,
      studentId: students[0].id,
      studentName: students[0].fullName,
      schoolId: 'sch-001',
      gpaOrAverage: 94,
      statement: 'Top STEM percentile in Finfinne Preparatory Cohort with robotics mentorship.',
      status: 'pending',
      submittedAt: today,
    },
  ];

  const defaultPass = hashSecret('UemsX#Demo2026');
  const userAccounts: UserAccountRecord[] = [
    {
      id: 'usr-admin',
      username: 'national.admin',
      fullName: 'National System Administrator',
      email: 'national.admin@uems.edu',
      role: 'national_admin',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
    {
      id: 'usr-director',
      username: 'director.finfinne',
      fullName: 'School Director (Finfinne)',
      email: 'director@finfinne.uems.edu',
      role: 'director',
      schoolId: 'sch-001',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
    {
      id: 'usr-teacher',
      username: 'teacher.tola',
      fullName: 'Dr. Tola Mosisa',
      email: 't.mosisa@uems.edu',
      role: 'teacher',
      schoolId: 'sch-001',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
    {
      id: 'usr-student',
      username: 'student.bontu',
      fullName: 'Bontu Tadesse',
      email: 'bontu.t@uems.edu',
      role: 'student',
      schoolId: 'sch-001',
      studentId: 'stu-001',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
    {
      id: 'usr-parent',
      username: 'parent.tadesse',
      fullName: 'Tadesse Galata',
      email: 'tadesse.g@uems.edu',
      role: 'parent',
      schoolId: 'sch-001',
      parentUserId: 'parent-tadesse',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
    {
      id: 'usr-citizen',
      username: 'citizen.chaltu',
      fullName: 'Chaltu Bekele',
      email: 'chaltu.citizen@esnx.et',
      role: 'citizen',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
    {
      id: 'usr-farmer',
      username: 'farmer.kebede',
      fullName: 'Obbo Kebede Lemma',
      email: 'kebede.farmer@esnx.et',
      role: 'farmer',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
    {
      id: 'usr-entrepreneur',
      username: 'entrepreneur.dawit',
      fullName: 'Dawit Tesfaye',
      email: 'dawit.founder@esnx.et',
      role: 'entrepreneur',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
    {
      id: 'usr-researcher',
      username: 'researcher.tigist',
      fullName: 'Dr. Tigist Haile',
      email: 'tigist.research@esnx.et',
      role: 'researcher',
      status: 'active',
      mfaEnabled: false,
      salt: defaultPass.salt,
      hash: defaultPass.hash,
      createdAt: yesterday,
    },
  ];

  const esnxServices: NationalServiceItem[] = [
    {
      id: 'srv-01',
      serviceCode: 'ESN-GOV-001',
      title: 'Civic Document & Residency Verification Request',
      sector: 'government',
      ministryOrAgency: 'Federal Civil Service & Regional Kebele Bureaus',
      summary: 'Submit residency, civil status, or administrative clearance applications with human kebele officer review.',
      eligibility: 'Ethiopian citizens & lawful residents (Temporary Service ID supported)',
      processingTime: '2–5 business days',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: true,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-02',
      serviceCode: 'ESN-AGR-002',
      title: 'Agricultural Extension & Input Cooperative Support',
      sector: 'agriculture',
      ministryOrAgency: 'Ministry of Agriculture & Regional Agri Bureaus',
      summary: 'Request seed/fertilizer cooperative guidance, soil advisory, and regional market price alerts.',
      eligibility: 'Registered farmers, pastoralists, and rural cooperatives',
      processingTime: '1–3 business days',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: true,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-03',
      serviceCode: 'ESN-HLT-003',
      title: 'Primary Healthcare Referral & Maternal Clinic Scheduling',
      sector: 'healthcare',
      ministryOrAgency: 'Ministry of Health — Regional Health Centers',
      summary: 'Coordinate community health clinic referrals, immunization reminders, and clinic capacity check.',
      eligibility: 'All residents (human triage mandatory; zero automated denial)',
      processingTime: 'Same day',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: true,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-04',
      serviceCode: 'ESN-EDU-004',
      title: 'UEMS X National Student Passport, Transcripts & QR Certificates',
      sector: 'education',
      ministryOrAgency: 'Ministry of Education — UEMS X Core Integration',
      summary: 'Live interoperability with UEMS X for lifelong Student UUIDs, transfers across 19 education tiers, and QR certificate verification.',
      eligibility: 'Students, parents, teachers, schools, TVETs, and universities',
      processingTime: 'Instant (Live UEMS X Bridge)',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: true,
      status: 'live_uems_bridge',
      sourceLabel: 'LIVE UEMS X BRIDGE',
    },
    {
      id: 'srv-05',
      serviceCode: 'ESN-EMP-005',
      title: 'Youth Digital Skills & TVET Job Placement Portal',
      sector: 'employment',
      ministryOrAgency: 'Ministry of Labor and Skills',
      summary: 'Apply for verified regional jobs, digital apprenticeships, and TVET accreditation cohorts.',
      eligibility: 'Graduates, TVET trainees, and job seekers nationwide',
      processingTime: '3–7 business days',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: false,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-06',
      serviceCode: 'ESN-IND-006',
      title: 'Industrial Park & Agro-Processing Licensing Desk',
      sector: 'industry',
      ministryOrAgency: 'Ministry of Industry',
      summary: 'Pilot directory for SME manufacturing registration, quality standard checklists, and export readiness.',
      eligibility: 'Licensed cooperatives and industrial SMEs',
      processingTime: '5–10 business days',
      feeEtb: 250,
      onlineAvailable: true,
      isEssentialPublicService: false,
      status: 'planned_phase_2',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-07',
      serviceCode: 'ESN-TRN-007',
      title: 'Regional Freight & Public Transit Corridor Advisory',
      sector: 'transportation',
      ministryOrAgency: 'Ministry of Transport and Logistics',
      summary: 'Corridor status bulletins, rural feeder road notices, and commercial fleet permit tracking.',
      eligibility: 'Transport associations & commuters',
      processingTime: 'Real-time bulletin (Demo)',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: false,
      status: 'planned_phase_2',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-08',
      serviceCode: 'ESN-ENG-008',
      title: 'Rural Solar Mini-Grid & Utility Connection Request',
      sector: 'energy',
      ministryOrAgency: 'Ministry of Water and Energy / Ethiopian Electric Utility',
      summary: 'Submit community solar micro-grid or school electrification feasibility requests.',
      eligibility: 'Rural kebeles, schools, clinics, and agricultural cooperatives',
      processingTime: '7–14 business days',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: true,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-09',
      serviceCode: 'ESN-ENV-009',
      title: 'Watershed Conservation & Clean Water Borehole Reporting',
      sector: 'environment',
      ministryOrAgency: 'Environmental Protection Authority & Regional Water Bureaus',
      summary: 'Report community water point maintenance needs and watershed reforestation milestones.',
      eligibility: 'Community water committees & woreda offices',
      processingTime: '2–5 business days',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: true,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-10',
      serviceCode: 'ESN-DIS-010',
      title: 'Disaster Early Warning & Flood/Drought Relief Dispatch',
      sector: 'disaster',
      ministryOrAgency: 'Ethiopian Disaster Risk Management Commission (EDRMC)',
      summary: 'Issue multilingual early warnings and coordinate emergency food/medical relief requests.',
      eligibility: 'All regions & woreda emergency desks (human dispatch)',
      processingTime: 'Immediate alert',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: true,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-11',
      serviceCode: 'ESN-FIN-011',
      title: 'Public Revenue & Institutional Fee Receipt Verification',
      sector: 'finance',
      ministryOrAgency: 'Ministry of Finance — Treasury & Revenue Desk',
      summary: 'Verify public institution fee references across 26 Ethiopian partner banks with Finance Officer sign-off.',
      eligibility: 'Students, faculty, SMEs, and regional treasuries',
      processingTime: '1–2 business days',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: false,
      status: 'live_uems_bridge',
      sourceLabel: 'LIVE UEMS X BRIDGE',
    },
    {
      id: 'srv-12',
      serviceCode: 'ESN-INV-012',
      title: 'National Innovation & Youth Startup Incubation Grant',
      sector: 'innovation',
      ministryOrAgency: 'Ministry of Innovation and Technology (MInT)',
      summary: 'Pilot portal for Ethiopian university & TVET founders applying for seed mentorship and lab access.',
      eligibility: 'University, TVET, and community innovators',
      processingTime: '14 days (committee review)',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: false,
      status: 'planned_phase_2',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-13',
      serviceCode: 'ESN-STA-013',
      title: 'National Statistics & Open Sectoral Indicator Repository',
      sector: 'statistics',
      ministryOrAgency: 'Ethiopian Statistical Service',
      summary: 'Explore regional education, agriculture, and employment prototype indicators with data provenance labels.',
      eligibility: 'Public researchers, policy makers, and citizens',
      processingTime: 'Instant access',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: false,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-14',
      serviceCode: 'ESN-AI-014',
      title: 'Ethiopian Multilingual AI Advisory Desk (EN / OM / AM)',
      sector: 'ai',
      ministryOrAgency: 'ESN-X AI & Human Oversight Council',
      summary: 'Ask agricultural, public-service, economic, or academic questions with uncertainty indicators and human review.',
      eligibility: 'All signed-in citizens, educators, and civil servants',
      processingTime: 'Real-time (Gemini API when configured)',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: false,
      status: 'pilot_demo',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'srv-15',
      serviceCode: 'ESN-TRN-015',
      title: 'National Digital Transparency & Public Audit Ledger',
      sector: 'transparency',
      ministryOrAgency: 'Office of the Auditor & Digital Governance Unit',
      summary: 'Inspect immutable system audit logs, privacy impact safeguards, and service delivery turnaround benchmarks.',
      eligibility: 'Auditors, administrators, and public transparency portal',
      processingTime: 'Real-time audit trail',
      feeEtb: 0,
      onlineAvailable: true,
      isEssentialPublicService: false,
      status: 'live_uems_bridge',
      sourceLabel: 'LIVE UEMS X BRIDGE',
    },
  ];

  const esnxServiceRequests: ServiceRequestRecord[] = [
    {
      id: 'sreq-01',
      trackingCode: 'ESN-REQ-2026-101',
      serviceId: 'srv-02',
      serviceTitle: 'Agricultural Extension & Input Cooperative Support',
      sector: 'agriculture',
      applicantName: 'Bekelech Tufa (DEMO)',
      applicantRegion: 'Oromia — East Shewa',
      temporaryServiceId: 'TMP-ESN-2026-441021',
      summary: 'Requesting Belg season drought-tolerant teff seed allocation guidance for 18-member cooperative.',
      status: 'in_review',
      humanOversightConfirmed: true,
      createdAt: yesterday,
      updatedAt: today,
    },
    {
      id: 'sreq-02',
      trackingCode: 'ESN-REQ-2026-102',
      serviceId: 'srv-08',
      serviceTitle: 'Rural Solar Mini-Grid & Utility Connection Request',
      sector: 'energy',
      applicantName: 'Bishoftu Community Clinic (DEMO)',
      applicantRegion: 'Oromia — Bishoftu',
      temporaryServiceId: 'TMP-ESN-2026-882104',
      summary: 'Backup solar battery bank assessment for rural maternal clinic and adjacent primary school.',
      status: 'approved',
      reviewedBy: 'National System Administrator',
      reviewNote: 'Approved for Phase 1 site engineering survey.',
      humanOversightConfirmed: true,
      createdAt: twoDaysAgo,
      updatedAt: yesterday,
    },
  ];

  const agriPrices: AgriMarketPrice[] = [
    { id: 'agr-01', commodity: 'Magna White Teff', category: 'Grain', marketName: 'Adama Central Market', region: 'Oromia', unit: '100 kg (Quintal)', priceEtb: 12450, trend: 'up', changePct: 2.4, updatedAt: today, sourceLabel: 'DEMO DATA' },
    { id: 'agr-02', commodity: 'Red Teff (Qey)', category: 'Grain', marketName: 'Bahir Dar Ehil Berenda', region: 'Amhara', unit: '100 kg (Quintal)', priceEtb: 10900, trend: 'stable', changePct: 0.3, updatedAt: today, sourceLabel: 'DEMO DATA' },
    { id: 'agr-03', commodity: 'Bread Wheat (Grade 1)', category: 'Grain', marketName: 'Bale Robe Exchange', region: 'Oromia', unit: '100 kg (Quintal)', priceEtb: 6850, trend: 'down', changePct: -1.6, updatedAt: today, sourceLabel: 'DEMO DATA' },
    { id: 'agr-04', commodity: 'Yellow Maize', category: 'Grain', marketName: 'Hawassa Regional Market', region: 'Sidama', unit: '100 kg (Quintal)', priceEtb: 4920, trend: 'stable', changePct: 0.0, updatedAt: yesterday, sourceLabel: 'DEMO DATA' },
    { id: 'agr-05', commodity: 'Washed Specialty Coffee (Grade 2)', category: 'Coffee & Spice', marketName: 'Jimma Cooperative Hub', region: 'Oromia', unit: '17 kg (Feresula)', priceEtb: 9800, trend: 'up', changePct: 3.8, updatedAt: today, sourceLabel: 'DEMO DATA' },
    { id: 'agr-06', commodity: 'White Haricot Bean', category: 'Pulse', marketName: 'Ziway Agro Hub', region: 'Oromia', unit: '100 kg (Quintal)', priceEtb: 7600, trend: 'up', changePct: 1.9, updatedAt: yesterday, sourceLabel: 'DEMO DATA' },
    { id: 'agr-07', commodity: 'Humera White Sesame', category: 'Oilseed', marketName: 'Gondar Commodity Desk', region: 'Amhara', unit: '100 kg (Quintal)', priceEtb: 14200, trend: 'stable', changePct: 0.5, updatedAt: yesterday, sourceLabel: 'DEMO DATA' },
    { id: 'agr-08', commodity: 'Red Onion (Dry Bulb)', category: 'Horticulture', marketName: 'Meki Farmers Market', region: 'Oromia', unit: '100 kg (Quintal)', priceEtb: 5400, trend: 'down', changePct: -4.1, updatedAt: today, sourceLabel: 'DEMO DATA' },
  ];

  const agriAdvisories: AgriAdvisory[] = [
    {
      id: 'adv-01',
      title: 'Highland Teff & Wheat Moisture Conservation Advisory',
      region: 'Oromia & Amhara Highlands',
      cropFocus: 'Teff & Wheat',
      severity: 'advisory',
      summary: 'Moderate early-season rainfall variability projected across central highland woredas (DEMO DATA).',
      recommendedAction: 'Use tie-ridging soil moisture retention and verify cooperative seed treatment before planting.',
      issuedBy: 'ESN-X Agri Advisory Desk (DEMO)',
      issuedAt: today,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'adv-02',
      title: 'Fall Armyworm Scouting Alert — Rift Valley Maize Belt',
      region: 'Sidama & Central Rift Valley',
      cropFocus: 'Maize',
      severity: 'watch',
      summary: 'Routine extension field scouts report early larval spotting in irrigated maize plots (DEMO DATA).',
      recommendedAction: 'Inspect whorl leaves every 5 days and consult local woreda development agents before applying bio-controls.',
      issuedBy: 'Plant Health Extension Desk (DEMO)',
      issuedAt: yesterday,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'adv-03',
      title: 'Post-Harvest Moisture Drying Alert for Jimma & Sidama Coffee',
      region: 'Jimma, Illubabor & Sidama',
      cropFocus: 'Specialty Coffee',
      severity: 'urgent',
      summary: 'Elevated evening humidity increases mold risk on raised drying beds if cherries are not turned regularly (DEMO DATA).',
      recommendedAction: 'Cover raised beds overnight and verify moisture falls below 11.5% prior to cooperative bagging.',
      issuedBy: 'Coffee Quality Extension Unit (DEMO)',
      issuedAt: today,
      sourceLabel: 'DEMO DATA',
    },
  ];

  const employmentOpportunities: EmploymentOpportunity[] = [
    {
      id: 'emp-01',
      code: 'JOB-ICT-2026-01',
      title: 'Junior Full-Stack & GovTech Support Engineer',
      organization: 'National Digital Transformation Hub (DEMO)',
      category: 'Digital & ICT',
      opportunityType: 'job',
      region: 'Addis Ababa / Finfinne',
      salaryOrStipendEtb: 28000,
      deadline: '2027-02-28',
      slots: 12,
      status: 'open',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'emp-02',
      code: 'TRN-TVET-2026-02',
      title: 'Solar Micro-Grid Installation & Maintenance Certification',
      organization: 'Jimma TVET & STEM Institute (DEMO)',
      category: 'TVET & Manufacturing',
      opportunityType: 'training',
      region: 'Oromia — Jimma',
      salaryOrStipendEtb: 4500,
      deadline: '2027-03-15',
      slots: 40,
      status: 'open',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'emp-03',
      code: 'APP-AGR-2026-03',
      title: 'Digital Agricultural Extension & Market Data Fellow',
      organization: 'Oromia Cooperative Promotion Agency (DEMO)',
      category: 'Agriculture & Agri-Tech',
      opportunityType: 'apprenticeship',
      region: 'Oromia — Adama',
      salaryOrStipendEtb: 11500,
      deadline: '2027-03-01',
      slots: 25,
      status: 'open',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'emp-04',
      code: 'JOB-EDU-2026-04',
      title: 'Secondary STEM & Computer Science Instructor',
      organization: 'Regional Education Bureau (DEMO)',
      category: 'Education',
      opportunityType: 'job',
      region: 'Amhara — Bahir Dar',
      salaryOrStipendEtb: 19500,
      deadline: '2027-02-20',
      slots: 18,
      status: 'open',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'emp-05',
      code: 'TRN-HLT-2026-05',
      title: 'Community Health Informatics & Cold-Chain Technician',
      organization: 'Regional Health Logistics Network (DEMO)',
      category: 'Healthcare',
      opportunityType: 'training',
      region: 'Sidama — Hawassa',
      salaryOrStipendEtb: 5200,
      deadline: '2027-03-30',
      slots: 30,
      status: 'open',
      sourceLabel: 'DEMO DATA',
    },
  ];

  const employmentApplications: EmploymentApplication[] = [
    {
      id: 'eapp-01',
      opportunityId: 'emp-02',
      opportunityTitle: 'Solar Micro-Grid Installation & Maintenance Certification',
      applicantName: 'Halima Mohammed (DEMO)',
      region: 'Oromia — Jimma',
      contactInfo: 'halima.m@uems.edu',
      skillSummary: 'Level IV TVET Industrial Automation & Electrical Diagnostics trainee.',
      status: 'shortlisted',
      reviewedBy: 'National System Administrator',
      reviewNote: 'Verified TVET Level IV academic standing via UEMS X.',
      submittedAt: yesterday,
    },
  ];

  notifications.unshift({
    id: 'ntf-esnx-01',
    schoolId: 'sch-001',
    recipientRole: 'national_admin',
    title: 'ESN-X Agriculture Watch: Rift Valley Maize Scouting',
    message: 'DEMO DATA advisory issued for Sidama & Central Rift Valley extension agents.',
    read: false,
    createdAt: today,
  });

  const appLinkConfig: ApplicationLinkConfig = {
    url: 'https://wabi5656.github.io/ETHIOPIA-SMART-NATIONS-X/',
    label: 'ETHIOPIA SMART NATIONS X (ESN-X)',
    status: 'active',
    httpStatus: 200,
    updatedBy: 'System Default Configuration',
  };

  const userProfiles: UserProfileRecord[] = [
    {
      id: 'prof-admin',
      accountId: 'usr-admin',
      username: 'national.admin',
      fullName: 'National System Administrator',
      role: 'national_admin',
      region: 'Addis Ababa / Finfinne',
      sectorFocus: 'National Digital Governance & UEMS X Interoperability',
      bio: 'Oversees multi-sector digital transformation, audit accountability, and application link configuration.',
      skillsSummary: 'Digital Public Infrastructure, Identity Governance, National Analytics',
      organizationName: 'Ethiopia Smart Nation X (ESN-X)',
      consentProfileSharing: true,
      consentSkillsPassport: true,
      dataMinimizationEnabled: true,
      verificationStatus: 'verified_account',
      updatedAt: today,
    },
    {
      id: 'prof-farmer',
      accountId: 'usr-farmer',
      username: 'farmer.kebede',
      fullName: 'Obbo Kebede Lemma',
      role: 'farmer',
      region: 'Oromia — East Shewa',
      sectorFocus: 'Highland Teff, Soil Conservation & Cooperative Supply',
      bio: 'Lead smallholder farmer participating in regional market transparency and Belg rainfall advisories.',
      skillsSummary: 'Teff Agronomy, Tie-Ridging Moisture Control, Cooperative Logistics',
      organizationName: 'Bishoftu Growers Cooperative',
      consentProfileSharing: true,
      consentSkillsPassport: true,
      dataMinimizationEnabled: true,
      verificationStatus: 'verified_account',
      updatedAt: today,
    },
    {
      id: 'prof-entrepreneur',
      accountId: 'usr-entrepreneur',
      username: 'entrepreneur.dawit',
      fullName: 'Dawit Tesfaye',
      role: 'entrepreneur',
      region: 'Addis Ababa / Finfinne',
      sectorFocus: 'Clean Energy IoT & Agri-Tech Cold Chain',
      bio: 'Founder developing low-cost solar grain moisture sensors for Ethiopian farmer cooperatives.',
      skillsSummary: 'Embedded Systems, Solar Micro-Grids, Cooperative Finance',
      organizationName: 'Sheger CleanTech Ventures',
      consentProfileSharing: true,
      consentSkillsPassport: true,
      dataMinimizationEnabled: true,
      verificationStatus: 'verified_account',
      updatedAt: today,
    },
    {
      id: 'prof-researcher',
      accountId: 'usr-researcher',
      username: 'researcher.tigist',
      fullName: 'Dr. Tigist Haile',
      role: 'researcher',
      region: 'Amhara — Bahir Dar',
      sectorFocus: 'Watershed Hydrology & Lake Tana Climate Resilience',
      bio: 'Academic researcher collaborating across Ethiopian universities on clean water telemetry and climate datasets.',
      skillsSummary: 'Hydrology Modeling, Water Quality Analytics, GIS Mapping',
      organizationName: 'National Water & Climate Research Consortium',
      consentProfileSharing: true,
      consentSkillsPassport: true,
      dataMinimizationEnabled: true,
      verificationStatus: 'verified_account',
      updatedAt: today,
    },
  ];

  const skillsPassports: SkillsPassportRecord[] = [
    {
      id: 'skp-01',
      passportCode: 'ESN-SKP-2026-001',
      userId: 'usr-student',
      fullName: 'Bontu Tadesse',
      role: 'student',
      educationLevel: 'Grade 11 (Preparatory STEM)',
      verifiedCredentialsSummary: 'UEMS X Verified Enrollment · STEM Honors · Robotics & Applied Physics',
      skills: ['Python Foundations', 'Applied Physics', 'Peer STEM Tutoring'],
      consentGranted: true,
      uemsStudentUuid: students[0].studentUuid,
      issuedAt: today,
    },
    {
      id: 'skp-02',
      passportCode: 'ESN-SKP-2026-002',
      userId: 'usr-entrepreneur',
      fullName: 'Dawit Tesfaye',
      role: 'entrepreneur',
      educationLevel: 'B.Sc. Electrical Engineering (UEMS X Alumni)',
      verifiedCredentialsSummary: 'Verified CleanTech Prototype Track · TVET Solar Certification Mentor',
      skills: ['Solar Micro-Grid Design', 'IoT Telemetry', 'Agri-Supply Cold Chain'],
      consentGranted: true,
      issuedAt: yesterday,
    },
  ];

  const innovationListings: InnovationListing[] = [
    {
      id: 'inv-01',
      code: 'INN-2026-01',
      track: 'innovation',
      title: 'Solar-Powered Grain Moisture & Hermetic Silo Sensor',
      proposerName: 'Dawit Tesfaye',
      organization: 'Sheger CleanTech Ventures (DEMO)',
      region: 'Oromia — Adama',
      sector: 'Agriculture & Food Security',
      stage: 'Pilot',
      summary: 'Low-cost offline-first sensor node alerting cooperative grain stores before post-harvest spoilage.',
      fundingNeededEtb: 480000,
      status: 'featured',
      createdAt: yesterday,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'inv-02',
      code: 'RND-2026-02',
      track: 'research',
      title: 'Lake Tana & Abay Basin Sediment & Water Quality Observatory',
      proposerName: 'Dr. Tigist Haile',
      organization: 'Bahir Dar & Finfinne Research Consortium (DEMO)',
      region: 'Amhara — Bahir Dar',
      sector: 'Water & Environmental Protection',
      stage: 'Research Paper',
      summary: 'Open hydrology dataset and seasonal turbidity model supporting regional borehole protection.',
      status: 'partner_review',
      createdAt: twoDaysAgo,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'inv-03',
      code: 'BIZ-2026-03',
      track: 'investment',
      title: 'Jimma Specialty Coffee Washed Processing Micro-Station',
      proposerName: 'Oromia Agri-Tech Cooperative',
      organization: 'Jimma Coffee Union (DEMO)',
      region: 'Oromia — Jimma',
      sector: 'Business & Investment',
      stage: 'Scale-Up',
      summary: 'Co-investment opportunity for eco-pulping and solar-assisted drying tables serving 420 farmers.',
      fundingNeededEtb: 1850000,
      status: 'featured',
      createdAt: today,
      sourceLabel: 'DEMO DATA',
    },
  ];

  const publicProjects: PublicProjectItem[] = [
    {
      id: 'prj-01',
      projectCode: 'PRJ-ETH-001',
      title: 'Adama Rural School Fiber & Solar Micro-Grid Rollout',
      sector: 'Utilities & Energy Services',
      region: 'Oromia — Adama',
      implementingAgency: 'Ministry of Water and Energy / UEMS X',
      budgetEtb: 14500000,
      progressPct: 74,
      status: 'in_progress',
      expectedCompletion: '2027-04-30',
      updatedAt: today,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'prj-02',
      projectCode: 'PRJ-ETH-002',
      title: 'Hawassa Community Cold-Chain Vaccine & Health Depot',
      sector: 'Healthcare & Medical Services',
      region: 'Sidama — Hawassa',
      implementingAgency: 'Regional Health Bureau',
      budgetEtb: 9200000,
      progressPct: 88,
      status: 'in_progress',
      expectedCompletion: '2027-02-15',
      updatedAt: yesterday,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'prj-03',
      projectCode: 'PRJ-ETH-003',
      title: 'Bahir Dar Smart Urban Transit & Feeder Road Rehabilitation',
      sector: 'Transportation & Logistics',
      region: 'Amhara — Bahir Dar',
      implementingAgency: 'Regional Transport & Urban Bureau',
      budgetEtb: 28000000,
      progressPct: 46,
      status: 'in_progress',
      expectedCompletion: '2027-09-01',
      updatedAt: twoDaysAgo,
      sourceLabel: 'DEMO DATA',
    },
  ];

  const waterReports: WaterReportItem[] = [
    {
      id: 'wat-01',
      reportCode: 'WTR-2026-01',
      stationOrSite: 'Awash Upper Basin Monitoring Station #4',
      region: 'Oromia — East Shewa',
      resourceType: 'River Basin',
      qualityStatus: 'safe',
      issueSummary: 'Routine turbidity and pH readings within national drinking and irrigation thresholds (DEMO DATA).',
      reportedBy: 'Regional Hydro Desk',
      status: 'resolved',
      reportedAt: yesterday,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'wat-02',
      reportCode: 'WTR-2026-02',
      stationOrSite: 'Borena Community Deep Borehole #12',
      region: 'Oromia — Borena',
      resourceType: 'Community Borehole',
      qualityStatus: 'advisory',
      issueSummary: 'Solar submersible pump pressure drop reported; technician inspection dispatched.',
      reportedBy: 'Kebele Water Committee',
      status: 'investigating',
      reportedAt: today,
      sourceLabel: 'DEMO DATA',
    },
  ];

  const citizenFeedback: CitizenFeedbackItem[] = [
    {
      id: 'fbk-01',
      ticketCode: 'FBK-2026-101',
      category: 'suggestion',
      sector: 'Education & UEMS X Integration',
      region: 'Oromia — Finfinne',
      submitterName: 'Tadesse Galata',
      subject: 'Add Afaan Oromoo SMS alerts for exam score publication',
      details: 'Parents in rural woredas benefit when exam results trigger short local-language summary alerts.',
      status: 'in_review',
      officerResponse: 'Queued for Phase 3 SMS Gateway rollout once carrier credentials are provisioned.',
      respondedBy: 'National System Administrator',
      createdAt: yesterday,
    },
    {
      id: 'fbk-02',
      ticketCode: 'FBK-2026-102',
      category: 'service_issue',
      sector: 'Water & Environmental Protection',
      region: 'Sidama — Hawassa',
      submitterName: 'Almaz Girma',
      subject: 'Public tap valve leakage near Kebele 04 primary school',
      details: 'Community standpipe requires gasket replacement to prevent water loss before dry season.',
      status: 'received',
      createdAt: today,
    },
  ];

  const localProducts: LocalProductItem[] = [
    {
      id: 'prd-01',
      sku: 'ETH-COF-001',
      name: 'Yirgacheffe Washed Highland Coffee (5 kg Cooperative Pack)',
      producerName: 'Gedeo Growers Union (DEMO)',
      category: 'Agri-Produce',
      region: 'South Ethiopia',
      unit: '5 kg Bag',
      priceEtb: 3450,
      inStock: true,
      createdAt: yesterday,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'prd-02',
      sku: 'ETH-TXT-002',
      name: 'Handwoven Organic Cotton Shemma & Scarf Set',
      producerName: 'Dorze Artisans Cooperative (DEMO)',
      category: 'Textiles & Leather',
      region: 'Addis Ababa / Finfinne',
      unit: 'Piece',
      priceEtb: 1850,
      inStock: true,
      createdAt: today,
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'prd-03',
      sku: 'ETH-CLN-003',
      name: 'Portable Solar LED Study Lamp & USB Charger',
      producerName: 'Adama CleanTech Assembly (DEMO)',
      category: 'Clean Tech',
      region: 'Oromia — Adama',
      unit: 'Unit',
      priceEtb: 1200,
      inStock: true,
      createdAt: today,
      sourceLabel: 'DEMO DATA',
    },
  ];

  const tourismSites: TourismSiteItem[] = [
    {
      id: 'tur-01',
      siteCode: 'TUR-LAL-01',
      name: 'Rock-Hewn Churches of Lalibela',
      region: 'Amhara',
      category: 'UNESCO Heritage',
      heritageStatus: 'UNESCO World Heritage Site',
      summary: 'Iconic 12th-century monolithic churches carved from single blocks of volcanic tuff.',
      bestSeason: 'October – March',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'tur-02',
      siteCode: 'TUR-BAL-02',
      name: 'Bale Mountains National Park & Harenna Forest',
      region: 'Oromia — Bale',
      category: 'National Park',
      heritageStatus: 'UNESCO World Heritage Site',
      summary: 'Afro-alpine plateau, Ethiopian wolf habitat, and cloud-forest biodiversity corridor.',
      bestSeason: 'November – February',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'tur-03',
      siteCode: 'TUR-SOF-03',
      name: 'Sof Omar Caves & Weyib River Gorge',
      region: 'Oromia — East Bale',
      category: 'Eco-Tourism',
      heritageStatus: 'National Cultural & Natural Heritage',
      summary: 'One of Africa’s longest karst limestone cave systems carved by the Weyib River.',
      bestSeason: 'October – April',
      sourceLabel: 'DEMO DATA',
    },
    {
      id: 'tur-04',
      siteCode: 'TUR-HAR-04',
      name: 'Harar Jugol Fortified Historic Town',
      region: 'Harari',
      category: 'Cultural & Historical',
      heritageStatus: 'UNESCO World Heritage Site',
      summary: 'Historic walled city celebrated for vibrant markets, traditional architecture, and coexistence.',
      bestSeason: 'Year-round (coolest Nov – Feb)',
      sourceLabel: 'DEMO DATA',
    },
  ];

  const customLanguages: CustomLanguagePack[] = [];
  const translationOverrides: TranslationOverrideRecord[] = [];

  const telecomGateway: TelecomGatewayConfig = {
    status: (process.env.TELECOM_SIP_SECRET || '').trim() ? 'configured' : 'not_configured',
    providerName: 'Ethiopian Licensed Telecom SIP / PSTN Gateway',
    sipDomain: (process.env.TELECOM_SIP_DOMAIN || '').trim() || undefined,
    detail: (process.env.TELECOM_SIP_SECRET || '').trim()
      ? 'Authorized SIP connector credentials detected; external carrier voice termination enabled.'
      : 'Platform WebRTC Voice/Video & Messaging over WebSocket is live. Ordinary SIM/PSTN phone dialing is NOT simulated and awaits a licensed Ethio Telecom / Safaricom SIP trunk.',
  };

  const callxGroups: CallXGroup[] = [
    {
      id: 'grp-001',
      name: 'Oromia Smart Schools & Agriculture Coordination',
      region: 'Oromia / Finfinne',
      creatorAccountId: 'uems-national_admin',
      memberAccountIds: ['uems-national_admin', 'usr-cit-01', 'usr-frm-01'],
      createdAt: yesterday,
    },
    {
      id: 'grp-002',
      name: 'National Education Officers Network (UEMS X)',
      region: 'National',
      creatorAccountId: 'uems-national_admin',
      memberAccountIds: ['uems-national_admin'],
      createdAt: today,
    },
  ];

  const callxMessages: CallXMessage[] = [
    {
      id: 'msg-001',
      roomId: 'grp:grp-001',
      fromAccountId: 'uems-national_admin',
      fromName: 'National System Administrator',
      groupId: 'grp-001',
      messageType: 'text',
      content: 'Akkam jirtu! Toorri quunnamtii Ethiopia Smart Call X (WebRTC + WebSocket) hojii jalqabeera.',
      encryptedTransport: true,
      createdAt: `${yesterday}T09:15:00.000Z`,
      readBy: ['uems-national_admin'],
    },
    {
      id: 'msg-002',
      roomId: 'grp:grp-001',
      fromAccountId: 'usr-frm-01',
      fromName: 'Obbo Kebede Lemma',
      groupId: 'grp-001',
      messageType: 'text',
      content: 'Gaarii dha! Oduun gatii gabaa qonnaa naannoo Wallaga Lixaa fi Jimmaa sirriitti mul’achaa jira.',
      encryptedTransport: true,
      createdAt: `${today}T08:30:00.000Z`,
      readBy: ['usr-frm-01'],
    },
  ];

  const callxCalls: CallXCallRecord[] = [
    {
      id: 'cal-001',
      callCode: 'CALLX-2026-001',
      callerAccountId: 'uems-national_admin',
      callerName: 'National System Administrator',
      groupId: 'grp-001',
      callType: 'group_voice',
      status: 'ended',
      lowBandwidthMode: true,
      recordingConsentGiven: false,
      durationSec: 420,
      bytesTransferredEstimate: 1_260_000,
      startedAt: `${yesterday}T14:00:00.000Z`,
      endedAt: `${yesterday}T14:07:00.000Z`,
    },
  ];

  const callxSafety: CallXSafetyRecord[] = [];

  const moduleFlags: SystemModuleFlag[] = [
    {
      key: 'national_identity',
      name: 'National Digital Identity (Fayda Gateway)',
      enabled: true,
      adapterMode: 'demo_test_adapter',
      updatedAt: today,
    },
    {
      key: 'uems_nsid',
      name: 'UEMS X / National Student Identity (NSID)',
      enabled: true,
      adapterMode: 'demo_test_adapter',
      updatedAt: today,
    },
    {
      key: 'global_passport',
      name: 'Global Education Passport & W3C Export',
      enabled: true,
      adapterMode: 'production_ready',
      updatedAt: today,
    },
    {
      key: 'smart_call_x',
      name: 'Ethiopia Smart Call X (WebRTC + Outbox)',
      enabled: true,
      adapterMode: 'webrtc_app_to_app',
      updatedAt: today,
    },
    {
      key: 'ai_assistant',
      name: 'Multilingual AI Learning & Citizen Guide',
      enabled: true,
      adapterMode: 'env_key_protected',
      updatedAt: today,
    },
    {
      key: 'offline_sync',
      name: 'Offline Outbox & Rural Sync Cache',
      enabled: true,
      adapterMode: 'local_indexed_sync',
      updatedAt: today,
    },
  ];

  const infrastructureCosts: InfrastructureCostItem[] = [
    {
      id: 'cost-001',
      category: 'Hosting & Compute',
      provider: 'Container Runtime (Node.js + FastAPI)',
      monthlyUsd: 0,
      billingStatus: 'sandbox_free_tier',
      notes: 'Active prototype container running on Cloud Run / Docker Compose.',
      updatedAt: today,
    },
    {
      id: 'cost-002',
      category: 'PostgreSQL Database',
      provider: 'PostgreSQL 16 (20-Table UUID Schema)',
      monthlyUsd: 0,
      billingStatus: 'planned',
      notes: 'Migration 006 prepared for national government data-center deployment.',
      updatedAt: today,
    },
    {
      id: 'cost-003',
      category: 'Messaging & WebRTC',
      provider: 'STUN/TURN + Telecom SIP Trunk',
      monthlyUsd: 0,
      billingStatus: 'planned',
      notes: 'App-to-app WebRTC active; PSTN calling requires licensed Ethiopian telecom SIP contract.',
      updatedAt: today,
    },
  ];

  const internationalUniversities: InternationalUniversityItem[] = [
    {
      id: 'uni-001',
      name: 'Addis Ababa University',
      country: 'Ethiopia',
      region: 'East Africa',
      levelsSupported: ["Bachelor's Degree", "Master's Degree", 'PhD'],
      acceptsDigitalPassport: true,
      scholarshipAvailable: true,
      researchFocus: 'AI for Agriculture, Public Health, Ethiopian Linguistics',
      portalUrl: 'https://www.aau.edu.et',
    },
    {
      id: 'uni-002',
      name: 'Wollega University',
      country: 'Ethiopia',
      region: 'Oromia (East Africa)',
      levelsSupported: ['TVET', "Bachelor's Degree", "Master's Degree", 'PhD'],
      acceptsDigitalPassport: true,
      scholarshipAvailable: true,
      researchFocus: 'Sustainable Agro-Forestry, Engineering, Digital Education',
      portalUrl: 'https://www.wollegauniversity.edu.et',
    },
    {
      id: 'uni-003',
      name: 'African Leadership & STEM Open Consortium',
      country: 'Rwanda / Pan-African',
      region: 'Africa',
      levelsSupported: ["Bachelor's Degree", "Master's Degree", 'Continuing Education'],
      acceptsDigitalPassport: true,
      scholarshipAvailable: true,
      researchFocus: 'Software Engineering, Climate Tech, Smart Infrastructure',
      portalUrl: 'https://www.alueducation.com',
    },
    {
      id: 'uni-004',
      name: 'European Open Digital University Network',
      country: 'Germany / EU',
      region: 'Europe',
      levelsSupported: ["Master's Degree", 'PhD', 'Online Learning', 'International Courses'],
      acceptsDigitalPassport: true,
      scholarshipAvailable: true,
      researchFocus: 'Renewable Energy, Interoperable e-Government, Open Research',
      portalUrl: 'https://www.daad.de',
    },
    {
      id: 'uni-005',
      name: 'Global STEM & Open Courseware Fellowship',
      country: 'United States / Online',
      region: 'North America',
      levelsSupported: ['Professional Training', 'Online Learning', 'International Courses'],
      acceptsDigitalPassport: true,
      scholarshipAvailable: true,
      researchFocus: 'Data Science, Distributed Systems, Open Educational Resources',
      portalUrl: 'https://ocw.mit.edu',
    },
  ];

  const firstStudentUuid = students[0]?.studentUuid || 'stu-uuid-001';
  const passportPortfolios: GlobalPassportPortfolioItem[] = [
    {
      id: 'pp-001',
      studentUuid: firstStudentUuid,
      itemType: 'international_course',
      title: 'Open Distributed Systems & Digital Public Infrastructure',
      provider: 'Global STEM & Open Courseware Fellowship',
      educationLevel: 'International Courses',
      completedDate: yesterday,
      credits: 4,
      verificationCode: 'ESNX-GP-2026-001',
    },
    {
      id: 'pp-002',
      studentUuid: firstStudentUuid,
      itemType: 'research',
      title: 'Afaan Oromoo Rural Low-Bandwidth EdTech Sync Architecture',
      provider: 'Wollega Digital Learning Lab',
      educationLevel: 'Research & Innovation',
      completedDate: today,
      credits: 3,
      verificationCode: 'ESNX-GP-2026-002',
    },
  ];

  const passportShareConsents: PassportShareConsentItem[] = [];
  const consentRecords: ConsentRecordItem[] = [];
  const faydaDemoLogs: FaydaVerificationLogEntry[] = [];

  const assessmentConfigs: AssessmentConfiguration[] = [
    {
      id: 'acfg-001',
      schoolId: 'sch-001',
      academicYear: '2026/2027',
      name: 'Standard Continuous Assessment (CA 40 + Mid 20 + Final 40 = 100)',
      totalScale: 40,
      components: {
        assessment: 5,
        quiz: 5,
        classActivity: 10,
        examination: 5,
        presentation: 10,
        project: 5,
      },
      updatedBy: 'National Academic Controller',
      updatedAt: today,
    },
  ];

  const gradingRules: GradingRule[] = [
    { id: 'gr-1', minScore: 90, maxScore: 100, label: 'Excellent', letterGrade: 'A+', gpaPoints: 4.0 },
    { id: 'gr-2', minScore: 80, maxScore: 89.99, label: 'Very Good', letterGrade: 'A', gpaPoints: 3.7 },
    { id: 'gr-3', minScore: 70, maxScore: 79.99, label: 'Good', letterGrade: 'B+', gpaPoints: 3.2 },
    { id: 'gr-4', minScore: 60, maxScore: 69.99, label: 'Satisfactory', letterGrade: 'B', gpaPoints: 2.7 },
    { id: 'gr-5', minScore: 50, maxScore: 59.99, label: 'Basic', letterGrade: 'C', gpaPoints: 2.0 },
    { id: 'gr-6', minScore: 0, maxScore: 49.99, label: 'Needs Improvement', letterGrade: 'F', gpaPoints: 0.0 },
  ];

  const idCards: StudentIdCardRecord[] = students.slice(0, 2).map((s, idx) => ({
    id: `idc-00${idx + 1}`,
    cardNumber: `UEMS-ID-2026-00${idx + 1}`,
    verificationCode: `IDC-${sha256Hex(`${s.studentUuid}:2026`).slice(0, 8).toUpperCase()}`,
    studentId: s.id,
    studentUuid: s.studentUuid,
    studentName: s.fullName,
    photoDataUrl: s.photoDataUrl,
    schoolId: s.schoolId,
    schoolName: schools.find((sch) => sch.id === s.schoolId)?.name || s.schoolId,
    gradeLevel: s.gradeLevel,
    section: s.section,
    academicYear: s.academicYear,
    issuedBy: 'National Registrar',
    issuedAt: today,
    expiresAt: '2027-08-31',
    status: 'valid',
  }));

  const adminA_Uuid = '11111111-1111-4111-8111-11111111111a';
  const adminB_Uuid = '22222222-2222-4222-8222-22222222222b';
  const adminC_Uuid = '33333333-3333-4333-8333-33333333333c';

  const adminHierarchy: AdminHierarchyNode[] = [
    {
      adminUuid: adminA_Uuid,
      code: 'ADMIN-A',
      fullName: 'Barsiisaa Mitiku Mamo Nagari (Master Controller)',
      email: 'master.admin@esnx.gov.et',
      roleTitle: 'Master National Administrator',
      scopeType: 'GLOBAL',
      scopeName: 'Ethiopia National System',
      parentAdminUuid: null,
      hierarchyLevel: 0,
      hierarchyPath: ['ADMIN-A'],
      delegationGrantedByA: true,
      canCreateSubAdmins: true,
      status: 'ACTIVE',
      createdAt: twoDaysAgo,
    },
    {
      adminUuid: adminB_Uuid,
      code: 'ADMIN-B',
      fullName: 'Oromia Regional Education Admin (B)',
      email: 'regional.b@esnx.gov.et',
      roleTitle: 'Regional Administrator',
      scopeType: 'REGION',
      scopeName: 'Oromia',
      parentAdminUuid: adminA_Uuid,
      hierarchyLevel: 1,
      hierarchyPath: ['ADMIN-A', 'ADMIN-B'],
      delegationGrantedByA: true,
      canCreateSubAdmins: true,
      status: 'ACTIVE',
      createdAt: yesterday,
    },
    {
      adminUuid: adminC_Uuid,
      code: 'ADMIN-C',
      fullName: 'Finfinne Zonal Education Admin (C)',
      email: 'zonal.c@esnx.gov.et',
      roleTitle: 'Zonal Administrator',
      scopeType: 'ZONE',
      scopeName: 'Finfinne Special Zone',
      parentAdminUuid: adminA_Uuid,
      hierarchyLevel: 1,
      hierarchyPath: ['ADMIN-A', 'ADMIN-C'],
      delegationGrantedByA: false,
      canCreateSubAdmins: false,
      status: 'ACTIVE',
      createdAt: yesterday,
    },
  ];

  const adminCreationRequests: AdminCreationRequest[] = [];
  const hierarchicalComments: HierarchicalComment[] = [
    {
      commentUuid: '44444444-4444-4444-8444-444444444401',
      parentCommentUuid: null,
      threadRootUuid: '44444444-4444-4444-8444-444444444401',
      senderAdminUuid: adminB_Uuid,
      senderCode: 'ADMIN-B',
      senderName: 'Oromia Regional Education Admin (B)',
      senderHierarchyPath: ['ADMIN-A', 'ADMIN-B'],
      recipientChain: ['ADMIN-B', 'ADMIN-A'],
      subject: 'Oromia Grade 11 S1 & S2 Mid-Exam Section Audit Readiness',
      body: 'All Grade 11 Section S1 and S2 midterm sheets (/20) are ready for review and verification.',
      category: 'ACADEMIC',
      priority: 'HIGH',
      status: 'SUBMITTED',
      createdAt: `${yesterday}T10:00:00.000Z`,
      updatedAt: `${yesterday}T10:00:00.000Z`,
    },
  ];

  const seedPayloadHash = sha256Hex(JSON.stringify(hierarchicalComments[0]));
  const genesisHash = '0'.repeat(64);
  const seedEventHash = sha256Hex(`${genesisHash}|${hierarchicalComments[0].commentUuid}|CREATED|${seedPayloadHash}`);
  const centralCommentArchive: CentralCommentArchiveEvent[] = [
    {
      archiveEventUuid: '55555555-5555-4555-8555-555555555501',
      commentUuid: hierarchicalComments[0].commentUuid,
      threadRootUuid: hierarchicalComments[0].threadRootUuid,
      actionType: 'CREATED',
      actorAdminUuid: adminB_Uuid,
      actorCode: 'ADMIN-B',
      recipientChain: ['ADMIN-B', 'ADMIN-A'],
      payloadSnapshot: hierarchicalComments[0] as unknown as Record<string, unknown>,
      payloadSha256: seedPayloadHash,
      previousArchiveHash: genesisHash,
      eventHash: seedEventHash,
      recordedAt: `${yesterday}T10:00:00.000Z`,
    },
  ];
  const outboxEvents: OutboxEventRecord[] = [
    {
      id: 'out-001',
      eventType: 'COMMENT_ESCALATED_TO_ADMIN_A',
      entityUuid: hierarchicalComments[0].commentUuid,
      deliveryStatus: 'DELIVERED',
      attempts: 1,
      lastAttemptAt: `${yesterday}T10:00:01.000Z`,
      createdAt: `${yesterday}T10:00:00.000Z`,
    },
  ];

  const moduleGovernance: ModuleGovernanceRecord[] = (
    Object.entries(MODULE_ROUTE_MAP) as Array<[ModuleKey, string]>
  ).map(([moduleKey, routePath]) => {
    const isPilotPlaceholder =
      moduleKey.startsWith('sector-') && !['sector-b', 'sector-h', 'sector-i', 'sector-j', 'sector-l', 'sector-m', 'sector-o', 'sector-p', 'sector-q', 'sector-r', 'sector-s', 'sector-t', 'sector-u', 'sector-v', 'sector-w', 'sector-x', 'sector-y', 'sector-z'].includes(moduleKey);
    const isStagedGov = moduleKey === 'master-governance' || moduleKey === 'support-center';
    return {
      moduleKey,
      displayName: moduleKey.replace(/-/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
      category: getModuleCategory(moduleKey),
      routePath,
      lifecycleStatus: isStagedGov ? 'APPROVED' : isPilotPlaceholder ? 'TESTING' : 'ACTIVE',
      testsPassed: true,
      securityApproved: !isPilotPlaceholder,
      approvedBy: 'ADMIN-A (Master Controller)',
      approvedAt: today,
      updatedAt: today,
    };
  });

  const moduleAssignments: ModuleAssignmentRecord[] = [
    {
      id: 'masg-001',
      assigneeAccountId: 'uems-national_admin',
      assigneeUsername: 'national.admin',
      assigneeAdminUuid: adminA_Uuid,
      moduleKey: 'master-governance',
      permissions: ['FULL_CONTROL'],
      scopeRegion: 'National',
      active: true,
      assignedBy: 'ADMIN-A',
      createdAt: today,
    },
  ];

  const supportTickets: SupportTicketRecord[] = [
    {
      id: 'sup-001',
      ticketCode: 'SUP-2026-001',
      creatorAccountId: 'usr-teacher',
      creatorUsername: 'teacher.tola',
      creatorName: 'Dr. Tola Mosisa',
      category: 'MODULE_HELP',
      relatedModuleKey: 'academic-records',
      priority: 'MEDIUM',
      subject: 'Section-Specific Midterm (/20) Distribution Export Guide',
      description: 'Need confirmation that Grade 11 S1 and S2 exports remain strictly separated on printed PDF.',
      status: 'RESOLVED',
      assignedOfficerId: 'uems-national_admin',
      assignedOfficerName: 'National Support Desk',
      messages: [
        {
          id: 'supm-001',
          senderAccountId: 'uems-national_admin',
          senderName: 'National Support Desk',
          senderRole: 'national_admin',
          message: 'Verified: Section-strict filters isolate Grade 11 S1 and S2 across screen, print, and CSV export.',
          createdAt: yesterday,
        },
      ],
      createdAt: yesterday,
      updatedAt: today,
    },
  ];

  const markChangeHistory: MarkChangeHistoryEntry[] = [
    {
      id: 'mch-001',
      markId: marks[0]?.id || 'mrk-001',
      schoolId: 'sch-001',
      studentId: students[0]?.id || 'stu-001',
      studentName: students[0]?.fullName || 'Chaltu Bekele',
      subjectId: marks[0]?.subjectId || 'sub-001',
      subjectName: marks[0]?.subjectName || 'Mathematics',
      academicYear: '2026 / 2027',
      term: 'Term 1 · 2026',
      assessment: 'Final Exam',
      previousScore: 88,
      newScore: marks[0]?.score ?? 92,
      maxScore: marks[0]?.maxScore ?? 100,
      submissionStatus: 'approved',
      changedBy: 'Dr. Tola Mosisa',
      changedByRole: 'teacher',
      changedAt: today,
      reason: 'Verified continuous assessment + final answer sheet audit.',
    },
  ];

  const identityFraudIncidents: IdentityFraudIncident[] = [];

  const systemTestingState: SystemTestingSandboxState = {
    active: false,
    testingRuns: [],
    releaseDecisions: [],
    sandboxDemoAccounts: [
      {
        id: 'sbx-stu-01',
        name: 'Sandbox Student · Bontu Regassa',
        role: 'student',
        schoolName: 'Finfinnee Model Secondary School (Sandbox)',
        status: 'ISOLATED_DEMO',
      },
      {
        id: 'sbx-tch-01',
        name: 'Sandbox Teacher · Gemechu Tadesse',
        role: 'teacher',
        schoolName: 'Finfinnee Model Secondary School (Sandbox)',
        status: 'ISOLATED_DEMO',
      },
      {
        id: 'sbx-dir-01',
        name: 'Sandbox Director · Aster Kebede',
        role: 'director',
        schoolName: 'Finfinnee Model Secondary School (Sandbox)',
        status: 'ISOLATED_DEMO',
      },
    ],
  };

  const expiresTomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const fayidaKoo: FayidaKooWorkspace = {
    profiles: [
      {
        accountId: 'uems-national_admin',
        username: 'national.admin',
        handle: '@mitiku_mamo',
        displayName: 'Barsiisaa Mitiku Mamo Nagari',
        role: 'national_admin',
        bio: 'Founder & Architect of Ethiopia Smart Nation X, UEMS X, and FAYIDA KOO unified national civic & education communication platform.',
        coverBannerTone: 'emerald',
        verified: true,
        minorSafetyMode: false,
        privacyLevel: 'public',
        followersCount: 14820,
        followingCount: 142,
        savedPostIds: ['fkpost-001'],
        subscribedChannelIds: ['fkchn-001', 'fkchn-002'],
        joinedCommunityIds: ['fkcom-001', 'fkcom-002'],
        notificationPrefs: {
          socialInteractions: true,
          communityUpdates: true,
          liveBroadcasts: true,
          quietHoursEnabled: false,
          quietHoursRange: '22:00 - 06:00',
        },
        updatedAt: today,
      },
      {
        accountId: 'usr-teacher',
        username: 'teacher.tola',
        handle: '@dr_tola_stem',
        displayName: 'Dr. Tola Mosisa',
        role: 'teacher',
        bio: 'Senior STEM Educator · Oromia Education Network & Digital Pedagogy Mentor.',
        coverBannerTone: 'indigo',
        verified: true,
        minorSafetyMode: false,
        privacyLevel: 'public',
        followersCount: 1290,
        followingCount: 84,
        savedPostIds: [],
        subscribedChannelIds: ['fkchn-001'],
        joinedCommunityIds: ['fkcom-001'],
        notificationPrefs: {
          socialInteractions: true,
          communityUpdates: true,
          liveBroadcasts: true,
          quietHoursEnabled: true,
          quietHoursRange: '22:30 - 06:00',
        },
        updatedAt: today,
      },
    ],
    posts: [
      {
        id: 'fkpost-001',
        authorAccountId: 'uems-national_admin',
        authorName: 'Barsiisaa Mitiku Mamo Nagari',
        authorHandle: '@mitiku_mamo',
        authorRole: 'national_admin',
        authorVerified: true,
        postType: 'text',
        content: 'Welcome to FAYIDA KOO inside Ethiopia Smart Nation X! Share verified educational videos, civic knowledge, community groups, and creator files seamlessly under one unified account. #FayidaKoo #EthiopiaSmartNation #UEMS',
        hashtags: ['FayidaKoo', 'EthiopiaSmartNation', 'UEMS'],
        mentions: ['@dr_tola_stem'],
        communityId: 'fkcom-001',
        visibility: 'public',
        likesCount: 248,
        likedBy: ['usr-teacher'],
        reactions: { like: 180, celebrate: 48, insightful: 20 },
        sharesCount: 34,
        comments: [
          {
            id: 'fkc-001',
            authorAccountId: 'usr-teacher',
            authorName: 'Dr. Tola Mosisa',
            authorHandle: '@dr_tola_stem',
            content: 'Our Grade 11 and Grade 12 STEM lab playlists and MED/FINAL study guides are now published inside FAYIDA KOO!',
            createdAt: yesterday,
          },
        ],
        status: 'published',
        createdAt: yesterday,
      },
      {
        id: 'fkpost-002',
        authorAccountId: 'usr-teacher',
        authorName: 'Dr. Tola Mosisa',
        authorHandle: '@dr_tola_stem',
        authorRole: 'teacher',
        authorVerified: true,
        postType: 'video',
        mediaTitle: 'Grade 12 Physics · Mechanics & Optics Revision Briefing',
        content: 'Full captioned revision lesson and downloadable summary PDF for national preparation. #PhysicsEthiopia #STEMOromia',
        captionsText: '00:00 Introduction to Mechanics · 04:15 Conservation Laws · 09:40 Optics Summary',
        fileName: 'grade12_physics_revision.pdf',
        fileExt: 'pdf',
        fileSizeKb: 840,
        hashtags: ['PhysicsEthiopia', 'STEMOromia'],
        mentions: [],
        communityId: 'fkcom-002',
        visibility: 'public',
        likesCount: 94,
        likedBy: [],
        reactions: { like: 64, celebrate: 10, insightful: 20 },
        sharesCount: 19,
        comments: [],
        status: 'published',
        createdAt: today,
      },
    ],
    stories: [
      {
        id: 'fkstr-001',
        authorAccountId: 'uems-national_admin',
        authorName: 'Barsiisaa Mitiku Mamo Nagari',
        authorHandle: '@mitiku_mamo',
        mediaType: 'text',
        caption: 'FAYIDA KOO Digital Campus & Creator Hub is now live across Afaan Oromoo, English, and Amharic.',
        accentTone: 'emerald',
        audience: 'public',
        viewerAccountIds: ['usr-teacher'],
        reactionsCount: 42,
        createdAt: new Date().toISOString(),
        expiresAt: expiresTomorrow,
      },
      {
        id: 'fkstr-002',
        authorAccountId: 'usr-teacher',
        authorName: 'Dr. Tola Mosisa',
        authorHandle: '@dr_tola_stem',
        mediaType: 'text',
        caption: 'Live Q&A on Section Class Analysis (MED & FINAL /100) starts at 16:00 EAT.',
        accentTone: 'sky',
        audience: 'public',
        viewerAccountIds: [],
        reactionsCount: 17,
        createdAt: new Date().toISOString(),
        expiresAt: expiresTomorrow,
      },
    ],
    channels: [
      {
        id: 'fkchn-001',
        handle: '@esn_edu_tv',
        name: 'Ethiopia Smart Education & STEM Channel',
        category: 'Education',
        ownerAccountId: 'uems-national_admin',
        ownerName: 'Barsiisaa Mitiku Mamo Nagari',
        description: 'Official bilingual STEM tutorials, teacher training workshops, and curriculum seminars.',
        subscriberCount: 8420,
        isLive: true,
        liveTopic: 'National UEMS Educator Workshop: Digital Report Cards & QR Attendance',
        liveViewers: 312,
        videosCount: 48,
        playlists: [
          { id: 'fkpl-01', title: 'Grade 11–12 Mathematics Mastery', itemCount: 16, durationLabel: '5h 20m' },
          { id: 'fkpl-02', title: 'Afaan Oromoo Technical Terminology Series', itemCount: 12, durationLabel: '3h 10m' },
        ],
        polls: [
          {
            id: 'fkpoll-01',
            question: 'Which weekend STEM clinic topic should FAYIDA KOO stream next?',
            options: [
              { id: 'opt-1', label: 'Physics & Calculus Problem Solving', votes: 145 },
              { id: 'opt-2', label: 'Agritech & Climate Data Analytics', votes: 92 },
              { id: 'opt-3', label: 'Digital Literacy & Software Engineering', votes: 188 },
            ],
            votedAccountIds: [],
          },
        ],
        createdAt: yesterday,
      },
      {
        id: 'fkchn-002',
        handle: '@oromia_civic_media',
        name: 'Civic Innovation & Youth Builders',
        category: 'Civic Media',
        ownerAccountId: 'usr-teacher',
        ownerName: 'Dr. Tola Mosisa',
        description: 'Community development stories, regional agriculture briefings, and public technology showcases.',
        subscriberCount: 3190,
        isLive: false,
        videosCount: 22,
        playlists: [
          { id: 'fkpl-03', title: 'Wallaga Lixaa & Finfinnee School Spotlights', itemCount: 9, durationLabel: '2h 05m' },
        ],
        polls: [],
        createdAt: yesterday,
      },
    ],
    communities: [
      {
        id: 'fkcom-001',
        name: 'Ethiopia Educators & School Directors Network',
        slug: 'ethiopia-educators-network',
        category: 'Educators',
        privacy: 'public',
        description: 'Collaborative forum for teachers, registrars, and directors sharing curriculum notes and assessment best practices.',
        adminAccountId: 'uems-national_admin',
        adminName: 'Barsiisaa Mitiku Mamo Nagari',
        memberAccountIds: ['uems-national_admin', 'usr-teacher'],
        pendingRequestAccountIds: [],
        announcements: [
          {
            id: 'fkann-001',
            title: 'Two-Sided A4 Report Cards & Single-Source Mark Sync',
            body: 'Teachers now enter marks once to automatically synchronize semester records, transcripts, and printable A4 report cards.',
            authorName: 'Barsiisaa Mitiku Mamo Nagari',
            createdAt: today,
          },
        ],
        events: [
          {
            id: 'fkevt-001',
            title: 'National Digital Assessment Calibration Forum',
            eventDate: '2026-12-28',
            locationOrLink: 'FAYIDA KOO Live Room · Finfinnee Hub',
          },
        ],
        createdAt: yesterday,
      },
      {
        id: 'fkcom-002',
        name: 'Finfinnee STEM & Research Fellows',
        slug: 'finfinnee-stem-fellows',
        category: 'STEM & Research',
        privacy: 'private',
        description: 'Private research & STEM competition preparation community with moderated peer mentoring.',
        adminAccountId: 'usr-teacher',
        adminName: 'Dr. Tola Mosisa',
        memberAccountIds: ['uems-national_admin', 'usr-teacher'],
        pendingRequestAccountIds: [],
        announcements: [],
        events: [],
        createdAt: yesterday,
      },
    ],
    files: [
      {
        id: 'fkfile-001',
        ownerAccountId: 'uems-national_admin',
        ownerName: 'Barsiisaa Mitiku Mamo Nagari',
        fileName: 'ESNX_UEMS_National_Educator_Handbook.pdf',
        fileExt: 'pdf',
        mimeType: 'application/pdf',
        sizeKb: 1420,
        downloadPermission: 'public',
        downloadsCount: 412,
        uploadedAt: today,
      },
      {
        id: 'fkfile-002',
        ownerAccountId: 'usr-teacher',
        ownerName: 'Dr. Tola Mosisa',
        fileName: 'Grade12_Physics_Lab_Worksheet.docx',
        fileExt: 'docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeKb: 380,
        downloadPermission: 'members_only',
        downloadsCount: 95,
        uploadedAt: today,
      },
    ],
    studioDrafts: [
      {
        id: 'fkdrf-001',
        authorAccountId: 'uems-national_admin',
        title: 'Afaan Oromoo Digital Terminology Guide Video Script',
        postType: 'video',
        body: 'Introductory briefing covering unified Afaan Oromoo educational vocabulary across ESN-X.',
        captionsText: 'Subtitle track (OM/EN) ready for review',
        scheduledFor: '2026-12-22',
        status: 'scheduled',
        updatedAt: today,
      },
    ],
    reports: [],
    notifications: [
      {
        id: 'fkntf-001',
        recipientAccountId: 'uems-national_admin',
        category: 'community',
        title: 'FAYIDA KOO Unified Hub Ready',
        body: 'Your unified national account now controls ESN-X, UEMS X, Smart Call X, and FAYIDA KOO.',
        read: false,
        createdAt: today,
      },
    ],
  };

  return {
    institutionName: 'ETHIOPIA SMART NATION X (ESN-X)',
    academicYear: '2026 / 2027',
    currentTerm: 'Term 1 · 2026',
    banks: ETHIOPIAN_BANKS,
    paymentSettings,
    appLinkConfig,
    customLanguages,
    translationOverrides,
    callxMessages,
    callxCalls,
    callxGroups,
    callxSafety,
    telecomGateway,
    moduleFlags,
    infrastructureCosts,
    internationalUniversities,
    passportPortfolios,
    passportShareConsents,
    consentRecords,
    faydaDemoLogs,
    serverErrorLogs: [],
    esnxServices,
    esnxServiceRequests,
    agriPrices,
    agriAdvisories,
    employmentOpportunities,
    employmentApplications,
    userProfiles,
    skillsPassports,
    innovationListings,
    publicProjects,
    waterReports,
    citizenFeedback,
    localProducts,
    tourismSites,
    schools,
    nationalIdentities,
    transfers,
    academicYears,
    semesters,
    sections,
    teacherAssignments,
    examinations,
    examinationAttempts,
    certificates,
    scholarshipPrograms,
    scholarshipApplications,
    aiLogs: [],
    syncLogs: [],
    userAccounts,
    revokedTokens: [],
    refreshTokens: [],
    passwordResetTokens: [],
    ownerRecoveryCodes: [],
    securityAlertsOutbox: [],
    students,
    teachers,
    registrationPayments,
    biometricDevices,
    biometricConsents,
    studentBiometrics,
    biometricEventLogs: [],
    subjects,
    marks: marks.map((m) => ({
      ...m,
      submissionStatus: m.submissionStatus || 'approved',
    })),
    behaviourNotes,
    documentApprovals,
    invoices,
    financeTransactions,
    courses,
    learningResources,
    assignments,
    attendance,
    notices,
    notifications,
    auditLogs,
    idCards,
    assessmentConfigs,
    gradingRules,
    adminHierarchy,
    adminCreationRequests,
    hierarchicalComments,
    centralCommentArchive,
    outboxEvents,
    moduleGovernance,
    moduleAssignments,
    supportTickets,
    markChangeHistory,
    identityFraudIncidents,
    systemTestingState,
    fayidaKoo,
    identityAppeals: [],
    bleCalibrations: schools.map((sch, idx) => ({
      id: `ble-cal-${idx + 1}`,
      schoolId: sch.id,
      roomOrZoneName: 'Main Classroom Block (20m Zone)',
      nominalRadiusMeters: 20,
      txPowerDbm: -59,
      rssiThresholdPresentDbm: -76,
      rssiThresholdUncertainDbm: -88,
      pathLossExponent: 2.4,
      updatedBy: 'National System Administrator',
      updatedAt: getTodayIso(),
    })),
    studentBleTokens: students.slice(0, 20).map((stu, idx) => ({
      id: `bletok-${stu.id}`,
      studentId: stu.id,
      studentUuid: stu.studentUuid,
      schoolId: stu.schoolId,
      tokenPublicId: `BLE-${stu.studentCode}-${100 + idx}`,
      tokenSecretHash: sha256Hex(`seed-ble-secret-${stu.studentUuid}`),
      keyEpoch: 1,
      status: 'active' as const,
      boundDeviceLabel: `Android BLE Pass · ${stu.studentCode}`,
      rotatedAt: new Date().toISOString(),
      expiresAt: `${new Date().getFullYear() + 1}-08-31T23:59:59.000Z`,
    })),
    smartAttendanceSessions: [],
    smartAttendanceEntries: [],
    attendanceAudioAlerts: [],
    territorialUnits: buildDefaultTerritorialUnits(),
    nationalInstitutions: buildDefaultNationalInstitutions(schools),
    universalEmployees: buildDefaultUniversalEmployees(schools, teachers, students),
    employeeMovements: [],
    employeeActivities: [],
    smartScoreBoxes: buildDefaultSmartScoreBoxes(students, subjects),
    infinityApprovals: [],
    globalTenants: buildDefaultGlobalTenants(),
    globalCustomRoles: buildDefaultGlobalCustomRoles(),
    dynamicPermissionGrants: [],
    emergencyAccessLogs: [],
    approvalWorkflowConfigs: buildDefaultApprovalWorkflows(),
    universalApprovalRequests: [],
    frontendErrorReports: [],
    signedReleaseProposals: buildDefaultSignedReleases(),
    backupSnapshots: [],
    attendanceSensorConfigs: buildDefaultAttendanceSensorConfigs(schools),
    attendanceSensorEvents: [],
    superEcosystem: buildDefaultSuperEcosystem(schools, students),
    globalNetwork: buildDefaultGlobalNetwork(schools),
    enterprise: buildDefaultEnterpriseData(schools),
    studentBehaviourSuite: buildDefaultStudentBehaviourSuite(schools, students),
    xbusiness: buildDefaultXBusinessData(),
    ethiopia2050: buildDefaultEthiopia2050Data(),
    studentProtectionState: {
      deletionRequests: [],
      auditEntries: [],
      encryptedBackups: [],
      autoBackupEnabled: true,
    },
    adminCredential: null,
    mfaCredential: null,
    personCredentials: [],
  };
}

function buildDefaultGlobalTenants(): GlobalTenantRecord[] {
  return [
    {
      id: 'ten-et-fed',
      tenantCode: 'ET-FED',
      displayName: 'Ethiopia Federal Digital Education Ecosystem (UEMS ∞)',
      countryCode: 'ET',
      privacyRegime: 'National Education Data Protection & Institutional Governance',
      status: 'active',
      createdAt: getPastIso(30),
    },
  ];
}

function buildDefaultGlobalCustomRoles(): GlobalCustomRole[] {
  const now = getPastIso(14);
  return [
    {
      id: 'grole-super-admin',
      tenantCode: 'ET-FED',
      roleCode: 'SUPER_ADMIN_GLOBAL',
      displayName: 'Global Super Administrator (Unrestricted)',
      description: 'Full sovereign governance over all modules, tenants, dynamic RBAC/ABAC grants, signed releases, and emergency audits.',
      baseRole: 'national_admin',
      allowedModules: ['master-governance', 'server-status', 'security', 'academic-records', 'certificates', 'uems-infinity'],
      actions: ['FULL_CONTROL', 'VIEW', 'CREATE', 'EDIT', 'DELETE', 'APPROVE', 'REJECT', 'EXPORT', 'MANAGE_USERS', 'MANAGE_ADMINS', 'MANAGE_MODULES'],
      isSystemRole: true,
      status: 'active',
      createdBy: 'National System Administrator',
      createdAt: now,
    },
    {
      id: 'grole-reg-ctrl',
      tenantCode: 'ET-FED',
      roleCode: 'REGIONAL_CONTROLLER',
      displayName: 'Regional Academic & Institution Controller',
      description: 'Oversees regional schools, approves institution transfers, and reviews regional mark-entry escalations.',
      baseRole: 'regional_admin',
      allowedModules: ['command-center', 'institutions', 'academic-records', 'academics', 'admin-reports'],
      actions: ['VIEW', 'CREATE', 'EDIT', 'APPROVE', 'REJECT', 'EXPORT'],
      isSystemRole: true,
      status: 'active',
      createdBy: 'National System Administrator',
      createdAt: now,
    },
    {
      id: 'grole-exam-auditor',
      tenantCode: 'ET-FED',
      roleCode: 'EXAM_AUDIT_OFFICER',
      displayName: 'National Examination & Certificate Auditor',
      description: 'Inspects exam eligibility, approves certificate verification appeals, and audits score changes.',
      baseRole: 'exam_officer',
      allowedModules: ['examinations', 'certificates', 'students', 'academic-records', 'security'],
      actions: ['VIEW', 'APPROVE', 'REJECT', 'EXPORT'],
      isSystemRole: true,
      status: 'active',
      createdBy: 'National System Administrator',
      createdAt: now,
    },
  ];
}

function buildDefaultApprovalWorkflows(): ApprovalWorkflowConfig[] {
  const now = getPastIso(10);
  return [
    {
      id: 'wf-inst-onboard',
      workflowCode: 'WF-INST-ONBOARD',
      name: 'Institution & School Onboarding Verification',
      operationType: 'institution_onboarding',
      approvalMode: 'multi_level',
      steps: [
        { stepOrder: 1, stepLabel: 'Regional / Zonal Validation', requiredRole: 'regional_admin' },
        { stepOrder: 2, stepLabel: 'Super Admin Final Sovereign Charter', requiredRole: 'national_admin' },
      ],
      conflictOfInterestGuard: true,
      active: true,
      createdBy: 'National System Administrator',
      createdAt: now,
    },
    {
      id: 'wf-mark-unlock',
      workflowCode: 'WF-MARK-UNLOCK',
      name: 'Post-Approval Mark Correction & Reopen Gate',
      operationType: 'mark_correction_unlock',
      approvalMode: 'multi_level',
      steps: [
        { stepOrder: 1, stepLabel: 'School Director Review', requiredRole: 'director' },
        { stepOrder: 2, stepLabel: 'Super Admin Audit Clearance', requiredRole: 'national_admin' },
      ],
      conflictOfInterestGuard: true,
      active: true,
      createdBy: 'National System Administrator',
      createdAt: now,
    },
    {
      id: 'wf-release-sign',
      workflowCode: 'WF-RELEASE-SIGN',
      name: 'Controlled Platform Release & Schema Deployment',
      operationType: 'signed_release_deploy',
      approvalMode: 'single_level',
      steps: [
        { stepOrder: 1, stepLabel: 'Super Admin Cryptographic Release Sign-Off', requiredRole: 'national_admin' },
      ],
      conflictOfInterestGuard: true,
      active: true,
      createdBy: 'National System Administrator',
      createdAt: now,
    },
  ];
}

function buildDefaultSignedReleases(): SignedReleaseProposal[] {
  const now = getPastIso(2);
  return [
    {
      id: 'rel-uems-infinity-1',
      versionTag: 'v2026.12.18-global',
      targetModule: 'master-governance',
      changeSummary: 'Initial UEMS ∞ Global Super Governance, ABAC Policy Engine & Universal Approval Workflow baseline.',
      configDiff: { migration: '012_uems_global_super_governance.sql', conflictGuard: true, immutableAudit: true },
      stagingTestsPassed: true,
      securityScanPassed: true,
      rollbackVersionTag: 'v2026.12.17-phase1',
      status: 'deployed',
      submittedBy: 'National System Administrator',
      approvedBy: 'National System Administrator',
      signatureDigest: sha256Hex('rel-uems-infinity-1|v2026.12.18-global|deployed'),
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function buildDefaultAttendanceSensorConfigs(schoolsList: School[]): AttendanceSensorConfig[] {
  const now = new Date().toISOString();
  return schoolsList.map((sch, idx) => ({
    id: `uwb-cfg-${idx + 1}`,
    schoolId: sch.id,
    mode: 'automatic',
    enabled: true,
    sensor: {
      type: 'UWB',
      enabled: true,
      radiusMeters: 10,
      distanceUnit: 'meters',
    },
    verification: {
      requireRegisteredStudent: true,
      requireRegisteredDevice: true,
      requireAuthenticatedSensor: true,
      duplicatePrevention: true,
    },
    recording: {
      daily: true,
      weekly: true,
      monthly: true,
      annual: true,
      storeEntryTime: true,
      storeExitTime: true,
    },
    fallback: {
      enabled: true,
      methods: ['QR', 'TEACHER_ENTRY'],
    },
    updatedBy: 'National System Administrator',
    updatedAt: now,
  }));
}

export function buildDefaultSuperEcosystem(
  schoolsList: School[],
  studentsList: Student[],
): SuperEcosystemData {
  const s1 = schoolsList[0]?.id || 'sch-001';
  const s2 = schoolsList[1]?.id || s1;
  const s3 = schoolsList[2]?.id || s1;
  const today = new Date().toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const sampleStudent = studentsList.find((st) => st.schoolId === s1) || studentsList[0];

  return {
    libraryItems: [
      {
        id: 'lib-001',
        schoolId: s1,
        isbnOrCode: 'ET-MOE-PHY11',
        title: 'Grade 11 Physics — Mechanics & Electromagnetism (New Curriculum)',
        author: 'Ethiopian Ministry of Education',
        category: 'STEM Textbooks',
        language: 'en',
        mediaFormat: 'ebook',
        totalCopies: 40,
        availableCopies: 38,
        resourceUrl: 'https://moe.gov.et',
        addedBy: 'National System Administrator',
        createdAt: today,
      },
      {
        id: 'lib-002',
        schoolId: s1,
        isbnOrCode: 'ET-ORO-LIT10',
        title: 'Barnoota Afaan Oromoo Kutaa 10ffaa — Ogbarruu fi Seerluga',
        author: 'Biiroo Barnootaa Oromiyaa',
        category: 'Languages & Literature',
        language: 'om',
        mediaFormat: 'book',
        totalCopies: 25,
        availableCopies: 24,
        addedBy: 'National System Administrator',
        createdAt: today,
      },
      {
        id: 'lib-003',
        schoolId: s2,
        isbnOrCode: 'ET-AMH-HIS12',
        title: 'የኢትዮጵያ ታሪክ እና ቅርስ — ክፍል 12',
        author: 'Addis Ababa Education Bureau',
        category: 'History & Civics',
        language: 'am',
        mediaFormat: 'journal',
        totalCopies: 15,
        availableCopies: 15,
        addedBy: 'National System Administrator',
        createdAt: today,
      },
      {
        id: 'lib-004',
        schoolId: s3,
        isbnOrCode: 'ET-TIG-MTH09',
        title: 'ሒሳብ ክፍሊ 9 — መሰረታዊ ኣልጀብራን ጂኦሜትሪን',
        author: 'Regional Curriculum Team',
        category: 'STEM Textbooks',
        language: 'ti',
        mediaFormat: 'ebook',
        totalCopies: 30,
        availableCopies: 30,
        addedBy: 'National System Administrator',
        createdAt: today,
      },
    ],
    libraryLoans: [],
    marketplaceListings: [
      {
        id: 'mkt-001',
        schoolId: s1,
        sellerUserId: 'seed-seller-1',
        sellerName: 'Oromia EdTech Supply Coop',
        title: 'Solar-Powered Offline Classroom Tablet (64GB, Preloaded Curriculum)',
        category: 'devices',
        description: 'Rugged learning tablet with solar trickle charger for off-grid rural schools.',
        priceEtb: 11500,
        stockQty: 18,
        status: 'approved',
        approvedBy: 'National System Administrator',
        approvedAt: today,
        createdAt: today,
      },
      {
        id: 'mkt-002',
        schoolId: s2,
        sellerUserId: 'seed-seller-2',
        sellerName: 'Finfinnee Science Lab Supplies',
        title: 'Secondary School Physics & Chemistry Starter Lab Kit',
        category: 'lab_kits',
        description: 'Safe micro-scale lab apparatus aligned with Grades 9–12 national practical exams.',
        priceEtb: 6800,
        stockQty: 12,
        status: 'approved',
        approvedBy: 'National System Administrator',
        approvedAt: today,
        createdAt: today,
      },
      {
        id: 'mkt-003',
        schoolId: s1,
        sellerUserId: 'seed-seller-3',
        sellerName: 'Barsiisaa Digital Publishing',
        title: 'Afaan Oromoo & English STEM Revision Workbook Set',
        category: 'textbooks',
        description: 'Printed bilingual exam-preparation bundle with QR-linked audio explanations.',
        priceEtb: 450,
        stockQty: 100,
        status: 'pending_approval',
        createdAt: today,
      },
    ],
    marketplaceOrders: [],
    researchProjects: [
      {
        id: 'res-001',
        schoolId: s1,
        title: 'Low-Bandwidth Offline Synchronization for Rural Ethiopian Secondary Schools',
        abstract:
          'Field study evaluating delta-compressed attendance and grade queues over intermittent 2G/3G links across West Oromia.',
        authors: ['Barsiisaa Mitiku Mamo Nagari', 'Dr. Chaltu Tolosa'],
        discipline: 'Education Technology',
        academicYear: '2025/2026',
        citationsCount: 14,
        status: 'published',
        submittedBy: 'National System Administrator',
        reviewedBy: 'National Research Committee',
        reviewNote: 'Accepted with strong reproducible field benchmarks.',
        createdAt: today,
        publishedAt: today,
      },
      {
        id: 'res-002',
        schoolId: s2,
        title: 'Multilingual Formative Feedback in Afaan Oromoo, Amharic, and Tigrinya Classrooms',
        abstract:
          'Mixed-methods evaluation of mother-tongue AI-assisted study notes under mandatory teacher verification.',
        authors: ['Dr. Dawit Bekele', 'Amina Mohammed'],
        discipline: 'Pedagogy & Linguistics',
        academicYear: '2025/2026',
        citationsCount: 6,
        status: 'under_review',
        submittedBy: 'Academic Research Desk',
        createdAt: today,
      },
    ],
    careerOpportunities: [
      {
        id: 'car-001',
        schoolId: 'national',
        title: 'Junior Software Engineering Fellowship — National EdTech Core',
        organization: 'Ethiopian Digital Education Consortium',
        opportunityType: 'fellowship',
        region: 'Oromia / Addis Ababa',
        stipendEtb: 14000,
        deadline: nextYear,
        requirements: 'Strong TypeScript, SQL, or Flutter skills; TVET diploma or BSc student/graduate.',
        status: 'open',
        postedBy: 'National System Administrator',
        createdAt: today,
      },
      {
        id: 'car-002',
        schoolId: s1,
        title: 'Agri-Tech Sensor & Solar Maintenance Apprenticeship',
        organization: 'Wallaga Lixaa Technical Center',
        opportunityType: 'apprenticeship',
        region: 'Oromia',
        stipendEtb: 7500,
        deadline: nextMonth,
        requirements: 'Grade 10/12 completion or TVET Level 2 in Electronics/Electrical installation.',
        status: 'open',
        postedBy: 'National System Administrator',
        createdAt: today,
      },
    ],
    careerApplications: [],
    transportRoutes: [
      {
        id: 'trn-001',
        schoolId: s1,
        routeCode: 'BUS-WL-01',
        routeName: 'Nekemte Central — East Campus Loop',
        driverName: 'Ato Tadesse Gemechu',
        driverPhone: '+251-911-000-101',
        vehiclePlate: 'OR-3-44210',
        capacity: 42,
        morningDeparture: '06:50',
        eveningReturn: '16:15',
        stops: ['Chalelaki Square', 'Mekele Sefer', 'Main Hospital Junction', 'Campus Gate A'],
        status: 'active',
        createdAt: today,
      },
      {
        id: 'trn-002',
        schoolId: s2,
        routeCode: 'BUS-AA-02',
        routeName: 'Bole Medhanialem — Science Academy',
        driverName: 'Ato Yonas Abebe',
        driverPhone: '+251-911-000-202',
        vehiclePlate: 'AA-3-77891',
        capacity: 48,
        morningDeparture: '06:40',
        eveningReturn: '16:30',
        stops: ['Megenagna', 'Bole Brass', 'Edna Mall', 'Academy Main Gate'],
        status: 'active',
        createdAt: today,
      },
    ],
    transportBoardingLogs: sampleStudent
      ? [
          {
            id: 'tlog-001',
            schoolId: s1,
            routeId: 'trn-001',
            routeCode: 'BUS-WL-01',
            studentId: sampleStudent.id,
            studentName: sampleStudent.fullName,
            eventType: 'boarded',
            stopName: 'Chalelaki Square',
            parentNotified: true,
            recordedBy: 'Ato Tadesse Gemechu',
            recordedAt: new Date().toISOString(),
          },
        ]
      : [],
    innovationProposals: [
      {
        id: 'inv-001',
        schoolId: 'national',
        title: 'Solar LoRa Mesh Gateways for Rural Attendance Synchronization',
        category: 'connectivity',
        problemStatement: 'Remote kebele schools lose mobile data for days, delaying parent attendance alerts.',
        proposedSolution:
          'Install low-power solar LoRa relay nodes linking clusters of 3–5 rural schools to one district uplink.',
        submittedById: 'seed-user-1',
        submittedByName: 'Barsiisaa Mitiku Mamo Nagari',
        voterUserIds: ['seed-user-1', 'seed-user-2'],
        status: 'shortlisted',
        reviewNote: 'Promising low-cost connectivity pilot candidate.',
        reviewedBy: 'National Innovation Board',
        createdAt: today,
      },
      {
        id: 'inv-002',
        schoolId: s1,
        title: 'Voice-Guided Afaan Oromoo & Amharic Accessibility Mode for Visually Impaired Learners',
        category: 'accessibility',
        problemStatement: 'Dense tabular exam and library screens are difficult to navigate without speech cues.',
        proposedSolution:
          'Expand Web Speech API navigation, adjustable typography scaling, and high-contrast exam cards.',
        submittedById: 'seed-user-3',
        submittedByName: 'Chaltu Bekele',
        voterUserIds: ['seed-user-3'],
        status: 'piloting',
        createdAt: today,
      },
    ],
    campusGeofences: schoolsList.map((sch, idx) => ({
      schoolId: sch.id,
      campusName: sch.name,
      // Representative Ethiopian campus coordinates (Addis Ababa / Oromia / Regional hubs)
      latitude: Number((9.0192 + idx * 0.085).toFixed(6)),
      longitude: Number((38.7525 - idx * 0.14).toFixed(6)),
      radiusMeters: 250,
    })),
    gpsCheckins: [],
  };
}

export function buildDefaultGlobalNetwork(schoolsList: School[]): GlobalNetworkData {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const regions: GlobalNetworkData['regions'] = [
    {
      id: 'africa',
      displayName: 'Africa Region',
      primaryHub: 'Addis Ababa / Nairobi / Johannesburg (Target)',
      dataResidencyPolicy: 'Keep student & civil identity records inside sovereign national/regional clusters.',
      status: 'planned_external',
      crossRegionExchange: true,
      targetRtoMinutes: 30,
      targetRpoMinutes: 5,
      targetAvailabilityPct: 99.9,
      complianceFrameworks: ['AU Data Policy Framework', 'NDPR / POPIA / Ethiopian Proclamation'],
      runtimeHostNote: 'External regional cluster target (not yet provisioned in this single-container sandbox).',
      updatedAt: now,
    },
    {
      id: 'europe',
      displayName: 'Europe Region',
      primaryHub: 'europe-west1 (Sandbox Primary Node)',
      dataResidencyPolicy: 'Strict GDPR EU/EEA data residency and explicit lawful-basis consent controls.',
      status: 'active',
      crossRegionExchange: true,
      targetRtoMinutes: 15,
      targetRpoMinutes: 5,
      targetAvailabilityPct: 99.95,
      complianceFrameworks: ['GDPR', 'EU AI Act Risk Governance'],
      runtimeHostNote: 'Active single-node sandbox API host (multi-node HA requires external Kubernetes cluster).',
      updatedAt: now,
    },
    {
      id: 'asia',
      displayName: 'Asia Region',
      primaryHub: 'Singapore / Tokyo / Mumbai (Target)',
      dataResidencyPolicy: 'Regional tenant isolation with localized PDPA/DPDP retention rules.',
      status: 'planned_external',
      crossRegionExchange: true,
      targetRtoMinutes: 30,
      targetRpoMinutes: 5,
      targetAvailabilityPct: 99.9,
      complianceFrameworks: ['PDPA', 'DPDP Act'],
      runtimeHostNote: 'Declarative schema ready (external regional deployment pending).',
      updatedAt: now,
    },
    {
      id: 'north-america',
      displayName: 'North America Region',
      primaryHub: 'us-central1 / Montreal (Target)',
      dataResidencyPolicy: 'FERPA/COPPA-aligned minor protection and institutional data ownership.',
      status: 'planned_external',
      crossRegionExchange: true,
      targetRtoMinutes: 20,
      targetRpoMinutes: 5,
      targetAvailabilityPct: 99.95,
      complianceFrameworks: ['FERPA', 'COPPA', 'PIPEDA'],
      runtimeHostNote: 'Declarative schema ready (external regional deployment pending).',
      updatedAt: now,
    },
    {
      id: 'south-america',
      displayName: 'South America Region',
      primaryHub: 'Sao Paulo (Target)',
      dataResidencyPolicy: 'LGPD-aligned consent registry and minor safeguarding.',
      status: 'planned_external',
      crossRegionExchange: true,
      targetRtoMinutes: 30,
      targetRpoMinutes: 10,
      targetAvailabilityPct: 99.9,
      complianceFrameworks: ['LGPD'],
      runtimeHostNote: 'Declarative schema ready (external regional deployment pending).',
      updatedAt: now,
    },
    {
      id: 'middle-east',
      displayName: 'Middle East Region',
      primaryHub: 'Doha / Riyadh / Abu Dhabi (Target)',
      dataResidencyPolicy: 'Strict sovereign in-region educational archive residency.',
      status: 'planned_external',
      crossRegionExchange: false,
      targetRtoMinutes: 30,
      targetRpoMinutes: 5,
      targetAvailabilityPct: 99.9,
      complianceFrameworks: ['Regional PDPL'],
      runtimeHostNote: 'Declarative schema ready (cross-region exchange disabled by default for residency).',
      updatedAt: now,
    },
    {
      id: 'oceania',
      displayName: 'Oceania Region',
      primaryHub: 'Sydney / Auckland (Target)',
      dataResidencyPolicy: 'Privacy Act compliance with explicit cross-border exchange logging.',
      status: 'planned_external',
      crossRegionExchange: true,
      targetRtoMinutes: 30,
      targetRpoMinutes: 5,
      targetAvailabilityPct: 99.9,
      complianceFrameworks: ['Australian Privacy Act', 'NZ Privacy Act'],
      runtimeHostNote: 'Declarative schema ready (external regional deployment pending).',
      updatedAt: now,
    },
  ];

  const mappedLocal: GlobalNetworkData['institutions'] = schoolsList.map((sch) => ({
    id: `ginst-${sch.id}`,
    institutionCode: sch.schoolCode,
    name: sch.name,
    institutionType: sch.institutionTier === 'university' ? 'university' : sch.institutionTier === 'college' ? 'college' : sch.institutionTier === 'tvet' ? 'tvet' : 'school',
    countryCode: 'ET',
    countryName: 'Ethiopia',
    regionId: 'africa' as GlobalRegionId,
    city: sch.city || sch.woreda || 'Addis Ababa',
    dataResidencyRegion: 'africa' as GlobalRegionId,
    accreditationRef: `ET-MOE-${sch.schoolCode}`,
    verificationStatus: 'verified',
    isPartnerDirectory: false,
    verifiedBy: 'National System Administrator',
    verifiedAt: today,
    createdBy: 'UEMS Core Sync',
    createdAt: today,
  }));

  const partnerDirectory: GlobalNetworkData['institutions'] = [
    {
      id: 'ginst-partner-ke',
      institutionCode: 'KE-UON-001',
      name: 'University of Nairobi (Directory Partner)',
      institutionType: 'university',
      countryCode: 'KE',
      countryName: 'Kenya',
      regionId: 'africa',
      city: 'Nairobi',
      dataResidencyRegion: 'africa',
      accreditationRef: 'CUE-KE-REF',
      websiteUrl: 'https://www.uonbi.ac.ke',
      verificationStatus: 'verified',
      isPartnerDirectory: true,
      verifiedBy: 'Global Directory Seed',
      verifiedAt: today,
      createdBy: 'UEMS ∞ Global',
      createdAt: today,
    },
    {
      id: 'ginst-partner-de',
      institutionCode: 'DE-TUM-001',
      name: 'Technical University of Munich (Directory Partner)',
      institutionType: 'university',
      countryCode: 'DE',
      countryName: 'Germany',
      regionId: 'europe',
      city: 'Munich',
      dataResidencyRegion: 'europe',
      websiteUrl: 'https://www.tum.de',
      verificationStatus: 'verified',
      isPartnerDirectory: true,
      verifiedBy: 'Global Directory Seed',
      verifiedAt: today,
      createdBy: 'UEMS ∞ Global',
      createdAt: today,
    },
    {
      id: 'ginst-partner-kr',
      institutionCode: 'KR-SNU-001',
      name: 'Seoul National University (Directory Partner)',
      institutionType: 'university',
      countryCode: 'KR',
      countryName: 'South Korea',
      regionId: 'asia',
      city: 'Seoul',
      dataResidencyRegion: 'asia',
      websiteUrl: 'https://en.snu.ac.kr',
      verificationStatus: 'verified',
      isPartnerDirectory: true,
      verifiedBy: 'Global Directory Seed',
      verifiedAt: today,
      createdBy: 'UEMS ∞ Global',
      createdAt: today,
    },
    {
      id: 'ginst-partner-us',
      institutionCode: 'US-MIT-OCW',
      name: 'MIT OpenCourseWare Hub (Open Directory)',
      institutionType: 'research_center',
      countryCode: 'US',
      countryName: 'United States',
      regionId: 'north-america',
      city: 'Cambridge',
      dataResidencyRegion: 'north-america',
      websiteUrl: 'https://ocw.mit.edu',
      verificationStatus: 'verified',
      isPartnerDirectory: true,
      verifiedBy: 'Global Directory Seed',
      verifiedAt: today,
      createdBy: 'UEMS ∞ Global',
      createdAt: today,
    },
    {
      id: 'ginst-partner-br',
      institutionCode: 'BR-USP-001',
      name: 'University of Sao Paulo (Directory Partner)',
      institutionType: 'university',
      countryCode: 'BR',
      countryName: 'Brazil',
      regionId: 'south-america',
      city: 'Sao Paulo',
      dataResidencyRegion: 'south-america',
      websiteUrl: 'https://www5.usp.br',
      verificationStatus: 'verified',
      isPartnerDirectory: true,
      verifiedBy: 'Global Directory Seed',
      verifiedAt: today,
      createdBy: 'UEMS ∞ Global',
      createdAt: today,
    },
    {
      id: 'ginst-partner-au',
      institutionCode: 'AU-MEL-001',
      name: 'University of Melbourne (Directory Partner)',
      institutionType: 'university',
      countryCode: 'AU',
      countryName: 'Australia',
      regionId: 'oceania',
      city: 'Melbourne',
      dataResidencyRegion: 'oceania',
      websiteUrl: 'https://www.unimelb.edu.au',
      verificationStatus: 'verified',
      isPartnerDirectory: true,
      verifiedBy: 'Global Directory Seed',
      verifiedAt: today,
      createdBy: 'UEMS ∞ Global',
      createdAt: today,
    },
  ];

  return {
    regions,
    institutions: [...mappedLocal, ...partnerDirectory],
    verifiableCredentials: [],
    webhooks: [],
    privacyConsents: [],
    retentionRequests: [],
  };
}

let cachedDb: PersistedDatabase | null = null;

export function readDb(): PersistedDatabase {
  if (cachedDb) {
    return cachedDb;
  }
  const defaults = createInitialSeed();
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
      const defaultSchoolId = defaults.schools[0].id;

      const migratedStudents: Student[] = (parsed.students || defaults.students).map((s, idx) => ({
        ...s,
        studentUuid: s.studentUuid || crypto.randomUUID(),
        schoolId: s.schoolId || defaultSchoolId,
        academicYear: s.academicYear || '2026/2027',
        parentUserId: s.parentUserId || (idx === 0 || idx === 2 ? 'parent-tadesse' : `parent-${s.id}`),
        identityType: s.identityType || 'temporary_edu_id',
        temporaryEduId: s.temporaryEduId || (!s.nationalIdMasked ? `TMP-ORM-2026-${100 + idx}` : undefined),
        educationHistory: s.educationHistory || [],
      }));

      const existingIdentityMap = new Map(
        (parsed.nationalIdentities || []).map((idRec) => [idRec.studentUuid, idRec]),
      );
      const migratedIdentities: NationalIdentityRecord[] = migratedStudents.map((s) => {
        const existing = existingIdentityMap.get(s.studentUuid);
        if (existing) return existing;
        return {
          studentUuid: s.studentUuid,
          studentId: s.id,
          identityType: s.identityType || 'temporary_edu_id',
          nationalIdMasked: s.nationalIdMasked,
          temporaryEduId: s.temporaryEduId,
          nidVerificationStatus:
            s.identityType === 'national_id' ? 'pending_authorized_gateway' : 'temporary_exempt',
          consentRecorded: true,
          guardianConsentRef: `REG-${s.studentCode}`,
          createdAt: s.enrollmentDate,
          updatedAt: getTodayIso(),
        };
      });

      cachedDb = {
        ...defaults,
        ...parsed,
        institutionName: 'ETHIOPIA SMART NATION X (ESN-X)',
        banks: ETHIOPIAN_BANKS,
        appLinkConfig: parsed.appLinkConfig?.url ? parsed.appLinkConfig : defaults.appLinkConfig,
        customLanguages: parsed.customLanguages || defaults.customLanguages,
        translationOverrides: parsed.translationOverrides || defaults.translationOverrides,
        callxMessages: parsed.callxMessages?.length ? parsed.callxMessages : defaults.callxMessages,
        callxCalls: parsed.callxCalls?.length ? parsed.callxCalls : defaults.callxCalls,
        callxGroups: parsed.callxGroups?.length ? parsed.callxGroups : defaults.callxGroups,
        callxSafety: parsed.callxSafety || [],
        telecomGateway: parsed.telecomGateway || defaults.telecomGateway,
        moduleFlags: parsed.moduleFlags?.length ? parsed.moduleFlags : defaults.moduleFlags,
        infrastructureCosts: parsed.infrastructureCosts?.length
          ? parsed.infrastructureCosts
          : defaults.infrastructureCosts,
        internationalUniversities: parsed.internationalUniversities?.length
          ? parsed.internationalUniversities
          : defaults.internationalUniversities,
        passportPortfolios: parsed.passportPortfolios?.length
          ? parsed.passportPortfolios
          : defaults.passportPortfolios,
        passportShareConsents: parsed.passportShareConsents || [],
        consentRecords: parsed.consentRecords || [],
        faydaDemoLogs: parsed.faydaDemoLogs || [],
        serverErrorLogs: parsed.serverErrorLogs || [],
        esnxServices: parsed.esnxServices?.length ? parsed.esnxServices : defaults.esnxServices,
        esnxServiceRequests: parsed.esnxServiceRequests?.length
          ? parsed.esnxServiceRequests
          : defaults.esnxServiceRequests,
        agriPrices: parsed.agriPrices?.length ? parsed.agriPrices : defaults.agriPrices,
        agriAdvisories: parsed.agriAdvisories?.length ? parsed.agriAdvisories : defaults.agriAdvisories,
        employmentOpportunities: parsed.employmentOpportunities?.length
          ? parsed.employmentOpportunities
          : defaults.employmentOpportunities,
        employmentApplications: parsed.employmentApplications?.length
          ? parsed.employmentApplications
          : defaults.employmentApplications,
        userProfiles: Array.isArray(parsed.userProfiles) ? parsed.userProfiles : defaults.userProfiles,
        skillsPassports: parsed.skillsPassports?.length
          ? parsed.skillsPassports
          : defaults.skillsPassports,
        innovationListings: parsed.innovationListings?.length
          ? parsed.innovationListings
          : defaults.innovationListings,
        publicProjects: parsed.publicProjects?.length ? parsed.publicProjects : defaults.publicProjects,
        waterReports: parsed.waterReports?.length ? parsed.waterReports : defaults.waterReports,
        citizenFeedback: parsed.citizenFeedback?.length
          ? parsed.citizenFeedback
          : defaults.citizenFeedback,
        localProducts: parsed.localProducts?.length ? parsed.localProducts : defaults.localProducts,
        tourismSites: parsed.tourismSites?.length ? parsed.tourismSites : defaults.tourismSites,
        schools: [
          ...(parsed.schools?.length ? parsed.schools : defaults.schools).map((sch) => ({
            ...sch,
            institutionTier: sch.institutionTier || 'secondary',
          })),
          ...defaults.schools.filter(
            (defSch) => !(parsed.schools || []).some((s) => s.id === defSch.id),
          ),
        ],
        paymentSettings: parsed.paymentSettings || defaults.paymentSettings,
        registrationPayments: parsed.registrationPayments?.length
          ? parsed.registrationPayments
          : defaults.registrationPayments,
        biometricDevices: parsed.biometricDevices?.length
          ? [
              ...parsed.biometricDevices,
              ...defaults.biometricDevices.filter(
                (defDev) => !parsed.biometricDevices!.some((d) => d.id === defDev.id),
              ),
            ]
          : defaults.biometricDevices,
        biometricConsents: parsed.biometricConsents?.length
          ? parsed.biometricConsents
          : defaults.biometricConsents,
        studentBiometrics: parsed.studentBiometrics?.length
          ? parsed.studentBiometrics
          : defaults.studentBiometrics,
        biometricEventLogs: parsed.biometricEventLogs || [],
        personCredentials: parsed.personCredentials || [],
        mfaCredential: parsed.mfaCredential || null,
        nationalIdentities: migratedIdentities,
        transfers: parsed.transfers?.length ? parsed.transfers : defaults.transfers,
        academicYears: parsed.academicYears?.length ? parsed.academicYears : defaults.academicYears,
        semesters: parsed.semesters?.length ? parsed.semesters : defaults.semesters,
        sections: parsed.sections?.length ? parsed.sections : defaults.sections,
        teacherAssignments: parsed.teacherAssignments?.length
          ? parsed.teacherAssignments
          : defaults.teacherAssignments,
        examinations: parsed.examinations?.length ? parsed.examinations : defaults.examinations,
        examinationAttempts: Array.isArray(parsed.examinationAttempts)
          ? parsed.examinationAttempts
          : defaults.examinationAttempts,
        certificates: parsed.certificates?.length ? parsed.certificates : defaults.certificates,
        scholarshipPrograms: parsed.scholarshipPrograms?.length
          ? parsed.scholarshipPrograms
          : defaults.scholarshipPrograms,
        scholarshipApplications: parsed.scholarshipApplications?.length
          ? parsed.scholarshipApplications
          : defaults.scholarshipApplications,
        aiLogs: parsed.aiLogs || [],
        syncLogs: parsed.syncLogs || [],
        userAccounts: Array.isArray(parsed.userAccounts) ? parsed.userAccounts : defaults.userAccounts,
        revokedTokens: parsed.revokedTokens || [],
        refreshTokens: parsed.refreshTokens || [],
        subjects: parsed.subjects?.length ? parsed.subjects : defaults.subjects,
        marks: (parsed.marks?.length ? parsed.marks : defaults.marks).map((m) => ({
          ...m,
          schoolId: m.schoolId || defaultSchoolId,
          submissionStatus: m.submissionStatus || 'approved',
        })),
        behaviourNotes: (parsed.behaviourNotes || defaults.behaviourNotes).map((b) => ({
          ...b,
          schoolId: b.schoolId || defaultSchoolId,
          reviewStatus: b.reviewStatus || 'approved',
        })),
        documentApprovals: (parsed.documentApprovals || defaults.documentApprovals).map((a) => ({
          ...a,
          schoolId: a.schoolId || defaultSchoolId,
        })),
        invoices: (parsed.invoices || defaults.invoices).map((i) => ({
          ...i,
          schoolId: i.schoolId || defaultSchoolId,
        })),
        financeTransactions: (parsed.financeTransactions || defaults.financeTransactions).map((t) => ({
          ...t,
          schoolId: t.schoolId || defaultSchoolId,
        })),
        courses: (parsed.courses || defaults.courses).map((c) => ({
          ...c,
          schoolId: c.schoolId || defaultSchoolId,
        })),
        learningResources: parsed.learningResources || defaults.learningResources,
        assignments: parsed.assignments || defaults.assignments,
        attendance: (parsed.attendance || defaults.attendance).map((a) => ({
          ...a,
          schoolId: a.schoolId || defaultSchoolId,
          method: a.method || 'manual',
        })),
        notices: (parsed.notices || defaults.notices).map((n) => ({
          ...n,
          schoolId: n.schoolId || defaultSchoolId,
        })),
        notifications: (parsed.notifications || defaults.notifications).map((n) => ({
          ...n,
          schoolId: n.schoolId || defaultSchoolId,
        })),
        auditLogs: parsed.auditLogs || defaults.auditLogs,
        idCards: parsed.idCards?.length ? parsed.idCards : defaults.idCards,
        assessmentConfigs: parsed.assessmentConfigs?.length ? parsed.assessmentConfigs : defaults.assessmentConfigs,
        gradingRules: parsed.gradingRules?.length ? parsed.gradingRules : defaults.gradingRules,
        adminHierarchy: parsed.adminHierarchy?.length ? parsed.adminHierarchy : defaults.adminHierarchy,
        adminCreationRequests: parsed.adminCreationRequests || defaults.adminCreationRequests,
        hierarchicalComments: parsed.hierarchicalComments?.length
          ? parsed.hierarchicalComments
          : defaults.hierarchicalComments,
        centralCommentArchive: parsed.centralCommentArchive?.length
          ? parsed.centralCommentArchive
          : defaults.centralCommentArchive,
        outboxEvents: parsed.outboxEvents?.length ? parsed.outboxEvents : defaults.outboxEvents,
        moduleGovernance: parsed.moduleGovernance?.length ? parsed.moduleGovernance : defaults.moduleGovernance,
        moduleAssignments: parsed.moduleAssignments?.length ? parsed.moduleAssignments : defaults.moduleAssignments,
        supportTickets: parsed.supportTickets?.length ? parsed.supportTickets : defaults.supportTickets,
        markChangeHistory: parsed.markChangeHistory?.length ? parsed.markChangeHistory : defaults.markChangeHistory,
        identityFraudIncidents: parsed.identityFraudIncidents || defaults.identityFraudIncidents,
        systemTestingState: parsed.systemTestingState?.sandboxDemoAccounts
          ? parsed.systemTestingState
          : defaults.systemTestingState,
        fayidaKoo: parsed.fayidaKoo?.posts ? parsed.fayidaKoo : defaults.fayidaKoo,
        identityAppeals: parsed.identityAppeals || defaults.identityAppeals,
        bleCalibrations: parsed.bleCalibrations?.length ? parsed.bleCalibrations : defaults.bleCalibrations,
        studentBleTokens: parsed.studentBleTokens?.length ? parsed.studentBleTokens : defaults.studentBleTokens,
        smartAttendanceSessions: parsed.smartAttendanceSessions || [],
        smartAttendanceEntries: parsed.smartAttendanceEntries || [],
        attendanceAudioAlerts: parsed.attendanceAudioAlerts || [],
        territorialUnits: parsed.territorialUnits?.length
          ? parsed.territorialUnits
          : defaults.territorialUnits,
        nationalInstitutions: parsed.nationalInstitutions?.length
          ? parsed.nationalInstitutions
          : defaults.nationalInstitutions,
        universalEmployees: parsed.universalEmployees?.length
          ? parsed.universalEmployees
          : defaults.universalEmployees,
        employeeMovements: parsed.employeeMovements || [],
        employeeActivities: parsed.employeeActivities || [],
        smartScoreBoxes: parsed.smartScoreBoxes?.length
          ? parsed.smartScoreBoxes
          : defaults.smartScoreBoxes,
        infinityApprovals: parsed.infinityApprovals || [],
        globalTenants: parsed.globalTenants?.length ? parsed.globalTenants : defaults.globalTenants,
        globalCustomRoles: parsed.globalCustomRoles?.length
          ? parsed.globalCustomRoles
          : defaults.globalCustomRoles,
        dynamicPermissionGrants: parsed.dynamicPermissionGrants || [],
        emergencyAccessLogs: parsed.emergencyAccessLogs || [],
        approvalWorkflowConfigs: parsed.approvalWorkflowConfigs?.length
          ? parsed.approvalWorkflowConfigs
          : defaults.approvalWorkflowConfigs,
        universalApprovalRequests: parsed.universalApprovalRequests || [],
        frontendErrorReports: parsed.frontendErrorReports || [],
        signedReleaseProposals: parsed.signedReleaseProposals?.length
          ? parsed.signedReleaseProposals
          : defaults.signedReleaseProposals,
        backupSnapshots: parsed.backupSnapshots || [],
        attendanceSensorConfigs: parsed.attendanceSensorConfigs?.length
          ? parsed.attendanceSensorConfigs.map((cfg) =>
              cfg.updatedBy === 'National System Administrator' && cfg.sensor?.radiusMeters === 5
                ? { ...cfg, sensor: { ...cfg.sensor, radiusMeters: 10 } }
                : cfg,
            )
          : defaults.attendanceSensorConfigs,
        attendanceSensorEvents: parsed.attendanceSensorEvents || [],
        superEcosystem: (() => {
          const fallback = defaults.superEcosystem || buildDefaultSuperEcosystem(
            parsed.schools || defaults.schools,
            migratedStudents,
          );
          const cur = parsed.superEcosystem;
          if (!cur) return fallback;
          return {
            libraryItems: cur.libraryItems?.length ? cur.libraryItems : fallback.libraryItems,
            libraryLoans: cur.libraryLoans || [],
            marketplaceListings: cur.marketplaceListings?.length
              ? cur.marketplaceListings
              : fallback.marketplaceListings,
            marketplaceOrders: cur.marketplaceOrders || [],
            researchProjects: cur.researchProjects?.length
              ? cur.researchProjects
              : fallback.researchProjects,
            careerOpportunities: cur.careerOpportunities?.length
              ? cur.careerOpportunities
              : fallback.careerOpportunities,
            careerApplications: cur.careerApplications || [],
            transportRoutes: cur.transportRoutes?.length
              ? cur.transportRoutes
              : fallback.transportRoutes,
            transportBoardingLogs: cur.transportBoardingLogs || [],
            innovationProposals: cur.innovationProposals?.length
              ? cur.innovationProposals
              : fallback.innovationProposals,
            campusGeofences: cur.campusGeofences?.length
              ? cur.campusGeofences
              : fallback.campusGeofences,
            gpsCheckins: cur.gpsCheckins || [],
          };
        })(),
        globalNetwork: (() => {
          const fallback = defaults.globalNetwork || buildDefaultGlobalNetwork(parsed.schools || defaults.schools);
          const cur = parsed.globalNetwork;
          if (!cur) return fallback;
          return {
            regions: cur.regions?.length ? cur.regions : fallback.regions,
            institutions: cur.institutions?.length ? cur.institutions : fallback.institutions,
            verifiableCredentials: cur.verifiableCredentials || [],
            webhooks: cur.webhooks || [],
            privacyConsents: cur.privacyConsents || [],
            retentionRequests: cur.retentionRequests || [],
          };
        })(),
        enterprise: (() => {
          const fallback = defaults.enterprise || buildDefaultEnterpriseData(parsed.schools || defaults.schools);
          const cur = parsed.enterprise;
          if (!cur) return fallback;
          return {
            institutionAdmins: cur.institutionAdmins?.length ? cur.institutionAdmins : fallback.institutionAdmins,
            profileMenuPermissions: cur.profileMenuPermissions?.length ? cur.profileMenuPermissions : fallback.profileMenuPermissions,
            institutionalPolicies: cur.institutionalPolicies?.length ? cur.institutionalPolicies : fallback.institutionalPolicies,
            securityIncidents: cur.securityIncidents || [],
            backups: cur.backups || [],
            documents: cur.documents || [],
            identityInvestigations: cur.identityInvestigations || [],
            developerMembers: cur.developerMembers?.length ? cur.developerMembers : fallback.developerMembers,
            developerFeatures: cur.developerFeatures?.length ? cur.developerFeatures : fallback.developerFeatures,
          };
        })(),
        studentBehaviourSuite: (() => {
          const fallback =
            defaults.studentBehaviourSuite ||
            buildDefaultStudentBehaviourSuite(parsed.schools || defaults.schools, migratedStudents);
          const cur = parsed.studentBehaviourSuite;
          if (!cur) return fallback;
          return {
            config: {
              ...fallback.config,
              ...(cur.config || {}),
              directPublishEnabled:
                typeof cur.config?.directPublishEnabled === 'boolean'
                  ? cur.config.directPublishEnabled
                  : true,
              removalFeeEtb:
                Number.isFinite(Number(cur.config?.removalFeeEtb)) && Number(cur.config?.removalFeeEtb) >= 0
                  ? Number(cur.config?.removalFeeEtb)
                  : 1000,
              authorizedRecipientRoles:
                Array.isArray(cur.config?.authorizedRecipientRoles) && cur.config.authorizedRecipientRoles.length > 0
                  ? cur.config.authorizedRecipientRoles
                  : fallback.config.authorizedRecipientRoles,
            },
            categories: cur.categories?.length ? cur.categories : fallback.categories,
            records: cur.records || fallback.records,
            evidence: cur.evidence || [],
            reviews: cur.reviews || [],
            approvals: cur.approvals || [],
            disputes: cur.disputes || [],
            removalRequests: Array.isArray(cur.removalRequests) ? cur.removalRequests : [],
            templates: cur.templates?.length ? cur.templates : fallback.templates,
            certificates: cur.certificates || [],
            verifications: cur.verifications || [],
            auditLogs: cur.auditLogs || [],
          };
        })(),
        xbusiness: (() => {
          const fallback = defaults.xbusiness || buildDefaultXBusinessData();
          const cur = parsed.xbusiness;
          if (!cur) return fallback;
          return {
            ...fallback,
            ...cur,
            jobs: cur.jobs?.length ? cur.jobs : fallback.jobs,
            startupPlans: cur.startupPlans?.length ? cur.startupPlans : fallback.startupPlans,
            marketplaceListings: cur.marketplaceListings?.length ? cur.marketplaceListings : fallback.marketplaceListings,
            investments: cur.investments?.length ? cur.investments : fallback.investments,
            fundingPrograms: cur.fundingPrograms?.length ? cur.fundingPrograms : fallback.fundingPrograms,
            freelanceGigs: cur.freelanceGigs?.length ? cur.freelanceGigs : fallback.freelanceGigs,
            skillCourses: cur.skillCourses?.length ? cur.skillCourses : fallback.skillCourses,
            tradePartners: cur.tradePartners?.length ? cur.tradePartners : fallback.tradePartners,
            agriListings: cur.agriListings?.length ? cur.agriListings : fallback.agriListings,
            womenYouthPrograms: cur.womenYouthPrograms?.length ? cur.womenYouthPrograms : fallback.womenYouthPrograms,
          };
        })(),
        ethiopia2050: (() => {
          const fallback = defaults.ethiopia2050 || buildDefaultEthiopia2050Data();
          const cur = parsed.ethiopia2050;
          if (!cur) return fallback;
          return {
            ...fallback,
            ...cur,
            indicators: cur.indicators?.length ? cur.indicators : fallback.indicators,
            gaps: cur.gaps?.length ? cur.gaps : fallback.gaps,
            projects: cur.projects?.length ? cur.projects : fallback.projects,
            performanceDimensions: cur.performanceDimensions?.length
              ? cur.performanceDimensions
              : fallback.performanceDimensions,
            citizenFeedback: cur.citizenFeedback || [],
          };
        })(),
        studentProtectionState: (() => {
          const cur = parsed.studentProtectionState;
          if (!cur) {
            return {
              deletionRequests: [],
              auditEntries: [],
              encryptedBackups: [],
              autoBackupEnabled: true,
            };
          }
          return {
            deletionRequests: Array.isArray(cur.deletionRequests) ? cur.deletionRequests : [],
            auditEntries: Array.isArray(cur.auditEntries) ? cur.auditEntries : [],
            encryptedBackups: Array.isArray(cur.encryptedBackups) ? cur.encryptedBackups : [],
            autoBackupEnabled: typeof cur.autoBackupEnabled === 'boolean' ? cur.autoBackupEnabled : true,
            lastAutoBackupAt: cur.lastAutoBackupAt,
          };
        })(),
        students: migratedStudents.map((s) => ({
          ...s,
          protectedFieldsLocked: s.protectedFieldsLocked !== false,
          integrityHash: s.integrityHash || computeStudentIntegrityHash(s),
        })),
        teachers: (parsed.teachers || defaults.teachers).map((t) => ({
          ...t,
          schoolId: t.schoolId || defaultSchoolId,
        })),
        syncedClientIds: Array.isArray(parsed.syncedClientIds) ? parsed.syncedClientIds : [],
        idempotencyRecords: Array.isArray(parsed.idempotencyRecords) ? parsed.idempotencyRecords : [],
      };
      return cachedDb;
    }
  } catch (err) {
    // CRITICAL DATA SAFETY: Never silently overwrite an existing store file with fresh seed data.
    const backupFile = `${DB_FILE}.bak`;
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const corruptCopy = `${DB_FILE}.corrupt-${ts}.bak`;
    try {
      if (fs.existsSync(DB_FILE)) {
        fs.copyFileSync(DB_FILE, corruptCopy);
      }
    } catch {
      // Best-effort forensic copy of unreadable file
    }
    console.error(
      `CRITICAL: Failed to read UEMS store (${DB_FILE}). Preserved corrupt copy at ${corruptCopy}.`,
      err,
    );
    if (fs.existsSync(backupFile)) {
      try {
        const bakRaw = fs.readFileSync(backupFile, 'utf-8');
        const bakParsed = JSON.parse(bakRaw) as Partial<PersistedDatabase>;
        if (Array.isArray(bakParsed.students)) {
          const recovered: PersistedDatabase = {
            ...defaults,
            ...bakParsed,
            syncedClientIds: Array.isArray(bakParsed.syncedClientIds) ? bakParsed.syncedClientIds : [],
            idempotencyRecords: Array.isArray(bakParsed.idempotencyRecords) ? bakParsed.idempotencyRecords : [],
          };
          cachedDb = recovered;
          console.warn(`Recovered UEMS store from rolling backup ${backupFile} (${recovered.students.length} students).`);
          return cachedDb;
        }
      } catch (bakErr) {
        console.error(`Rolling backup recovery also failed (${backupFile}):`, bakErr);
      }
    }
    throw new Error(
      `Database store unreadable and no valid backup could be recovered. Existing file was preserved (${corruptCopy}) to prevent data loss.`,
    );
  }
  cachedDb = defaults;
  writeDb(cachedDb);
  return cachedDb;
}

export function nextUniqueStudentCode(students: Student[], year = new Date().getFullYear()): {
  seq: number;
  studentCode: string;
} {
  const existingCodes = new Set(students.map((s) => s.studentCode.toUpperCase()));
  let maxSeq = 1000;
  for (const s of students) {
    const match = s.studentCode.match(/(\d+)\s*$/);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  let seq = maxSeq + 1;
  let candidate = `UEMS-${year}-${seq}`;
  while (existingCodes.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `UEMS-${year}-${seq}`;
  }
  return { seq, studentCode: candidate };
}

let postgresAdapter: PostgresStateAdapter = defaultPostgresAdapter;
let postgresEnabled = false;
let postgresStartupError: string | null = null;
const postgresWriter = new SerializedPostgresWriter();

export function setPostgresAdapterForTests(adapter: PostgresStateAdapter | null, enabled = Boolean(adapter)): void {
  postgresAdapter = adapter || defaultPostgresAdapter;
  postgresEnabled = enabled;
  postgresStartupError = null;
}

function isPostgresActive(): boolean {
  return postgresEnabled || isPostgresConfigured();
}

export async function hydrateDbFromPostgresIfConfigured(): Promise<{
  storageMode: 'postgres' | 'file';
  studentCount: number;
  migratedFromFile?: boolean;
  warning?: string;
}> {
  if (!isPostgresActive()) {
    postgresEnabled = false;
    postgresStartupError = getPostgresConfigError();
    const localDb = readDb();
    return {
      storageMode: 'file',
      studentCount: localDb.students.length,
      ...(postgresStartupError ? { warning: postgresStartupError } : {}),
    };
  }

  try {
    await postgresAdapter.ensureTable();
    const remote = await postgresAdapter.loadState<Partial<PersistedDatabase>>();
    const defaults = createInitialSeed();

    if (remote && Array.isArray(remote.students)) {
      cachedDb = {
        ...defaults,
        ...remote,
        syncedClientIds: Array.isArray(remote.syncedClientIds) ? remote.syncedClientIds : [],
        idempotencyRecords: Array.isArray(remote.idempotencyRecords) ? remote.idempotencyRecords : [],
      };
      postgresEnabled = true;
      postgresStartupError = null;
      // Mirror cloud snapshot to local store safely for fast read recovery/backups
      try {
        writeLocalDbFile(cachedDb);
      } catch {
        // Read-only ephemeral filesystem should not block cloud PostgreSQL startup
      }
      return { storageMode: 'postgres', studentCount: cachedDb.students.length, migratedFromFile: false };
    }

    // First boot against an empty PostgreSQL app_state row: seed from existing local JSON store (if any) or defaults
    const localDb = readDb();
    await postgresWriter.enqueue(() => postgresAdapter.saveState(localDb));
    postgresEnabled = true;
    postgresStartupError = null;
    return {
      storageMode: 'postgres',
      studentCount: localDb.students.length,
      migratedFromFile: fs.existsSync(DB_FILE),
    };
  } catch (err) {
    if ((process.env.STRICT_POSTGRES_REQUIRED || '').toLowerCase() === 'true') {
      throw err;
    }
    const message = err instanceof Error ? err.message : 'Unable to connect to PostgreSQL';
    postgresEnabled = false;
    postgresStartupError = `PostgreSQL unavailable (${message}). Running in local JSON store mode.`;
    const localDb = readDb();
    return {
      storageMode: 'file',
      studentCount: localDb.students.length,
      warning: postgresStartupError,
    };
  }
}

export async function flushPendingPostgresWrites(): Promise<void> {
  await postgresWriter.flush();
}

export function getDatabasePersistenceStatus(): {
  storageMode: 'postgres' | 'file';
  postgresConfigured: boolean;
  pendingWrites: number;
  lastSyncAt: string | null;
  lastError: string | null;
} {
  const writerStatus = postgresWriter.getStatus();
  const configured = isPostgresActive();
  return {
    storageMode: postgresEnabled ? 'postgres' : 'file',
    postgresConfigured: configured,
    pendingWrites: writerStatus.pendingWrites,
    lastSyncAt: writerStatus.lastSyncAt,
    lastError: writerStatus.lastError || postgresStartupError,
  };
}

function writeLocalDbFile(nextDb: PersistedDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const serialized = JSON.stringify(nextDb, null, 2);
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  const backupFile = `${DB_FILE}.bak`;

  // Preserve previous valid store as a rolling backup before replacing it atomically.
  if (fs.existsSync(DB_FILE)) {
    try {
      const existingStat = fs.statSync(DB_FILE);
      if (existingStat.size > 2) {
        fs.copyFileSync(DB_FILE, backupFile);
      }
    } catch {
      // Do not block commit if backup copy cannot be updated right now
    }
  }

  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpFile, 'w');
    fs.writeFileSync(fd, serialized, 'utf-8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close error
      }
    }
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export function writeDb(nextDb: PersistedDatabase): void {
  writeLocalDbFile(nextDb);
  cachedDb = nextDb;

  if (postgresEnabled) {
    const snapshot = JSON.parse(JSON.stringify(nextDb)) as PersistedDatabase;
    void postgresWriter
      .enqueue(() => postgresAdapter.saveState(snapshot))
      .catch((err) => {
        console.error(
          'PostgreSQL async write-through failed (local store preserved):',
          err instanceof Error ? err.message : String(err),
        );
      });
  }
}

export function resetDbCacheForTests(): void {
  cachedDb = null;
}

export function toPublicWorkspace(db: PersistedDatabase): WorkspaceData {
  const {
    adminCredential: _adminSecret,
    mfaCredential: _mfaSecret,
    personCredentials: _personSecrets,
    userAccounts,
    revokedTokens: _revoked,
    refreshTokens: _refresh,
    biometricEventLogs: _logs,
    biometricDevices,
    nationalIdentities,
    studentBleTokens,
    studentBehaviourSuite: _privateBehaviourSuite,
    studentProtectionState: _privateProtectionState,
    prosperityState: _privateProsperityState,
    ...rest
  } = db;

  const publicDevices: BiometricDevice[] = biometricDevices.map(
    ({ tokenHash: _hash, ...safeDevice }) => safeDevice,
  );
  const publicIdentities: NationalIdentityProfile[] = nationalIdentities.map(
    ({ nationalIdEncrypted: _enc, nationalIdHmac: _hmac, ...safeId }) => safeId,
  );
  const publicBleTokens: PublicStudentBleToken[] = (studentBleTokens || []).map(
    ({ tokenSecretHash: _sec, ...safeTok }) => safeTok,
  );
  const publicUsers: PublicUserAccount[] = userAccounts.map(
    ({
      salt: _salt,
      hash: _hash,
      mfaSecretEncrypted: _mfa,
      resetTokenHash: _rt,
      resetTokenExpiresAt: _rte,
      parentUserId: _p,
      studentId: _s,
      ...safeUser
    }) => safeUser,
  );

  return {
    ...rest,
    integrations: getExternalIntegrationsStatus(),
    biometricDevices: publicDevices,
    nationalIdentities: publicIdentities,
    studentBleTokens: publicBleTokens,
    userAccounts: publicUsers,
    studentProtection: getStudentProtectionSummary(db),
  };
}

export function buildPublicPreviewWorkspace(): WorkspaceData {
  const preview = toPublicWorkspace(createInitialSeed());
  for (const [key, value] of Object.entries(preview)) {
    if (Array.isArray(value)) (preview as unknown as Record<string, unknown>)[key] = [];
  }
  preview.studentProtection = {
    totalRegistered: 0, activeCount: 0, archivedCount: 0,
    pendingDeletionRequests: 0, blockedAttemptsCount: 0,
    backupCount: 0, autoBackupEnabled: true,
  };
  return preview;
}

export function pushServerErrorLog(level: 'error' | 'warn', reqPath: string, code: string, message: string): void {
  try {
    const db = readDb();
    db.serverErrorLogs = [
      {
        id: makeId('err'),
        level,
        path: reqPath,
        code,
        message: message.slice(0, 260),
        timestamp: new Date().toISOString(),
      },
      ...(db.serverErrorLogs || []),
    ].slice(0, 50);
    writeDb(db);
  } catch {
    // Non-fatal ring buffer error
  }
}

export function appendCommentArchiveAndOutbox(
  db: PersistedDatabase,
  params: {
    commentUuid: string;
    threadRootUuid: string;
    actionType: CentralCommentArchiveEvent['actionType'];
    actorAdminUuid: string;
    actorCode: string;
    recipientChain: string[];
    payloadSnapshot: Record<string, unknown>;
    outboxEventType: string;
  },
): CentralCommentArchiveEvent {
  const archive = db.centralCommentArchive || [];
  const previousArchiveHash = archive.length > 0 ? archive[0].eventHash : '0'.repeat(64);
  const payloadSha256 = sha256Hex(JSON.stringify(params.payloadSnapshot));
  const eventHash = sha256Hex(
    `${previousArchiveHash}|${params.commentUuid}|${params.actionType}|${payloadSha256}`,
  );
  const now = new Date().toISOString();
  const archiveEvent: CentralCommentArchiveEvent = {
    archiveEventUuid: crypto.randomUUID(),
    commentUuid: params.commentUuid,
    threadRootUuid: params.threadRootUuid,
    actionType: params.actionType,
    actorAdminUuid: params.actorAdminUuid,
    actorCode: params.actorCode,
    recipientChain: params.recipientChain,
    payloadSnapshot: params.payloadSnapshot,
    payloadSha256,
    previousArchiveHash,
    eventHash,
    recordedAt: now,
  };
  db.centralCommentArchive = [archiveEvent, ...archive];

  const outbox = db.outboxEvents || [];
  const outboxEntry: OutboxEventRecord = {
    id: makeId('out'),
    eventType: params.outboxEventType,
    entityUuid: params.commentUuid,
    deliveryStatus: 'DELIVERED',
    attempts: 1,
    lastAttemptAt: now,
    createdAt: now,
  };
  db.outboxEvents = [outboxEntry, ...outbox];
  return archiveEvent;
}

