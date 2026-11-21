import { describe, expect, it } from 'vitest';
import { classify, distanceScore, percentRanks, scoreGaps, supplyIndex, type BarangayInput } from '../src/modules/gaps/scoring.js';

const weights = { distance: 0.45, supply: 0.35, population: 0.2 };
const thresholds = { high: 0.6, moderate: 0.35 };

describe('components', () => {
  it('scales distance against the service radius and caps at twice the radius', () => {
    expect(distanceScore(0, 3000)).toBe(0);
    expect(distanceScore(3000, 3000)).toBe(0.5);
    expect(distanceScore(9000, 3000)).toBe(1);
    expect(distanceScore(null, 3000)).toBe(1); // no facility at all
  });

  it('expresses 2SFCA supply relative to the planning threshold', () => {
    expect(supplyIndex(1 / 5000, 5000)).toBeCloseTo(1);
    expect(supplyIndex(null, 5000)).toBe(0);
    expect(supplyIndex(0.001, null)).toBeNull();
  });

  it('computes percent ranks with ties and nulls (same as SQL percent_rank)', () => {
    // sorted known values: 10, 20, 30, 30 -> (rank - 1) / (n - 1)
    const ranks = percentRanks([10, 30, 20, null, 30]);
    expect(ranks[0]).toBe(0);
    expect(ranks[1]).toBeCloseTo(2 / 3);
    expect(ranks[2]).toBeCloseTo(1 / 3);
    expect(ranks[3]).toBeNull();
    expect(ranks[4]).toBeCloseTo(2 / 3);
  });

  it('classifies need levels', () => {
    expect(classify(0.7, thresholds)).toBe('high');
    expect(classify(0.4, thresholds)).toBe('moderate');
    expect(classify(0.1, thresholds)).toBe('low');
  });
});

describe('scoreGaps', () => {
  const make = (psgcCode: string, population: number | null, distanceM: number | null, accessRatio: number | null): BarangayInput => ({
    psgcCode,
    name: psgcCode,
    municipalityName: 'Test',
    population,
    categories: [{ code: 'health_center', radiusM: 3000, populationPerFacility: 5000, distanceM, accessRatio }],
  });

  it('ranks a remote, unserved, populous barangay first', () => {
    const rows = scoreGaps(
      [make('served', 2000, 300, 1 / 4000), make('remote', 6000, 12000, null), make('middle', 4000, 3500, 1 / 20000)],
      weights,
      thresholds,
    );
    expect(rows.map((r) => r.psgcCode)).toEqual(['remote', 'middle', 'served']);
    expect(rows[0]!.needClass).toBe('high');
    expect(rows[2]!.needClass).toBe('low');
    expect(rows[0]!.rank).toBe(1);
  });

  it('drops components without data and renormalizes the weights', () => {
    const [row] = scoreGaps([make('nopop', null, 6000, null)], weights, thresholds);
    // Only the distance component is available: index equals the distance score.
    expect(row!.supplyScore).toBeNull();
    expect(row!.populationScore).toBeNull();
    expect(row!.index).toBe(1);
  });
});
