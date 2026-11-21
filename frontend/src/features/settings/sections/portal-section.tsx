'use client';

import { ExternalLink, Megaphone } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { ReadOnlyNotice, SaveBar, useSettingsForm } from '../settings-form';

const DEFAULTS = {
  'portal.enabled': true,
  'portal.announcement': '',
};

export function PortalSection() {
  const form = useSettingsForm(DEFAULTS);
  if (form.loading) return <LoadingBlock />;
  if (form.error) return <Alert tone="danger">{form.error.message}</Alert>;
  const { draft, set, editable } = form;
  const announcement = draft['portal.announcement'];

  return (
    <div className="space-y-5">
      {!editable ? <ReadOnlyNotice /> : null}

      <Card>
        <CardHeader
          title="Availability"
          actions={
            <ButtonLink href="/" target="_blank" size="sm" variant="secondary" icon={<ExternalLink className="size-3.5" />}>
              Open portal
            </ButtonLink>
          }
        />
        <CardBody>
          <Switch
            label="Public portal is online"
            description="When off, citizens see a maintenance notice. Staff can still sign in."
            checked={draft['portal.enabled']}
            onChange={(v) => set('portal.enabled', v)}
            disabled={!editable}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Announcement" subtitle="A short notice at the top of the home page; leave empty to hide it" />
        <CardBody className="space-y-4">
          <Field label="Message" htmlFor="announcement" hint={`${announcement.length} / 500`}>
            <Textarea
              id="announcement"
              rows={3}
              maxLength={500}
              disabled={!editable}
              placeholder="e.g. New evacuation centers were added for Barangay San Isidro."
              value={announcement}
              onChange={(e) => set('portal.announcement', e.target.value)}
            />
          </Field>
          <div className="rounded-2xl bg-gradient-to-br from-brand-800 to-brand-950 p-5">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-white/50">Preview</p>
            {announcement.trim() ? (
              <p className="inline-flex max-w-xl items-center gap-2 rounded-2xl bg-white/10 px-3.5 py-2 text-sm text-white/90 ring-1 ring-inset ring-white/15">
                <Megaphone className="size-4 shrink-0 text-sun-300" aria-hidden />
                {announcement}
              </p>
            ) : (
              <p className="text-sm text-white/50">No announcement is shown.</p>
            )}
          </div>
        </CardBody>
      </Card>

      <SaveBar dirty={form.dirty} saving={form.saving} onSave={form.save} onReset={form.reset} />
    </div>
  );
}
