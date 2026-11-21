import { query } from '../../db/pool.js';

export interface Category {
  code: string;
  groupCode: string;
  groupName: string;
  name: string;
  description: string | null;
  serviceRadiusM: number;
  populationPerFacility: number | null;
  osmTags: string[];
  sortOrder: number;
  isActive: boolean;
}

let cache: { at: number; list: Category[] } | null = null;
const TTL_MS = 60_000;

export async function getCategories(): Promise<Category[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.list;
  const r = await query<Category>(
    `SELECT c.code, c.group_code AS "groupCode", g.name AS "groupName", c.name, c.description,
            c.service_radius_m AS "serviceRadiusM", c.population_per_facility AS "populationPerFacility",
            c.osm_tags AS "osmTags", c.sort_order AS "sortOrder", c.is_active AS "isActive"
       FROM facility_categories c
       JOIN facility_groups g ON g.code = c.group_code
      ORDER BY g.sort_order, c.sort_order`,
  );
  cache = { at: Date.now(), list: r.rows };
  return r.rows;
}

export function invalidateCategoryCache(): void {
  cache = null;
}

export async function getCategoryMap(): Promise<Map<string, Category>> {
  return new Map((await getCategories()).map((c) => [c.code, c]));
}

export async function getGroups(): Promise<{ code: string; name: string; description: string | null; sortOrder: number }[]> {
  const r = await query<{ code: string; name: string; description: string | null; sortOrder: number }>(
    'SELECT code, name, description, sort_order AS "sortOrder" FROM facility_groups ORDER BY sort_order',
  );
  return r.rows;
}
