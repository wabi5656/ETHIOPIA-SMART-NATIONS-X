import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRightLeft,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Download,
  FileSpreadsheet,
  Fingerprint,
  Globe,
  GraduationCap,
  History,
  IdCard,
  Lock,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AuthState,
  EmployeeActivityEntry,
  EmployeeMovementRecord,
  InfinityApprovalRequest,
  IntelligenceInsight,
  ModuleKey,
  NationalInstitutionRecord,
  SmartScoreBoxEntry,
  SmartScoreIndicator,
  TerritorialUnit,
  UniversalEmployeeRecord,
  WorkspaceData,
} from '../../types/uems.ts';

interface UemsInfinityViewProps {
  auth: AuthState;
  token: string | null;
  workspace: WorkspaceData;
  initialTab?: 'overview' | 'employees' | 'smart-marks' | 'network';
  onNavigate: (mod: ModuleKey) => void;
  onRefresh: () => void;
  onRequireAuth: () => void;
}

interface AnalyticsOverviewPayload {
  summary: {
    totalEvaluated: number;
    incompleteCount: number;
    highestScore: number;
    lowestScore: number;
    classAverage: number;
    passCount: number;
    failCount: number;
    passRate: number;
  };
  subjectReports: Array<{
    subjectName: string;
    count: number;
    highest: number;
    lowest: number;
    average: number;
    passRate: number;
  }>;
  schoolComparisons: Array<{
    schoolId: string;
    schoolCode: string;
    schoolName: string;
    region: string;
    studentCount: number;
    averagePercent: number;
  }>;
  teacherReports: Array<{
    employeeId: string;
    fullName: string;
    department: string;
    institutionName: string;
    assignedClassCount: number;
    linkedStudentCount: number;
    accountStatus: string;
  }>;
}

interface DraftBoxState {
  assessment: string;
  quiz: string;
  med: string;
  final: string;
}

function computeEthiopianGradeLetter(pct: number, complete: boolean): string {
  if (!complete) return 'INC';
  if (pct >= 90) return 'A+';
  if (pct >= 85) return 'A';
  if (pct >= 75) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  return 'F';
}

function evaluateDraftBox(
  draft: DraftBoxState,
  locked: boolean,
): {
  indicator: SmartScoreIndicator;
  errors: string[];
  total: number;
  percentage: number;
  gradeLetter: string;
  resultStatus: 'Pass' | 'Fail' | 'Incomplete';
  assessmentVal: number | null;
  quizVal: number | null;
  medVal: number | null;
  finalVal: number | null;
} {
  const errors: string[] = [];

  const checkPart = (raw: string, label: string, max: number): { missing: boolean; val: number | null } => {
    const trimmed = raw.trim();
    if (!trimmed) return { missing: true, val: null };
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      errors.push(`${label} must be numeric`);
      return { missing: false, val: null };
    }
    if (num < 0 || num > max) {
      errors.push(`${label} must be between 0 and ${max}`);
      return { missing: false, val: Number(num.toFixed(2)) };
    }
    return { missing: false, val: Number(num.toFixed(2)) };
  };

  const a = checkPart(draft.assessment, 'Assessment', 20);
  const q = checkPart(draft.quiz, 'Quiz', 10);
  const m = checkPart(draft.med, 'MED', 30);
  const f = checkPart(draft.final, 'Final', 40);

  const complete = !a.missing && !q.missing && !m.missing && !f.missing && errors.length === 0;
  const total = Number(((a.val ?? 0) + (q.val ?? 0) + (m.val ?? 0) + (f.val ?? 0)).toFixed(2));
  const percentage = Number(total.toFixed(1));
  const gradeLetter = computeEthiopianGradeLetter(percentage, complete);
  const resultStatus: 'Pass' | 'Fail' | 'Incomplete' = !complete
    ? 'Incomplete'
    : percentage >= 50
      ? 'Pass'
      : 'Fail';

  let indicator: SmartScoreIndicator = 'green';
  if (errors.length > 0) {
    indicator = 'red';
  } else if (locked) {
    indicator = 'blue';
  } else if (!complete) {
    indicator = 'yellow';
  }

  return {
    indicator,
    errors,
    total,
    percentage,
    gradeLetter,
    resultStatus,
    assessmentVal: a.val,
    quizVal: q.val,
    medVal: m.val,
    finalVal: f.val,
  };
}

function buildDeterministicQrCells(seed: string): boolean[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const cells: boolean[] = [];
  for (let row = 0; row < 9; row += 1) {
    for (let col = 0; col < 9; col += 1) {
      const inTopLeft = row < 3 && col < 3;
      const inTopRight = row < 3 && col >= 6;
      const inBottomLeft = row >= 6 && col < 3;
      if (inTopLeft || inTopRight || inBottomLeft) {
        const edge =
          row === 0 ||
          row === 2 ||
          row === 6 ||
          row === 8 ||
          col === 0 ||
          col === 2 ||
          col === 6 ||
          col === 8 ||
          (row === 1 && col === 1) ||
          (row === 1 && col === 7) ||
          (row === 7 && col === 1);
        cells.push(edge);
      } else {
        h ^= (row * 13 + col * 7 + 31) & 0xff;
        h = Math.imul(h, 16777619);
        cells.push((h & 1) === 1);
      }
    }
  }
  return cells;
}

export const UemsInfinityView: React.FC<UemsInfinityViewProps> = ({
  auth,
  token,
  workspace,
  initialTab = 'overview',
  onNavigate,
  onRefresh,
  onRequireAuth,
}) => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'overview' | 'employees' | 'smart-marks' | 'network'>(initialTab);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [busy, setBusy] = useState(false);

  // Intelligence & Analytics state
  const [insights, setInsights] = useState<IntelligenceInsight[]>([]);
  const [advisoryNotice, setAdvisoryNotice] = useState<string>('');
  const [analytics, setAnalytics] = useState<AnalyticsOverviewPayload | null>(null);

  // Employee engine state
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    employee: UniversalEmployeeRecord;
    institution: NationalInstitutionRecord | null;
    linkedStudents: WorkspaceData['students'];
    movements: EmployeeMovementRecord[];
    activities: EmployeeActivityEntry[];
  } | null>(null);
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [empForm, setEmpForm] = useState({
    employeeId: '',
    employeeCode: '',
    fullName: '',
    gender: 'Male' as 'Male' | 'Female',
    positionTitle: 'Senior Subject Teacher',
    department: 'Mathematics & Natural Sciences',
    institutionCode: workspace.schools[0]?.schoolCode || 'ORM-FIN-001',
    institutionName: workspace.schools[0]?.name || 'Oromia Universal Academy',
    region: workspace.schools[0]?.region || 'Oromia',
    zone: workspace.schools[0]?.zone || 'Finfinne Special Zone',
    woreda: workspace.schools[0]?.woreda || 'Bole',
    schoolId: workspace.schools[0]?.id || 'sch-001',
    schoolName: workspace.schools[0]?.name || 'Oromia Universal Academy',
    phoneNumber: '+251 911 223 344',
    email: '',
    employmentStatus: 'active' as UniversalEmployeeRecord['employmentStatus'],
    registrationDate: new Date().toISOString().slice(0, 10),
    accountStatus: 'active' as UniversalEmployeeRecord['accountStatus'],
    assignedClasses: 'Grade 10-A, Grade 11-A',
    assignedSubjects: 'Mathematics',
  });
  const [movementTargetId, setMovementTargetId] = useState<string>('');
  const [movementForm, setMovementForm] = useState({
    movementType: 'promotion' as EmployeeMovementRecord['movementType'],
    newPosition: '',
    newDepartment: '',
    newInstitutionCode: '',
    effectiveDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  // Smart Marks state
  const [markSchoolFilter, setMarkSchoolFilter] = useState<string>(workspace.schools[0]?.id || 'sch-001');
  const [markGradeFilter, setMarkGradeFilter] = useState<string>('');
  const [markSectionFilter, setMarkSectionFilter] = useState<string>('');
  const [markSubjectFilter, setMarkSubjectFilter] = useState<string>(workspace.subjects[0]?.id || 'sub-001');
  const [draftBoxes, setDraftBoxes] = useState<Record<string, DraftBoxState>>({});
  const [correctionTarget, setCorrectionTarget] = useState<SmartScoreBoxEntry | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionReopen, setCorrectionReopen] = useState(false);

  // Territory & Institution registration state
  const [unitForm, setUnitForm] = useState({
    unitCode: '',
    unitName: '',
    level: 'zone' as TerritorialUnit['level'],
    parentUnitId: '',
  });
  const [instForm, setInstForm] = useState({
    institutionCode: '',
    institutionName: '',
    institutionLevel: 'school' as NationalInstitutionRecord['institutionLevel'],
    region: 'Oromia',
    zone: 'Finfinne Special Zone',
    woreda: 'Bole',
    ownershipType: 'government' as NationalInstitutionRecord['ownershipType'],
  });

  const territorialUnits = workspace.territorialUnits || [];
  const nationalInstitutions = workspace.nationalInstitutions || [];
  const universalEmployees = workspace.universalEmployees || [];
  const employeeMovements = workspace.employeeMovements || [];
  const employeeActivities = workspace.employeeActivities || [];
  const smartScoreBoxes = workspace.smartScoreBoxes || [];
  const approvals = workspace.infinityApprovals || [];
  const pendingApprovals = useMemo(() => approvals.filter((a) => a.status === 'pending'), [approvals]);

  const authHeaders = useMemo<Record<string, string>>(() => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const loadIntelligenceAndAnalytics = useCallback(async () => {
    if (!token) return;
    try {
      const [insRes, anaRes] = await Promise.all([
        fetch('/api/infinity/intelligence/insights', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/infinity/analytics/overview', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (insRes.ok) {
        const d = (await insRes.json()) as { insights?: IntelligenceInsight[]; advisoryNotice?: string };
        setInsights(d.insights || []);
        setAdvisoryNotice(d.advisoryNotice || '');
      }
      if (anaRes.ok) {
        const a = (await anaRes.json()) as AnalyticsOverviewPayload;
        setAnalytics(a);
      }
    } catch {
      // Ignore network hiccup when unauthenticated or offline
    }
  }, [token]);

  useEffect(() => {
    void loadIntelligenceAndAnalytics();
  }, [loadIntelligenceAndAnalytics, workspace.smartScoreBoxes, workspace.universalEmployees]);

  const filteredEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    return universalEmployees.filter((emp) => {
      if (!q) return true;
      return (
        emp.employeeId.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q) ||
        emp.fullName.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q) ||
        emp.institutionName.toLowerCase().includes(q)
      );
    });
  }, [universalEmployees, employeeSearch]);

  // Build visible student roster for Smart Mark Entry Boxes (merging saved boxes + enrolled students in the selected school/subject)
  const visibleScoreStudents = useMemo(() => {
    const existingByStudentId = new Map<string, SmartScoreBoxEntry>();
    for (const box of smartScoreBoxes) {
      if (markSchoolFilter && box.schoolId !== markSchoolFilter) continue;
      if (markSubjectFilter && box.subjectId !== markSubjectFilter) continue;
      if (markGradeFilter && box.gradeLevel !== markGradeFilter) continue;
      if (markSectionFilter && box.section !== markSectionFilter) continue;
      existingByStudentId.set(box.studentId, box);
    }

    const studentsInScope = workspace.students.filter((stu) => {
      if (markSchoolFilter && stu.schoolId !== markSchoolFilter) return false;
      if (markGradeFilter && stu.gradeLevel !== markGradeFilter) return false;
      if (markSectionFilter && stu.section !== markSectionFilter) return false;
      return true;
    });

    const subject = workspace.subjects.find((s) => s.id === markSubjectFilter) || workspace.subjects[0];
    return studentsInScope.map((stu) => {
      const existing = existingByStudentId.get(stu.id);
      if (existing) return existing;
      return {
        id: `draft-${stu.id}-${subject?.id || 'sub-001'}`,
        schoolId: stu.schoolId,
        studentId: stu.id,
        studentCode: stu.studentCode,
        studentName: stu.fullName,
        subjectId: subject?.id || 'sub-001',
        subjectName: subject?.name || 'Mathematics',
        gradeLevel: stu.gradeLevel,
        section: stu.section,
        academicYear: workspace.academicYear,
        term: workspace.currentTerm,
        assessmentScore: null,
        quizScore: null,
        medScore: null,
        finalScore: null,
        totalScore: 0,
        percentage: 0,
        gradeLetter: 'INC',
        resultStatus: 'Incomplete' as const,
        validationIndicator: 'yellow' as const,
        approvalState: 'draft' as const,
        locked: false,
        updatedBy: auth.userName,
        updatedAt: new Date().toISOString().slice(0, 10),
      } satisfies SmartScoreBoxEntry;
    });
  }, [
    smartScoreBoxes,
    workspace.students,
    workspace.subjects,
    workspace.academicYear,
    workspace.currentTerm,
    markSchoolFilter,
    markSubjectFilter,
    markGradeFilter,
    markSectionFilter,
    auth.userName,
  ]);

  const getDraftForEntry = (entry: SmartScoreBoxEntry): DraftBoxState => {
    const key = `${entry.studentId}:${entry.subjectId}`;
    if (draftBoxes[key]) return draftBoxes[key];
    return {
      assessment: entry.assessmentScore !== null ? String(entry.assessmentScore) : '',
      quiz: entry.quizScore !== null ? String(entry.quizScore) : '',
      med: entry.medScore !== null ? String(entry.medScore) : '',
      final: entry.finalScore !== null ? String(entry.finalScore) : '',
    };
  };

  const updateDraftField = (
    entry: SmartScoreBoxEntry,
    field: keyof DraftBoxState,
    rawVal: string,
  ) => {
    const key = `${entry.studentId}:${entry.subjectId}`;
    const current = getDraftForEntry(entry);
    // Preserve exact typed input without silently clamping or altering teacher marks
    setDraftBoxes((prev) => ({
      ...prev,
      [key]: {
        ...current,
        [field]: rawVal,
      },
    }));
  };

  const showSuccess = (msg: string) => {
    setErrorMessage('');
    setStatusMessage(msg);
  };

  const showError = (msg: string) => {
    setStatusMessage('');
    setErrorMessage(msg);
  };

  const handleLookupEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    if (!lookupCode.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/infinity/employees/lookup/${encodeURIComponent(lookupCode.trim())}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || 'Employee lookup failed.');
        setLookupResult(null);
      } else {
        setLookupResult(data);
        showSuccess(`Identified ${data.employee.fullName} · ${data.employee.institutionName} (${data.employee.department})`);
        onRefresh();
      }
    } catch {
      showError(t('common.networkError'));
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/infinity/employees', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(empForm),
      });
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || 'Failed to register universal employee.');
      } else {
        showSuccess(`Registered ${data.employee.fullName} (${data.employee.employeeId} / ${data.employee.employeeCode}).`);
        setEmpForm((prev) => ({
          ...prev,
          employeeId: '',
          employeeCode: '',
          fullName: '',
          email: '',
        }));
        onRefresh();
      }
    } catch {
      showError(t('common.networkError'));
    } finally {
      setBusy(false);
    }
  };

  const handleApproveEmployee = async (id: string) => {
    if (!token) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/infinity/employees/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) showError(data.error || 'Approval failed.');
      else {
        showSuccess(`Approved ${data.employee.fullName}.`);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    if (!movementTargetId) {
      showError('Select an employee for transfer or promotion.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/infinity/employees/${encodeURIComponent(movementTargetId)}/movements`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(movementForm),
      });
      const data = await res.json();
      if (!res.ok) showError(data.error || 'Could not record movement.');
      else {
        showSuccess(`Recorded ${data.movement.movementType} for ${data.employee.fullName}.`);
        setMovementForm({
          movementType: 'promotion',
          newPosition: '',
          newDepartment: '',
          newInstitutionCode: '',
          effectiveDate: new Date().toISOString().slice(0, 10),
          reason: '',
        });
        setMovementTargetId('');
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSmartScoreBoxes = async () => {
    if (!token) {
      onRequireAuth();
      return;
    }
    const unlockedEntries = visibleScoreStudents.filter((box) => !box.locked);
    if (unlockedEntries.length === 0) {
      showError('No editable score boxes found for this filter.');
      return;
    }

    // Check for red validation errors strictly before submitting; never alter user input
    const invalidStudents: string[] = [];
    const rows = unlockedEntries.map((box) => {
      const draft = getDraftForEntry(box);
      const evalResult = evaluateDraftBox(draft, box.locked);
      if (evalResult.indicator === 'red') {
        invalidStudents.push(`${box.studentName}: ${evalResult.errors.join(', ')}`);
      }
      return {
        studentId: box.studentId,
        assessmentScore: draft.assessment.trim() === '' ? null : Number(draft.assessment),
        quizScore: draft.quiz.trim() === '' ? null : Number(draft.quiz),
        medScore: draft.med.trim() === '' ? null : Number(draft.med),
        finalScore: draft.final.trim() === '' ? null : Number(draft.final),
      };
    });

    if (invalidStudents.length > 0) {
      showError(`Blocked save — invalid marks flagged in Red (no silent modification): ${invalidStudents[0]}`);
      return;
    }

    setBusy(true);
    try {
      const subjectId = markSubjectFilter || workspace.subjects[0]?.id || 'sub-001';
      const res = await fetch('/api/infinity/smart-marks/save-batch', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          subjectId,
          gradeLevel: markGradeFilter || unlockedEntries[0].gradeLevel,
          section: markSectionFilter || unlockedEntries[0].section,
          academicYear: workspace.academicYear,
          term: workspace.currentTerm,
          rows,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || 'Could not save score boxes.');
      } else {
        showSuccess(`Saved ${data.savedCount} smart score box(es) and synchronized with student academic records.`);
        setDraftBoxes({});
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleApproveAndLockBoxes = async () => {
    if (!token) {
      onRequireAuth();
      return;
    }
    const eligibleIds = visibleScoreStudents
      .filter((b) => !b.locked && !b.id.startsWith('draft-') && b.validationIndicator === 'green')
      .map((b) => b.id);
    if (eligibleIds.length === 0) {
      showError('Save complete (Green) score boxes first before approving & locking.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/infinity/smart-marks/approve', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ scoreBoxIds: eligibleIds }),
      });
      const data = await res.json();
      if (!res.ok) showError(data.error || 'Approval failed.');
      else {
        showSuccess(`Approved & locked ${data.approvedCount} complete student score box(es).`);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !correctionTarget) return;
    const draft = getDraftForEntry(correctionTarget);
    const evalRes = evaluateDraftBox(draft, false);
    if (evalRes.indicator === 'red') {
      showError(evalRes.errors.join('; '));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/infinity/smart-marks/${encodeURIComponent(correctionTarget.id)}/correct`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          assessmentScore: evalRes.assessmentVal,
          quizScore: evalRes.quizVal,
          medScore: evalRes.medVal,
          finalScore: evalRes.finalVal,
          reason: correctionReason,
          reopen: correctionReopen,
        }),
      });
      const data = await res.json();
      if (!res.ok) showError(data.error || 'Correction failed.');
      else {
        showSuccess(`Audited mark correction saved for ${data.smartScoreBox.studentName}.`);
        setCorrectionTarget(null);
        setCorrectionReason('');
        setCorrectionReopen(false);
        setDraftBoxes({});
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportSmartMarksCsv = () => {
    const header = [
      'Student Code',
      'Student Name',
      'Subject',
      'Grade',
      'Section',
      'Assessment (/20)',
      'Quiz (/10)',
      'MED (/30)',
      'Final (/40)',
      'Total (/100)',
      'Grade Letter',
      'Result',
      'Indicator',
      'Locked',
    ];
    const lines = visibleScoreStudents.map((b) => {
      const d = getDraftForEntry(b);
      const ev = evaluateDraftBox(d, b.locked);
      return [
        b.studentCode,
        `"${b.studentName.replace(/"/g, '""')}"`,
        `"${b.subjectName.replace(/"/g, '""')}"`,
        b.gradeLevel,
        b.section,
        ev.assessmentVal ?? '',
        ev.quizVal ?? '',
        ev.medVal ?? '',
        ev.finalVal ?? '',
        ev.total,
        ev.gradeLetter,
        ev.resultStatus,
        ev.indicator,
        b.locked ? 'LOCKED' : 'OPEN',
      ].join(',');
    });
    const csv = [header.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `uems-infinity-smart-marks-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleRegisterUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/infinity/territorial-units', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(unitForm),
      });
      const data = await res.json();
      if (!res.ok) showError(data.error || 'Could not register territorial unit.');
      else {
        showSuccess(`Territorial unit ${data.unit.unitName} (${data.unit.unitCode}) saved.`);
        setUnitForm({ unitCode: '', unitName: '', level: 'zone', parentUnitId: '' });
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/infinity/institutions', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(instForm),
      });
      const data = await res.json();
      if (!res.ok) showError(data.error || 'Could not register institution.');
      else {
        showSuccess(`Institution ${data.institution.institutionName} (${data.institution.institutionCode}) saved.`);
        setInstForm((prev) => ({ ...prev, institutionCode: '', institutionName: '' }));
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleApprovalDecision = async (id: string, decision: 'approved' | 'rejected') => {
    if (!token) {
      onRequireAuth();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/infinity/approvals/${encodeURIComponent(id)}/decision`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) showError(data.error || 'Approval decision failed.');
      else {
        showSuccess(`Request marked ${data.approval.status}.`);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const gradeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of workspace.students) set.add(s.gradeLevel);
    return Array.from(set);
  }, [workspace.students]);

  const sectionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of workspace.students) set.add(s.section);
    return Array.from(set).sort();
  }, [workspace.students]);

  return (
    <div className="space-y-6">
      {/* National Brand Command Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-1.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {t('infinity.brandBanner')}
            </p>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {t('infinity.title')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t('infinity.subtitle')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!auth.authenticated && (
              <button
                type="button"
                onClick={onRequireAuth}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-600"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{t('common.login')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onRefresh();
                void loadIntelligenceAndAnalytics();
              }}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t('common.refresh') || 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Connected UEMS Modules Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5 text-xs dark:border-slate-800">
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            {t('identitySmart.connectedModules')}:
          </span>
          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <GraduationCap className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>{t('identitySmart.navStudents')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('academic-records')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
            <span>{t('nav.academic-records')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('examinations')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
            <span>{t('nav.examinations')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('certificates')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <Award className="h-3.5 w-3.5 text-indigo-700 dark:text-indigo-400" />
            <span>{t('identitySmart.navCertificates')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('biometric')}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <Fingerprint className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>{t('identitySmart.navSmartBle')}</span>
          </button>
        </div>
      </section>

      {/* Primary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('infinity.kpiInstitutions')}</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {nationalInstitutions.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {territorialUnits.length} {t('infinity.territoryTitle')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('infinity.kpiEmployees')}</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {universalEmployees.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {employeeMovements.length} transfers & promotions
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('infinity.kpiSmartBoxes')}</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {smartScoreBoxes.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {analytics?.summary ? `${analytics.summary.classAverage}% avg · ${analytics.summary.passRate}% pass` : '20/10/30/40 scale'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('infinity.kpiApprovals')}</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {pendingApprovals.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {insights.length} intelligence advisories
          </p>
        </div>
      </div>

      {/* Status Banners */}
      {errorMessage && (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </span>
          <button type="button" onClick={() => setErrorMessage('')} className="text-xs font-medium underline">
            {t('common.close')}
          </button>
        </div>
      )}
      {statusMessage && (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </span>
          <button type="button" onClick={() => setStatusMessage('')} className="text-xs font-medium underline">
            {t('common.close')}
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {(
          [
            { key: 'overview', label: t('infinity.tabOverview'), icon: Cpu },
            { key: 'employees', label: t('infinity.tabEmployees'), icon: IdCard },
            { key: 'smart-marks', label: t('infinity.tabSmartMarks'), icon: ClipboardCheck },
            { key: 'network', label: t('infinity.tabNetwork'), icon: Globe },
          ] as const
        ).map(({ key, label, icon: Icon }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? 'bg-emerald-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & INTELLIGENCE */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t('infinity.intelligenceTitle')}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {advisoryNotice || t('infinity.intelligenceGuardrail')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadIntelligenceAndAnalytics()}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Scan Live Records</span>
              </button>
            </div>

            {!token ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                Sign in to inspect school-scoped intelligence advisories (duplicate candidates, missing marks, unusual score shifts, and attendance flags).
              </div>
            ) : insights.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                No anomalies or missing score boxes detected in current institutional scope.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {insights.map((ins) => (
                  <div key={ins.id} className="py-3 first:pt-1 last:pb-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ins.title}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold uppercase ${
                          ins.severity === 'high'
                            ? 'text-red-700 dark:text-red-400'
                            : ins.severity === 'warning'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {ins.category.replace(/_/g, ' ')} · {ins.severity}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{ins.detail}</p>
                    <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                      Recommendation: {ins.recommendation}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('infinity.approvalsTitle')}
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {pendingApprovals.length} pending
              </span>
            </div>
            {approvals.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No territorial, institutional, or employee approval requests pending.
              </p>
            ) : (
              <div className="space-y-2.5">
                {approvals.slice(0, 10).map((apr: InfinityApprovalRequest) => (
                  <div
                    key={apr.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {apr.entityLabel}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {apr.entityType} · Requested by {apr.requestedBy}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold uppercase ${
                          apr.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : apr.status === 'rejected'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {apr.status}
                      </span>
                    </div>
                    {apr.status === 'pending' && auth.role === 'national_admin' && (
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApprovalDecision(apr.id, 'approved')}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{t('infinity.approveBtn')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApprovalDecision(apr.id, 'rejected')}
                          className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-400"
                        >
                          <XCircle className="h-3 w-3" />
                          <span>{t('infinity.rejectBtn')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: UNIVERSAL EMPLOYEE IDENTITY ENGINE */}
      {activeTab === 'employees' && (
        <div className="space-y-6">
          {/* Instant Employee ID / Code Lookup & QR Identity Preview */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('infinity.employeeLookupTitle')}
            </h3>
            <form onSubmit={(e) => void handleLookupEmployee(e)} className="mt-3 flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[260px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  placeholder={t('infinity.employeeLookupPlaceholder')}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>{t('infinity.lookupBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const sample = universalEmployees[0]?.employeeId || 'EMP-ETH-1001';
                  setLookupCode(sample);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span>Try {universalEmployees[0]?.employeeId || 'EMP-ETH-1001'}</span>
              </button>
            </form>

            {lookupResult && (
              <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-12 dark:border-slate-800">
                <div className="space-y-2 md:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {lookupResult.employee.fullName}
                      </p>
                      <p className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                        {lookupResult.employee.employeeId} · {lookupResult.employee.employeeCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="no-print inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Print Staff Card</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                    <div>
                      <span className="text-slate-500">Institution:</span>{' '}
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {lookupResult.employee.institutionName}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Department:</span>{' '}
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {lookupResult.employee.department}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Position:</span>{' '}
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {lookupResult.employee.positionTitle}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Region / Zone / Woreda:</span>{' '}
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {lookupResult.employee.region} · {lookupResult.employee.zone} · {lookupResult.employee.woreda}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Classes:</span>{' '}
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {lookupResult.employee.assignedClasses.join(', ')}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Linked Students:</span>{' '}
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {lookupResult.linkedStudents.length}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Printable QR Staff Verification Box */}
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:col-span-4 dark:border-slate-800 dark:bg-slate-950">
                  <svg
                    viewBox="0 0 90 90"
                    className="h-16 w-16 shrink-0 rounded border border-slate-200 bg-white p-1 dark:border-slate-700"
                    aria-label={`Staff QR ${lookupResult.employee.employeeId}`}
                  >
                    {buildDeterministicQrCells(
                      `${lookupResult.employee.employeeId}:${lookupResult.employee.institutionCode}`,
                    ).map((filled, idx) =>
                      filled ? (
                        <rect
                          key={idx}
                          x={(idx % 9) * 10}
                          y={Math.floor(idx / 9) * 10}
                          width="9"
                          height="9"
                          fill="#0f172a"
                        />
                      ) : null,
                    )}
                  </svg>
                  <div className="min-w-0 text-xs">
                    <p className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {lookupResult.employee.institutionCode}
                    </p>
                    <p className="truncate text-slate-600 dark:text-slate-400">
                      {lookupResult.employee.employmentStatus.toUpperCase()} · {lookupResult.employee.accountStatus.toUpperCase()}
                    </p>
                    <p className="mt-1 font-mono text-[10px] text-slate-500">
                      {lookupResult.employee.registrationDate}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 17-Field Registration & Transfer/Promotion Split */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={(e) => void handleRegisterEmployee(e)}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t('infinity.registerEmployeeTitle')}
                </h3>
                <span className="font-mono text-[11px] text-slate-500">Blank ID/Code auto-generates</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.employeeIdLabel')}</span>
                  <input
                    type="text"
                    value={empForm.employeeId}
                    onChange={(e) => setEmpForm({ ...empForm, employeeId: e.target.value })}
                    placeholder="Auto: EMP-ETH-XXXXX"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.employeeCodeLabel')}</span>
                  <input
                    type="text"
                    value={empForm.employeeCode}
                    onChange={(e) => setEmpForm({ ...empForm, employeeCode: e.target.value })}
                    placeholder="Auto: FAC-XXX"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.fullNameLabel')} *</span>
                  <input
                    type="text"
                    required
                    value={empForm.fullName}
                    onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                    placeholder="Full Legal Name"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.genderLabel')}</span>
                  <select
                    value={empForm.gender}
                    onChange={(e) => setEmpForm({ ...empForm, gender: e.target.value as 'Male' | 'Female' })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.positionLabel')}</span>
                  <input
                    type="text"
                    value={empForm.positionTitle}
                    onChange={(e) => setEmpForm({ ...empForm, positionTitle: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.departmentLabel')}</span>
                  <input
                    type="text"
                    value={empForm.department}
                    onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.institutionNameLabel')}</span>
                  <input
                    type="text"
                    value={empForm.institutionName}
                    onChange={(e) => setEmpForm({ ...empForm, institutionName: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.institutionCodeLabel')}</span>
                  <input
                    type="text"
                    value={empForm.institutionCode}
                    onChange={(e) => setEmpForm({ ...empForm, institutionCode: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.schoolNameLabel')}</span>
                  <select
                    value={empForm.schoolId}
                    onChange={(e) => {
                      const sch = workspace.schools.find((s) => s.id === e.target.value);
                      setEmpForm({
                        ...empForm,
                        schoolId: e.target.value,
                        schoolName: sch?.name || prevName(empForm.schoolName),
                        institutionName: sch?.name || empForm.institutionName,
                        institutionCode: sch?.schoolCode || empForm.institutionCode,
                        region: sch?.region || empForm.region,
                        zone: sch?.zone || empForm.zone,
                        woreda: sch?.woreda || empForm.woreda,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {workspace.schools.map((sch) => (
                      <option key={sch.id} value={sch.id}>
                        {sch.name} ({sch.schoolCode})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.regionLabel')}</span>
                  <input
                    type="text"
                    value={empForm.region}
                    onChange={(e) => setEmpForm({ ...empForm, region: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.zoneLabel')}</span>
                  <input
                    type="text"
                    value={empForm.zone}
                    onChange={(e) => setEmpForm({ ...empForm, zone: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.woredaLabel')}</span>
                  <input
                    type="text"
                    value={empForm.woreda}
                    onChange={(e) => setEmpForm({ ...empForm, woreda: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.phoneLabel')}</span>
                  <input
                    type="text"
                    value={empForm.phoneNumber}
                    onChange={(e) => setEmpForm({ ...empForm, phoneNumber: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.emailLabel')} *</span>
                  <input
                    type="email"
                    required
                    value={empForm.email}
                    onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                    placeholder="name@uems.edu.et"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.employmentStatusLabel')}</span>
                  <select
                    value={empForm.employmentStatus}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        employmentStatus: e.target.value as UniversalEmployeeRecord['employmentStatus'],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="transferred">Transferred</option>
                    <option value="retired">Retired</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.registrationDateLabel')}</span>
                  <input
                    type="date"
                    value={empForm.registrationDate}
                    onChange={(e) => setEmpForm({ ...empForm, registrationDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.accountStatusLabel')}</span>
                  <select
                    value={empForm.accountStatus}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        accountStatus: e.target.value as UniversalEmployeeRecord['accountStatus'],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="active">Active</option>
                    <option value="pending_approval">Pending Approval</option>
                    <option value="locked">Locked</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.assignedClassesLabel')}</span>
                  <input
                    type="text"
                    value={empForm.assignedClasses}
                    onChange={(e) => setEmpForm({ ...empForm, assignedClasses: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs sm:col-span-3">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t('infinity.assignedSubjectsLabel')}</span>
                  <input
                    type="text"
                    value={empForm.assignedSubjects}
                    onChange={(e) => setEmpForm({ ...empForm, assignedSubjects: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{t('infinity.registerEmployeeBtn')}</span>
              </button>
            </form>

            {/* Transfer & Promotion History Recorder */}
            <form
              onSubmit={(e) => void handleRecordMovement(e)}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <ArrowRightLeft className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>{t('infinity.movementTitle')}</span>
              </h3>
              <label className="block text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Employee *</span>
                <select
                  required
                  value={movementTargetId}
                  onChange={(e) => setMovementTargetId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">Select employee...</option>
                  {universalEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Action Type</span>
                <select
                  value={movementForm.movementType}
                  onChange={(e) =>
                    setMovementForm({
                      ...movementForm,
                      movementType: e.target.value as EmployeeMovementRecord['movementType'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="promotion">Promotion</option>
                  <option value="transfer">Transfer</option>
                  <option value="reassignment">Reassignment</option>
                </select>
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">New Position</span>
                <input
                  type="text"
                  value={movementForm.newPosition}
                  onChange={(e) => setMovementForm({ ...movementForm, newPosition: e.target.value })}
                  placeholder="e.g. Department Head"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">New Institution Code</span>
                <input
                  type="text"
                  value={movementForm.newInstitutionCode}
                  onChange={(e) => setMovementForm({ ...movementForm, newInstitutionCode: e.target.value })}
                  placeholder="Optional destination code"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <label className="block text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Reason *</span>
                <input
                  type="text"
                  required
                  value={movementForm.reason}
                  onChange={(e) => setMovementForm({ ...movementForm, reason: e.target.value })}
                  placeholder="Promotion review / regional transfer order"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:border-slate-700 dark:bg-emerald-700 dark:hover:bg-emerald-600"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Save Movement Record</span>
              </button>
            </form>
          </div>

          {/* Employee Directory Table & Activity History */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <Users className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>Universal Employee Directory ({filteredEmployees.length})</span>
              </h3>
              <input
                type="search"
                value={employeeSearch}
                onChange={(e) => setEmployeeSearch(e.target.value)}
                placeholder="Filter by ID, Code, Name, Dept..."
                className="w-64 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Employee ID · Code</th>
                    <th className="py-2 pr-3 font-medium">Full Name</th>
                    <th className="py-2 pr-3 font-medium">Position · Department</th>
                    <th className="py-2 pr-3 font-medium">Institution · Territory</th>
                    <th className="py-2 pr-3 font-medium">Linked</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                        {emp.employeeId}
                        <span className="block font-normal text-slate-500">{emp.employeeCode}</span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{emp.fullName}</span>
                        <span className="block text-[11px] text-slate-500">{emp.email}</span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="text-slate-800 dark:text-slate-200">{emp.positionTitle}</span>
                        <span className="block text-[11px] text-slate-500">{emp.department}</span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="text-slate-800 dark:text-slate-200">{emp.institutionName}</span>
                        <span className="block text-[11px] text-slate-500">
                          {emp.region} · {emp.zone} · {emp.woreda}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {emp.assignedClasses.length} cls · {emp.linkedStudentIds.length} stu
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono text-[11px] font-semibold uppercase ${
                              emp.accountStatus === 'active'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {emp.employmentStatus} · {emp.accountStatus}
                          </span>
                          {emp.accountStatus === 'pending_approval' && (
                            <button
                              type="button"
                              onClick={() => void handleApproveEmployee(emp.id)}
                              className="rounded border border-emerald-600 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
                            >
                              Approve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {employeeActivities.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <History className="h-3.5 w-3.5" />
                  <span>Recent Employee Activity & Movement Audit Log</span>
                </h4>
                <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                  {employeeActivities.slice(0, 6).map((act) => (
                    <div
                      key={act.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {act.action}
                      </span>{' '}
                      · <span className="text-slate-700 dark:text-slate-300">{act.detail}</span>
                      <span className="block text-[10px] text-slate-500">
                        {act.actorName} ({act.actorRole}) · {act.recordedAt.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: ADVANCED SMART MARK ENTRY BOXES */}
      {activeTab === 'smart-marks' && (
        <div className="space-y-5">
          {/* Control & Legend Header */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t('infinity.smartMarkTitle')}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t('infinity.smartMarkSubtitle')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportSmartMarksCsv}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('uems.exportCsv')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t('uems.printReport')}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveSmartScoreBoxes()}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{t('infinity.saveMarksBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleApproveAndLockBoxes()}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-600 bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-600 disabled:opacity-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{t('infinity.approveLockBtn')}</span>
                </button>
              </div>
            </div>

            {/* Filters */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <select
                value={markSchoolFilter}
                onChange={(e) => setMarkSchoolFilter(e.target.value)}
                aria-label={t('infinity.schoolNameLabel')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">All Schools</option>
                {workspace.schools.map((sch) => (
                  <option key={sch.id} value={sch.id}>
                    {sch.name}
                  </option>
                ))}
              </select>
              <select
                value={markGradeFilter}
                onChange={(e) => setMarkGradeFilter(e.target.value)}
                aria-label={t('uems.allGrades')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">{t('uems.allGrades')}</option>
                {gradeOptions.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <select
                value={markSectionFilter}
                onChange={(e) => setMarkSectionFilter(e.target.value)}
                aria-label={t('uems.allSections')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">{t('uems.allSections')}</option>
                {sectionOptions.map((sec) => (
                  <option key={sec} value={sec}>
                    Section {sec}
                  </option>
                ))}
              </select>
              <select
                value={markSubjectFilter}
                onChange={(e) => setMarkSubjectFilter(e.target.value)}
                aria-label={t('uems.subjectCol')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {workspace.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </select>
            </div>

            {/* 4-State Non-Hue-Only Legend */}
            <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{t('infinity.indicatorGreen')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{t('infinity.indicatorYellow')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
                <XCircle className="h-3.5 w-3.5" />
                <span>{t('infinity.indicatorRed')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
                <Lock className="h-3.5 w-3.5" />
                <span>{t('infinity.indicatorBlue')}</span>
              </span>
            </div>
          </section>

          {/* Audited Correction Drawer */}
          {correctionTarget && (
            <form
              onSubmit={(e) => void handleSubmitCorrection(e)}
              className="rounded-xl border border-blue-300 bg-blue-50/70 p-4 dark:border-blue-800 dark:bg-blue-950/30"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Authorized Mark Correction — {correctionTarget.studentName} ({correctionTarget.subjectName})
                </h4>
                <button
                  type="button"
                  onClick={() => setCorrectionTarget(null)}
                  className="text-xs font-medium text-slate-600 underline dark:text-slate-300"
                >
                  {t('common.close')}
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="Required audit reason (e.g. Exam script remark verified)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
                />
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={correctionReopen}
                    onChange={(e) => setCorrectionReopen(e.target.checked)}
                  />
                  <span>Reopen unlocked box for teacher</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-600"
              >
                <Unlock className="h-3.5 w-3.5" />
                <span>Apply Audited Correction</span>
              </button>
            </form>
          )}

          {/* Individual Student Smart Score Entry Boxes Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleScoreStudents.map((box) => {
              const draft = getDraftForEntry(box);
              const evaluated = evaluateDraftBox(draft, box.locked);

              const borderStyle =
                evaluated.indicator === 'red'
                  ? 'border-red-400 dark:border-red-700'
                  : evaluated.indicator === 'blue'
                    ? 'border-blue-400 dark:border-blue-700'
                    : evaluated.indicator === 'yellow'
                      ? 'border-amber-400 dark:border-amber-700'
                      : 'border-emerald-400 dark:border-emerald-700';

              const indicatorTextStyle =
                evaluated.indicator === 'red'
                  ? 'text-red-700 dark:text-red-400'
                  : evaluated.indicator === 'blue'
                    ? 'text-blue-700 dark:text-blue-400'
                    : evaluated.indicator === 'yellow'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400';

              const IndicatorIcon =
                evaluated.indicator === 'red'
                  ? XCircle
                  : evaluated.indicator === 'blue'
                    ? Lock
                    : evaluated.indicator === 'yellow'
                      ? AlertTriangle
                      : CheckCircle2;

              return (
                <article
                  key={`${box.studentId}-${box.subjectId}`}
                  className={`rounded-xl border bg-white p-4 dark:bg-slate-900 ${borderStyle}`}
                >
                  {/* Student Identity Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        {box.studentName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {box.studentCode} · {box.gradeLevel}-{box.section} · {box.subjectName}
                      </p>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-semibold uppercase ${indicatorTextStyle}`}>
                      <IndicatorIcon className="h-3.5 w-3.5" />
                      <span>{evaluated.indicator}</span>
                    </span>
                  </div>

                  {/* 4 Individual Editable Score Boxes */}
                  <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                    <label className="block rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                      <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        {t('infinity.assessmentMax')}
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        disabled={box.locked && auth.role !== 'national_admin' && correctionTarget?.id !== box.id}
                        value={draft.assessment}
                        onChange={(e) => updateDraftField(box, 'assessment', e.target.value)}
                        placeholder="0–20"
                        className="mt-1 w-full bg-transparent font-mono text-base font-bold tabular-nums text-slate-900 focus:outline-none disabled:opacity-70 dark:text-slate-100"
                      />
                    </label>
                    <label className="block rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                      <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        {t('infinity.quizMax')}
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        disabled={box.locked && auth.role !== 'national_admin' && correctionTarget?.id !== box.id}
                        value={draft.quiz}
                        onChange={(e) => updateDraftField(box, 'quiz', e.target.value)}
                        placeholder="0–10"
                        className="mt-1 w-full bg-transparent font-mono text-base font-bold tabular-nums text-slate-900 focus:outline-none disabled:opacity-70 dark:text-slate-100"
                      />
                    </label>
                    <label className="block rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                      <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        {t('infinity.medMax')}
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        disabled={box.locked && auth.role !== 'national_admin' && correctionTarget?.id !== box.id}
                        value={draft.med}
                        onChange={(e) => updateDraftField(box, 'med', e.target.value)}
                        placeholder="0–30"
                        className="mt-1 w-full bg-transparent font-mono text-base font-bold tabular-nums text-slate-900 focus:outline-none disabled:opacity-70 dark:text-slate-100"
                      />
                    </label>
                    <label className="block rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                      <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        {t('infinity.finalMax')}
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        disabled={box.locked && auth.role !== 'national_admin' && correctionTarget?.id !== box.id}
                        value={draft.final}
                        onChange={(e) => updateDraftField(box, 'final', e.target.value)}
                        placeholder="0–40"
                        className="mt-1 w-full bg-transparent font-mono text-base font-bold tabular-nums text-slate-900 focus:outline-none disabled:opacity-70 dark:text-slate-100"
                      />
                    </label>
                  </div>

                  {/* Validation Error Message (never alters user input) */}
                  {evaluated.errors.length > 0 && (
                    <p className="mt-2 text-[11px] font-medium text-red-700 dark:text-red-400">
                      {evaluated.errors.join(' · ')}
                    </p>
                  )}

                  {/* Computed Summary Bar */}
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
                    <div>
                      <span className="text-slate-500">Total:</span>{' '}
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {evaluated.total}/100
                      </span>{' '}
                      <span className="font-mono text-slate-500">({evaluated.percentage}%)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {evaluated.gradeLetter} · {evaluated.resultStatus}
                      </span>
                      {!box.id.startsWith('draft-') &&
                        ['national_admin', 'director', 'exam_officer', 'teacher'].includes(auth.role) && (
                          <button
                            type="button"
                            onClick={() => setCorrectionTarget(box)}
                            className="text-[11px] font-medium text-blue-700 underline hover:text-blue-600 dark:text-blue-400"
                          >
                            Correct
                          </button>
                        )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: TERRITORY & INSTITUTIONAL PERFORMANCE NETWORK */}
      {activeTab === 'network' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Register Territorial Unit */}
            <form
              onSubmit={(e) => void handleRegisterUnit(e)}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <Globe className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>Register Federal / Region / Zone / Woreda</span>
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Level</span>
                  <select
                    value={unitForm.level}
                    onChange={(e) => setUnitForm({ ...unitForm, level: e.target.value as TerritorialUnit['level'] })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="federal">Federal</option>
                    <option value="region">Region</option>
                    <option value="zone">Zone</option>
                    <option value="woreda">Woreda</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Unit Code</span>
                  <input
                    type="text"
                    value={unitForm.unitCode}
                    onChange={(e) => setUnitForm({ ...unitForm, unitCode: e.target.value })}
                    placeholder="Auto if blank"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs sm:col-span-2">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Unit Name *</span>
                  <input
                    type="text"
                    required
                    value={unitForm.unitName}
                    onChange={(e) => setUnitForm({ ...unitForm, unitName: e.target.value })}
                    placeholder="e.g. East Shewa Zone Education Bureau"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{t('infinity.registerUnitBtn')}</span>
              </button>
            </form>

            {/* Register Institution / School */}
            <form
              onSubmit={(e) => void handleRegisterInstitution(e)}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <Building2 className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <span>Register National Institution / School</span>
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Institution Name *</span>
                  <input
                    type="text"
                    required
                    value={instForm.institutionName}
                    onChange={(e) => setInstForm({ ...instForm, institutionName: e.target.value })}
                    placeholder="School, College, TVET, or Bureau"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Institution Code</span>
                  <input
                    type="text"
                    value={instForm.institutionCode}
                    onChange={(e) => setInstForm({ ...instForm, institutionCode: e.target.value })}
                    placeholder="Auto if blank"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Level</span>
                  <select
                    value={instForm.institutionLevel}
                    onChange={(e) =>
                      setInstForm({
                        ...instForm,
                        institutionLevel: e.target.value as NationalInstitutionRecord['institutionLevel'],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="school">School</option>
                    <option value="university">University</option>
                    <option value="tvet">TVET</option>
                    <option value="woreda">Woreda Bureau</option>
                    <option value="zonal">Zonal Bureau</option>
                    <option value="regional">Regional Bureau</option>
                    <option value="federal">Federal Ministry</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Ownership</span>
                  <select
                    value={instForm.ownershipType}
                    onChange={(e) =>
                      setInstForm({
                        ...instForm,
                        ownershipType: e.target.value as NationalInstitutionRecord['ownershipType'],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="government">Government</option>
                    <option value="private">Private</option>
                    <option value="public_partner">Public Partner</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Region *</span>
                  <input
                    type="text"
                    required
                    value={instForm.region}
                    onChange={(e) => setInstForm({ ...instForm, region: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Zone *</span>
                  <input
                    type="text"
                    required
                    value={instForm.zone}
                    onChange={(e) => setInstForm({ ...instForm, zone: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-600 disabled:opacity-50"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>{t('infinity.registerInstBtn')}</span>
              </button>
            </form>
          </div>

          {/* Live Academic Performance & School Comparisons */}
          {analytics && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <BarChart3 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <span>{t('infinity.performanceTitle')}</span>
                </h3>
                <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  <span>High: {analytics.summary.highestScore}%</span>
                  <span>Low: {analytics.summary.lowestScore}%</span>
                  <span>Avg: {analytics.summary.classAverage}%</span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Pass: {analytics.summary.passCount} ({analytics.summary.passRate}%)
                  </span>
                  <span className="text-red-700 dark:text-red-400">
                    Fail: {analytics.summary.failCount}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                        <th className="py-2 pr-3 font-medium">Subject</th>
                        <th className="py-2 pr-3 font-medium">Evaluated</th>
                        <th className="py-2 pr-3 font-medium">High / Low</th>
                        <th className="py-2 font-medium">Avg · Pass %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {analytics.subjectReports.map((sub) => (
                        <tr key={sub.subjectName}>
                          <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">{sub.subjectName}</td>
                          <td className="py-2 pr-3 font-mono tabular-nums">{sub.count}</td>
                          <td className="py-2 pr-3 font-mono tabular-nums">
                            {sub.highest}% / {sub.lowest}%
                          </td>
                          <td className="py-2 font-mono tabular-nums">
                            {sub.average}% · {sub.passRate}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                        <th className="py-2 pr-3 font-medium">School / Institution</th>
                        <th className="py-2 pr-3 font-medium">Region</th>
                        <th className="py-2 pr-3 font-medium">Students</th>
                        <th className="py-2 font-medium">Avg Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {analytics.schoolComparisons.map((sch) => (
                        <tr key={sch.schoolId}>
                          <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">
                            {sch.schoolName}
                            <span className="block font-mono text-[10px] text-slate-500">{sch.schoolCode}</span>
                          </td>
                          <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{sch.region}</td>
                          <td className="py-2 pr-3 font-mono tabular-nums">{sch.studentCount}</td>
                          <td className="py-2 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {sch.averagePercent}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* Territorial Units & National Institutions Tables */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('infinity.territoryTitle')} ({nationalInstitutions.length})
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-3 font-medium">Code</th>
                    <th className="py-2 pr-3 font-medium">Institution Name</th>
                    <th className="py-2 pr-3 font-medium">Level · Ownership</th>
                    <th className="py-2 pr-3 font-medium">Region · Zone · Woreda</th>
                    <th className="py-2 font-medium">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {nationalInstitutions.map((inst) => (
                    <tr key={inst.id}>
                      <td className="py-2 pr-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {inst.institutionCode}
                      </td>
                      <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {inst.institutionName}
                      </td>
                      <td className="py-2 pr-3 font-mono uppercase text-slate-600 dark:text-slate-300">
                        {inst.institutionLevel} · {inst.ownershipType}
                      </td>
                      <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                        {inst.region} · {inst.zone} · {inst.woreda}
                      </td>
                      <td className="py-2 font-mono text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                        {inst.approvalStatus}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

function prevName(fallback: string): string {
  return fallback;
}
