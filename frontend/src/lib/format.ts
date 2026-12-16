const LOCALE = 'en-PH';

/** Kept, because making a formatter costs a hundred times more than using it, and tables use it for every cell. */
const byDigits: Intl.NumberFormat[] = [];
let compact: Intl.NumberFormat | undefined;

export function formatNumber(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return (byDigits[digits] ??= new Intl.NumberFormat(LOCALE, { maximumFractionDigits: digits, minimumFractionDigits: 0 })).format(n);
}

/** 1,284 / 12.9K / 4.2M - for stat tiles and axes that reach 10,000. */
export function formatCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (Math.abs(n) < 10000) return formatNumber(n);
  return (compact ??= new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 })).format(n);
}

export function formatPercent(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  return `${(x * 100).toFixed(digits)}%`;
}

/** 850 m / 2.4 km / 13 km, with a no-break space: the unit stays with its number. */
export function formatDistance(m: number | null | undefined): string {
  if (m === null || m === undefined || !Number.isFinite(m)) return '—';
  if (m < 1000) return `${Math.round(m)}\u00a0m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)}\u00a0km`;
}

/** A distance somebody chose, such as a service radius: 500 m / 3 km / 7.5 km. */
export function formatRadius(m: number): string {
  return m < 1000 ? `${Math.round(m)}\u00a0m` : `${formatNumber(m / 1000, 1)}\u00a0km`;
}

export function formatDate(iso: string | null | undefined, withTime = true): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(LOCALE, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(i ? 1 : 0)} ${units[i]}`;
}

export const LEVEL_LABEL: Record<string, string> = {
  region: 'Region',
  province: 'Province',
  municipality: 'City / Municipality',
  barangay: 'Barangay',
};

/** Carmona in Cavite is a city since 2023; its official name does not say so. */
const CITIES_WITHOUT_THE_WORD = new Set(['Carmona']);

/**
 * A place's name as people say it, and what kind of place it is, both told from the official name: "Region VII
 * (Central Visayas)" -> Central Visayas, Region VII; "Cebu City (Capital)" -> Cebu City, Provincial capital; "Argao" ->
 * Argao, Municipality.
 */
export function placeName(name: string, level: string): { name: string; kind: string } {
  const [, outside, inside] = /^(.+) \(([^()]+)\)$/.exec(name) ?? [];
  const kind = LEVEL_LABEL[level] ?? '';
  if (level === 'region') return outside && inside ? { name: inside, kind: outside } : { name: name.replace(/ Region$/, ''), kind };
  if (outside && inside === 'Capital') return { name: outside, kind: 'Provincial capital' };
  // Isabela on Basilan belongs to another region than its island and is listed beside the provinces.
  if (outside && inside === 'not a province') return { name: outside, kind: 'City' };
  if (level === 'municipality') return { name, kind: /\bCity\b/.test(name) || CITIES_WITHOUT_THE_WORD.has(name) ? 'City' : 'Municipality' };
  return { name, kind: level === 'province' && /\bDistrict$/.test(name) ? 'District' : kind };
}

/** "17 regions", "1 barangay" */
export function countOf(n: number, level: string): string {
  const [one, many] = { region: ['region', 'regions'], province: ['province', 'provinces'], municipality: ['city or municipality', 'cities and municipalities'], barangay: ['barangay', 'barangays'] }[level] ?? ['area', 'areas'];
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

export const STATUS_LABEL: Record<string, string> = {
  operational: 'Operational',
  non_operational: 'Not operational',
  under_construction: 'Under construction',
  unknown: 'Unknown',
};

export const KIND_LABEL: Record<string, string> = {
  facilities: 'Facilities',
  boundaries: 'Boundaries',
  population: 'Population',
};
