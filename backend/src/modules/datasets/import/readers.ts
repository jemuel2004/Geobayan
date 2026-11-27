import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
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

const CHUNK_CHARS = 1 << 20;
const invalidJson = (): never => {
  throw badRequest('The file is not valid JSON');
};

/**
 * Streams a JSON document item by item: the features of a FeatureCollection (or the items of a top-level array)
 * are parsed one at a time, so a large file never sits in memory as a whole. Parsing a 40 MB FeatureCollection in
 * one go takes several hundred MB, more than a small cloud server (e.g. Render's free 512 MB) has. The other
 * top-level members (type, crs, or a single Feature's properties and geometry) are small and are passed to
 * `onMember` as they are read; `seen.features` tells whether a "features" array was streamed.
 */
async function* streamJsonItems(
  filePath: string,
  onMember: (key: string, value: unknown) => void,
  seen: { features: boolean },
): AsyncGenerator<unknown> {
  const chunks = createReadStream(filePath, { encoding: 'utf8', highWaterMark: CHUNK_CHARS })[Symbol.asyncIterator]() as AsyncIterator<string>;
  let buf = '';
  let pos = 0;
  let mark = -1; // start of the value being read: kept when the next chunk is loaded
  let eof = false;

  /** Loads the next chunk and drops the text that is no longer needed. */
  const fill = async (): Promise<boolean> => {
    if (eof) return false;
    const next = await chunks.next();
    if (next.done) {
      eof = true;
      return false;
    }
    const keep = mark >= 0 ? mark : pos;
    buf = buf.slice(keep) + next.value;
    pos -= keep;
    if (mark >= 0) mark -= keep;
    return true;
  };

  /** The next non-blank character code (not consumed), or null at the end of the file. */
  const peek = async (): Promise<number | null> => {
    for (;;) {
      if (pos >= buf.length && !(await fill())) return null;
      const c = buf.charCodeAt(pos);
      // space, tab, LF, CR, and a byte-order mark at the start of the file
      if (c === 32 || c === 9 || c === 10 || c === 13 || c === 0xfeff) pos += 1;
      else return c;
    }
  };

  /** Reads one complete JSON value (object, array, string, number or literal) and parses it. */
  const readValue = async (): Promise<unknown> => {
    if ((await peek()) === null) invalidJson();
    mark = pos;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (;;) {
      if (pos >= buf.length && !(await fill())) {
        if (depth === 0 && !inString && pos > mark) break; // a number or literal at the very end
        invalidJson();
      }
      const c = buf.charCodeAt(pos);
      if (inString) {
        pos += 1;
        if (escaped) escaped = false;
        else if (c === 92) escaped = true; // backslash
        else if (c === 34) {
          inString = false; // closing quote
          if (depth === 0) break;
        }
        continue;
      }
      if (c === 34) {
        inString = true;
      } else if (c === 123 || c === 91) {
        depth += 1; // { [
      } else if (c === 125 || c === 93) {
        if (depth === 0) break; // } or ] right after a number or literal
        depth -= 1;
        if (depth === 0) {
          pos += 1;
          break;
        }
      } else if (depth === 0 && (c === 44 || c === 32 || c === 9 || c === 10 || c === 13)) {
        break; // , or blank after a number or literal
      }
      pos += 1;
    }
    const text = buf.slice(mark, pos);
    mark = -1;
    try {
      return JSON.parse(text);
    } catch {
      return invalidJson();
    }
  };

  /** The items of an array whose "[" was just read. */
  async function* arrayItems(): AsyncGenerator<unknown> {
    for (let first = true; ; first = false) {
      let c = await peek();
      if (c === 93) {
        pos += 1; // ]
        return;
      }
      if (!first) {
        if (c !== 44) invalidJson(); // ,
        pos += 1;
        c = await peek();
      }
      if (c === null) invalidJson();
      yield await readValue();
    }
  }

  try {
    const start = await peek();
    if (start === 91) {
      // A top-level array of features or plain records
      pos += 1;
      yield* arrayItems();
      return;
    }
    if (start !== 123) invalidJson(); // {
    pos += 1;
    for (let first = true; ; first = false) {
      let c = await peek();
      if (c === 125) break; // }
      if (!first) {
        if (c !== 44) invalidJson(); // ,
        pos += 1;
        c = await peek();
      }
      if (c !== 34) invalidJson(); // a member name
      const key = await readValue();
      if ((await peek()) !== 58) invalidJson(); // :
      pos += 1;
      if (key === 'features' && (await peek()) === 91) {
        pos += 1;
        seen.features = true;
        yield* arrayItems();
      } else {
        onMember(String(key), await readValue());
      }
    }
  } finally {
    await chunks.return?.();
  }
}

async function* readGeoJson(filePath: string, maxBytes: number): AsyncGenerator<RawRecord> {
  const { size } = await stat(filePath);
  if (size > maxBytes) {
    throw badRequest(
      `GeoJSON files larger than ${Math.round(maxBytes / 1024 / 1024)} MB must be uploaded as CSV or ` +
        'newline-delimited GeoJSON (.geojsonl), or loaded with the gis-processing pipeline.',
    );
  }
  // The coordinate system is checked as soon as "crs" is read; writers (GDAL, QGIS, geopandas) put it first.
  const members: Record<string, unknown> = {};
  const seen = { features: false };
  const onMember = (key: string, value: unknown) => {
    members[key] = value;
    if (key === 'crs') assertWgs84({ crs: value as { properties?: { name?: string } } });
  };
  let row = 0;
  for await (const item of streamJsonItems(filePath, onMember, seen)) {
    row += 1;
    yield toRecord(row, item);
  }
  if (row > 0 || (seen.features && members.type === 'FeatureCollection')) return;
  if (members.type === 'Feature') {
    yield toRecord(1, members);
    return;
  }
  // An empty top-level array has no members at all: nothing to import, as before.
  if (!Object.keys(members).length && !seen.features) return;
  throw badRequest('Expected a GeoJSON FeatureCollection');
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
