export interface GoogleLanguageItem {
  code: string;
  name: string;
  nativeName: string;
  direction: 'ltr' | 'rtl';
  nativeBuiltin?: boolean;
}

export const GOOGLE_SUPPORTED_LANGUAGES: GoogleLanguageItem[] = [
  // Primary Ethiopian & Horn of Africa Languages
  { code: 'om', name: 'Afaan Oromoo', nativeName: 'Afaan Oromoo', direction: 'ltr', nativeBuiltin: true },
  { code: 'en', name: 'English', nativeName: 'English', direction: 'ltr', nativeBuiltin: true },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ', direction: 'ltr', nativeBuiltin: true },
  { code: 'ti', name: 'Tigrinya', nativeName: 'ትግርኛ', direction: 'ltr' },
  { code: 'so', name: 'Somali', nativeName: 'Soomaali', direction: 'ltr' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', direction: 'rtl' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', direction: 'ltr' },
  { code: 'fr', name: 'French', nativeName: 'Français', direction: 'ltr' },
  // Global Google Translate Languages (A–Z)
  { code: 'af', name: 'Afrikaans', nativeName: 'Afrikaans', direction: 'ltr' },
  { code: 'sq', name: 'Albanian', nativeName: 'Shqip', direction: 'ltr' },
  { code: 'hy', name: 'Armenian', nativeName: 'Հայերեն', direction: 'ltr' },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', direction: 'ltr' },
  { code: 'ay', name: 'Aymara', nativeName: 'Aymar aru', direction: 'ltr' },
  { code: 'az', name: 'Azerbaijani', nativeName: 'Azərbaycan', direction: 'ltr' },
  { code: 'bm', name: 'Bambara', nativeName: 'Bamanankan', direction: 'ltr' },
  { code: 'eu', name: 'Basque', nativeName: 'Euskara', direction: 'ltr' },
  { code: 'be', name: 'Belarusian', nativeName: 'Беларуская', direction: 'ltr' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', direction: 'ltr' },
  { code: 'bho', name: 'Bhojpuri', nativeName: 'भोजपुरी', direction: 'ltr' },
  { code: 'bs', name: 'Bosnian', nativeName: 'Bosanski', direction: 'ltr' },
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български', direction: 'ltr' },
  { code: 'ca', name: 'Catalan', nativeName: 'Català', direction: 'ltr' },
  { code: 'ceb', name: 'Cebuano', nativeName: 'Cebuano', direction: 'ltr' },
  { code: 'ny', name: 'Chichewa', nativeName: 'Chichewa', direction: 'ltr' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文', direction: 'ltr' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文', direction: 'ltr' },
  { code: 'co', name: 'Corsican', nativeName: 'Corsu', direction: 'ltr' },
  { code: 'hr', name: 'Croatian', nativeName: 'Hrvatski', direction: 'ltr' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština', direction: 'ltr' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk', direction: 'ltr' },
  { code: 'dv', name: 'Dhivehi', nativeName: 'ދިވެހި', direction: 'rtl' },
  { code: 'doi', name: 'Dogri', nativeName: 'डोगरी', direction: 'ltr' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', direction: 'ltr' },
  { code: 'eo', name: 'Esperanto', nativeName: 'Esperanto', direction: 'ltr' },
  { code: 'et', name: 'Estonian', nativeName: 'Eesti', direction: 'ltr' },
  { code: 'ee', name: 'Ewe', nativeName: 'Eʋegbe', direction: 'ltr' },
  { code: 'tl', name: 'Filipino', nativeName: 'Tagalog', direction: 'ltr' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi', direction: 'ltr' },
  { code: 'fy', name: 'Frisian', nativeName: 'Frysk', direction: 'ltr' },
  { code: 'gl', name: 'Galician', nativeName: 'Galego', direction: 'ltr' },
  { code: 'ka', name: 'Georgian', nativeName: 'ქართული', direction: 'ltr' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', direction: 'ltr' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά', direction: 'ltr' },
  { code: 'gn', name: 'Guarani', nativeName: 'Avañe\'ẽ', direction: 'ltr' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', direction: 'ltr' },
  { code: 'ht', name: 'Haitian Creole', nativeName: 'Kreyòl ayisyen', direction: 'ltr' },
  { code: 'ha', name: 'Hausa', nativeName: 'Hausa', direction: 'ltr' },
  { code: 'haw', name: 'Hawaiian', nativeName: 'ʻŌlelo Hawaiʻi', direction: 'ltr' },
  { code: 'iw', name: 'Hebrew', nativeName: 'עברית', direction: 'rtl' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', direction: 'ltr' },
  { code: 'hmn', name: 'Hmong', nativeName: 'Hmoob', direction: 'ltr' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar', direction: 'ltr' },
  { code: 'is', name: 'Icelandic', nativeName: 'Íslenska', direction: 'ltr' },
  { code: 'ig', name: 'Igbo', nativeName: 'Igbo', direction: 'ltr' },
  { code: 'ilo', name: 'Ilocano', nativeName: 'Ilokano', direction: 'ltr' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', direction: 'ltr' },
  { code: 'ga', name: 'Irish', nativeName: 'Gaeilge', direction: 'ltr' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', direction: 'ltr' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', direction: 'ltr' },
  { code: 'jw', name: 'Javanese', nativeName: 'Basa Jawa', direction: 'ltr' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', direction: 'ltr' },
  { code: 'kk', name: 'Kazakh', nativeName: 'Қазақша', direction: 'ltr' },
  { code: 'km', name: 'Khmer', nativeName: 'ខ្មែរ', direction: 'ltr' },
  { code: 'rw', name: 'Kinyarwanda', nativeName: 'Ikinyarwanda', direction: 'ltr' },
  { code: 'gom', name: 'Konkani', nativeName: 'कोंकणी', direction: 'ltr' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', direction: 'ltr' },
  { code: 'kri', name: 'Krio', nativeName: 'Krio', direction: 'ltr' },
  { code: 'ku', name: 'Kurdish (Kurmanji)', nativeName: 'Kurmancî', direction: 'ltr' },
  { code: 'ckb', name: 'Kurdish (Sorani)', nativeName: 'سۆرانی', direction: 'rtl' },
  { code: 'ky', name: 'Kyrgyz', nativeName: 'Кыргызча', direction: 'ltr' },
  { code: 'lo', name: 'Lao', nativeName: 'ລາວ', direction: 'ltr' },
  { code: 'la', name: 'Latin', nativeName: 'Latina', direction: 'ltr' },
  { code: 'lv', name: 'Latvian', nativeName: 'Latviešu', direction: 'ltr' },
  { code: 'ln', name: 'Lingala', nativeName: 'Lingála', direction: 'ltr' },
  { code: 'lt', name: 'Lithuanian', nativeName: 'Lietuvių', direction: 'ltr' },
  { code: 'lg', name: 'Luganda', nativeName: 'Luganda', direction: 'ltr' },
  { code: 'lb', name: 'Luxembourgish', nativeName: 'Lëtzebuergesch', direction: 'ltr' },
  { code: 'mk', name: 'Macedonian', nativeName: 'Македонски', direction: 'ltr' },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली', direction: 'ltr' },
  { code: 'mg', name: 'Malagasy', nativeName: 'Malagasy', direction: 'ltr' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', direction: 'ltr' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', direction: 'ltr' },
  { code: 'mt', name: 'Maltese', nativeName: 'Malti', direction: 'ltr' },
  { code: 'mi', name: 'Maori', nativeName: 'Māori', direction: 'ltr' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', direction: 'ltr' },
  { code: 'mni-Mtei', name: 'Meiteilon (Manipuri)', nativeName: 'মৈতৈলোন্', direction: 'ltr' },
  { code: 'lus', name: 'Mizo', nativeName: 'Mizo ṭawng', direction: 'ltr' },
  { code: 'mn', name: 'Mongolian', nativeName: 'Монгол', direction: 'ltr' },
  { code: 'my', name: 'Myanmar (Burmese)', nativeName: 'မြန်မာ', direction: 'ltr' },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली', direction: 'ltr' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk', direction: 'ltr' },
  { code: 'or', name: 'Odia (Oriya)', nativeName: 'ଓଡ଼ିଆ', direction: 'ltr' },
  { code: 'ps', name: 'Pashto', nativeName: 'پښتو', direction: 'rtl' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی', direction: 'rtl' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', direction: 'ltr' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', direction: 'ltr' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', direction: 'ltr' },
  { code: 'qu', name: 'Quechua', nativeName: 'Runasimi', direction: 'ltr' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română', direction: 'ltr' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', direction: 'ltr' },
  { code: 'sm', name: 'Samoan', nativeName: 'Gagana Sāmoa', direction: 'ltr' },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्', direction: 'ltr' },
  { code: 'gd', name: 'Scots Gaelic', nativeName: 'Gàidhlig', direction: 'ltr' },
  { code: 'nso', name: 'Sepedi', nativeName: 'Sepedi', direction: 'ltr' },
  { code: 'sr', name: 'Serbian', nativeName: 'Српски', direction: 'ltr' },
  { code: 'st', name: 'Sesotho', nativeName: 'Sesotho', direction: 'ltr' },
  { code: 'sn', name: 'Shona', nativeName: 'ChiShona', direction: 'ltr' },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي', direction: 'rtl' },
  { code: 'si', name: 'Sinhala', nativeName: 'සිංහල', direction: 'ltr' },
  { code: 'sk', name: 'Slovak', nativeName: 'Slovenčina', direction: 'ltr' },
  { code: 'sl', name: 'Slovenian', nativeName: 'Slovenščina', direction: 'ltr' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', direction: 'ltr' },
  { code: 'su', name: 'Sundanese', nativeName: 'Basa Sunda', direction: 'ltr' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska', direction: 'ltr' },
  { code: 'tg', name: 'Tajik', nativeName: 'Тоҷикӣ', direction: 'ltr' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', direction: 'ltr' },
  { code: 'tt', name: 'Tatar', nativeName: 'Татарча', direction: 'ltr' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', direction: 'ltr' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย', direction: 'ltr' },
  { code: 'ts', name: 'Tsonga', nativeName: 'Xitsonga', direction: 'ltr' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', direction: 'ltr' },
  { code: 'tk', name: 'Turkmen', nativeName: 'Türkmen', direction: 'ltr' },
  { code: 'ak', name: 'Twi', nativeName: 'Twi', direction: 'ltr' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', direction: 'ltr' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', direction: 'rtl' },
  { code: 'ug', name: 'Uyghur', nativeName: 'ئۇيغۇرچە', direction: 'rtl' },
  { code: 'uz', name: 'Uzbek', nativeName: 'Oʻzbekcha', direction: 'ltr' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', direction: 'ltr' },
  { code: 'cy', name: 'Welsh', nativeName: 'Cymraeg', direction: 'ltr' },
  { code: 'xh', name: 'Xhosa', nativeName: 'isiXhosa', direction: 'ltr' },
  { code: 'yi', name: 'Yiddish', nativeName: 'ייִדיש', direction: 'rtl' },
  { code: 'yo', name: 'Yoruba', nativeName: 'Yorùbá', direction: 'ltr' },
  { code: 'zu', name: 'Zulu', nativeName: 'isiZulu', direction: 'ltr' },
];

const SCRIPT_ID = 'esnx-google-translate-script';
const CONTAINER_ID = 'google_translate_element';

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: {
      translate?: {
        TranslateElement: new (
          options: {
            pageLanguage: string;
            autoDisplay: boolean;
            includedLanguages?: string;
          },
          containerId: string,
        ) => unknown;
      };
    };
  }
}

export function getGoogleLanguageInfo(code: string): GoogleLanguageItem | undefined {
  return GOOGLE_SUPPORTED_LANGUAGES.find((l) => l.code === code);
}

export function ensureGoogleTranslateScript(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }

  let container = document.getElementById(CONTAINER_ID);
  if (!container) {
    container = document.createElement('div');
    container.id = CONTAINER_ID;
    container.className = 'hidden';
    container.setAttribute('aria-hidden', 'true');
    document.body.appendChild(container);
  }

  if (window.google?.translate?.TranslateElement) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    window.googleTranslateElementInit = () => {
      try {
        if (window.google?.translate?.TranslateElement) {
          new window.google.translate.TranslateElement(
            { pageLanguage: 'en', autoDisplay: false },
            CONTAINER_ID,
          );
          resolve(true);
          return;
        }
      } catch {
        // Ignore widget init errors
      }
      resolve(false);
    };

    const existing = document.getElementById(SCRIPT_ID);
    if (existing) {
      window.setTimeout(() => resolve(Boolean(window.google?.translate?.TranslateElement)), 1200);
      return;
    }

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    script.async = true;
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
    window.setTimeout(() => resolve(Boolean(window.google?.translate?.TranslateElement)), 4500);
  });
}

function setGoogleTranslateCookie(targetCode: string | null) {
  if (typeof document === 'undefined') return;
  const domain = window.location.hostname;
  if (!targetCode) {
    document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=.${domain}`;
    return;
  }
  const value = `/en/${targetCode}`;
  document.cookie = `googtrans=${value}; path=/; SameSite=Lax`;
  if (domain && domain.includes('.')) {
    document.cookie = `googtrans=${value}; path=/; domain=.${domain}; SameSite=Lax`;
  }
}

export async function applyGoogleTranslateLanguage(code: string): Promise<boolean> {
  const info = getGoogleLanguageInfo(code);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = code;
    document.documentElement.dir = info?.direction || 'ltr';
  }

  // Native built-in i18n languages — clear any Google override cleanly
  if (code === 'om' || code === 'en' || code === 'am') {
    setGoogleTranslateCookie(null);
    const select = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
    if (select) {
      // Reset Google Translate back to original untranslated React DOM so native i18next shines cleanly
      select.value = '';
      select.dispatchEvent(new Event('change'));
    }
    return true;
  }

  setGoogleTranslateCookie(code);
  const ready = await ensureGoogleTranslateScript();
  if (!ready) return false;

  // Trigger live translation across every single text node on the page
  const tryApply = (attemptsLeft: number) => {
    const combo = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
    if (combo) {
      combo.value = code;
      combo.dispatchEvent(new Event('change'));
      return true;
    }
    if (attemptsLeft > 0) {
      window.setTimeout(() => tryApply(attemptsLeft - 1), 250);
    }
    return false;
  };
  tryApply(12);
  return true;
}
