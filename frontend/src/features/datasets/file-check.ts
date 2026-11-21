import type { DatasetKind } from '@/lib/types';

/**
 * Quick look at a data file in the browser, before anything is uploaded: what kind of data it holds
 * (boundaries, population or facilities), the boundary level, the columns it has and the problems
 * the import would hit. The column names below mirror the backend import rules
 * (backend/src/modules/datasets/import/normalize.ts); the server stays the authority.
 */

export type FileFormat = 'csv' | 'geojson' | 'ndjson';
export type BoundaryLevel = 'region' | 'province' | 'municipality' | 'barangay';

export const ACCEPT: Record<DatasetKind, string[]> = {
  boundaries: ['.geojson', '.json', '.geojsonl', '.ndjson'],
  population: ['.csv', '.ndjson', '.jsonl'],
  facilities: ['.csv', '.geojson', '.json', '.geojsonl', '.ndjson', '.jsonl'],
};
/** Every extension any kind accepts (for the file picker). */
export const ALL_EXTENSIONS = [...new Set(Object.values(ACCEPT).flat())];

export const FORMAT_LABEL: Record<FileFormat, string> = { csv: 'CSV', geojson: 'GeoJSON', ndjson: 'GeoJSON lines' };
export const LEVEL_LABEL: Record<BoundaryLevel, string> = {
  region: 'Regions',
  province: 'Provinces',
  municipality: 'Cities and municipalities',
  barangay: 'Barangays',
};
export const LEVEL_ORDER: BoundaryLevel[] = ['region', 'province', 'municipality', 'barangay'];

const FORMAT_BY_EXT: Record<string, FileFormat> = {
  '.csv': 'csv',
  '.geojson': 'geojson',
  '.json': 'geojson',
  '.geojsonl': 'ndjson',
  '.ndjson': 'ndjson',
  '.jsonl': 'ndjson',
};

const LAT = ['latitude', 'lat', 'y', 'y_coord', 'ycoord'];
const LON = ['longitude', 'lon', 'lng', 'long', 'x', 'x_coord', 'xcoord'];
const FACILITY_NAME = ['name', 'facility_name', 'facility', 'official_name', 'name_en', 'school_name'];
const CATEGORY = ['category', 'category_code', 'facility_type', 'type', 'amenity', 'healthcare', 'emergency'];
const PSGC = ['psgc_code', 'psgc', 'code', 'pcode', 'adm4_pcode', 'adm3_pcode', 'adm2_pcode', 'adm1_pcode', 'geocode'];
const POPULATION = ['population', 'total_population', 'pop', 'pop_total', 'total'];
const YEAR = ['year', 'census_year'];
const HOUSEHOLDS = ['households', 'number_of_households', 'hh_count', 'hh'];
const AREA_NAME = ['name', 'adm4_en', 'adm3_en', 'adm2_en', 'adm1_en', 'barangay', 'municipality', 'city', 'province', 'region'];
const LEVEL = ['level', 'geo_level', 'geographic_level', 'adm_level'];
const PARENT = ['parent_psgc', 'parent_code', 'parent', 'municipality_psgc', 'city_psgc', 'province_psgc', 'region_psgc', 'adm3_pcode', 'adm2_pcode', 'adm1_pcode'];
/** HDX P-code columns that also tell the level when used as the area code. */
const PCODE_LEVEL: Record<string, BoundaryLevel> = { adm4_pcode: 'barangay', adm3_pcode: 'municipality', adm2_pcode: 'province', adm1_pcode: 'region' };
/** Level values, as in the backend (normalizeLevel). */
const LEVEL_WORDS: Record<string, BoundaryLevel> = {
  region: 'region', reg: 'region', adm1: 'region', '1': 'region',
  province: 'province', prov: 'province', adm2: 'province', '2': 'province', district: 'province',
  municipality: 'municipality', mun: 'municipality', city: 'municipality', adm3: 'municipality', '3': 'municipality',
  barangay: 'barangay', bgy: 'barangay', brgy: 'barangay', adm4: 'barangay', '4': 'barangay',
};

export interface FieldResult {
  id: 'location' | 'lat' | 'lon' | 'category' | 'name' | 'psgc' | 'population' | 'year' | 'households' | 'level' | 'parent';
  label: string;
  /** Column (or geometry type) that provides it, null when missing. */
  column: string | null;
  required: boolean;
  /** Can be supplied by an import option instead (category, year, level). */
  option?: boolean;
}

export interface FileCheck {
  format: FileFormat;
  /** Kind of data: detected from the content, or given. Null when it could not be told. */
  kind: DatasetKind | null;
  /** True when the kind was recognised from the file itself. */
  detected: boolean;
  /** Boundary level of the first area (boundaries only). */
  level: BoundaryLevel | null;
  /** Column names found (normalized), null when they could not be read. */
  columns: string[] | null;
  /** True when the columns hold for every row (a CSV header), false when read from the first feature only. */
  definitive: boolean;
  geometry: string | null;
  fields: FieldResult[];
  /** A problem that makes the import fail: the file is left out. */
  error: string | null;
  warnings: string[];
}

/** Same rule as the backend: "Facility Name" -> facility_name. */
export function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

/** "phl_barangays-2020.csv" -> "Phl barangays 2020" (a starting point the user can edit). */
export function nameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const name = base ? base.charAt(0).toUpperCase() + base.slice(1) : '';
  return (name.length >= 3 ? name : `${name} data`.trim()).slice(0, 160);
}

/** Splits one CSV line, honouring quotes ("a, b" stays one value). */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** The first feature's "properties" object, if it is complete within `text`. */
function firstFeatureProps(text: string): Record<string, unknown> | null {
  // Start after `"features": [`: a "crs" member before it has a "properties" object too
  // (GDAL/QGIS write one), which is not the first feature's.
  const features = /"features"\s*:\s*\[/.exec(text);
  const re = /"properties"\s*:\s*\{/g;
  re.lastIndex = features ? features.index + features[0].length : 0;
  const m = re.exec(text);
  if (!m) return null;
  const start = m.index + m[0].length - 1;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1)) as Record<string, unknown>;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

const GEOMETRY_TYPE = /"type"\s*:\s*"(Point|MultiPoint|LineString|MultiLineString|Polygon|MultiPolygon|GeometryCollection)"/;
const HEAD_BYTES = 64 * 1024;
const GEOJSON_MAX_MB = 50;

const find = (columns: string[], names: string[]) => names.find((n) => columns.includes(n)) ?? null;

function fieldsFor(kind: DatasetKind, columns: string[], geometry: string | null): FieldResult[] {
  if (kind === 'facilities') {
    const location: FieldResult[] = geometry
      ? [{ id: 'location', label: 'Location', column: geometry, required: true }]
      : [
          { id: 'lat', label: 'Latitude', column: find(columns, LAT), required: true },
          { id: 'lon', label: 'Longitude', column: find(columns, LON), required: true },
        ];
    return [
      ...location,
      { id: 'category', label: 'Category', column: find(columns, CATEGORY), required: true, option: true },
      { id: 'name', label: 'Name', column: find(columns, FACILITY_NAME), required: false },
    ];
  }
  if (kind === 'population') {
    return [
      { id: 'psgc', label: 'PSGC code', column: find(columns, PSGC), required: true },
      { id: 'population', label: 'Population', column: find(columns, POPULATION), required: true },
      { id: 'year', label: 'Year', column: find(columns, YEAR), required: true, option: true },
      { id: 'households', label: 'Households', column: find(columns, HOUSEHOLDS), required: false },
    ];
  }
  const psgc = find(columns, PSGC);
  return [
    { id: 'psgc', label: 'PSGC code', column: psgc, required: true },
    { id: 'name', label: 'Name', column: find(columns, AREA_NAME), required: true },
    { id: 'level', label: 'Level', column: find(columns, LEVEL) ?? (psgc && PCODE_LEVEL[psgc] ? psgc : null), required: true, option: true },
    { id: 'parent', label: 'Parent code', column: find(columns, PARENT.filter((p) => p !== psgc)), required: false },
  ];
}

/**
 * What to tell the user about a missing required column (category, year and level
 * can come from the form instead). `all`: a CSV header, so every row lacks it;
 * `first`: only the first record was read.
 */
const LAT_LON = {
  all: 'No latitude/longitude columns. Add columns named latitude and longitude in decimal degrees (e.g. 10.7202 and 122.5621).',
  first: 'The first record has no latitude/longitude.',
};
const MISSING: Partial<Record<FieldResult['id'], { all: string; first: string }>> = {
  lat: LAT_LON,
  lon: LAT_LON,
  psgc: {
    all: 'No PSGC code column. Add a column named psgc_code with the PSA area codes.',
    first: 'The first record has no PSGC code (psgc_code, or ADM4_PCODE in HDX files).',
  },
  population: { all: 'No population column. Add a column named population.', first: 'The first record has no population value.' },
  name: { all: 'No area name column. Add a column named name.', first: 'The first record has no area name (name, or ADM4_EN in HDX files).' },
};

const KIND_NOUN: Record<DatasetKind, string> = { boundaries: 'boundaries', population: 'population', facilities: 'facilities' };

/** Recognises the kind of data: shapes are boundaries, points facilities, codes + population population. */
function detectKind(columns: string[] | null, geometry: string | null): DatasetKind | null {
  if (geometry) return /Polygon/.test(geometry) ? 'boundaries' : /Point/.test(geometry) ? 'facilities' : null;
  if (!columns) return null;
  if (find(columns, PSGC) && find(columns, POPULATION)) return 'population';
  if (find(columns, LAT) && find(columns, LON)) return 'facilities';
  return null;
}

/** Level of the first area: its level value, an HDX P-code column, or the file name. */
function detectLevel(props: Record<string, unknown> | null, columns: string[] | null, fileName: string): BoundaryLevel | null {
  if (props) {
    const normalized = Object.fromEntries(Object.entries(props).map(([k, v]) => [normalizeKey(k), v]));
    const key = LEVEL.find((k) => normalized[k] !== undefined && normalized[k] !== null && String(normalized[k]).trim() !== '');
    if (key) {
      const level = LEVEL_WORDS[normalizeKey(String(normalized[key]))];
      if (level) return level;
    }
  }
  const psgc = columns ? find(columns, PSGC) : null;
  if (psgc && PCODE_LEVEL[psgc]) return PCODE_LEVEL[psgc];
  const name = fileName.toLowerCase();
  if (/barangay|brgy/.test(name)) return 'barangay';
  if (/municip|cities|city/.test(name)) return 'municipality';
  if (/province/.test(name)) return 'province';
  if (/region/.test(name)) return 'region';
  return null;
}

/**
 * Reads the start of a file and reports what it is and whether it can be imported.
 * `forced`: the kind the destination dataset holds; `hint`: the kind to assume when the content does not tell.
 */
export async function inspectFile(file: File, opts: { forced?: DatasetKind | null; hint?: DatasetKind | null } = {}): Promise<FileCheck> {
  const ext = extensionOf(file.name);
  const format = FORMAT_BY_EXT[ext];
  const result: FileCheck = {
    format: format ?? 'csv',
    kind: opts.forced ?? null,
    detected: false,
    level: null,
    columns: null,
    definitive: false,
    geometry: null,
    fields: [],
    error: null,
    warnings: [],
  };
  if (!format) {
    result.error = `Not a data file GeoBayan can import (${ALL_EXTENSIONS.join(', ')}).`;
    return result;
  }
  if (file.size === 0) {
    result.error = 'This file is empty.';
    return result;
  }

  const head = (await file.slice(0, HEAD_BYTES).text()).replace(/^﻿/, '');
  const whole = file.size <= HEAD_BYTES;
  let props: Record<string, unknown> | null = null;

  if (format === 'csv') {
    const firstLine = head.split(/\r?\n/).find((l) => l.trim() !== '') ?? '';
    const header = splitCsvLine(firstLine);
    if (header.length <= 1 && /[;\t]/.test(firstLine)) {
      result.error = 'The columns are separated by semicolons or tabs. In Excel, use Save As > "CSV (Comma delimited)" and choose the new file.';
      return result;
    }
    result.columns = header.map(normalizeKey).filter(Boolean);
    result.definitive = true;
  } else if (format === 'geojson') {
    const crs = /"crs"\s*:\s*\{[\s\S]{0,400}?"name"\s*:\s*"([^"]+)"/.exec(head)?.[1];
    if (crs && !/4326|CRS84/i.test(crs)) {
      const code = /EPSG:+(\d+)/i.exec(crs)?.[1];
      result.error = `The file uses the ${code ? `EPSG:${code}` : crs} coordinate system. Save it again in WGS 84 (EPSG:4326), e.g. in QGIS with Export > Save Features As.`;
      return result;
    }
    result.geometry = GEOMETRY_TYPE.exec(head)?.[1] ?? null;
    props = firstFeatureProps(head);
    if (props) result.columns = Object.keys(props).map(normalizeKey).filter(Boolean);
    else if (whole && !/"Feature"/.test(head)) result.warnings.push('No GeoJSON features were found in this file.');
    if (file.size > GEOJSON_MAX_MB * 1024 * 1024) {
      result.warnings.push(`GeoJSON files over ${GEOJSON_MAX_MB} MB may be refused. Save it as GeoJSON lines (.geojsonl), or load it with the gis-processing tool.`);
    }
  } else {
    const line = head
      .split(/\r?\n/)
      .map((l) => l.replace(/^\u001e/, '').trim())
      .find(Boolean);
    try {
      const item = JSON.parse(line ?? '') as { type?: string; properties?: Record<string, unknown> | null; geometry?: { type?: string } | null };
      if (item.type === 'Feature') {
        props = item.properties ?? {};
        result.geometry = item.geometry?.type ?? null;
      } else {
        props = item as Record<string, unknown>;
      }
      result.columns = Object.keys(props).map(normalizeKey).filter(Boolean);
    } catch {
      /* first line longer than the sample: checked during the import */
    }
  }

  // --- what kind of data -------------------------------------------------------------
  const detected = detectKind(result.columns, result.geometry);
  if (opts.forced) {
    if (detected && detected !== opts.forced) {
      result.error = `This dataset holds ${KIND_NOUN[opts.forced]}, but the file looks like ${KIND_NOUN[detected]}.`;
      return result;
    }
    result.detected = detected === opts.forced;
  } else {
    result.kind = detected ?? opts.hint ?? null;
    result.detected = detected !== null;
  }
  const kind = result.kind;
  if (!kind) return result; // the user picks the kind
  if (!ACCEPT[kind].includes(ext)) {
    result.error = `${KIND_NOUN[kind].charAt(0).toUpperCase()}${KIND_NOUN[kind].slice(1)} can be imported from ${ACCEPT[kind].join(', ')} files, not ${ext}.`;
    return result;
  }
  if (kind === 'boundaries') result.level = detectLevel(props, result.columns, file.name);

  if (kind === 'boundaries' && result.geometry && !/Polygon/.test(result.geometry)) {
    result.warnings.push(`This file holds ${result.geometry} features, not area shapes. Boundaries need polygons; points belong in Facilities.`);
  }
  if (kind === 'facilities' && result.geometry && !/Point/.test(result.geometry)) {
    result.warnings.push(`${result.geometry} features are saved as their center point.`);
  }

  if (result.columns) {
    result.fields = fieldsFor(kind, result.columns, kind === 'facilities' ? result.geometry : null);
    for (const f of result.fields) {
      if (f.column || !f.required || f.option) continue;
      const message = MISSING[f.id];
      if (!message) continue;
      // A CSV header holds for every row; a first feature is only a sample.
      if (result.definitive) {
        result.error = message.all;
        break;
      }
      if (!result.warnings.includes(message.first)) result.warnings.push(message.first);
    }
  }
  return result;
}

/** The checks for one kind of data (kept for single-kind callers). */
export function checkFile(file: File, kind: DatasetKind): Promise<FileCheck> {
  return inspectFile(file, { forced: kind });
}

// ---------------------------------------------------------------------------
// Sample files (open in Excel, replace the rows, save as CSV)
// ---------------------------------------------------------------------------

const SAMPLES: Partial<Record<DatasetKind, { fileName: string; rows: string[] }>> = {
  facilities: {
    fileName: 'geobayan-facilities-sample.csv',
    rows: [
      'name,category,latitude,longitude,status,address',
      'Sample Barangay Health Station,health_center,10.7202,122.5621,operational,"Purok 1, Barangay Sample"',
      'Sample Elementary School,school,10.7255,122.5560,operational,Barangay Sample',
      'Sample Evacuation Center,evacuation_center,10.7181,122.5702,operational,Barangay Sample',
    ],
  },
  population: {
    fileName: 'geobayan-population-sample.csv',
    rows: ['psgc_code,name,population,households,year', '1234500001,Sample Barangay 1,4512,1103,2024', '1234500002,Sample Barangay 2,2870,701,2024'],
  },
};

export const hasSample = (kind: DatasetKind) => Boolean(SAMPLES[kind]);

export function downloadSample(kind: DatasetKind): void {
  const sample = SAMPLES[kind];
  if (!sample) return;
  // The BOM makes Excel open the file as UTF-8.
  const url = URL.createObjectURL(new Blob([`﻿${sample.rows.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = sample.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
