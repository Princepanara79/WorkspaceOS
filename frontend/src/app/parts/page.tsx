'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface PartItem {
  id: string;
  partNumber: string;
  partName: string;
  unit: string;
  drawingNumber: string | null;
  isActive: boolean;
  customer: { id: string; customerCode: string; name: string };
  revisions: Array<{ id: string; revisionLabel: string; revisionNumber: number }>;
}

interface CustomerOption {
  id: string;
  customerCode: string;
  name: string;
}

export default function PartsPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [items, setItems] = useState<PartItem[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [q, setQ] = useState('');
  const [customerIdFilter, setCustomerIdFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [partName, setPartName] = useState('');
  const [unit, setUnit] = useState<'pcs' | 'kg' | 'meter' | 'set' | 'lot'>('pcs');
  const [drawingNumber, setDrawingNumber] = useState('');
  const [materialSpec, setMaterialSpec] = useState('');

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
        ...(q ? { q } : {}),
        ...(customerIdFilter ? { customerId: customerIdFilter } : {}),
      });
      const [partsRes, custRes] = await Promise.all([
        apiRequest<{ items: PartItem[] }>(`/api/v1/parts?${params.toString()}`),
        apiRequest<{ items: CustomerOption[] }>('/api/v1/customers?pageSize=100'),
      ]);
      setItems(partsRes.items);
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
  }, [customerIdFilter, q, router, t.common.error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/v1/parts', {
        method: 'POST',
        body: {
          customerId,
          partNumber,
          partName,
          unit,
          drawingNumber: drawingNumber || null,
          materialSpecification: materialSpec || null,
        },
      });
      setPartNumber('');
      setPartName('');
      setDrawingNumber('');
      setMaterialSpec('');
      setShowCreate(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canEdit = me.activeRole === 'OWNER' || me.activeRole === 'OFFICE';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900">{t.nav.parts}</h1>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              {showCreate ? 'Cancel' : '+ New Part'}
            </button>
          )}
        </div>

        {me.activeRole === 'OPERATOR' ? (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
            Operators do not have access to the part registry.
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
                <h2 className="font-semibold text-slate-900">Create Part</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Customer *
                    </label>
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
                      Part Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={partNumber}
                      onChange={(e) => setPartNumber(e.target.value)}
                      placeholder="PN-1001"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Part Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={partName}
                      onChange={(e) => setPartName(e.target.value)}
                      placeholder="CNC Flanged Shaft"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Unit *</label>
                    <select
                      value={unit}
                      onChange={(e) => setUnit(e.target.value as typeof unit)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="pcs">pcs</option>
                      <option value="kg">kg</option>
                      <option value="meter">meter</option>
                      <option value="set">set</option>
                      <option value="lot">lot</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Drawing Number
                    </label>
                    <input
                      type="text"
                      value={drawingNumber}
                      onChange={(e) => setDrawingNumber(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Material Spec
                    </label>
                    <input
                      type="text"
                      value={materialSpec}
                      onChange={(e) => setMaterialSpec(e.target.value)}
                      placeholder="EN19 / SS316"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
                >
                  Save Part
                </button>
              </form>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search part number, name, drawing..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <select
                value={customerIdFilter}
                onChange={(e) => setCustomerIdFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All Customers</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {items.length === 0 ? (
              <div className="bg-white border border-[var(--border-subtle)] rounded-xl p-8 text-center text-sm text-slate-500">
                {t.common.empty}
              </div>
            ) : (
              <div className="bg-white border border-[var(--border-subtle)] rounded-xl divide-y divide-slate-100">
                {items.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <Link
                        href={`/parts/${p.id}`}
                        className="font-semibold text-slate-900 hover:text-[var(--accent-primary)]"
                      >
                        <span className="font-mono">{p.partNumber}</span> — {p.partName}
                      </Link>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {p.customer.name} · Unit: {p.unit}
                        {p.revisions[0]
                          ? ` · Rev: ${p.revisions[0].revisionLabel}`
                          : ' · No revision'}
                      </p>
                    </div>
                    <Link
                      href={`/parts/${p.id}`}
                      className="self-start sm:self-auto text-xs px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
                    >
                      Revisions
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
