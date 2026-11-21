-- 010_fast_facility_import.sql
-- Large facility files import several times faster and never hold up other requests:
--  * staged rows get their barangay (and its municipality, province and region) before they are saved, so
--    each facility is written once, with its area codes, instead of being inserted and then updated again
--    (every update rewrites the row in all ten facility indexes);
--  * the barangay of a point is looked up point by point through the boundary index (LATERAL). Joining
--    whole tables let the planner pick a plan that was about 7 times slower on 42,000 barangays;
--  * import jobs report what they are doing and how far they are, so a long import shows its progress.

ALTER TABLE staging_facilities
  ADD COLUMN barangay_psgc     text,
  ADD COLUMN municipality_psgc text,
  ADD COLUMN province_psgc     text,
  ADD COLUMN region_psgc       text;

ALTER TABLE import_jobs
  ADD COLUMN phase          text CHECK (phase IN ('reading', 'saving', 'linking', 'finishing')),
  ADD COLUMN progress_done  integer NOT NULL DEFAULT 0,  -- work done in the current phase (rows, facilities)
  ADD COLUMN progress_total integer NOT NULL DEFAULT 0;  -- work to do in the current phase (0 = unknown)

-- Links one slice of facility ids to the barangay polygon containing them, else the nearest barangay within
-- ~1 km (coastal facilities, simplified boundaries). Only facilities without a barangay by default;
-- p_only_missing = false recomputes all of them (Settings > Maintenance). Rows are written only when a code
-- changes. Returns how many facilities got a barangay.
DROP FUNCTION IF EXISTS assign_facility_admin_areas_range(uuid, bigint, bigint);
CREATE FUNCTION assign_facility_admin_areas_range(
  p_dataset uuid, p_from bigint, p_to bigint, p_only_missing boolean DEFAULT true)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_linked integer;
BEGIN
  WITH found AS MATERIALIZED (
    SELECT f.id, COALESCE(inside.code, nearest.code) AS code
      FROM facilities f
      LEFT JOIN LATERAL (
        SELECT b.psgc_code AS code
          FROM admin_boundaries b
         WHERE b.level = 'barangay' AND b.geom && f.geom AND ST_Intersects(b.geom, f.geom)
         LIMIT 1) inside ON true
      LEFT JOIN LATERAL (
        SELECT b.psgc_code AS code
          FROM admin_boundaries b
         WHERE inside.code IS NULL AND b.level = 'barangay' AND b.geom && ST_Expand(f.geom, 0.01)
         ORDER BY b.geom <-> f.geom
         LIMIT 1) nearest ON true
     WHERE f.id BETWEEN p_from AND p_to
       AND (p_dataset IS NULL OR f.dataset_id = p_dataset)
       AND (NOT p_only_missing OR f.barangay_psgc IS NULL)
  ),
  changed AS (
    UPDATE facilities f
       SET barangay_psgc     = b.psgc_code,
           municipality_psgc = b.municipality_psgc,
           province_psgc     = b.province_psgc,
           region_psgc       = b.region_psgc
      FROM found LEFT JOIN admin_boundaries b ON b.psgc_code = found.code
     WHERE f.id = found.id
       AND (found.code IS NOT NULL OR NOT p_only_missing)
       AND (f.barangay_psgc     IS DISTINCT FROM b.psgc_code
         OR f.municipality_psgc IS DISTINCT FROM b.municipality_psgc
         OR f.province_psgc     IS DISTINCT FROM b.province_psgc
         OR f.region_psgc       IS DISTINCT FROM b.region_psgc)
    RETURNING f.barangay_psgc
  )
  SELECT count(*) FILTER (WHERE barangay_psgc IS NOT NULL) INTO v_linked FROM changed;
  RETURN v_linked;
END;
$$;

-- The whole-table version (demo data) now uses the same rule in one call. The API links large sets slice by
-- slice instead, so the database is released between slices.
CREATE OR REPLACE FUNCTION assign_facility_admin_areas(p_dataset uuid DEFAULT NULL, p_only_missing boolean DEFAULT true)
RETURNS integer
LANGUAGE sql AS $$
  SELECT assign_facility_admin_areas_range(p_dataset, 0, 9223372036854775807, p_only_missing);
$$;
