'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface CustomerItem {
  id: string;
  customerCode: string;
  name: string;
  city: string | null;
  state: string | null;
  phone?: string | null;
  gstin?: string | null;
  isActive: boolean;
  version?: number;
}

export default function CustomersPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [items, setItems] = useState<CustomerItem[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [isActive, setIsActive] = useState<'true' | 'false' | 'all'>('true');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [customerCode, setCustomerCode] = useState('');
  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('Gujarat');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      if (meData.user.mustChangePassword) {
        router.replace('/reset-password?mode=change');
        return;
      }
      if (meData.activeRole === 'OPERATOR') {
        setLoading(false);
        return;
      }
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '25',
        isActive,
        ...(q ? { q } : {}),
      });
      const res = await apiRequest<{ items: CustomerItem[]; total: number }>(
        `/api/v1/customers?${params.toString()}`,
      );
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }, [isActive, page, q, router, t.common.error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/v1/customers', {
        method: 'POST',
        body: {
          customerCode,
          name,
          gstin: gstin || null,
          phone: phone || null,
          city: city || null,
          state: stateVal || null,
        },
      });
      setCustomerCode('');
      setName('');
      setGstin('');
      setPhone('');
      setCity('');
      setShowCreate(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  async function handleArchiveToggle(c: CustomerItem) {
    setError(null);
    try {
      await apiRequest(`/api/v1/customers/${c.id}/${c.isActive ? 'archive' : 'restore'}`, {
        method: 'POST',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        {t.common.loading}
      </div>
    );
  }

  const canEdit = me.activeRole === 'OWNER' || me.activeRole === 'OFFICE';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">{t.nav.customers}</h1>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              {showCreate ? 'Cancel' : '+ New Customer'}
            </button>
          )}
        </div>

        {me.activeRole === 'OPERATOR' ? (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
            Operators do not have access to the customer directory.
          </div>
        ) : (
          <>
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {error}
              </div>
            )}

            {showCreate && canEdit && (
              <form
                onSubmit={(e) => void handleCreate(e)}
                className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-4"
              >
                <h2 className="font-semibold text-slate-900">Create Customer</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Customer Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerCode}
                      onChange={(e) => setCustomerCode(e.target.value)}
                      placeholder="CUST-001"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Bharat Auto Components"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">GSTIN</label>
                    <input
                      type="text"
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value)}
                      placeholder="24AABCU9603R1ZM"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98250 12345"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Rajkot"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                    <input
                      type="text"
                      value={stateVal}
                      onChange={(e) => setStateVal(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
                >
                  Save Customer
                </button>
              </form>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  setPage(1);
                  setQ(e.target.value);
                }}
                placeholder="Search name, code, phone, contact..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <select
                value={isActive}
                onChange={(e) => {
                  setPage(1);
                  setIsActive(e.target.value as 'true' | 'false' | 'all');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="true">Active</option>
                <option value="false">Archived</option>
                <option value="all">All</option>
              </select>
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
                        href={`/customers/${c.id}`}
                        className="font-semibold text-slate-900 hover:text-[var(--accent-primary)]"
                      >
                        {c.name}
                      </Link>
                      <p className="text-xs text-slate-500 mt-0.5">
                        <span className="font-mono">{c.customerCode}</span>
                        {c.city ? ` · ${c.city}` : ''}
                        {c.phone ? ` · ${c.phone}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/customers/${c.id}`}
                        className="text-xs px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
                      >
                        View
                      </Link>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void handleArchiveToggle(c)}
                          className="text-xs px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
                        >
                          {c.isActive ? 'Archive' : 'Restore'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Total: {total}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-2.5 py-1 rounded border border-slate-300 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page * 25 >= total}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-2.5 py-1 rounded border border-slate-300 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
