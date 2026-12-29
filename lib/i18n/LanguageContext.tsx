"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { Language, translations } from './translations';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string, params?: Record<string, string>) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('ko');

  // Load saved language from localStorage on mount (default: Korean)
  useEffect(() => {
    const savedLang = localStorage.getItem('order-language') as Language;
    if (savedLang && translations[savedLang]) {
      setLanguageState(savedLang);
    }
    // Default is already 'ko', no auto-detection needed
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('order-language', lang);
  }, []);

  const t = useCallback((key: string, params?: Record<string, string>): string => {
    let text = translations[language][key] || translations['en'][key] || key;

    // Replace parameters like {email} with actual values
    if (params) {
      Object.entries(params).forEach(([param, value]) => {
        text = text.replace(`{${param}}`, value);
      });
    }

    return text;
  }, [language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
