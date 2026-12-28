import React from 'react';

/**
 * Addis Ababa City Administration Education Bureau header emblem.
 * Self-contained inline SVG so PNG exports and offline PWA never taint or fail.
 */
export const AddisAbabaCrestSvg: React.FC<{ className?: string }> = ({
  className = 'h-16 w-16 shrink-0',
}) => (
  <svg viewBox="0 0 120 120" className={className} aria-label="Addis Ababa Education Bureau Emblem">
    <defs>
      <linearGradient id="aaGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fde68a" />
        <stop offset="50%" stopColor="#d4a62a" />
        <stop offset="100%" stopColor="#9a6b06" />
      </linearGradient>
      <radialGradient id="aaSkyGrad" cx="50%" cy="40%" r="60%">
        <stop offset="0%" stopColor="#dbeafe" />
        <stop offset="65%" stopColor="#60a5fa" />
        <stop offset="100%" stopColor="#1d4ed8" />
      </radialGradient>
    </defs>
    {/* Outer blue & gold ring */}
    <circle cx="60" cy="60" r="56" fill="#0b2d82" stroke="url(#aaGoldGrad)" strokeWidth="4" />
    <circle cx="60" cy="60" r="46" fill="url(#aaSkyGrad)" stroke="#fde68a" strokeWidth="1.5" />

    {/* Inner dome & monument (Addis Ababa city landmark) */}
    <path d="M26 78 H94 V83 H26 Z" fill="#1e3a8a" />
    <path d="M31 78 V62 H89 V78 Z" fill="#e2e8f0" stroke="#334155" strokeWidth="1" />
    <path d="M38 62 V53 C38 41 82 41 82 53 V62 Z" fill="#f8fafc" stroke="#334155" strokeWidth="1" />
    <path d="M47 46 C47 31 73 31 73 46 Z" fill="#cbd5e1" stroke="#334155" strokeWidth="1" />
    <path d="M55 32 L60 19 L65 32 Z" fill="url(#aaGoldGrad)" />
    <circle cx="60" cy="18" r="2.2" fill="#fde68a" />
    {/* Arches */}
    <path d="M39 78 V67 A4 4 0 0 1 47 67 V78 Z" fill="#1e3a8a" />
    <path d="M55 78 V65 A5 5 0 0 1 65 65 V78 Z" fill="#1e3a8a" />
    <path d="M73 78 V67 A4 4 0 0 1 81 67 V78 Z" fill="#1e3a8a" />
    <rect x="44" y="54" width="4" height="6" rx="1" fill="#1e3a8a" />
    <rect x="52" y="54" width="4" height="6" rx="1" fill="#1e3a8a" />
    <rect x="64" y="54" width="4" height="6" rx="1" fill="#1e3a8a" />
    <rect x="72" y="54" width="4" height="6" rx="1" fill="#1e3a8a" />

    {/* Golden laurel wreath left & right */}
    <g fill="url(#aaGoldGrad)" stroke="#78350f" strokeWidth="0.35">
      {[200, 185, 170, 155, 140, 125].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const x = 60 + Math.cos(rad) * 44;
        const y = 60 + Math.sin(rad) * 44;
        return (
          <ellipse
            key={`l-${deg}`}
            cx={x}
            cy={y}
            rx="4.2"
            ry="2.2"
            transform={`rotate(${deg + 90} ${x} ${y})`}
          />
        );
      })}
      {[-20, -5, 10, 25, 40, 55].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const x = 60 + Math.cos(rad) * 44;
        const y = 60 + Math.sin(rad) * 44;
        return (
          <ellipse
            key={`r-${deg}`}
            cx={x}
            cy={y}
            rx="4.2"
            ry="2.2"
            transform={`rotate(${deg - 90} ${x} ${y})`}
          />
        );
      })}
    </g>

    {/* Top ring text */}
    <text
      x="60"
      y="14"
      textAnchor="middle"
      fontSize="5.4"
      fontWeight="700"
      fill="#fde68a"
      letterSpacing="0.4"
    >
      አዲስ አበባ ትምህርት ቢሮ
    </text>
    {/* Bottom ribbon banner */}
    <path d="M24 91 Q60 104 96 91 L92 100 Q60 111 28 100 Z" fill="url(#aaGoldGrad)" />
    <text x="60" y="100" textAnchor="middle" fontSize="5.6" fontWeight="800" fill="#0b2d82">
      EDUCATION BUREAU
    </text>
  </svg>
);

/**
 * Faint centered watermark emblem ("akka gaadiddutti") placed behind
 * Report Cards and Certificates. Pointer-events disabled so content remains clickable.
 */
export const AddisAbabaWatermarkSvg: React.FC<{
  className?: string;
  opacity?: number;
}> = ({ className = 'h-72 w-72 sm:h-80 sm:w-80', opacity = 0.085 }) => {
  const uid = React.useId().replace(/:/g, '');
  const topId = `aaWmTopArc-${uid}`;
  const botId = `aaWmBotArc-${uid}`;
  return (
    <svg
      viewBox="0 0 320 320"
      className={className}
      style={{ opacity }}
      aria-hidden="true"
    >
      <defs>
        <path id={topId} d="M 38,160 A 122,122 0 1,1 282,160" />
        <path id={botId} d="M 282,160 A 122,122 0 1,1 38,160" />
      </defs>
      {/* Outer concentric seal rings */}
      <circle cx="160" cy="160" r="150" fill="none" stroke="#0b2d82" strokeWidth="6" />
      <circle cx="160" cy="160" r="138" fill="none" stroke="#d4a62a" strokeWidth="3" />
      <circle cx="160" cy="160" r="102" fill="none" stroke="#0b2d82" strokeWidth="3" />
      <circle cx="160" cy="160" r="95" fill="none" stroke="#0b2d82" strokeWidth="1.2" strokeDasharray="4 4" />

      {/* Curved Amharic & English ring text */}
      <text fontSize="15.5" fontWeight="800" fill="#0b2d82" letterSpacing="1">
        <textPath href={`#${topId}`} startOffset="50%" textAnchor="middle">
          አዲስ አበባ ከተማ አስተዳደር ትምህርት ቢሮ
        </textPath>
      </text>
      <text fontSize="11.2" fontWeight="800" fill="#0b2d82" letterSpacing="1.2">
        <textPath href={`#${botId}`} startOffset="50%" textAnchor="middle">
          ADDIS ABABA CITY ADMINISTRATION EDUCATION BUREAU
        </textPath>
      </text>

    {/* Subtle side stars */}
    <text x="36" y="166" fontSize="16" fill="#d4a62a" textAnchor="middle">★</text>
    <text x="284" y="166" fontSize="16" fill="#d4a62a" textAnchor="middle">★</text>

    {/* Central Addis Ababa dome landmark */}
    <g fill="#0b2d82">
      <rect x="88" y="200" width="144" height="10" rx="2" />
      <rect x="98" y="166" width="124" height="34" />
      <path d="M110 166 V148 C110 124 210 124 210 148 V166 Z" />
      <path d="M132 130 C132 100 188 100 188 130 Z" />
      <path d="M150 102 L160 72 L170 102 Z" />
      <circle cx="160" cy="70" r="5" fill="#d4a62a" />
      {/* White negative-space arches */}
      <path d="M114 200 V177 A8 8 0 0 1 130 177 V200 Z" fill="#ffffff" />
      <path d="M148 200 V172 A12 12 0 0 1 172 172 V200 Z" fill="#ffffff" />
      <path d="M190 200 V177 A8 8 0 0 1 206 177 V200 Z" fill="#ffffff" />
      <rect x="128" y="148" width="8" height="12" rx="2" fill="#ffffff" />
      <rect x="146" y="148" width="8" height="12" rx="2" fill="#ffffff" />
      <rect x="166" y="148" width="8" height="12" rx="2" fill="#ffffff" />
      <rect x="184" y="148" width="8" height="12" rx="2" fill="#ffffff" />
    </g>

    {/* Subtle golden laurel accents beneath dome */}
    <g fill="#d4a62a">
      {[155, 142, 129, 116].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const x = 160 + Math.cos(rad) * 78;
        const y = 162 + Math.sin(rad) * 78;
        return (
          <ellipse
            key={`wl-${deg}`}
            cx={x}
            cy={y}
            rx="9"
            ry="4"
            transform={`rotate(${deg + 90} ${x} ${y})`}
          />
        );
      })}
      {[25, 38, 51, 64].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const x = 160 + Math.cos(rad) * 78;
        const y = 162 + Math.sin(rad) * 78;
        return (
          <ellipse
            key={`wr-${deg}`}
            cx={x}
            cy={y}
            rx="9"
            ry="4"
            transform={`rotate(${deg - 90} ${x} ${y})`}
          />
        );
      })}
    </g>
    </svg>
  );
};

/**
 * Royal-blue circular rubber stamp seal ("Addis Ababa City Administration Education Bureau")
 * matching the official stamp in the bottom-center of Side 1.
 */
export const AddisAbabaOfficialSealSvg: React.FC<{
  schoolCode?: string;
  className?: string;
}> = ({ schoolCode = 'UEMS-AA', className = 'h-24 w-24 shrink-0' }) => (
  <svg viewBox="0 0 180 180" className={className} aria-label="Official Education Bureau Stamp">
    <defs>
      <path id="aaSealTop" d="M 24,90 A 66,66 0 1,1 156,90" />
      <path id="aaSealBot" d="M 156,90 A 66,66 0 1,1 24,90" />
    </defs>
    <circle cx="90" cy="90" r="84" fill="#eff6ff" fillOpacity="0.45" stroke="#1d4ed8" strokeWidth="4.5" />
    <circle cx="90" cy="90" r="76" fill="none" stroke="#1d4ed8" strokeWidth="1.5" />
    <circle cx="90" cy="90" r="54" fill="none" stroke="#1d4ed8" strokeWidth="1.8" />

    <text fontSize="9.8" fontWeight="800" fill="#1d4ed8" letterSpacing="0.4">
      <textPath href="#aaSealTop" startOffset="50%" textAnchor="middle">
        አዲስ አበባ ከተማ አስተዳደር ትምህርት ቢሮ
      </textPath>
    </text>
    <text fontSize="8.2" fontWeight="800" fill="#1d4ed8" letterSpacing="0.35">
      <textPath href="#aaSealBot" startOffset="50%" textAnchor="middle">
        Addis Ababa City Admin · Education Bureau
      </textPath>
    </text>
    <text x="21" y="94" fontSize="9" fill="#1d4ed8" textAnchor="middle">★</text>
    <text x="159" y="94" fontSize="9" fill="#1d4ed8" textAnchor="middle">★</text>

    {/* Dome icon inside seal */}
    <g fill="none" stroke="#1d4ed8" strokeWidth="2.1" strokeLinejoin="round">
      <line x1="56" y1="110" x2="124" y2="110" />
      <rect x="62" y="93" width="56" height="17" />
      <path d="M68 93 V84 C68 72 112 72 112 84 V93" />
      <path d="M77 75 C77 61 103 61 103 75" />
      <path d="M86 62 L90 50 L94 62" />
      <path d="M71 110 V100 A4 4 0 0 1 79 100 V110" />
      <path d="M85 110 V98 A5 5 0 0 1 95 98 V110" />
      <path d="M101 110 V100 A4 4 0 0 1 109 100 V110" />
    </g>
    <text x="90" y="124" fontSize="7.4" fontWeight="800" fill="#1d4ed8" textAnchor="middle" fontFamily="monospace">
      {schoolCode}
    </text>
  </svg>
);

export const EthiopianFlagRefSvg: React.FC<{ className?: string }> = ({
  className = 'h-12 w-18 shrink-0 rounded-[2px] border border-slate-300 shadow-xs',
}) => (
  <svg viewBox="0 0 90 60" className={className} aria-label="Ethiopian Flag">
    <rect width="90" height="20" fill="#078930" />
    <rect y="20" width="90" height="20" fill="#fcdd09" />
    <rect y="40" width="90" height="20" fill="#da121a" />
    <circle cx="45" cy="30" r="13.5" fill="#0f47af" />
    <polygon
      points="45,19 47.7,26.8 55.9,26.8 49.2,31.6 51.8,39.4 45,34.6 38.2,39.4 40.8,31.6 34.1,26.8 42.3,26.8"
      fill="none"
      stroke="#fcdd09"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <line x1="45" y1="30" x2="45" y2="17" stroke="#fcdd09" strokeWidth="1" />
    <line x1="45" y1="30" x2="57" y2="26" stroke="#fcdd09" strokeWidth="1" />
    <line x1="45" y1="30" x2="52" y2="41" stroke="#fcdd09" strokeWidth="1" />
    <line x1="45" y1="30" x2="38" y2="41" stroke="#fcdd09" strokeWidth="1" />
    <line x1="45" y1="30" x2="33" y2="26" stroke="#fcdd09" strokeWidth="1" />
  </svg>
);

export const SignatureInkSvg: React.FC<{
  variant: 'head' | 'director' | 'student';
  className?: string;
}> = ({ variant, className = 'h-7 w-24' }) => {
  if (variant === 'head') {
    return (
      <svg viewBox="0 0 120 38" className={className} aria-hidden="true">
        <path
          d="M8 29 C16 14 23 11 22 25 C21 31 32 16 36 14 C39 12 36 27 42 25 C48 23 54 11 58 9 C61 8 51 31 58 26 C64 21 71 15 74 22 C76 26 88 18 112 21"
          fill="none"
          stroke="#1d4ed8"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M12 31 Q58 25 104 28" fill="none" stroke="#1e40af" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (variant === 'director') {
    return (
      <svg viewBox="0 0 120 38" className={className} aria-hidden="true">
        <path
          d="M12 25 C22 10 38 6 46 15 C52 22 44 33 48 18 C52 5 64 7 60 22 C56 35 72 24 82 14 C89 7 95 21 108 17"
          fill="none"
          stroke="#1d4ed8"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M32 23 Q62 18 96 22" fill="none" stroke="#1e40af" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 34" className={className} aria-hidden="true">
      <path
        d="M10 26 C18 9 29 5 25 22 C23 30 37 15 44 13 C49 12 45 27 55 21 C63 16 74 8 81 17 C86 22 98 14 111 16"
        fill="none"
        stroke="#1d4ed8"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const GoldenLaurelWreathSvg: React.FC<{
  side: 'left' | 'right';
  className?: string;
}> = ({ side, className = 'h-28 w-11 shrink-0' }) => {
  const leafPositions = [
    { x: 28, y: 12, r: -48 },
    { x: 20, y: 24, r: -35 },
    { x: 14, y: 39, r: -22 },
    { x: 12, y: 55, r: -8 },
    { x: 14, y: 71, r: 8 },
    { x: 19, y: 86, r: 26 },
    { x: 28, y: 98, r: 44 },
    { x: 38, y: 106, r: 62 },
  ];
  return (
    <svg
      viewBox="0 0 48 118"
      className={className}
      style={side === 'right' ? { transform: 'scaleX(-1)' } : undefined}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`laurelGold-${side}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="55%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path
        d="M36 108 Q8 68 30 8"
        fill="none"
        stroke="#ca8a04"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {leafPositions.map((p, idx) => (
        <g key={idx} transform={`translate(${p.x} ${p.y}) rotate(${p.r})`}>
          <ellipse cx="-6" cy="0" rx="7.5" ry="3.2" fill={`url(#laurelGold-${side})`} />
          <ellipse cx="6" cy="-2" rx="6.8" ry="2.9" fill={`url(#laurelGold-${side})`} />
        </g>
      ))}
    </svg>
  );
};

export const CitySkylineSilhouetteSvg: React.FC<{ className?: string }> = ({
  className = 'h-16 w-full',
}) => (
  <svg viewBox="0 0 600 90" preserveAspectRatio="none" className={className} aria-hidden="true">
    <path
      d="M0 90 V76 H24 V66 H36 V76 H52 V56 H66 V48 H74 V56 H86 V72 H102 V40 H116 V40 H126 V28 H134 V40 H148 V64 H164 V46 H184 V46 V32 H190 V46 H204 V68 H222 V42 L234 26 L246 42 V68 H266 V52 H286 V36 H300 V18 H308 V36 H322 V62 H340 V44 H358 V32 H374 V44 V66 H392 V48 H406 V26 H414 V10 H420 V26 H430 V62 H448 V38 H468 V38 L480 20 L492 38 V66 H510 V46 H532 V34 H548 V46 V70 H566 V52 H584 V66 H600 V90 Z"
      fill="#1d4ed8"
      fillOpacity="0.28"
    />
  </svg>
);

/* -----------------------------------------------------------------------
 * Canvas drawing helpers (shared by Report Card PNG & Certificate PNG)
 * --------------------------------------------------------------------- */

/**
 * Draws the faint circular Addis Ababa City Administration Education Bureau
 * watermark ("akka gaadiddutti") directly onto a 2D canvas context.
 */
export function drawAddisAbabaWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  alpha = 0.085,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  const scale = radius / 150;
  ctx.scale(scale, scale);

  // Outer concentric rings
  ctx.strokeStyle = '#0b2d82';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 148, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#d4a62a';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, 136, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#0b2d82';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 100, 0, Math.PI * 2);
  ctx.stroke();

  // Curved ring texts helper
  const drawArcText = (
    text: string,
    r: number,
    startAngle: number,
    endAngle: number,
    font: string,
    flip = false,
  ) => {
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = '#0b2d82';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = text.split('');
    const step = (endAngle - startAngle) / Math.max(1, chars.length - 1);
    chars.forEach((ch, i) => {
      const ang = startAngle + i * step;
      ctx.save();
      ctx.rotate(ang);
      ctx.translate(0, flip ? r : -r);
      if (flip) ctx.rotate(Math.PI);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  };

  drawArcText(
    'አዲስ አበባ ከተማ አስተዳደር ትምህርት ቢሮ',
    118,
    -Math.PI * 0.42,
    Math.PI * 0.42,
    'bold 16px sans-serif',
    false,
  );
  drawArcText(
    'ADDIS ABABA CITY ADMIN · EDUCATION BUREAU',
    119,
    Math.PI * 0.42,
    -Math.PI * 0.42,
    'bold 12px sans-serif',
    true,
  );

  // Side stars
  ctx.fillStyle = '#d4a62a';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★', -122, 6);
  ctx.fillText('★', 122, 6);

  // Monument dome silhouette
  ctx.fillStyle = '#0b2d82';
  ctx.fillRect(-70, 42, 140, 10);
  ctx.fillRect(-60, 8, 120, 34);
  ctx.beginPath();
  ctx.moveTo(-48, 8);
  ctx.lineTo(-48, -10);
  ctx.quadraticCurveTo(0, -40, 48, -10);
  ctx.lineTo(48, 8);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-28, -26);
  ctx.quadraticCurveTo(0, -64, 28, -26);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-10, -56);
  ctx.lineTo(0, -86);
  ctx.lineTo(10, -56);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#d4a62a';
  ctx.beginPath();
  ctx.arc(0, -88, 5, 0, Math.PI * 2);
  ctx.fill();

  // Negative-space arches
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-42, 18, 16, 24);
  ctx.fillRect(-11, 14, 22, 28);
  ctx.fillRect(26, 18, 16, 24);

  // Bottom golden laurel leaves
  ctx.fillStyle = '#d4a62a';
  [152, 139, 126, 113].forEach((deg) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad) * 76;
    const y = 4 + Math.sin(rad) * 76;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rad + Math.PI / 2);
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  [28, 41, 54, 67].forEach((deg) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad) * 76;
    const y = 4 + Math.sin(rad) * 76;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rad - Math.PI / 2);
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  ctx.restore();
}

export function drawAddisAbabaCrestOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const scale = radius / 60;
  ctx.scale(scale, scale);

  // Outer blue & gold ring
  ctx.fillStyle = '#0b2d82';
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#d4a62a';
  ctx.stroke();

  const sky = ctx.createRadialGradient(0, -10, 5, 0, 0, 48);
  sky.addColorStop(0, '#dbeafe');
  sky.addColorStop(0.65, '#60a5fa');
  sky.addColorStop(1, '#1d4ed8');
  ctx.fillStyle = sky;
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#fde68a';
  ctx.stroke();

  // Monument dome
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(-34, 18, 68, 5);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-29, 2, 58, 16);
  ctx.beginPath();
  ctx.moveTo(-22, 2);
  ctx.quadraticCurveTo(0, -19, 22, 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-13, -12);
  ctx.quadraticCurveTo(0, -30, 13, -12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d4a62a';
  ctx.beginPath();
  ctx.moveTo(-5, -26);
  ctx.lineTo(0, -40);
  ctx.lineTo(5, -26);
  ctx.closePath();
  ctx.fill();

  // Arches
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(-19, 8, 7, 10);
  ctx.fillRect(-4, 6, 8, 12);
  ctx.fillRect(12, 8, 7, 10);

  // Laurel ring accents
  ctx.fillStyle = '#eab308';
  [200, 182, 164, 146, 128].forEach((deg) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad) * 43;
    const y = Math.sin(rad) * 43;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rad + Math.PI / 2);
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.2, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  [-20, -2, 16, 34, 52].forEach((deg) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad) * 43;
    const y = Math.sin(rad) * 43;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rad - Math.PI / 2);
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.2, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Bottom gold ribbon
  ctx.fillStyle = '#d4a62a';
  ctx.beginPath();
  ctx.moveTo(-34, 32);
  ctx.quadraticCurveTo(0, 44, 34, 32);
  ctx.lineTo(31, 41);
  ctx.quadraticCurveTo(0, 52, -31, 41);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0b2d82';
  ctx.font = 'bold 5.8px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EDUCATION BUREAU', 0, 42);

  ctx.restore();
}

export function drawAddisAbabaSealOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  schoolCode: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const scale = radius / 86;
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(239, 246, 255, 0.55)';
  ctx.beginPath();
  ctx.arc(0, 0, 84, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 76, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 53, 0, Math.PI * 2);
  ctx.stroke();

  const drawArc = (text: string, r: number, start: number, end: number, flip: boolean) => {
    ctx.save();
    ctx.fillStyle = '#1d4ed8';
    ctx.font = flip ? 'bold 8.5px sans-serif' : 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = text.split('');
    const step = (end - start) / Math.max(1, chars.length - 1);
    chars.forEach((ch, i) => {
      ctx.save();
      ctx.rotate(start + i * step);
      ctx.translate(0, flip ? r : -r);
      if (flip) ctx.rotate(Math.PI);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  };

  drawArc('አዲስ አበባ ከተማ አስተዳደር ትምህርት ቢሮ', 65, -Math.PI * 0.42, Math.PI * 0.42, false);
  drawArc('Addis Ababa City Admin · Education Bureau', 65, Math.PI * 0.42, -Math.PI * 0.42, true);

  // Monument dome outline inside seal
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-34, 20);
  ctx.lineTo(34, 20);
  ctx.stroke();
  ctx.strokeRect(-28, 3, 56, 17);
  ctx.beginPath();
  ctx.moveTo(-22, 3);
  ctx.quadraticCurveTo(0, -18, 22, 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-13, -10);
  ctx.quadraticCurveTo(0, -28, 13, -10);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, -22);
  ctx.lineTo(0, -35);
  ctx.lineTo(4, -22);
  ctx.stroke();

  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 9.5px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(schoolCode.slice(0, 12), 0, 34);

  ctx.restore();
}

export function drawHandwrittenSignatureOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  variant: 'head' | 'director' | 'student',
): void {
  ctx.save();
  ctx.translate(x, y);
  const s = w / 120;
  ctx.scale(s, s);
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 2.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (variant === 'head') {
    ctx.moveTo(8, 24);
    ctx.bezierCurveTo(16, 8, 23, 6, 22, 20);
    ctx.bezierCurveTo(21, 26, 32, 11, 36, 9);
    ctx.bezierCurveTo(39, 7, 36, 22, 42, 20);
    ctx.bezierCurveTo(48, 18, 54, 6, 58, 4);
    ctx.bezierCurveTo(61, 3, 51, 26, 58, 21);
    ctx.bezierCurveTo(64, 16, 71, 10, 74, 17);
    ctx.bezierCurveTo(76, 21, 88, 13, 112, 16);
  } else if (variant === 'director') {
    ctx.moveTo(12, 20);
    ctx.bezierCurveTo(22, 5, 38, 1, 46, 10);
    ctx.bezierCurveTo(52, 17, 44, 28, 48, 13);
    ctx.bezierCurveTo(52, 0, 64, 2, 60, 17);
    ctx.bezierCurveTo(56, 30, 72, 19, 82, 9);
    ctx.bezierCurveTo(89, 2, 95, 16, 108, 12);
  } else {
    ctx.moveTo(10, 22);
    ctx.bezierCurveTo(18, 5, 29, 1, 25, 18);
    ctx.bezierCurveTo(23, 26, 37, 11, 44, 9);
    ctx.bezierCurveTo(49, 8, 45, 23, 55, 17);
    ctx.bezierCurveTo(63, 12, 74, 4, 81, 13);
    ctx.bezierCurveTo(86, 18, 98, 10, 111, 12);
  }
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(14, 26);
  ctx.quadraticCurveTo(58, 20, 102, 23);
  ctx.stroke();
  ctx.restore();
}

export function drawCitySkylineOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 600, h / 90);
  ctx.fillStyle = 'rgba(29, 78, 216, 0.28)';
  ctx.beginPath();
  ctx.moveTo(0, 90);
  ctx.lineTo(0, 76);
  ctx.lineTo(24, 76);
  ctx.lineTo(24, 66);
  ctx.lineTo(36, 66);
  ctx.lineTo(36, 76);
  ctx.lineTo(52, 76);
  ctx.lineTo(52, 56);
  ctx.lineTo(66, 56);
  ctx.lineTo(66, 48);
  ctx.lineTo(74, 48);
  ctx.lineTo(74, 56);
  ctx.lineTo(86, 56);
  ctx.lineTo(86, 72);
  ctx.lineTo(102, 72);
  ctx.lineTo(102, 40);
  ctx.lineTo(126, 40);
  ctx.lineTo(126, 28);
  ctx.lineTo(134, 28);
  ctx.lineTo(134, 40);
  ctx.lineTo(148, 40);
  ctx.lineTo(148, 64);
  ctx.lineTo(164, 64);
  ctx.lineTo(164, 46);
  ctx.lineTo(184, 46);
  ctx.lineTo(184, 32);
  ctx.lineTo(190, 32);
  ctx.lineTo(190, 46);
  ctx.lineTo(204, 46);
  ctx.lineTo(204, 68);
  ctx.lineTo(222, 68);
  ctx.lineTo(222, 42);
  ctx.lineTo(234, 26);
  ctx.lineTo(246, 42);
  ctx.lineTo(246, 68);
  ctx.lineTo(266, 68);
  ctx.lineTo(266, 52);
  ctx.lineTo(286, 52);
  ctx.lineTo(286, 36);
  ctx.lineTo(300, 36);
  ctx.lineTo(300, 18);
  ctx.lineTo(308, 18);
  ctx.lineTo(308, 36);
  ctx.lineTo(322, 36);
  ctx.lineTo(322, 62);
  ctx.lineTo(340, 62);
  ctx.lineTo(340, 44);
  ctx.lineTo(358, 44);
  ctx.lineTo(358, 32);
  ctx.lineTo(374, 32);
  ctx.lineTo(374, 66);
  ctx.lineTo(392, 66);
  ctx.lineTo(392, 48);
  ctx.lineTo(406, 48);
  ctx.lineTo(406, 26);
  ctx.lineTo(414, 10);
  ctx.lineTo(420, 26);
  ctx.lineTo(430, 26);
  ctx.lineTo(430, 62);
  ctx.lineTo(448, 62);
  ctx.lineTo(448, 38);
  ctx.lineTo(468, 38);
  ctx.lineTo(480, 20);
  ctx.lineTo(492, 38);
  ctx.lineTo(492, 66);
  ctx.lineTo(510, 66);
  ctx.lineTo(510, 46);
  ctx.lineTo(532, 46);
  ctx.lineTo(532, 34);
  ctx.lineTo(548, 34);
  ctx.lineTo(548, 70);
  ctx.lineTo(566, 70);
  ctx.lineTo(566, 52);
  ctx.lineTo(584, 52);
  ctx.lineTo(584, 66);
  ctx.lineTo(600, 66);
  ctx.lineTo(600, 90);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawGoldenLaurelOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  const drawBranch = (dir: 1 | -1) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir, 1);
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, Math.PI * 0.62, Math.PI * 1.32);
    ctx.stroke();

    ctx.fillStyle = '#eab308';
    const angles = [0.68, 0.78, 0.88, 0.98, 1.08, 1.18, 1.28];
    angles.forEach((f) => {
      const a = Math.PI * f;
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + 0.55);
      ctx.beginPath();
      ctx.ellipse(-10, -3, 14, 5.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(9, 4, 13, 5, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  };
  drawBranch(1);
  drawBranch(-1);
}
