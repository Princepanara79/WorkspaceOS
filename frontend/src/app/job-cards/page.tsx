'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface JobCardItem {
  id: string;
  jobCardNumber: string;
  partNumberSnapshot: string;
  partNameSnapshot: string;
  unitSnapshot: string;
  plannedQty: string;
  status: string;
  targetCompletionDate: string | null;
  progress: {
    grossProducedQty: string;
    acceptedQty: string;
    verifiedGoodQty: string;
    currentOperation: { sequenceNumber: number; operationName: string } | null;
  };
}

export default function JobCardsPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [items, setItems] = useState<JobCardItem[]>([]);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      const params = new URLSearchParams({
        status,
        pageSize: '50',
        ...(q ? { q } : {}),
      });
      const res = await apiRequest<{ items: JobCardItem[] }>(
        `/api/v1/job-cards?${params.toString()}`,
      );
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
  }, [q, router, status, t.common.error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canCreate = me.activeRole === 'OWNER' || me.activeRole === 'OFFICE';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">{t.nav.jobCards}</h1>
          {canCreate && (
            <Link
              href="/job-cards/new"
              className="self-start sm:self-auto px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              + New Job Card
            </Link>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search JC #, part #..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="not_started">Not Started</option>
            <option value="in_progress">In Progress</option>
            <option value="awaiting_inspection">Awaiting Inspection</option>
            <option value="rework_required">Rework Required</option>
            <option value="completed">Completed</option>
            <option value="on_hold">On Hold</option>
          </select>
        </div>

        {items.length === 0 ? (
          <div className="bg-white border border-[var(--border-subtle)] rounded-xl p-8 text-center text-sm text-slate-500">
            {t.common.empty}
          </div>
        ) : (
          <div className="bg-white border border-[var(--border-subtle)] rounded-xl divide-y divide-slate-100">
            {items.map((jc) => (
              <Link
                key={jc.id}
                href={`/job-cards/${jc.id}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-slate-900">
                      {jc.jobCardNumber}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {jc.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    <span className="font-mono">{jc.partNumberSnapshot}</span> —{' '}
                    {jc.partNameSnapshot}
                    {jc.progress.currentOperation
                      ? ` · Op #${jc.progress.currentOperation.sequenceNumber}: ${jc.progress.currentOperation.operationName}`
                      : ''}
                  </p>
                </div>
                <div className="text-xs tabular-nums text-slate-700 sm:text-right">
                  <p>
                    Planned: <strong>{jc.plannedQty}</strong> {jc.unitSnapshot}
                  </p>
                  <p>
                    Produced: {jc.progress.grossProducedQty} · Verified:{' '}
                    {jc.progress.verifiedGoodQty}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
