'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { getMessages } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

function AcceptInviteInner() {
  const router = useRouter();
  const params = useSearchParams();
  const tokenFromUrl = params.get('token') ?? '';
  const t = getMessages('en');

  const [token, setToken] = useState(tokenFromUrl);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiRequest('/api/v1/invitations/accept', {
        method: 'POST',
        body: { token, name, password },
      });
      setDone(true);
      setTimeout(() => router.push('/login'), 1200);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <div className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-6 shadow-sm space-y-5">
        <h1 className="text-xl font-bold text-slate-900">{t.auth.acceptInviteTitle}</h1>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}
        {done && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            Invitation accepted! Redirecting to login...
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {!tokenFromUrl && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Invitation Token
              </label>
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {t.auth.fullName}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {t.auth.password}
            </label>
            <input
              type="password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-[var(--accent-primary)] text-white font-medium text-sm disabled:opacity-60"
          >
            {loading ? t.common.loading : t.auth.acceptInviteBtn}
          </button>
        </form>

        <p className="text-xs text-slate-600 text-center pt-2 border-t border-slate-100">
          <Link href="/login" className="text-[var(--accent-primary)] hover:underline">
            {t.auth.loginLink}
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-600">Loading...</div>}>
      <AcceptInviteInner />
    </Suspense>
  );
}
