-- 004_facilities.sql
-- Facility taxonomy, facility points, staging area for imports and the
-- spatial-join helper that assigns facilities to barangays.

CREATE TABLE facility_groups (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  description text,
  sort_order  integer NOT NULL DEFAULT 0
);

-- service_radius_m and population_per_facility are PLANNING THRESHOLDS used by
-- the accessibility and gap analyses. Defaults are configurable placeholders and
-- must be reviewed against current DOH / DepEd / BFP / DILG standards by the LGU.
CREATE TABLE facility_categories (
  code                    text PRIMARY KEY,
  group_code              text NOT NULL REFERENCES facility_groups(code) ON UPDATE CASCADE,
  name                    text NOT NULL,
  description             text,
  service_radius_m        integer NOT NULL DEFAULT 2000 CHECK (service_radius_m BETWEEN 50 AND 200000),
  population_per_facility integer CHECK (population_per_facility > 0),
  osm_tags                text[] NOT NULL DEFAULT '{}',  -- OSM tags mapped into this category (documentation + import aliases)
  sort_order              integer NOT NULL DEFAULT 0,
  is_active               boolean NOT NULL DEFAULT true,
  updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX facility_categories_group_idx ON facility_categories (group_code);
CREATE TRIGGER facility_categories_set_updated_at BEFORE UPDATE ON facility_categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE facilities (
  id                bigserial PRIMARY KEY,
  dataset_id        uuid REFERENCES datasets(id) ON DELETE CASCADE,
  category_code     text NOT NULL REFERENCES facility_categories(code) ON UPDATE CASCADE,
  name              text,
  source            text NOT NULL DEFAULT 'manual',  -- e.g. 'osm', 'lgu-upload', 'manual'
  source_id         text,                             -- e.g. 'node/123456789'
  address           text,
  status            text NOT NULL DEFAULT 'operational'
                    CHECK (status IN ('operational', 'non_operational', 'under_construction', 'unknown')),
  is_verified       boolean NOT NULL DEFAULT false,
  capacity          integer CHECK (capacity >= 0),    -- beds, classrooms, evacuees... (category specific)
  attributes        jsonb NOT NULL DEFAULT '{}'::jsonb,
  barangay_psgc     text,
  municipality_psgc text,
  province_psgc     text,
  region_psgc       text,
  geom              geometry(Point, 4326) NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX facilities_source_key ON facilities (source, source_id) WHERE source_id IS NOT NULL;
CREATE INDEX facilities_geom_gix ON facilities USING gist (geom);
CREATE INDEX facilities_category_geom_gix ON facilities USING gist (category_code, geom);
CREATE INDEX facilities_category_idx ON facilities (category_code);
CREATE INDEX facilities_dataset_idx ON facilities (dataset_id);
CREATE INDEX facilities_barangay_idx ON facilities (barangay_psgc, category_code);
CREATE INDEX facilities_municipality_idx ON facilities (municipality_psgc, category_code);
CREATE INDEX facilities_province_idx ON facilities (province_psgc, category_code);
CREATE INDEX facilities_region_idx ON facilities (region_psgc, category_code);
CREATE INDEX facilities_name_trgm_idx ON facilities USING gin (name gin_trgm_ops);
CREATE TRIGGER facilities_set_updated_at BEFORE UPDATE ON facilities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Rows of an upload are staged here, de-duplicated with set-based SQL and then
-- merged into facilities. UNLOGGED: transient data, no WAL overhead.
CREATE UNLOGGED TABLE staging_facilities (
  job_id        uuid NOT NULL,
  row_num       integer NOT NULL,
  category_code text NOT NULL,
  name          text,
  source        text NOT NULL,
  source_id     text,
  address       text,
  status        text,
  capacity      integer,
  attributes    jsonb,
  geom          geometry(Point, 4326) NOT NULL,
  resolution    text,     -- insert | update | duplicate
  match_id      bigint,   -- existing facility matched (update / duplicate)
  dup_of_row    integer,  -- earlier row in the same file (duplicate)
  PRIMARY KEY (job_id, row_num)
);
CREATE INDEX staging_facilities_geom_gix ON staging_facilities USING gist (geom);

-- Assigns facilities to the barangay polygon containing them (and its
-- ancestors). Points just outside every polygon (coastal facilities, simplified
-- boundaries) snap to the nearest barangay within ~1 km.
CREATE OR REPLACE FUNCTION assign_facility_admin_areas(p_dataset uuid DEFAULT NULL, p_only_missing boolean DEFAULT true)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  n_contained integer;
  n_snapped   integer;
BEGIN
  IF NOT p_only_missing THEN
    UPDATE facilities
       SET barangay_psgc = NULL, municipality_psgc = NULL, province_psgc = NULL, region_psgc = NULL
     WHERE p_dataset IS NULL OR dataset_id = p_dataset;
  END IF;

  UPDATE facilities f
     SET barangay_psgc     = b.psgc_code,
         municipality_psgc = b.municipality_psgc,
         province_psgc     = b.province_psgc,
         region_psgc       = b.region_psgc
    FROM admin_boundaries b
   WHERE b.level = 'barangay'
     AND f.barangay_psgc IS NULL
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
