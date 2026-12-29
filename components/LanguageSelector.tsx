"use client";

import { useLanguage } from '@/lib/i18n/LanguageContext';
import { Language } from '@/lib/i18n/translations';

const languages: { code: Language; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ko', label: '한국어' },
  { code: 'ja', label: '日本語' },
  { code: 'zh', label: '中文' },
];

/** 언어 선택: 국기 없이 언어 이름만 (모양은 globals.css 의 .lang) */
export function LanguageSelector() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="lang">
      {languages.map(({ code, label }) => (
        <button
          key={code}
          type="button"
          lang={code}
          onClick={() => setLanguage(code)}
          aria-pressed={language === code}
          title={label}
          aria-label={`Switch to ${label}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
