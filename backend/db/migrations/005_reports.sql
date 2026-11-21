-- 005_reports.sql
-- Saved analytical reports (the computed result is stored so a report is a
-- reproducible snapshot even after the underlying data changes).

CREATE TABLE reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text NOT NULL,
  report_type text NOT NULL CHECK (report_type IN ('area_profile', 'accessibility', 'gap_analysis', 'dataset_inventory')),
  parameters  jsonb NOT NULL DEFAULT '{}'::jsonb,
  result      jsonb NOT NULL,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reports_created_at_idx ON reports (created_at DESC);
