import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { RawRecord } from '../src/modules/datasets/import/normalize.js';
import { readRecords } from '../src/modules/datasets/import/readers.js';

const dir = mkdtempSync(path.join(tmpdir(), 'geobayan-readers-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let n = 0;
async function readGeoJsonText(text: string): Promise<RawRecord[]> {
  n += 1;
  const file = path.join(dir, `file-${n}.geojson`);
  writeFileSync(file, text, 'utf8');
  const out: RawRecord[] = [];
  for await (const rec of readRecords(file, 'geojson', 50 * 1024 * 1024)) out.push(rec);
  return out;
}

const feature = (i: number, props: Record<string, unknown> = {}) => ({
  type: 'Feature',
  properties: { psgc_code: `PH${String(i).padStart(10, '0')}`, name: `Area ${i}`, ...props },
  geometry: { type: 'Point', coordinates: [121 + i / 1e5, 14 + i / 1e5] },
});

describe('GeoJSON reader (streamed feature by feature)', () => {
  it('reads every feature with its properties and geometry', async () => {
    const tricky = 'Brgy. "Quoted" {braces} [brackets], commas: \\ back\\slash and ñ';
    const doc = {
      type: 'FeatureCollection',
      name: 'test',
      crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
      features: [feature(1, { name: tricky, tags: { a: [1, 2, { b: '}' }] }, empty: null, n: -1.5e-3 }), feature(2), { type: 'Feature', properties: null, geometry: null }],
    };
    const recs = await readGeoJsonText(JSON.stringify(doc, null, 2));
    expect(recs).toHaveLength(3);
    expect(recs[0]).toEqual({ row: 1, props: { psgc_code: 'PH0000000001', name: tricky, tags: { a: [1, 2, { b: '}' }] }, empty: null, n: -1.5e-3 }, geometry: doc.features[0]!.geometry });
    expect(recs[1]!.row).toBe(2);
    expect(recs[2]).toEqual({ row: 3, props: {}, geometry: null });
  });

  it('gives the same records as parsing the whole file, also across read chunks', async () => {
    // Larger than one read chunk (1 MB), so features are split between chunks.
    const doc = { type: 'FeatureCollection', features: Array.from({ length: 12_000 }, (_, i) => feature(i, { note: 'x'.repeat(i % 50) })) };
    const recs = await readGeoJsonText(JSON.stringify(doc));
    expect(recs).toHaveLength(12_000);
    expect(recs.map((r) => r.props.psgc_code)).toEqual(doc.features.map((f) => f.properties.psgc_code));
    expect(recs[11_999]!.geometry).toEqual(doc.features[11_999]!.geometry);
  });

  it('accepts a byte-order mark and Windows line endings', async () => {
    const text = '﻿' + JSON.stringify({ type: 'FeatureCollection', features: [feature(1), feature(2)] }, null, 2).replace(/\n/g, '\r\n');
    expect(await readGeoJsonText(text)).toHaveLength(2);
  });

  it('reads a single Feature and a top-level array', async () => {
    expect(await readGeoJsonText(JSON.stringify(feature(7)))).toEqual([{ row: 1, props: feature(7).properties, geometry: feature(7).geometry }]);
    const plain = await readGeoJsonText(JSON.stringify([{ name: 'A', lat: 14, lon: 121 }, feature(2)]));
    expect(plain.map((r) => r.props.name)).toEqual(['A', 'Area 2']);
  });

  it('imports nothing from an empty collection', async () => {
    expect(await readGeoJsonText('{"type":"FeatureCollection","features":[]}')).toEqual([]);
    expect(await readGeoJsonText('[]')).toEqual([]);
  });

  it('refuses a projected coordinate system before reading any feature', async () => {
    const doc = { type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::3123' } }, features: [feature(1)] };
    await expect(readGeoJsonText(JSON.stringify(doc))).rejects.toThrow(/Reproject the file to WGS 84/);
  });

  it('refuses invalid JSON and documents that are not GeoJSON', async () => {
    await expect(readGeoJsonText('{"type":"FeatureCollection","features":[{"type":"Feature",')).rejects.toThrow(/not valid JSON/);
    await expect(readGeoJsonText('{"type":"FeatureCollection" "features":[]}')).rejects.toThrow(/not valid JSON/);
    await expect(readGeoJsonText('{"type":"Topology","objects":{}}')).rejects.toThrow(/Expected a GeoJSON FeatureCollection/);
    await expect(readGeoJsonText('{"type":"FeatureCollection","features":null}')).rejects.toThrow(/Expected a GeoJSON FeatureCollection/);
  });
});
