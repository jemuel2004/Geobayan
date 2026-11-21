/**
 * SYNTHETIC demo data so the system can be explored before real datasets are
 * loaded. Everything here is generated: names, boundaries, population and
 * facilities are NOT real. Demo datasets are flagged (datasets.is_demo), shown
 * with a banner on the public portal and excluded from the dataset inventory.
 */
import type { PoolClient } from 'pg';
import { deleteDatasetBoundaries } from '../modules/datasets/datasets.service.js';

export const DEMO_SOURCE = 'GeoBayan synthetic demo generator';
const REGION = '9900000000';
const PROVINCE = '9901000000';
const CITY = '9901001000';
const MUNICIPALITY = '9901002000';

// 9 x 5 grid of ~2.1 km cells: columns 0-3 = city, 4-8 = municipality.
const ORIGIN = { lon: 120.7, lat: 15.4 };
const CELL = 0.02;
const COLS = 9;
const ROWS = 5;
const CITY_COLS = 4;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261117);
const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

// Jittered vertex grid shared by neighbouring cells so polygons tile exactly.
const vertices: [number, number][][] = [];
for (let i = 0; i <= COLS; i += 1) {
  vertices[i] = [];
  for (let j = 0; j <= ROWS; j += 1) {
    const edgeX = i === 0 || i === COLS;
    const edgeY = j === 0 || j === ROWS;
    const jx = edgeX ? 0 : between(-0.0035, 0.0035);
    const jy = edgeY ? 0 : between(-0.0035, 0.0035);
    vertices[i]![j] = [r6(ORIGIN.lon + i * CELL + jx), r6(ORIGIN.lat + j * CELL + jy)];
  }
}
const v = (i: number, j: number) => vertices[i]![j]!;

function cellRing(col: number, row: number): [number, number][] {
  return [v(col, row), v(col + 1, row), v(col + 1, row + 1), v(col, row + 1), v(col, row)];
}

/** Outer ring of a rectangular block of cells [c0, c1) x [0, ROWS). */
function blockRing(c0: number, c1: number): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = c0; i <= c1; i += 1) ring.push(v(i, 0));
  for (let j = 1; j <= ROWS; j += 1) ring.push(v(c1, j));
  for (let i = c1 - 1; i >= c0; i -= 1) ring.push(v(i, ROWS));
  for (let j = ROWS - 1; j >= 0; j -= 1) ring.push(v(c0, j));
  return ring;
}

const multiPolygon = (ring: [number, number][]) => JSON.stringify({ type: 'MultiPolygon', coordinates: [[ring]] });

/** Random point safely inside a cell (25% margin keeps it inside the jittered polygon). */
function pointInCell(col: number, row: number): [number, number] {
  const lon = ORIGIN.lon + (col + between(0.25, 0.75)) * CELL;
  const lat = ORIGIN.lat + (row + between(0.25, 0.75)) * CELL;
  return [r6(lon), r6(lat)];
}

const BARANGAY_NAMES = [
  'Poblacion I', 'Poblacion II', 'Poblacion III', 'Poblacion IV', 'San Isidro', 'San Jose', 'Santa Cruz', 'Santo Nino',
  'San Roque', 'Bagong Silang', 'Malaya', 'Mabini', 'Rizal', 'Bonifacio', 'San Vicente', 'Santa Maria', 'San Antonio',
  'San Miguel', 'Magsaysay', 'Bagumbayan', 'Poblacion', 'Maligaya', 'Masagana', 'Pag-asa', 'Sampaguita', 'Kalayaan',
  'Mapayapa', 'Riverside', 'Hilltop', 'Upper Bukid', 'Lower Bukid', 'Talahib', 'Kawayan', 'Narra', 'Molave', 'Mangga',
  'Ilang-Ilang', 'Dalandan', 'Kamias', 'Bayabas', 'Santol', 'Langka', 'Atis', 'Duhat', 'Kasoy',
];

interface DemoBarangay {
  code: string;
  name: string;
  col: number;
  row: number;
  municipality: string;
  population: number;
}

function buildBarangays(): DemoBarangay[] {
  const list: DemoBarangay[] = [];
  let cityIdx = 0;
  let munIdx = 0;
  // City: Poblacion cells first (dense core), then the rest.
  const cityOrder: [number, number][] = [[1, 2], [2, 2], [1, 3], [2, 3]];
  for (let col = 0; col < CITY_COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      if (!cityOrder.some(([c, r]) => c === col && r === row)) cityOrder.push([col, row]);
    }
  }
  for (const [col, row] of cityOrder) {
    const core = cityIdx < 4;
    list.push({
      code: `9901001${String(cityIdx + 1).padStart(3, '0')}`,
      name: BARANGAY_NAMES[cityIdx]!,
      col,
      row,
      municipality: CITY,
      population: Math.round(core ? between(9000, 15000) : between(3000, 8000)),
    });
    cityIdx += 1;
  }
  for (let col = CITY_COLS; col < COLS; col += 1) {
    for (let row = 0; row < ROWS; row += 1) {
      const isPoblacion = col === 6 && row === 2;
      const remote = col === 8;
      list.push({
        code: `9901002${String(munIdx + 1).padStart(3, '0')}`,
        name: isPoblacion ? 'Poblacion' : BARANGAY_NAMES[20 + munIdx]!,
        col,
        row,
        municipality: MUNICIPALITY,
        population: Math.round(isPoblacion ? between(4000, 6000) : remote ? between(500, 1500) : between(800, 3500)),
      });
      munIdx += 1;
    }
  }
  return list;
}

interface DemoFacility {
  category: string;
  name: string;
  col: number;
  row: number;
  status?: 'operational' | 'non_operational' | 'under_construction';
}

function buildFacilities(barangays: DemoBarangay[]): DemoFacility[] {
  const f: DemoFacility[] = [];
  const add = (category: string, name: string, col: number, row: number, status?: DemoFacility['status']) =>
    f.push({ category, name, col, row, status });
  const cityCell = () => [Math.floor(between(0, CITY_COLS)), Math.floor(between(0, ROWS))] as const;
  const coreCell = () => [Math.floor(between(1, 3)), Math.floor(between(2, 4))] as const;
  const munCell = (maxCol = COLS - 1) => [Math.floor(between(CITY_COLS, maxCol)), Math.floor(between(0, ROWS))] as const;

  add('hospital', 'Demo City General Hospital', 2, 2);
  [[1, 2], [2, 3], [0, 1], [3, 4], [2, 0]].forEach(([c, r], i) => add('health_center', `Barangay Health Station ${i + 1} (Demo City)`, c!, r!));
  add('health_center', 'Demo Municipality Rural Health Unit', 6, 2);
  add('health_center', 'Barangay Health Station Mabolo', 5, 1);
  add('health_center', 'Barangay Health Station Ilaya', 7, 3, 'under_construction');
  for (let i = 0; i < 6; i += 1) add('pharmacy', `Botika ng Bayan ${i + 1}`, ...coreCell());
  add('pharmacy', 'Poblacion Drugstore', 6, 2);
  for (let i = 0; i < 8; i += 1) add('school', `Demo City Elementary School ${i + 1}`, ...cityCell());
  add('school', 'Demo City National High School', 1, 3);
  for (let i = 0; i < 5; i += 1) add('school', `Demo Municipality Elementary School ${i + 1}`, ...munCell(8));
  add('school', 'Demo Municipality National High School', 6, 2);
  for (let i = 0; i < 6; i += 1) add('kindergarten', `Child Development Center ${i + 1}`, ...cityCell());
  for (let i = 0; i < 4; i += 1) add('kindergarten', `Day Care Center ${i + 1}`, ...munCell());
  add('college', 'Demo State College', 1, 3);
  add('library', 'Demo City Public Library', 2, 2);
  add('fire_station', 'Demo City Fire Station', 2, 2);
  add('fire_station', 'Demo Municipality Fire Sub-station', 6, 2);
  add('police', 'Demo City Police Station', 1, 2);
  add('police', 'Demo Municipality Police Station', 6, 2);
  for (let i = 0; i < 3; i += 1) add('evacuation_center', `Evacuation Center ${i + 1} (Demo City)`, ...cityCell());
  add('evacuation_center', 'Poblacion Evacuation Center', 6, 2);
  add('evacuation_center', 'Covered Court Evacuation Site', 5, 3, 'non_operational');
  add('government_office', 'Demo City Hall', 2, 2);
  add('government_office', 'Demo Municipal Hall', 6, 2);
  for (const b of barangays) {
    if (rand() < 0.72) add('government_office', `Barangay Hall - ${b.name}`, b.col, b.row);
  }
  add('post_office', 'Demo City Post Office', 2, 2);
  add('market', 'Demo City Public Market', 2, 3);
  add('market', 'Demo City Satellite Market', 0, 2);
  add('market', 'Demo Municipality Public Market', 6, 2);
  for (let i = 0; i < 5; i += 1) add('bank', `Rural Bank Branch ${i + 1}`, ...coreCell());
  add('bank', 'Poblacion ATM', 6, 2);
  add('transport_terminal', 'Demo City Integrated Terminal', 2, 1);
  add('transport_terminal', 'Poblacion Jeepney Terminal', 6, 2);
  for (let i = 0; i < 8; i += 1) add('water_point', `Communal Water Point ${i + 1}`, ...munCell());
  for (let i = 0; i < 3; i += 1) add('community_center', `Multi-purpose Hall ${i + 1} (Demo City)`, ...cityCell());
  for (let i = 0; i < 3; i += 1) add('community_center', `Multi-purpose Hall ${i + 1} (Demo Municipality)`, ...munCell());
  add('social_facility', 'Demo City Social Welfare Office', 1, 2, 'non_operational');
  return f;
}

export async function removeDemoData(client: PoolClient): Promise<number> {
  const ids = (await client.query<{ id: string }>('SELECT id FROM datasets WHERE is_demo')).rows.map((r) => r.id);
  if (!ids.length) return 0;
  await deleteDatasetBoundaries(client, ids);
  await client.query('DELETE FROM datasets WHERE id = ANY($1::uuid[])', [ids]);
  await client.query('SELECT refresh_area_population()');
  return ids.length;
}

export async function insertDemoData(client: PoolClient, userId: string | null): Promise<Record<string, number>> {
  const dataset = async (name: string, kind: string, description: string) =>
    (
      await client.query<{ id: string }>(
        `INSERT INTO datasets (name, description, kind, source_name, license, attribution, coverage_area, status,
                               is_published, published_at, is_demo, created_by)
         VALUES ($1, $2, $3, $4, 'CC0-1.0 (synthetic)', 'Synthetic demo data - not real', 'Demo Province (synthetic)',
                 'ready', true, now(), true, $5)
         RETURNING id`,
        [name, description, kind, DEMO_SOURCE, userId],
      )
    ).rows[0]!.id;

  const boundaryDs = await dataset('DEMO - Synthetic boundaries', 'boundaries', 'Generated grid boundaries for demonstration only.');
  const populationDs = await dataset('DEMO - Synthetic population', 'population', 'Generated population figures for demonstration only.');
  const facilityDs = await dataset('DEMO - Synthetic facilities', 'facilities', 'Generated facility points for demonstration only.');

  const insertArea = (code: string, name: string, level: string, geoType: string, parent: string | null, ring: [number, number][]) =>
    client.query(
      `INSERT INTO admin_boundaries (psgc_code, name, level, geo_type, parent_psgc, geom, source, dataset_id)
       VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_GeomFromGeoJSON($6), 4326), $7, $8)`,
      [code, name, level, geoType, parent, multiPolygon(ring), DEMO_SOURCE, boundaryDs],
    );

  await insertArea(REGION, 'Demo Region (synthetic)', 'region', 'Reg', null, blockRing(0, COLS));
  await insertArea(PROVINCE, 'Demo Province (synthetic)', 'province', 'Prov', REGION, blockRing(0, COLS));
  await insertArea(CITY, 'Demo City (synthetic)', 'municipality', 'City', PROVINCE, blockRing(0, CITY_COLS));
  await insertArea(MUNICIPALITY, 'Demo Municipality (synthetic)', 'municipality', 'Mun', PROVINCE, blockRing(CITY_COLS, COLS));

  const barangays = buildBarangays();
  for (const b of barangays) {
    await insertArea(b.code, b.name, 'barangay', 'Bgy', b.municipality, cellRing(b.col, b.row));
    await client.query(
      `INSERT INTO population_stats (psgc_code, year, population, households, source, dataset_id)
       VALUES ($1, 2020, $2, $3, $4, $5)`,
      [b.code, b.population, Math.round(b.population / 4.1), DEMO_SOURCE, populationDs],
    );
  }

  const facilities = buildFacilities(barangays);
  let n = 0;
  for (const f of facilities) {
    n += 1;
    const [lon, lat] = pointInCell(f.col, f.row);
    await client.query(
      `INSERT INTO facilities (dataset_id, category_code, name, source, source_id, status, is_verified, geom)
       VALUES ($1, $2, $3, 'demo', $4, $5, $6, ST_SetSRID(ST_MakePoint($7, $8), 4326))`,
      [facilityDs, f.category, f.name, `demo-${n}`, f.status ?? 'operational', rand() < 0.4, lon, lat],
    );
  }

  await client.query('SELECT rebuild_boundary_hierarchy()');
  await client.query('SELECT assign_facility_admin_areas($1::uuid, false)', [facilityDs]);
  await client.query('SELECT refresh_area_population()');
  for (const [id, table] of [[boundaryDs, 'admin_boundaries'], [populationDs, 'population_stats'], [facilityDs, 'facilities']] as const) {
    await client.query(`UPDATE datasets SET record_count = (SELECT count(*) FROM ${table} WHERE dataset_id = $1) WHERE id = $1`, [id]);
  }
  return { areas: barangays.length + 4, population: barangays.length, facilities: facilities.length };
}
