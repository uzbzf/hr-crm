'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { translations, type Locale, type Translations } from '@/lib/i18n';
import type { SafeEmployee } from '@/lib/db';

interface AppContextValue {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  t: Translations;
  user: SafeEmployee | null;
  setUser: (u: SafeEmployee | null) => void;
  refreshUser: () => Promise<void>;
  loadingUser: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('ru');
  const [user, setUser] = useState<SafeEmployee | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);

  useEffect(() => {
    const saved = window.localStorage.getItem('office_crm_locale');
    if (saved === 'ru' || saved === 'uz') {
      setLocaleState(saved);
    }
  }, []);

  const setLocale = useCallback((loc: Locale) => {
    setLocaleState(loc);
    window.localStorage.setItem('office_crm_locale', loc);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoadingUser(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  return (
    <AppContext.Provider
      value={{
        locale,
        setLocale,
        t: translations[locale],
        user,
        setUser,
        refreshUser,
        loadingUser,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
