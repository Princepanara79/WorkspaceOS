'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface JobCardDetail {
  id: string;
  jobCardNumber: string;
  partNumberSnapshot: string;
  partNameSnapshot: string;
  drawingRevisionSnapshot: string | null;
  unitSnapshot: string;
  plannedQty: string;
  status: string;
  priority: string;
  operations: Array<{
    id: string;
    sequenceNumber: number;
    operationName: string;
    operationType: string;
    status: string;
    machine: { code: string; name: string } | null;
  }>;
  progress: {
    grossProducedQty: string;
    rejectedQty: string;
    reworkQty: string;
    acceptedQty: string;
    verifiedGoodQty: string;
    remainingQty: string;
  };
}

export default function JobCardDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [jc, setJc] = useState<JobCardDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meData, jcData] = await Promise.all([
        apiRequest<MePayload>('/api/v1/auth/me'),
        apiRequest<JobCardDetail>(`/api/v1/job-cards/${id}`),
      ]);
      setMe(meData);
      setJc(jcData);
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

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <Link
              href="/job-cards"
              className="text-xs text-[var(--accent-primary)] hover:underline"
            >
              ← Back to Job Cards
            </Link>
            <h1 className="text-2xl font-bold text-slate-900 font-mono mt-1">
              {jc?.jobCardNumber ?? 'Job Card'}
            </h1>
            {jc && (
              <p className="text-xs text-slate-600">
                {jc.partNumberSnapshot} — {jc.partNameSnapshot}
                {jc.drawingRevisionSnapshot ? ` (Rev ${jc.drawingRevisionSnapshot})` : ''} · Status:{' '}
                <strong>{jc.status}</strong>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/job-cards/${id}/operations`}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium"
            >
              Operations Routing
            </Link>
            <Link
              href={`/job-cards/${id}/production`}
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              Log / Verify Production
            </Link>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {jc && (
          <>
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Planned', val: jc.plannedQty },
                { label: 'Gross Produced', val: jc.progress.grossProducedQty },
                { label: 'Accepted', val: jc.progress.acceptedQty },
                { label: 'Verified Good', val: jc.progress.verifiedGoodQty },
                { label: 'Rejected', val: jc.progress.rejectedQty },
                { label: 'Rework', val: jc.progress.reworkQty },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-white border border-[var(--border-subtle)] rounded-xl p-3"
                >
                  <p className="text-[11px] text-slate-500 uppercase">{stat.label}</p>
                  <p className="text-lg font-bold tabular-nums text-slate-900 mt-0.5">{stat.val}</p>
                </div>
              ))}
            </section>

            <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-3">
              <h2 className="font-semibold text-slate-900">Operations ({jc.operations.length})</h2>
              <div className="divide-y divide-slate-100">
                {jc.operations.map((op) => (
                  <div key={op.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <span className="font-mono font-semibold">#{op.sequenceNumber}</span>{' '}
                      {op.operationName}{' '}
                      <span className="text-xs text-slate-500">({op.operationType})</span>
                      {op.machine && (
                        <span className="ml-2 text-xs text-slate-500">· {op.machine.code}</span>
                      )}
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {op.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
