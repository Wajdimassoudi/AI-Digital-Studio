import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { TRANSLATIONS } from '../i18n/translations';
import { apiRequest, setAuthToken } from '../lib/api';
import type { BootstrapConfig, LocaleCode, StudioUser } from '../types/studio';

export type AppRoute =
  | '/'
  | '/features'
  | '/tools'
  | '/pricing'
  | '/about'
  | '/contact'
  | '/login'
  | '/register'
  | '/forgot-password'
  | '/privacy'
  | '/terms'
  | '/refund'
  | '/dashboard'
  | '/workspace'
  | '/admin';

interface StudioContextValue {
  route: AppRoute;
  navigate: (to: AppRoute, toolTab?: string) => void;
  activeToolTab: string;
  setActiveToolTab: (tab: string) => void;
  user: StudioUser | null;
  setUser: React.Dispatch<React.SetStateAction<StudioUser | null>>;
  refreshUser: () => Promise<void>;
  logout: () => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  locale: LocaleCode;
  setLocale: (loc: LocaleCode) => void;
  t: (typeof TRANSLATIONS)['en'];
  bootstrap: BootstrapConfig | null;
  refreshBootstrap: () => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

const VALID_ROUTES = new Set<string>([
  '/',
  '/features',
  '/tools',
  '/pricing',
  '/about',
  '/contact',
  '/login',
  '/register',
  '/forgot-password',
  '/privacy',
  '/terms',
  '/refund',
  '/dashboard',
  '/workspace',
  '/admin',
]);

function readInitialRoute(): AppRoute {
  const p = window.location.pathname;
  return VALID_ROUTES.has(p) ? (p as AppRoute) : '/';
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);
  const [activeToolTab, setActiveToolTab] = useState<string>('writer');
  const [user, setUser] = useState<StudioUser | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('studio_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [locale, setLocaleState] = useState<LocaleCode>(() => {
    const saved = localStorage.getItem('studio_locale');
    return saved === 'ar' || saved === 'fr' ? saved : 'en';
  });
  const [bootstrap, setBootstrap] = useState<BootstrapConfig | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('studio_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dir = TRANSLATIONS[locale].dir;
    document.documentElement.lang = locale;
    localStorage.setItem('studio_locale', locale);
  }, [locale]);

  useEffect(() => {
    const onPopState = () => setRoute(readInitialRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await apiRequest<BootstrapConfig>('/api/public/bootstrap');
      setBootstrap(data);
    } catch {
      // ignore transient startup
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: StudioUser }>('/api/auth/me');
      setUser(data.user);
    } catch {
      // token invalid or signed out
    }
  }, []);

  useEffect(() => {
    void refreshBootstrap();
  }, [refreshBootstrap]);

  const navigate = useCallback((to: AppRoute, toolTab?: string) => {
    if (toolTab) setActiveToolTab(toolTab);
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
    }
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setLocale = useCallback((loc: LocaleCode) => {
    setLocaleState(loc);
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    navigate('/');
  }, [navigate]);

  return (
    <StudioContext.Provider
      value={{
        route,
        navigate,
        activeToolTab,
        setActiveToolTab,
        user,
        setUser,
        refreshUser,
        logout,
        theme,
        toggleTheme,
        locale,
        setLocale,
        t: TRANSLATIONS[locale],
        bootstrap,
        refreshBootstrap,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio() {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
