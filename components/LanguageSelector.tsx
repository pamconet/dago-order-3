"use client";

import { useLanguage } from '@/lib/i18n/LanguageContext';
import { Language } from '@/lib/i18n/translations';

// SVG Flag Components for better cross-platform compatibility
const FlagUS = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" className="w-6 h-4 rounded-sm shadow-sm">
    <g fillRule="evenodd">
      <g strokeWidth="1pt">
        <path fill="#bd3d44" d="M0 0h972.8v39.4H0zm0 78.8h972.8v39.4H0zm0 78.7h972.8V197H0zm0 78.8h972.8v39.4H0zm0 78.8h972.8v39.4H0zm0 78.7h972.8v39.4H0zm0 78.8h972.8V512H0z" transform="scale(.9375 .9375)"/>
        <path fill="#fff" d="M0 39.4h972.8v39.4H0zm0 78.8h972.8v39.3H0zm0 78.7h972.8v39.4H0zm0 78.8h972.8v39.4H0zm0 78.8h972.8v39.4H0zm0 78.7h972.8v39.4H0z" transform="scale(.9375 .9375)"/>
      </g>
      <path fill="#192f5d" d="M0 0h389.1v275.7H0z" transform="scale(.9375 .9375)"/>
    </g>
  </svg>
);

const FlagKR = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600" className="w-6 h-4 rounded-sm shadow-sm">
    <rect fill="#fff" width="900" height="600"/>
    <g transform="translate(450,300)">
      <circle fill="#c60c30" r="150"/>
      <path fill="#003478" d="M 0,-150 A 75,75 0 0,0 0,0 A 75,75 0 0,1 0,150 A 150,150 0 0,1 0,-150"/>
      <circle fill="#c60c30" cy="-75" r="75"/>
      <circle fill="#003478" cy="75" r="75"/>
    </g>
  </svg>
);

const FlagJP = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600" className="w-6 h-4 rounded-sm shadow-sm">
    <rect fill="#fff" width="900" height="600"/>
    <circle fill="#bc002d" cx="450" cy="300" r="180"/>
  </svg>
);

const FlagCN = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600" className="w-6 h-4 rounded-sm shadow-sm">
    <rect fill="#de2910" width="900" height="600"/>
    <g fill="#ffde00" transform="translate(150,150)">
      <polygon points="0,-90 20.6,-27.8 84.3,-27.8 33.1,10.6 53.7,72.8 0,34.4 -53.7,72.8 -33.1,10.6 -84.3,-27.8 -20.6,-27.8"/>
    </g>
    <g fill="#ffde00" transform="translate(300,60)">
      <polygon points="0,-30 6.9,-9.3 28.1,-9.3 11,-3.5 17.9,24.3 0,11.5 -17.9,24.3 -11,-3.5 -28.1,-9.3 -6.9,-9.3" transform="rotate(23.2)"/>
    </g>
    <g fill="#ffde00" transform="translate(360,120)">
      <polygon points="0,-30 6.9,-9.3 28.1,-9.3 11,-3.5 17.9,24.3 0,11.5 -17.9,24.3 -11,-3.5 -28.1,-9.3 -6.9,-9.3" transform="rotate(45.9)"/>
    </g>
    <g fill="#ffde00" transform="translate(360,210)">
      <polygon points="0,-30 6.9,-9.3 28.1,-9.3 11,-3.5 17.9,24.3 0,11.5 -17.9,24.3 -11,-3.5 -28.1,-9.3 -6.9,-9.3" transform="rotate(70.8)"/>
    </g>
    <g fill="#ffde00" transform="translate(300,270)">
      <polygon points="0,-30 6.9,-9.3 28.1,-9.3 11,-3.5 17.9,24.3 0,11.5 -17.9,24.3 -11,-3.5 -28.1,-9.3 -6.9,-9.3" transform="rotate(20.2)"/>
    </g>
  </svg>
);

const flags: Record<Language, { Flag: React.FC; label: string }> = {
  en: { Flag: FlagUS, label: 'English' },
  ko: { Flag: FlagKR, label: '한국어' },
  ja: { Flag: FlagJP, label: '日本語' },
  zh: { Flag: FlagCN, label: '中文' },
};

const languageOrder: Language[] = ['en', 'ko', 'ja', 'zh'];

export function LanguageSelector() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex items-center justify-center gap-2">
      {languageOrder.map((lang) => {
        const { Flag, label } = flags[lang];
        return (
          <button
            key={lang}
            onClick={() => setLanguage(lang)}
            className={`
              flex items-center justify-center px-3 py-2 rounded-lg
              transition-all duration-200 border
              ${language === lang
                ? 'bg-primary/5 border-primary/30 ring-1 ring-primary/20'
                : 'border-transparent hover:bg-gray-100 hover:border-gray-200'
              }
            `}
            style={language === lang ? { padding: 5 } : undefined}
            title={label}
            aria-label={`Switch to ${label}`}
          >
            <Flag />
            <span className={`text-xs font-medium ${language === lang ? 'text-primary' : 'text-gray-600'}`} style={{ marginLeft: 13 }}>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
