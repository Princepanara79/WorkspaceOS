'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest, formatInr } from '@/lib/api-client';

interface OrderLine {
  id: string;
  partNumberSnapshot: string;
  descriptionSnapshot: string;
  unitSnapshot: string;
  orderedQty: string;
  dispatchedQty: string;
  remainingQty: string;
  unitRate?: string;
  lineTotal?: string;
}

interface OrderDetail {
  id: string;
  orderNumber: string;
  customerPoNumber: string | null;
  orderDate: string;
  dueDate: string;
  status: string;
  scheduleFlag: string;
  orderTotal?: string;
  cancellationReason: string | null;
  customer: { id: string; customerCode: string; name: string };
  lines: OrderLine[];
  challans: Array<{ id: string; direction: string; challanNumber: string; status: string }>;
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      const ord = await apiRequest<OrderDetail>(`/api/v1/orders/${id}`);
      setOrder(ord);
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

  async function handleConfirm() {
    setError(null);
    try {
      await apiRequest(`/api/v1/orders/${id}/confirm`, { method: 'POST' });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  async function handleCancel(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(`/api/v1/orders/${id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason },
      });
      setCancelReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canManage = me.activeRole === 'OWNER' || me.activeRole === 'OFFICE';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <Link href="/orders" className="text-xs text-[var(--accent-primary)] hover:underline">
              ← Back to Orders
            </Link>
            <h1 className="text-2xl font-bold text-slate-900 mt-1 font-mono">
              {order?.orderNumber ?? 'Order'}
            </h1>
            {order && (
              <p className="text-xs text-slate-500 mt-0.5">
                {order.customer.name} · Status: <strong>{order.status}</strong> · Due:{' '}
                {new Date(order.dueDate).toLocaleDateString('en-IN')}
              </p>
            )}
          </div>
          {canManage && order?.status === 'draft' && (
            <button
              type="button"
              onClick={() => void handleConfirm()}
              className="self-start sm:self-auto px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium"
            >
              Confirm Order
            </button>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {order && (
          <>
            {order.cancellationReason && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900">
                Cancelled: {order.cancellationReason}
              </div>
            )}

            <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Order Lines</h2>
                {order.orderTotal !== undefined && (
                  <span className="text-sm font-bold tabular-nums">
                    Total: {formatInr(order.orderTotal)}
                  </span>
                )}
              </div>
              <div className="divide-y divide-slate-100">
                {order.lines.map((l) => (
                  <div
                    key={l.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        <span className="font-mono">{l.partNumberSnapshot}</span> —{' '}
                        {l.descriptionSnapshot}
                      </p>
                      <p className="text-xs text-slate-500">
                        Ordered: {l.orderedQty} {l.unitSnapshot} · Dispatched: {l.dispatchedQty} ·
                        Remaining: {l.remainingQty}
                      </p>
                    </div>
                    {l.lineTotal !== undefined && (
                      <div className="text-right tabular-nums">
                        <p className="font-semibold">{formatInr(l.lineTotal)}</p>
                        <p className="text-xs text-slate-500">@ {formatInr(l.unitRate)}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {canManage && (order.status === 'draft' || order.status === 'confirmed') && (
              <form
                onSubmit={(e) => void handleCancel(e)}
                className="bg-white border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row gap-3"
              >
                <input
                  type="text"
                  required
                  minLength={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Reason for cancelling order..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-red-700 text-white text-sm font-medium"
                >
                  Cancel Order
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
