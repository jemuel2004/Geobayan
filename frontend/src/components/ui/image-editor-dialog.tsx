'use client';

import clsx from 'clsx';
import { Check, Minus, Plus, RotateCw, Sparkles, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { errorMessage } from '@/lib/api';
import {
  AVATAR_HD,
  AVATAR_MAX,
  AVATAR_RECOMMENDED,
  decodeImage,
  LOGO_MAX,
  outputSize,
  PHOTO_MAX,
  PHOTO_MIN,
  renderAvatar,
  renderLogo,
  renderPhoto,
  rotatedSize,
  type CropRect,
  type DecodedImage,
  type PreparedImage,
  type Rotation,
} from '@/lib/image';
import { Button } from './button';
import { Dialog } from './dialog';
import { Alert, LoadingBlock } from './feedback';

export type EditorMode = 'avatar' | 'logo' | 'photo';

const ASPECTS = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '1:1', label: 'Square', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '3:1', label: 'Wide', ratio: 3 },
] as const;
type AspectId = (typeof ASPECTS)[number]['id'];
/** Facility photos: shapes that suit a photo of a building (the details card shows 16:10). */
const PHOTO_ASPECTS: AspectId[] = ['4:3', '16:9', 'original'];
const defaultAspect = (mode: EditorMode): AspectId => (mode === 'avatar' ? '1:1' : mode === 'photo' ? '4:3' : 'original');

const MAX_ZOOM = 5;
const PAD = 28; // dimmed margin around the crop frame
const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
const clampZoom = (z: number) => clamp(z, 1, MAX_ZOOM);

/** Transparent areas show as a light checkerboard (logos). */
export const CHECKER: CSSProperties = {
  backgroundColor: '#fafaf9',
  backgroundImage: 'conic-gradient(#e7e5df 25%, transparent 0 50%, #e7e5df 0 75%, transparent 0)',
  backgroundSize: '16px 16px',
};

/** Renders the current crop at a given size (live previews), straight from the source image. */
function CropPreview({
  image,
  rotation,
  crop,
  width,
  height,
  className,
}: {
  image: DecodedImage;
  rotation: Rotation;
  crop: CropRect;
  width: number;
  height: number;
  className?: string;
}) {
  const s = width / crop.w;
  const size = rotatedSize(image, rotation);
  const dx = (size.w / 2 - (crop.x + crop.w / 2)) * s;
  const dy = (size.h / 2 - (crop.y + crop.h / 2)) * s;
  return (
    <span className={clsx('relative block shrink-0 overflow-hidden', className)} style={{ width, height }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
      <img
        src={image.url}
        alt=""
        draggable={false}
        className="absolute left-1/2 top-1/2 max-w-none select-none"
        style={{ width: image.width * s, height: image.height * s, transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) rotate(${rotation}deg)` }}
      />
    </span>
  );
}

/**
 * Instagram-style editor for profile photos (round, square crop), logos (free aspect, transparency kept)
 * and facility photos (4:3, 16:9 or original). Nothing is uploaded until Save.
 */
export function ImageEditorDialog({
  file,
  mode,
  onCancel,
  onSave,
  siteName = 'GeoBayan',
  showName = true,
}: {
  file: File | null;
  mode: EditorMode;
  onCancel: () => void;
  onSave: (result: PreparedImage) => Promise<void>;
  /** Logo previews: the name shown next to the logo. */
  siteName?: string;
  showName?: boolean;
}) {
  const avatar = mode === 'avatar';
  const photo = mode === 'photo';
  // The decoded image belongs to one file; a stale one (released URL) is never rendered.
  const [decoded, setDecoded] = useState<{ file: File; image: DecodedImage } | null>(null);
  const image = decoded && decoded.file === file ? decoded.image : null;
  const [error, setError] = useState<string | null>(null);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [aspect, setAspect] = useState<AspectId>(defaultAspect(mode));
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [wrapWidth, setWrapWidth] = useState(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ c: { x: number; y: number }; zoom: number; mid: { x: number; y: number }; dist: number } | null>(null);
  const idle = useRef<number | undefined>(undefined);

  // Decode the chosen file; start fresh for every file.
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let result: DecodedImage | null = null;
    setError(null);
    setRotation(0);
    setAspect(defaultAspect(mode));
    setZoom(1);
    setCenter(null);
    decodeImage(file, { allowSvg: mode === 'logo' })
      .then((img) => {
        result = img;
        if (cancelled) img.release();
        else setDecoded({ file, image: img });
      })
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
      setDecoded(null);
      result?.release();
    };
  }, [file, mode]);

  // The stage follows the dialog width (phones get a smaller stage).
  useEffect(() => {
    if (!wrap) return;
    const observer = new ResizeObserver(([entry]) => setWrapWidth(entry?.contentRect.width ?? 0));
    observer.observe(wrap);
    setWrapWidth(wrap.clientWidth);
    return () => observer.disconnect();
  }, [wrap]);

  // ---- geometry (all crop math is in pixels of the rotated source) --------
  const size = image ? rotatedSize(image, rotation) : { w: 1, h: 1 };
  const ratio = avatar ? 1 : (ASPECTS.find((a) => a.id === aspect)?.ratio ?? size.w / size.h);
  const stageW = Math.max(240, Math.min(avatar ? 380 : 470, wrapWidth || 380));
  const stageH = avatar ? stageW : Math.round(stageW * 0.68);
  const frameW = Math.min(stageW - PAD * 2, (stageH - PAD * 2) * ratio);
  const frameH = frameW / ratio;
  const base = Math.max(frameW / size.w, frameH / size.h); // zoom 1 = the frame is just covered
  const scale = base * zoom;

  const clampCenter = (c: { x: number; y: number }, z = zoom) => {
    const w = frameW / (base * z);
    const h = frameH / (base * z);
    return { x: clamp(c.x, w / 2, size.w - w / 2), y: clamp(c.y, h / 2, size.h - h / 2) };
  };
  const c = clampCenter(center ?? { x: size.w / 2, y: size.h / 2 });
  const crop: CropRect = { x: c.x - frameW / scale / 2, y: c.y - frameH / scale / 2, w: frameW / scale, h: frameH / scale };
  const out = image ? outputSize(image, crop, avatar ? AVATAR_MAX : photo ? PHOTO_MAX : LOGO_MAX, avatar ? 64 : 1) : { width: 0, height: 0 };
  const tooSmall = photo && Math.min(out.width, out.height) < PHOTO_MIN;

  // ---- interaction ---------------------------------------------------------
  /** Shows the rule-of-thirds grid while the user adjusts, then fades it. */
  const pulse = () => {
    setInteracting(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => {
      if (!pointers.current.size) setInteracting(false);
    }, 700);
  };
  const pulseRef = useRef(pulse);
  pulseRef.current = pulse;

  // Wheel zoom (a native listener: React's wheel events cannot prevent page scrolling).
  useEffect(() => {
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => clampZoom(z * Math.exp(-e.deltaY * 0.0015)));
      pulseRef.current();
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [stage]);

  useEffect(() => () => window.clearTimeout(idle.current), []);

  const startGesture = () => {
    const pts = [...pointers.current.values()];
    if (!pts.length) {
      gesture.current = null;
      return;
    }
    const [a, b] = pts;
    gesture.current = {
      c,
      zoom,
      mid: b ? { x: (a!.x + b.x) / 2, y: (a!.y + b.y) / 2 } : a!,
      dist: b ? Math.hypot(a!.x - b.x, a!.y - b.y) : 0,
    };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setInteracting(true);
    startGesture();
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    const [a, b] = [...pointers.current.values()];
    if (b && g.dist > 0) {
      // Pinch: zoom by finger distance, pan with the midpoint.
      const z = clampZoom(g.zoom * (Math.hypot(a!.x - b.x, a!.y - b.y) / g.dist));
      const s = base * z;
      const mid = { x: (a!.x + b.x) / 2, y: (a!.y + b.y) / 2 };
      setZoom(z);
      setCenter(clampCenter({ x: g.c.x - (mid.x - g.mid.x) / s, y: g.c.y - (mid.y - g.mid.y) / s }, z));
    } else if (a) {
      setCenter(clampCenter({ x: g.c.x - (a.x - g.mid.x) / scale, y: g.c.y - (a.y - g.mid.y) / scale }));
    }
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    startGesture();
    if (!pointers.current.size) pulse();
  };

  const zoomTo = (z: number) => {
    const next = clampZoom(z);
    setZoom(next);
    setCenter(clampCenter(c, next));
    pulse();
  };
  const rotate = () => {
    setRotation((r) => ((r + 90) % 360) as Rotation);
    setZoom(1);
    setCenter(null);
    pulse();
  };
  const reset = () => {
    setRotation(0);
    setAspect(defaultAspect(mode));
    setZoom(1);
    setCenter(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = (e.shiftKey ? 40 : 10) / scale;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      setCenter(clampCenter({ x: c.x + move[0], y: c.y + move[1] }));
      pulse();
    } else if (e.key === '+' || e.key === '=') zoomTo(zoom * 1.1);
    else if (e.key === '-') zoomTo(zoom / 1.1);
    else if (e.key.toLowerCase() === 'r') rotate();
  };

  const save = async () => {
    if (!image) return;
    setBusy(true);
    setError(null);
    try {
      const render = avatar ? renderAvatar : photo ? renderPhoto : renderLogo;
      await onSave(await render(image, rotation, crop));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // ---- quality note --------------------------------------------------------
  const longest = Math.max(out.width, out.height);
  const quality = avatar
    ? out.width >= AVATAR_HD
      ? { ok: true, text: 'HD' }
      : out.width >= AVATAR_RECOMMENDED
        ? { ok: true, text: 'Good quality' }
        : { ok: false, text: 'Low resolution: zoom out or use a larger photo' }
    : photo
      ? tooSmall
        ? { ok: false, text: `Too small: each side needs at least ${PHOTO_MIN} px. Zoom out or use a larger photo` }
        : longest >= 1200
          ? { ok: true, text: 'HD' }
          : longest >= 800
            ? { ok: true, text: 'Good quality' }
            : { ok: false, text: 'Low resolution: may look soft' }
      : longest >= 512
        ? { ok: true, text: 'Sharp, lossless PNG' }
        : { ok: false, text: 'Small: may look soft. Use a larger image or an SVG' };

  // Logo previews: 28 px tall like the header, at most 150 px wide.
  const cropRatio = crop.w / crop.h;
  const pvW = Math.min(150, 28 * cropRatio);
  const pvH = pvW / cropRatio;
  const ox = (size.w / 2 - c.x) * scale;
  const oy = (size.h / 2 - c.y) * scale;

  return (
    <Dialog
      open={file !== null}
      onClose={onCancel}
      title={avatar ? 'Edit profile photo' : photo ? 'Edit facility photo' : 'Edit logo'}
      description={avatar || photo ? 'Drag to reposition. Zoom with the slider, mouse wheel or a pinch.' : 'Crop and position your logo. Transparent areas stay transparent.'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!image || tooSmall} icon={<Check className="size-4" />}>
            {avatar || photo ? 'Save photo' : 'Save logo'}
          </Button>
        </>
      }
    >
      {error ? <Alert tone="danger" className="mb-4">{error}</Alert> : null}
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_228px]">
        <div ref={setWrap} className="min-w-0">
          {image ? (
            <div
              ref={setStage}
              role="application"
              aria-label="Crop area. Drag to move, scroll or pinch to zoom. Arrow keys move, plus and minus zoom, R rotates."
              tabIndex={0}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onKeyDown={onKeyDown}
              className={clsx(
                'relative mx-auto cursor-grab touch-none select-none overflow-hidden rounded-2xl outline-none ring-brand-300 focus-visible:ring-4 active:cursor-grabbing',
                (avatar || photo) && 'bg-[#0d1517]',
              )}
              style={{ width: stageW, height: stageH, ...(avatar || photo ? {} : CHECKER) }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
              <img
                src={image.url}
                alt=""
                draggable={false}
                className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                style={{
                  width: image.width * scale,
                  height: image.height * scale,
                  transform: `translate(-50%, -50%) translate(${ox}px, ${oy}px) rotate(${rotation}deg)`,
                }}
              />
              {/* Crop frame: everything outside is dimmed */}
              <div
                aria-hidden
                className="pointer-events-none absolute left-1/2 top-1/2"
                style={{
                  width: frameW,
                  height: frameH,
                  transform: 'translate(-50%, -50%)',
                  borderRadius: avatar ? 9999 : 3,
                  boxShadow: '0 0 0 9999px rgba(8, 14, 16, 0.62)',
                }}
              >
                <div className="absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/90" />
                <div className={clsx('absolute inset-0 overflow-hidden rounded-[inherit] transition-opacity duration-300', interacting ? 'opacity-100' : 'opacity-0')}>
                  <span className="absolute inset-y-0 left-1/3 w-px bg-white/55" />
                  <span className="absolute inset-y-0 left-2/3 w-px bg-white/55" />
                  <span className="absolute inset-x-0 top-1/3 h-px bg-white/55" />
                  <span className="absolute inset-x-0 top-2/3 h-px bg-white/55" />
                </div>
                {!avatar ? (
                  <>
                    <span className="absolute -left-[3px] -top-[3px] size-4 border-l-[3px] border-t-[3px] border-white" />
                    <span className="absolute -right-[3px] -top-[3px] size-4 border-r-[3px] border-t-[3px] border-white" />
                    <span className="absolute -bottom-[3px] -left-[3px] size-4 border-b-[3px] border-l-[3px] border-white" />
                    <span className="absolute -bottom-[3px] -right-[3px] size-4 border-b-[3px] border-r-[3px] border-white" />
                  </>
                ) : null}
              </div>
            </div>
          ) : !error ? (
            <LoadingBlock label="Opening image…" className="min-h-72 rounded-2xl bg-sand-50" />
          ) : null}
        </div>

        {image ? (
          <div className="space-y-5">
            {!avatar ? (
              <div>
                <p className="text-[13px] font-semibold text-stone-700">Aspect ratio</p>
                <div role="radiogroup" aria-label="Aspect ratio" className="mt-2 flex flex-wrap gap-1.5">
                  {(photo ? ASPECTS.filter((a) => PHOTO_ASPECTS.includes(a.id)) : ASPECTS).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={aspect === a.id}
                      onClick={() => {
                        setAspect(a.id);
                        setZoom(1);
                        setCenter(null);
                      }}
                      className={clsx(
                        'rounded-full px-3 py-1 text-xs font-semibold ring-1 transition',
                        aspect === a.id ? 'bg-ink text-white ring-ink' : 'bg-white text-stone-600 ring-stone-200 hover:ring-stone-300',
                      )}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <div className="flex items-baseline justify-between">
                <p className="text-[13px] font-semibold text-stone-700">Zoom</p>
                <span className="tabular text-xs text-stone-500">{Math.round(zoom * 100)}%</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <button type="button" className="rounded-lg p-1.5 text-stone-500 hover:bg-sand-100" onClick={() => zoomTo(zoom / 1.2)} aria-label="Zoom out">
                  <Minus className="size-4" />
                </button>
                <input
                  type="range"
                  min={1}
                  max={MAX_ZOOM}
                  step={0.01}
                  value={zoom}
                  onChange={(e) => zoomTo(Number(e.target.value))}
                  aria-label="Zoom"
                  className="w-full accent-brand-600"
                />
                <button type="button" className="rounded-lg p-1.5 text-stone-500 hover:bg-sand-100" onClick={() => zoomTo(zoom * 1.2)} aria-label="Zoom in">
                  <Plus className="size-4" />
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <Button size="sm" variant="secondary" icon={<RotateCw className="size-3.5" />} onClick={rotate}>
                Rotate
              </Button>
              <Button size="sm" variant="ghost" icon={<Undo2 className="size-3.5" />} onClick={reset}>
                Reset
              </Button>
            </div>

            <div>
              <p className="text-[13px] font-semibold text-stone-700">Preview</p>
              {avatar ? (
                <div className="mt-2.5 flex items-end gap-3">
                  {[88, 48, 32].map((s) => (
                    <CropPreview key={s} image={image} rotation={rotation} crop={crop} width={s} height={s} className="rounded-full ring-2 ring-white shadow-soft" />
                  ))}
                </div>
              ) : photo ? (
                <div className="mt-2.5 overflow-hidden rounded-xl bg-[#0d1517] ring-1 ring-stone-200">
                  {/* As in the facility details card: 16:10, the photo fills it */}
                  <CropPreview image={image} rotation={rotation} crop={crop} width={228} height={228 / Math.max(cropRatio, 1.6)} className="mx-auto" />
                </div>
              ) : (
                <div className="mt-2.5 space-y-2">
                  <div className="flex h-11 items-center gap-2 overflow-hidden rounded-xl bg-white px-3 ring-1 ring-stone-200">
                    <CropPreview image={image} rotation={rotation} crop={crop} width={pvW} height={pvH} />
                    {showName ? <span className="truncate font-display text-sm font-bold text-ink">{siteName}</span> : null}
                  </div>
                  <div className="flex h-11 items-center gap-2 overflow-hidden rounded-xl bg-brand-950 px-3">
                    <span className="inline-flex rounded-md bg-white px-1 py-0.5">
                      <CropPreview image={image} rotation={rotation} crop={crop} width={pvW * 0.86} height={pvH * 0.86} />
                    </span>
                    {showName ? <span className="truncate font-display text-sm font-bold text-white">{siteName}</span> : null}
                  </div>
                </div>
              )}
            </div>

            <p
              data-testid="crop-quality"
              aria-live="polite"
              className={clsx('flex items-start gap-2 text-xs', quality.ok ? 'text-leaf-700' : 'text-sun-700')}
            >
              {quality.ok ? <Sparkles className="mt-px size-3.5 shrink-0" aria-hidden /> : <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />}
              <span>
                <span className="font-semibold">
                  {out.width} × {out.height} px
                </span>{' '}
                · {quality.text}
              </span>
            </p>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
