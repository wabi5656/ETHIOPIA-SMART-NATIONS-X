export type GradingSystemId = 'ethiopian_letter' | 'gpa_4' | 'honors_pct' | 'competency';

export interface GradingSystemOption {
  id: GradingSystemId;
  label: string;
  shortLabel: string;
}

export const GRADING_SYSTEMS: GradingSystemOption[] = [
  { id: 'ethiopian_letter', label: 'Ethiopian Letter (A–F)', shortLabel: 'Letter (A–F)' },
  { id: 'gpa_4', label: 'University GPA (4.0 Scale)', shortLabel: 'GPA (4.0)' },
  { id: 'honors_pct', label: 'Honors Classification', shortLabel: 'Honors' },
  { id: 'competency', label: 'Competency / TVET', shortLabel: 'Competency' },
];

export const CLASS_QUICK_PRESETS: string[] = [
  'Kindergarten',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  '11S1',
  '11S2',
  '11S3',
  '11N1',
  '11N2',
  '11N3',
  'Grade 12',
  '12S1',
  '12S2',
  '12S3',
  '12S4',
  '12N1',
  '12N2',
  '12N3',
  '12N4',
  'TVET',
  'College',
  "Bachelor's Degree",
  "Master's Degree",
  'PhD',
  'Continuing Education',
];

export const SECTION_QUICK_PRESETS: string[] = [
  'S1',
  'S2',
  'S3',
  'S4',
  'N1',
  'N2',
  'N3',
  'N4',
  'A',
  'B',
  'C',
  'D',
  '12S1',
  '12S2',
  '12S3',
  '12N1',
  '12N2',
  '12N3',
];

export const STREAM_CLASS_CHIPS: string[] = [
  '12S1',
  '12S2',
  '12S3',
  '12N1',
  '12N2',
  '12N3',
];

/**
 * Returns true strictly for Grade 12 and above (12, 12S1, 12N2, Grade 12,
 * TVET, College, University, Bachelor's, Master's, PhD, Diploma, etc.).
 * Returns false for Kindergarten and Grades 1–11.
 */
export function isGrade12OrAbove(gradeLevel?: string, section?: string): boolean {
  const combined = `${gradeLevel || ''} ${section || ''}`.trim().toLowerCase();
  if (!combined) return false;

  if (
    /\b(tvet|college|university|bachelor|master|phd|diploma|degree|continuing|year\s*[1-9]|postgrad|undergrad)\b/.test(
      combined,
    )
  ) {
    return true;
  }

  // Match explicit numeric grade e.g. "Grade 12", "12S1", "12 N2", "G12", "12"
  const numMatch = combined.match(/(?:grade\s*|g\s*|^|\s)(1[0-2]|[1-9])(?:\s|[snabce-z]|$)/i);
  if (numMatch) {
    const n = Number(numMatch[1]);
    return n >= 12;
  }

  return false;
}

export function detectStreamLabel(gradeLevel?: string, section?: string): string {
  const combined = `${gradeLevel || ''} ${section || ''}`.toUpperCase();
  if (/1[12]\s*S\d*|\bSOCIAL\b|\bS[1-9]\b/.test(combined)) return 'Social Science';
  if (/1[12]\s*N\d*|\bNATURAL\b|\bN[1-9]\b/.test(combined)) return 'Natural Science';
  if (/\bTVET\b|\bCOLLEGE\b/.test(combined)) return 'Technical & Vocational';
  if (/\bBACHELOR|MASTER|PHD|UNIVERSITY\b/.test(combined)) return 'Higher Education';
  return 'General Education';
}

export function formatGradeBySystem(
  score: number | null | undefined,
  system: GradingSystemId,
): string {
  if (score === null || score === undefined || Number.isNaN(score)) return '—';
  const pct = Math.max(0, Math.min(100, score));

  if (system === 'gpa_4') {
    if (pct >= 90) return '4.00';
    if (pct >= 85) return '3.75';
    if (pct >= 80) return '3.50';
    if (pct >= 75) return '3.00';
    if (pct >= 70) return '2.75';
    if (pct >= 65) return '2.50';
    if (pct >= 60) return '2.00';
    if (pct >= 50) return '1.50';
    if (pct >= 40) return '1.00';
    return '0.00';
  }

  if (system === 'honors_pct') {
    if (pct >= 90) return 'High Distinction';
    if (pct >= 80) return 'Distinction';
    if (pct >= 70) return 'Credit';
    if (pct >= 50) return 'Pass';
    return 'Fail';
  }

  if (system === 'competency') {
    if (pct >= 85) return 'Exemplary';
    if (pct >= 65) return 'Competent';
    if (pct >= 50) return 'Developing';
    return 'Needs Support';
  }

  // Default: Ethiopian Letter (A-F)
  if (pct >= 90) return 'A+';
  if (pct >= 85) return 'A';
  if (pct >= 80) return 'A-';
  if (pct >= 75) return 'B+';
  if (pct >= 70) return 'B';
  if (pct >= 65) return 'B-';
  if (pct >= 60) return 'C+';
  if (pct >= 50) return 'C';
  if (pct >= 45) return 'C-';
  if (pct >= 40) return 'D';
  return 'F';
}
