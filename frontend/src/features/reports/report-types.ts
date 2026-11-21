import type { ReportListItem } from '@/lib/types';

export type ReportType = ReportListItem['reportType'];

export const REPORT_TYPES: { value: ReportType; label: string; description: string; needsArea: boolean; needsCategory: boolean }[] = [
  {
    value: 'area_profile',
    label: 'Area profile',
    description: 'Population, facility inventory vs planning thresholds, sub-area comparison and the most underserved barangays.',
    needsArea: true,
    needsCategory: false,
  },
  {
    value: 'accessibility',
    label: 'Accessibility / coverage',
    description: 'Distance to the nearest facility of one category for every barangay, and population within the service radius.',
    needsArea: true,
    needsCategory: true,
  },
  {
    value: 'gap_analysis',
    label: 'Underserved barangays',
    description: 'Underserved Index ranking of all barangays in the area, using the essential categories.',
    needsArea: true,
    needsCategory: false,
  },
  {
    value: 'dataset_inventory',
    label: 'Dataset inventory',
    description: 'Record counts, sources and licenses of all datasets, checked against the data acquisition target (e.g. 100,000 records).',
    needsArea: false,
    needsCategory: false,
  },
];

export const REPORT_LABEL = Object.fromEntries(REPORT_TYPES.map((t) => [t.value, t.label])) as Record<ReportType, string>;
