'use client';

import { Sparkles } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Textarea } from '@/components/ui/field';
import { api, errorMessage } from '@/lib/api';
import type { Dataset, DatasetKind } from '@/lib/types';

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

type SourceFields = Pick<FormState, 'sourceName' | 'sourceUrl' | 'license' | 'attribution'>;

/** One-click provenance for the open data GeoBayan is usually loaded with (see download/README.md). */
const SOURCE_PRESETS: { label: string; kind: DatasetKind; values: SourceFields }[] = [
  {
    label: 'OpenStreetMap',
    kind: 'facilities',
    values: {
      sourceName: 'OpenStreetMap contributors',
      sourceUrl: 'https://www.openstreetmap.org/copyright',
      license: 'ODbL-1.0',
      attribution: '© OpenStreetMap contributors',
    },
  },
  {
    label: 'PSA census',
    kind: 'population',
    values: {
      sourceName: 'Philippine Statistics Authority (Census of Population)',
      sourceUrl: 'https://openstat.psa.gov.ph',
      license: 'PSA Terms of Use',
      attribution: 'Philippine Statistics Authority',
    },
  },
  {
    label: 'NAMRIA / PSA via HDX',
    kind: 'boundaries',
    values: {
      sourceName: 'NAMRIA and PSA via OCHA HDX',
      sourceUrl: 'https://data.humdata.org/dataset/cod-ab-phl',
      license: 'CC-BY-IGO-3.0',
      attribution: 'NAMRIA, PSA; OCHA HDX',
    },
  },
];

const fromDataset = (d: Dataset): FormState => ({
  name: d.name,
  description: d.description ?? '',
  sourceName: d.sourceName ?? '',
  sourceUrl: d.sourceUrl ?? '',
  license: d.license ?? '',
  attribution: d.attribution ?? '',
  coverageArea: d.coverageArea ?? '',
});

/**
 * Edit a dataset's details: provenance and licensing (datasets are created by the import).
 * `publishAfterSave`: opened from Publish on a dataset without a source; the source is required and the
 * dataset is published right after saving.
 */
export function DatasetFormDialog({
  open,
  onClose,
  dataset,
  onSaved,
  publishAfterSave = false,
}: {
  open: boolean;
  onClose: () => void;
  dataset: Dataset;
  onSaved: (d: Dataset) => void | Promise<void>;
  publishAfterSave?: boolean;
}) {
  const [form, setForm] = useState<FormState>(() => fromDataset(dataset));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const presets = SOURCE_PRESETS.filter((p) => p.kind === dataset.kind);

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
      await onSaved(r.data);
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
      title={publishAfterSave ? 'Add the data source to publish' : 'Edit dataset details'}
      description={publishAfterSave ? undefined : 'Where the data comes from and how it may be used. A source is required before publishing.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="dataset-form" loading={busy}>
            {publishAfterSave ? 'Save and publish' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="dataset-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert tone="danger" className="sm:col-span-2">{error}</Alert> : null}
        {publishAfterSave ? (
          <Alert tone="info" className="sm:col-span-2">
            Publishing shows <strong>{dataset.name}</strong> on the public portal. Its license requires crediting where the data comes
            from, so add the source first.
          </Alert>
        ) : null}
        <Field label="Name" className="sm:col-span-2">
          <Input required minLength={3} value={form.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea rows={2} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        {presets.length ? (
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <span className="text-xs font-semibold text-stone-500">Fill in the source of:</span>
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setForm((f) => ({ ...f, ...p.values }))}
                className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100 transition hover:bg-brand-100"
              >
                <Sparkles className="size-3.5" aria-hidden />
                {p.label}
              </button>
            ))}
          </div>
        ) : null}
        <Field label="Source" htmlFor="dataset-source" hint={publishAfterSave ? 'Required: who made the data.' : undefined}>
          <Input
            id="dataset-source"
            required={publishAfterSave}
            autoFocus={publishAfterSave}
            value={form.sourceName}
            onChange={(e) => set('sourceName', e.target.value)}
            placeholder="OpenStreetMap contributors"
          />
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
