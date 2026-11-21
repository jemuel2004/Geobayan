/**
 * Pure cleaning / validation of uploaded records. No database access here so
 * every rule is unit-testable (see tests/normalize.test.ts).
 */

export type Props = Record<string, unknown>;

export interface GeoJsonGeometry {
  type: string;
  coordinates?: unknown;
  geometries?: GeoJsonGeometry[];
}

export interface RawRecord {
  row: number; // 1-based record number within the file
  props: Props;
  geometry: GeoJsonGeometry | null;
}

export type NormalizeResult<T> = { ok: true; value: T; fixes: string[] } | { ok: false; error: string };

/** Generous envelope of the Philippine territory incl. the Kalayaan Island Group. */
export const PH_BOUNDS = { minLon: 114, maxLon: 127, minLat: 4, maxLat: 21.5 } as const;

export function inPhilippines(lon: number, lat: number): boolean {
  return lon >= PH_BOUNDS.minLon && lon <= PH_BOUNDS.maxLon && lat >= PH_BOUNDS.minLat && lat <= PH_BOUNDS.maxLat;
}

export function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Lower-snake-cases keys; the first occurrence wins on collisions. */
export function normalizeProps(props: Props): Props {
  const out: Props = {};
  for (const [k, v] of Object.entries(props)) {
    const nk = normalizeKey(k);
    if (nk && !(nk in out)) out[nk] = v;
  }
  return out;
}

function isBlank(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

function pick(props: Props, keys: readonly string[]): { key: string; value: unknown } | null {
  for (const key of keys) {
    if (key in props && !isBlank(props[key])) return { key, value: props[key] };
  }
  return null;
}

export function cleanText(v: unknown, max = 300): string | null {
  if (isBlank(v)) return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

/** Integers/decimals with optional thousands separators ("12,345"). */
export function parseNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/,/g, '');
  if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** Decimal degrees only. */
export function parseCoordinate(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

export function normalizePsgc(v: unknown): string | null {
  if (isBlank(v)) return null;
  const digits = String(v).trim().replace(/^PH/i, '').replace(/\D/g, '');
  return digits.length >= 2 && digits.length <= 12 ? digits : null;
}

const round7 = (n: number) => Math.round(n * 1e7) / 1e7;

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

type Position = [number, number];

function asPosition(v: unknown): Position | null {
  if (!Array.isArray(v) || v.length < 2) return null;
  const [x, y] = v;
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}

function asRing(v: unknown): Position[] | null {
  if (!Array.isArray(v)) return null;
  const ring: Position[] = [];
  for (const p of v) {
    const pos = asPosition(p);
    if (!pos) return null;
    ring.push(pos);
  }
  return ring.length ? ring : null;
}

/**
 * Area-weighted centroid of a ring (falls back to the vertex mean for degenerate
 * rings). Coordinates are shifted to the first vertex first: the shoelace terms
 * of raw lon/lat values (~121 x 14) would otherwise cancel catastrophically.
 */
export function ringCentroid(ring: Position[]): Position {
  const [ox, oy] = ring[0]!;
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const x1 = ring[i]![0] - ox;
    const y1 = ring[i]![1] - oy;
    const x2 = ring[i + 1]![0] - ox;
    const y2 = ring[i + 1]![1] - oy;
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(area) < 1e-14) {
    const n = ring.length;
    return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
  }
  return [ox + cx / (3 * area), oy + cy / (3 * area)];
}

function ringArea(ring: Position[]): number {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i += 1) a += ring[i]![0] * ring[i + 1]![1] - ring[i + 1]![0] * ring[i]![1];
  return Math.abs(a / 2);
}

/** Representative point for any GeoJSON geometry (points, lines, polygons). */
export function representativePoint(g: GeoJsonGeometry | null | undefined): Position | null {
  if (!g || typeof g !== 'object') return null;
  const c = g.coordinates;
  switch (g.type) {
    case 'Point':
      return asPosition(c);
    case 'MultiPoint':
      return Array.isArray(c) ? asPosition(c[0]) : null;
    case 'LineString': {
      const line = asRing(c);
      return line ? line[Math.floor(line.length / 2)]! : null;
    }
    case 'MultiLineString': {
      const line = Array.isArray(c) ? asRing(c[0]) : null;
      return line ? line[Math.floor(line.length / 2)]! : null;
    }
    case 'Polygon': {
      const outer = Array.isArray(c) ? asRing(c[0]) : null;
      return outer ? ringCentroid(outer) : null;
    }
    case 'MultiPolygon': {
      if (!Array.isArray(c)) return null;
      let best: Position[] | null = null;
      for (const poly of c) {
        const outer = Array.isArray(poly) ? asRing(poly[0]) : null;
        if (outer && (!best || ringArea(outer) > ringArea(best))) best = outer;
      }
      return best ? ringCentroid(best) : null;
    }
    case 'GeometryCollection':
      for (const child of g.geometries ?? []) {
        const p = representativePoint(child);
        if (p) return p;
      }
      return null;
    default:
      return null;
  }
}

/** Validates that a geometry is a well-formed Polygon or MultiPolygon. */
export function isPolygonal(g: GeoJsonGeometry | null | undefined): boolean {
  if (!g) return false;
  const polygonOk = (poly: unknown) =>
    Array.isArray(poly) && poly.length > 0 && poly.every((ring) => {
      const r = asRing(ring);
      return r !== null && r.length >= 4;
    });
  if (g.type === 'Polygon') return polygonOk(g.coordinates);
  if (g.type === 'MultiPolygon') return Array.isArray(g.coordinates) && g.coordinates.length > 0 && g.coordinates.every(polygonOk);
  return false;
}

function firstPosition(g: GeoJsonGeometry): Position | null {
  let c: unknown = g.coordinates;
  while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
  return asPosition(c);
}

// ---------------------------------------------------------------------------
// Facilities
// ---------------------------------------------------------------------------

export type FacilityStatus = 'operational' | 'non_operational' | 'under_construction' | 'unknown';

const STATUS_ALIASES: Record<string, FacilityStatus> = {
  operational: 'operational',
  active: 'operational',
  open: 'operational',
  functional: 'operational',
  existing: 'operational',
  in_operation: 'operational',
  yes: 'operational',
  non_operational: 'non_operational',
  nonoperational: 'non_operational',
  not_operational: 'non_operational',
  closed: 'non_operational',
  inactive: 'non_operational',
  non_functional: 'non_operational',
  abandoned: 'non_operational',
  disused: 'non_operational',
  damaged: 'non_operational',
  under_construction: 'under_construction',
  construction: 'under_construction',
  ongoing: 'under_construction',
  being_built: 'under_construction',
  unknown: 'unknown',
};

export function normalizeStatus(v: unknown): FacilityStatus | null {
  if (isBlank(v)) return null;
  return STATUS_ALIASES[normalizeKey(String(v))] ?? 'unknown';
}

/** Local and common terms mapped to category codes (applied only if the category exists). */
const CATEGORY_ALIASES: Record<string, string> = {
  bhs: 'health_center',
  rhu: 'health_center',
  barangay_health_station: 'health_center',
  barangay_health_center: 'health_center',
  rural_health_unit: 'health_center',
  health_station: 'health_center',
  lying_in: 'health_center',
  infirmary: 'hospital',
  botika: 'pharmacy',
  drugstore: 'pharmacy',
  elementary_school: 'school',
  elementary: 'school',
  high_school: 'school',
  secondary_school: 'school',
  integrated_school: 'school',
  day_care: 'kindergarten',
  daycare: 'kindergarten',
  day_care_center: 'kindergarten',
  child_development_center: 'kindergarten',
  university: 'college',
  fire: 'fire_station',
  bfp: 'fire_station',
  police_station: 'police',
  pnp: 'police',
  evacuation_centre: 'evacuation_center',
  evacuation: 'evacuation_center',
  barangay_hall: 'government_office',
  municipal_hall: 'government_office',
  city_hall: 'government_office',
  town_hall: 'government_office',
  townhall: 'government_office',
  palengke: 'market',
  public_market: 'market',
  atm: 'bank',
  terminal: 'transport_terminal',
  bus_terminal: 'transport_terminal',
  jeepney_terminal: 'transport_terminal',
  ferry_terminal: 'port',
  seaport: 'port',
  deep_well: 'water_point',
  well: 'water_point',
  multi_purpose_hall: 'community_center',
  covered_court: 'community_center',
};

export interface CategoryDef {
  code: string;
  name: string;
  osmTags: string[];
}

/** Resolves free-text category values (code, name, OSM tag/value, local alias) to a code. */
export function buildCategoryResolver(categories: CategoryDef[]): (value: unknown) => string | null {
  const map = new Map<string, string>();
  const add = (key: string, code: string) => {
    const k = normalizeKey(key);
    if (k && !map.has(k)) map.set(k, code);
  };
  for (const c of categories) {
    add(c.code, c.code);
    add(c.name, c.code);
  }
  for (const c of categories) {
    for (const tag of c.osmTags) {
      add(tag, c.code); // "amenity=clinic" -> amenity_clinic
      const value = tag.split('=')[1];
      if (value && value !== 'yes') add(value, c.code); // "clinic"
    }
  }
  const codes = new Set(categories.map((c) => c.code));
  for (const [alias, code] of Object.entries(CATEGORY_ALIASES)) {
    if (codes.has(code)) add(alias, code);
  }
  return (value: unknown) => (isBlank(value) ? null : map.get(normalizeKey(String(value))) ?? null);
}

export interface FacilityContext {
  resolveCategory: (value: unknown) => string | null;
  defaultCategory?: string | null;
  defaultSource: string;
}

export interface NormalizedFacility {
  categoryCode: string;
  name: string | null;
  source: string;
  sourceId: string | null;
  address: string | null;
  status: FacilityStatus;
  capacity: number | null;
  attributes: Props;
  lon: number;
  lat: number;
}

export const FACILITY_KEYS = {
  lat: ['latitude', 'lat', 'y', 'y_coord', 'ycoord'],
  lon: ['longitude', 'lon', 'lng', 'long', 'x', 'x_coord', 'xcoord'],
  name: ['name', 'facility_name', 'facility', 'official_name', 'name_en', 'school_name'],
  category: ['category', 'category_code', 'facility_type', 'type', 'amenity', 'healthcare', 'emergency'],
  sourceId: ['source_id', 'osm_id', 'facility_id', 'id', 'code', 'school_id'],
  source: ['source'],
  address: ['address', 'full_address', 'street_address', 'addr_full'],
  status: ['status', 'operational_status', 'condition'],
  capacity: ['capacity', 'beds', 'bed_capacity', 'classrooms', 'max_capacity'],
} as const;

const CONSUMED_FACILITY_KEYS = new Set<string>(Object.values(FACILITY_KEYS).flat());

export function normalizeFacility(rec: RawRecord, ctx: FacilityContext): NormalizeResult<NormalizedFacility> {
  const props = normalizeProps(rec.props);
  const fixes: string[] = [];

  // --- location ------------------------------------------------------------
  let lon: number | null = null;
  let lat: number | null = null;
  if (rec.geometry) {
    const p = representativePoint(rec.geometry);
    if (!p) return { ok: false, error: `Unsupported or empty geometry (${rec.geometry.type ?? 'unknown'})` };
    [lon, lat] = p;
    if (rec.geometry.type !== 'Point') fixes.push(`${rec.geometry.type} converted to its center point`);
  } else {
    lat = parseCoordinate(pick(props, FACILITY_KEYS.lat)?.value);
    lon = parseCoordinate(pick(props, FACILITY_KEYS.lon)?.value);
    if (lat === null || lon === null) {
      return { ok: false, error: 'Missing or invalid latitude/longitude (decimal degrees expected, e.g. 14.5995, 120.9842)' };
    }
  }
  if (!inPhilippines(lon, lat)) {
    // Check the swap first: a swapped Philippine pair has |lat| > 90.
    if (inPhilippines(lat, lon)) {
      [lon, lat] = [lat, lon];
      fixes.push('latitude/longitude were swapped');
    } else if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
      return { ok: false, error: `Coordinates (${lon}, ${lat}) look projected (e.g. UTM). Reproject to WGS 84 (EPSG:4326).` };
    } else {
      return { ok: false, error: `Coordinates (lat ${lat}, lon ${lon}) are outside the Philippines` };
    }
  }

  // --- category --------------------------------------------------------------
  const rawCategory = pick(props, FACILITY_KEYS.category);
  let categoryCode = rawCategory ? ctx.resolveCategory(rawCategory.value) : null;
  if (!categoryCode) {
    if (ctx.defaultCategory) {
      if (rawCategory) fixes.push(`unrecognized category "${String(rawCategory.value)}" set to default`);
      categoryCode = ctx.defaultCategory;
    } else {
      return {
        ok: false,
        error: rawCategory
          ? `Unknown category "${String(rawCategory.value)}"`
          : 'Missing category (add a "category" column or choose a default category)',
      };
    }
  }

  // --- attributes ------------------------------------------------------------
  const capacityRaw = parseNumber(pick(props, FACILITY_KEYS.capacity)?.value);
  const attributes: Props = {};
  let kept = 0;
  for (const [k, v] of Object.entries(props)) {
    if (CONSUMED_FACILITY_KEYS.has(k) || isBlank(v) || kept >= 50) continue;
    attributes[k] = typeof v === 'string' ? v.slice(0, 500) : v;
    kept += 1;
  }

  const rawStatus = pick(props, FACILITY_KEYS.status)?.value;
  const name = cleanText(pick(props, FACILITY_KEYS.name)?.value, 200);
  const originalName = pick(props, FACILITY_KEYS.name)?.value;
  if (typeof originalName === 'string' && name !== null && name !== originalName) fixes.push('extra whitespace removed from name');

  return {
    ok: true,
    fixes,
    value: {
      categoryCode,
      name,
      source: cleanText(pick(props, FACILITY_KEYS.source)?.value, 60) ?? ctx.defaultSource,
      sourceId: cleanText(pick(props, FACILITY_KEYS.sourceId)?.value, 100),
      address: cleanText(pick(props, FACILITY_KEYS.address)?.value, 300),
      status: normalizeStatus(rawStatus) ?? 'operational',
      capacity: capacityRaw !== null && capacityRaw >= 0 ? Math.round(capacityRaw) : null,
      attributes,
      lon: round7(lon),
      lat: round7(lat),
    },
  };
}

// ---------------------------------------------------------------------------
// Population (PSA census tables)
// ---------------------------------------------------------------------------

export interface NormalizedPopulation {
  psgcCode: string;
  year: number;
  population: number;
  households: number | null;
}

const PSGC_KEYS = ['psgc_code', 'psgc', 'code', 'pcode', 'adm4_pcode', 'adm3_pcode', 'adm2_pcode', 'adm1_pcode', 'geocode'] as const;

export function normalizePopulation(rec: RawRecord, defaultYear?: number | null): NormalizeResult<NormalizedPopulation> {
  const props = normalizeProps(rec.props);
  const psgcCode = normalizePsgc(pick(props, PSGC_KEYS)?.value);
  if (!psgcCode) return { ok: false, error: 'Missing or invalid PSGC code' };

  const population = parseNumber(pick(props, ['population', 'total_population', 'pop', 'pop_total', 'total'])?.value);
  if (population === null || population < 0) return { ok: false, error: 'Missing or invalid population value' };

  const yearRaw = parseNumber(pick(props, ['year', 'census_year'])?.value) ?? defaultYear ?? null;
  if (yearRaw === null || !Number.isInteger(yearRaw) || yearRaw < 1900 || yearRaw > 2100) {
    return { ok: false, error: 'Missing or invalid census year (add a "year" column or set the default year)' };
  }

  const households = parseNumber(pick(props, ['households', 'number_of_households', 'hh_count', 'hh'])?.value);
  return {
    ok: true,
    fixes: [],
    value: {
      psgcCode,
      year: yearRaw,
      population: Math.round(population),
      households: households !== null && households >= 0 ? Math.round(households) : null,
    },
  };
}

// ---------------------------------------------------------------------------
// Administrative boundaries
// ---------------------------------------------------------------------------

export type BoundaryLevel = 'region' | 'province' | 'municipality' | 'barangay';

const LEVEL_ALIASES: Record<string, BoundaryLevel> = {
  region: 'region', reg: 'region', adm1: 'region', '1': 'region',
  province: 'province', prov: 'province', adm2: 'province', '2': 'province', dist: 'province', district: 'province',
  municipality: 'municipality', mun: 'municipality', city: 'municipality', cty: 'municipality', submun: 'municipality',
  sub_municipality: 'municipality', huc: 'municipality', icc: 'municipality', cc: 'municipality', adm3: 'municipality', '3': 'municipality',
  barangay: 'barangay', bgy: 'barangay', brgy: 'barangay', adm4: 'barangay', '4': 'barangay',
};

export function normalizeLevel(v: unknown): BoundaryLevel | null {
  if (isBlank(v)) return null;
  return LEVEL_ALIASES[normalizeKey(String(v))] ?? null;
}

export interface NormalizedBoundary {
  psgcCode: string;
  name: string;
  level: BoundaryLevel;
  geoType: string | null;
  parentPsgc: string | null;
  regionPsgc: string | null;
  provincePsgc: string | null;
  municipalityPsgc: string | null;
  geometry: GeoJsonGeometry;
}

const PCODE_LEVEL: Record<string, BoundaryLevel> = {
  adm4_pcode: 'barangay',
  adm3_pcode: 'municipality',
  adm2_pcode: 'province',
  adm1_pcode: 'region',
};

export function normalizeBoundary(rec: RawRecord, defaultLevel?: BoundaryLevel | null): NormalizeResult<NormalizedBoundary> {
  const props = normalizeProps(rec.props);
  const code = pick(props, PSGC_KEYS);
  const psgcCode = normalizePsgc(code?.value);
  if (!psgcCode) return { ok: false, error: 'Missing or invalid PSGC code' };

  const name = cleanText(
    pick(props, ['name', 'adm4_en', 'adm3_en', 'adm2_en', 'adm1_en', 'barangay', 'municipality', 'city', 'province', 'region'])?.value,
    150,
  );
  if (!name) return { ok: false, error: 'Missing area name' };

  const rawLevel = pick(props, ['level', 'geo_level', 'geographic_level', 'adm_level']);
  const level =
    normalizeLevel(rawLevel?.value) ?? (code ? PCODE_LEVEL[code.key] : undefined) ?? defaultLevel ?? null;
  if (!level) return { ok: false, error: 'Missing administrative level (add a "level" column or choose a default level)' };

  if (!isPolygonal(rec.geometry)) return { ok: false, error: 'Geometry must be a valid Polygon or MultiPolygon' };
  const probe = firstPosition(rec.geometry!);
  if (probe && (Math.abs(probe[0]) > 180 || Math.abs(probe[1]) > 90)) {
    return { ok: false, error: 'Coordinates look projected (e.g. UTM). Reproject to WGS 84 (EPSG:4326).' };
  }

  const regionPsgc = normalizePsgc(pick(props, ['region_psgc', 'adm1_pcode'])?.value);
  const provincePsgc = normalizePsgc(pick(props, ['province_psgc', 'adm2_pcode'])?.value);
  const municipalityPsgc = normalizePsgc(pick(props, ['municipality_psgc', 'city_psgc', 'adm3_pcode'])?.value);
  let parentPsgc = normalizePsgc(pick(props, ['parent_psgc', 'parent_code', 'parent'])?.value);
  if (!parentPsgc) {
    parentPsgc =
      level === 'barangay' ? municipalityPsgc
      : level === 'municipality' ? provincePsgc ?? regionPsgc
      : level === 'province' ? regionPsgc
      : null;
  }

  return {
    ok: true,
    fixes: [],
    value: {
      psgcCode,
      name,
      level,
      geoType: cleanText(pick(props, ['geo_type', 'geographic_level_type'])?.value, 20),
      parentPsgc: parentPsgc === psgcCode ? null : parentPsgc,
      regionPsgc: level === 'region' ? psgcCode : regionPsgc,
      provincePsgc: level === 'province' ? psgcCode : provincePsgc,
      municipalityPsgc: level === 'municipality' ? psgcCode : municipalityPsgc,
      geometry: rec.geometry!,
    },
  };
}
