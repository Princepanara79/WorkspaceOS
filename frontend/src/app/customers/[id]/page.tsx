'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface Contact {
  id: string;
  name: string;
  designation: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
}

interface CustomerDetail {
  id: string;
  customerCode: string;
  name: string;
  legalName?: string | null;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  isActive: boolean;
  contacts?: Contact[];
}

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [orders, setOrders] = useState<Array<{ id: string; orderNumber: string; status: string }>>(
    [],
  );
  const [parts, setParts] = useState<Array<{ id: string; partNumber: string; partName: string }>>(
    [],
  );
  const [challans, setChallans] = useState<
    Array<{ id: string; challanNumber: string; direction: string; status: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPrimary, setCPrimary] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      const [cust, ordRes, partRes, chalRes] = await Promise.all([
        apiRequest<CustomerDetail>(`/api/v1/customers/${id}`),
        apiRequest<{ items: Array<{ id: string; orderNumber: string; status: string }> }>(
          `/api/v1/orders?customerId=${id}`,
        ),
        apiRequest<{ items: Array<{ id: string; partNumber: string; partName: string }> }>(
          `/api/v1/parts?customerId=${id}`,
        ),
        apiRequest<{
          items: Array<{ id: string; challanNumber: string; direction: string; status: string }>;
        }>(`/api/v1/challans?customerId=${id}`),
      ]);
      setCustomer(cust);
      setOrders(ordRes.items);
      setParts(partRes.items);
      setChallans(chalRes.items);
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

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(`/api/v1/customers/${id}/contacts`, {
        method: 'POST',
        body: { name: cName, phone: cPhone || null, email: cEmail || null, isPrimary: cPrimary },
      });
      setCName('');
      setCPhone('');
      setCEmail('');
      setCPrimary(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  async function handleDeleteContact(contactId: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/customers/${id}/contacts/${contactId}`, { method: 'DELETE' });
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
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <Link
              href="/customers"
              className="text-xs text-[var(--accent-primary)] hover:underline"
            >
              ← Back to Customers
            </Link>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">
              {customer?.name ?? 'Customer'}
            </h1>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {customer && (
          <>
            <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-slate-500">Code:</span>{' '}
                <span className="font-mono">{customer.customerCode}</span>
              </div>
              {customer.gstin && (
                <div>
                  <span className="text-slate-500">GSTIN:</span>{' '}
                  <span className="font-mono">{customer.gstin}</span>
                </div>
              )}
              {customer.phone && (
                <div>
                  <span className="text-slate-500">Phone:</span> {customer.phone}
                </div>
              )}
              <div>
                <span className="text-slate-500">Location:</span>{' '}
                {[customer.city, customer.state].filter(Boolean).join(', ') || '—'}
              </div>
            </section>

            {canEdit && (
              <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-4">
                <h2 className="font-semibold text-slate-900">Contacts</h2>
                {(customer.contacts ?? []).length === 0 ? (
                  <p className="text-sm text-slate-500">No contacts yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {(customer.contacts ?? []).map((ct) => (
                      <div key={ct.id} className="py-2 flex items-center justify-between text-sm">
                        <div>
                          <span className="font-medium">{ct.name}</span>
                          {ct.isPrimary && (
                            <span className="ml-2 text-[11px] px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                              Primary
                            </span>
                          )}
                          <p className="text-xs text-slate-500">
                            {[ct.phone, ct.email].filter(Boolean).join(' · ') || '—'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteContact(ct.id)}
                          className="text-xs text-red-700 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleAddContact(e)}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100"
                >
                  <input
                    type="text"
                    required
                    placeholder="Contact name"
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Phone"
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    type="email"
                    placeholder="Email"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-800 text-white px-3 py-1.5 text-sm font-medium"
                  >
                    + Add Contact
                  </button>
                </form>
              </section>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-4 space-y-2">
                <h3 className="font-semibold text-sm text-slate-900">Parts ({parts.length})</h3>
                {parts.map((p) => (
                  <Link
                    key={p.id}
                    href={`/parts/${p.id}`}
                    className="block text-xs text-[var(--accent-primary)] hover:underline"
                  >
                    {p.partNumber} — {p.partName}
                  </Link>
                ))}
              </section>
              <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-4 space-y-2">
                <h3 className="font-semibold text-sm text-slate-900">Orders ({orders.length})</h3>
                {orders.map((o) => (
                  <Link
                    key={o.id}
                    href={`/orders/${o.id}`}
                    className="block text-xs text-[var(--accent-primary)] hover:underline"
                  >
                    {o.orderNumber} ({o.status})
                  </Link>
                ))}
              </section>
              <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-4 space-y-2">
                <h3 className="font-semibold text-sm text-slate-900">
                  Challans ({challans.length})
                </h3>
                {challans.map((ch) => (
                  <Link
                    key={ch.id}
                    href={`/challans/${ch.id}`}
                    className="block text-xs text-[var(--accent-primary)] hover:underline"
                  >
                    {ch.challanNumber} ({ch.direction} · {ch.status})
                  </Link>
                ))}
              </section>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
