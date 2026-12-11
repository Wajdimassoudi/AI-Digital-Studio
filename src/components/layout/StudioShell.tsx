import React, { useState } from 'react';
import {
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Moon,
  PenTool,
  Share2,
  Shield,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { LocaleCode, ToolId } from '../../types/studio';

const TOOL_LINKS: Array<{ id: ToolId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'writer', label: 'AI Writer', icon: PenTool },
  { id: 'translator', label: 'AI Translator', icon: Globe },
  { id: 'cv', label: 'AI CV Maker', icon: UserCheck },
  { id: 'document', label: 'Document Assistant', icon: FileText },
  { id: 'image', label: 'Image Generator', icon: ImageIcon },
  { id: 'video', label: 'Short Video Studio', icon: Film },
  { id: 'social', label: 'Social Media Manager', icon: Share2 },
  { id: 'email', label: 'Email Assistant', icon: Mail },
];

export function StudioShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const {
    route,
    navigate,
    activeToolTab,
    setActiveToolTab,
    user,
    logout,
    theme,
    toggleTheme,
    locale,
    setLocale,
  } = useStudio();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2">
          <button
            onClick={() => navigate('/')}
            className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap cursor-pointer"
          >
            AI Digital Studio
          </button>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-zinc-500">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1">
          <div className="px-2 pb-1 text-[11px] font-medium text-zinc-500">Workspace</div>
          <button
            onClick={() => {
              navigate('/dashboard');
              setSidebarOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
              route === '/dashboard'
                ? 'bg-blue-600 text-white font-medium'
                : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span className="truncate">Personal Dashboard</span>
          </button>

          {isAdmin && (
            <button
              onClick={() => {
                navigate('/admin');
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
                route === '/admin'
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span className="truncate">Super-Admin Console</span>
            </button>
          )}
        </div>

        <div className="space-y-1">
          <div className="px-2 pb-1 text-[11px] font-medium text-zinc-500">AI Tools</div>
          {TOOL_LINKS.map((t) => {
            const Icon = t.icon;
            const active = route === '/workspace' && activeToolTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setActiveToolTab(t.id);
                  navigate('/workspace', t.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white font-medium'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
        <div className="px-2">
          <div className="text-xs font-medium text-slate-900 dark:text-white truncate">{user?.fullName}</div>
          <div className="text-[11px] text-zinc-500 truncate">{user?.email}</div>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800/70 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-zinc-50 dark:bg-[#09090B] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0D0D10]">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-[#0D0D10] border-r border-zinc-200 dark:border-zinc-800 h-full overflow-y-auto">
            {sidebarContent}
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-6 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0D0D10] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-zinc-200 dark:border-zinc-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold truncate text-slate-900 dark:text-white">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => navigate('/pricing')}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-mono tabular-nums hover:border-blue-600 transition-colors whitespace-nowrap cursor-pointer"
            >
              {user?.credits.availableCredits.toLocaleString() ?? 0} credits · {user?.plan?.name || 'Free'}
            </button>

            <button
              onClick={toggleTheme}
              aria-label="Toggle Theme"
              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <select
              aria-label="Language"
              value={locale}
              onChange={(e) => setLocale(e.target.value as LocaleCode)}
              className="hidden sm:block px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
            >
              <option value="en">EN</option>
              <option value="fr">FR</option>
              <option value="ar">AR</option>
            </select>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
