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
3. Maps request the facilities as vector tiles from `/api/(public/)tiles/facilities/{z}/{x}/{y}.pbf`: public maps straight from the API, like public images; admin maps on the website's address, so their tiles carry the session cookie. PostGIS writes the tiles itself (`ST_AsMVT`); where it was built without protobuf, as in the embedded development database, the API writes the same rows as a tile (`utils/vector-tile.ts`), so the maps are the same everywhere.
4. The backend validates input (zod), runs parameterised SQL, and returns JSON.

The frontend never connects to the database, and the pipeline never calls the API: they share the database schema, which only the backend migrations change.

## Backend modules (`backend/src/modules`)

| Module | Purpose |
|---|---|
| `auth`, `users` | Sign-in (bcrypt + JWT), password change, user management (admin) |
| `datasets` | Dataset registry (source, license, attribution), publish/unpublish, file imports |
| `datasets/import` | Readers (CSV, GeoJSON, GeoJSON Lines), cleaning rules, facility/population/boundary importers, job queue |
| `facilities` | Facility CRUD, search, bbox GeoJSON, CSV of an area, barangay assignment |
| `boundaries` | Area lists, children, search, profiles, simplified GeoJSON with population and facility counts |
| `tiles` | Mapbox Vector Tiles: counted groups at low zoom, single facilities from zoom 11; on request only some categories or one area |
| `analytics` | Dashboard overview, distribution per area, and the country as a honeycomb of 12 km cells for the 3D model (`density.service.ts`) |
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

- **Vector tiles** keep the map fast with 100,000+ points: below zoom 11 the server counts the facilities in service in an 8 × 8 grid per tile; tiles are cacheable (public tiles for 5 minutes).
- **Nearest-neighbour** queries use the GiST KNN operator and refine five candidates on the spheroid.
- **Analyses are scoped** to an area (up to 8,000 barangays per request) and cached in memory; any data change (import, edit, publish, settings) invalidates the cache. Equal requests at the same moment share one computation, and visitors of the portal never wait for a routine recount: they get the last result while the new one is computed.
- **Shared answers**: the portal's figures, shapes and downloads are the same for everyone and say so (`utils/shared-answer.ts`): a CDN may reuse them for 1 to 5 minutes, and for up to a day while it fetches a fresh copy. Vercel does this for `/api/public/*` only (`headers` in `next.config.ts`), so many visitors cost the API one request, and the portal can open while a sleeping API wakes up. Answers behind the sign-in are never kept there.
- **A sleeping or restarting API**: the pages repeat what they read from `/public` for up to 70 seconds while only the forwarding in front of the API answers (`insist` in `frontend/src/lib/api.ts`), and a note says that the server is starting. After that they say what is missing, with a button that asks for exactly that again. Heavier requests of the admin portal are never repeated by themselves.
- **Boundaries** are simplified per level before being sent as GeoJSON.
- **The 3D model** of the country needs one picture of 34 KB (coast and relief) and one answer of about 50 KB (compressed); all columns are drawn in one call. It rests when it is out of view and draws fewer pixels where the pictures come too slowly.
- **First view**: the pages are static files with the text in them. Maps and models load afterwards, in boxes that have their size already, and those far down a page only when somebody scrolls to them.

## Security

- Passwords hashed with bcrypt (cost 12); JWT sessions (default 8 h); the user is re-checked on every request, so disabled accounts lose access immediately.
- Roles: **admin** (everything, incl. users, settings and publishing), **planner** (imports, facility edits, analyses), **viewer** (read-only analysis and reports).
- All SQL is parameterised; dynamic identifiers come from fixed allow-lists. Input is validated with zod.
- Rate limits on sign-in and public endpoints; Helmet security headers. Any website may read the published data (`/api/public`, reading only, without cookies); everything else answers only the configured frontend origins (CORS).
- The website sends a Content Security Policy and related headers of its own (`frontend/next.config.ts`): scripts, styles and forms only from itself, no plugins, no access to camera or microphone. Pictures and data may come from any https address, because the basemaps do. The sign-in page and the admin portal never open inside a frame; the public pages may, so that an LGU can embed them.
- Texts in CSV files that a spreadsheet would run as a formula are written as plain text.
- The public API exposes only published datasets; boundaries and census population are treated as public reference data.
- Every change (sign-in, import, publish, edit, delete, settings) is written to the audit log.
- The sign-in is an HttpOnly, Secure, `SameSite=Lax` cookie (`__Host-` prefix on HTTPS) that page scripts cannot read; a second, readable cookie (`geobayan_signed_in`) only tells the pages someone is signed in. Changes must come from an origin in `CORS_ORIGINS` (origin check), the second lock against cross-site request forgery after `SameSite`. Only the API can remove the session cookie, so the browser asks again when signing out could not reach it: for a minute, and then with the next page. Scripts and tools sign in with a Bearer token instead. Keep the frontend free of third-party scripts, and serve both parts over HTTPS.

## Frontend structure (`frontend/src`)

- `app/` contains routes only (`(public)/…`, `login`, `admin/…`); each page renders a view from `features/`.
- `features/` holds page views grouped by feature (dashboard, map, datasets, facilities, analysis, reports, users, settings, audit, public).
- `components/map/` wraps MapLibre: `MapView` (camera, 2D / 3D button, basemaps, and the context its layers use), `ChoroplethLayer` (areas colored by class and, in 3D, raised by their value, with their names on top), `FacilityLayer` (vector tiles: counted groups, then single facilities; at most three highlighted groups), `NumberedPins`, `OverlayLayer`, legends.
- Basemaps (`lib/basemaps.ts`): Streets, Terrain, Light and Dark are GeoBayan's own map, drawn in the browser from the open vector tiles of OpenFreeMap (`lib/map-style.ts`): sharp on every screen, quiet under the data, and dark when the page is. Satellite and Hybrid are Esri World Imagery; hills and 3D terrain use the Terrain Tiles on AWS Open Data. If the vector tiles cannot be reached, OpenStreetMap picture tiles take their place, and a deployment may bring its own map for Streets. Switching swaps only the layers under the data; the choice is remembered per browser, and the default is set in *Settings > Map*.
- 3D outside the maps: `components/relief/` is the model of the country on the home and sign-in page (WebGL 2, no 3D library), `components/layers/` an island taken apart into the layers of its map (canvas), `components/access/` the distance analysis drawn on one real island (SVG). All of them show live or committed data, never decoration. The pages say in text what they show; the first two turn with the arrow keys too; and they stand still for visitors who ask their device for less motion.
- Theme (`lib/theme.tsx`): the device decides between day and night until someone chooses. A short script in the page's head sets `data-theme` before anything is drawn, so nothing flashes. Every color is a CSS variable with a value for each theme (`app/globals.css`), read by Tailwind classes, charts and maps alike; printed pages always use the day colors.
- What the Explore and Statistics pages show is kept in their address (`lib/address.ts`): every view can be shared as a link, and Back returns to the one before.
- Accessibility: checked with axe-core against WCAG 2.2 A and AA on every page, in both themes, at desktop and phone size (last in December 2026). A link skips to the content, areas on a map can also be chosen by keyboard from the list or table beside it, and every chart has a table view.
- Imports (`features/datasets/import-dialog.tsx`, *Datasets > Import data*) take one file, many files or whole folders. Each file is read in the browser first (`file-check.ts`, mirroring the backend rules): its kind is recognised (polygons = boundaries, points = facilities, codes + population = population), the boundary level read, and the columns checked. Files are sorted into the load order (regions → provinces → cities/municipalities → barangays → population → facilities), grouped into one dataset per kind, uploaded one by one, and imported by the server's queue one at a time; the window can be closed once everything is uploaded. Waiting files can be cancelled, and the Datasets page shows running imports (`import-queue-panel.tsx`). A setup guide shows the load order until each kind holds data.
- Settings live under `/admin/settings/<section>` (profile, password, branding, portal, map, analysis, categories, data quality, maintenance), each a separate page with its own unsaved-changes bar.
- Profile pictures and the logo go through an editor (`components/ui/image-editor-dialog.tsx`): drag, pinch/wheel zoom, rotate, aspect presets for logos, live previews. Nothing is uploaded until **Save**; removing asks for confirmation. Images are then cropped and resized in the browser (`lib/image.ts`, high-quality step-down scaling): profile pictures at the crop's real resolution up to 1024 × 1024 (WebP), logos losslessly as PNG up to 1024 px (SVGs rendered sharp).
- `components/charts/` wraps Recharts following the data-visualization rules in `lib/palette.ts`: one color for a single series, a teal scale for ordered classes, reserved status colors with icons and labels, and a table view for every chart.
- `lib/api.ts` is the only place that talks to the API.
