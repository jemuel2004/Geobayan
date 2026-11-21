-- 003_geography.sql
-- Administrative boundaries keyed by PSGC code, census population, and the
-- area-population rollup used by every analysis.

CREATE TABLE admin_boundaries (
  psgc_code         text PRIMARY KEY,
  name              text NOT NULL,
  level             text NOT NULL CHECK (level IN ('region', 'province', 'municipality', 'barangay')),
  geo_type          text,         -- PSGC geographic level as published (Reg, Prov, City, Mun, SubMun, Bgy ...)
  parent_psgc       text,
  region_psgc       text,         -- denormalised ancestor codes for fast filtering
  province_psgc     text,
  municipality_psgc text,
  area_km2          double precision,
  geom              geometry(MultiPolygon, 4326),
  centroid          geometry(Point, 4326),  -- ST_PointOnSurface: always inside the polygon
  source            text,
  dataset_id        uuid REFERENCES datasets(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_boundaries_level_idx ON admin_boundaries (level);
CREATE INDEX admin_boundaries_parent_idx ON admin_boundaries (parent_psgc);
CREATE INDEX admin_boundaries_region_idx ON admin_boundaries (region_psgc, level);
CREATE INDEX admin_boundaries_province_idx ON admin_boundaries (province_psgc, level);
CREATE INDEX admin_boundaries_municipality_idx ON admin_boundaries (municipality_psgc, level);
CREATE INDEX admin_boundaries_geom_gix ON admin_boundaries USING gist (geom);
CREATE INDEX admin_boundaries_centroid_gix ON admin_boundaries USING gist (centroid);
CREATE INDEX admin_boundaries_name_trgm_idx ON admin_boundaries USING gin (name gin_trgm_ops);

-- Derive representative point and area whenever the geometry changes.
CREATE OR REPLACE FUNCTION admin_boundaries_derive() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.geom IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.geom IS DISTINCT FROM OLD.geom) THEN
    NEW.centroid := ST_PointOnSurface(NEW.geom);
    NEW.area_km2 := ST_Area(NEW.geom::geography) / 1000000.0;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER admin_boundaries_derive_trg BEFORE INSERT OR UPDATE ON admin_boundaries
  FOR EACH ROW EXECUTE FUNCTION admin_boundaries_derive();

-- Fills missing ancestor codes / parents from the parent chain so analyses can
-- filter any level by any ancestor with a single indexed column.
CREATE OR REPLACE FUNCTION rebuild_boundary_hierarchy() RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  lvl text;
BEGIN
  UPDATE admin_boundaries SET region_psgc = psgc_code
   WHERE level = 'region' AND region_psgc IS DISTINCT FROM psgc_code;
  UPDATE admin_boundaries SET province_psgc = psgc_code
   WHERE level = 'province' AND province_psgc IS DISTINCT FROM psgc_code;
  UPDATE admin_boundaries SET municipality_psgc = psgc_code
   WHERE level = 'municipality' AND municipality_psgc IS DISTINCT FROM psgc_code;

  -- Inherit ancestor codes top-down from the declared parent.
  FOREACH lvl IN ARRAY ARRAY['province', 'municipality', 'barangay'] LOOP
    UPDATE admin_boundaries c
       SET region_psgc       = COALESCE(c.region_psgc, p.region_psgc),
           province_psgc     = COALESCE(c.province_psgc, p.province_psgc),
           municipality_psgc = CASE WHEN c.level = 'barangay'
                                    THEN COALESCE(c.municipality_psgc, p.municipality_psgc)
                                    ELSE c.municipality_psgc END
      FROM admin_boundaries p
     WHERE c.level = lvl
       AND p.psgc_code = c.parent_psgc
       AND (c.region_psgc IS NULL OR c.province_psgc IS NULL
            OR (c.level = 'barangay' AND c.municipality_psgc IS NULL));
  END LOOP;

  -- Derive a missing parent from the ancestor codes.
  UPDATE admin_boundaries
     SET parent_psgc = CASE level
                         WHEN 'barangay'     THEN municipality_psgc
                         WHEN 'municipality' THEN COALESCE(province_psgc, region_psgc)
                         WHEN 'province'     THEN region_psgc
                       END
   WHERE parent_psgc IS NULL AND level <> 'region';
END;
$$;

-- ---------------------------------------------------------------------------
-- Census population (PSA CPH/POPCEN). Multiple years may coexist.
-- No FK to admin_boundaries on purpose: population can be loaded before
-- boundaries, and unmatched codes are reported by the importer instead.
-- ---------------------------------------------------------------------------
CREATE TABLE population_stats (
  psgc_code  text NOT NULL,
  year       smallint NOT NULL CHECK (year BETWEEN 1900 AND 2100),
  population integer NOT NULL CHECK (population >= 0),
  households integer CHECK (households >= 0),
  source     text,
  dataset_id uuid REFERENCES datasets(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (psgc_code, year)
);
CREATE INDEX population_stats_dataset_idx ON population_stats (dataset_id);

-- Latest population per area. Uses the area's own census figure when present,
-- otherwise the sum of its barangays ("aggregated").
CREATE MATERIALIZED VIEW mv_area_population AS
WITH latest AS (
  SELECT DISTINCT ON (psgc_code) psgc_code, year, population, households
  FROM population_stats
  ORDER BY psgc_code, year DESC
),
bgy AS (
  SELECT b.region_psgc, b.province_psgc, b.municipality_psgc,
         l.population, l.households, l.year
  FROM admin_boundaries b
  JOIN latest l ON l.psgc_code = b.psgc_code
  WHERE b.level = 'barangay'
),
rollup AS (
  SELECT psgc_code, sum(population) AS population, sum(households) AS households, max(year) AS year
  FROM (
    SELECT municipality_psgc AS psgc_code, population, households, year FROM bgy WHERE municipality_psgc IS NOT NULL
    UNION ALL
    SELECT province_psgc, population, households, year FROM bgy WHERE province_psgc IS NOT NULL
    UNION ALL
    SELECT region_psgc, population, households, year FROM bgy WHERE region_psgc IS NOT NULL
  ) x
  GROUP BY psgc_code
)
SELECT a.psgc_code,
       a.level,
       COALESCE(l.population, r.population)::bigint AS population,
       COALESCE(l.households, r.households)::bigint AS households,
       COALESCE(l.year, r.year)::int AS census_year,
       CASE WHEN l.population IS NOT NULL THEN 'reported'
            WHEN r.population IS NOT NULL THEN 'aggregated' END AS basis
FROM admin_boundaries a
LEFT JOIN latest l ON l.psgc_code = a.psgc_code
LEFT JOIN rollup r ON r.psgc_code = a.psgc_code;

CREATE UNIQUE INDEX mv_area_population_pk ON mv_area_population (psgc_code);
CREATE INDEX mv_area_population_level_idx ON mv_area_population (level);

CREATE OR REPLACE FUNCTION refresh_area_population() RETURNS void
LANGUAGE sql AS $$
  REFRESH MATERIALIZED VIEW mv_area_population;
$$;
