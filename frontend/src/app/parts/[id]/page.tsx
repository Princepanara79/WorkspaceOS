'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface Revision {
  id: string;
  revisionNumber: number;
  revisionLabel: string;
  revisionNotes: string;
  hasDrawing: boolean;
  drawingFileName: string | null;
  createdAt: string;
}

interface PartDetail {
  id: string;
  partNumber: string;
  partName: string;
  unit: string;
  materialSpecification: string | null;
  drawingNumber: string | null;
  currentRevisionId: string | null;
  customer: { id: string; customerCode: string; name: string };
  revisions: Revision[];
}

export default function PartDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [part, setPart] = useState<PartDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [revLabel, setRevLabel] = useState('R1');
  const [revNotes, setRevNotes] = useState('');
  const [revFile, setRevFile] = useState<File | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      const partData = await apiRequest<PartDetail>(`/api/v1/parts/${id}`);
      setPart(partData);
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

  async function handleCreateRevision(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const formData = new FormData();
      formData.append('revisionLabel', revLabel);
      formData.append('revisionNotes', revNotes);
      if (revFile) {
        formData.append('drawing', revFile);
      }
      await apiRequest(`/api/v1/parts/${id}/revisions`, {
        method: 'POST',
        body: formData,
      });
      setRevNotes('');
      setRevFile(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canEdit = me.activeRole === 'OWNER' || me.activeRole === 'OFFICE';
  const currentRev =
    part?.revisions.find((r) => r.id === part.currentRevisionId) ?? part?.revisions[0];
  const pastRevs = part?.revisions.filter((r) => r.id !== currentRev?.id) ?? [];

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-6">
        <div>
          <Link href="/parts" className="text-xs text-[var(--accent-primary)] hover:underline">
            ← Back to Parts
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            {part ? `${part.partNumber} — ${part.partName}` : 'Part'}
          </h1>
          {part && (
            <p className="text-xs text-slate-500 mt-0.5">
              Customer: {part.customer.name} · Unit: {part.unit}
              {part.materialSpecification ? ` · Material: ${part.materialSpecification}` : ''}
            </p>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {currentRev && (
          <section className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-emerald-950 text-sm">
                Current Revision: {currentRev.revisionLabel} (#{currentRev.revisionNumber})
              </h2>
              {currentRev.hasDrawing && (
                <a
                  href={`/api/v1/parts/${id}/revisions/${currentRev.id}/drawing`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs px-3 py-1 rounded bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-50"
                >
                  Download Drawing ({currentRev.drawingFileName})
                </a>
              )}
            </div>
            <p className="text-sm text-emerald-900">{currentRev.revisionNotes}</p>
          </section>
        )}

        {canEdit && (
          <form
            onSubmit={(e) => void handleCreateRevision(e)}
            className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-4"
          >
            <h2 className="font-semibold text-slate-900">Create New Revision (Immutable)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Revision Label *
                </label>
                <input
                  type="text"
                  required
                  value={revLabel}
                  onChange={(e) => setRevLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Drawing File (PDF/PNG/JPG, max 10 MB)
                </label>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  onChange={(e) => setRevFile(e.target.files?.[0] ?? null)}
                  className="w-full text-xs text-slate-600"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Revision Notes *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={revNotes}
                onChange={(e) => setRevNotes(e.target.value)}
                placeholder="Updated bore tolerance to +0.02mm"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium"
            >
              Add Revision
            </button>
          </form>
        )}

        <section className="bg-white border border-[var(--border-subtle)] rounded-xl p-5 space-y-3">
          <h2 className="font-semibold text-slate-900">Historical Revisions</h2>
          {pastRevs.length === 0 ? (
            <p className="text-sm text-slate-500">No previous revisions.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pastRevs.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-mono font-medium">{r.revisionLabel}</span> (#
                    {r.revisionNumber}) — <span className="text-slate-600">{r.revisionNotes}</span>
                  </div>
                  {r.hasDrawing && (
                    <a
                      href={`/api/v1/parts/${id}/revisions/${r.id}/drawing`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[var(--accent-primary)] hover:underline"
                    >
                      Download
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
