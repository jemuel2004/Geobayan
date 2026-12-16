'use client';

import clsx from 'clsx';
import { Rotate3d } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useApi } from '@/lib/api';
import { formatCompact, formatNumber } from '@/lib/format';
import { graphicsReady } from '@/lib/graphics';
import { useTheme } from '@/lib/theme';
import type { Density } from '@/lib/types';
import { columnsOf, keyColumn, keyValues, landmarks, levelsOf, valuesOf, type KeySide, type Metric } from './columns';
import { css } from './looks';
import { clamp } from './math';
import groundImage from './philippines.webp';
import { ReliefScene, toWorld, type Frame, type Pose } from './scene';

const USUAL_POSE: Pose = { azimuth: -10, pitch: 47 };
const MANILA = toWorld(121.0, 14.6);

// Loaded once for all pages that show the model.
let ground: Promise<ImageBitmap> | null = null;
function loadGround(): Promise<ImageBitmap> {
  ground ??= fetch(groundImage.src)
    .then((res) => {
      if (!res.ok) throw new Error(`3D model: ground image ${res.status}`);
      return res.blob();
    })
    // The pixels are measurements, not colors: no color management.
    .then((blob) => createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  ground.catch(() => (ground = null));
  return ground;
}

const wholeCanvas = (width: number, height: number): Frame => ({ x: 0, y: 0, width, height });
/**
 * The name on a column: the city, or Metro Manila, which is a city of cities. No number beside it, which would read
 * as that of the whole city.
 */
const landmark = (name: string) => {
  const [city, province] = name.split(', ');
  return province === 'Metro Manila' ? province : city.replace(/^City of /, '');
};

export interface ReliefMapProps {
  metric?: Metric;
  /** What is counted, in words: "facilities", "health facilities", "residents". */
  unit?: string;
  /** Where the country sits inside the canvas (which may run behind the text of a page). */
  frame?: (width: number, height: number) => Frame;
  pose?: Pose;
  /** Always the night look, whatever the theme (the dark panel of the sign-in page). */
  night?: boolean;
  /** Names on the tallest columns. */
  labels?: number;
  /** The three columns that explain the heights. */
  showKey?: boolean;
  className?: string;
}

/**
 * The Philippines as a 3D model that visitors can turn: every column is a cell of 12 km, as tall as the facilities or
 * residents counted in it. Numbers and names are HTML over the canvas. Without WebGL 2 the box stays empty and carries
 * data-failed (has-[[data-failed]]:hidden), so pages must also say in text what the model shows.
 */
export default function ReliefMap({
  metric = 'facilities',
  unit = 'facilities',
  frame = wholeCanvas,
  pose = USUAL_POSE,
  night,
  labels = 3,
  showKey = true,
  className,
}: ReliefMapProps) {
  const { theme } = useTheme();
  const dark = night ?? theme === 'dark';
  const { data } = useApi<{ data: Density }>('/public/density', { revalidateOnFocus: false });
  const density = data?.data;

  const box = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<ReliefScene | null>(null);
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Counts up when the graphics card dropped the model and it has to be built again. */
  const [attempt, setAttempt] = useState(0);
  const [hover, setHover] = useState(-1);
  const [pinned, setPinned] = useState(-1);
  const [turned, setTurned] = useState(false);
  const latest = useRef({ frame, pose, dark });

  // ---------------------------------------------------------------- the scene
  useEffect(() => {
    const host = box.current!;
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 size-full';
    canvas.setAttribute('aria-hidden', 'true');
    host.prepend(canvas);
    let made: ReliefScene | null = null;
    let gone = false;
    let visible = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const run = () => (visible && !document.hidden ? made?.start() : made?.stop());
    const create = async () => {
      try {
        const [image] = await Promise.all([loadGround(), graphicsReady()]);
        if (gone || made) return;
        made = new ReliefScene(canvas, image, {
          still: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          night: latest.current.dark,
          detail: window.innerWidth < 800 ? 2 : 4,
          pose: latest.current.pose,
        });
        size();
        setScene(made);
        run();
      } catch {
        // No WebGL 2 or no network: the page works without the model.
        if (!gone) setFailed(true);
      }
    };
    const size = () => {
      const { width, height } = host.getBoundingClientRect();
      if (width && height) made?.resize(width, height, latest.current.frame(width, height));
    };
    const onLost = (e: Event) => {
      e.preventDefault();
      made?.stop();
      retry = setTimeout(() => setAttempt((n) => (n < 3 ? n + 1 : n)), 800);
    };

    const sizes = new ResizeObserver(size);
    sizes.observe(host);
    const sight = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !made) void create();
        else run();
      },
      { rootMargin: '160px' },
    );
    sight.observe(host);
    document.addEventListener('visibilitychange', run);
    canvas.addEventListener('webglcontextlost', onLost);
    return () => {
      gone = true;
      clearTimeout(retry);
      sizes.disconnect();
      sight.disconnect();
      document.removeEventListener('visibilitychange', run);
      canvas.removeEventListener('webglcontextlost', onLost);
      made?.dispose();
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      setScene(null);
    };
  }, [attempt]);

  useLayoutEffect(() => {
    latest.current = { frame, pose, dark };
  });
  useLayoutEffect(() => {
    if (!scene) return;
    // The page behind the model turns from day to night together with it.
    const page = box.current?.closest<HTMLElement>('[data-sea]');
    scene.onLook = (look) => page?.style.setProperty('--sea-now', css(look.sky));
    scene.setNight(dark);
    return () => {
      page?.style.removeProperty('--sea-now');
    };
  }, [scene, dark]);
  useEffect(() => scene?.setPose(pose), [scene, pose]);
  useEffect(() => {
    const host = box.current;
    if (!scene || !host) return;
    const { width, height } = host.getBoundingClientRect();
    if (width && height) scene.resize(width, height, frame(width, height));
  }, [scene, frame]);

  // ---------------------------------------------------------------- the columns
  const columns = useMemo(() => (density ? columnsOf(density) : null), [density]);
  const shownValues = useMemo(() => {
    if (!density || !columns) return null;
    const values = valuesOf(density, metric);
    const max = values.reduce((a, b) => Math.max(a, b), 0);
    return { values, max, key: keyValues(max), top: landmarks(columns, values, Math.max(labels, 5)) };
  }, [density, columns, metric, labels]);

  useEffect(() => {
    if (scene && columns) scene.setCells(columns.x, columns.y, columns.width);
  }, [scene, columns]);
  // The key sinks into one sea and rises from the other when the viewpoint moves on.
  const side: KeySide = pose.azimuth > 5 ? 'west' : 'east';
  useEffect(() => {
    if (!scene || !shownValues) return;
    scene.setHeights(levelsOf(shownValues.values, shownValues.max, showKey ? shownValues.key : [], side), MANILA);
  }, [scene, shownValues, showKey, side, columns]);

  // ---------------------------------------------------------------- names and numbers over the model
  const anchors = useRef(new Map<HTMLElement, { column: number; at: 'top' | 'foot'; text: HTMLElement | null; width: number; height: number }>());
  const place = () => {
    if (!scene || !box.current) return;
    const { clientWidth } = box.current;
    for (const [el, { column, at, text, width, height }] of anchors.current) {
      const [x, y] = at === 'top' ? scene.topOf(column) : scene.footOf(column);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (!text) continue;
      // The text stays on the canvas where its column stands close to the edge.
      const half = width / 2 + 8;
      text.style.marginLeft = `${(clamp(x, half, Math.max(half, clientWidth - half)) - x).toFixed(1)}px`;
      text.style.marginBottom = `${Math.min(0, y - height - 78).toFixed(1)}px`;
    }
  };
  /** Ties an element to a column; its [data-text] is measured once per render. */
  const anchor = (column: number, at: 'top' | 'foot') => (el: HTMLElement | null) => {
    if (!el) return;
    const text = el.querySelector<HTMLElement>('[data-text]');
    anchors.current.set(el, { column, at, text, width: text?.offsetWidth ?? 0, height: text?.offsetHeight ?? 0 });
    return () => {
      anchors.current.delete(el);
    };
  };
  useLayoutEffect(() => {
    if (!scene) return;
    scene.onDraw = () => {
      place();
      if (!shown) setShown(true);
      if (scene.isTurned !== turned) setTurned(scene.isTurned);
    };
    place();
  });

  // ---------------------------------------------------------------- pointer and keyboard
  const press = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null);
  const pointed = useRef(0);
  const at = (e: PointerEvent): [number, number] => {
    const r = box.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const pick = (x: number, y: number, reach: number) => {
    const i = scene && columns ? scene.pick(x, y, reach) : -1;
    return columns && i < columns.cells ? i : -1;
  };
  const point = (index: number) => {
    setHover(index);
    scene?.setHover(index);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!scene || e.button !== 0 || (e.target as Element).closest('a, button')) return;
    press.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!scene) return;
    const p = press.current;
    if (p && p.id === e.pointerId) {
      const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
      if (!p.moved && Math.hypot(dx, dy) < 4) return;
      if (!p.moved) {
        p.moved = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        scene.grab();
        setPinned(-1);
        point(-1);
      }
      // A finger moving up or down scrolls the page, so it only turns the model sideways.
      scene.drag(dx, e.pointerType === 'mouse' ? dy : 0);
      p.x = e.clientX;
      p.y = e.clientY;
      return;
    }
    if (e.pointerType !== 'mouse' || pinned >= 0) return;
    const [x, y] = at(e);
    cancelAnimationFrame(pointed.current);
    pointed.current = requestAnimationFrame(() => point(pick(x, y, 5)));
  };
  const onPointerUp = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!scene || !p || p.id !== e.pointerId) return;
    if (p.moved) return scene.release();
    // A click takes the column that is lit up under the mouse; a finger is less precise.
    const index = e.pointerType === 'mouse' ? hover : pick(...at(e), 18);
    setPinned(index === pinned ? -1 : index);
    point(index === pinned ? -1 : index);
  };
  const onPointerLeave = () => {
    cancelAnimationFrame(pointed.current);
    if (!press.current && pinned < 0) point(-1);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!scene || e.target !== e.currentTarget) return;
    const move: Record<string, [number, number]> = { ArrowLeft: [42, 0], ArrowRight: [-42, 0], ArrowUp: [0, 34], ArrowDown: [0, -34] };
    if (move[e.key]) {
      e.preventDefault();
      scene.drag(...move[e.key]);
    } else if (e.key === 'Escape') {
      setPinned(-1);
      point(-1);
      scene.resetTurn();
    }
  };
  useEffect(() => () => cancelAnimationFrame(pointed.current), []);

  const nameOf = (i: number) => density?.places[density.cells[i][2]] ?? '';
  const active = pinned >= 0 ? pinned : hover;
  const cell = density && active >= 0 ? density.cells[active] : null;
  const ready = shown && Boolean(shownValues);

  return (
    <div
      ref={box}
      role="group"
      tabIndex={0}
      aria-label={`3D map of the Philippines: ${unit} in every area. The arrow keys turn it, Escape turns it back.`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => {
        if (press.current?.moved) scene?.release();
        if (press.current?.id === e.pointerId) press.current = null;
      }}
      onPointerLeave={onPointerLeave}
      onKeyDown={onKeyDown}
      className={clsx(
        'gb-relief absolute touch-pan-y select-none overflow-hidden outline-none',
        hover >= 0 ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
        dark && 'gb-relief-night',
        className,
      )}
      data-shown={shown || undefined}
      data-failed={failed || undefined}
    >
      {ready && shownValues && columns ? (
        <>
          <div aria-hidden className="gb-relief-names pointer-events-none absolute inset-0">
            {shownValues.top.slice(0, labels).map((i) =>
              i === active ? null : (
                <div key={i} ref={anchor(i, 'top')} className="absolute left-0 top-0">
                  <span className="absolute -top-4 left-0 h-4 w-px bg-current opacity-60" />
                  <p data-text className="gb-relief-name absolute bottom-4 left-0 -translate-x-1/2 whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] font-semibold leading-none sm:text-xs sm:leading-none">
                    {landmark(nameOf(i))}
                  </p>
                </div>
              ),
            )}
            {showKey
              ? shownValues.key.map((value, i) => (
                  <span key={`${side}${i}`} ref={anchor(keyColumn(columns.cells, side, i), 'top')} className="tabular absolute left-0 top-0 text-[11px] font-semibold leading-none">
                    <span className="absolute bottom-1 left-0 -translate-x-1/2">{formatCompact(value)}</span>
                  </span>
                ))
              : null}
            {showKey ? (
              <p ref={anchor(keyColumn(columns.cells, side, Math.min(1, shownValues.key.length - 1)), 'foot')} className="absolute left-0 top-0 text-[10px] leading-tight opacity-75 sm:text-[11px] sm:leading-tight">
                <span className="absolute left-0 top-2.5 -translate-x-1/2 whitespace-nowrap text-center">
                  {unit}
                  <br />
                  in a 12 km cell
                </span>
              </p>
            ) : null}
          </div>

          {cell ? (
            <div ref={anchor(active, 'top')} className={clsx('absolute left-0 top-0 z-10', pinned < 0 && 'pointer-events-none')}>
              <div data-text className="absolute bottom-3 left-0 w-max max-w-60 -translate-x-1/2 rounded-xl bg-brand-950 px-3.5 py-2.5 text-left text-white shadow-lift ring-1 ring-white/15">
                <p className="text-sm font-semibold leading-snug">{nameOf(active)}</p>
                <p className="tabular mt-0.5 text-xs leading-relaxed text-white/75">
                  {metric === 'residents' ? null : (
                    <>
                      <span className="font-semibold text-sun-300">{formatNumber(shownValues.values[active])}</span> {unit}
                      <br />
                    </>
                  )}
                  <span className={clsx(metric === 'residents' && 'font-semibold text-sun-300')}>{formatNumber(cell[3])}</span> residents
                  <br />
                  <span className="text-white/55">in this cell of 12 km</span>
                </p>
                {pinned >= 0 && density?.placeCodes?.[cell[2]!] ? (
                  <Link href={`/explore?area=${density.placeCodes[cell[2]!]}`} className="mt-1.5 inline-block text-xs font-semibold text-sun-300 underline-offset-4 hover:underline">
                    Open on the map →
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}

          <ul className="sr-only">
            {shownValues.top.map((i) => (
              <li key={i}>
                {nameOf(i)}: {formatNumber(shownValues.values[i])} {unit} in a cell of 12 km
              </li>
            ))}
          </ul>

          {turned ? (
            <button
              type="button"
              onClick={() => scene?.resetTurn()}
              className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 rounded-full bg-brand-950/85 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/15 animate-fade-in hover:bg-brand-950"
            >
              <Rotate3d className="size-3.5" aria-hidden />
              Turn back
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

