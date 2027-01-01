'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface ChallanItem {
  id: string;
  direction: 'inward' | 'outward';
  challanNumber: string;
  challanDate: string;
  status: 'draft' | 'posted' | 'reversed';
  customer: { id: string; customerCode: string; name: string };
  order: { id: string; orderNumber: string } | null;
  _count: { lines: number };
}

export default function ChallansPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [direction, setDirection] = useState<'inward' | 'outward' | 'all'>('all');
  const [items, setItems] = useState<ChallanItem[]>([]);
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
      const res = await apiRequest<{ items: ChallanItem[] }>(
        `/api/v1/challans?direction=${direction}&pageSize=50`,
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
  }, [direction, router, t.common.error]);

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
          <h1 className="text-2xl font-bold text-slate-900">{t.nav.challans}</h1>
          {canCreate && (
            <Link
              href="/challans/new"
              className="self-start sm:self-auto px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              + New Challan
            </Link>
          )}
        </div>

        {me.activeRole === 'OPERATOR' ? (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
            Operators do not have access to challans.
          </div>
        ) : (
          <>
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {error}
              </div>
            )}

            <div className="flex gap-2">
              {(['all', 'inward', 'outward'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setDirection(dir)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                    direction === dir
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {dir}
                </button>
              ))}
            </div>

            {items.length === 0 ? (
              <div className="bg-white border border-[var(--border-subtle)] rounded-xl p-8 text-center text-sm text-slate-500">
                {t.common.empty}
              </div>
            ) : (
              <div className="bg-white border border-[var(--border-subtle)] rounded-xl divide-y divide-slate-100">
                {items.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <Link
                        href={`/challans/${c.id}`}
                        className="font-mono font-semibold text-slate-900 hover:text-[var(--accent-primary)]"
                      >
                        {c.challanNumber}
                      </Link>
                      <span className="ml-2 text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                        {c.direction} · {c.status}
                      </span>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {c.customer.name} · {new Date(c.challanDate).toLocaleDateString('en-IN')} ·{' '}
                        {c._count.lines} line(s)
                        {c.order ? ` · Order ${c.order.orderNumber}` : ''}
                      </p>
                    </div>
                    <Link
                      href={`/challans/${c.id}`}
                      className="self-start sm:self-auto text-xs px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
                    >
                      View / Print
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
