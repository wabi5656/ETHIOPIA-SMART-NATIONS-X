import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import omLocale from './locales/om.json';
import enLocale from './locales/en.json';
import amLocale from './locales/am.json';
import type { CustomLanguagePack, TranslationOverrideRecord } from '../types/uems.ts';

export const LANGUAGE_STORAGE_KEY = 'esnx_preferred_language';
export const DEFAULT_LANGUAGE = 'om';

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  direction: 'ltr' | 'rtl';
  builtin: boolean;
}

export const BUILTIN_LANGUAGES: LanguageOption[] = [
  { code: 'om', name: 'Afaan Oromoo', nativeName: 'Afaan Oromoo', direction: 'ltr', builtin: true },
  { code: 'en', name: 'English', nativeName: 'English', direction: 'ltr', builtin: true },
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ', direction: 'ltr', builtin: true },
];

const directionRegistry = new Map<string, 'ltr' | 'rtl'>([
  ['om', 'ltr'],
  ['en', 'ltr'],
  ['am', 'ltr'],
]);

function flattenObject(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenObject(v as Record<string, unknown>, nextKey));
    } else if (typeof v === 'string') {
      out[nextKey] = v;
    }
  }
  return out;
}

function unflattenKeys(flat: Record<string, string>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [dottedKey, value] of Object.entries(flat)) {
    const parts = dottedKey.split('.');
    let curr: Record<string, unknown> = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!curr[part] || typeof curr[part] !== 'object') {
        curr[part] = {};
      }
      curr = curr[part] as Record<string, unknown>;
    }
    curr[parts[parts.length - 1]] = value;
  }
  return root;
}

export function getStoredLanguage(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved && saved.trim().length > 0) {
        return saved.trim();
      }
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return DEFAULT_LANGUAGE;
}

export function syncDocumentLanguageAttributes(code: string) {
  const dir = directionRegistry.get(code) ?? 'ltr';
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = code;
    document.documentElement.dir = dir;
  }
}

export async function setAppLanguage(code: string): Promise<void> {
  const normalized = code.trim() || DEFAULT_LANGUAGE;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage errors
  }
  syncDocumentLanguageAttributes(normalized);
  if (i18n.isInitialized) {
    const hasNativeBundle =
      normalized === 'om' ||
      normalized === 'en' ||
      normalized === 'am' ||
      i18n.hasResourceBundle(normalized, 'translation');
    await i18n.changeLanguage(hasNativeBundle ? normalized : 'en');
  }
}

export function registerCustomLanguagePack(pack: CustomLanguagePack) {
  directionRegistry.set(pack.code, pack.direction || 'ltr');
  const nested = unflattenKeys(pack.translations || {});
  if (i18n.isInitialized) {
    i18n.addResourceBundle(pack.code, 'translation', nested, true, true);
  }
}

export function applyTranslationOverrides(overrides: TranslationOverrideRecord[]) {
  if (!i18n.isInitialized) return;
  const byLang = new Map<string, Record<string, string>>();
  for (const item of overrides) {
    const existing = byLang.get(item.lang) ?? {};
    existing[item.key] = item.value;
    byLang.set(item.lang, existing);
  }
  for (const [lang, flat] of byLang.entries()) {
    const nested = unflattenKeys(flat);
    i18n.addResourceBundle(lang, 'translation', nested, true, true);
  }
}

export function getAvailableLanguages(customPacks: CustomLanguagePack[] = []): LanguageOption[] {
  const customOptions: LanguageOption[] = customPacks
    .filter((p) => !BUILTIN_LANGUAGES.some((b) => b.code === p.code))
    .map((p) => ({
      code: p.code,
      name: p.name,
      nativeName: p.nativeName,
      direction: p.direction || 'ltr',
      builtin: false,
    }));
  return [...BUILTIN_LANGUAGES, ...customOptions];
}

export function validateTranslationCompleteness() {
  const omFlat = flattenObject(omLocale as Record<string, unknown>);
  const enFlat = flattenObject(enLocale as Record<string, unknown>);
  const amFlat = flattenObject(amLocale as Record<string, unknown>);

  const omKeys = Object.keys(omFlat);
  const enKeys = Object.keys(enFlat);
  const amKeys = Object.keys(amFlat);

  const missingInOm = enKeys.filter((k) => !(k in omFlat) || !omFlat[k].trim());
  const missingInEn = omKeys.filter((k) => !(k in enFlat) || !enFlat[k].trim());
  const missingInAm = enKeys.filter((k) => !(k in amFlat) || !amFlat[k].trim());

  return {
    totalKeys: enKeys.length,
    omCount: omKeys.length,
    enCount: enKeys.length,
    amCount: amKeys.length,
    missingInOm,
    missingInEn,
    missingInAm,
    complete: missingInOm.length === 0 && missingInEn.length === 0 && missingInAm.length === 0,
  };
}

const initialLanguage = getStoredLanguage();

if (!i18n.isInitialized) {
  void i18n
    .use(initReactI18next)
    .init({
      resources: {
        om: { translation: omLocale },
        en: { translation: enLocale },
        am: { translation: amLocale },
      },
      lng:
        initialLanguage === 'om' || initialLanguage === 'en' || initialLanguage === 'am'
          ? initialLanguage
          : 'en',
      fallbackLng: 'en',
      interpolation: {
        escapeValue: false,
      },
      returnNull: false,
      returnEmptyString: false,
    });
}

syncDocumentLanguageAttributes(initialLanguage);

export default i18n;
