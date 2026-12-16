import { beforeAll, describe, expect, it } from 'vitest';

// The module reads the configuration when imported: set what it needs first (a backend/.env does not override it).
process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:5432/test';
process.env.JWT_SECRET ??= 'unit-test-secret-not-used-anywhere-else';

let densityCell: typeof import('../src/modules/analytics/density.service.js').densityCell;
let placeName: typeof import('../src/modules/analytics/density.service.js').placeName;
let grid: typeof import('../src/modules/analytics/density.service.js').DENSITY_GRID;

beforeAll(async () => {
  ({ densityCell, placeName, DENSITY_GRID: grid } = await import('../src/modules/analytics/density.service.js'));
});

/** Center of a cell, in degrees. */
const center = ({ col, row }: { col: number; row: number }) => ({
  lon: grid.lon + (col * grid.width) / 2 / grid.lonScale,
  lat: grid.lat + (row * grid.width * Math.sqrt(3)) / 2,
});

describe('densityCell', () => {
  it('puts the center of a cell in that cell', () => {
    for (const cell of [{ col: 0, row: 0 }, { col: 3, row: 5 }, { col: -7, row: 1 }, { col: 20, row: -44 }]) {
      const p = center(cell);
      expect(densityCell(p.lon, p.lat)).toEqual(cell);
    }
  });

  it('always picks the nearest center, so cells are regular hexagons', () => {
    for (let i = 0; i < 4000; i += 1) {
      const lon = 117 + ((i * 0.6180339887) % 1) * 9.5;
      const lat = 4.5 + ((i * 0.7548776662) % 1) * 16.5;
      const cell = densityCell(lon, lat);
      const distance = (c: { col: number; row: number }) => {
        const p = center(c);
        return Math.hypot((lon - p.lon) * grid.lonScale, lat - p.lat);
      };
      const own = distance(cell);
      expect(own).toBeLessThanOrEqual(grid.width / Math.sqrt(3) + 1e-9); // center to corner
      for (const [dc, dr] of [[2, 0], [-2, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        expect(own).toBeLessThanOrEqual(distance({ col: cell.col + dc, row: cell.row + dr }) + 1e-9);
      }
    }
  });
});

describe('placeName', () => {
  it('drops remarks in parentheses and names the province', () => {
    expect(placeName('Cebu City (Capital)', 'Cebu')).toBe('Cebu City, Cebu');
    expect(placeName('General Santos City (Dadiangas)', 'South Cotabato')).toBe('General Santos City, South Cotabato');
  });

  it('calls the districts of the capital region Metro Manila', () => {
    expect(placeName('Quezon City', 'Metropolitan Manila Second District')).toBe('Quezon City, Metro Manila');
  });

  it('does not repeat a name or invent a province', () => {
    expect(placeName('Isabela City', null)).toBe('Isabela City');
    expect(placeName('Batanes', 'Batanes')).toBe('Batanes');
  });
});
