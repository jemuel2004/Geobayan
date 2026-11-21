'use client';

import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompact, formatNumber } from '@/lib/format';
import { INK, SERIES } from '@/lib/palette';
import { ChartTooltipBox } from './chart-frame';

export interface ScatterDatum {
  label: string;
  x: number;
  y: number;
}

/** Single-series scatter (slot 1) with a surface ring on each dot. One y-axis only. */
export function ScatterPlot({
  data,
  xLabel,
  yLabel,
  height = 300,
}: {
  data: ScatterDatum[];
  xLabel: string;
  yLabel: string;
  height?: number;
}) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 8, right: 16, bottom: 28, left: 4 }}>
          <CartesianGrid stroke={INK.grid} strokeWidth={1} />
          <XAxis
            type="number"
            dataKey="x"
            name={xLabel}
            tickFormatter={(v: number) => formatCompact(v)}
            tick={{ fill: INK.muted, fontSize: 11 }}
            axisLine={{ stroke: INK.baseline }}
            tickLine={false}
            label={{ value: xLabel, position: 'insideBottom', offset: -16, fill: INK.secondary, fontSize: 12 }}
          />
          <YAxis
            type="number"
            dataKey="y"
            name={yLabel}
            tickFormatter={(v: number) => formatCompact(v)}
            tick={{ fill: INK.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={56}
            label={{ value: yLabel, angle: -90, position: 'insideLeft', offset: 10, fill: INK.secondary, fontSize: 12 }}
          />
          <Tooltip
            cursor={{ stroke: INK.baseline }}
            content={({ active, payload }) => {
              const d = active && payload?.[0] ? (payload[0].payload as ScatterDatum) : null;
              return d ? (
                <ChartTooltipBox
                  title={d.label}
                  rows={[
                    { label: xLabel, value: formatNumber(d.x) },
                    { label: yLabel, value: formatNumber(d.y, 2) },
                  ]}
                />
              ) : null;
            }}
          />
          <Scatter data={data} fill={SERIES[0]} stroke={INK.surface} strokeWidth={2} isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
