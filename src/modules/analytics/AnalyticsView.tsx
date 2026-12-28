import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  CalendarRange,
  Check,
  ChevronDown,
  Download,
  Filter,
  GraduationCap,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AttendanceStatus, Language, WorkspaceData } from '../../types/uems.ts';
import { computeStudentMetrics, downloadCsv, formatCurrency } from '../../utils/academicMath.ts';
import {
  buildDateRangeSlug,
  classifyGradeTier,
  compareGradeLevels,
  computePresetDateRange,
  isDateInRange,
  type DateRangePreset,
  type GradeTierGroup,
} from './analyticsFilters.ts';

interface AnalyticsViewProps {
  workspace: WorkspaceData;
  lang: Language;
}

type SortField = 'grade' | 'subject' | 'count' | 'avg';
type SortDirection = 'asc' | 'desc';

const ATTENDANCE_STATUS_ORDER: AttendanceStatus[] = ['Present', 'Late', 'Excused', 'Absent'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ workspace }) => {
  const { t } = useTranslation();

  const academicYears = useMemo(() => workspace.academicYears ?? [], [workspace.academicYears]);
  const defaultAcademicYearId = useMemo(() => {
    const current = academicYears.find((y) => y.isCurrent);
    return current?.id ?? academicYears[0]?.id ?? '';
  }, [academicYears]);

  const [datePreset, setDatePreset] = useState<DateRangePreset>('all');
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string>(defaultAcademicYearId);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);
  const [gradeMenuOpen, setGradeMenuOpen] = useState(false);
  const [gradeSearch, setGradeSearch] = useState('');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('grade');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const gradeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedAcademicYearId && defaultAcademicYearId) {
      setSelectedAcademicYearId(defaultAcademicYearId);
    }
  }, [defaultAcademicYearId, selectedAcademicYearId]);

  useEffect(() => {
    if (!gradeMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (gradeMenuRef.current && !gradeMenuRef.current.contains(event.target as Node)) {
        setGradeMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setGradeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [gradeMenuOpen]);

  const gradeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of workspace.students) {
      if (!s.gradeLevel) continue;
      counts.set(s.gradeLevel, (counts.get(s.gradeLevel) ?? 0) + 1);
    }
    for (const sec of workspace.sections ?? []) {
      if (sec.gradeLevel && !counts.has(sec.gradeLevel)) {
        counts.set(sec.gradeLevel, 0);
      }
    }
    return Array.from(counts.entries())
      .map(([grade, count]) => ({
        grade,
        count,
        tier: classifyGradeTier(grade),
      }))
      .sort((a, b) => compareGradeLevels(a.grade, b.grade));
  }, [workspace.students, workspace.sections]);

  const visibleGradeOptions = useMemo(() => {
    const q = gradeSearch.trim().toLowerCase();
    if (!q) return gradeOptions;
    return gradeOptions.filter((opt) => opt.grade.toLowerCase().includes(q));
  }, [gradeOptions, gradeSearch]);

  const availableTiers = useMemo(() => {
    const tiers = new Set<GradeTierGroup>();
    for (const opt of gradeOptions) tiers.add(opt.tier);
    return (['primary', 'secondary', 'higher'] as GradeTierGroup[]).filter((tier) =>
      tiers.has(tier),
    );
  }, [gradeOptions]);

  const selectedAcademicYear = useMemo(
    () => academicYears.find((y) => y.id === selectedAcademicYearId) ?? null,
    [academicYears, selectedAcademicYearId],
  );

  const isDateRangeInvalid = Boolean(startDate && endDate && startDate > endDate);
  const effectiveStartDate = isDateRangeInvalid ? '' : startDate;
  const effectiveEndDate = isDateRangeInvalid ? '' : endDate;

  const hasActiveFilters = Boolean(
    datePreset !== 'all' ||
      startDate ||
      endDate ||
      selectedGrades.length > 0 ||
      subjectSearch.trim().length > 0,
  );

  const handleSelectPreset = (preset: DateRangePreset) => {
    setDatePreset(preset);
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (preset === 'custom') {
      return;
    }
    const range = computePresetDateRange(preset, selectedAcademicYear);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const handleAcademicYearChange = (yearId: string) => {
    setSelectedAcademicYearId(yearId);
    const chosen = academicYears.find((y) => y.id === yearId) ?? null;
    if (datePreset === 'academic_year' && chosen) {
      const range = computePresetDateRange('academic_year', chosen);
      setStartDate(range.startDate);
      setEndDate(range.endDate);
    }
  };

  const handleStartDateChange = (value: string) => {
    setStartDate(value);
    setDatePreset(value || endDate ? 'custom' : 'all');
  };

  const handleEndDateChange = (value: string) => {
    setEndDate(value);
    setDatePreset(startDate || value ? 'custom' : 'all');
  };

  const handleSwapDates = () => {
    if (!startDate || !endDate) return;
    setStartDate(endDate);
    setEndDate(startDate);
    setDatePreset('custom');
  };

  const toggleGrade = (grade: string) => {
    setSelectedGrades((prev) =>
      prev.includes(grade) ? prev.filter((item) => item !== grade) : [...prev, grade],
    );
  };

  const toggleTierGroup = (tier: GradeTierGroup) => {
    const tierGrades = gradeOptions.filter((opt) => opt.tier === tier).map((opt) => opt.grade);
    if (tierGrades.length === 0) return;
    setSelectedGrades((prev) => {
      const allSelected = tierGrades.every((g) => prev.includes(g));
      if (allSelected) {
        return prev.filter((g) => !tierGrades.includes(g));
      }
      return Array.from(new Set([...prev, ...tierGrades])).sort(compareGradeLevels);
    });
  };

  const handleResetFilters = () => {
    setDatePreset('all');
    setStartDate('');
    setEndDate('');
    setSelectedGrades([]);
    setGradeSearch('');
    setSubjectSearch('');
  };

  const selectedGradeSet = useMemo(() => new Set(selectedGrades), [selectedGrades]);

  const filteredStudents = useMemo(() => {
    if (selectedGradeSet.size === 0) return workspace.students;
    return workspace.students.filter((s) => selectedGradeSet.has(s.gradeLevel));
  }, [workspace.students, selectedGradeSet]);

  const filteredStudentIds = useMemo(
    () => new Set(filteredStudents.map((s) => s.id)),
    [filteredStudents],
  );

  const filteredMarks = useMemo(
    () =>
      workspace.marks.filter(
        (m) =>
          filteredStudentIds.has(m.studentId) &&
          isDateInRange(m.updatedAt, effectiveStartDate, effectiveEndDate),
      ),
    [workspace.marks, filteredStudentIds, effectiveStartDate, effectiveEndDate],
  );

  const filteredAttendance = useMemo(
    () =>
      workspace.attendance.filter(
        (a) =>
          filteredStudentIds.has(a.studentId) &&
          isDateInRange(a.date, effectiveStartDate, effectiveEndDate),
      ),
    [workspace.attendance, filteredStudentIds, effectiveStartDate, effectiveEndDate],
  );

  const filteredInvoices = useMemo(
    () =>
      workspace.invoices.filter(
        (inv) =>
          filteredStudentIds.has(inv.studentId) &&
          isDateInRange(inv.lastPaymentDate || inv.dueDate, effectiveStartDate, effectiveEndDate),
      ),
    [workspace.invoices, filteredStudentIds, effectiveStartDate, effectiveEndDate],
  );

  const studentStanding = useMemo(
    () =>
      filteredStudents.map((s) => ({
        student: s,
        metrics: computeStudentMetrics(s.id, filteredMarks, filteredAttendance, filteredInvoices),
      })),
    [filteredStudents, filteredMarks, filteredAttendance, filteredInvoices],
  );

  const evaluatedStudents = useMemo(
    () => studentStanding.filter((s) => s.metrics.markCount > 0),
    [studentStanding],
  );

  const honorsCount = evaluatedStudents.filter((s) => s.metrics.gpa >= 3.5).length;
  const supportCount = studentStanding.filter(
    (s) =>
      s.metrics.markCount > 0 && (s.metrics.averagePercent < 65 || s.metrics.attendancePercent < 80),
  ).length;

  const attendanceCounts = useMemo(() => {
    const counts: Record<AttendanceStatus, number> = {
      Present: 0,
      Late: 0,
      Excused: 0,
      Absent: 0,
    };
    for (const record of filteredAttendance) {
      counts[record.status] = (counts[record.status] ?? 0) + 1;
    }
    return counts;
  }, [filteredAttendance]);

  const totalAttendance = filteredAttendance.length;
  const attendanceRate =
    totalAttendance > 0
      ? Math.round(((attendanceCounts.Present + attendanceCounts.Late) / totalAttendance) * 100)
      : null;

  const totalDue = filteredInvoices.reduce((s, i) => s + i.amountDue, 0);
  const totalPaid = filteredInvoices.reduce((s, i) => s + i.amountPaid, 0);
  const collectionRate = totalDue > 0 ? Math.round((totalPaid / totalDue) * 100) : null;

  const gradeSummary = useMemo(() => {
    const studentMap = new Map(filteredStudents.map((s) => [s.id, s]));
    const groups = new Map<
      string,
      {
        grade: string;
        students: number;
        assessments: number;
        totalPct: number;
        passCount: number;
      }
    >();

    for (const s of filteredStudents) {
      const existing = groups.get(s.gradeLevel);
      if (existing) {
        existing.students += 1;
      } else {
        groups.set(s.gradeLevel, {
          grade: s.gradeLevel,
          students: 1,
          assessments: 0,
          totalPct: 0,
          passCount: 0,
        });
      }
    }

    for (const m of filteredMarks) {
      const stu = studentMap.get(m.studentId);
      if (!stu) continue;
      const g = groups.get(stu.gradeLevel);
      if (!g) continue;
      const pct = m.maxScore > 0 ? (m.score / m.maxScore) * 100 : 0;
      g.assessments += 1;
      g.totalPct += pct;
      if (pct >= 50) g.passCount += 1;
    }

    return Array.from(groups.values())
      .map((g) => ({
        grade: g.grade,
        students: g.students,
        assessments: g.assessments,
        avg: g.assessments > 0 ? Number((g.totalPct / g.assessments).toFixed(1)) : null,
        passRate: g.assessments > 0 ? Math.round((g.passCount / g.assessments) * 100) : null,
      }))
      .sort((a, b) => compareGradeLevels(a.grade, b.grade));
  }, [filteredStudents, filteredMarks]);

  const subjectMatrix = useMemo(() => {
    const groups = new Map<
      string,
      { grade: string; subject: string; totalPct: number; count: number }
    >();
    const studentMap = new Map(filteredStudents.map((s) => [s.id, s]));
    const query = subjectSearch.trim().toLowerCase();

    for (const m of filteredMarks) {
      const stu = studentMap.get(m.studentId);
      if (!stu) continue;
      if (query && !m.subjectName.toLowerCase().includes(query)) continue;
      const key = `${stu.gradeLevel}::${m.subjectName}`;
      const pct = m.maxScore > 0 ? (m.score / m.maxScore) * 100 : 0;
      const existing = groups.get(key);
      if (existing) {
        existing.totalPct += pct;
        existing.count += 1;
      } else {
        groups.set(key, {
          grade: stu.gradeLevel,
          subject: m.subjectName,
          totalPct: pct,
          count: 1,
        });
      }
    }

    const rows = Array.from(groups.values()).map((g) => ({
      grade: g.grade,
      subject: g.subject,
      count: g.count,
      avg: Number((g.totalPct / g.count).toFixed(1)),
    }));

    const multiplier = sortDirection === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (sortField === 'grade') {
        return (
          (compareGradeLevels(a.grade, b.grade) || a.subject.localeCompare(b.subject)) * multiplier
        );
      }
      if (sortField === 'subject') {
        return (
          (a.subject.localeCompare(b.subject) || compareGradeLevels(a.grade, b.grade)) * multiplier
        );
      }
      if (sortField === 'count') {
        return (a.count - b.count || compareGradeLevels(a.grade, b.grade)) * multiplier;
      }
      return (a.avg - b.avg || compareGradeLevels(a.grade, b.grade)) * multiplier;
    });

    return rows;
  }, [filteredStudents, filteredMarks, subjectSearch, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortField(field);
    setSortDirection(field === 'avg' || field === 'count' ? 'desc' : 'asc');
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
    );
  };

  const handleExport = () => {
    const slug = buildDateRangeSlug(effectiveStartDate, effectiveEndDate);
    downloadCsv(
      `uems-academic-analytics-${slug}.csv`,
      ['Grade', 'Subject', 'Assessments', 'Average %', 'Date From', 'Date To'],
      subjectMatrix.map((row) => [
        row.grade,
        row.subject,
        row.count,
        row.avg,
        effectiveStartDate || 'All',
        effectiveEndDate || 'All',
      ]),
    );
  };

  const gradeButtonLabel = useMemo(() => {
    if (selectedGrades.length === 0) return t('uems.allGrades');
    if (selectedGrades.length <= 2) return selectedGrades.join(', ');
    return `${selectedGrades.length} ${t('uems.gradesSelected')}`;
  }, [selectedGrades, t]);

  const activeDateLabel = useMemo(() => {
    if (!effectiveStartDate && !effectiveEndDate) return t('uems.presetAllTime');
    if (effectiveStartDate && effectiveEndDate) return `${effectiveStartDate} – ${effectiveEndDate}`;
    if (effectiveStartDate) return `${t('uems.fromDate')} ${effectiveStartDate}`;
    return `${t('uems.toDate')} ${effectiveEndDate}`;
  }, [effectiveStartDate, effectiveEndDate, t]);

  const presetItems: { id: DateRangePreset; label: string }[] = useMemo(() => {
    const items: { id: DateRangePreset; label: string }[] = [
      { id: 'all', label: t('uems.presetAllTime') },
      { id: '7d', label: t('uems.presetLast7') },
      { id: '30d', label: t('uems.presetLast30') },
      { id: '90d', label: t('uems.presetLast90') },
    ];
    if (academicYears.length > 0) {
      items.push({ id: 'academic_year', label: t('uems.presetAcademicYear') });
    }
    items.push({ id: 'custom', label: t('uems.presetCustom') });
    return items;
  }, [academicYears.length, t]);

  const tierLabelMap: Record<GradeTierGroup, string> = {
    primary: t('uems.tierPrimary'),
    secondary: t('uems.tierSecondary'),
    higher: t('uems.tierHigherEd'),
  };

  const attendanceMeta: Record<
    AttendanceStatus,
    { label: string; barClass: string; textClass: string }
  > = {
    Present: {
      label: t('uems.present'),
      barClass: 'bg-emerald-600 dark:bg-emerald-500',
      textClass: 'text-emerald-700 dark:text-emerald-400',
    },
    Late: {
      label: t('uems.late'),
      barClass: 'bg-amber-500 dark:bg-amber-400',
      textClass: 'text-amber-700 dark:text-amber-400',
    },
    Excused: {
      label: t('uems.excused'),
      barClass: 'bg-sky-600 dark:bg-sky-500',
      textClass: 'text-sky-700 dark:text-sky-400',
    },
    Absent: {
      label: t('uems.absent'),
      barClass: 'bg-rose-600 dark:bg-rose-500',
      textClass: 'text-rose-700 dark:text-rose-400',
    },
  };

  return (
    <div className="space-y-5">
      {/* Advanced Date-Range & Grade-Level Filter Toolbar */}
      <section
        aria-label={t('uems.analyticsFiltersTitle')}
        className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {/* Row 1: Date-range presets & reset */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                <CalendarRange className="h-3.5 w-3.5 shrink-0" />
                <span>{t('uems.dateRangeLabel')}</span>
              </span>
              <div
                role="group"
                aria-label={t('uems.dateRangeLabel')}
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80"
              >
                {presetItems.map((preset) => {
                  const active = datePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {datePreset === 'academic_year' && academicYears.length > 0 && (
                <select
                  aria-label={t('uems.presetAcademicYear')}
                  value={selectedAcademicYearId}
                  onChange={(e) => handleAcademicYearChange(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus-visible:border-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {academicYears.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('uems.resetFilters')}</span>
            </button>
          </div>

          {/* Row 2: Custom date inputs + Multi-select Grade-Level Dropdown */}
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="analytics-date-from"
                className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                {t('uems.fromDate')}
              </label>
              <div className="relative flex items-center">
                <input
                  id="analytics-date-from"
                  type="date"
                  value={startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 pr-7 font-mono text-xs text-slate-800 tabular-nums focus-visible:border-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                {startDate && (
                  <button
                    type="button"
                    aria-label={`${t('uems.clearGrades')} ${t('uems.fromDate')}`}
                    onClick={() => handleStartDateChange('')}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="analytics-date-to"
                className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                {t('uems.toDate')}
              </label>
              <div className="relative flex items-center">
                <input
                  id="analytics-date-to"
                  type="date"
                  value={endDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 pr-7 font-mono text-xs text-slate-800 tabular-nums focus-visible:border-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                {endDate && (
                  <button
                    type="button"
                    aria-label={`${t('uems.clearGrades')} ${t('uems.toDate')}`}
                    onClick={() => handleEndDateChange('')}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Grade-Level Multi-Select Dropdown */}
            <div ref={gradeMenuRef} className="relative flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t('uems.gradeLevelFilter')}
              </span>
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={gradeMenuOpen}
                onClick={() => setGradeMenuOpen((prev) => !prev)}
                className={`inline-flex h-9 min-w-[196px] items-center justify-between gap-2 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 ${
                  selectedGrades.length > 0
                    ? 'border-emerald-600/50 bg-emerald-50/70 text-emerald-900 dark:border-emerald-500/50 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <GraduationCap className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                  <span className="truncate">{gradeButtonLabel}</span>
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                    gradeMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {gradeMenuOpen && (
                <div
                  role="dialog"
                  aria-label={t('uems.gradeLevelFilter')}
                  className="absolute left-0 top-full z-30 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="relative mb-2">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={gradeSearch}
                      onChange={(e) => setGradeSearch(e.target.value)}
                      placeholder={t('uems.searchGradesPlaceholder')}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus-visible:border-emerald-500 focus-visible:bg-white focus-visible:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  {availableTiers.length > 1 && (
                    <div className="mb-2 flex flex-wrap gap-1 border-b border-slate-100 pb-2 dark:border-slate-800">
                      {availableTiers.map((tier) => {
                        const tierGrades = gradeOptions
                          .filter((opt) => opt.tier === tier)
                          .map((opt) => opt.grade);
                        const allSelected =
                          tierGrades.length > 0 &&
                          tierGrades.every((g) => selectedGradeSet.has(g));
                        return (
                          <button
                            key={tier}
                            type="button"
                            onClick={() => toggleTierGroup(tier)}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                              allSelected
                                ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                            }`}
                          >
                            {tierLabelMap[tier]}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mb-1.5 flex items-center justify-between px-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedGrades(gradeOptions.map((opt) => opt.grade))}
                      className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {t('uems.selectAllGrades')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedGrades([])}
                      className="font-medium text-slate-500 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      {t('uems.clearGrades')}
                    </button>
                  </div>

                  <ul className="max-h-56 space-y-0.5 overflow-y-auto pr-0.5" role="listbox">
                    {visibleGradeOptions.length === 0 ? (
                      <li className="px-2 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                        {t('uems.noGradesAvailable')}
                      </li>
                    ) : (
                      visibleGradeOptions.map((opt) => {
                        const checked = selectedGradeSet.has(opt.grade);
                        return (
                          <li key={opt.grade}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={checked}
                              onClick={() => toggleGrade(opt.grade)}
                              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                                checked
                                  ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                                  : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="flex items-center gap-2 truncate">
                                <span
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                    checked
                                      ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                                      : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-950'
                                  }`}
                                >
                                  {checked && <Check className="h-3 w-3" />}
                                </span>
                                <span className="truncate font-medium">{opt.grade}</span>
                              </span>
                              <span className="ml-2 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                {opt.count}
                              </span>
                            </button>
                          </li>
                        );
                      })
                    )}
                  </ul>
                </div>
              )}
            </div>

            {isDateRangeInvalid && (
              <div className="flex h-9 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300">
                <span>{t('uems.invalidDateRange')}</span>
                <button
                  type="button"
                  onClick={handleSwapDates}
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 whitespace-nowrap"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  <span>{t('uems.swapDates')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Interactive removable chips when specific grades are selected */}
          {selectedGrades.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedGrades.map((grade) => (
                <button
                  key={grade}
                  type="button"
                  onClick={() => toggleGrade(grade)}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                >
                  <span>{grade}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Unboxed active scope summary bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400 sm:px-5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <Filter className="h-3 w-3" />
              <span>{t('uems.activeScopeSummary')}:</span>
            </span>
            <span className="font-mono tabular-nums">
              {filteredStudents.length} {t('uems.studentsCountLabel')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {filteredMarks.length} {t('uems.assessmentsCountLabel')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {filteredAttendance.length} {t('uems.attendanceRecordsCount')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {filteredInvoices.length} {t('uems.invoicesCountLabel')}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {activeDateLabel}
          </span>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('uems.honorRoll')}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
            {honorsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {evaluatedStudents.length} {t('uems.ofEvaluatedStudents')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('uems.earlyIntervention')}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums dark:text-amber-400">
            {supportCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('uems.belowThresholdDesc')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('uems.attendanceRateLabel')}
          </p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              attendanceRate === null
                ? 'text-slate-400 dark:text-slate-500'
                : attendanceRate >= 85
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {attendanceRate !== null ? `${attendanceRate}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {totalAttendance} {t('uems.attendanceRecordsCount')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('uems.tuitionRecovery')}
          </p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              collectionRate === null
                ? 'text-slate-400 dark:text-slate-500'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {collectionRate !== null ? `${collectionRate}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {formatCurrency(totalPaid)} {t('uems.collectedSuffix')} · {formatCurrency(totalDue)}{' '}
            {t('uems.billedSuffix')}
          </p>
        </div>
      </div>

      {/* Grade Comparison & Attendance Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.gradeComparisonTitle')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('uems.gradeComparisonDesc')}
            </p>
          </div>
          {gradeSummary.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {t('uems.noMatchingAnalyticsTitle')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                    <th className="px-4 py-2.5">{t('uems.gradeCol')}</th>
                    <th className="px-4 py-2.5 text-right">{t('uems.studentsCountLabel')}</th>
                    <th className="px-4 py-2.5 text-right">{t('uems.assessmentsCol')}</th>
                    <th className="px-4 py-2.5 text-right">{t('uems.passRateCol')}</th>
                    <th className="px-4 py-2.5 text-right">{t('uems.averageCol')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {gradeSummary.map((row) => {
                    const isIsolated =
                      selectedGrades.length === 1 && selectedGrades[0] === row.grade;
                    return (
                      <tr
                        key={row.grade}
                        onClick={() =>
                          setSelectedGrades((prev) =>
                            prev.length === 1 && prev[0] === row.grade ? [] : [row.grade],
                          )
                        }
                        className={`cursor-pointer transition-colors ${
                          isIsolated
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {row.grade}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                          {row.students}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                          {row.assessments}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                          {row.passRate !== null ? `${row.passRate}%` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">
                          {row.avg !== null ? (
                            <span
                              className={
                                row.avg >= 80
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : row.avg >= 65
                                    ? 'text-blue-700 dark:text-blue-400'
                                    : 'text-amber-700 dark:text-amber-400'
                              }
                            >
                              {row.avg}%
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.attendanceBreakdownTitle')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('uems.attendanceBreakdownDesc')}
            </p>
          </div>
          <div className="flex flex-1 flex-col justify-center gap-4 p-5">
            {totalAttendance === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {t('uems.noAttendanceInRange')}
              </p>
            ) : (
              ATTENDANCE_STATUS_ORDER.map((status) => {
                const count = attendanceCounts[status];
                const pct = Math.round((count / totalAttendance) * 100);
                const meta = attendanceMeta[status];
                return (
                  <div key={status} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {meta.label}
                      </span>
                      <span className="font-mono tabular-nums">
                        <span className={`font-semibold ${meta.textClass}`}>{pct}%</span>
                        <span className="ml-2 text-slate-400 dark:text-slate-500">
                          {count}/{totalAttendance}
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded transition-all duration-300 ${meta.barClass}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Subject by Grade Breakdown Matrix */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('uems.academicPerformance')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('uems.analyticsAggregatedDesc')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={subjectSearch}
                onChange={(e) => setSubjectSearch(e.target.value)}
                placeholder={t('uems.searchSubjectPlaceholder')}
                aria-label={t('uems.searchSubjectPlaceholder')}
                className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 focus-visible:border-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30 sm:w-48 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {subjectSearch && (
                <button
                  type="button"
                  aria-label={t('uems.clearGrades')}
                  onClick={() => setSubjectSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleExport}
              disabled={subjectMatrix.length === 0}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('common.exportCsv')}</span>
            </button>
          </div>
        </div>

        {subjectMatrix.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-5 py-12 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {t('uems.noMatchingAnalyticsTitle')}
            </p>
            <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
              {t('uems.noMatchingAnalyticsDesc')}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('uems.resetFilters')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                  <th className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => handleSort('grade')}
                      className="inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>{t('uems.gradeCol')}</span>
                      {renderSortIcon('grade')}
                    </button>
                  </th>
                  <th className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => handleSort('subject')}
                      className="inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>{t('uems.subjectCol')}</span>
                      {renderSortIcon('subject')}
                    </button>
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('count')}
                      className="ml-auto inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>{t('uems.assessmentsCol')}</span>
                      {renderSortIcon('count')}
                    </button>
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('avg')}
                      className="ml-auto inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <span>{t('uems.averageCol')}</span>
                      {renderSortIcon('avg')}
                    </button>
                  </th>
                  <th className="px-4 py-2.5">{t('uems.distributionCol')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {subjectMatrix.map((row) => (
                  <tr
                    key={`${row.grade}-${row.subject}`}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {row.grade}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      {row.subject}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                      {row.count}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      {row.avg}%
                    </td>
                    <td className="w-48 px-4 py-2.5">
                      <div className="h-2 w-full overflow-hidden rounded bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded transition-all duration-300 ${
                            row.avg >= 80
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : row.avg >= 65
                                ? 'bg-blue-600 dark:bg-blue-500'
                                : 'bg-amber-600 dark:bg-amber-500'
                          }`}
                          style={{ width: `${Math.min(100, row.avg)}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
