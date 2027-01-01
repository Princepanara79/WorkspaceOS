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

interface LineDraft {
  partId: string;
  orderedQty: string;
  unitRate: string;
  notes: string;
}

export default function NewOrderPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [parts, setParts] = useState<PartOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState('');
  const [customerPoNumber, setCustomerPoNumber] = useState('');
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([
    { partId: '', orderedQty: '10', unitRate: '250', notes: '' },
  ]);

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
      return;
    }
    apiRequest<{ items: PartOption[] }>(`/api/v1/parts?customerId=${customerId}&pageSize=100`)
      .then((res) => setParts(res.items))
      .catch(() => setParts([]));
  }, [customerId]);

  async function submitOrder(confirmImmediately: boolean) {
    setError(null);
    setSaving(true);
    try {
      const created = await apiRequest<{ id: string }>('/api/v1/orders', {
        method: 'POST',
        body: {
          customerId,
          customerPoNumber: customerPoNumber || null,
          orderDate: new Date(`${orderDate}T00:00:00.000Z`).toISOString(),
          dueDate: new Date(`${dueDate}T23:59:59.000Z`).toISOString(),
          currency: 'INR',
          notes: notes || null,
          lines: lines.map((l) => ({
            partId: l.partId,
            orderedQty: l.orderedQty,
            unitRate: l.unitRate,
            notes: l.notes || null,
          })),
        },
      });
      if (confirmImmediately) {
        await apiRequest(`/api/v1/orders/${created.id}/confirm`, { method: 'POST' });
      }
      router.push(`/orders/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setSaving(false);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <div>
          <Link href="/orders" className="text-xs text-[var(--accent-primary)] hover:underline">
            ← Back to Orders
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">New Customer Order</h1>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitOrder(false);
          }}
          className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer *</label>
              <select
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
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
                Customer PO Number
              </label>
              <input
                type="text"
                value={customerPoNumber}
                onChange={(e) => setCustomerPoNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Order Date *</label>
              <input
                type="date"
                required
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date *</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-sm text-slate-900">Order Lines</h2>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { partId: '', orderedQty: '1', unitRate: '0', notes: '' },
                  ])
                }
                className="text-xs px-3 py-1.5 rounded border border-slate-300 hover:bg-slate-50"
              >
                + Add Line
              </button>
            </div>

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
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-slate-600 mb-1">Qty *</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    required
                    value={line.orderedQty}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...line, orderedQty: e.target.value };
                      setLines(next);
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] text-slate-600 mb-1">Rate (INR) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={line.unitRate}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...line, unitRate: e.target.value };
                      setLines(next);
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums"
                  />
                </div>
                <div className="sm:col-span-1 flex items-end">
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-xs text-red-700 py-1.5 px-2"
                    >
                      Del
                    </button>
                  )}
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

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void submitOrder(true)}
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              Save & Confirm Order
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
