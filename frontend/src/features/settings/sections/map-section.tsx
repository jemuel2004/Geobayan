'use client';

import clsx from 'clsx';
import { Check, Crosshair } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { BASEMAPS, type BasemapId } from '@/lib/basemaps';
import { formatNumber } from '@/lib/format';
import { ReadOnlyNotice, SaveBar, useSettingsForm } from '../settings-form';
import type { MapViewValue } from './map-preview';

const MapPreview = dynamic(() => import('./map-preview'), { ssr: false, loading: () => <LoadingBlock label="Loading map…" className="h-80 rounded-2xl bg-sand-100" /> });

const DEFAULTS = {
  'map.default_basemap': 'streets' as BasemapId,
  'map.default_view': { center: [122, 12.3], zoom: 5 } as MapViewValue,
};

/** Number field that only commits values inside [min, max] (half-typed input never moves the map). */
function NumberInput({ value, min, max, step, onCommit }: { value: number; min: number; max: number; step: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const n = Number(text);
  const valid = text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max;
  return (
    <Input
      type="number"
      step={step}
      min={min}
      max={max}
      value={text}
      aria-invalid={!valid}
      className="aria-invalid:border-coral-400 aria-invalid:focus:ring-coral-100"
      onChange={(e) => {
        setText(e.target.value);
        const next = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isFinite(next) && next >= min && next <= max) onCommit(next);
      }}
    />
  );
}

export function MapSection() {
  const form = useSettingsForm(DEFAULTS);
  const [live, setLive] = useState<MapViewValue | null>(null);

  if (form.loading) return <LoadingBlock />;
  if (form.error) return <Alert tone="danger">{form.error.message}</Alert>;
  const { draft, set, editable } = form;
  const view = draft['map.default_view'];
  const basemap = draft['map.default_basemap'];
  const setView = (next: Partial<MapViewValue>) => set('map.default_view', { ...view, ...next });
  const liveDiffers = live && (live.center[0] !== view.center[0] || live.center[1] !== view.center[1] || live.zoom !== view.zoom);

  return (
    <div className="space-y-5">
      {!editable ? <ReadOnlyNotice /> : null}

      <Card>
        <CardHeader title="Default basemap" subtitle="What every map shows first. Anyone can still switch with the layers button on the map." />
        <CardBody>
          <div role="radiogroup" aria-label="Default basemap" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {BASEMAPS.map((b) => {
              const on = b.id === basemap;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!editable}
                  onClick={() => set('map.default_basemap', b.id)}
                  className={clsx(
                    'group overflow-hidden rounded-2xl text-left ring-2 transition disabled:cursor-not-allowed',
                    on ? 'ring-brand-500 shadow-soft' : 'ring-stone-200 hover:ring-stone-300',
                  )}
                >
                  <span className="relative block h-24 bg-sand-100">
                    {b.thumb.map((src) => (
                      // eslint-disable-next-line @next/next/no-img-element -- a map tile
                      <img key={src} src={src} alt="" loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" />
                    ))}
                    {on ? (
                      <span className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-brand-600 text-white shadow-md">
                        <Check className="size-4" aria-hidden />
                      </span>
                    ) : null}
                  </span>
                  <span className="block px-3 py-2.5">
                    <span className={clsx('block text-sm font-semibold', on ? 'text-brand-800' : 'text-ink')}>{b.label}</span>
                    <span className="block truncate text-xs text-stone-500">{b.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Starting view"
          subtitle="Pan and zoom the preview, then use that view"
          actions={
            editable && liveDiffers ? (
              <Button size="sm" variant="secondary" icon={<Crosshair className="size-3.5" />} onClick={() => live && set('map.default_view', live)}>
                Use this view
              </Button>
            ) : null
          }
        />
        <CardBody className="space-y-4">
          <MapPreview basemap={basemap} view={view} onMove={setLive} />
          <fieldset disabled={!editable} className="grid grid-cols-3 gap-3">
            <Field label="Longitude">
              <NumberInput value={view.center[0]} min={110} max={130} step={0.01} onCommit={(n) => setView({ center: [n, view.center[1]] })} />
            </Field>
            <Field label="Latitude">
              <NumberInput value={view.center[1]} min={0} max={25} step={0.01} onCommit={(n) => setView({ center: [view.center[0], n] })} />
            </Field>
            <Field label="Zoom">
              <NumberInput value={view.zoom} min={3} max={18} step={0.5} onCommit={(n) => setView({ zoom: n })} />
            </Field>
          </fieldset>
          {live ? (
            <p className="text-xs text-stone-500">
              Preview is at {formatNumber(live.center[1], 4)}° N, {formatNumber(live.center[0], 4)}° E, zoom {live.zoom}.
            </p>
          ) : null}
        </CardBody>
      </Card>

      <SaveBar dirty={form.dirty} saving={form.saving} onSave={form.save} onReset={form.reset} />
    </div>
  );
}
