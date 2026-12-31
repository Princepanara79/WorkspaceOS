'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface MemberRow {
  id: string;
  role: 'OWNER' | 'OFFICE' | 'SUPERVISOR' | 'OPERATOR';
  active: boolean;
  version: number;
  user: {
    id: string;
    name: string;
    email: string | null;
    username: string | null;
    active: boolean;
    mustChangePassword: boolean;
  };
}

interface InvitationRow {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  usedAt: string | null;
}

export default function UsersPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'OFFICE' | 'SUPERVISOR'>('OFFICE');

  const [opName, setOpName] = useState('');
  const [opUsername, setOpUsername] = useState('');
  const [opPassword, setOpPassword] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      if (meData.user.mustChangePassword) {
        router.replace('/reset-password?mode=change');
        return;
      }
      if (meData.activeRole === 'OWNER') {
        const [mList, invList] = await Promise.all([
          apiRequest<MemberRow[]>('/api/v1/users'),
          apiRequest<InvitationRow[]>('/api/v1/invitations'),
        ]);
        setMembers(mList);
        setInvitations(invList);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }, [router, t.common.error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest('/api/v1/invitations', {
        method: 'POST',
        body: { email: inviteEmail, role: inviteRole },
      });
      setInviteEmail('');
      setActionMsg('Invitation sent.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  async function handleCreateOperator(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest('/api/v1/users/operators', {
        method: 'POST',
        body: { name: opName, username: opUsername, password: opPassword },
      });
      setOpName('');
      setOpUsername('');
      setOpPassword('');
      setActionMsg('Operator account created (password change required on first login).');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  async function handleDeactivate(membershipId: string) {
    setError(null);
    setActionMsg(null);
    try {
      await apiRequest(`/api/v1/users/${membershipId}/deactivate`, {
        method: 'POST',
      });
      setActionMsg('Member deactivated and sessions invalidated.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        {t.common.loading}
      </div>
    );
  }

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">{t.users.title}</h1>

        {me.activeRole !== 'OWNER' ? (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
            {t.users.noPermission}
          </div>
        ) : (
          <>
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {error}
              </div>
            )}
            {actionMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
                {actionMsg}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Invite Form */}
              <form
                onSubmit={(e) => void handleInvite(e)}
                className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-4"
              >
                <h2 className="font-semibold text-slate-900">{t.users.inviteTitle}</h2>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.auth.email}
                  </label>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as 'OFFICE' | 'SUPERVISOR')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="OFFICE">OFFICE</option>
                    <option value="SUPERVISOR">SUPERVISOR</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
                >
                  {t.users.sendInvite}
                </button>
              </form>

              {/* Operator Form */}
              <form
                onSubmit={(e) => void handleCreateOperator(e)}
                className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-4"
              >
                <h2 className="font-semibold text-slate-900">{t.users.createOperatorTitle}</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t.auth.fullName}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={opName}
                      onChange={(e) => setOpName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t.auth.username}
                    </label>
                    <input
                      type="text"
                      required
                      value={opUsername}
                      onChange={(e) => setOpUsername(e.target.value)}
                      placeholder="ramesh_cnc"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.auth.password}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={opPassword}
                    onChange={(e) => setOpPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-medium"
                >
                  {t.users.createOperator}
                </button>
              </form>
            </div>

            {/* Members List */}
            <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-slate-900">{t.users.membersTitle}</h2>
              {members.length === 0 ? (
                <p className="text-sm text-slate-500">{t.common.empty}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {m.user.name}{' '}
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {m.role}
                          </span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {m.user.email ?? m.user.username} ·{' '}
                          <span className={m.active ? 'text-emerald-700' : 'text-red-700'}>
                            {m.active ? t.users.active : t.users.inactive}
                          </span>
                          {m.user.mustChangePassword && ` · ${t.users.mustChangePw}`}
                        </p>
                      </div>
                      {m.active && (
                        <button
                          type="button"
                          onClick={() => void handleDeactivate(m.id)}
                          className="self-start sm:self-auto text-xs px-3 py-1.5 rounded border border-red-200 text-red-700 hover:bg-red-50"
                        >
                          {t.users.deactivate}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Invitations */}
            <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-slate-900">{t.users.invitationsTitle}</h2>
              {invitations.length === 0 ? (
                <p className="text-sm text-slate-500">{t.common.empty}</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {invitations.map((inv) => (
                    <div key={inv.id} className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-medium text-slate-800">{inv.email}</span>{' '}
                        <span className="text-xs font-mono text-slate-500">({inv.role})</span>
                      </div>
                      <span className="text-xs text-slate-500">
                        {inv.usedAt
                          ? 'Used'
                          : `Expires ${new Date(inv.expiresAt).toLocaleDateString()}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
