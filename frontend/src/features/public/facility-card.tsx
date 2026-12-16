'use client';

import clsx from 'clsx';
import { BadgeCheck, ExternalLink, MapPin, Navigation, X } from 'lucide-react';
import { groupIcon } from '@/components/map/groups';
import { FacilityStatusBadge } from '@/components/ui/badge';
import { LoadingBlock } from '@/components/ui/feedback';
import { LoadProblem } from '@/components/ui/load-problem';
import { useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { placeName } from '@/lib/format';
import type { FacilityDetail } from '@/lib/types';
import { FacilityPhoto } from './facility-photo';

/** Facility details with a real picture (photo or satellite view) and provenance (source, license, attribution). */
export function FacilityCard({
  id,
  scope,
  onClose,
  actions,
  bare = false,
}: {
  id: number;
  scope: 'public' | 'admin';
  onClose: () => void;
  actions?: React.ReactNode;
  /** Without a frame of its own, in a panel it fills. */
  bare?: boolean;
}) {
  const { can } = useAuth();
  const { data, error, mutate } = useApi<{ data: FacilityDetail }>(`${scope === 'public' ? '/public' : ''}/facilities/${id}`);
  const f = data?.data;
  return (
    <div className={clsx('animate-fade-in', !bare && 'overflow-hidden rounded-2xl border border-stone-200/80 bg-surface shadow-soft')}>
      <div className={clsx('flex items-start gap-3 pb-3', bare ? 'px-5 pt-3' : 'p-4')}>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-brand-700">
            <span aria-hidden className="shrink-0 [&_svg]:size-4">
              {f ? groupIcon(f.groupCode) : <MapPin />}
            </span>
            <span className="truncate">{f ? f.categoryName : 'Facility'}</span>
          </p>
          <h3 className="mt-1 text-[17px] font-semibold leading-snug text-ink">{f ? f.name ?? 'Unnamed facility' : error ? 'No details' : '…'}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mr-1.5 -mt-1.5 grid size-10 shrink-0 place-items-center rounded-xl text-stone-400 transition hover:bg-sand-100 hover:text-stone-700"
          aria-label="Close details"
        >
          <X className="size-4" />
        </button>
      </div>
      {error ? <LoadProblem error={error} className={clsx('mb-4', bare ? 'mx-5' : 'mx-4')} /> : null}
      {!f && !error ? <LoadingBlock className="min-h-20" /> : null}
      {f ? (
        <FacilityPhoto
          key={f.id}
          facility={f}
          editable={scope === 'admin' && can('planner')}
          onChange={(updated) => void mutate({ data: updated }, { revalidate: false })}
        />
      ) : null}
      {f ? (
        <div className={clsx('space-y-3 pt-3 text-sm', bare ? 'px-5 pb-5' : 'px-4 pb-4')}>
          <div className="flex flex-wrap items-center gap-2">
            <FacilityStatusBadge status={f.status} />
            {f.isVerified ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-leaf-700">
                <BadgeCheck className="size-3.5" aria-hidden /> Verified by LGU
              </span>
            ) : (
              <span className="text-xs text-stone-500">Not yet field-verified</span>
            )}
          </div>
          <p className="flex gap-2 text-stone-700">
            <MapPin className="mt-0.5 size-4 shrink-0 text-stone-400" aria-hidden />
            <span>
              {[f.address, f.barangayName && `Brgy. ${f.barangayName}`, f.municipalityName && placeName(f.municipalityName, 'municipality').name, f.provinceName].filter(Boolean).join(', ') || 'Location not assigned to a barangay'}
            </span>
          </p>
          {f.capacity !== null ? <p className="text-stone-600">Capacity: {f.capacity}</p> : null}
          {/* Google Maps' universal link: opens the app on phones, the website elsewhere (no key needed). */}
          <a
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 text-sm font-semibold text-white transition hover:bg-brand-700"
            href={`https://www.google.com/maps/dir/?api=1&destination=${f.lat}%2C${f.lon}`}
            target="_blank"
            rel="noreferrer"
          >
            <Navigation className="size-4" aria-hidden /> Directions <ExternalLink className="size-3.5 opacity-70" aria-hidden />
          </a>
          <div className="border-t border-sand-100 pt-2.5 text-xs text-stone-500">
            <p>
              Source: {f.datasetSource ?? f.source}
              {f.datasetLicense ? ` · ${f.datasetLicense}` : ''}
            </p>
            {f.datasetAttribution ? <p className="mt-0.5">{f.datasetAttribution}</p> : null}
            <p className="tabular mt-0.5">
              {f.lat}, {f.lon}
            </p>
          </div>
          {actions}
        </div>
      ) : null}
    </div>
  );
}
