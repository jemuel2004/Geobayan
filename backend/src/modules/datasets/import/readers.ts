import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { parse as parseCsv } from 'csv-parse';
import { badRequest } from '../../../utils/http-error.js';
import type { GeoJsonGeometry, Props, RawRecord } from './normalize.js';

export type FileFormat = 'csv' | 'geojson' | 'ndjson';

export function detectFormat(fileName: string): FileFormat | null {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  if (ext === 'csv' || ext === 'txt') return 'csv';
  if (ext === 'geojson' || ext === 'json') return 'geojson';
  if (['ndjson', 'geojsonl', 'geojsons', 'geojsonseq', 'jsonl'].includes(ext)) return 'ndjson';
  return null;
}

function dedupeHeader(header: string[]): string[] {
  const seen = new Map<string, number>();
  return header.map((h) => {
    const base = h.trim() || 'column';
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

async function* readCsv(filePath: string): AsyncGenerator<RawRecord> {
  const parser = createReadStream(filePath).pipe(
    parseCsv({
      columns: (header: string[]) => dedupeHeader(header),
      bom: true,
      trim: true,
      skip_empty_lines: true,
      relax_column_count: true,
      relax_quotes: true,
    }),
  );
  let row = 0;
  for await (const record of parser as AsyncIterable<Props>) {
    row += 1;
    yield { row, props: record, geometry: null };
  }
}

function assertWgs84(collection: { crs?: { properties?: { name?: string } } }): void {
  const name = collection.crs?.properties?.name;
  if (name && !/4326|CRS84/i.test(name)) {
    throw badRequest(`GeoJSON uses ${name}. Reproject the file to WGS 84 (EPSG:4326) before uploading.`);
  }
}

function toRecord(row: number, item: unknown): RawRecord {
  const obj = (item ?? {}) as { type?: string; properties?: Props | null; geometry?: GeoJsonGeometry | null };
  if (obj.type === 'Feature') {
    return { row, props: obj.properties ?? {}, geometry: obj.geometry ?? null };
  }
  // JSON Lines of plain records (e.g. {"name": "...", "lat": .., "lon": ..})
  return { row, props: (obj as Props) ?? {}, geometry: null };
}

async function* readGeoJson(filePath: string, maxBytes: number): AsyncGenerator<RawRecord> {
  const { size } = await stat(filePath);
  if (size > maxBytes) {
    throw badRequest(
      `GeoJSON files larger than ${Math.round(maxBytes / 1024 / 1024)} MB must be uploaded as CSV or ` +
        'newline-delimited GeoJSON (.geojsonl), or loaded with the gis-processing pipeline.',
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    throw badRequest('The file is not valid JSON');
  }
  const doc = json as { type?: string; features?: unknown[]; crs?: { properties?: { name?: string } } };
  assertWgs84(doc);
  if (doc.type === 'FeatureCollection' && Array.isArray(doc.features)) {
    for (let i = 0; i < doc.features.length; i += 1) yield toRecord(i + 1, doc.features[i]);
  } else if (doc.type === 'Feature') {
    yield toRecord(1, doc);
  } else if (Array.isArray(json)) {
    for (let i = 0; i < json.length; i += 1) yield toRecord(i + 1, json[i]);
  } else {
    throw badRequest('Expected a GeoJSON FeatureCollection');
  }
}

async function* readNdjson(filePath: string): AsyncGenerator<RawRecord> {
  const lines = createInterface({ input: createReadStream(filePath, 'utf8'), crlfDelay: Infinity });
  let row = 0;
  for await (const rawLine of lines) {
    // GeoJSONSeq (RFC 8142) prefixes records with the ASCII record separator.
    const line = rawLine.replace(/^\u001e/, '').trim();
    if (!line) continue;
    row += 1;
    let item: unknown;
    try {
      item = JSON.parse(line);
    } catch {
      yield { row, props: { __parse_error: true }, geometry: null };
      continue;
    }
    yield toRecord(row, item);
  }
}

export function readRecords(filePath: string, format: FileFormat, geojsonMaxBytes: number): AsyncGenerator<RawRecord> {
  switch (format) {
    case 'csv':
      return readCsv(filePath);
    case 'geojson':
      return readGeoJson(filePath, geojsonMaxBytes);
    case 'ndjson':
      return readNdjson(filePath);
  }
}

/** Collects at most `limit` row-level messages for the job report. */
export class IssueLog<T extends { row: number }> {
  readonly items: T[] = [];
  count = 0;
  constructor(private readonly limit = 200) {}
  push(item: T): void {
    this.count += 1;
    if (this.items.length < this.limit) this.items.push(item);
  }
}
