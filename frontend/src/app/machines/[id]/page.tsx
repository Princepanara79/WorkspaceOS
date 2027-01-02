'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface MachineDetail {
  id: string;
  code: string;
  name: string;
  machineType: string;
  status: 'active' | 'maintenance' | 'retired';
  notes?: string | null;
  hourlyRate?: string;
  version?: number;
}

export default function MachineDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [machine, setMachine] = useState<MachineDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meData, mData] = await Promise.all([
        apiRequest<MePayload>('/api/v1/auth/me'),
        apiRequest<MachineDetail>(`/api/v1/machines/${id}`),
      ]);
      setMe(meData);
      setMachine(mData);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }, [id, router, t.common.error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleStatusChange(nextStatus: 'active' | 'maintenance' | 'retired') {
    if (!machine || !machine.version) return;
    setError(null);
    try {
      const updated = await apiRequest<MachineDetail>(`/api/v1/machines/${id}`, {
        method: 'PATCH',
        body: { status: nextStatus, version: machine.version },
      });
      setMachine(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canEdit = me.activeRole === 'OWNER' || me.activeRole === 'SUPERVISOR';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <Link href="/machines" className="text-xs text-[var(--accent-primary)] hover:underline">
          ← Back to Machines
        </Link>
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}
        {machine && (
          <div className="bg-white border border-[var(--border-subtle)] rounded-xl p-6 space-y-4">
            <h1 className="text-2xl font-bold text-slate-900">
              <span className="font-mono">{machine.code}</span> — {machine.name}
            </h1>
            <p className="text-sm text-slate-600">
              Type: {machine.machineType} · Status: <strong>{machine.status}</strong>
            </p>
            {canEdit && (
              <div className="flex flex-wrap gap-2 pt-2">
                {(['active', 'maintenance', 'retired'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => void handleStatusChange(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                      machine.status === st
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Mark {st}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
