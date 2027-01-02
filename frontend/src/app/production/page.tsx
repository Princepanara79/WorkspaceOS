'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface DashboardData {
  summary: {
    totalActiveJobCards: number;
    activeJobs: number;
    awaitingInspection: number;
    onHold: number;
    reworkRequired: number;
    delayedJobs: number;
  };
  machineWorkload: Array<{
    id: string;
    code: string;
    name: string;
    activeOperationsCount: number;
  }>;
}

export default function ProductionDashboardPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meData, dashData] = await Promise.all([
        apiRequest<MePayload>('/api/v1/auth/me'),
        apiRequest<DashboardData>('/api/v1/production/dashboard'),
      ]);
      setMe(meData);
      setData(dashData);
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

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">Production Dashboard</h1>
          <div className="flex gap-2">
            <Link
              href="/production/logs"
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium"
            >
              Production Logs
            </Link>
            <Link
              href="/job-cards"
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              View Job Cards
            </Link>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {data && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Active Total', val: data.summary.totalActiveJobCards },
                { label: 'In Progress', val: data.summary.activeJobs },
                { label: 'Awaiting Inspection', val: data.summary.awaitingInspection },
                { label: 'Rework Required', val: data.summary.reworkRequired },
                { label: 'On Hold', val: data.summary.onHold },
                { label: 'Delayed', val: data.summary.delayedJobs },
              ].map((card) => (
                <div
                  key={card.label}
                  className="bg-white border border-[var(--border-subtle)] rounded-xl p-4"
                >
                  <p className="text-xs text-slate-500">{card.label}</p>
                  <p className="text-2xl font-bold tabular-nums text-slate-900 mt-1">{card.val}</p>
                </div>
              ))}
            </div>

            <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-slate-900">Machine Workload</h2>
              {data.machineWorkload.length === 0 ? (
                <p className="text-sm text-slate-500">No active machines registered.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.machineWorkload.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between text-sm">
                      <span>
                        <span className="font-mono font-semibold">{m.code}</span> — {m.name}
                      </span>
                      <span className="text-xs font-mono px-2.5 py-1 rounded bg-slate-100">
                        {m.activeOperationsCount} active op(s)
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
