'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  Activity,
  Building2,
  ClipboardList,
  Cpu,
  FileText,
  KeyRound,
  Layers,
  LogOut,
  Menu,
  Settings,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { getMessages, type Locale } from '@/i18n/messages';
import { apiRequest, clearCsrfCache } from '@/lib/api-client';

export interface MePayload {
  user: {
    id: string;
    name: string;
    email: string | null;
    username: string | null;
    mustChangePassword: boolean;
  };
  activeTenantId: string | null;
  activeRole: 'OWNER' | 'OFFICE' | 'SUPERVISOR' | 'OPERATOR' | null;
  memberships: Array<{
    id: string;
    tenantId: string;
    role: 'OWNER' | 'OFFICE' | 'SUPERVISOR' | 'OPERATOR';
    workshopName: string;
    defaultLanguage: string;
  }>;
}

interface AppShellProps {
  me: MePayload;
  locale: Locale;
  onLocaleChange: (next: Locale) => void;
  children: React.ReactNode;
}

export function AppShell({ me, locale, onLocaleChange, children }: AppShellProps) {
  const t = getMessages(locale);
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeWorkshop = me.memberships.find((m) => m.tenantId === me.activeTenantId);
  const isOwner = me.activeRole === 'OWNER';
  const isCommercialRole =
    me.activeRole === 'OWNER' || me.activeRole === 'OFFICE' || me.activeRole === 'SUPERVISOR';

  async function handleLogout() {
    try {
      await apiRequest('/api/v1/auth/sign-out', { method: 'POST', body: {} });
    } finally {
      clearCsrfCache();
      router.push('/login');
    }
  }

  async function handleSwitchTenant(tenantId: string) {
    await apiRequest('/api/v1/auth/select-tenant', {
      method: 'POST',
      body: { tenantId },
    });
    window.location.reload();
  }

  const navItems = [
    ...(isCommercialRole
      ? [
          { href: '/customers', label: t.nav.customers, icon: Users },
          { href: '/parts', label: t.nav.parts, icon: Layers },
          { href: '/orders', label: t.nav.orders, icon: ClipboardList },
          { href: '/challans', label: t.nav.challans, icon: FileText },
        ]
      : []),
    { href: '/job-cards', label: t.nav.jobCards, icon: Wrench },
    { href: '/production', label: t.nav.production, icon: Activity },
    ...(isCommercialRole ? [{ href: '/machines', label: t.nav.machines, icon: Cpu }] : []),
    ...(isOwner
      ? [
          { href: '/users', label: t.nav.users, icon: Users },
          { href: '/settings', label: t.nav.settings, icon: Settings },
        ]
      : []),
    { href: '/reset-password?mode=change', label: t.nav.changePassword, icon: KeyRound },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--bg-canvas)]">
      {/* Mobile Header (360px+) */}
      <header className="print:hidden md:hidden flex items-center justify-between bg-slate-900 text-white px-4 py-3">
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-amber-400" />
          <span className="font-semibold text-sm truncate max-w-[180px]">
            {activeWorkshop?.workshopName ?? t.appName}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onLocaleChange(locale === 'en' ? 'gu' : 'en')}
            className="text-xs px-2 py-1 rounded bg-slate-800 border border-slate-700"
          >
            {locale === 'en' ? 'ગુજ' : 'EN'}
          </button>
          <button
            type="button"
            aria-label="Toggle Menu"
            onClick={() => setMobileOpen((v) => !v)}
            className="p-1.5 rounded hover:bg-slate-800"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`print:hidden ${
          mobileOpen ? 'flex' : 'hidden'
        } md:flex flex-col w-full md:w-64 bg-slate-900 text-slate-100 p-4 justify-between shrink-0`}
      >
        <div className="space-y-6">
          <div className="hidden md:block">
            <div className="flex items-center gap-2">
              <Building2 className="w-6 h-6 text-amber-400" />
              <span className="font-bold text-lg tracking-tight">{t.appName}</span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{t.tagline}</p>
          </div>

          {me.memberships.length > 1 ? (
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                Workshop
              </label>
              <select
                value={me.activeTenantId ?? ''}
                onChange={(e) => void handleSwitchTenant(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-sm text-white"
              >
                {me.memberships.map((m) => (
                  <option key={m.tenantId} value={m.tenantId}>
                    {m.workshopName} ({m.role})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            activeWorkshop && (
              <div className="bg-slate-800/70 rounded-lg p-3 border border-slate-800">
                <p className="text-sm font-medium truncate">{activeWorkshop.workshopName}</p>
                <p className="text-xs text-amber-400 font-mono mt-0.5">{me.activeRole}</p>
              </div>
            )
          )}

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href.split('?')[0];
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
                    active
                      ? 'bg-[var(--accent-primary)] text-white font-medium'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-800 space-y-3 mt-6">
          <div className="hidden md:flex items-center justify-between text-xs text-slate-400">
            <span>Language</span>
            <button
              type="button"
              onClick={() => onLocaleChange(locale === 'en' ? 'gu' : 'en')}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
            >
              {locale === 'en' ? 'English / ગુજરાતી' : 'ગુજરાતી / English'}
            </button>
          </div>
          <div className="text-xs text-slate-400 truncate">
            <span className="text-slate-200 font-medium block truncate">{me.user.name}</span>
            <span>{me.user.email ?? me.user.username}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.nav.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 p-4 md:p-8 max-w-5xl w-full mx-auto">{children}</main>
    </div>
  );
}
