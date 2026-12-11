import React, { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { LocaleCode } from '../../types/studio';

export function MarketingLayout({ children }: { children: React.ReactNode }) {
  const { route, navigate, user, theme, toggleTheme, locale, setLocale, t } = useStudio();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ label: string; to: '/' | '/features' | '/tools' | '/pricing' | '/about' | '/contact' }> = [
    { label: t.nav.features, to: '/features' },
    { label: t.nav.tools, to: '/tools' },
    { label: t.nav.pricing, to: '/pricing' },
    { label: t.nav.about, to: '/about' },
    { label: t.nav.contact, to: '/contact' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#09090B] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-zinc-200 dark:border-zinc-800/90 bg-white/95 dark:bg-[#09090B]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            onClick={() => navigate('/')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            AI Digital Studio
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400">
            {navItems.map((item) => {
              const active = route === item.to;
              return (
                <button
                  key={item.to}
                  onClick={() => navigate(item.to)}
                  className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                    active
                      ? 'text-slate-900 dark:text-white border-b border-blue-600'
                      : 'hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => navigate(user ? '/workspace' : '/login')}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? t.nav.dashboard : t.nav.launch}
            </button>
            <button
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle Menu"
              className="md:hidden p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#09090B] px-6 py-4 space-y-3">
            {navItems.map((item) => (
              <button
                key={item.to}
                onClick={() => {
                  navigate(item.to);
                  setMobileOpen(false);
                }}
                className="block w-full text-left py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:text-blue-600"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0C0C0F] mt-24">
        <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-4 space-y-4">
            <div className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              AI Digital Studio
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xs">
              Commercial AI production platform built for teams across North America, Europe, MENA, and Asia-Pacific.
            </p>
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={toggleTheme}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
              </button>

              <select
                aria-label="Language"
                value={locale}
                onChange={(e) => setLocale(e.target.value as LocaleCode)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
              >
                <option value="en">English (US/Global)</option>
                <option value="fr">Français</option>
                <option value="ar">العربية</option>
              </select>
            </div>
          </div>

          <div className="md:col-span-2 space-y-3">
            <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Platform</h4>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
              <li><button onClick={() => navigate('/features')} className="hover:text-blue-600 cursor-pointer">Features</button></li>
              <li><button onClick={() => navigate('/tools')} className="hover:text-blue-600 cursor-pointer">AI Tools</button></li>
              <li><button onClick={() => navigate('/pricing')} className="hover:text-blue-600 cursor-pointer">Pricing</button></li>
              <li><button onClick={() => navigate('/about')} className="hover:text-blue-600 cursor-pointer">About Us</button></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Account</h4>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
              <li><button onClick={() => navigate('/login')} className="hover:text-blue-600 cursor-pointer">Sign In</button></li>
              <li><button onClick={() => navigate('/register')} className="hover:text-blue-600 cursor-pointer">Create Account</button></li>
              <li><button onClick={() => navigate('/forgot-password')} className="hover:text-blue-600 cursor-pointer">Reset Password</button></li>
              <li><button onClick={() => navigate('/contact')} className="hover:text-blue-600 cursor-pointer">Contact Support</button></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Legal & Trust</h4>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
              <li><button onClick={() => navigate('/privacy')} className="hover:text-blue-600 cursor-pointer">Privacy Policy</button></li>
              <li><button onClick={() => navigate('/terms')} className="hover:text-blue-600 cursor-pointer">Terms of Service</button></li>
              <li><button onClick={() => navigate('/refund')} className="hover:text-blue-600 cursor-pointer">Refund Policy</button></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-zinc-200 dark:border-zinc-800/80 py-6 px-6 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <span>© {new Date().getFullYear()} AI Digital Studio Inc. All rights reserved.</span>
          <span>United States · European Union · Global Multi-Region Routing</span>
        </div>
      </footer>
    </div>
  );
}
