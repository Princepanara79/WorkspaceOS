'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface OperationItem {
  id: string;
  sequenceNumber: number;
  operationName: string;
  machineId: string | null;
  status: string;
}

interface LogItem {
  id: string;
  grossProducedQty: string;
  rejectedQty: string;
  reworkQty: string;
  isReworkCompletion: boolean;
  isReversed: boolean;
  producedAt: string;
  operation: { sequenceNumber: number; operationName: string };
  inspections: Array<{
    id: string;
    inspectedQty: string;
    acceptedQty: string;
    rejectedQty: string;
    reworkQty: string;
    isVerified: boolean;
  }>;
}

export default function JobCardProductionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [ops, setOps] = useState<OperationItem[]>([]);
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [operationId, setOperationId] = useState('');
  const [grossQty, setGrossQty] = useState('10');
  const [rejectedQty, setRejectedQty] = useState('0');
  const [reworkQty, setReworkQty] = useState('0');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meData, opsRes, logsRes] = await Promise.all([
        apiRequest<MePayload>('/api/v1/auth/me'),
        apiRequest<OperationItem[]>(`/api/v1/job-cards/${id}/operations`),
        apiRequest<{ items: LogItem[] }>(`/api/v1/production/logs?jobCardId=${id}&pageSize=50`),
      ]);
      setMe(meData);
      setOps(opsRes);
      setLogs(logsRes.items);
      if (opsRes.length > 0 && !operationId) {
        setOperationId(opsRes[0]!.id);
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
  }, [id, operationId, router, t.common.error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!operationId) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    const clientUpdateId = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    try {
      await apiRequest(`/api/v1/operations/${operationId}/production-logs`, {
        method: 'POST',
        body: {
          grossProducedQty: grossQty,
          rejectedQty,
          reworkQty,
          notes: notes || null,
          clientUpdateId,
        },
      });
      setSuccessMsg('Production entry recorded.');
      setNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInspectAndVerify(log: LogItem) {
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(`/api/v1/production/logs/${log.id}/inspect`, {
        method: 'POST',
        body: {
          inspectedQty: log.grossProducedQty,
          acceptedQty: log.grossProducedQty,
          rejectedQty: '0',
          reworkQty: '0',
          result: 'approved',
          verifyImmediately: true,
        },
      });
      setSuccessMsg('Production log inspected and verified.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canVerify = me.activeRole === 'OWNER' || me.activeRole === 'SUPERVISOR';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <Link
          href={`/job-cards/${id}`}
          className="text-xs text-[var(--accent-primary)] hover:underline"
        >
          ← Back to Job Card
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">Shop-Floor Production Entry</h1>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            {successMsg}
          </div>
        )}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-4"
        >
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Operation *</label>
            <select
              required
              value={operationId}
              onChange={(e) => setOperationId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base"
            >
              {ops.map((op) => (
                <option key={op.id} value={op.id}>
                  #{op.sequenceNumber} — {op.operationName} ({op.status})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Gross Produced *
              </label>
              <input
                type="number"
                step="0.0001"
                min="0"
                required
                value={grossQty}
                onChange={(e) => setGrossQty(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-xl font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Rejected</label>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={rejectedQty}
                onChange={(e) => setRejectedQty(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-xl font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Rework</label>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={reworkQty}
                onChange={(e) => setReworkQty(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-xl font-bold tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[var(--accent-primary)] text-white text-base font-semibold"
          >
            {submitting ? 'Submitting...' : 'Submit Production Entry'}
          </button>
        </form>

        <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">Production Logs ({logs.length})</h2>
          <div className="divide-y divide-slate-100">
            {logs.map((l) => (
              <div
                key={l.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">
                    Op #{l.operation.sequenceNumber} ({l.operation.operationName}) — Gross:{' '}
                    <span className="tabular-nums font-bold">{l.grossProducedQty}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Rejected: {l.rejectedQty} · Rework: {l.reworkQty} ·{' '}
                    {new Date(l.producedAt).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {l.inspections.some((i) => i.isVerified) ? (
                    <span className="text-xs px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 font-medium">
                      Verified
                    </span>
                  ) : (
                    canVerify && (
                      <button
                        type="button"
                        onClick={() => void handleInspectAndVerify(l)}
                        className="text-xs px-3 py-1.5 rounded bg-emerald-700 text-white font-medium"
                      >
                        Inspect & Verify
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
