-- Barangay assignment for one slice of facility ids. Long imports call it slice by slice, so the database is
-- released between slices and sign-in, maps and other requests keep working while a large file is imported
-- (the embedded development database runs one statement at a time). Same rules as
-- assign_facility_admin_areas(p_dataset, true): the barangay polygon containing the point, else the nearest
-- barangay within ~1 km.
CREATE OR REPLACE FUNCTION assign_facility_admin_areas_range(p_dataset uuid, p_from bigint, p_to bigint)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  n_contained integer;
  n_snapped   integer;
BEGIN
  UPDATE facilities f
     SET barangay_psgc     = b.psgc_code,
         municipality_psgc = b.municipality_psgc,
         province_psgc     = b.province_psgc,
         region_psgc       = b.region_psgc
    FROM admin_boundaries b
   WHERE b.level = 'barangay'
     AND f.barangay_psgc IS NULL
     AND f.id BETWEEN p_from AND p_to
     AND (p_dataset IS NULL OR f.dataset_id = p_dataset)
     AND ST_Intersects(b.geom, f.geom);
  GET DIAGNOSTICS n_contained = ROW_COUNT;

  WITH unassigned AS (
    SELECT f.id,
           (SELECT b.psgc_code
              FROM admin_boundaries b
             WHERE b.level = 'barangay'
               AND b.geom && ST_Expand(f.geom, 0.01)
             ORDER BY b.geom <-> f.geom
             LIMIT 1) AS psgc_code
      FROM facilities f
     WHERE f.barangay_psgc IS NULL
       AND f.id BETWEEN p_from AND p_to
       AND (p_dataset IS NULL OR f.dataset_id = p_dataset)
  )
  UPDATE facilities f
     SET barangay_psgc     = b.psgc_code,
         municipality_psgc = b.municipality_psgc,
         province_psgc     = b.province_psgc,
         region_psgc       = b.region_psgc
    FROM unassigned u
    JOIN admin_boundaries b ON b.psgc_code = u.psgc_code
   WHERE f.id = u.id;
  GET DIAGNOSTICS n_snapped = ROW_COUNT;

  RETURN n_contained + n_snapped;
END;
$$;
