import { describe, expect, it } from 'vitest';
import {
  buildCategoryResolver,
  normalizeBoundary,
  normalizeFacility,
  normalizePopulation,
  normalizePsgc,
  normalizeStatus,
  representativePoint,
  type RawRecord,
} from '../src/modules/datasets/import/normalize.js';

const categories = [
  { code: 'health_center', name: 'Health Center / Clinic', osmTags: ['amenity=clinic', 'healthcare=centre'] },
  { code: 'school', name: 'School', osmTags: ['amenity=school'] },
  { code: 'government_office', name: 'Government Office / Barangay Hall', osmTags: ['amenity=townhall'] },
];
const resolveCategory = buildCategoryResolver(categories);
const ctx = { resolveCategory, defaultSource: 'upload' };
const rec = (props: Record<string, unknown>, geometry: RawRecord['geometry'] = null): RawRecord => ({ row: 1, props, geometry });

describe('category resolution', () => {
  it('matches codes, names, OSM tags and local aliases', () => {
    expect(resolveCategory('school')).toBe('school');
    expect(resolveCategory('Health Center / Clinic')).toBe('health_center');
    expect(resolveCategory('clinic')).toBe('health_center');
    expect(resolveCategory('amenity=townhall')).toBe('government_office');
    expect(resolveCategory('BHS')).toBe('health_center');
    expect(resolveCategory('Barangay Hall')).toBe('government_office');
    expect(resolveCategory('spaceport')).toBeNull();
  });
});

describe('normalizeFacility', () => {
  it('accepts a clean CSV row', () => {
    const r = normalizeFacility(rec({ Name: '  San Isidro   BHS ', Category: 'BHS', Latitude: '14.5995', Longitude: '120.9842' }), ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ name: 'San Isidro BHS', categoryCode: 'health_center', lat: 14.5995, lon: 120.9842, status: 'operational' });
    expect(r.fixes).toContain('extra whitespace removed from name');
  });

  it('auto-corrects swapped latitude/longitude', () => {
    const r = normalizeFacility(rec({ name: 'X', category: 'school', lat: '121.05', lon: '14.6' }), ctx);
    expect(r.ok && r.value.lon === 121.05 && r.value.lat === 14.6).toBe(true);
    expect(r.ok && r.fixes).toContain('latitude/longitude were swapped');
  });

  it('rejects points outside the Philippines and projected coordinates', () => {
    expect(normalizeFacility(rec({ name: 'X', category: 'school', lat: '35.68', lon: '139.69' }), ctx).ok).toBe(false);
    const utm = normalizeFacility(rec({ name: 'X', category: 'school', x: '500123', y: '1612345' }), ctx);
    expect(utm.ok).toBe(false);
    expect(!utm.ok && utm.error).toMatch(/projected/);
  });

  it('requires a category unless a default is given', () => {
    expect(normalizeFacility(rec({ name: 'X', lat: '14.6', lon: '121' }), ctx).ok).toBe(false);
    const r = normalizeFacility(rec({ name: 'X', lat: '14.6', lon: '121' }), { ...ctx, defaultCategory: 'school' });
    expect(r.ok && r.value.categoryCode).toBe('school');
  });

  it('uses GeoJSON geometry and polygon centroids', () => {
    const square = {
      type: 'Polygon',
      coordinates: [[[121, 14], [121.002, 14], [121.002, 14.002], [121, 14.002], [121, 14]]],
    };
    const r = normalizeFacility(rec({ name: 'School', amenity: 'school' }, square), ctx);
    expect(r.ok && r.value.lon).toBeCloseTo(121.001, 6);
    expect(r.ok && r.value.lat).toBeCloseTo(14.001, 6);
  });

  it('keeps unknown columns as attributes and maps status values', () => {
    const r = normalizeFacility(rec({ name: 'X', category: 'school', lat: '14.6', lon: '121', status: 'Closed', ownership: 'Public' }), ctx);
    expect(r.ok && r.value.status).toBe('non_operational');
    expect(r.ok && r.value.attributes).toEqual({ ownership: 'Public' });
  });
});

describe('population and PSGC', () => {
  it('normalizes P-codes and thousands separators', () => {
    expect(normalizePsgc('PH0102801001')).toBe('0102801001');
    const r = normalizePopulation(rec({ PSGC: '0102801001', Population: '12,345' }), 2020);
    expect(r.ok && r.value).toEqual({ psgcCode: '0102801001', year: 2020, population: 12345, households: null });
  });

  it('requires a census year', () => {
    expect(normalizePopulation(rec({ psgc: '0102801001', population: '100' })).ok).toBe(false);
  });
});

describe('boundaries', () => {
  const polygon = { type: 'Polygon', coordinates: [[[121, 14], [121.01, 14], [121.01, 14.01], [121, 14]]] };

  it('infers level and parent from HDX-style P-code columns', () => {
    const r = normalizeBoundary(rec({ ADM4_PCODE: 'PH0102801001', ADM4_EN: 'Barangay 1', ADM3_PCODE: 'PH0102801000' }, polygon));
    expect(r.ok && r.value).toMatchObject({ psgcCode: '0102801001', level: 'barangay', parentPsgc: '0102801000' });
  });

  it('rejects non-polygon geometry', () => {
    expect(normalizeBoundary(rec({ psgc: '01', name: 'R', level: 'region' }, { type: 'Point', coordinates: [121, 14] })).ok).toBe(false);
  });
});

describe('helpers', () => {
  it('maps status aliases', () => {
    expect(normalizeStatus('Under Construction')).toBe('under_construction');
    expect(normalizeStatus('weird')).toBe('unknown');
    expect(normalizeStatus('')).toBeNull();
  });

  it('finds representative points for lines', () => {
    expect(representativePoint({ type: 'LineString', coordinates: [[121, 14], [121.5, 14.5], [122, 15]] })).toEqual([121.5, 14.5]);
  });
});
