'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface CustomerOption {
  id: string;
  customerCode: string;
  name: string;
}

interface PartOption {
  id: string;
  partNumber: string;
  partName: string;
  unit: string;
}

interface OrderOption {
  id: string;
  orderNumber: string;
  lines: Array<{ id: string; partId: string; partNumberSnapshot: string; orderedQty: string }>;
}

export default function NewChallanPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [parts, setParts] = useState<PartOption[]>([]);
  const [orders, setOrders] = useState<OrderOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [direction, setDirection] = useState<'inward' | 'outward'>('inward');
  const [customerId, setCustomerId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [challanDate, setChallanDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [vehicleNo, setVehicleNo] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<
    Array<{ partId: string; orderLineId: string; quantity: string }>
  >([{ partId: '', orderLineId: '', quantity: '10' }]);

  const loadInit = useCallback(async () => {
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      const custRes = await apiRequest<{ items: CustomerOption[] }>(
        '/api/v1/customers?pageSize=100',
      );
      setCustomers(custRes.items);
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

  useEffect(() => {
    if (!customerId) {
      setParts([]);
      setOrders([]);
      return;
    }
    Promise.all([
      apiRequest<{ items: PartOption[] }>(`/api/v1/parts?customerId=${customerId}&pageSize=100`),
      apiRequest<{ items: OrderOption[] }>(`/api/v1/orders?customerId=${customerId}&pageSize=100`),
    ])
      .then(([pRes, oRes]) => {
        setParts(pRes.items);
        setOrders(oRes.items);
      })
      .catch(() => {
        setParts([]);
        setOrders([]);
      });
  }, [customerId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const created = await apiRequest<{ id: string }>('/api/v1/challans', {
        method: 'POST',
        body: {
          direction,
          customerId,
          orderId: orderId || null,
          challanDate: new Date(`${challanDate}T00:00:00.000Z`).toISOString(),
          vehicleNo: vehicleNo || null,
          externalRef: externalRef || null,
          notes: notes || null,
          lines: lines.map((l) => ({
            partId: l.partId,
            orderLineId: l.orderLineId || null,
            quantity: l.quantity,
          })),
        },
      });
      router.push(`/challans/${created.id}`);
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
          <Link href="/challans" className="text-xs text-[var(--accent-primary)] hover:underline">
            ← Back to Challans
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">New Delivery Challan</h1>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Direction *</label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'inward' | 'outward')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="inward">Inward (Customer Receipt)</option>
                <option value="outward">Outward (Dispatch Draft)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
              <input
                type="date"
                required
                value={challanDate}
                onChange={(e) => setChallanDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer *</label>
              <select
                required
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setOrderId('');
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.customerCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Related Order {direction === 'outward' ? '*' : '(Optional)'}
              </label>
              <select
                required={direction === 'outward'}
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vehicle No.</label>
              <input
                type="text"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value)}
                placeholder="GJ-03-AB-1234"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">External Ref</label>
              <input
                type="text"
                value={externalRef}
                onChange={(e) => setExternalRef(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <h2 className="font-semibold text-sm text-slate-900">Challan Lines</h2>
            {lines.map((line, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200"
              >
                <div className="sm:col-span-5">
                  <label className="block text-[11px] text-slate-600 mb-1">Part *</label>
                  <select
                    required
                    value={line.partId}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...line, partId: e.target.value };
                      setLines(next);
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">Select part...</option>
                    {parts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.partNumber} — {p.partName} ({p.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] text-slate-600 mb-1">Order Line</label>
                  <select
                    value={line.orderLineId}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...line, orderLineId: e.target.value };
                      setLines(next);
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">Optional</option>
                    {(selectedOrder?.lines ?? []).map((ol) => (
                      <option key={ol.id} value={ol.id}>
                        {ol.partNumberSnapshot} (Qty: {ol.orderedQty})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-slate-600 mb-1">Quantity *</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    required
                    value={line.quantity}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...line, quantity: e.target.value };
                      setLines(next);
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums"
                  />
                </div>
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
          >
            {saving ? 'Saving...' : 'Create Challan Draft'}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
