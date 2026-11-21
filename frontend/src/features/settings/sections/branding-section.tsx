'use client';

import clsx from 'clsx';
import { ImageUp, Trash2 } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { LogoMark } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Input, Textarea } from '@/components/ui/field';
import { CHECKER, ImageEditorDialog } from '@/components/ui/image-editor-dialog';
import { InfoTip } from '@/components/ui/info-tip';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useBranding } from '@/lib/branding';
import { fileFromBlob, LOGO_ACCEPT, LOGO_MAX, type PreparedImage } from '@/lib/image';
import { ReadOnlyNotice, SaveBar, useSettingsForm } from '../settings-form';

const DEFAULTS = {
  'portal.site_name': 'GeoBayan',
  'portal.tagline': '',
  'branding.show_name': true,
};

export function BrandingSection() {
  const form = useSettingsForm(DEFAULTS);
  const branding = useBranding();
  const { notify } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [logoSize, setLogoSize] = useState<{ w: number; h: number } | null>(null);

  if (form.loading) return <LoadingBlock />;
  if (form.error) return <Alert tone="danger">{form.error.message}</Alert>;
  const { draft, set, editable } = form;

  /** Only runs when the user presses Save in the editor. */
  const saveLogo = async ({ blob }: PreparedImage) => {
    const body = new FormData();
    body.append('file', fileFromBlob(blob, 'logo'));
    await api('/settings/branding/logo', { method: 'PUT', form: body });
    await branding.refresh();
    setFile(null);
    notify('Logo saved');
  };

  const removeLogo = async () => {
    try {
      await api('/settings/branding/logo', { method: 'DELETE' });
      await branding.refresh();
      setLogoSize(null);
      notify('Default logo restored');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped && editable) setFile(dropped);
  };

  return (
    <div className="space-y-5">
      {!editable ? <ReadOnlyNotice /> : null}

      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-1.5">
              Logo
              <InfoTip label="Logo guidelines">
                PNG, JPG, WebP or SVG. A transparent PNG or an SVG at least 512 px wide looks best. You can crop it before saving; it is
                stored losslessly at up to {LOGO_MAX} px.
              </InfoTip>
            </span>
          }
          subtitle="Header, sidebar, sign-in page, reports and browser tab"
        />
        <CardBody className="space-y-5">
          <div
            onDragOver={(e) => {
              if (!editable) return;
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={clsx(
              'flex flex-wrap items-center gap-4 rounded-2xl border p-3 transition',
              dragging ? 'border-brand-300 bg-brand-50/50' : 'border-stone-200/80',
            )}
          >
            <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl ring-1 ring-stone-200" style={CHECKER}>
              {branding.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- served by the API
                <img
                  src={branding.logoUrl}
                  alt="Current logo"
                  className="max-h-full max-w-full object-contain p-1.5"
                  onLoad={(e) => setLogoSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                />
              ) : (
                <LogoMark className="size-10" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">{branding.logoUrl ? 'Custom logo' : 'Default GeoBayan logo'}</p>
              <p className="text-xs text-stone-500">
                {branding.logoUrl
                  ? logoSize
                    ? `${logoSize.w} × ${logoSize.h} px · PNG`
                    : 'PNG'
                  : editable
                    ? 'Upload your LGU logo or seal, or drop it here'
                    : 'No custom logo uploaded'}
              </p>
            </div>
            {editable ? (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" icon={<ImageUp className="size-4" />} onClick={() => input.current?.click()}>
                  {branding.logoUrl ? 'Change' : 'Upload'}
                </Button>
                {branding.logoUrl ? (
                  <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirmRemove(true)}>
                    Remove
                  </Button>
                ) : null}
              </div>
            ) : null}
            <input
              ref={input}
              type="file"
              accept={LOGO_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                e.target.value = '';
                if (chosen) setFile(chosen);
              }}
            />
          </div>

          <Switch
            label="Show the site name next to the logo"
            description="Turn off if your logo already includes the name."
            checked={draft['branding.show_name']}
            onChange={(v) => set('branding.show_name', v)}
            disabled={!editable}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Name and tagline" subtitle="Used across the public portal" />
        <CardBody>
          <fieldset disabled={!editable} className="space-y-4">
            <Field label="Site name" htmlFor="site-name">
              <Input id="site-name" maxLength={60} value={draft['portal.site_name']} onChange={(e) => set('portal.site_name', e.target.value)} />
            </Field>
            <Field label="Tagline" htmlFor="tagline" hint="One short sentence about the portal.">
              <Textarea id="tagline" rows={2} maxLength={200} value={draft['portal.tagline']} onChange={(e) => set('portal.tagline', e.target.value)} />
            </Field>
          </fieldset>
        </CardBody>
      </Card>

      <SaveBar dirty={form.dirty} saving={form.saving} onSave={form.save} onReset={form.reset} />

      <ImageEditorDialog
        file={file}
        mode="logo"
        siteName={draft['portal.site_name'] || 'GeoBayan'}
        showName={draft['branding.show_name']}
        onCancel={() => setFile(null)}
        onSave={saveLogo}
      />
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        danger
        title="Remove the logo?"
        confirmLabel="Remove logo"
        message={<p>The uploaded logo will be deleted and the default GeoBayan logo shown again.</p>}
        onConfirm={removeLogo}
      />
    </div>
  );
}
