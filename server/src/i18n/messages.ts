import type { Request, Response } from 'express';

export type ServerLang = 'en' | 'om' | 'am';

const MESSAGES: Record<string, Record<ServerLang, string>> = {
  ERR_AUTH_REQUIRED: {
    en: 'Authentication required. Please sign in or unlock your session.',
    om: 'Mirkaneessi seensaa barbaachisa. Maaloo seeni ykn seensa kee bani.',
    am: 'ማረጋገጫ ያስፈልጋል። እባክዎ ይግቡ ወይም ክፍለ ጊዜዎን ይክፈቱ።',
  },
  ERR_FORBIDDEN: {
    en: 'Insufficient permission for your current role.',
    om: 'Gaheen kee ammaa hojii kana raawwachuuf hayyama hin qabu.',
    am: 'የአሁኑ ሚናዎ ይህን ተግባር ለመፈጸም በቂ ፈቃድ የለውም።',
  },
  ERR_INVALID_CREDENTIALS: {
    en: 'Invalid username or password.',
    om: 'Maqaan fayyadamaa ykn jechi iccitii sirrii miti.',
    am: 'የተሳሳተ የተጠቃሚ ስም ወይም የይለፍ ቃል።',
  },
  ERR_ACCOUNT_LOCKED: {
    en: 'This user account is suspended or inactive.',
    om: 'Akkaawuntiin fayyadamaa kun uggurameera ykn hojii irra hin jiru.',
    am: 'ይህ የተጠቃሚ መለያ ታግዷል ወይም ንቁ አይደለም።',
  },
  ERR_VALIDATION: {
    en: 'Please complete all required fields with valid values.',
    om: 'Maaloo bakkeewwan dirqamaa hunda odeeffannoo sirriin guuti.',
    am: 'እባክዎ ሁሉንም አስፈላጊ መስኮች በትክክል ይሙሉ።',
  },
  ERR_NOT_FOUND: {
    en: 'Requested record was not found.',
    om: 'Ragaan barbaadame hin argamne.',
    am: 'የተጠየቀው መረጃ አልተገኘም።',
  },
  ERR_AUTO_DENIAL_PROHIBITED: {
    en: 'Automated or unilateral denial of essential public services is prohibited by ESN-X Human Oversight Policy. Request clarification or assign a human support officer instead.',
    om: 'Imaammata Too’annoo Namaa ESN-Xtiin tajaajila bu’uuraa lammilee ofumaan haquun seeraan dhorkameera. Ibsa dabalataa gaafadhu ykn hojjetaa deeggarsaa ramadi.',
    am: 'በESN-X የሰው ቁጥጥር ፖሊሲ መሰረት መሠረታዊ የህዝብ አገልግሎቶችን በራስ-ሰር መከልከል የተከለከለ ነው። በምትኩ ማብራሪያ ይጠይቁ ወይም ባለሙያ ይመድቡ።',
  },
  ERR_GEMINI_KEY_MISSING: {
    en: 'GEMINI_API_KEY is not configured in environment secrets. AI responses cannot be generated without an authorized API key.',
    om: 'Furtuun GEMINI_API_KEY iccitii sarvaraa keessatti hin qindaa’in jira. Furtuu hayyamame malee deebiin AI uumamuu hin danda’u.',
    am: 'GEMINI_API_KEY በሰርቨር ሚስጥር ውስጥ አልተዋቀረም። ያለተፈቀደ ቁልፍ የAI ምላሽ ማመንጨት አይቻልም።',
  },
  ERR_CALLX_BLOCKED: {
    en: 'Communication blocked by recipient privacy settings.',
    om: 'Quunnamtiin kun qindaa’ina dhuunfaa fudhatichaan uggurameera.',
    am: 'ግንኙነቱ በተቀባዩ የግላዊነት ቅንብር ታግዷል።',
  },
  ERR_TELECOM_NOT_CONFIGURED: {
    en: 'Telecom SIP / PSTN Gateway is not configured. In-platform WebRTC Voice/Video over WebSocket works now, while external SIM/PSTN dialing requires a licensed Ethiopian telecom SIP connector.',
    om: 'Telecom SIP / PSTN Gateway hin qindaa’in jira. Bilbilli Sagalee/Viidiyoo WebRTC dirree keessaa ni hojjeta; garuu bilbilli SIM/PSTN alaa walitti hidhamiinsa teeleeekoomii hayyamame barbaada.',
    am: 'የቴሌኮም SIP / PSTN ጌትዌይ አልተዋቀረም። በመድረኩ ውስጥ WebRTC የድምፅ/ቪዲዮ ጥሪ ይሰራል፤ የውጭ SIM/PSTN ጥሪ ግን ፈቃድ ያለው የቴሌኮም ትስስር ይፈልጋል።',
  },
  ERR_CONSENT_REQUIRED: {
    en: 'Recording or sensitive processing cannot run without explicit participant consent.',
    om: 'Waraabbiin sagalee ykn viidiyoo hayyama ifaa hirmaattotaa malee hin eeyyamamu.',
    am: 'ያለ ተሳታፊዎች ግልጽ ፈቃድ መቅዳት ወይም ስሱ መረጃ ማስኬድ አይፈቀድም።',
  },
};

export function resolveRequestLang(req: Request): ServerLang {
  const queryLang = typeof req.query?.lang === 'string' ? req.query.lang.trim().toLowerCase() : '';
  const bodyLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : '';
  const headerLang =
    typeof req.headers['accept-language'] === 'string'
      ? req.headers['accept-language'].split(',')[0].trim().toLowerCase()
      : '';

  const raw = queryLang || bodyLang || headerLang;
  if (!raw) {
    // Preserve backward-compatible English backend error strings when callers omit language headers
    return 'en';
  }
  if (raw.startsWith('om')) return 'om';
  if (raw.startsWith('am')) return 'am';
  return 'en';
}

export function getLocalizedMessage(code: string, lang: ServerLang, enFallback?: string): string {
  const entry = MESSAGES[code];
  if (entry) {
    return entry[lang] || entry.en;
  }
  return enFallback || code;
}

export function sendLocalizedError(
  req: Request,
  res: Response,
  status: number,
  code: string,
  enFallback?: string,
  extra?: Record<string, unknown>,
) {
  const lang = resolveRequestLang(req);
  const message = getLocalizedMessage(code, lang, enFallback);
  res.status(status).json({
    code,
    lang,
    error: message,
    ...(extra || {}),
  });
}

export function renderServiceRequestNotification(
  lang: ServerLang,
  trackingCode: string,
  applicantName: string,
  region: string,
  serviceTitle: string,
): { title: string; message: string } {
  if (lang === 'om') {
    return {
      title: `Gaaffii Tajaajilaa Haaraa ESN-X (${trackingCode})`,
      message: `${applicantName} (${region}) tajaajila "${serviceTitle}" argachuuf gaaffii ergeera.`,
    };
  }
  if (lang === 'am') {
    return {
      title: `አዲስ የESN-X አገልግሎት ጥያቄ (${trackingCode})`,
      message: `${applicantName} (${region}) ለ"${serviceTitle}" ጥያቄ አቅርበዋል።`,
    };
  }
  return {
    title: `New ESN-X Service Request (${trackingCode})`,
    message: `${applicantName} (${region}) submitted a request for ${serviceTitle}.`,
  };
}
