-- Barangay representative points with an index of their own. The accessibility and gap analyses look up the
-- barangays around each facility thousands of times per request; with only the general centroid index the planner
-- ANDed it with the level index (about 47,000 entries) on every lookup, which was most of the analysis time.
CREATE INDEX IF NOT EXISTS admin_boundaries_barangay_centroid_gix
  ON admin_boundaries USING gist (centroid)
  WHERE level = 'barangay';

ANALYZE admin_boundaries;
