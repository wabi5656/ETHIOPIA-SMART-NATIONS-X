import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Globe, Search, X } from 'lucide-react';
import { GOOGLE_SUPPORTED_LANGUAGES, type GoogleLanguageItem } from '../utils/googleTranslate.ts';

interface GlobalLanguageSelectorProps {
  currentCode: string;
  customLanguages?: GoogleLanguageItem[];
  onSelectLanguage: (code: string) => void;
  variant?: 'header' | 'sidebar';
}

export const GlobalLanguageSelector: React.FC<GlobalLanguageSelectorProps> = ({
  currentCode,
  customLanguages = [],
  onSelectLanguage,
  variant = 'sidebar',
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const allLanguages = useMemo(() => {
    const seen = new Set<string>();
    const list: GoogleLanguageItem[] = [];
    for (const item of [...GOOGLE_SUPPORTED_LANGUAGES, ...customLanguages]) {
      if (!seen.has(item.code)) {
        seen.add(item.code);
        list.push(item);
      }
    }
    return list;
  }, [customLanguages]);

  const active = useMemo(
    () => allLanguages.find((l) => l.code === currentCode) || allLanguages[0],
    [allLanguages, currentCode],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allLanguages;
    return allLanguages.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q),
    );
  }, [allLanguages, query]);

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('common.selectLanguage')}
          title={t('common.selectLanguage')}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span className="hidden uppercase md:inline">{active?.code || 'om'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span className="truncate">{active?.nativeName || 'Afaan Oromoo'}</span>
          </span>
          <span className="shrink-0 font-mono text-[10px] text-slate-400">
            {allLanguages.length}+
          </span>
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={() => setOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                  <Globe className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <span>{t('common.selectLanguage')} ({allLanguages.length})</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Afaan Oromoo · English · አማርኛ + Google Translate
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-slate-100 p-3 dark:border-slate-800">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('common.searchLanguage')}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">No matching language found.</p>
              ) : (
                <div className="grid grid-cols-1 gap-1">
                  {filtered.map((item) => {
                    const selected = item.code === currentCode;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => {
                          onSelectLanguage(item.code);
                          setOpen(false);
                          setQuery('');
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition ${
                          selected
                            ? 'bg-emerald-700 font-semibold text-white'
                            : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate">{item.nativeName}</span>
                          {item.nativeName !== item.name && (
                            <span
                              className={`truncate text-[11px] ${
                                selected ? 'text-emerald-100' : 'text-slate-400'
                              }`}
                            >
                              {item.name}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {item.nativeBuiltin && (
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                                selected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              }`}
                            >
                              Full
                            </span>
                          )}
                          {item.direction === 'rtl' && (
                            <span
                              className={`rounded px-1 py-0.5 font-mono text-[9px] uppercase ${
                                selected ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              RTL
                            </span>
                          )}
                          {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
