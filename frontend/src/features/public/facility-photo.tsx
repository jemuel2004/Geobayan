'use client';

import clsx from 'clsx';
import { Camera, ExternalLink, Trash2 } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import useSWR from 'swr';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ImageEditorDialog } from '@/components/ui/image-editor-dialog';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { fetchCommonsPhoto, photoRef } from '@/lib/commons';
import { mediaUrl } from '@/lib/config';
import { formatDate } from '@/lib/format';
import { AVATAR_ACCEPT, fileFromBlob, type PreparedImage } from '@/lib/image';
import type { FacilityDetail } from '@/lib/types';

// Satellite close-up: Esri World Imagery (the same imagery as the Satellite basemap; no key, attribution required).
const IMAGERY = (z: number, x: number, y: number) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const IMAGERY_CREDIT = 'Imagery © Esri, Maxar, Earthstar Geographics';
const ZOOM = 18; // about 0.6 m per pixel: a school compound fills the frame
const FRAME = { w: 480, h: 300 }; // 16:10, in tile pixels

/** The imagery tiles around a point, placed so the point is in the middle of a 16:10 frame. */
function SatelliteView({ lat, lon, label }: { lat: number; lon: number; label: string }) {
  const world = 256 * 2 ** ZOOM;
  const px = ((lon + 180) / 360) * world;
  const rad = (lat * Math.PI) / 180;
  const py = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * world;
  const left = px - FRAME.w / 2;
  const top = py - FRAME.h / 2;
  const tiles: { key: string; src: string; x: number; y: number }[] = [];
  for (let tx = Math.floor(left / 256); tx * 256 < left + FRAME.w; tx += 1) {
    for (let ty = Math.floor(top / 256); ty * 256 < top + FRAME.h; ty += 1) {
      tiles.push({ key: `${tx}/${ty}`, src: IMAGERY(ZOOM, tx, ty), x: tx * 256 - left, y: ty * 256 - top });
    }
  }
  return (
    <div className="absolute inset-0" role="img" aria-label={label}>
      {tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element -- map tiles from the imagery service
        <img
          key={t.key}
          src={t.src}
          alt=""
          draggable={false}
          className="absolute max-w-none select-none"
          // 257: a pixel of overlap hides hairline seams between tiles
          style={{ left: `${(t.x / FRAME.w) * 100}%`, top: `${(t.y / FRAME.h) * 100}%`, width: `${(257 / FRAME.w) * 100}%`, height: `${(257 / FRAME.h) * 100}%` }}
        />
      ))}
      <span aria-hidden className="absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-coral-400/40" />
      <span aria-hidden className="absolute left-1/2 top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-coral-500 shadow-md ring-[3px] ring-surface" />
    </div>
  );
}

/**
 * A real picture of the facility: the photo uploaded by LGU staff, else a photo linked from OpenStreetMap
 * (Wikimedia Commons), else a satellite close-up of the exact location. Planners can add or change the photo.
 */
export function FacilityPhoto({ facility, editable, onChange }: { facility: FacilityDetail; editable: boolean; onChange: (f: FacilityDetail) => void }) {
  const { notify } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [view, setView] = useState<'photo' | 'satellite'>('photo');
  const [broken, setBroken] = useState<string | null>(null); // a photo URL that failed to load
  const [loaded, setLoaded] = useState<string | null>(null);

  const ref = facility.photoId ? null : photoRef(facility.attributes);
  const commons = useSWR(ref ? ['commons-photo', 'file' in ref ? ref.file : ref.wikidata] : null, () => fetchCommonsPhoto(ref!), {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
    dedupingInterval: 60 * 60 * 1000,
  });

  const name = facility.name ?? facility.categoryName;
  const candidate = facility.photoId
    ? { url: mediaUrl(facility.photoId), credit: <>Photo added by the LGU{facility.photoAddedAt ? ` · ${formatDate(facility.photoAddedAt)}` : ''}</> }
    : commons.data
      ? {
          url: commons.data.url,
          credit: (
            <a href={commons.data.pageUrl} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 hover:text-stone-700 hover:underline">
              <span className="truncate">
                Photo{commons.data.author ? `: ${commons.data.author}` : ''}
                {commons.data.license ? ` · ${commons.data.license}` : ''} · Wikimedia Commons
              </span>
              <ExternalLink className="size-3 shrink-0" aria-hidden />
            </a>
          ),
        }
      : null;
  const photo = candidate && candidate.url !== broken ? candidate : null;
  const looking = Boolean(ref) && commons.isLoading;
  const showPhoto = Boolean(photo) && view === 'photo';

  const upload = async ({ blob }: PreparedImage) => {
    const form = new FormData();
    form.append('file', fileFromBlob(blob, `facility-${facility.id}`));
    const r = await api<{ data: FacilityDetail }>(`/facilities/${facility.id}/photo`, { method: 'PUT', form });
    setFile(null);
    setView('photo');
    onChange(r.data);
    notify('Photo saved');
  };

  const remove = async () => {
    try {
      const r = await api<{ data: FacilityDetail }>(`/facilities/${facility.id}/photo`, { method: 'DELETE' });
      onChange(r.data);
      notify('Photo removed');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (editable && dropped) setFile(dropped);
  };

  return (
    <div>
      <div
        className={clsx('relative aspect-[16/10] overflow-hidden bg-[#1d2a2c]', dragging && 'ring-4 ring-inset ring-brand-300')}
        onDragOver={(e) => {
          if (!editable) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        {looking ? (
          <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-stone-200 to-stone-300" aria-label="Looking for a photo" role="img" />
        ) : showPhoto && photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- uploaded or Wikimedia photo
          <img
            src={photo.url}
            alt={`Photo of ${name}`}
            className={clsx('absolute inset-0 size-full object-cover transition-opacity duration-500', loaded === photo.url ? 'opacity-100' : 'opacity-0')}
            onLoad={() => setLoaded(photo.url)}
            onError={() => setBroken(photo.url)}
          />
        ) : (
          <SatelliteView lat={Number(facility.lat)} lon={Number(facility.lon)} label={`Satellite view of the location of ${name}`} />
        )}

        {photo && !looking ? (
          <div role="group" aria-label="View" className="absolute bottom-2 left-2 flex rounded-full bg-black/50 p-0.5 text-[11px] font-semibold backdrop-blur-sm">
            {(['photo', 'satellite'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={clsx('rounded-full px-2.5 py-1 transition', view === v ? 'bg-white text-brand-950' : 'text-white/85 hover:text-white')}
              >
                {v === 'photo' ? 'Photo' : 'Satellite'}
              </button>
            ))}
          </div>
        ) : null}

        {editable ? (
          <div className="absolute right-2 top-2 flex gap-1.5">
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-2.5 py-1 text-xs font-semibold text-ink shadow-sm transition hover:bg-surface"
            >
              <Camera className="size-3.5" aria-hidden />
              {facility.photoId ? 'Change photo' : 'Add photo'}
            </button>
            {facility.photoId ? (
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                aria-label="Remove photo"
                className="rounded-full bg-surface/95 p-1.5 text-stone-600 shadow-sm transition hover:bg-surface hover:text-coral-700"
              >
                <Trash2 className="size-3.5" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="flex min-w-0 items-center gap-1 px-4 pt-2 text-[11px] leading-snug text-stone-500">
        {looking ? 'Looking for a photo…' : showPhoto && photo ? photo.credit : <>Satellite view · {IMAGERY_CREDIT}</>}
      </p>

      {editable ? (
        <>
          <input
            ref={input}
            type="file"
            accept={AVATAR_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = '';
              if (chosen) setFile(chosen);
            }}
          />
          <ImageEditorDialog file={file} mode="photo" onCancel={() => setFile(null)} onSave={upload} />
          <ConfirmDialog
            open={confirmRemove}
            onClose={() => setConfirmRemove(false)}
            danger
            title="Remove this photo?"
            confirmLabel="Remove photo"
            message={<p>The facility will show a photo from OpenStreetMap or the satellite view instead. You can add a new photo at any time.</p>}
            onConfirm={remove}
          />
        </>
      ) : null}
    </div>
  );
}
