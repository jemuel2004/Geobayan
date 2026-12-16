'use client';

import clsx from 'clsx';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { formatDistance, formatNumber } from '@/lib/format';
import island from './guimaras.json';

/**
 * What the picture shows: every barangay with its nearest hospital; the same barangays by distance; the people who share
 * one hospital; the lines that cross the sea.
 */
export type AccessStep = 'lines' | 'reach' | 'shared' | 'straight';

const { barangays, hospitals, radiusM } = island;
const REACH = radiusM / island.unitM;
const within = (m: number) => m <= radiusM;

/** The hospital whose circle is drawn first: the one that only people of this island share. */
const FIRST = hospitals.findIndex((h) => h.city === 'Nueva Valencia');
const ownCities = new Set(barangays.map((b) => b.city));
const onIsland = (i: number) => ownCities.has(hospitals[i].city);
const ACROSS: Record<string, string> = { 'Iloilo City': 'Iloilo City, on Panay', Valladolid: 'Valladolid, on Negros' };

/** One column for each kilometre; in a column, the nearest at the bottom. */
const COLUMNS = Math.ceil(Math.max(...barangays.map((b) => b.m)) / 1000);
const SLOTS = (() => {
  const filled = Array.from({ length: COLUMNS }, () => 0);
  const slots: { column: number; row: number }[] = [];
  for (const { b, i } of barangays.map((b, i) => ({ b, i })).sort((p, q) => p.b.m - q.b.m)) {
    const column = Math.min(COLUMNS - 1, Math.floor(b.m / 1000));
    slots[i] = { column, row: filled[column] };
    filled[column] += 1;
  }
  return slots;
})();
const ROWS = Math.max(...SLOTS.map((s) => s.row)) + 1;
const MOST_PEOPLE = Math.max(...barangays.map((b) => b.people));
const peopleIn = (list: typeof barangays) => list.reduce((sum, b) => sum + b.people, 0);
const NEAR = barangays.filter((b) => within(b.m));
const FAR = barangays.filter((b) => !within(b.m));

/** The text that lies over the picture on wide screens ends here (features/public/about-story.tsx). */
const textEnd = (w: number) => Math.max(24, (w - 1280) / 2 + 24) + 448;

interface View {
  cx: number;
  cy: number;
  /** Pixels per unit of the drawing (10 metres). */
  k: number;
}

const MOVE = '900ms cubic-bezier(0.65, 0, 0.35, 1)';
const at = (x: number, y: number, scale?: number) => `translate(${x}px, ${y}px)${scale === undefined ? '' : ` scale(${scale})`}`;

/** Fills the box it stands in. */
export default function AccessPicture({ step }: { step: AccessStep }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [drawn, setDrawn] = useState(false);
  const [pointed, setPointed] = useState<number | null>(null);
  const [shared, setShared] = useState(FIRST);

  useEffect(() => {
    if (!box.current) return;
    const sizes = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    sizes.observe(box.current);
    return () => sizes.disconnect();
  }, []);
  const ready = size.w > 0 && size.h > 0;
  useEffect(() => {
    if (!ready) return;
    const start = setTimeout(() => setDrawn(true), 60); // the first frame shows the island without its lines
    return () => clearTimeout(start);
  }, [ready]);
  useEffect(() => {
    setPointed(null);
    if (step !== 'shared') setShared(FIRST);
  }, [step]);

  const { w, h } = size;
  const wide = w >= 1024;
  const room = useMemo(
    () => (wide ? { left: textEnd(w) + 28, right: w - 28, top: 100, bottom: h - 78 } : { left: 14, right: w - 14, top: 12, bottom: h - 46 }),
    [wide, w, h],
  );
  const view = useMemo<View>(() => {
    const [hx, hy] = island.half;
    // In the last step the hospitals on the other islands belong in the picture too.
    const right = step === 'straight' ? Math.max(...hospitals.map((x) => x.x)) + (wide ? 420 : 260) : hx;
    const k = Math.max(0.01, Math.min((room.right - room.left) / (hx + right), (room.bottom - room.top) / (2 * hy)));
    return { cx: (room.left + room.right) / 2 - ((right - hx) / 2) * k, cy: (room.top + room.bottom) / 2, k };
  }, [room, step, wide]);
  const place = (p: { x: number; y: number }) => ({ x: view.cx + p.x * view.k, y: view.cy + p.y * view.k });

  const chart = useMemo(() => {
    const large = Math.max(1, h / 900); // a chart of the same proportions on very large screens
    const column = Math.min((wide ? 46 : 40) * large, (room.right - room.left - 8) / COLUMNS);
    const base = wide ? room.top + (room.bottom - room.top) * 0.86 : room.bottom - 24;
    const pitch = Math.max(4, Math.min(column - 4, (base - room.top - 8) / ROWS, 23 * large));
    return { column, base, pitch, start: (room.left + room.right - column * COLUMNS) / 2 };
  }, [room, wide, h]);

  // Where every barangay is right now, and how large its dot is.
  const small = wide ? 3.4 : 2.5;
  const dots = barangays.map((b, i) => {
    if (step === 'reach') {
      const { column, row } = SLOTS[i];
      return { x: chart.start + (column + 0.5) * chart.column, y: chart.base - (row + 0.5) * chart.pitch - 3, r: chart.pitch / 2 - 1.3, faint: false };
    }
    const spot = place(b);
    if (step === 'shared') {
      const inside = Math.hypot(b.x - hospitals[shared].x, b.y - hospitals[shared].y) <= REACH;
      return { ...spot, r: inside ? Math.sqrt(b.people / MOST_PEOPLE) * (wide ? 15 : 8) : small * 0.8, faint: !inside };
    }
    return { ...spot, r: small, faint: step === 'straight' && onIsland(b.to) };
  });

  const point = (e: PointerEvent | MouseEvent, reach: number) => {
    const frame = box.current!.getBoundingClientRect();
    const [px, py] = [e.clientX - frame.left, e.clientY - frame.top];
    if (step === 'shared') {
      const hospital = hospitals.findIndex((x, i) => onIsland(i) && Math.hypot(place(x).x - px, place(x).y - py) < 26);
      if (hospital >= 0) {
        setShared(hospital);
        setPointed(null);
        return;
      }
    }
    let nearest: number | null = null;
    let best = reach;
    dots.forEach((dot, i) => {
      const off = Math.hypot(dot.x - px, dot.y - py) - dot.r;
      if (off < best) [best, nearest] = [off, i];
    });
    setPointed(nearest);
  };

  const label = {
    lines: `Map of ${island.name}: a straight line joins each of its ${barangays.length} barangays to the nearest hospital.`,
    reach: `The ${barangays.length} barangays by their distance to the nearest hospital, in columns of one kilometre: ${NEAR.length} within ${radiusM / 1000} km, ${FAR.length} farther away.`,
    shared: `Map of ${island.name} with a circle of ${radiusM / 1000} km around ${hospitals[shared].name}: ${formatNumber(hospitals[shared].people)} people live within it.`,
    straight: `Map of ${island.name}: the straight lines of ${barangays.filter((b) => !onIsland(b.to)).length} barangays cross the sea to a hospital on another island.`,
  }[step];

  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      className="absolute inset-0 select-none overflow-clip motion-reduce:[&_*]:!transition-none"
      onPointerMove={(e) => e.pointerType === 'mouse' && point(e, 14)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setPointed(null)}
      onClick={(e) => point(e, 30)}
    >
      {ready ? (
        <>
          <Land view={view} w={w} h={h} textSide={wide ? room.left : 0} faint={step === 'reach'} />
          <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 size-full" aria-hidden>
            <Circle view={view} hospital={hospitals[shared]} shown={step === 'shared'} />
            {/* From every barangay to its nearest hospital. */}
            <g style={{ transform: `${at(view.cx, view.cy)} scale(${view.k})`, transition: `transform ${MOVE}` }} fill="none" strokeLinecap="round">
              {barangays.map((b, i) => {
                const crosses = !onIsland(b.to);
                const shown = drawn && (step === 'lines' || step === 'straight');
                const strong = step === 'straight' && crosses;
                return (
                  <path
                    key={i}
                    d={`M${b.x} ${b.y}L${hospitals[b.to].x} ${hospitals[b.to].y}`}
                    pathLength={1}
                    strokeDasharray="1 2"
                    className={strong ? 'stroke-sun-600 dark:stroke-sun-300' : within(b.m) ? 'stroke-brand-600 dark:stroke-brand-400' : 'stroke-coral-600 dark:stroke-coral-400'}
                    style={{
                      strokeDashoffset: shown ? 0 : 1,
                      strokeWidth: (strong ? 2.6 : i === pointed ? 2.4 : wide ? 1.4 : 1.1) / view.k,
                      opacity: !shown ? 0 : step === 'straight' && !crosses ? 0.16 : 0.85,
                      // The first time the lines grow one after the other, the nearest first; later they come back together.
                      transition: `stroke-dashoffset ${shown ? 1000 : 500}ms cubic-bezier(0.65, 0, 0.35, 1) ${shown ? Math.round(b.m / 26) : 0}ms, opacity 500ms ease, stroke 400ms ease, stroke-width 300ms ease`,
                    }}
                  />
                );
              })}
            </g>
            {/* From one hospital to everyone who shares it. */}
            <g style={{ transform: `${at(view.cx, view.cy)} scale(${view.k})`, opacity: step === 'shared' ? 0.5 : 0, transition: `transform ${MOVE}, opacity 500ms ease` }} className="stroke-brand-600 dark:stroke-brand-300">
              {barangays.map((b, i) =>
                Math.hypot(b.x - hospitals[shared].x, b.y - hospitals[shared].y) <= REACH ? (
                  <path key={i} d={`M${hospitals[shared].x} ${hospitals[shared].y}L${b.x} ${b.y}`} strokeWidth={1 / view.k} />
                ) : null,
              )}
            </g>
            <Axis chart={chart} top={room.top} wide={wide} shown={step === 'reach'} />
            {dots.map((dot, i) => {
              const b = barangays[i];
              const gold = step === 'straight' && !onIsland(b.to);
              return (
                <circle
                  key={i}
                  r={1}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth={i === pointed ? 2 : step === 'shared' ? 1.2 : 0}
                  className={clsx(
                    'stroke-white dark:stroke-brand-950',
                    i === pointed ? 'fill-sun-500' : gold ? 'fill-sun-600 dark:fill-sun-300' : step === 'shared' || within(b.m) ? 'fill-brand-600 dark:fill-brand-300' : 'fill-coral-600 dark:fill-coral-400',
                  )}
                  style={{
                    transform: at(dot.x, dot.y, drawn ? (i === pointed ? Math.max(dot.r + 1.5, 5) : dot.r) : 0),
                    opacity: dot.faint ? 0.35 : 1,
                    // On their way into the chart the near ones leave first.
                    transition: `transform ${i === pointed ? '160ms ease-out' : `${MOVE} ${step === 'reach' ? Math.round(b.m / 30) : 0}ms`}, opacity 400ms ease, fill 300ms ease`,
                  }}
                />
              );
            })}
            {hospitals.map((x, i) => {
              const spot = place(x);
              const shown = step === 'straight' || (step === 'lines' && x.city !== 'Valladolid') || (step === 'shared' && onIsland(i));
              const named = i === hospitals.findIndex((other) => other.city === x.city);
              const name = step === 'straight' ? (ACROSS[x.city] ?? x.city) : x.city;
              const r = wide ? 10 : 8;
              // Beside the marker; above or below it where the neighbors or the edge of the screen are too close.
              const label =
                x.city === 'Iloilo City'
                  ? { x: 0, y: -r - 14, textAnchor: 'middle' as const }
                  : x.city === 'Valladolid'
                    ? { x: r + 22, y: r + 18, textAnchor: 'end' as const }
                    : { x: r + 6, y: 4.5, textAnchor: 'start' as const };
              return (
                <g key={x.name} style={{ transform: at(spot.x, spot.y), opacity: shown ? 1 : 0, transition: `transform ${MOVE}, opacity 400ms ease` }} className={clsx(step === 'shared' && onIsland(i) && 'cursor-pointer')}>
                  <circle r={r} strokeWidth={2} className={clsx('stroke-white transition-[fill] duration-300 dark:stroke-brand-950', step === 'shared' && i !== shared ? 'fill-[#6d8387] dark:fill-[#8ba2a4]' : 'fill-brand-950 dark:fill-brand-50')} />
                  <path d={`M0 ${-r * 0.5}V${r * 0.5}M${-r * 0.5} 0H${r * 0.5}`} strokeWidth={wide ? 2.6 : 2.2} className="stroke-white dark:stroke-brand-950" />
                  {named ? (
                    <text
                      {...label}
                      paintOrder="stroke"
                      strokeWidth={4}
                      strokeLinejoin="round"
                      className={clsx('fill-ink stroke-[#fbfaf6] font-semibold dark:fill-brand-50 dark:stroke-[#17343b]', wide ? 'text-[14px]' : 'text-[12px]')}
                    >
                      {name}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>

          <Counts chart={chart} top={room.top} wide={wide} shown={step === 'reach'} />
          <SharedBy spot={place(hospitals[shared])} r={REACH * view.k} hospital={shared} wide={wide} w={w} top={room.top} shown={step === 'shared'} />
          <Caption step={step} left={room.left} right={room.right} wide={wide} />
          {pointed !== null ? <Tip dot={dots[pointed]} b={barangays[pointed]} step={step} from={hospitals[step === 'shared' ? shared : barangays[pointed].to]} w={w} /> : null}
        </>
      ) : null}
    </div>
  );
}

/** The island, its barangays and the coasts around it. The mainland gives way to the text: beside it, or above and below. */
function Land({ view, w, h, textSide, faint }: { view: View; w: number; h: number; textSide: number; faint: boolean }) {
  const id = useId();
  const style: CSSProperties = { transform: `${at(view.cx, view.cy)} scale(${view.k})`, transition: `transform ${MOVE}` };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} aria-hidden className="absolute inset-0 size-full transition-opacity duration-700" style={{ opacity: faint ? 0.13 : 1 }}>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={w} height={h}>
        {textSide ? (
          <linearGradient id={`${id}-fade`} gradientUnits="userSpaceOnUse" x1={textSide - 150} x2={textSide + 130}>
            <stop stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
        ) : (
          <linearGradient id={`${id}-fade`} x2="0" y2="1">
            <stop stopColor="#fff" stopOpacity="0" />
            <stop offset="0.22" stopColor="#fff" />
            <stop offset="0.8" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        )}
        <rect width={w} height={h} fill={`url(#${id}-fade)`} />
      </mask>
      <g mask={`url(#${id})`}>
        <g style={style}>
          <path d={island.land} vectorEffect="non-scaling-stroke" className="fill-[#eef3ef] stroke-brand-600/35 dark:fill-[#0f2a31] dark:stroke-brand-300/30" />
        </g>
      </g>
      <g style={style} className="fill-[#fbfaf6] stroke-[#d3dad4] dark:fill-[#17343b] dark:stroke-[#2a4a52]">
        {barangays.map((b) => (
          <path key={b.name + b.city} d={b.shape} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  );
}

/** Everyone within the service radius of a hospital. */
function Circle({ view, hospital, shown }: { view: View; hospital: (typeof hospitals)[number]; shown: boolean }) {
  const r = REACH * view.k;
  return (
    <g style={{ transform: at(view.cx + hospital.x * view.k, view.cy + hospital.y * view.k), opacity: shown ? 1 : 0, transition: `transform 600ms cubic-bezier(0.22, 1, 0.36, 1), opacity 500ms ease` }}>
      <circle
        r={r}
        className="fill-brand-500/12 stroke-brand-600 dark:fill-brand-300/12 dark:stroke-brand-300"
        strokeWidth={1.5}
        style={{ transform: `scale(${shown ? 1 : 0.2})`, transition: `transform ${MOVE}` }}
      />
    </g>
  );
}

interface Chart {
  column: number;
  base: number;
  pitch: number;
  start: number;
}

/** Kilometres under the columns, and the service radius as a line through them. */
function Axis({ chart, top, wide, shown }: { chart: Chart; top: number; wide: boolean; shown: boolean }) {
  const x = (km: number) => chart.start + km * chart.column;
  const limit = radiusM / 1000;
  return (
    <g style={{ opacity: shown ? 1 : 0, transition: `opacity 500ms ease ${shown ? 350 : 0}ms` }} className="tabular">
      <path d={`M${x(0)} ${chart.base + 0.5}H${x(COLUMNS)}`} className="stroke-stone-400 dark:stroke-stone-500" />
      <path d={`M${x(limit)} ${top}V${chart.base + 6}`} strokeDasharray="4 4" className="stroke-stone-500 dark:stroke-stone-400" />
      {Array.from({ length: COLUMNS + 1 }, (_, km) => km)
        .filter((km) => km % (wide ? 2 : 5) === 0)
        .map((km) => (
          <text key={km} x={x(km)} y={chart.base + (wide ? 22 : 18)} textAnchor="middle" className={clsx('fill-[var(--text-color-stone-600)]', wide ? 'text-[13px]' : 'text-[12px]', km === limit && 'font-semibold')}>
            {km === limit ? `${km} km` : km}
          </text>
        ))}
    </g>
  );
}

function Counts({ chart, top, wide, shown }: { chart: Chart; top: number; wide: boolean; shown: boolean }) {
  const limit = chart.start + (radiusM / 1000) * chart.column;
  const tallestFar = Math.max(...SLOTS.filter((_, i) => !within(barangays[i].m)).map((s) => s.row)) + 1;
  const group = (list: typeof barangays, words: string, style: CSSProperties): ReactNode => (
    <p aria-hidden className="tabular pointer-events-none absolute leading-tight text-stone-600" style={{ ...style, opacity: shown ? 1 : 0, transition: `opacity 500ms ease ${shown ? 900 : 0}ms` }}>
      <span className="block font-display text-[26px] font-semibold text-ink">
        {list.length}
        {wide ? ' barangays' : ''}
      </span>
      <span className={wide ? 'text-sm' : 'text-xs'}>
        {wide ? `${formatNumber(peopleIn(list))} people, ` : ''}
        {words}
      </span>
    </p>
  );
  return (
    <>
      {group(NEAR, `within ${radiusM / 1000} km`, { left: chart.start, top: top - 4 })}
      {group(FAR, 'farther away', { top: chart.base - tallestFar * chart.pitch - (wide ? 66 : 54), left: limit + (wide ? 14 : 8) })}
    </>
  );
}

/** "51,437 people within 10 km", on the rim of the circle. */
function SharedBy({ spot, r, hospital, wide, w, top, shown }: { spot: { x: number; y: number }; r: number; hospital: number; wide: boolean; w: number; top: number; shown: boolean }) {
  const { people, x, y } = hospitals[hospital];
  const here = peopleIn(barangays.filter((b) => Math.hypot(b.x - x, b.y - y) <= REACH));
  const half = 120;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute left-0 top-0"
      style={{ transform: at(Math.min(Math.max(spot.x, half + 8), w - half - 8), Math.max(spot.y - r, top + 18)), opacity: shown ? 1 : 0, transition: 'transform 600ms cubic-bezier(0.22, 1, 0.36, 1), opacity 400ms ease' }}
    >
      <p className={clsx('tabular w-max -translate-x-1/2 -translate-y-1/2 rounded-lg bg-brand-950 text-center leading-snug text-white shadow-lift ring-1 ring-white/10', wide ? 'px-3.5 py-1.5 text-[13px]' : 'px-2.5 py-1 text-xs')}>
        <span className={clsx('font-semibold', wide ? 'text-[15px]' : 'text-[13px]')}>{formatNumber(people)} people share it</span>
        {people > here ? <span className="block text-white/75">{formatNumber(here)} of them on {island.name}</span> : null}
      </p>
    </div>
  );
}

function Caption({ step, left, right, wide }: { step: AccessStep; left: number; right: number; wide: boolean }) {
  const line = (tone: string) => <span className={clsx('mr-1.5 inline-block h-0.5 w-5 rounded-full align-middle', tone)} />;
  const texts: Record<AccessStep, ReactNode> = {
    lines: (
      <>
        <span className="whitespace-nowrap">
          {line('bg-brand-600 dark:bg-brand-400')}hospital within {radiusM / 1000}&nbsp;km
        </span>
        <span className="whitespace-nowrap">
          {line('bg-coral-600 dark:bg-coral-400')}farther away
        </span>
      </>
    ),
    reach: <span>Each dot is a barangay, each column one kilometer</span>,
    shared: <span>{wide ? 'The larger a dot, the more people live there. Point at another hospital.' : 'Larger dot, more people. Tap another hospital.'}</span>,
    straight: <span>The straight lines that cross the sea</span>,
  };
  return (
    <div aria-hidden className={clsx('pointer-events-none absolute text-stone-600', wide ? 'bottom-7 text-sm' : 'bottom-3 text-[13px]')} style={{ left, width: right - left }}>
      {(Object.keys(texts) as AccessStep[]).map((key) => (
        <p key={key} className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-x-5 text-center transition-opacity duration-300" style={{ opacity: key === step ? 1 : 0 }}>
          {texts[key]}
        </p>
      ))}
    </div>
  );
}

function Tip({ dot, b, step, from, w }: { dot: { x: number; y: number; r: number }; b: (typeof barangays)[number]; step: AccessStep; from: (typeof hospitals)[number]; w: number }) {
  const m = step === 'shared' ? Math.hypot(b.x - from.x, b.y - from.y) * island.unitM : b.m;
  const side = dot.x < 130 ? '-16px' : dot.x > w - 130 ? 'calc(-100% + 16px)' : '-50%';
  const below = dot.y < 90;
  return (
    <p
      aria-hidden
      className="tabular pointer-events-none absolute left-0 top-0 z-10 w-max max-w-[250px] rounded-lg bg-brand-950 px-2.5 py-1.5 text-[13px] leading-snug text-white shadow-lift ring-1 ring-white/10"
      style={{ transform: `translate(${dot.x}px, ${dot.y + (below ? dot.r + 10 : -dot.r - 10)}px) translate(${side}, ${below ? '0' : '-100%'})` }}
    >
      <span className="font-semibold">{b.name}</span>, {b.city}
      <span className="block text-white/75">
        {step === 'shared' ? `${formatNumber(b.people)} people, ${formatDistance(m)} from the hospital` : `${formatDistance(m)} to ${from.name}`}
      </span>
    </p>
  );
}
