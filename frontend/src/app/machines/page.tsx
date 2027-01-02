'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest, formatInr } from '@/lib/api-client';

interface MachineItem {
  id: string;
  code: string;
  name: string;
  machineType: string;
  status: string;
  hourlyRate?: string;
}

export default function MachinesPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [items, setItems] = useState<MachineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [machineType, setMachineType] = useState('CNC Turning');
  const [hourlyRate, setHourlyRate] = useState('350.00');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      const res = await apiRequest<{ items: MachineItem[] }>('/api/v1/machines?pageSize=50');
      setItems(res.items);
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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/v1/machines', {
        method: 'POST',
        body: {
          code,
          name,
          machineType,
          ...(me?.activeRole === 'OWNER' ? { hourlyRate } : {}),
        },
      });
      setCode('');
      setName('');
      setShowCreate(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canCreate = me.activeRole === 'OWNER' || me.activeRole === 'SUPERVISOR';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">{t.nav.machines}</h1>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="self-start sm:self-auto px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              {showCreate ? 'Cancel' : '+ New Machine'}
            </button>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {showCreate && canCreate && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-4"
          >
            <h2 className="font-semibold text-slate-900">Register Machine</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Code *</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="CNC-01"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mazak QuickTurn 200"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Type *</label>
                <input
                  type="text"
                  required
                  value={machineType}
                  onChange={(e) => setMachineType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {me.activeRole === 'OWNER' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Hourly Rate (INR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={hourlyRate}
                    onChange={(e) => setHourlyRate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              )}
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              Save Machine
            </button>
          </form>
        )}

        {items.length === 0 ? (
          <div className="bg-white border border-[var(--border-subtle)] rounded-xl p-8 text-center text-sm text-slate-500">
            {t.common.empty}
          </div>
        ) : (
          <div className="bg-white border border-[var(--border-subtle)] rounded-xl divide-y divide-slate-100">
            {items.map((m) => (
              <Link
                key={m.id}
                href={`/machines/${m.id}`}
                className="p-4 flex items-center justify-between hover:bg-slate-50/70"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono">{m.code}</span> — {m.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {m.machineType} · Status: <strong>{m.status}</strong>
                  </p>
                </div>
                {m.hourlyRate !== undefined && (
                  <span className="text-xs font-mono text-slate-700">
                    {formatInr(m.hourlyRate)}/hr
                  </span>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
