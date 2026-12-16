import { query } from '../../db/pool.js';
import { cached } from '../../utils/cache.js';
import { PUBLIC_FACILITY_FILTER } from '../boundaries/boundaries.service.js';
import { getGroups } from '../categories/categories.service.js';

/**
 * The country as a honeycomb of equal cells, for the 3D model of the public portal and the sign-in page: how many
 * facilities of each type and how many residents fall in each cell. A few thousand small numbers instead of every
 * facility, so one answer of about 50 KB (compressed) draws the whole country.
 */
const KM_PER_DEGREE = 110.6;

export const DENSITY_GRID = {
  /** Cells are laid out from here, the middle of the country. */
  lon: 122,
  lat: 12.6,
  /** A degree of longitude, in degrees of latitude, at that middle. */
  lonScale: Math.round(Math.cos((12.6 * Math.PI) / 180) * 1e5) / 1e5,
  /** Width of a cell, from one flat side to the opposite one. */
  km: 12,
  /** The same width in degrees of latitude. */
  width: Math.round((12 / KM_PER_DEGREE) * 1e6) / 1e6,
} as const;

/**
 * The cell of a point. A honeycomb is two rectangular grids, the second shifted by half a step both ways, and a point
 * belongs to the nearest center of the two. Columns and rows count half steps, so the center of a cell is
 * (col * width / 2, row * width * sqrt(3) / 2) from the origin. cellSql below does the same in the database.
 */
export function densityCell(lon: number, lat: number): { col: number; row: number } {
  const u = ((lon - DENSITY_GRID.lon) * DENSITY_GRID.lonScale) / DENSITY_GRID.width;
  const v = (lat - DENSITY_GRID.lat) / (DENSITY_GRID.width * Math.sqrt(3));
  const [i, j, k, l] = [Math.round(u), Math.round(v), Math.floor(u), Math.floor(v)];
  const first = (u - i) ** 2 + 3 * (v - j) ** 2;
  const second = (u - k - 0.5) ** 2 + 3 * (v - l - 0.5) ** 2;
  return first <= second ? { col: 2 * i, row: 2 * j } : { col: 2 * k + 1, row: 2 * l + 1 };
}

/** SQL joins that add cell.col and cell.row to rows with a point geometry. */
function cellSql(geom: string): string {
  const { lon, lat, lonScale, width } = DENSITY_GRID;
  return `
    CROSS JOIN LATERAL (
      SELECT (ST_X(${geom}) - ${lon}) * ${lonScale} / ${width} AS u, (ST_Y(${geom}) - ${lat}) / (${width} * sqrt(3::float8)) AS v
    ) p
    CROSS JOIN LATERAL (
      SELECT (p.u - round(p.u)) ^ 2 + 3 * (p.v - round(p.v)) ^ 2
             <= (p.u - floor(p.u) - 0.5) ^ 2 + 3 * (p.v - floor(p.v) - 0.5) ^ 2 AS first
    ) near
    CROSS JOIN LATERAL (
      SELECT (CASE WHEN near.first THEN 2 * round(p.u) ELSE 2 * floor(p.u) + 1 END)::int AS col,
             (CASE WHEN near.first THEN 2 * round(p.v) ELSE 2 * floor(p.v) + 1 END)::int AS "row"
    ) cell`;
}

/** "Cebu City (Capital)", "Cebu" -> "Cebu City, Cebu"; the districts of the capital region read "Metro Manila". */
export function placeName(municipality: string, province: string | null): string {
  const plain = (s: string) => s.replace(/\s*\([^)]*\)/g, '').trim();
  const name = plain(municipality);
  if (!province) return name;
  const area = /^(metropolitan manila|ncr\b)/i.test(province) ? 'Metro Manila' : plain(province);
  return area === name ? name : `${name}, ${area}`;
}

export interface Density {
  grid: typeof DENSITY_GRID;
  /** Facility group codes, in the order of the counts in each cell. */
  groups: string[];
  /** Names of places; a cell names the city or municipality where most of its residents live. */
  places: string[];
  /** PSGC codes of the same places. */
  placeCodes: string[];
  censusYear: number | null;
  /** [col, row, index in places (-1 = none), residents, facilities of each group...] */
  cells: number[][];
}

/** Published facilities by type and residents (latest census, by barangay) in each cell of the honeycomb. */
export async function getDensity(): Promise<Density> {
  return cached('density', 30 * 60_000, async () => {
    const [groups, facilities, residents, names, census] = await Promise.all([
      getGroups(),
      query<{ col: number; row: number; group: string; municipality: string | null; n: number }>(
        `SELECT cell.col, cell."row", c.group_code AS "group", f.municipality_psgc AS municipality, count(*)::int AS n
           FROM facilities f JOIN facility_categories c ON c.code = f.category_code ${cellSql('f.geom')}
          WHERE TRUE ${PUBLIC_FACILITY_FILTER}
          GROUP BY 1, 2, 3, 4`,
      ),
      query<{ col: number; row: number; municipality: string | null; people: number }>(
        `SELECT cell.col, cell."row", b.municipality_psgc AS municipality, COALESCE(sum(pop.population), 0)::int AS people
           FROM admin_boundaries b LEFT JOIN mv_area_population pop ON pop.psgc_code = b.psgc_code ${cellSql('b.centroid')}
          WHERE b.level = 'barangay' AND b.centroid IS NOT NULL
          GROUP BY 1, 2, 3`,
      ),
      query<{ code: string; name: string; province: string | null }>(
        `SELECT m.psgc_code AS code, m.name, p.name AS province
           FROM admin_boundaries m LEFT JOIN admin_boundaries p ON p.psgc_code = m.province_psgc
          WHERE m.level = 'municipality'`,
      ),
      query<{ year: number | null }>('SELECT max(census_year) AS year FROM mv_area_population'),
    ]);

    const groupIndex = new Map(groups.map((g, i) => [g.code, i]));
    interface Cell {
      col: number;
      row: number;
      people: number;
      counts: number[];
      /** Residents (first) and facilities (to break ties) of the cell, by city or municipality. */
      shares: Map<string, [number, number]>;
    }
    const cells = new Map<string, Cell>();
    const cellAt = (col: number, row: number): Cell => {
      const key = `${col},${row}`;
      let cell = cells.get(key);
      if (!cell) cells.set(key, (cell = { col, row, people: 0, counts: groups.map(() => 0), shares: new Map() }));
      return cell;
    };
    const share = (cell: Cell, municipality: string | null, people: number, count: number) => {
      if (!municipality) return;
      const [p, n] = cell.shares.get(municipality) ?? [0, 0];
      cell.shares.set(municipality, [p + people, n + count]);
    };
    for (const r of residents.rows) {
      const cell = cellAt(r.col, r.row);
      cell.people += r.people;
      share(cell, r.municipality, r.people, 0);
    }
    for (const r of facilities.rows) {
      const cell = cellAt(r.col, r.row);
      const i = groupIndex.get(r.group);
      if (i !== undefined) cell.counts[i]! += r.n;
      share(cell, r.municipality, 0, r.n);
    }

    const nameOf = new Map(names.rows.map((m) => [m.code, placeName(m.name, m.province)]));
    const placeCodes: string[] = [];
    const placeIndex = new Map<string, number>();
    const rows = [...cells.values()]
      .filter((c) => c.people > 0 || c.counts.some((n) => n > 0))
      .sort((a, b) => b.row - a.row || a.col - b.col) // north to south
      .map((c) => {
        const [main] = [...c.shares].sort(([, a], [, b]) => b[0] - a[0] || b[1] - a[1]);
        let place = -1;
        if (main && nameOf.has(main[0])) {
          place = placeIndex.get(main[0]) ?? placeCodes.push(main[0]) - 1;
          placeIndex.set(main[0], place);
        }
        return [c.col, c.row, place, c.people, ...c.counts];
      });
    return {
      grid: DENSITY_GRID,
      groups: groups.map((g) => g.code),
      places: placeCodes.map((code) => nameOf.get(code)!),
      placeCodes,
      censusYear: census.rows[0]?.year ?? null,
      cells: rows,
    };
  }, 6 * 60 * 60_000);
}
