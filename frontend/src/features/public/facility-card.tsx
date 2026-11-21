'use client';

import { BadgeCheck, ExternalLink, MapPin, Navigation, X } from 'lucide-react';
import { groupIcon } from '@/components/map/groups';
import { FacilityStatusBadge } from '@/components/ui/badge';
import { LoadingBlock } from '@/components/ui/feedback';
import { IconTile } from '@/components/ui/icon-tile';
import { useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { FacilityDetail } from '@/lib/types';
import { FacilityPhoto } from './facility-photo';

/** Facility details with a real picture (photo or satellite view) and provenance (source, license, attribution). */
export function FacilityCard({ id, scope, onClose, actions }: { id: number; scope: 'public' | 'admin'; onClose: () => void; actions?: React.ReactNode }) {
  const { can } = useAuth();
  const { data, error, mutate } = useApi<{ data: FacilityDetail }>(`${scope === 'public' ? '/public' : ''}/facilities/${id}`);
  const f = data?.data;
  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-soft animate-fade-in">
      <div className="flex items-start gap-3 bg-gradient-to-br from-coral-50 to-white p-4">
        <IconTile icon={f ? groupIcon(f.groupCode) : <MapPin />} accent="coral" solid />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-bold uppercase tracking-wider text-coral-600">{f ? f.categoryName : 'Facility'}</p>
          <h3 className="mt-0.5 font-display text-[17px] font-semibold leading-snug text-ink">{f ? f.name ?? 'Unnamed facility' : '…'}</h3>
        </div>
        <button type="button" onClick={onClose} className="-mr-1 -mt-1 rounded-lg p-1.5 text-stone-400 transition hover:bg-white hover:text-stone-700" aria-label="Close details">
          <X className="size-4" />
        </button>
      </div>
      {error ? <p className="px-4 pb-4 text-sm text-red-700">{error.message}</p> : null}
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
        <div className="space-y-3 px-4 pb-4 pt-3 text-sm">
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
              {[f.address, f.barangayName && `Brgy. ${f.barangayName}`, f.municipalityName, f.provinceName].filter(Boolean).join(', ') || 'Location not assigned to a barangay'}
            </span>
          </p>
          {f.capacity !== null ? <p className="text-stone-600">Capacity: {f.capacity}</p> : null}
          <a
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
            href={`https://www.openstreetmap.org/directions?to=${f.lat}%2C${f.lon}`}
            target="_blank"
            rel="noreferrer"
          >
            <Navigation className="size-4" aria-hidden /> Directions <ExternalLink className="size-3.5 opacity-60" aria-hidden />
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
