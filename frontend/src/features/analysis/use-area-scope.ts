'use client';

import { useApi } from '@/lib/api';
import type { AreaDetail, Level } from '@/lib/types';

export const NEXT_LEVEL: Record<Level, Level | null> = {
  region: 'province',
  province: 'municipality',
  municipality: 'barangay',
  barangay: null,
};

/** Resolves the selected parent area and the level of its sub-areas. */
export function useAreaScope(areaCode: string) {
  const { data } = useApi<{ data: AreaDetail }>(areaCode ? `/boundaries/${areaCode}` : null);
  const area = areaCode ? data?.data : undefined;
  const childLevel: Level | null = !areaCode ? 'region' : area ? NEXT_LEVEL[area.level] : null;
  return { area, childLevel, resolving: Boolean(areaCode) && !area };
}
