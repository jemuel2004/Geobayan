import type { Density } from '@/lib/types';
import { toWorld } from './scene';

/** What the columns show: all facilities, the residents, or the facilities of one group (its code). */
export type Metric = 'facilities' | 'residents' | (string & {});

/**
 * The key to the heights: three columns standing in the open sea, east of Luzon or west of it. Seen from the south
 * the eastern sea has the room, seen from the east the western one.
 */
export type KeySide = 'east' | 'west';
const KEY_PLACES: Record<KeySide, [number, number][]> = {
  east: [
    [124.95, 16.6],
    [125.75, 16.6],
    [126.55, 16.6],
  ],
  west: [
    [116.3, 14.9],
    [117.1, 14.9],
    [117.9, 14.9],
  ],
};

export interface Columns {
  x: Float32Array<ArrayBuffer>;
  y: Float32Array<ArrayBuffer>;
  /** Width of a cell in world units. */
  width: number;
  /** Cells of the data; the columns after them are the key, first in the eastern and then in the western sea. */
  cells: number;
}

const ALL_KEY_PLACES = [...KEY_PLACES.east, ...KEY_PLACES.west];
const keyStart = (side: KeySide) => (side === 'east' ? 0 : KEY_PLACES.east.length);

/** Number of the key's i-th column among all columns. */
export const keyColumn = (cells: number, side: KeySide, i: number) => cells + keyStart(side) + i;

/** Where the columns stand, in world units. */
export function columnsOf({ grid, cells }: Density): Columns {
  const x = new Float32Array(cells.length + ALL_KEY_PLACES.length);
  const y = new Float32Array(cells.length + ALL_KEY_PLACES.length);
  cells.forEach(([col, row], i) => {
    [x[i], y[i]] = toWorld(...cellCenter(grid, col, row));
  });
  ALL_KEY_PLACES.forEach((place, i) => {
    [x[cells.length + i], y[cells.length + i]] = toWorld(...place);
  });
  return { x, y, width: grid.width, cells: cells.length };
}

/** Longitude and latitude of the middle of a cell. */
function cellCenter(grid: Density['grid'], col: number, row: number): [number, number] {
  return [grid.lon + (col * grid.width) / 2 / grid.lonScale, grid.lat + (row * grid.width * Math.sqrt(3)) / 2];
}

/**
 * The number each cell shows. A cell outside every city and municipality is not part of the country and shows none: a
 * port across the border or a point out at sea that came along with the open map data.
 */
export function valuesOf(density: Density, metric: Metric): Float64Array {
  const group = density.groups.indexOf(metric);
  return Float64Array.from(density.cells, (cell) => {
    if (cell[2] < 0) return 0;
    if (metric === 'residents') return cell[3];
    if (group >= 0) return cell[4 + group];
    let sum = 0;
    for (let i = 4; i < cell.length; i += 1) sum += cell[i];
    return sum;
  });
}

const oneDigit = (n: number) => {
  const unit = 10 ** Math.floor(Math.log10(n));
  return Math.floor(n / unit) * unit;
};

/** Three round numbers for the key, from near the largest value down. */
export function keyValues(max: number): number[] {
  if (max < 8) return [max, Math.max(1, Math.round(max / 2)), 0].filter((v, i, all) => v > 0 && all.indexOf(v) === i);
  return [oneDigit(max), oneDigit(max / 4), oneDigit(Math.max(1, max / 40))].filter((v, i, all) => all.indexOf(v) === i);
}

/**
 * Heights as shares of the tallest column. They follow the square root of the number: a few city cells hold hundreds of
 * times more than a usual one, and on a plain scale everything outside Metro Manila would lie flat.
 */
export function levelsOf(values: ArrayLike<number>, max: number, key: number[], side: KeySide): Float32Array {
  const level = (n: number) => (n > 0 && max > 0 ? Math.max(0.006, Math.sqrt(n / max)) : 0);
  const out = new Float32Array(values.length + ALL_KEY_PLACES.length);
  for (let i = 0; i < values.length; i += 1) out[i] = level(values[i]);
  key.forEach((v, i) => (out[keyColumn(values.length, side, i)] = level(v)));
  return out;
}

/** The tallest columns that stand well apart from each other: they get a name on the model. */
export function landmarks(columns: Columns, values: ArrayLike<number>, count: number): number[] {
  const order = Array.from({ length: values.length }, (_, i) => i).sort((a, b) => values[b] - values[a]);
  const out: number[] = [];
  for (const i of order) {
    if (out.length === count || !(values[i] > 0)) break;
    if (out.every((j) => Math.hypot(columns.x[i] - columns.x[j], columns.y[i] - columns.y[j]) > 3.4)) out.push(i);
  }
  return out;
}
