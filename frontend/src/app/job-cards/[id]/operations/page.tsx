'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface OperationItem {
  id: string;
  sequenceNumber: number;
  operationName: string;
  operationType: string;
  status: string;
  machineId: string | null;
  assignedUserId: string | null;
}

interface MachineOption {
  id: string;
  code: string;
  name: string;
}

interface MemberOption {
  user: { id: string; name: string; username: string | null; email: string | null };
  role: string;
  active: boolean;
}

export default function JobCardOperationsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [ops, setOps] = useState<OperationItem[]>([]);
  const [machines, setMachines] = useState<MachineOption[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [seq, setSeq] = useState('2');
  const [opName, setOpName] = useState('Final Inspection');
  const [opType, setOpType] = useState('inspection');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const meData = await apiRequest<MePayload>('/api/v1/auth/me');
      setMe(meData);
      const [opsRes, machRes] = await Promise.all([
        apiRequest<OperationItem[]>(`/api/v1/job-cards/${id}/operations`),
        apiRequest<{ items: MachineOption[] }>('/api/v1/machines?status=active&pageSize=100'),
      ]);
      setOps(opsRes);
      setMachines(machRes.items);
      if (meData.activeRole === 'OWNER') {
        const usersRes = await apiRequest<MemberOption[]>('/api/v1/users');
        setMembers(usersRes.filter((u) => u.active));
      }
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

  async function handleAddOp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest(`/api/v1/job-cards/${id}/operations`, {
        method: 'POST',
        body: {
          sequenceNumber: Number(seq),
          operationName: opName,
          operationType: opType,
        },
      });
      setSeq(String((ops[ops.length - 1]?.sequenceNumber ?? 1) + 2));
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  async function handleAssign(opId: string, machineId: string, assignedUserId: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/operations/${opId}/assign`, {
        method: 'POST',
        body: {
          machineId: machineId || null,
          assignedUserId: assignedUserId || null,
        },
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  async function handleAction(opId: string, action: 'start' | 'complete') {
    setError(null);
    try {
      await apiRequest(`/api/v1/operations/${opId}/${action}`, { method: 'POST', body: {} });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    }
  }

  if (loading || !me) {
    return <div className="p-8 text-sm text-slate-600">{t.common.loading}</div>;
  }

  const canConfigure = me.activeRole === 'OWNER' || me.activeRole === 'SUPERVISOR';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-5">
        <Link
          href={`/job-cards/${id}`}
          className="text-xs text-[var(--accent-primary)] hover:underline"
        >
          ← Back to Job Card
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">Operation Routing & Assignment</h1>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}

        {canConfigure && (
          <form
            onSubmit={(e) => void handleAddOp(e)}
            className="bg-white border border-[var(--border-subtle)] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
          >
            <input
              type="number"
              min={1}
              required
              value={seq}
              onChange={(e) => setSeq(e.target.value)}
              placeholder="Seq #"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={opName}
              onChange={(e) => setOpName(e.target.value)}
              placeholder="Operation name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={opType}
              onChange={(e) => setOpType(e.target.value)}
              placeholder="Type"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-primary)] text-white px-4 py-2 text-sm font-medium"
            >
              + Add Operation
            </button>
          </form>
        )}

        <div className="space-y-3">
          {ops.map((op) => (
            <div
              key={op.id}
              className="bg-white border border-[var(--border-subtle)] rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold">#{op.sequenceNumber}</span>{' '}
                  <span className="font-semibold text-slate-900">{op.operationName}</span>{' '}
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {op.status}
                  </span>
                </div>
                <div className="flex gap-2">
                  {op.status === 'not_started' && (
                    <button
                      type="button"
                      onClick={() => void handleAction(op.id, 'start')}
                      className="text-xs px-3 py-1.5 rounded bg-blue-700 text-white"
                    >
                      Start
                    </button>
                  )}
                  {op.status !== 'completed' && op.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => void handleAction(op.id, 'complete')}
                      className="text-xs px-3 py-1.5 rounded bg-emerald-700 text-white"
                    >
                      Complete
                    </button>
                  )}
                </div>
              </div>

              {canConfigure && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Machine</label>
                    <select
                      value={op.machineId ?? ''}
                      onChange={(e) =>
                        void handleAssign(op.id, e.target.value, op.assignedUserId ?? '')
                      }
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {machines.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.code} — {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Operator</label>
                    <select
                      value={op.assignedUserId ?? ''}
                      onChange={(e) => void handleAssign(op.id, op.machineId ?? '', e.target.value)}
                      className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {members.map((m) => (
                        <option key={m.user.id} value={m.user.id}>
                          {m.user.name} ({m.role})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
