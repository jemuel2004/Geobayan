'use client';

import { AlertTriangle, CircleCheck, CircleDot } from 'lucide-react';
import type { ReactNode } from 'react';
import { CategoryChecklist } from '@/components/category-select';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { formatPercent } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import { SERIES, STATUS } from '@/lib/palette';
import { ReadOnlyNotice, SaveBar, useSettingsForm } from '../settings-form';

type Weights = { distance: number; supply: number; population: number };
type Thresholds = { high: number; moderate: number };

const DEFAULTS = {
  'analysis.gap_weights': { distance: 0.45, supply: 0.35, population: 0.2 } as Weights,
  'analysis.gap_thresholds': { high: 0.6, moderate: 0.35 } as Thresholds,
  'analysis.essential_categories': ['hospital', 'health_center', 'school', 'evacuation_center', 'fire_station', 'police'] as string[],
};

const COMPONENTS: { key: keyof Weights; label: string; text: string }[] = [
  { key: 'distance', label: 'Distance', text: 'How far the nearest facility is, against its service radius' },
  { key: 'supply', label: 'Supply', text: 'Facilities reachable per person (2SFCA) against the planning threshold' },
  { key: 'population', label: 'Population', text: 'How many people live in the barangay' },
];

export function AnalysisSection() {
  const form = useSettingsForm(DEFAULTS);
  const { categories, groups } = useCategories();
  if (form.loading) return <LoadingBlock />;
  if (form.error) return <Alert tone="danger">{form.error.message}</Alert>;
  const { draft, set, editable } = form;
  const weights = draft['analysis.gap_weights'];
  const thresholds = draft['analysis.gap_thresholds'];
  const total = weights.distance + weights.supply + weights.population;
  const thresholdsValid = thresholds.moderate < thresholds.high;

  return (
    <div className="space-y-5">
      {!editable ? <ReadOnlyNotice /> : null}

      <Card>
        <CardHeader title="Underserved Index weights" subtitle="How much each part counts; only their proportions matter" />
        <CardBody className="space-y-5">
          {COMPONENTS.map((c, i) => (
            <div key={c.key}>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={`w-${c.key}`} className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: SERIES[i] }} />
                  {c.label}
                </label>
                <span className="tabular text-sm font-semibold text-ink">{weights[c.key].toFixed(2)}</span>
              </div>
              <p className="text-xs text-stone-500">{c.text}</p>
              <input
                id={`w-${c.key}`}
                type="range"
                min={0}
                max={1}
                step={0.05}
                disabled={!editable}
                value={weights[c.key]}
                onChange={(e) => set('analysis.gap_weights', { ...weights, [c.key]: Number(e.target.value) })}
                className="mt-2 w-full accent-brand-600"
              />
            </div>
          ))}

          <div>
            <p className="mb-2 text-[13px] font-semibold text-stone-700">Share of the index</p>
            {total > 0 ? (
              <>
                <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-white">
                  {COMPONENTS.map((c, i) =>
                    weights[c.key] > 0 ? (
                      <span key={c.key} style={{ width: `${(weights[c.key] / total) * 100}%`, background: SERIES[i] }} title={`${c.label}: ${formatPercent(weights[c.key] / total, 0)}`} />
                    ) : null,
                  )}
                </div>
                <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-stone-600">
                  {COMPONENTS.map((c, i) => (
                    <li key={c.key} className="flex items-center gap-1.5">
                      <span aria-hidden className="size-2.5 rounded-sm" style={{ background: SERIES[i] }} />
                      {c.label} <span className="tabular font-semibold text-ink">{formatPercent(weights[c.key] / total, 0)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <Alert tone="warning">At least one weight must be greater than zero.</Alert>
            )}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Need levels" subtitle="Index cut-offs for moderate and high need" />
        <CardBody className="space-y-4">
          <fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
            <Field label="Moderate need from">
              <Input type="number" step="0.05" min={0} max={1} value={thresholds.moderate} onChange={(e) => set('analysis.gap_thresholds', { ...thresholds, moderate: Number(e.target.value) })} />
            </Field>
            <Field label="High need from">
              <Input type="number" step="0.05" min={0} max={1} value={thresholds.high} onChange={(e) => set('analysis.gap_thresholds', { ...thresholds, high: Number(e.target.value) })} />
            </Field>
          </fieldset>
          {thresholdsValid ? (
            <NeedScale moderate={thresholds.moderate} high={thresholds.high} />
          ) : (
            <Alert tone="warning">The moderate cut-off must be lower than the high cut-off.</Alert>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Essential services" subtitle="Used by default in gap analysis, area profiles and the dashboard (up to 12)" />
        <CardBody>
          <fieldset disabled={!editable}>
            <CategoryChecklist categories={categories} groups={groups} value={draft['analysis.essential_categories']} onChange={(v) => set('analysis.essential_categories', v)} />
          </fieldset>
        </CardBody>
      </Card>

      <SaveBar dirty={form.dirty} saving={form.saving} onSave={form.save} onReset={form.reset} />
    </div>
  );
}

/** 0-1 index scale split into the three need levels (status colors always with icon + label). */
function NeedScale({ moderate, high }: { moderate: number; high: number }) {
  const bands: { from: number; to: number; label: string; color: string; icon: ReactNode }[] = [
    { from: 0, to: moderate, label: 'Low', color: STATUS.good, icon: <CircleCheck className="size-3.5" aria-hidden /> },
    { from: moderate, to: high, label: 'Moderate', color: STATUS.warning, icon: <CircleDot className="size-3.5" aria-hidden /> },
    { from: high, to: 1, label: 'High', color: STATUS.critical, icon: <AlertTriangle className="size-3.5" aria-hidden /> },
  ];
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-white">
        {bands.map((b) => (b.to > b.from ? <span key={b.label} style={{ width: `${(b.to - b.from) * 100}%`, background: b.color }} /> : null))}
      </div>
      <div className="mt-2 flex text-xs text-stone-600">
        {bands.map((b) =>
          b.to > b.from ? (
            <span key={b.label} className="flex min-w-0 flex-col" style={{ width: `${(b.to - b.from) * 100}%` }}>
              <span className="inline-flex items-center gap-1 font-semibold text-ink">
                {b.icon}
                {b.label}
              </span>
              <span className="tabular">
                {b.from.toFixed(2)}–{b.to.toFixed(2)}
              </span>
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
