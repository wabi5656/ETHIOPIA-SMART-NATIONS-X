import type { AttendanceRecord, FeeInvoice, MarkEntry } from '../types/uems.ts';

export function formatCurrency(amount: number, currency: 'ETB' | 'USD' = 'ETB'): string {
  return `${currency} ${amount.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function computeLetterGrade(percent: number): { letter: string; points: number } {
  if (percent >= 90) return { letter: 'A', points: 4.0 };
  if (percent >= 85) return { letter: 'A-', points: 3.7 };
  if (percent >= 80) return { letter: 'B+', points: 3.4 };
  if (percent >= 75) return { letter: 'B', points: 3.0 };
  if (percent >= 70) return { letter: 'B-', points: 2.7 };
  if (percent >= 65) return { letter: 'C+', points: 2.4 };
  if (percent >= 60) return { letter: 'C', points: 2.0 };
  if (percent >= 50) return { letter: 'D', points: 1.0 };
  return { letter: 'F', points: 0.0 };
}

export function computeStudentMetrics(
  studentId: string,
  marks: MarkEntry[],
  attendance: AttendanceRecord[],
  invoices: FeeInvoice[],
) {
  const stuMarks = marks.filter((m) => m.studentId === studentId);
  let averagePercent = 0;
  let gpa = 0;
  if (stuMarks.length > 0) {
    const percents = stuMarks.map((m) => (m.maxScore > 0 ? (m.score / m.maxScore) * 100 : 0));
    averagePercent = percents.reduce((sum, p) => sum + p, 0) / percents.length;
    const totalPoints = percents.reduce((sum, p) => sum + computeLetterGrade(p).points, 0);
    gpa = totalPoints / percents.length;
  }

  const stuAttendance = attendance.filter((a) => a.studentId === studentId);
  const presentCount = stuAttendance.filter((a) => a.status === 'Present' || a.status === 'Late').length;
  const attendancePercent = stuAttendance.length > 0 ? Math.round((presentCount / stuAttendance.length) * 100) : 100;

  const stuInvoices = invoices.filter((i) => i.studentId === studentId);
  const totalDue = stuInvoices.reduce((s, i) => s + i.amountDue, 0);
  const totalPaid = stuInvoices.reduce((s, i) => s + i.amountPaid, 0);
  const outstandingBalance = Math.max(0, totalDue - totalPaid);

  return {
    markCount: stuMarks.length,
    averagePercent: Number(averagePercent.toFixed(1)),
    gpa: Number(gpa.toFixed(2)),
    attendancePercent,
    outstandingBalance,
  };
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (formulaSafe.includes(',') || formulaSafe.includes('"') || formulaSafe.includes('\n')) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | undefined)[][]) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
