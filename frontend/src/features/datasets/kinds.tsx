import { Map as MapIcon, MapPinned, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import type { Accent } from '@/components/ui/icon-tile';
import type { Dataset, DatasetKind } from '@/lib/types';

/** Load order: facilities and population are matched to the boundaries, so those come first. */
export const KIND_ORDER: DatasetKind[] = ['boundaries', 'population', 'facilities'];

export interface KindInfo {
  title: string;
  /** One line: what the file holds. */
  summary: string;
  /** Why it is needed (setup guide). */
  why: string;
  formats: string;
  sourcePlaceholder: string;
  icon: ReactNode;
  accent: Accent;
}

export const KIND_INFO: Record<DatasetKind, KindInfo> = {
  boundaries: {
    title: 'Boundaries',
    summary: 'Barangay, city and province shapes with PSGC codes',
    why: 'Barangay, city and province shapes. Load these first: everything else is matched to them.',
    formats: 'GeoJSON',
    sourcePlaceholder: 'e.g. PSA / NAMRIA via OCHA HDX',
    icon: <MapIcon />,
    accent: 'ocean',
  },
  population: {
    title: 'Population',
    summary: 'Census population per barangay, by PSGC code',
    why: 'Census population per barangay, needed to find who is underserved.',
    formats: 'CSV',
    sourcePlaceholder: 'e.g. PSA 2020 Census of Population',
    icon: <Users />,
    accent: 'sun',
  },
  facilities: {
    title: 'Facilities',
    summary: 'Health centers, schools, evacuation centers and other services',
    why: 'Health centers, schools, evacuation centers and the other services people need.',
    formats: 'CSV or GeoJSON',
    sourcePlaceholder: 'e.g. LGU survey 2026, DOH, DepEd',
    icon: <MapPinned />,
    accent: 'coral',
  },
};

/** Records per kind, counting only datasets that hold data. */
export function recordsByKind(datasets: Dataset[]): Record<DatasetKind, number> {
  const out: Record<DatasetKind, number> = { boundaries: 0, population: 0, facilities: 0 };
  for (const d of datasets) out[d.kind] += d.recordCount;
  return out;
}

export function DatasetStatusBadge({ status }: { status: Dataset['status'] }) {
  const map = {
    draft: { tone: 'neutral', label: 'Empty' },
    importing: { tone: 'brand', label: 'Importing…' },
    ready: { tone: 'success', label: 'Ready' },
    error: { tone: 'danger', label: 'Import failed' },
  } as const;
  return <Badge tone={map[status].tone}>{map[status].label}</Badge>;
}
