import { query, queryOne } from '../../db/pool.js';
import { badRequest } from '../../utils/http-error.js';
import { toCsv } from '../../utils/csv.js';
import { buildCoverage } from '../accessibility/accessibility.service.js';
import { enrichAreaStats, getAreaStats } from '../analytics/analytics.service.js';
import { getAreaDetail, type Level } from '../boundaries/boundaries.service.js';
import { getCategories } from '../categories/categories.service.js';
import { computeGaps } from '../gaps/gaps.service.js';
import { getSetting } from '../settings/settings.service.js';

export const REPORT_TYPES = ['area_profile', 'accessibility', 'gap_analysis', 'dataset_inventory'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export interface ReportParams {
  area?: string;
  category?: string;
  categories?: string[];
  radius?: number;
}

const CHILD_LEVEL: Partial<Record<Level, Level>> = {
  region: 'province',
  province: 'municipality',
  municipality: 'barangay',
};

function requireArea(params: ReportParams): string {
  if (!params.area) throw badRequest('Select an area for this report');
  return params.area;
}

async function areaProfile(params: ReportParams) {
  const areaCode = requireArea(params);
  const detail = (await getAreaDetail(areaCode, false)) as Awaited<ReturnType<typeof getAreaDetail>> & {
    name: string;
    level: Level;
    population: number | null;
  };
  const categories = await getCategories();
  const counts = new Map((detail.facilityCounts as { categoryCode: string; count: number }[]).map((c) => [c.categoryCode, c.count]));
  const pop = detail.population;
  const inventory = categories.map((c) => {
    const count = counts.get(c.code) ?? 0;
    const needed = pop && c.populationPerFacility ? Math.ceil(pop / c.populationPerFacility) : null;
    return {
      code: c.code,
      category: c.name,
      group: c.groupName,
      count,
      per10k: pop ? Math.round((count / pop) * 10000 * 100) / 100 : null,
      populationPerFacilityThreshold: c.populationPerFacility,
      needed,
      shortfall: needed === null ? null : Math.max(needed - count, 0),
    };
  });

  const childLevel = CHILD_LEVEL[detail.level];
  const subAreas = childLevel
    ? enrichAreaStats(await getAreaStats({ level: childLevel, parent: areaCode, publicOnly: false }), categories).map((r) => ({
        psgcCode: r.psgcCode,
        name: r.name,
        population: r.population,
        areaKm2: r.areaKm2,
        density: r.density,
        facilities: r.facilities,
        facilitiesPer10k: r.facilitiesPer10k,
      }))
    : [];

  let underserved: unknown = null;
  if (detail.level !== 'barangay') {
    const gaps = await computeGaps({ area: areaCode });
    underserved = {
      categories: gaps.categories,
      summary: gaps.summary,
      top: gaps.rows.slice(0, 15).map(({ categories: _c, ...rest }) => rest),
    };
  }
  return { title: `Area profile - ${detail.name}`, result: { area: detail, inventory, childLevel: childLevel ?? null, subAreas, underserved } };
}

async function accessibilityReport(params: ReportParams) {
  const areaCode = requireArea(params);
  if (!params.category) throw badRequest('Select a facility category');
  const coverage = await buildCoverage(areaCode, params.category, params.radius);
  return {
    title: `Accessibility - ${coverage.category.name} - ${coverage.area.name}`,
    result: coverage,
  };
}

async function gapReport(params: ReportParams) {
  const areaCode = requireArea(params);
  const gaps = await computeGaps({ area: areaCode, categories: params.categories });
  return { title: `Underserved barangays - ${gaps.area.name}`, result: gaps };
}

async function datasetInventory() {
  const datasets = await query(
    `SELECT id, name, kind, source_name AS "sourceName", source_url AS "sourceUrl", license, attribution,
            coverage_area AS "coverageArea", record_count AS "recordCount", is_published AS "isPublished",
            is_demo AS "isDemo", status, quality, created_at AS "createdAt"
       FROM datasets ORDER BY kind, name`,
  );
  // Demo (synthetic) data never counts toward the acquisition target.
  const totals = await queryOne<{ facilities: number; boundaries: number; population: number }>(
    `SELECT
       (SELECT count(*) FROM facilities f LEFT JOIN datasets d ON d.id = f.dataset_id WHERE NOT COALESCE(d.is_demo, false)) AS facilities,
       (SELECT count(*) FROM admin_boundaries b LEFT JOIN datasets d ON d.id = b.dataset_id WHERE NOT COALESCE(d.is_demo, false)) AS boundaries,
       (SELECT count(*) FROM population_stats p LEFT JOIN datasets d ON d.id = p.dataset_id WHERE NOT COALESCE(d.is_demo, false)) AS population`,
  );
  const byCategory = await query(
    `SELECT c.name AS category, g.name AS "group", count(f.id) AS count
       FROM facility_categories c
       JOIN facility_groups g ON g.code = c.group_code
       LEFT JOIN facilities f ON f.category_code = c.code
                             AND NOT EXISTS (SELECT 1 FROM datasets d WHERE d.id = f.dataset_id AND d.is_demo)
      GROUP BY c.name, g.name, g.sort_order, c.sort_order ORDER BY g.sort_order, c.sort_order`,
  );
  const bySource = await query(
    `SELECT f.source, count(*) AS count FROM facilities f
      WHERE NOT EXISTS (SELECT 1 FROM datasets d WHERE d.id = f.dataset_id AND d.is_demo)
      GROUP BY f.source ORDER BY count DESC LIMIT 20`,
  );
  const byLevel = await query(
    `SELECT b.level, count(*) AS count FROM admin_boundaries b
      WHERE NOT EXISTS (SELECT 1 FROM datasets d WHERE d.id = b.dataset_id AND d.is_demo)
      GROUP BY b.level`,
  );
  const target = await getSetting('data.target_records');
  const total = (totals?.facilities ?? 0) + (totals?.boundaries ?? 0) + (totals?.population ?? 0);
  const missingLicense = (datasets.rows as { license: string | null; recordCount: number }[]).filter(
    (d) => !d.license && d.recordCount > 0,
  ).length;
  return {
    title: 'Dataset inventory and acquisition verification',
    result: {
      target,
      totals: { ...totals, total },
      targetMet: total >= target,
      progress: Math.min(total / target, 1),
      datasetsMissingLicense: missingLicense,
      byCategory: byCategory.rows,
      bySource: bySource.rows,
      byLevel: byLevel.rows,
      datasets: datasets.rows,
      note:
        'Counts are measured from the database at generation time and exclude synthetic demo datasets. ' +
        'Records = facility points + administrative boundary polygons + population records.',
    },
  };
}

export async function buildReport(type: ReportType, params: ReportParams) {
  switch (type) {
    case 'area_profile':
      return areaProfile(params);
    case 'accessibility':
      return accessibilityReport(params);
    case 'gap_analysis':
      return gapReport(params);
    case 'dataset_inventory':
      return datasetInventory();
  }
}

/** Main table of a stored report as CSV. */
export function reportCsv(type: ReportType, result: Record<string, unknown>): string {
  switch (type) {
    case 'area_profile':
      return toCsv(result.inventory as Record<string, unknown>[], [
        { key: 'category', label: 'Category' },
        { key: 'group', label: 'Group' },
        { key: 'count', label: 'Facilities' },
        { key: 'per10k', label: 'Per 10,000 people' },
        { key: 'populationPerFacilityThreshold', label: 'Planning threshold (people per facility)' },
        { key: 'needed', label: 'Needed by threshold' },
        { key: 'shortfall', label: 'Shortfall' },
      ]);
    case 'accessibility':
      return toCsv(result.rows as Record<string, unknown>[], [
        { key: 'psgcCode', label: 'PSGC' },
        { key: 'name', label: 'Barangay' },
        { key: 'municipalityName', label: 'City/Municipality' },
        { key: 'population', label: 'Population' },
        { key: 'nearestName', label: 'Nearest facility' },
        { key: 'distanceM', label: 'Distance (m)' },
        { key: 'withinRadiusCount', label: 'Facilities within radius' },
        { key: 'insideCount', label: 'Facilities inside barangay' },
      ]);
    case 'gap_analysis':
      return toCsv(result.rows as Record<string, unknown>[], [
        { key: 'rank', label: 'Rank' },
        { key: 'psgcCode', label: 'PSGC' },
        { key: 'name', label: 'Barangay' },
        { key: 'municipalityName', label: 'City/Municipality' },
        { key: 'population', label: 'Population' },
        { key: 'index', label: 'Underserved index' },
        { key: 'needClass', label: 'Need' },
        { key: 'distanceScore', label: 'Distance component' },
        { key: 'supplyScore', label: 'Supply component' },
        { key: 'populationScore', label: 'Population component' },
      ]);
    case 'dataset_inventory':
      return toCsv(result.datasets as Record<string, unknown>[], [
        { key: 'name', label: 'Dataset' },
        { key: 'kind', label: 'Kind' },
        { key: 'recordCount', label: 'Records' },
        { key: 'sourceName', label: 'Source' },
        { key: 'sourceUrl', label: 'Source URL' },
        { key: 'license', label: 'License' },
        { key: 'coverageArea', label: 'Coverage' },
        { key: 'isPublished', label: 'Published' },
        { key: 'isDemo', label: 'Demo data' },
      ]);
  }
}
