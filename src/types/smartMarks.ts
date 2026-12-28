export interface AssessmentWeights {
  assignmentMax: number;
  classworkMax: number;
  quizMax: number;
  midExamMax: number;
  finalExamMax: number;
}

export const DEFAULT_ASSESSMENT_WEIGHTS: AssessmentWeights = {
  assignmentMax: 10,
  classworkMax: 10,
  quizMax: 10,
  midExamMax: 20,
  finalExamMax: 50,
};

export interface SmartMarkRecord {
  id: string;
  studentId: string;
  studentUuid: string;
  studentCode: string;
  studentFullName: string;
  gender: 'Female' | 'Male';
  schoolId: string;
  academicYear: string;
  gradeLevel: string;
  section: string;
  semester: string;
  subjectId: string;
  subjectName: string;
  examType: string;
  teacherId?: string;
  teacherName?: string;
  assignment: number | null;
  classwork: number | null;
  quiz: number | null;
  midExam: number | null;
  finalExam: number | null;
  maxTotal: number;
  total: number;
  average: number;
  letterGrade: string;
  status: 'Pass' | 'Fail' | 'Incomplete' | 'Invalid';
  teacherComment?: string;
  conductGrade?: string;
  version: number;
  savedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SmartMarkRosterRow {
  no: number;
  studentId: string;
  studentUuid: string;
  studentCode: string;
  fullName: string;
  gender: 'Female' | 'Male';
  gradeLevel: string;
  section: string;
  schoolId: string;
  academicYear: string;
  photoDataUrl?: string;
  markId?: string;
  assignment: number | null;
  classwork: number | null;
  quiz: number | null;
  midExam: number | null;
  finalExam: number | null;
  total: number | null;
  average: number | null;
  letterGrade: string;
  status: 'Pass' | 'Fail' | 'Incomplete';
  teacherComment?: string;
  conductGrade?: string;
  savedAt?: string;
  savedBy?: string;
}

export interface SmartMarkBulkSaveResponse {
  ok: boolean;
  confirmed: boolean;
  message: string;
  classLabel: string;
  subjectName: string;
  semester: string;
  academicYear: string;
  examType: string;
  savedCount: number;
  updatedCount: number;
  rejectedCount: number;
  rejected: Array<{ studentId: string; studentName?: string; reason: string }>;
  savedAt: string;
  savedBy: string;
  statusLabel: string;
  weights: AssessmentWeights;
  records: SmartMarkRecord[];
}

export interface LiveEcosystemStats {
  totalUsers: number;
  totalStudents: number;
  totalTeachers: number;
  totalSchools: number;
  totalUniversities: number;
  totalAdmins: number;
  activeUsers: number;
  pendingRegistrations: number;
  totalMarkRecords: number;
  totalCertificates: number;
  databaseStatus: {
    mode: string;
    healthy: boolean;
    postgresConfigured: boolean;
    connected: boolean;
    storePath?: string;
  };
  serviceStatus: 'healthy' | 'degraded';
  uptimeSeconds: number;
  memoryMb: number;
  recentActivities: Array<{
    id: string;
    action: string;
    actorName: string;
    entityType: string;
    details?: string;
    createdAt: string;
  }>;
  checkedAt: string;
}
