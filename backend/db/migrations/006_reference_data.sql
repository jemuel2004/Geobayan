-- 006_reference_data.sql
-- Facility taxonomy and default system settings.
--
-- IMPORTANT: service_radius_m / population_per_facility below are configurable
-- PLANNING DEFAULTS for analysis, not official government standards. Each LGU
-- should review them (Admin portal > Settings > Categories) against the current
-- DOH, DepEd, BFP, PNP, DILG and NDRRMC guidelines that apply to them.

INSERT INTO facility_groups (code, name, description, sort_order) VALUES
  ('health',     'Health',                 'Hospitals, health centers, clinics and pharmacies', 1),
  ('education',  'Education',              'Schools, day care centers, colleges and libraries', 2),
  ('safety',     'Safety & Emergency',     'Fire, police and disaster risk reduction facilities', 3),
  ('government', 'Government & Civic',     'Municipal and barangay halls, government offices, post offices', 4),
  ('commerce',   'Commerce & Finance',     'Public markets, banks and ATMs', 5),
  ('transport',  'Transport',              'Bus and jeepney terminals, stations, ports', 6),
  ('utilities',  'Water & Utilities',      'Drinking water points and wells', 7),
  ('social',     'Social & Community',     'Community centers and social welfare facilities', 8);

INSERT INTO facility_categories
  (code, group_code, name, description, service_radius_m, population_per_facility, osm_tags, sort_order)
VALUES
  ('hospital',           'health',     'Hospital',                         'General and specialty hospitals (public and private).',                  10000, NULL,  '{amenity=hospital,healthcare=hospital}', 10),
  ('health_center',      'health',     'Health Center / Clinic',           'Rural health units, barangay health stations, clinics and doctors.',      3000,  5000,  '{amenity=clinic,amenity=doctors,healthcare=clinic,healthcare=centre,healthcare=doctor}', 11),
  ('pharmacy',           'health',     'Pharmacy',                         'Drugstores and botika.',                                                  2000,  NULL,  '{amenity=pharmacy,healthcare=pharmacy}', 12),
  ('school',             'education',  'School',                           'Elementary and secondary schools.',                                       3000,  NULL,  '{amenity=school}', 20),
  ('kindergarten',       'education',  'Day Care / Kindergarten',          'Day care centers, child development centers and kindergartens.',          1000,  NULL,  '{amenity=kindergarten,amenity=childcare}', 21),
  ('college',            'education',  'College / University',             'Higher education institutions.',                                          20000, NULL,  '{amenity=college,amenity=university}', 22),
  ('library',            'education',  'Library',                          'Public libraries and reading centers.',                                   5000,  NULL,  '{amenity=library}', 23),
  ('fire_station',       'safety',     'Fire Station',                     'Fire stations and sub-stations.',                                         5000,  NULL,  '{amenity=fire_station}', 30),
  ('police',             'safety',     'Police Station',                   'Police stations and community precincts.',                                5000,  NULL,  '{amenity=police}', 31),
  ('evacuation_center',  'safety',     'Evacuation Center',                'Designated evacuation centers and assembly points.',                      2000,  NULL,  '{emergency=assembly_point,evacuation_center=yes}', 32),
  ('government_office',  'government', 'Government Office / Barangay Hall','Municipal/city halls, barangay halls and government offices.',             3000,  NULL,  '{amenity=townhall,office=government}', 40),
  ('post_office',        'government', 'Post Office',                      'Post offices.',                                                           10000, NULL,  '{amenity=post_office}', 41),
  ('market',             'commerce',   'Public Market',                    'Public markets (palengke).',                                              5000,  NULL,  '{amenity=marketplace}', 50),
  ('bank',               'commerce',   'Bank / ATM',                       'Banks, rural banks and ATMs.',                                            5000,  NULL,  '{amenity=bank,amenity=atm}', 51),
  ('transport_terminal', 'transport',  'Transport Terminal / Station',     'Bus, jeepney and UV Express terminals; rail stations.',                   5000,  NULL,  '{amenity=bus_station,public_transport=station}', 60),
  ('port',               'transport',  'Port / Ferry Terminal',            'Seaports and ferry terminals.',                                           30000, NULL,  '{amenity=ferry_terminal}', 61),
  ('water_point',        'utilities',  'Water Point',                      'Public drinking water points, water stations and wells.',                 500,   NULL,  '{amenity=drinking_water,amenity=water_point,man_made=water_well}', 70),
  ('community_center',   'social',     'Community Center',                 'Multi-purpose halls and community centers.',                              3000,  NULL,  '{amenity=community_centre}', 80),
  ('social_facility',    'social',     'Social Welfare Facility',          'Social welfare and development facilities.',                              10000, NULL,  '{amenity=social_facility}', 81);

INSERT INTO system_settings (key, value, description, is_public) VALUES
  ('portal.enabled',        'true'::jsonb,                                         'Whether the public portal is available to citizens.', true),
  ('portal.site_name',      '"GeoBayan"'::jsonb,                                   'Name shown in the portal header.', true),
  ('portal.tagline',        '"Community infrastructure accessibility for Philippine LGUs"'::jsonb, 'Short description shown on the public home page.', true),
  ('portal.announcement',   '""'::jsonb,                                           'Optional banner message on the public portal (empty = hidden).', true),
  ('map.default_view',      '{"center": [122.0, 12.3], "zoom": 5}'::jsonb,         'Initial map center [lng, lat] and zoom.', true),
  ('analysis.gap_weights',  '{"distance": 0.45, "supply": 0.35, "population": 0.2}'::jsonb, 'Weights of the Underserved Index components.', false),
  ('analysis.gap_thresholds', '{"high": 0.6, "moderate": 0.35}'::jsonb,           'Underserved Index cut-offs for High / Moderate need.', false),
  ('analysis.essential_categories', '["hospital", "health_center", "school", "evacuation_center", "fire_station", "police"]'::jsonb, 'Default categories used by gap analysis and area profiles.', false),
  ('data.duplicate_radius_m', '30'::jsonb,                                         'Two facilities of the same category closer than this (meters) are duplicate candidates.', false),
  ('data.duplicate_name_similarity', '0.6'::jsonb,                                 'Minimum trigram name similarity (0-1) for duplicate candidates.', false),
  ('data.target_records',   '100000'::jsonb,                                       'Data acquisition target used by the dataset inventory report.', false);
