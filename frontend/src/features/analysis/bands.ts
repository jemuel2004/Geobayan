import { NO_FACILITY, ORDINAL } from '@/lib/palette';

/** Distance bands (same keys as the backend). Ordered bins use the ordinal blue ramp. */
export const BANDS = [
  { key: '0-1', label: 'Under 1 km', max: 1000, color: ORDINAL[0] },
  { key: '1-2', label: '1 to 2 km', max: 2000, color: ORDINAL[1] },
  { key: '2-5', label: '2 to 5 km', max: 5000, color: ORDINAL[2] },
  { key: '5-10', label: '5 to 10 km', max: 10000, color: ORDINAL[3] },
  { key: '10+', label: '10 km or more', max: Infinity, color: ORDINAL[4] },
] as const;

export const NONE_BAND = { key: 'none', label: 'No facility found', color: NO_FACILITY } as const;

export function bandOf(distanceM: number | null | undefined) {
  if (distanceM === null || distanceM === undefined) return NONE_BAND;
  return BANDS.find((b) => distanceM < b.max) ?? BANDS[BANDS.length - 1];
}

export function bandColor(key: string): string {
  return BANDS.find((b) => b.key === key)?.color ?? NONE_BAND.color;
}
