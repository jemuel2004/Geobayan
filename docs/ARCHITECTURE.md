# Architecture

GeoBayan has three independently deployable parts around one PostgreSQL/PostGIS database.

| Part | Technology | Responsibility |
|---|---|---|
| `frontend/` | Next.js 16, React 19, TypeScript, Tailwind CSS 4, MapLibre GL 6, Recharts 3, SWR | Public portal and admin portal (browser application) |
| `backend/` | Node.js, Express 5, TypeScript, node-postgres, zod | REST API, authentication and roles, imports, spatial analysis, vector tiles, reports; owns the database schema |
| `gis-processing/` | Python 3.12, GeoPandas, Shapely 2, pyproj, psycopg 3, pyosmium | Batch extraction (OpenStreetMap), cleaning, de-duplication, national loads, batch analysis, data inventory |
| Database | PostgreSQL 14+ with PostGIS 3.3+, `pg_trgm`, `btree_gist` | Storage, spatial indexes, spatial SQL functions |

## Request flow

1. The browser loads the frontend (static pages plus client-side views).
2. Views call the API on the website's own address, `/api`, with `fetch` (SWR caching); Next.js forwards those calls to `NEXT_PUBLIC_API_URL` (a rewrite in `next.config.ts`, no API routes). Admin requests carry the HttpOnly session cookie, a first-party cookie thanks to the forwarding; public requests use `/api/public/*` and need no sign-in. Large uploads (dataset imports) go to the API directly with a 10-minute upload pass (`POST /auth/upload-pass`), so the forwarding's size and time limits never apply to them; public images also load directly.
3. Maps request vector tiles from `/api/(public/)tiles/facilities/{z}/{x}/{y}.pbf` (PostGIS `ST_AsMVT`): public maps straight from the API, like public images; admin maps on the website's address, so their tiles carry the session cookie. If the database cannot produce vector tiles, `/api/public/config` reports it and the map loads GeoJSON for the current view instead.
4. The backend validates input (zod), runs parameterised SQL, and returns JSON.

The frontend never connects to the database, and the pipeline never calls the API: they share the database schema, which only the backend migrations change.

## Backend modules (`backend/src/modules`)

| Module | Purpose |
|---|---|
| `auth`, `users` | Sign-in (bcrypt + JWT), password change, user management (admin) |
| `datasets` | Dataset registry (source, license, attribution), publish/unpublish, file imports |
| `datasets/import` | Readers (CSV, GeoJSON, GeoJSON Lines), cleaning rules, facility/population/boundary importers, job queue |
| `facilities` | Facility CRUD, search, bbox GeoJSON, barangay assignment |
| `boundaries` | Area lists, children, search, profiles, simplified GeoJSON with population and facility counts |
| `tiles` | Mapbox Vector Tiles: grid clusters at low zoom, points from zoom 11 |
| `analytics` | Dashboard overview, distribution per area |
| `accessibility` | Nearest-facility distances, coverage, 2SFCA, service areas, nearest-from-point |
| `gaps` | Underserved Index (`scoring.ts` is pure and unit-tested) |
| `reports` | Area profile, accessibility, gap analysis and dataset inventory reports; CSV export |
| `public` | Read-only portal API (published datasets only) |
| `settings`, `categories`, `audit` | System settings (incl. the custom logo), planning thresholds, audit log |
| `media` | Uploaded images (profile pictures, logo, facility photos): format and size checked from the file bytes (`image-info.ts`, unit-tested), stored in the database |

## Database schema (`backend/db/migrations`)

| Table / object | Content |
|---|---|
| `users`, `audit_logs`, `system_settings` | Accounts and roles (with `avatar_id`), accountability trail, configuration |
| `media` | Uploaded images as `bytea` (type, size, SHA-256): API instances stay stateless and need no shared disk |
| `datasets`, `import_jobs` | Provenance and licensing; import history with validation results |
| `admin_boundaries` | PSGC areas: level, hierarchy codes, MultiPolygon, representative point, area |
| `population_stats` | Population (and households) per PSGC code and census year |
| `mv_area_population` | Materialised latest population per area (reported or aggregated from barangays) |
| `facility_groups`, `facility_categories` | Taxonomy, OSM tag mapping, service radius, people-per-facility threshold |
| `facilities` | Points with category, status, verification, attributes (JSONB), assigned PSGC codes |
| `staging_facilities` | Unlogged staging table for set-based de-duplication and barangay lookup during imports |
| `reports` | Stored report results (reproducible snapshots) |
| `assign_facility_admin_areas_range()` | Barangay assignment for one slice of facility ids: the polygon containing the point, else the nearest barangay within ~1 km, looked up point by point through the boundary index (`assign_facility_admin_areas()` runs it over all facilities) |
| `rebuild_boundary_hierarchy()` | Fills ancestor codes and parents from the PSGC hierarchy |
| `refresh_area_population()` | Refreshes the population roll-up |

Key indexes: GiST on facility points, on `(category_code, geom)` for category-filtered nearest-neighbour search (btree_gist), on boundary polygons and representative points; trigram indexes on names; B-tree indexes on PSGC hierarchy columns.

## Imports

1. The file is stored temporarily and a job is queued (one import at a time, so de-duplication always sees committed data). Several files can wait in the queue (batch import); a waiting file can be cancelled.
2. Records are streamed, cleaned and validated in Node.js; valid rows go to `staging_facilities` in batches of 1,000.
3. The staged rows are merged in slices of 500. For each slice, short set-based statements resolve every row as *update* (same source and ID), *duplicate* (same category, within the radius, similar name: within the file or against the database) or *insert*, and look up its barangay (and municipality, province, region) on the staged row.
4. The slice's updates and inserts are then written in one short transaction with the area codes already set, so each facility is written once (a second update pass would rewrite every row in all ten facility indexes).
5. While it runs, the job shows its phase (reading, saving, linking, finishing) and progress; when done it keeps counts, a sample of rejected rows and duplicates, and warnings.

Work over many rows is always done in slices (merging, linking facilities after a boundary import, re-assigning facilities, deleting a dataset, clearing staged rows), so no single statement runs much longer than half a second. This matters most for the embedded development database (PGlite), which runs one statement at a time: one statement over 100,000 rows would hold up sign-in and maps for minutes. If the server restarts during an import, the rows saved so far are kept, the dataset's record count is refreshed, and uploading the file again finishes it (with duplicate checking on, saved rows are not added twice).

The pipeline follows the same model with GeoPandas for cleaning and `COPY` + upsert for loading, and records its runs in the same import history.

## Performance

- **Vector tiles** keep the map fast with 100,000+ points: below zoom 11 the server aggregates points into a 16 × 16 grid per tile; tiles are cacheable (public tiles for 5 minutes).
- **Nearest-neighbour** queries use the GiST KNN operator and refine five candidates on the spheroid.
- **Analyses are scoped** to an area (up to 8,000 barangays per request) and cached in memory; any data change (import, edit, publish, settings) invalidates the cache.
- **Boundaries** are simplified per level before being sent as GeoJSON.

## Security

- Passwords hashed with bcrypt (cost 12); JWT sessions (default 8 h); the user is re-checked on every request, so disabled accounts lose access immediately.
- Roles: **admin** (everything, incl. users, settings and publishing), **planner** (imports, facility edits, analyses), **viewer** (read-only analysis and reports).
- All SQL is parameterised; dynamic identifiers come from fixed allow-lists. Input is validated with zod.
- Rate limits on sign-in and public endpoints; Helmet security headers; CORS restricted to configured frontend origins.
- The public API exposes only published datasets; boundaries and census population are treated as public reference data.
- Every change (sign-in, import, publish, edit, delete, settings) is written to the audit log.
- The sign-in is an HttpOnly, Secure, `SameSite=Lax` cookie (`__Host-` prefix on HTTPS) that page scripts cannot read; a second, readable cookie (`geobayan_signed_in`) only tells the pages someone is signed in. Changes must come from an origin in `CORS_ORIGINS` (origin check), the second lock against cross-site request forgery after `SameSite`. Scripts and tools sign in with a Bearer token instead. Keep the frontend free of third-party scripts, and serve both parts over HTTPS.

## Frontend structure (`frontend/src`)

- `app/` contains routes only (`(public)/…`, `login`, `admin/…`); each page renders a view from `features/`.
- `features/` holds page views grouped by feature (dashboard, map, datasets, facilities, analysis, reports, users, settings, audit, public).
- `components/map/` wraps MapLibre: `MapView` (context, plus the basemap picker on every map), `FacilityLayer` (vector tiles or GeoJSON fallback, at most three highlighted groups), `ChoroplethLayer`, `OverlayLayer`, legends. Basemaps (`lib/basemaps.ts`): Streets (the deployment's own style), Satellite and Hybrid (Esri World Imagery), Terrain (OpenTopoMap), Light and Dark (Esri canvas). Switching swaps only the basemap layers under the data; the choice is remembered per browser, and the default is set in *Settings > Map*.
- Imports (`features/datasets/import-dialog.tsx`, *Datasets > Import data*) take one file, many files or whole folders. Each file is read in the browser first (`file-check.ts`, mirroring the backend rules): its kind is recognised (polygons = boundaries, points = facilities, codes + population = population), the boundary level read, and the columns checked. Files are sorted into the load order (regions → provinces → cities/municipalities → barangays → population → facilities), grouped into one dataset per kind, uploaded one by one, and imported by the server's queue one at a time; the window can be closed once everything is uploaded. Waiting files can be cancelled, and the Datasets page shows running imports (`import-queue-panel.tsx`). A setup guide shows the load order until each kind holds data.
- Settings live under `/admin/settings/<section>` (profile, password, branding, portal, map, analysis, categories, data quality, maintenance), each a separate page with its own unsaved-changes bar.
- Profile pictures and the logo go through an editor (`components/ui/image-editor-dialog.tsx`): drag, pinch/wheel zoom, rotate, aspect presets for logos, live previews. Nothing is uploaded until **Save**; removing asks for confirmation. Images are then cropped and resized in the browser (`lib/image.ts`, high-quality step-down scaling): profile pictures at the crop's real resolution up to 1024 × 1024 (WebP), logos losslessly as PNG up to 1024 px (SVGs rendered sharp).
- `components/charts/` wraps Recharts following the data-visualization rules in `lib/palette.ts`: one color for nominal bars, ordered blues for ordered bins, reserved status colors with icons and labels, and a table view for every chart.
- `lib/api.ts` is the only place that talks to the API.
