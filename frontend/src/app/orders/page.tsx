'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest, formatInr } from '@/lib/api-client';

interface OrderItem {
  id: string;
  orderNumber: string;
  customerPoNumber: string | null;
  orderDate: string;
  dueDate: string;
  status: string;
  scheduleFlag: 'late' | 'at_risk' | 'on_track';
  lineCount: number;
  orderTotal?: string;
  customer: { id: string; customerCode: string; name: string };
}

export default function OrdersPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [bucket, setBucket] = useState<'all' | 'late' | 'at_risk'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      if (meData.activeRole === 'OPERATOR') {
        setLoading(false);
        return;
      }
      const params = new URLSearchParams({
        page: '1',
        pageSize: '50',
        bucket,
        ...(q ? { q } : {}),
        ...(status ? { status } : {}),
      });
      const res = await apiRequest<{ items: OrderItem[] }>(`/api/v1/orders?${params.toString()}`);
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
  }, [bucket, q, router, status, t.common.error]);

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
          <h1 className="text-2xl font-bold text-slate-900">{t.nav.orders}</h1>
          {canCreate && (
            <Link
              href="/orders/new"
              className="self-start sm:self-auto px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              + New Order
            </Link>
          )}
        </div>

        {me.activeRole === 'OPERATOR' ? (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
            Operators do not have access to customer orders.
          </div>
        ) : (
          <>
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search order # or PO #..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="confirmed">Confirmed</option>
                <option value="partially_dispatched">Partially Dispatched</option>
                <option value="dispatched">Dispatched</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <select
                value={bucket}
                onChange={(e) => setBucket(e.target.value as 'all' | 'late' | 'at_risk')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="all">All Due Dates</option>
                <option value="late">Late Only</option>
                <option value="at_risk">At Risk Only</option>
              </select>
            </div>

            {items.length === 0 ? (
              <div className="bg-white border border-[var(--border-subtle)] rounded-xl p-8 text-center text-sm text-slate-500">
                {t.common.empty}
              </div>
            ) : (
              <div className="bg-white border border-[var(--border-subtle)] rounded-xl divide-y divide-slate-100">
                {items.map((o) => (
                  <Link
                    key={o.id}
                    href={`/orders/${o.id}`}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-slate-900">
                          {o.orderNumber}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                          {o.status}
                        </span>
                        {o.scheduleFlag === 'late' && (
                          <span className="text-xs px-2 py-0.5 rounded bg-red-100 text-red-800 font-medium">
                            LATE
                          </span>
                        )}
                        {o.scheduleFlag === 'at_risk' && (
                          <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                            AT RISK
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {o.customer.name} · {o.lineCount} line(s) · Due:{' '}
                        {new Date(o.dueDate).toLocaleDateString('en-IN')}
                        {o.customerPoNumber ? ` · PO: ${o.customerPoNumber}` : ''}
                      </p>
                    </div>
                    {o.orderTotal !== undefined && (
                      <div className="text-sm font-semibold tabular-nums text-slate-900">
                        {formatInr(o.orderTotal)}
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
