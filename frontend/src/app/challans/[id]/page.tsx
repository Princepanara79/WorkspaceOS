'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface PrintPayload {
  workshop: { name: string; address: string | null; phone: string | null };
  challan: {
    id: string;
    direction: 'inward' | 'outward';
    challanNumber: string;
    challanDate: string;
    status: 'draft' | 'posted' | 'reversed';
    vehicleNo: string | null;
    externalRef: string | null;
    notes: string | null;
    reversalReason: string | null;
    customer: {
      customerCode: string;
      name: string;
      billingAddress: string | null;
      city: string | null;
      state: string | null;
    };
    order: { orderNumber: string; customerPoNumber: string | null } | null;
    lines: Array<{
      id: string;
      partNumberSnapshot: string;
      descriptionSnapshot: string;
      unitSnapshot: string;
      quantity: string;
      notes: string | null;
    }>;
  };
  disclaimer: string;
}

export default function ChallanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [data, setData] = useState<PrintPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      const printData = await apiRequest<PrintPayload>(`/api/v1/challans/${id}/print`);
      setData(printData);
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

  async function handlePost() {
    setError(null);
    try {
      await apiRequest(`/api/v1/challans/${id}/post`, { method: 'POST' });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  async function handleReverse(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(`/api/v1/challans/${id}/reverse`, {
        method: 'POST',
        body: { reason: reverseReason },
      });
      setReverseReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canManage = me.activeRole === 'OWNER' || me.activeRole === 'OFFICE';
  const ch = data?.challan;

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Link href="/challans" className="text-xs text-[var(--accent-primary)] hover:underline">
            ← Back to Challans
          </Link>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-medium"
            >
              Print A4
            </button>
            {canManage && ch?.status === 'draft' && (
              <button
                type="button"
                onClick={() => void handlePost()}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-sm font-medium"
              >
                Post Challan
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="print:hidden p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {data && ch && (
          <article className="bg-white border border-slate-300 rounded-xl p-6 sm:p-8 space-y-6 print:border-0 print:p-0">
            <header className="flex flex-col sm:flex-row justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">{data.workshop.name}</h1>
                {data.workshop.address && (
                  <p className="text-xs text-slate-600">{data.workshop.address}</p>
                )}
                {data.workshop.phone && (
                  <p className="text-xs text-slate-600">Tel: {data.workshop.phone}</p>
                )}
              </div>
              <div className="sm:text-right">
                <p className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                  {ch.direction} Delivery Challan ({ch.status})
                </p>
                <p className="text-lg font-mono font-bold text-slate-900">{ch.challanNumber}</p>
                <p className="text-xs text-slate-600">
                  Date: {new Date(ch.challanDate).toLocaleDateString('en-IN')}
                </p>
              </div>
            </header>

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3 rounded bg-slate-50 border border-slate-200">
                <p className="font-semibold text-slate-700 uppercase mb-1">Customer</p>
                <p className="font-bold text-slate-900 text-sm">{ch.customer.name}</p>
                <p className="text-slate-600">
                  {[ch.customer.billingAddress, ch.customer.city, ch.customer.state]
                    .filter(Boolean)
                    .join(', ') || ch.customer.customerCode}
                </p>
              </div>
              <div className="p-3 rounded bg-slate-50 border border-slate-200 space-y-1">
                <p>
                  <span className="text-slate-500">Order Ref:</span>{' '}
                  <span className="font-mono">{ch.order?.orderNumber ?? '—'}</span>
                </p>
                <p>
                  <span className="text-slate-500">Vehicle No:</span>{' '}
                  <span className="font-mono">{ch.vehicleNo ?? '—'}</span>
                </p>
                <p>
                  <span className="text-slate-500">External Ref:</span> {ch.externalRef ?? '—'}
                </p>
              </div>
            </section>

            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-300 text-left text-xs uppercase text-slate-600">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Part Number</th>
                  <th className="py-2 pr-2">Description</th>
                  <th className="py-2 pr-2 text-right">Qty</th>
                  <th className="py-2">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {ch.lines.map((l, idx) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-2 text-slate-500">{idx + 1}</td>
                    <td className="py-2 pr-2 font-mono">{l.partNumberSnapshot}</td>
                    <td className="py-2 pr-2">{l.descriptionSnapshot}</td>
                    <td className="py-2 pr-2 text-right tabular-nums font-medium">{l.quantity}</td>
                    <td className="py-2">{l.unitSnapshot}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <footer className="pt-8 space-y-6">
              <div className="grid grid-cols-2 gap-8 pt-6 border-t border-slate-200 text-xs text-slate-600">
                <div>
                  <p className="font-semibold text-slate-800 mb-6">Authorized Signature</p>
                  <div className="border-t border-slate-400 w-44" />
                </div>
                <div className="text-right">
                  <p className="font-semibold text-slate-800 mb-6">Customer Acknowledgement</p>
                  <div className="border-t border-slate-400 w-44 ml-auto" />
                </div>
              </div>
              <p className="text-center text-xs font-semibold text-slate-700 border-t border-slate-200 pt-3">
                {data.disclaimer}
              </p>
            </footer>
          </article>
        )}

        {canManage && ch?.status === 'posted' && (
          <form
            onSubmit={(e) => void handleReverse(e)}
            className="print:hidden bg-white border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              required
              minLength={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Reason for reversing posted challan..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-red-700 text-white text-sm font-medium"
            >
              Reverse Challan
            </button>
          </form>
        )}
      </div>
    </AppShell>
  );
}
