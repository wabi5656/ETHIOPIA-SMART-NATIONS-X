import {
  detectStreamLabel,
  formatGradeBySystem,
  GRADING_SYSTEMS,
  type GradingSystemId,
} from './academicGrading.ts';
import {
  drawAddisAbabaCrestOnCanvas,
  drawAddisAbabaSealOnCanvas,
  drawAddisAbabaWatermarkOnCanvas,
  drawCitySkylineOnCanvas,
  drawGoldenLaurelOnCanvas,
  drawHandwrittenSignatureOnCanvas,
} from '../components/AddisAbabaEducationCrest.tsx';

export interface ReportCardCanvasData {
  verificationCode: string;
  generatedAt: string;
  school: { name: string; region: string; schoolCode: string };
  student: {
    studentCode: string;
    fullName: string;
    gradeLevel: string;
    section: string;
    academicYear: string;
    photoDataUrl: string | null;
  };
  page1Academic: {
    subjects: Array<{
      subjectName: string;
      semester1Score: number | null;
      semester2Score: number | null;
      subjectAverage: number | null;
    }>;
    overallAverage: number | null;
    finalResult: string;
  };
  page2ConductAndApproval: {
    attendance: {
      totalDays: number;
      presentDays: number;
      absentDays: number;
      attendancePercent: number;
    };
    conductGrade: string;
    teacherComment: string;
    directorName: string;
    approvedAt: string;
  };
}

function buildQrMatrix(code: string): boolean[][] {
  const size = 21;
  const cells: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        cells[r0 + r][c0 + c] = border || inner;
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);
  let hash = 2166136261;
  for (let i = 0; i < code.length; i += 1) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if ((r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8)) continue;
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      cells[r][c] = (hash & 1) === 1;
    }
  }
  return cells;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTopCornerRibbons(ctx: CanvasRenderingContext2D, ox: number, w: number) {
  // Top-left swooping royal-blue & gold ribbon
  ctx.save();
  ctx.fillStyle = '#d4a62a';
  ctx.beginPath();
  ctx.moveTo(ox, 20);
  ctx.lineTo(ox + 150, 20);
  ctx.quadraticCurveTo(ox + 58, 74, ox, 146);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0b2d82';
  ctx.beginPath();
  ctx.moveTo(ox, 20);
  ctx.lineTo(ox + 132, 20);
  ctx.quadraticCurveTo(ox + 48, 66, ox, 128);
  ctx.closePath();
  ctx.fill();

  // Top-right swooping royal-blue & gold ribbon
  ctx.fillStyle = '#d4a62a';
  ctx.beginPath();
  ctx.moveTo(ox + w, 20);
  ctx.lineTo(ox + w - 150, 20);
  ctx.quadraticCurveTo(ox + w - 58, 74, ox + w, 146);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0b2d82';
  ctx.beginPath();
  ctx.moveTo(ox + w, 20);
  ctx.lineTo(ox + w - 132, 20);
  ctx.quadraticCurveTo(ox + w - 48, 66, ox + w, 128);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBottomWaves(ctx: CanvasRenderingContext2D, ox: number, w: number, bottomY: number) {
  ctx.save();
  // Gold wave backing
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.moveTo(ox, bottomY);
  ctx.lineTo(ox, bottomY - 92);
  ctx.quadraticCurveTo(ox + w * 0.25, bottomY - 12, ox + w * 0.56, bottomY - 56);
  ctx.quadraticCurveTo(ox + w * 0.82, bottomY - 96, ox + w, bottomY - 38);
  ctx.lineTo(ox + w, bottomY);
  ctx.closePath();
  ctx.fill();

  // Deep royal-blue foreground wave
  ctx.fillStyle = '#0b2d82';
  ctx.beginPath();
  ctx.moveTo(ox, bottomY);
  ctx.lineTo(ox, bottomY - 68);
  ctx.quadraticCurveTo(ox + w * 0.28, bottomY + 6, ox + w * 0.62, bottomY - 40);
  ctx.quadraticCurveTo(ox + w * 0.86, bottomY - 72, ox + w, bottomY - 22);
  ctx.lineTo(ox + w, bottomY);
  ctx.closePath();
  ctx.fill();

  // Slim bright gold accent strip
  ctx.fillStyle = '#facc15';
  ctx.fillRect(ox, bottomY - 6, w, 6);
  ctx.restore();
}

function drawEthiopianFlag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const sh = h / 3;
  ctx.fillStyle = '#078930';
  ctx.fillRect(x, y, w, sh);
  ctx.fillStyle = '#fcdd09';
  ctx.fillRect(x, y + sh, w, sh);
  ctx.fillStyle = '#da121a';
  ctx.fillRect(x, y + sh * 2, w, sh);
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, h * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#0f47af';
  ctx.fill();
  ctx.strokeStyle = '#fcdd09';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  const cx = x + w / 2;
  const cy = y + h / 2;
  const outer = h * 0.19;
  const inner = h * 0.08;
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
}

export async function exportTwoSidedReportCardPng(
  rc: ReportCardCanvasData,
  showGrades: boolean,
  gradingSystem: GradingSystemId,
): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 2200;
  canvas.height = 1480;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const royal = '#0b2d82';
  const gold = '#d4a62a';
  const sky = '#edf4fc';
  const cardW = 1070;
  const cardH = 1440;
  const topY = 20;
  const bottomY = topY + cardH;

  // Backdrop
  ctx.fillStyle = '#dbe7f6';
  ctx.fillRect(0, 0, 2200, 1480);

  // ---------- FRONT SIDE (LEFT) ----------
  const fx = 20;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(fx, topY, cardW, cardH);

  // Soft corner background tint
  const frontGrad = ctx.createLinearGradient(fx, topY, fx + cardW, bottomY);
  frontGrad.addColorStop(0, '#f8fbff');
  frontGrad.addColorStop(0.5, '#ffffff');
  frontGrad.addColorStop(1, '#eef5ff');
  ctx.fillStyle = frontGrad;
  ctx.fillRect(fx, topY, cardW, cardH);

  // Faint centered Addis Ababa City Administration Education Bureau watermark ("akka gaadiddutti")
  drawAddisAbabaWatermarkOnCanvas(ctx, fx + cardW / 2, topY + cardH / 2 + 20, 320, 0.085);

  drawTopCornerRibbons(ctx, fx, cardW);
  drawBottomWaves(ctx, fx, cardW, bottomY);

  // Outer royal-blue frame border
  ctx.strokeStyle = royal;
  ctx.lineWidth = 4;
  ctx.strokeRect(fx, topY, cardW, cardH);

  // Header: Crest + Amharic/English Title + Ethiopian Flag
  drawAddisAbabaCrestOnCanvas(ctx, fx + 148, 128, 66);

  ctx.textAlign = 'center';
  ctx.fillStyle = royal;
  ctx.font = 'bold 31px sans-serif';
  ctx.fillText('የአዲስ አበባ ከተማ አስተዳደር', fx + cardW / 2, 96);
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('ADDIS ABABA CITY ADMINISTRATION', fx + cardW / 2, 134);
  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('Education Bureau', fx + cardW / 2, 168);

  drawEthiopianFlag(ctx, fx + 855, 76, 162, 104);

  // Title pill
  roundRectPath(ctx, fx + 275, 190, 520, 56, 28);
  ctx.fillStyle = royal;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 32px sans-serif';
  ctx.fillText('Student Report Card', fx + cardW / 2, 229);

  // School name italic subtitle with flanking blue lines
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(fx + 140, 272);
  ctx.lineTo(fx + 275, 272);
  ctx.moveTo(fx + 795, 272);
  ctx.lineTo(fx + 930, 272);
  ctx.stroke();
  ctx.fillStyle = royal;
  ctx.font = 'italic bold 27px Georgia, serif';
  ctx.fillText(rc.school.name, fx + cardW / 2, 281);

  // Student photo frame
  const phX = fx + 45;
  const phY = 298;
  ctx.fillStyle = sky;
  roundRectPath(ctx, phX, phY, 190, 225, 10);
  ctx.fill();
  ctx.strokeStyle = royal;
  ctx.lineWidth = 4;
  ctx.stroke();

  if (rc.student.photoDataUrl) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        ctx.save();
        roundRectPath(ctx, phX + 3, phY + 3, 184, 219, 8);
        ctx.clip();
        ctx.drawImage(img, phX + 3, phY + 3, 184, 219);
        ctx.restore();
        resolve();
      };
      img.onerror = () => resolve();
      img.src = rc.student.photoDataUrl!;
    });
  } else {
    ctx.fillStyle = royal;
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center';
    const initials = rc.student.fullName
      .split(' ')
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('');
    ctx.fillText(initials, phX + 95, phY + 125);
  }

  // Metadata 2-column grid with aligned colons
  ctx.textAlign = 'left';
  const stream = detectStreamLabel(rc.student.gradeLevel, rc.student.section);
  const leftMeta = [
    ['Student Name', rc.student.fullName],
    ['Student ID', rc.student.studentCode],
    ['School Name', rc.school.name],
    ['Grade', `${rc.student.gradeLevel} - ${rc.student.section}`],
    ['Stream', stream],
  ];
  const rightMeta = [
    ['Academic Year', rc.student.academicYear],
    ['Semester 1', '1st Semester'],
    ['Semester 2', '2nd Semester'],
    ['Average', rc.page1Academic.overallAverage !== null ? rc.page1Academic.overallAverage.toFixed(2) : '—'],
    ['Result', rc.page1Academic.finalResult],
  ];
  leftMeta.forEach(([k, v], i) => {
    const yy = 340 + i * 38;
    ctx.fillStyle = royal;
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(k, fx + 260, yy);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(`: ${v}`.slice(0, 32), fx + 398, yy);
  });
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(fx + 695, 314);
  ctx.lineTo(fx + 695, 514);
  ctx.stroke();
  rightMeta.forEach(([k, v], i) => {
    const yy = 340 + i * 38;
    ctx.fillStyle = royal;
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(k, fx + 712, yy);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(`: ${v}`.slice(0, 22), fx + 855, yy);
  });

  // Subject table (translucent white rows so watermark shows faintly through)
  const tbX = fx + 40;
  const tbY = 555;
  const tbW = 990;
  const sysLabel = GRADING_SYSTEMS.find((g) => g.id === gradingSystem)?.shortLabel || 'Grade';

  ctx.fillStyle = royal;
  ctx.fillRect(tbX, tbY, tbW, 82);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px sans-serif';

  ctx.fillText('No.', tbX + 35, tbY + 49);
  ctx.textAlign = 'left';
  ctx.fillText('Subject', tbX + 85, tbY + 49);
  ctx.textAlign = 'center';

  if (showGrades) {
    ctx.fillText('Semester 1', tbX + 470, tbY + 29);
    ctx.fillText('Semester 2', tbX + 685, tbY + 29);
    ctx.fillText('Average', tbX + 895, tbY + 29);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('Score (/100)', tbX + 422, tbY + 64);
    ctx.fillText(sysLabel, tbX + 518, tbY + 64);
    ctx.fillText('Score (/100)', tbX + 637, tbY + 64);
    ctx.fillText(sysLabel, tbX + 733, tbY + 64);
    ctx.fillText('Score', tbX + 850, tbY + 64);
    ctx.fillText(sysLabel, tbX + 940, tbY + 64);
  } else {
    ctx.fillText('Semester 1 (/100)', tbX + 485, tbY + 49);
    ctx.fillText('Semester 2 (/100)', tbX + 695, tbY + 49);
    ctx.fillText('Average (/100)', tbX + 895, tbY + 49);
  }

  const subjects = rc.page1Academic.subjects.slice(0, 10);
  let rowY = tbY + 82;
  subjects.forEach((s, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.86)' : 'rgba(237,244,252,0.86)';
    ctx.fillRect(tbX, rowY, tbW, 48);
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tbX, rowY, tbW, 48);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 19px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(idx + 1), tbX + 35, rowY + 31);
    ctx.textAlign = 'left';
    ctx.fillText(s.subjectName.slice(0, 26), tbX + 85, rowY + 31);
    ctx.textAlign = 'center';
    if (showGrades) {
      ctx.fillText(s.semester1Score !== null ? s.semester1Score.toFixed(2) : '—', tbX + 422, rowY + 31);
      ctx.fillStyle = royal;
      ctx.fillText(formatGradeBySystem(s.semester1Score, gradingSystem), tbX + 518, rowY + 31);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(s.semester2Score !== null ? s.semester2Score.toFixed(2) : '—', tbX + 637, rowY + 31);
      ctx.fillStyle = royal;
      ctx.fillText(formatGradeBySystem(s.semester2Score, gradingSystem), tbX + 733, rowY + 31);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(s.subjectAverage !== null ? s.subjectAverage.toFixed(2) : '—', tbX + 850, rowY + 31);
      ctx.fillStyle = royal;
      ctx.fillText(formatGradeBySystem(s.subjectAverage, gradingSystem), tbX + 940, rowY + 31);
    } else {
      ctx.fillText(s.semester1Score !== null ? s.semester1Score.toFixed(2) : '—', tbX + 485, rowY + 31);
      ctx.fillText(s.semester2Score !== null ? s.semester2Score.toFixed(2) : '—', tbX + 695, rowY + 31);
      ctx.fillText(s.subjectAverage !== null ? s.subjectAverage.toFixed(2) : '—', tbX + 895, rowY + 31);
    }
    rowY += 48;
  });

  // Overall average bar
  ctx.fillStyle = '#dbeafe';
  ctx.fillRect(tbX, rowY, tbW, 50);
  ctx.strokeStyle = royal;
  ctx.lineWidth = 2;
  ctx.strokeRect(tbX, rowY, tbW, 50);
  ctx.fillStyle = royal;
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Overall Average', tbX + 85, rowY + 33);
  ctx.textAlign = 'right';
  const ovText =
    rc.page1Academic.overallAverage !== null
      ? showGrades
        ? `${rc.page1Academic.overallAverage.toFixed(2)} (${formatGradeBySystem(rc.page1Academic.overallAverage, gradingSystem)})`
        : `${rc.page1Academic.overallAverage.toFixed(2)}`
      : '—';
  ctx.fillText(ovText, tbX + tbW - 24, rowY + 33);

  // Remarks box
  roundRectPath(ctx, fx + 40, 1130, 345, 118, 16);
  ctx.fillStyle = 'rgba(240, 247, 255, 0.9)';
  ctx.fill();
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = royal;
  ctx.textAlign = 'left';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('Remarks:', fx + 58, 1164);
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillStyle = '#1e3a8a';
  ctx.fillText('Very Good Performance.', fx + 58, 1198);
  ctx.fillText('Keep up the good work!', fx + 58, 1226);

  // Circular blue Addis Ababa City Admin Education Bureau seal
  drawAddisAbabaSealOnCanvas(ctx, fx + 530, 1235, 92, rc.school.schoolCode);

  // Signatures with realistic blue-ink handwriting
  ctx.fillStyle = royal;
  ctx.textAlign = 'center';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText('Prepared By:', fx + 748, 1172);
  ctx.fillText('Approved By:', fx + 938, 1172);
  drawHandwrittenSignatureOnCanvas(ctx, fx + 688, 1196, 120, 'head');
  drawHandwrittenSignatureOnCanvas(ctx, fx + 878, 1196, 120, 'director');
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(fx + 670, 1236);
  ctx.lineTo(fx + 826, 1236);
  ctx.moveTo(fx + 860, 1236);
  ctx.lineTo(fx + 1016, 1236);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('Head of School', fx + 748, 1260);
  ctx.fillText('Director, Education Bureau', fx + 938, 1260);

  // QR code bottom-left
  const qr = buildQrMatrix(rc.verificationCode);
  const qrX = fx + 46;
  const qrY = 1272;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrX - 6, qrY - 6, 128, 128);
  ctx.fillStyle = '#0f172a';
  for (let r = 0; r < qr.length; r += 1) {
    for (let c = 0; c < qr.length; c += 1) {
      if (qr[r][c]) ctx.fillRect(qrX + c * 5.5, qrY + r * 5.5, 5.5, 5.5);
    }
  }

  // Bottom tagline & date
  ctx.fillStyle = '#ffffff';
  ctx.font = 'italic bold 25px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Education for a Prosperous Addis Ababa', fx + 530, 1424);
  ctx.fillStyle = royal;
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Date: ${rc.page2ConductAndApproval.approvedAt}`, fx + cardW - 28, 1384);

  // ---------- BACK SIDE (RIGHT) ----------
  const bx = 1110;
  const backGrad = ctx.createLinearGradient(bx, topY, bx, bottomY);
  backGrad.addColorStop(0, '#eaf4ff');
  backGrad.addColorStop(0.5, '#f6fbff');
  backGrad.addColorStop(1, '#dbeafe');
  ctx.fillStyle = backGrad;
  ctx.fillRect(bx, topY, cardW, cardH);

  // Faint centered Addis Ababa City Administration Education Bureau watermark behind Side 2
  drawAddisAbabaWatermarkOnCanvas(ctx, bx + cardW / 2, topY + cardH / 2 + 20, 320, 0.08);

  drawTopCornerRibbons(ctx, bx, cardW);
  drawCitySkylineOnCanvas(ctx, bx + 280, bottomY - 175, 770, 120);
  drawBottomWaves(ctx, bx, cardW, bottomY);

  ctx.strokeStyle = royal;
  ctx.lineWidth = 4;
  ctx.strokeRect(bx, topY, cardW, cardH);

  // Header pill
  roundRectPath(ctx, bx + 115, 54, 840, 66, 33);
  ctx.fillStyle = royal;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('Student Conduct & Behaviour Record', bx + cardW / 2, 99);

  // 3 Conduct Rows with overlapping circular badges
  const conductRows = [
    {
      label: 'Excellent Conduct',
      color: '#16a34a',
      bg: '#dcfce7',
      mark: '✓',
      sub: 'Respect for teachers, good behaviour,',
      sub2: 'team work and responsibility.',
    },
    {
      label: 'Needs Improvement',
      color: '#eab308',
      bg: '#fef9c3',
      mark: '!',
      sub: 'Punctuality, homework and attention',
      sub2: 'in class need improvement.',
    },
    {
      label: 'Conduct Concern',
      color: '#dc2626',
      bg: '#fee2e2',
      mark: '✕',
      sub: 'Some disciplinary issues were recorded.',
      sub2: 'Keep good behaviour.',
    },
  ];
  conductRows.forEach((cr, i) => {
    const cy = 162 + i * 145;
    roundRectPath(ctx, bx + 70, cy, 420, 58, 29);
    ctx.fillStyle = cr.bg;
    ctx.fill();
    ctx.strokeStyle = cr.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(bx + 88, cy + 29, 33, 0, Math.PI * 2);
    ctx.fillStyle = cr.color;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(cr.mark, bx + 88, cy + 41);

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(cr.label, bx + 135, cy + 38);
    ctx.fillStyle = '#1e293b';
    ctx.font = '19px sans-serif';
    ctx.fillText(cr.sub, bx + 125, cy + 88);
    ctx.fillText(cr.sub2, bx + 125, cy + 114);
  });

  // Student Status card with real golden laurel wreath flanking PASSED badge
  const passed =
    rc.page1Academic.overallAverage === null ||
    rc.page1Academic.overallAverage >= 50 ||
    /pass|promot/i.test(rc.page1Academic.finalResult);

  roundRectPath(ctx, bx + 575, 160, 440, 398, 24);
  ctx.fillStyle = 'rgba(219, 234, 254, 0.88)';
  ctx.fill();
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = royal;
  ctx.textAlign = 'center';
  ctx.font = 'bold 29px sans-serif';
  ctx.fillText('Student Status', bx + 795, 214);

  drawGoldenLaurelOnCanvas(ctx, bx + 795, 344, 118);

  ctx.beginPath();
  ctx.arc(bx + 795, 294, 46, 0, Math.PI * 2);
  ctx.fillStyle = passed ? '#059669' : '#d97706';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText(passed ? '✓' : '!', bx + 795, 311);

  roundRectPath(ctx, bx + 675, 355, 240, 68, 22);
  ctx.fillStyle = passed ? '#059669' : '#d97706';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(passed ? 'PASSED' : 'REVIEW', bx + 795, 403);

  ctx.fillStyle = royal;
  ctx.font = 'italic bold 36px Georgia, serif';
  ctx.fillText(passed ? 'Well Done!' : 'Keep Improving', bx + 795, 502);

  // Attendance Record Table
  const atX = bx + 55;
  const atY = 618;
  const atW = 960;
  ctx.fillStyle = royal;
  roundRectPath(ctx, atX, atY, atW, 60, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 31px sans-serif';
  ctx.fillText('Attendance Record', atX + atW / 2, atY + 41);

  const attRows = [
    ['Total School Days', String(rc.page2ConductAndApproval.attendance.totalDays)],
    ['Days Present', String(rc.page2ConductAndApproval.attendance.presentDays)],
    ['Days Absent', String(rc.page2ConductAndApproval.attendance.absentDays)],
    ['Attendance Rate', `${rc.page2ConductAndApproval.attendance.attendancePercent.toFixed(2)}%`],
  ];
  attRows.forEach(([k, v], i) => {
    const ry = atY + 60 + i * 58;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.9)' : 'rgba(237,244,252,0.9)';
    ctx.fillRect(atX, ry, atW, 58);
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2;
    ctx.strokeRect(atX, ry, atW, 58);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText(k, atX + 36, ry + 38);
    ctx.textAlign = 'center';
    ctx.fillText(v, atX + 760, ry + 38);
  });

  // Teacher's Final Comment
  const tcY = 955;
  roundRectPath(ctx, atX, tcY, atW, 186, 18);
  ctx.fillStyle = 'rgba(248,251,255,0.92)';
  ctx.fill();
  ctx.strokeStyle = royal;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = royal;
  roundRectPath(ctx, atX, tcY, atW, 52, 16);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText("Teacher's Final Comment", atX + atW / 2, tcY + 37);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px sans-serif';
  const commentWords = (
    rc.page2ConductAndApproval.teacherComment ||
    `${rc.student.fullName} is a hardworking and disciplined student. Keep up the good work!`
  ).split(/\s+/);
  let line = '';
  let cy = tcY + 95;
  for (const w of commentWords) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > atW - 80) {
      ctx.fillText(line, atX + atW / 2, cy);
      line = w;
      cy += 32;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, atX + atW / 2, cy);

  // Student's Remark soft gold card with blue-ink signature
  roundRectPath(ctx, atX, 1170, 580, 170, 18);
  ctx.fillStyle = '#fef3c7';
  ctx.fill();
  ctx.strokeStyle = gold;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = royal;
  ctx.textAlign = 'left';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText("Student's Remark", atX + 28, 1212);
  ctx.fillStyle = '#1e293b';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('I am happy with my performance', atX + 28, 1252);
  ctx.fillText('and I will study harder.', atX + 28, 1280);
  ctx.fillStyle = royal;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Signature:', atX + 28, 1318);
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(atX + 145, 1320);
  ctx.lineTo(atX + 430, 1320);
  ctx.stroke();
  drawHandwrittenSignatureOnCanvas(ctx, atX + 205, 1292, 130, 'student');

  // Together for Quality Education badge
  roundRectPath(ctx, atX + 640, 1185, 320, 118, 22);
  ctx.fillStyle = royal;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'italic bold 28px Georgia, serif';
  ctx.fillText('Together for', atX + 800, 1234);
  ctx.fillText('Quality Education', atX + 800, 1274);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px monospace';
  ctx.fillText(`Verify: ${rc.verificationCode} · Date: ${rc.page2ConductAndApproval.approvedAt}`, bx + cardW / 2, 1424);

  const link = document.createElement('a');
  link.download = `report-card-${rc.student.studentCode}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export async function exportRosterPng(params: {
  schoolName: string;
  gradeLabel: string;
  sectionLabel: string;
  rows: Array<{
    number: string;
    fullName: string;
    studentCode: string;
    gender: string;
    classLabel: string;
    averageText: string;
    gpaText: string;
    attendanceText: string;
  }>;
}): Promise<void> {
  const rowHeight = 46;
  const headerH = 210;
  const width = 1500;
  const height = Math.max(540, headerH + (params.rows.length + 1) * rowHeight + 80);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Faint centered bureau watermark behind roster table
  drawAddisAbabaWatermarkOnCanvas(ctx, width / 2, height / 2 + 40, 220, 0.055);

  // Navy & Gold Header
  ctx.fillStyle = '#0b2d82';
  ctx.fillRect(0, 0, width, 125);
  ctx.fillStyle = '#d4a62a';
  ctx.fillRect(0, 125, width, 6);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('UNIVERSAL EDUCATION MANAGEMENT SYSTEM · OFFICIAL CLASS ROSTER', width / 2, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(params.schoolName.toUpperCase(), width / 2, 92);

  ctx.fillStyle = '#0b2d82';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Class: ${params.gradeLabel} · Section: ${params.sectionLabel}`, 45, 168);
  ctx.textAlign = 'right';
  ctx.font = '18px monospace';
  ctx.fillText(`Total Learners: ${params.rows.length} · ${new Date().toISOString().slice(0, 10)}`, width - 45, 168);

  const cols = [
    { label: '#', x: 45, align: 'left' as const },
    { label: 'Student Name', x: 110, align: 'left' as const },
    { label: 'Student ID', x: 520, align: 'left' as const },
    { label: 'Gender', x: 740, align: 'left' as const },
    { label: 'Class', x: 870, align: 'left' as const },
    { label: 'Average', x: 1120, align: 'right' as const },
    { label: 'GPA', x: 1270, align: 'right' as const },
    { label: 'Attendance', x: 1455, align: 'right' as const },
  ];

  // Table header
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(35, headerH - 18, width - 70, rowHeight);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px sans-serif';
  cols.forEach((c) => {
    ctx.textAlign = c.align;
    ctx.fillText(c.label, c.x, headerH + 12);
  });

  params.rows.forEach((r, idx) => {
    const ry = headerH + 28 + idx * rowHeight;
    ctx.fillStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.88)' : 'rgba(239,246,255,0.88)';
    ctx.fillRect(35, ry, width - 70, rowHeight);
    ctx.strokeStyle = '#bfdbfe';
    ctx.lineWidth = 1;
    ctx.strokeRect(35, ry, width - 70, rowHeight);

    ctx.fillStyle = '#0f172a';
    ctx.font = '17px sans-serif';
    const values = [r.number, r.fullName.slice(0, 28), r.studentCode, r.gender, r.classLabel, r.averageText, r.gpaText, r.attendanceText];
    cols.forEach((c, ci) => {
      ctx.textAlign = c.align;
      ctx.fillText(values[ci], c.x, ry + 30);
    });
  });

  const link = document.createElement('a');
  link.download = `roster-${params.gradeLabel}-${params.sectionLabel}.png`.replace(/[^a-zA-Z0-9._-]/g, '_');
  link.href = canvas.toDataURL('image/png');
  link.click();
}
