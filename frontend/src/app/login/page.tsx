'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';
import type { MePayload } from '@/components/AppShell';

export default function LoginPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const trimmed = identifier.trim();
      if (trimmed.includes('@')) {
        await apiRequest('/api/v1/auth/sign-in/email', {
          method: 'POST',
          body: { email: trimmed.toLowerCase(), password },
        });
      } else {
        await apiRequest('/api/v1/auth/sign-in/username', {
          method: 'POST',
          body: { username: trimmed.toLowerCase(), password },
        });
      }

      const me = await apiRequest<MePayload>('/api/v1/auth/me');
      if (me.user.mustChangePassword) {
        router.push('/reset-password?mode=change');
      } else if (me.activeRole === 'OWNER') {
        router.push('/users');
      } else {
        router.push('/settings');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <div className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-6 shadow-sm space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-900">{t.auth.loginTitle}</h1>
            <p className="text-sm text-slate-600 mt-0.5">{t.auth.loginSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => setLocale(locale === 'en' ? 'gu' : 'en')}
            className="text-xs px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            {locale === 'en' ? 'ગુજરાતી' : 'English'}
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {t.auth.emailOrUsername}
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              placeholder="owner@workshop.in or ramesh_op"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {t.auth.password}
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white font-medium text-sm disabled:opacity-60"
          >
            {loading ? t.common.loading : t.auth.signIn}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
          <Link href="/reset-password" className="text-[var(--accent-primary)] hover:underline">
            {t.auth.forgotPassword}
          </Link>
          <span>
            {t.auth.noAccount}{' '}
            <Link
              href="/register"
              className="text-[var(--accent-primary)] font-medium hover:underline"
            >
              {t.auth.registerLink}
            </Link>
          </span>
        </div>
      </div>
    </div>
  );
}
