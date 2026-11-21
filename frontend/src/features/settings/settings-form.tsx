'use client';

import { Lock, Save, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { mutate as mutateGlobal } from 'swr';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';

type SettingRow = { key: string; value: unknown };

/**
 * Draft editing of a group of system settings: values load from the API,
 * edits stay local until "Save changes" (only changed keys are written).
 * Pass `defaults` as a module-level constant (stable reference).
 */
export function useSettingsForm<T extends Record<string, unknown>>(defaults: T) {
  const { can } = useAuth();
  const { notify } = useToast();
  const { data, error, isLoading, mutate } = useApi<{ data: SettingRow[] }>('/settings');
  const keys = useMemo(() => Object.keys(defaults) as (keyof T & string)[], [defaults]);

  const stored = useMemo(() => {
    const byKey = new Map((data?.data ?? []).map((r) => [r.key, r.value]));
    return Object.fromEntries(keys.map((k) => [k, byKey.get(k) ?? defaults[k]])) as T;
  }, [data, keys, defaults]);

  const [draft, setDraft] = useState<T>(stored);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(stored), [stored]);

  const changed = keys.filter((k) => JSON.stringify(draft[k]) !== JSON.stringify(stored[k]));

  const save = async () => {
    setSaving(true);
    try {
      for (const key of changed) await api(`/settings/${key}`, { method: 'PUT', body: { value: draft[key] } });
      await mutate();
      void mutateGlobal('/public/config'); // site name, basemap, announcement… update everywhere
      notify('Settings saved');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return {
    editable: can('admin'),
    loading: isLoading && !data,
    error,
    draft,
    set: <K extends keyof T>(key: K, value: T[K]) => setDraft((d) => ({ ...d, [key]: value })),
    dirty: changed.length > 0,
    saving,
    save,
    reset: () => setDraft(stored),
  };
}

/** Floating bar shown while a section has unsaved changes. */
export function SaveBar({ dirty, saving, onSave, onReset }: { dirty: boolean; saving: boolean; onSave: () => void; onReset: () => void }) {
  if (!dirty) return null;
  return (
    <div className="sticky bottom-4 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-lift animate-fade-in">
      <span className="text-sm font-medium">You have unsaved changes</span>
      <div className="flex gap-2">
        <Button size="sm" variant="light" onClick={onReset} disabled={saving} icon={<Undo2 className="size-3.5" />}>
          Discard
        </Button>
        <Button size="sm" onClick={onSave} loading={saving} icon={<Save className="size-3.5" />} className="bg-sun-400 text-brand-950 hover:bg-sun-300">
          Save changes
        </Button>
      </div>
    </div>
  );
}

/** Shown to planners and viewers on System pages. */
export function ReadOnlyNotice() {
  return (
    <p className="mb-5 flex items-center gap-2 rounded-2xl bg-sand-100 px-4 py-3 text-sm text-stone-600 ring-1 ring-inset ring-sand-200">
      <Lock className="size-4 shrink-0 text-stone-400" aria-hidden />
      Only administrators can change these settings.
    </p>
  );
}
