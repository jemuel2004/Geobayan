'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Textarea } from '@/components/ui/field';
import { api, errorMessage } from '@/lib/api';
import type { Dataset } from '@/lib/types';

const LICENSES = ['ODbL-1.0', 'CC-BY-4.0', 'CC-BY-IGO-3.0', 'CC0-1.0', 'PSA Terms of Use', 'LGU-owned (internal)'];

interface FormState {
  name: string;
  description: string;
  sourceName: string;
  sourceUrl: string;
  license: string;
  attribution: string;
  coverageArea: string;
}

const fromDataset = (d: Dataset): FormState => ({
  name: d.name,
  description: d.description ?? '',
  sourceName: d.sourceName ?? '',
  sourceUrl: d.sourceUrl ?? '',
  license: d.license ?? '',
  attribution: d.attribution ?? '',
  coverageArea: d.coverageArea ?? '',
});

/** Edit a dataset's details: provenance and licensing (datasets are created by the import). */
export function DatasetFormDialog({
  open,
  onClose,
  dataset,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  dataset: Dataset;
  onSaved: (d: Dataset) => void;
}) {
  const [form, setForm] = useState<FormState>(() => fromDataset(dataset));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(fromDataset(dataset));
  }, [open, dataset]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ data: Dataset }>(`/datasets/${dataset.id}`, {
        method: 'PATCH',
        body: {
          name: form.name,
          description: form.description || null,
          sourceName: form.sourceName || null,
          sourceUrl: form.sourceUrl || null,
          license: form.license || null,
          attribution: form.attribution || null,
          coverageArea: form.coverageArea || null,
        },
      });
      onSaved(r.data);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Edit dataset details"
      description="Where the data comes from and how it may be used. A source is required before publishing."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="dataset-form" loading={busy}>
            Save changes
          </Button>
        </>
      }
    >
      <form id="dataset-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert tone="danger" className="sm:col-span-2">{error}</Alert> : null}
        <Field label="Name" className="sm:col-span-2">
          <Input required minLength={3} value={form.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea rows={2} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label="Source">
          <Input value={form.sourceName} onChange={(e) => set('sourceName', e.target.value)} placeholder="OpenStreetMap contributors" />
        </Field>
        <Field label="Source URL">
          <Input type="url" value={form.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} placeholder="https://" />
        </Field>
        <Field label="License">
          <Input list="licenses" value={form.license} onChange={(e) => set('license', e.target.value)} placeholder="ODbL-1.0" />
          <datalist id="licenses">
            {LICENSES.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Field>
        <Field label="Coverage area">
          <Input value={form.coverageArea} onChange={(e) => set('coverageArea', e.target.value)} placeholder="Province of Iloilo" />
        </Field>
        <Field label="Required attribution" className="sm:col-span-2" hint="Shown wherever the data is published.">
          <Input value={form.attribution} onChange={(e) => set('attribution', e.target.value)} placeholder="© OpenStreetMap contributors" />
        </Field>
      </form>
    </Dialog>
  );
}
