'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface OrderOption {
  id: string;
  orderNumber: string;
  status: string;
  customer: { name: string };
  lines: Array<{
    id: string;
    partNumberSnapshot: string;
    descriptionSnapshot: string;
    orderedQty: string;
    plannedQty: string;
  }>;
}

export default function NewJobCardPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [orders, setOrders] = useState<OrderOption[]>([]);
  const [orderId, setOrderId] = useState('');
  const [orderLineId, setOrderLineId] = useState('');
  const [plannedQty, setPlannedQty] = useState('10');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [opName, setOpName] = useState('CNC Turning');
  const [opType, setOpType] = useState('machining');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInit = useCallback(async () => {
    try {
      const [meData, ordRes] = await Promise.all([
        apiRequest<MePayload>('/api/v1/auth/me'),
        apiRequest<{ items: OrderOption[] }>('/api/v1/orders?pageSize=100'),
      ]);
      setMe(meData);
      setOrders(
        ordRes.items.filter((o) =>
          ['confirmed', 'in_production', 'ready_to_dispatch', 'partially_dispatched'].includes(
            o.status,
          ),
        ),
      );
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
    void loadInit();
  }, [loadInit]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const created = await apiRequest<{ id: string }>('/api/v1/job-cards', {
        method: 'POST',
        body: {
          orderLineId,
          plannedQty,
          priority,
          operations: [
            {
              sequenceNumber: 1,
              operationName: opName,
              operationType: opType,
            },
          ],
        },
      });
      router.push(`/job-cards/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setSaving(false);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const selectedOrder = orders.find((o) => o.id === orderId);

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <div>
          <Link href="/job-cards" className="text-xs text-[var(--accent-primary)] hover:underline">
            ← Back to Job Cards
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Issue Job Card</h1>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Confirmed Order *
              </label>
              <select
                required
                value={orderId}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  setOrderLineId('');
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select confirmed order...</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} — {o.customer.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Order Line *</label>
              <select
                required
                value={orderLineId}
                onChange={(e) => setOrderLineId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select order line...</option>
                {(selectedOrder?.lines ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.partNumberSnapshot} (Ordered: {l.orderedQty}, Planned: {l.plannedQty})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Planned Quantity *
              </label>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                required
                value={plannedQty}
                onChange={(e) => setPlannedQty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as typeof priority)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Operation Name *
              </label>
              <input
                type="text"
                required
                value={opName}
                onChange={(e) => setOpName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Operation Type *
              </label>
              <input
                type="text"
                required
                value={opType}
                onChange={(e) => setOpType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
          >
            {saving ? 'Creating...' : 'Create Job Card'}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
