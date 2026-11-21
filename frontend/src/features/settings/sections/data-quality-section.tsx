'use client';

import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { ReadOnlyNotice, SaveBar, useSettingsForm } from '../settings-form';

const DEFAULTS = {
  'data.duplicate_radius_m': 30,
  'data.duplicate_name_similarity': 0.6,
  'data.target_records': 100000,
};

export function DataQualitySection() {
  const form = useSettingsForm(DEFAULTS);
  if (form.loading) return <LoadingBlock />;
  if (form.error) return <Alert tone="danger">{form.error.message}</Alert>;
  const { draft, set, editable } = form;

  return (
    <div className="space-y-5">
      {!editable ? <ReadOnlyNotice /> : null}
      <Card>
        <CardHeader title="Duplicate detection" subtitle="Applied when facility files are imported" />
        <CardBody>
          <fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
            <Field label="Same place within (meters)" hint="Two facilities of the same type closer than this are flagged.">
              <Input type="number" min={0} max={1000} value={draft['data.duplicate_radius_m']} onChange={(e) => set('data.duplicate_radius_m', Number(e.target.value))} />
            </Field>
            <Field label="Name similarity (0–1)" hint="How alike two names must be to count as the same facility.">
              <Input
                type="number"
                step="0.05"
                min={0}
                max={1}
                value={draft['data.duplicate_name_similarity']}
                onChange={(e) => set('data.duplicate_name_similarity', Number(e.target.value))}
              />
            </Field>
          </fieldset>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Data acquisition target" subtitle="Tracked by the dataset inventory report" />
        <CardBody>
          <fieldset disabled={!editable} className="max-w-xs">
            <Field label="Target number of records">
              <Input type="number" min={1} value={draft['data.target_records']} onChange={(e) => set('data.target_records', Number(e.target.value))} />
            </Field>
          </fieldset>
        </CardBody>
      </Card>
      <SaveBar dirty={form.dirty} saving={form.saving} onSave={form.save} onReset={form.reset} />
    </div>
  );
}
