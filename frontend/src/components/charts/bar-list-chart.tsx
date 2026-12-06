'use client';

import { useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompact, formatNumber } from '@/lib/format';
import { INK, SERIES } from '@/lib/palette';
import { ChartTooltipBox } from './chart-frame';

export interface BarDatum {
  label: string;
  value: number;
  /** Per-bar color - only for ordinal data (ordered bins); nominal bars stay one color. */
  color?: string;
}

const ROW = 30;
const AXIS_BAND = 28;

/**
 * Horizontal ranked bars for nominal categories: one series, one color
 * (slot 1), thin bars with a rounded data end, values at the tips when few.
 */
export function BarListChart({
  data,
  valueLabel,
  format = formatNumber,
  labelWidth = 170,
  showValues,
}: {
  data: BarDatum[];
  valueLabel: string;
  format?: (v: number) => string;
  labelWidth?: number;
  showValues?: boolean;
}) {
  const height = data.length * ROW + AXIS_BAND;
  const labels = showValues ?? data.length <= 14;
  // On a narrow screen the label column gives way to the bars (at most 42% of the chart), and every label stays on one
  // line, shortened with "…" when needed: wrapped labels would run into the next row. The full name is in the tooltip
  // (and in the table view).
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const labelW = width ? Math.min(labelWidth, Math.max(96, Math.round(width * 0.42))) : labelWidth;
  const maxChars = Math.max(8, Math.floor((labelW - 8) / 6.8));
  const tick = ({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value?: unknown } }) => {
    const full = String(payload?.value ?? '');
    const short = full.length > maxChars ? `${full.slice(0, maxChars - 1).trimEnd()}…` : full;
    return (
      <text x={x} y={y} dy={4} textAnchor="end" fill={INK.secondary} fontSize={12}>
        <title>{full}</title>
        {short}
      </text>
    );
  };
  return (
    // gb-wipe: the bars grow out from their baseline once, when the chart first appears.
    <div ref={box} style={{ height }} className="gb-wipe w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: labels ? 56 : 16, bottom: 0, left: 0 }} barCategoryGap={8}>
          <CartesianGrid horizontal={false} stroke={INK.grid} strokeWidth={1} />
          <XAxis
            type="number"
            tickFormatter={(v: number) => formatCompact(v)}
            tick={{ fill: INK.muted, fontSize: 11 }}
            axisLine={{ stroke: INK.baseline }}
            tickLine={false}
            allowDecimals={false}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={labelW}
            tick={tick}
            axisLine={false}
            tickLine={false}
            interval={0}
          />
          <Tooltip
            cursor={{ fill: 'rgba(11,11,11,0.04)' }}
            content={({ active, payload }) => {
              const d = active && payload?.[0] ? (payload[0].payload as BarDatum) : null;
              return d ? <ChartTooltipBox title={d.label} rows={[{ label: valueLabel, value: format(d.value), swatch: d.color ?? SERIES[0] }]} /> : null;
            }}
          />
          <Bar dataKey="value" barSize={16} radius={[0, 4, 4, 0]} fill={SERIES[0]} isAnimationActive={false}>
            {data.some((d) => d.color) ? data.map((d) => <Cell key={d.label} fill={d.color ?? SERIES[0]} />) : null}
            {labels ? (
              <LabelList
                dataKey="value"
                position="right"
                formatter={(v: unknown) => format(Number(v))}
                style={{ fill: INK.secondary, fontSize: 11 }}
              />
            ) : null}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
