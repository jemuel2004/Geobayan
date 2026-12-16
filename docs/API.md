# API reference

Base URL: `<backend origin>/api`. JSON in and out. Errors: `{ "error": "message", "details": … }` with an HTTP status (400 validation, 401 sign-in required, 403 role too low, 404, 409 conflict, 413 too large, 429 rate limited, 503 portal disabled).

Authentication: `POST /auth/login` signs the browser in with an HttpOnly session cookie (`__Host-geobayan_session` on HTTPS, `geobayan_session` on plain HTTP; plus the readable `geobayan_signed_in=1`, which only tells the pages someone is signed in). The website calls the API through its own `/api`, so the cookie is first-party. Scripts and tools, which send no `Origin` header, also get `{ token }` and send `Authorization: Bearer <token>`. Changes (POST/PUT/PATCH/DELETE) are accepted from the origins in `CORS_ORIGINS` and the API's own; a request with the cookie but no `Origin`/`Referer` is refused (403). Roles: **viewer** < **planner** < **admin** (a higher role can do everything a lower one can). Area parameters are PSGC codes (`PH` P-codes are accepted).

Published data (`/public/…`) can be read from any website or program, without a key (`Access-Control-Allow-Origin: *`, reading only, no cookies). All other endpoints answer browsers only on the origins in `CORS_ORIGINS`.

## Open endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Status, database, PostGIS version, and whether PostGIS writes the vector tiles itself (`vectorTiles`; otherwise the API does) |
| POST | `/auth/login` | `{ email, password }` → `{ user }` and the session cookie (`{ token, user }` without an `Origin` header), or `{ twoFactor: { challenge } }` when a code is needed next (rate limited) |
| POST | `/auth/login/code` | `{ challenge, code }` → the same as a completed `/auth/login` (rate limited) |
| POST | `/auth/logout` | Removes the session cookies (204) |
| POST | `/auth/upload-pass` | (signed in) `{ token, expiresIn }`: a 10-minute Bearer token that works for multipart file uploads only, for large files sent to the API directly |
| GET | `/media/:id` | An uploaded image (profile picture, logo or facility photo). Ids are random UUIDs and change on every upload, so responses are cached for a year (`immutable`, ETag) |

## Public portal (`/public`, no token)

Only facilities from **published** datasets are returned. Returns 503 when the portal is disabled (except `/config`). At most 600 requests a minute per address (tiles: 3,000).

Answers that are the same for everyone (`/summary`, `/density`, `/categories`, `/statistics`, `/datasets`, `/boundaries/geojson`, `/facilities.csv`, tiles) may be reused for 1 to 5 minutes, as their `Cache-Control` and `CDN-Cache-Control` headers say.

| Method | Path | Description |
|---|---|---|
| GET | `/public/config` | Public settings, `capabilities.clusterBelowZoom` (from this zoom on tiles hold single facilities), data version, demo-data flag |
| GET | `/public/summary` | Totals, facilities by category and status, barangays without essential services |
| GET | `/public/density` | The country as a honeycomb of 12 km cells, for the 3D model: residents and facilities of each group in every cell (`grid`, `groups`, `places`, `placeCodes`, `censusYear`, `cells`) |
| GET | `/public/categories` | Facility taxonomy with counts |
| GET | `/public/facilities` | Paged list: `q`, `categories`, `group`, `area`, `status`, `verified`, `page`, `pageSize`, `sort` |
| GET | `/public/facilities.csv` | Every published facility of one area (`area`, PSGC code of any level) as CSV, each with its source and license (UTF-8 with BOM for Excel; 30 requests per minute) |
| GET | `/public/facilities/geojson` | Points in `bbox=minLon,minLat,maxLon,maxLat` (`categories`, `limit` ≤ 20,000; `truncated` flag) |
| GET | `/public/facilities/search` | `q` (≥ 2 characters) |
| GET | `/public/facilities/:id` | Facility with source, license and attribution |
| GET | `/public/nearest` | `lat`, `lng`, optional `category`, `limit` ≤ 20: nearest facilities with distance and bearing |
| GET | `/public/statistics` | Per-area population and facilities: `level`, `parent` |
| GET | `/public/datasets` | Published datasets with provenance |
| GET | `/public/boundaries/children` | Direct children of `parent` (regions when omitted) |
| GET | `/public/boundaries/list` | Areas of `level` inside `parent` |
| GET | `/public/boundaries/search` | `q` |
| GET | `/public/boundaries/geojson` | Simplified polygons of `level` inside `parent` with population, facility counts (`categories` limits them) and `point`, the place that distances are measured from |
| GET | `/public/boundaries/:psgc` | Area profile: hierarchy, bbox, population, facility counts |
| GET | `/public/tiles/facilities/{z}/{x}/{y}.pbf` | Vector tile: below zoom 11 a `clusters` layer (facilities in service, counted in an 8 × 8 grid per tile), from zoom 11 a `facilities` layer. Optional: `categories`, `area` (PSGC code of any level), and `points=1` for single facilities at every zoom (only with `categories`) |

## Admin portal (token required; minimum role in brackets)

### Account and administration

| Method | Path | Description |
|---|---|---|
| GET | `/auth/me` | Current user (`avatarId` = profile picture, see `/media/:id`) |
| PATCH | `/auth/me` | Own `fullName` and `organization`. Administrators can also change their own sign-in `email`, confirmed with `currentPassword` (others get 403 and ask an administrator); 409 when another account uses the email. Roles are changed under `/users` only |
| PUT / DELETE | `/auth/me/avatar` | Upload (multipart `file`: PNG, JPG or WebP, at least 64 px, at most 4096 px and 5 MB) / remove the profile picture. The web app crops and resizes it to at most 1024 × 1024 first |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` |
| GET / POST | `/users` | List / create users [admin] |
| PATCH / DELETE | `/users/:id` | Update (email, role, active, password reset) / delete [admin]; the last active admin is protected. Your own email is changed with `PATCH /auth/me` instead (it needs your password); emails are unique, ignoring case |
| GET | `/settings` | All settings [viewer] |
| PUT | `/settings/:key` | `{ value }`, validated per key [admin] (`branding.logo` only through the endpoint below) |
| PUT / DELETE | `/settings/branding/logo` | Upload (multipart `file`) / remove the custom logo [admin]; the web app converts SVGs to PNG and keeps transparency |
| POST | `/settings/maintenance/:task` | `refresh-population`, `rebuild-hierarchy`, `reassign-facilities` [admin] |
| GET | `/categories` | Taxonomy, thresholds, OSM tags, counts |
| PATCH | `/categories/:code` | `serviceRadiusM`, `populationPerFacility`, `isActive`, `name`, `description` [admin] |
| GET | `/audit-logs` | `q`, `action`, `page`, `pageSize` [admin] |

### Data management

| Method | Path | Description |
|---|---|---|
| GET / POST | `/datasets` | List (`kind`, `q`) / create `{ name, kind, sourceName, sourceUrl, license, attribution, coverageArea, description }` [planner] |
| GET / PATCH / DELETE | `/datasets/:id` | Detail with statistics and import history / edit [planner] / delete [planner; published: admin] |
| POST | `/datasets/:id/publish`, `/unpublish` | Public visibility [admin]; publishing requires records and a source |
| GET | `/datasets/:id/records` | Stored records (`limit`, `offset`) |
| POST | `/datasets/:id/imports` | Multipart `file` + options: facilities `defaultCategory`, `duplicateStrategy` (`skip`/`insert`), `source`; population `year`; boundaries `defaultLevel` [planner] → 202 with job. Several files may be queued, also for the same dataset; they are imported one at a time, in upload order |
| GET | `/datasets/:id/imports`, `/import-jobs/:id` | Import history / job status and report. A running job reports `phase` (`reading`, `saving`, `linking`, `finishing`) with `progressDone` of `progressTotal` for that phase (`progressTotal` 0 = not known yet) and `totalRows` read so far |
| GET | `/import-jobs?ids=a,b,…` or `/import-jobs?active=true` | Several jobs at once (up to 500 ids), or every queued/running job: status, phase, progress and counts with dataset name and kind, without row details |
| POST | `/import-jobs/:id/cancel` | Cancels a job that is still waiting in the queue [planner]; 409 when it has started |
| GET | `/facilities` | Paged list (`q`, `categories`, `group`, `area`, `dataset`, `status`, `verified`, `unassigned`, `unnamed`, `page`, `pageSize`, `sort`) |
| GET | `/facilities/geojson`, `/facilities/search`, `/facilities/:id` | As in the public API, all datasets |
| POST / PATCH / DELETE | `/facilities`, `/facilities/:id` | Create (manual entries) / update (moves re-assign the barangay) / delete [planner] |
| POST | `/facilities/:id/verify` | Mark as field-verified [planner] |
| PUT / DELETE | `/facilities/:id/photo` | Upload (multipart `file`: PNG, JPG or WebP, at least 200 px per side, at most 5 MB; the web app crops and resizes it to at most 1600 px) / remove the facility photo [planner]. Facility details return `photoId` (see `/media/:id`) and `photoAddedAt`; the photo is deleted with its facility |
| GET | `/boundaries/…` | Same as the public boundary endpoints |
| GET | `/tiles/facilities/{z}/{x}/{y}.pbf` | The same vector tiles including unpublished datasets |

### Analysis and reports

| Method | Path | Description |
|---|---|---|
| GET | `/analytics/overview` | Dashboard figures (`area` optional) and recent imports |
| GET | `/analytics/distribution` | Facilities per area: `level`, `parent`, `categories` |
| GET | `/population` | Population vs facilities per area with planning-threshold shortfalls: `level`, `parent` |
| GET | `/accessibility` | Coverage for `area`, `category`, optional `radius` (m): summary, distance bands, per municipality, per barangay |
| GET | `/accessibility/service-areas` | Dissolved service-radius polygons (GeoJSON) for `area`, `category`, `radius` |
| GET | `/accessibility/nearest` | `lat`, `lng`, `category`, `limit` |
| GET | `/gaps` | Underserved Index for `area` (city/municipality, province or region): `categories`, `wDistance`, `wSupply`, `wPopulation` |
| GET / POST | `/reports` | List / generate `{ type, area, category, categories, radius, title }` where `type` is `area_profile`, `accessibility`, `gap_analysis` or `dataset_inventory` [viewer] |
| GET / DELETE | `/reports/:id` | Report with stored result / delete (own report, or planner) |
| GET | `/reports/:id/csv` | Main table as CSV (UTF-8 with BOM for Excel) |
