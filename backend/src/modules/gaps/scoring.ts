/**
 * Underserved Index (UI) - transparent composite score in [0, 1].
 *
 *   UI = (w_d * D + w_s * S + w_p * P) / (sum of weights of available components)
 *
 *   D  distance component: mean over categories of min(distance / radius, 2) / 2
 *      (0 = facility at the barangay's representative point, 1 = twice the radius
 *      or more, or no facility of that category at all)
 *   S  supply component: mean over categories that define population_per_facility
 *      of 1 - min(A * ppf, 1), where A is the 2SFCA accessibility ratio
 *      (facilities per person reachable within the radius). A * ppf = 1 means
 *      supply meets the planning threshold.
 *   P  population pressure: percent rank of the barangay population within the
 *      analysed area (more people affected = higher priority)
 *
 * Components with no data (e.g. unknown population) are dropped and the
 * remaining weights renormalised, so a missing input never fakes a score.
 */

export interface CategoryAccessInput {
  code: string;
  radiusM: number;
  populationPerFacility: number | null;
  distanceM: number | null; // null = no facility of this category exists
  accessRatio: number | null; // 2SFCA A_i; null/0 = none reachable
}

export interface BarangayInput {
  psgcCode: string;
  name: string;
  municipalityName: string | null;
  population: number | null;
  categories: CategoryAccessInput[];
}

export interface GapWeights {
  distance: number;
  supply: number;
  population: number;
}

export interface GapThresholds {
  high: number;
  moderate: number;
}

export type NeedClass = 'high' | 'moderate' | 'low';

export interface CategoryGapDetail {
  code: string;
  distanceM: number | null;
  radiusM: number;
  distanceScore: number;
  supplyIndex: number | null; // A * ppf (1.0 = meets planning threshold)
  supplyScore: number | null;
  withinRadius: boolean;
}

export interface BarangayGap {
  psgcCode: string;
  name: string;
  municipalityName: string | null;
  population: number | null;
  distanceScore: number;
  supplyScore: number | null;
  populationScore: number | null;
  index: number;
  needClass: NeedClass;
  rank: number;
  categories: CategoryGapDetail[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

export function distanceScore(distanceM: number | null, radiusM: number): number {
  if (distanceM === null || !Number.isFinite(distanceM)) return 1;
  if (radiusM <= 0) return 1;
  return clamp(distanceM / radiusM, 0, 2) / 2;
}

export function supplyIndex(accessRatio: number | null, populationPerFacility: number | null): number | null {
  if (!populationPerFacility) return null;
  return (accessRatio ?? 0) * populationPerFacility;
}

/** Percent rank (0..1) of each value among the non-null values; ties share the lowest rank. */
export function percentRanks(values: (number | null)[]): (number | null)[] {
  const known = values.filter((v): v is number => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  if (known.length === 0) return values.map(() => null);
  if (known.length === 1) return values.map((v) => (v === null ? null : 0.5));
  return values.map((v) => {
    if (v === null || !Number.isFinite(v)) return null;
    let lo = 0;
    let hi = known.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (known[mid]! < v) lo = mid + 1;
      else hi = mid;
    }
    return lo / (known.length - 1);
  });
}

export function classify(index: number, t: GapThresholds): NeedClass {
  if (index >= t.high) return 'high';
  if (index >= t.moderate) return 'moderate';
  return 'low';
}

export function scoreGaps(rows: BarangayInput[], weights: GapWeights, thresholds: GapThresholds): BarangayGap[] {
  const popRanks = percentRanks(rows.map((r) => r.population));

  const scored = rows.map((row, i) => {
    const details: CategoryGapDetail[] = row.categories.map((c) => {
      const sIndex = row.population === null ? null : supplyIndex(c.accessRatio, c.populationPerFacility);
      return {
        code: c.code,
        distanceM: c.distanceM === null ? null : Math.round(c.distanceM),
        radiusM: c.radiusM,
        distanceScore: round(distanceScore(c.distanceM, c.radiusM)),
        supplyIndex: sIndex === null ? null : round(sIndex, 3),
        supplyScore: sIndex === null ? null : round(1 - clamp(sIndex, 0, 1)),
        withinRadius: c.distanceM !== null && c.distanceM <= c.radiusM,
      };
    });

    const d = details.length ? details.reduce((s, c) => s + c.distanceScore, 0) / details.length : null;
    const supplyParts = details.filter((c) => c.supplyScore !== null);
    const s = supplyParts.length ? supplyParts.reduce((acc, c) => acc + c.supplyScore!, 0) / supplyParts.length : null;
    // Population pressure only matters for populated places.
    const p = row.population === null ? null : row.population === 0 ? 0 : popRanks[i]!;

    let weighted = 0;
    let weightSum = 0;
    if (d !== null && weights.distance > 0) {
      weighted += weights.distance * d;
      weightSum += weights.distance;
    }
    if (s !== null && weights.supply > 0) {
      weighted += weights.supply * s;
      weightSum += weights.supply;
    }
    if (p !== null && weights.population > 0) {
      weighted += weights.population * p;
      weightSum += weights.population;
    }
    const index = weightSum > 0 ? weighted / weightSum : 0;

    return {
      psgcCode: row.psgcCode,
      name: row.name,
      municipalityName: row.municipalityName,
      population: row.population,
      distanceScore: round(d ?? 0),
      supplyScore: s === null ? null : round(s),
      populationScore: p === null ? null : round(p),
      index: round(index),
      needClass: classify(index, thresholds),
      rank: 0,
      categories: details,
    } satisfies BarangayGap;
  });

  scored.sort((a, b) => b.index - a.index || (b.population ?? 0) - (a.population ?? 0) || a.name.localeCompare(b.name));
  scored.forEach((r, i) => {
    r.rank = i + 1;
  });
  return scored;
}
