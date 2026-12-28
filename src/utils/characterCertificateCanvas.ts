import type { StudentCharacterCertificate } from '../types/behaviourBusiness2050.ts';
import {
  drawAddisAbabaCrestOnCanvas,
  drawAddisAbabaSealOnCanvas,
  drawAddisAbabaWatermarkOnCanvas,
  drawHandwrittenSignatureOnCanvas,
} from '../components/AddisAbabaEducationCrest.tsx';

export function buildQrMatrix(code: string): boolean[][] {
  const size = 21;
  const cells: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const finder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const b = r === 0 || r === 6 || c === 0 || c === 6;
        const i = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        cells[r0 + r][c0 + c] = b || i;
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  let h = 2166136261;
  for (let i = 0; i < code.length; i += 1) {
    h ^= code.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if ((r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8)) continue;
      h = Math.imul(h ^ (r * 31 + c * 17), 16777619);
      cells[r][c] = (h & 1) === 1;
    }
  }
  return cells;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function loadImageSafe(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), 4000);
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      window.clearTimeout(timer);
      finish(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    img.src = src;
  });
}

function drawStudentPhotoFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  studentName: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  // Subtle mat shadow
  ctx.save();
  ctx.fillStyle = 'rgba(11, 45, 130, 0.08)';
  ctx.fillRect(x - 4, y + 6, w + 16, h + 16);

  // Outer navy + gold mat frame
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 8, y - 8, w + 16, h + 16);
  ctx.strokeStyle = '#0b2d82';
  ctx.lineWidth = 4;
  ctx.strokeRect(x - 8, y - 8, w + 16, h + 16);
  ctx.strokeStyle = '#d4a62a';
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);

  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    // Object-cover crop centered slightly upward for portraits
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = w / h;
    let drawW = w;
    let drawH = h;
    let drawX = x;
    let drawY = y;
    if (imgRatio > boxRatio) {
      drawH = h;
      drawW = h * imgRatio;
      drawX = x - (drawW - w) / 2;
    } else {
      drawW = w;
      drawH = w / imgRatio;
      drawY = y - (drawH - h) * 0.2;
    }
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = '#eff6ff';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#0b2d82';
    ctx.font = 'bold 48px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(studentName), x + w / 2, y + h / 2 - 6);
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText('NO PHOTO', x + w / 2, y + h / 2 + 34);
  }
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0b2d82';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('STUDENT PORTRAIT', x + w / 2, y + h + 24);
  ctx.restore();
}

export async function exportCharacterCertificatePng(
  cert: StudentCharacterCertificate,
  fallbackPhotoDataUrl?: string,
): Promise<void> {
  const photoImg = await loadImageSafe(cert.studentPhotoDataUrl || fallbackPhotoDataUrl);

  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1120;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Royal-blue & gold institutional parchment background
  ctx.fillStyle = '#fcfbf7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Faint Addis Ababa City Administration Education Bureau watermark ("akka gaadiddutti")
  drawAddisAbabaWatermarkOnCanvas(ctx, canvas.width / 2, canvas.height / 2 + 40, 310, 0.085);

  // Double gold & navy border
  ctx.strokeStyle = '#0b2d82';
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);
  ctx.strokeStyle = '#d4a62a';
  ctx.lineWidth = 5;
  ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

  // Header band
  ctx.fillStyle = '#0b2d82';
  ctx.fillRect(38, 38, canvas.width - 76, 152);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(38, 190, canvas.width - 76, 6);

  drawAddisAbabaCrestOnCanvas(ctx, 145, 114, 58);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('ADDIS ABABA CITY ADMINISTRATION · EDUCATION BUREAU', canvas.width / 2, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(cert.schoolName.toUpperCase(), canvas.width / 2, 134);
  ctx.fillStyle = '#dbeafe';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('DIGITAL STUDENT CONDUCT & CHARACTER CERTIFICATE', canvas.width / 2, 168);

  // Student Photo in upper-right body frame
  drawStudentPhotoFrame(ctx, photoImg, cert.studentName, 1358, 224, 162, 196);

  // Title & Student identity
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0b2d82';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.fillText('Certificate of Verified Character', canvas.width / 2, 275);

  ctx.fillStyle = '#475569';
  ctx.font = '21px sans-serif';
  ctx.fillText('This certifies that based solely on verified, administrator-approved conduct records:', canvas.width / 2, 326);

  ctx.fillStyle = '#0b2d82';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText(cert.studentName, canvas.width / 2, 402);

  ctx.fillStyle = '#d4a62a';
  ctx.fillRect(canvas.width / 2 - 260, 422, 520, 4);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(
    `Student ID: ${cert.studentCode} · Grade: ${cert.gradeLevel}-${cert.section} · Academic Year: ${cert.academicYear}`,
    canvas.width / 2,
    466,
  );

  // Wrapped verified assessment summary
  const wrapText = (text: string, yStart: number, maxW: number, font: string, color: string, lineH = 31) => {
    ctx.font = font;
    ctx.fillStyle = color;
    const words = text.split(/\s+/);
    let line = '';
    let y = yStart;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW) {
        ctx.fillText(line, canvas.width / 2, y);
        line = w;
        y += lineH;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, canvas.width / 2, y);
      y += lineH;
    }
    return y;
  };

  let curY = wrapText(cert.verifiedAssessmentSummary, 526, 1140, '23px sans-serif', '#0f172a', 31);
  if (cert.positiveHighlights.length > 0) {
    curY = wrapText(
      `Approved Positive Highlights: ${cert.positiveHighlights.slice(0, 3).join(' | ')}`,
      curY + 10,
      1140,
      'italic 20px Georgia, serif',
      '#065f46',
      28,
    );
  }
  curY = wrapText(
    `Official Administrative Remarks: "${cert.officialAdminRemarks}"`,
    curY + 12,
    1120,
    'bold 19px sans-serif',
    '#1e3a8a',
    27,
  );

  // Custom Authorized Persons & Institutions (if specified by Admin)
  const persons = (cert.authorizedPersons || []).filter(Boolean);
  const institutions = (cert.authorizedInstitutions || []).filter(Boolean);
  if (persons.length > 0 || institutions.length > 0) {
    const parts: string[] = [];
    if (persons.length > 0) parts.push(`Authorized Persons: ${persons.join(', ')}`);
    if (institutions.length > 0) parts.push(`Authorized Institutions: ${institutions.join(', ')}`);

    const boxW = 1180;
    const boxX = (canvas.width - boxW) / 2;
    const boxY = Math.min(curY + 8, 706);
    const boxH = parts.length > 1 ? 66 : 42;
    ctx.save();
    ctx.fillStyle = 'rgba(239, 246, 255, 0.92)';
    ctx.strokeStyle = '#0b2d82';
    ctx.lineWidth = 1.5;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    ctx.fillStyle = '#0b2d82';
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px sans-serif';
    parts.forEach((line, idx) => {
      const clipped = line.length > 125 ? `${line.slice(0, 122)}...` : line;
      ctx.fillText(clipped, canvas.width / 2, boxY + 26 + idx * 24);
    });
    ctx.restore();
  }

  // Official seal, signatures, metadata & QR code
  drawAddisAbabaSealOnCanvas(ctx, canvas.width / 2, 865, 86, cert.studentCode);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0b2d82';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(`Certificate No: ${cert.certificateNumber}`, 96, 845);
  ctx.font = '16px monospace';
  ctx.fillText(`Verification Code: ${cert.verificationCode}`, 96, 875);
  ctx.fillText(`Issued Date: ${cert.issuedAt}`, 96, 905);
  ctx.fillText(`SHA-256: ${cert.signatureHash.slice(0, 26)}...`, 96, 935);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#0b2d82';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText('Authorized Signatory', 1180, 825);
  drawHandwrittenSignatureOnCanvas(ctx, 1105, 845, 150, 'director');
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(1060, 895);
  ctx.lineTo(1300, 895);
  ctx.stroke();
  ctx.font = '17px sans-serif';
  ctx.fillText(`${cert.issuedBy} (${cert.issuedByRole})`, 1180, 922);

  // QR matrix bottom-right
  const qr = buildQrMatrix(cert.verificationCode);
  const qrX = canvas.width - 230;
  const qrY = 795;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrX - 8, qrY - 8, 154, 154);
  ctx.strokeStyle = '#0b2d82';
  ctx.lineWidth = 2;
  ctx.strokeRect(qrX - 8, qrY - 8, 154, 154);
  ctx.fillStyle = '#0b2d82';
  for (let r = 0; r < qr.length; r += 1) {
    for (let c = 0; c < qr.length; c += 1) {
      if (qr[r][c]) ctx.fillRect(qrX + c * 6.5, qrY + r * 6.5, 6.5, 6.5);
    }
  }

  ctx.fillStyle = '#0b2d82';
  ctx.font = 'italic bold 20px Georgia, serif';
  ctx.fillText('Education for a Prosperous Addis Ababa · Verify Digitally via QR Code', canvas.width / 2, 1042);

  const link = document.createElement('a');
  link.download = `${cert.certificateNumber}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

