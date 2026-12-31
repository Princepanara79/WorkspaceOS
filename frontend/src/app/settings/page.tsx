'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type MePayload } from '@/components/AppShell';
import { getMessages, type Locale } from '@/i18n/messages';
import { ApiError, apiRequest } from '@/lib/api-client';

interface WorkshopSettings {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  currency: string;
  timezone: string;
  atRiskDays: number;
  defaultLanguage: 'en' | 'gu';
  version: number;
  prefixes: {
    ORDER?: string;
    JOB_CARD?: string;
    CHALLAN?: string;
  };
}

export default function SettingsPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<Locale>('en');
  const t = getMessages(locale);

  const [me, setMe] = useState<MePayload | null>(null);
  const [settings, setSettings] = useState<WorkshopSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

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
      const ws = await apiRequest<WorkshopSettings>('/api/v1/workshop');
      setSettings(ws);
      setLocale(ws.defaultLanguage);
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
    void loadData();
  }, [loadData]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const updated = await apiRequest<WorkshopSettings>('/api/v1/workshop', {
        method: 'PATCH',
        body: {
          name: settings.name,
          address: settings.address,
          phone: settings.phone,
          atRiskDays: settings.atRiskDays,
          defaultLanguage: settings.defaultLanguage,
          timezone: settings.timezone,
          version: settings.version,
          prefixes: settings.prefixes,
        },
      });
      setSettings(updated);
      setSavedMsg(t.settings.saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.error);
    } finally {
      setSaving(false);
    }
  }

  if (loading || !me) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        {t.common.loading}
      </div>
    );
  }

  const isOwner = me.activeRole === 'OWNER';

  return (
    <AppShell me={me} locale={locale} onLocaleChange={setLocale}>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">{t.settings.title}</h1>

        {!isOwner && (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
            {t.settings.noPermission}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            {savedMsg}
          </div>
        )}

        {settings && (
          <form
            onSubmit={(e) => void handleSave(e)}
            className="bg-white border border-[var(--border-subtle)] rounded-xl p-6 space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.auth.workshopName}
                </label>
                <input
                  type="text"
                  required
                  disabled={!isOwner}
                  value={settings.name}
                  onChange={(e) => setSettings({ ...settings, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.auth.phone}
                </label>
                <input
                  type="text"
                  disabled={!isOwner}
                  value={settings.phone ?? ''}
                  onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.auth.address}
              </label>
              <input
                type="text"
                disabled={!isOwner}
                value={settings.address ?? ''}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.settings.atRiskDays}
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  disabled={!isOwner}
                  value={settings.atRiskDays}
                  onChange={(e) =>
                    setSettings({ ...settings, atRiskDays: Number(e.target.value) || 3 })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.settings.defaultLanguage}
                </label>
                <select
                  disabled={!isOwner}
                  value={settings.defaultLanguage}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultLanguage: e.target.value as 'en' | 'gu' })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                >
                  <option value="en">English</option>
                  <option value="gu">ગુજરાતી (Gujarati)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.settings.timezone}
                </label>
                <input
                  type="text"
                  disabled={!isOwner}
                  value={settings.timezone}
                  onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">{t.settings.prefixes}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Order Prefix</label>
                  <input
                    type="text"
                    disabled={!isOwner}
                    value={settings.prefixes.ORDER ?? 'ORD-'}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        prefixes: { ...settings.prefixes, ORDER: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Job Card Prefix</label>
                  <input
                    type="text"
                    disabled={!isOwner}
                    value={settings.prefixes.JOB_CARD ?? 'JC-'}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        prefixes: { ...settings.prefixes, JOB_CARD: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Challan Prefix</label>
                  <input
                    type="text"
                    disabled={!isOwner}
                    value={settings.prefixes.CHALLAN ?? 'CH-'}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        prefixes: { ...settings.prefixes, CHALLAN: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-50"
                  />
                </div>
              </div>
            </div>

            {isOwner && (
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-medium disabled:opacity-60"
              >
                {saving ? t.common.loading : t.settings.save}
              </button>
            )}
          </form>
        )}
      </div>
    </AppShell>
  );
}
