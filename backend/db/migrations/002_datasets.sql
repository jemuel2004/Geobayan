-- 002_datasets.sql
-- Dataset registry (provenance + licensing) and import job tracking.

CREATE TABLE datasets (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  description   text,
  kind          text NOT NULL CHECK (kind IN ('facilities', 'boundaries', 'population')),
  source_name   text,            -- e.g. 'OpenStreetMap contributors', 'PSA 2020 CPH'
  source_url    text,
  license       text,            -- e.g. 'ODbL-1.0', 'CC BY-IGO 3.0'
  attribution   text,            -- text that must accompany published data
  coverage_area text,            -- free text, e.g. 'Region VI - Western Visayas'
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'importing', 'ready', 'error')),
  is_published  boolean NOT NULL DEFAULT false,
  is_demo       boolean NOT NULL DEFAULT false,   -- synthetic sample data (never real-world)
  record_count  integer NOT NULL DEFAULT 0,
  quality       jsonb NOT NULL DEFAULT '{}'::jsonb, -- summary of the latest import/validation
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  published_at  timestamptz
);
CREATE INDEX datasets_kind_idx ON datasets (kind);
CREATE INDEX datasets_published_idx ON datasets (is_published) WHERE is_published;
CREATE TRIGGER datasets_set_updated_at BEFORE UPDATE ON datasets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE import_jobs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dataset_id      uuid NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  file_name       text NOT NULL,
  file_format     text NOT NULL CHECK (file_format IN ('csv', 'geojson', 'ndjson')),
  file_size       bigint,
  status          text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  options         jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_rows      integer NOT NULL DEFAULT 0,
  valid_rows      integer NOT NULL DEFAULT 0,
  inserted_rows   integer NOT NULL DEFAULT 0,
  updated_rows    integer NOT NULL DEFAULT 0,
  duplicate_rows  integer NOT NULL DEFAULT 0,
  invalid_rows    integer NOT NULL DEFAULT 0,
  fixed_rows      integer NOT NULL DEFAULT 0,  -- rows auto-corrected during cleaning
  errors          jsonb NOT NULL DEFAULT '[]'::jsonb,  -- sample of row-level problems
  duplicates      jsonb NOT NULL DEFAULT '[]'::jsonb,  -- sample of detected duplicates
  warnings        jsonb NOT NULL DEFAULT '[]'::jsonb,
  error_message   text,
  created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  started_at      timestamptz,
  finished_at     timestamptz
);
CREATE INDEX import_jobs_dataset_idx ON import_jobs (dataset_id, created_at DESC);
