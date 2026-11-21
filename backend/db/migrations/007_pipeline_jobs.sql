-- 007_pipeline_jobs.sql
-- Lets the gis-processing pipeline (Python) record its loads in the same
-- import history as admin-portal uploads.

ALTER TABLE import_jobs DROP CONSTRAINT IF EXISTS import_jobs_file_format_check;
ALTER TABLE import_jobs
  ADD CONSTRAINT import_jobs_file_format_check
  CHECK (file_format IN ('csv', 'geojson', 'ndjson', 'pipeline'));
