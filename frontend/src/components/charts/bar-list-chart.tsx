'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompact, formatNumber } from '@/lib/format';
import { INK, SOLO } from '@/lib/palette';
import { ChartTooltipBox } from './chart-frame';

export interface BarDatum {
  label: string;
  /** The whole name for the tooltip, when the label is a short one. */
  full?: string;
  value: number;
  /** Per-bar color - only for ordinal data (ordered bins); nominal bars stay one color. */
  color?: string;
}

const ROW = 30;
const AXIS_BAND = 28;
const LABEL_SIZE = 12;
/** Between a label and the bars. */
const LABEL_GAP = 10;

/**
 * Horizontal ranked bars for nominal categories: one series, one color, thin bars with a rounded data end, values at the
 * tips when few. The labels take the width the longest one needs, but never more than 46% of the chart: a longer one
 * ends in "…" (a wrapped label would run into the next row), with the whole name in the tooltip and the table view.
 */
export function BarListChart({
  data,
  valueLabel,
  format = formatNumber,
  showValues,
}: {
  data: BarDatum[];
  valueLabel: string;
  format?: (v: number) => string;
  showValues?: boolean;
}) {
  const height = data.length * ROW + AXIS_BAND;
  const values = showValues ?? data.length <= 14;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; measure: (text: string) => number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const pen = document.createElement('canvas').getContext('2d');
    if (pen) pen.font = `${LABEL_SIZE}px ${getComputedStyle(el).fontFamily}`;
    const measure = (text: string) => pen?.measureText(text).width ?? text.length * 6.8;
    const ro = new ResizeObserver(([entry]) => setSize({ width: entry!.contentRect.width, measure }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { labelWidth, short } = useMemo(() => {
    const short = new Map<string, string>();
    if (!size) return { labelWidth: 160, short };
    const longest = Math.max(0, ...data.map((d) => size.measure(d.label)));
    const labelWidth = Math.min(Math.ceil(longest) + LABEL_GAP, Math.max(96, Math.round(size.width * 0.46)));
    const room = labelWidth - LABEL_GAP;
    for (const { label } of data) {
      let end = label.length;
      while (end > 1 && size.measure(end < label.length ? `${label.slice(0, end).trimEnd()}…` : label) > room + 0.5) end -= 1;
      if (end < label.length) short.set(label, `${label.slice(0, end).trimEnd()}…`);
    }
    return { labelWidth, short };
  }, [data, size]);

  const tick = useCallback(
    ({ x, y, payload }: { x?: number | string; y?: number | string; payload?: { value?: unknown } }) => {
      const label = String(payload?.value ?? '');
      return (
        <text x={x} y={y} dy={4} textAnchor="end" fill={INK.secondary} fontSize={LABEL_SIZE}>
          {short.has(label) ? <title>{label}</title> : null}
          {short.get(label) ?? label}
        </text>
      );
    },
    [short],
  );

  return (
    // gb-wipe: the bars grow out from their baseline once, when the chart first appears.
    <div ref={box} style={{ height }} className="gb-wipe w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: values ? 56 : 16, bottom: 0, left: 0 }} barCategoryGap={8}>
          <CartesianGrid horizontal={false} stroke={INK.grid} strokeWidth={1} />
          <XAxis
            type="number"
            tickFormatter={(v: number) => formatCompact(v)}
            tick={{ fill: INK.muted, fontSize: 11 }}
            axisLine={{ stroke: INK.baseline }}
            tickLine={false}
            allowDecimals={false}
          />
          <YAxis type="category" dataKey="label" width={labelWidth} tick={tick} axisLine={false} tickLine={false} interval={0} />
          <Tooltip
            cursor={{ fill: INK.cursor }}
            content={({ active, payload }) => {
              const d = active && payload?.[0] ? (payload[0].payload as BarDatum) : null;
              return d ? <ChartTooltipBox title={d.full ?? d.label} rows={[{ label: valueLabel, value: format(d.value), swatch: d.color ?? SOLO }]} /> : null;
            }}
          />
          <Bar dataKey="value" barSize={16} radius={[0, 4, 4, 0]} fill={SOLO} isAnimationActive={false}>
            {data.some((d) => d.color) ? data.map((d) => <Cell key={d.label} fill={d.color ?? SOLO} />) : null}
            {values ? (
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
