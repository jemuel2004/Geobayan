import { env } from '../../config/env.js';
import { badRequest } from '../../utils/http-error.js';
import { computeBarangayAccess } from '../accessibility/accessibility.service.js';
import { resolveArea } from '../boundaries/boundaries.service.js';
import { getCategoryMap, type Category } from '../categories/categories.service.js';
import { getSetting } from '../settings/settings.service.js';
import { scoreGaps, type BarangayInput, type BarangayGap, type GapWeights } from './scoring.js';

export async function computeGaps(opts: { area: string; categories?: string[]; weights?: Partial<GapWeights> }) {
  const area = await resolveArea(opts.area);
  if (area.level === 'barangay') throw badRequest('Choose a city/municipality, province or region to compare barangays');

  const catMap = await getCategoryMap();
  const codes = opts.categories?.length ? opts.categories : await getSetting('analysis.essential_categories');
  const categories: Category[] = [];
  for (const code of codes) {
    const c = catMap.get(code);
    if (!c) throw badRequest(`Unknown category "${code}"`);
    categories.push(c);
  }
  const weights: GapWeights = { ...(await getSetting('analysis.gap_weights')), ...opts.weights };
  const thresholds = await getSetting('analysis.gap_thresholds');

  // At most two categories at a time (one with a single-connection database): each is a spatial query, and the rest
  // of the site keeps its connections.
  const perCategory = await mapLimit(categories, env.DB_POOL_MAX > 2 ? 2 : 1, (c) => computeBarangayAccess(area, c, c.serviceRadiusM));

  const inputs = new Map<string, BarangayInput>();
  perCategory.forEach((rows, i) => {
    const c = categories[i]!;
    for (const r of rows) {
      let input = inputs.get(r.psgcCode);
      if (!input) {
        input = { psgcCode: r.psgcCode, name: r.name, municipalityName: r.municipalityName, population: r.population, categories: [] };
        inputs.set(r.psgcCode, input);
      }
      input.categories.push({
        code: c.code,
        radiusM: c.serviceRadiusM,
        populationPerFacility: c.populationPerFacility,
        distanceM: r.distanceM,
        accessRatio: r.accessRatio,
      });
    }
  });

  const rows = scoreGaps([...inputs.values()], weights, thresholds);
  return {
    area,
    categories: categories.map((c) => ({
      code: c.code,
      name: c.name,
      serviceRadiusM: c.serviceRadiusM,
      populationPerFacility: c.populationPerFacility,
    })),
    weights,
    thresholds,
    summary: summarizeGaps(rows, categories),
    byMunicipality: area.level === 'municipality' ? [] : gapsByMunicipality(rows),
    rows,
  };
}

/** Maps over items with at most `limit` calls running at once; results keep the input order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function summarizeGaps(rows: BarangayGap[], categories: Category[]) {
  const counts = { high: 0, moderate: 0, low: 0 };
  const population = { high: 0, moderate: 0, low: 0 };
  for (const r of rows) {
    counts[r.needClass] += 1;
    population[r.needClass] += r.population ?? 0;
  }
  const perCategory = categories.map((c) => {
    const details = rows.map((r) => r.categories.find((d) => d.code === c.code)).filter((d) => d !== undefined);
    const beyond = details.filter((d) => !d.withinRadius);
    return {
      code: c.code,
      name: c.name,
      barangaysBeyondRadius: beyond.length,
      shareBeyondRadius: details.length ? beyond.length / details.length : null,
    };
  });
  return {
    barangays: rows.length,
    counts,
    population,
    meanIndex: rows.length ? Math.round((rows.reduce((s, r) => s + r.index, 0) / rows.length) * 1000) / 1000 : null,
    perCategory,
  };
}

function gapsByMunicipality(rows: BarangayGap[]) {
  const groups = new Map<string, BarangayGap[]>();
  for (const r of rows) {
    const key = r.municipalityName ?? 'Unassigned';
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()]
    .map(([name, list]) => ({
      name,
      barangays: list.length,
      high: list.filter((r) => r.needClass === 'high').length,
      meanIndex: Math.round((list.reduce((s, r) => s + r.index, 0) / list.length) * 1000) / 1000,
    }))
    .sort((a, b) => b.meanIndex - a.meanIndex);
}
