import type { AcademicYearRecord } from '../../types/uems.ts';

export type DateRangePreset = 'all' | '7d' | '30d' | '90d' | 'academic_year' | 'custom';

export type GradeTierGroup = 'primary' | 'secondary' | 'higher';

export function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

export function computePresetDateRange(
  preset: DateRangePreset,
  academicYear?: AcademicYearRecord | null,
  referenceDate: Date = new Date(),
): { startDate: string; endDate: string } {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );

  if (preset === 'all' || preset === 'custom') {
    return { startDate: '', endDate: '' };
  }

  if (preset === 'academic_year') {
    if (!academicYear) return { startDate: '', endDate: '' };
    return {
      startDate: normalizeIsoDate(academicYear.startDate) ?? '',
      endDate: normalizeIsoDate(academicYear.endDate) ?? '',
    };
  }

  const daysBack = preset === '7d' ? 6 : preset === '30d' ? 29 : 89;
  const start = new Date(today);
  start.setDate(start.getDate() - daysBack);
  return {
    startDate: formatLocalIsoDate(start),
    endDate: formatLocalIsoDate(today),
  };
}

export function isDateInRange(
  rawDate: string | undefined | null,
  startDate: string,
  endDate: string,
): boolean {
  if (!startDate && !endDate) return true;
  const normalized = normalizeIsoDate(rawDate);
  if (!normalized) return false;
  if (startDate && normalized < startDate) return false;
  if (endDate && normalized > endDate) return false;
  return true;
}

function gradeRank(grade: string): { bucket: number; numeric: number; text: string } {
  const g = grade.trim();
  const lower = g.toLowerCase();

  if (lower.includes('kindergarten') || /^kg\b/.test(lower) || lower.includes('nursery')) {
    const kgNum = lower.match(/\d+/);
    return { bucket: 0, numeric: kgNum ? Number(kgNum[0]) : 0, text: lower };
  }

  const gradeMatch = lower.match(/^grade\s*(\d+)/);
  if (gradeMatch) {
    return { bucket: 1, numeric: Number(gradeMatch[1]), text: lower };
  }

  if (lower.includes('tvet')) {
    const romanMap: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };
    const roman = lower.match(/\blevel\s*(i{1,3}|iv|v)\b/);
    const digits = lower.match(/\d+/);
    const num = roman ? romanMap[roman[1]] ?? 0 : digits ? Number(digits[0]) : 0;
    return { bucket: 2, numeric: num, text: lower };
  }

  if (lower.includes('college') || lower.includes('diploma')) {
    return { bucket: 3, numeric: 0, text: lower };
  }

  if (lower.includes('bachelor') || /^b\.?(sc|a|ed|tech)\b/.test(lower) || lower.includes('undergraduate')) {
    return { bucket: 4, numeric: 0, text: lower };
  }

  if (lower.includes('master') || /^m\.?(sc|a|ed|ba)\b/.test(lower) || lower.includes('postgraduate')) {
    return { bucket: 5, numeric: 0, text: lower };
  }

  if (lower.includes('phd') || lower.includes('doctor')) {
    return { bucket: 6, numeric: 0, text: lower };
  }

  if (lower.includes('continuing')) {
    return { bucket: 7, numeric: 0, text: lower };
  }

  return { bucket: 8, numeric: 0, text: lower };
}

export function compareGradeLevels(a: string, b: string): number {
  const ra = gradeRank(a);
  const rb = gradeRank(b);
  if (ra.bucket !== rb.bucket) return ra.bucket - rb.bucket;
  if (ra.numeric !== rb.numeric) return ra.numeric - rb.numeric;
  return ra.text.localeCompare(rb.text);
}

export function classifyGradeTier(grade: string): GradeTierGroup {
  const lower = grade.trim().toLowerCase();
  if (lower.includes('kindergarten') || /^kg\b/.test(lower) || lower.includes('nursery')) {
    return 'primary';
  }
  const gradeMatch = lower.match(/^grade\s*(\d+)/);
  if (gradeMatch) {
    return Number(gradeMatch[1]) <= 8 ? 'primary' : 'secondary';
  }
  return 'higher';
}

export function buildDateRangeSlug(startDate: string, endDate: string): string {
  if (!startDate && !endDate) return 'all-dates';
  if (startDate && endDate) return `${startDate}_to_${endDate}`;
  if (startDate) return `from_${startDate}`;
  return `until_${endDate}`;
}
