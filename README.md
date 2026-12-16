# GeoBayan

**A GIS-based community infrastructure accessibility and spatial decision support system for Philippine local government units (LGUs).**

GeoBayan maps community facilities (health, education, safety and DRRM, government, commerce, transport, utilities, social), measures how far every barangay is from them, compares supply with population, and ranks underserved barangays, with a public portal for citizens and an admin portal for LGU staff.

| Feature | Where |
|---|---|
| Interactive maps in 3D and 2D: drill-down from region to barangay with areas raised by their value, buildings and terrain; Streets, Satellite, Hybrid, Terrain, Light and Dark basemaps | Public *Explore map*, admin *GIS map*, every map's 2D / 3D and layers buttons |
| 3D model of the whole country: the published facilities, or the residents, as columns on the real relief | Home page, sign-in page |
| Day and night theme: follows the device until someone chooses | Button in the header of both portals and on the sign-in page |
| Dataset management: import, clean, de-duplicate, publish | Admin *Datasets*, *Facilities*; `gis-processing/` pipeline |
| Infrastructure analytics: distribution, density, mix of services | Admin *Infrastructure* |
| Accessibility analysis: nearest facility, coverage within a service radius, 2SFCA supply | Admin *Accessibility* |
| Community gap analysis: Underserved Index ranking of barangays | Admin *Gap analysis* |
| Population analysis: population vs infrastructure, planning-threshold shortfalls | Admin *Population* |
| Reports: printable/PDF and CSV, stored as reproducible snapshots | Admin *Reports* |
| Public portal: map, nearest facility, statistics, open data with licenses and CSV downloads, the method explained on one real island | `/`, `/explore`, `/statistics`, `/data`, `/about` |
| Admin portal: users and roles, settings, categories and thresholds, audit log | `/admin/...` |
| Settings by section: my profile (HD profile photo), password, branding (custom logo), portal, map, analysis, categories, data quality, maintenance | `/admin/settings/<section>` |

## Repository layout

The three parts are **independent applications**. Each has its own dependencies, configuration, Dockerfile and README, and can be deployed separately (or split into separate repositories).

```
Geobayan/
├── backend/            Express + TypeScript REST API, owns the PostGIS schema
│   ├── db/migrations/  SQL migrations (tables, spatial functions, reference data)
│   ├── src/
│   │   ├── modules/    auth, users, datasets (+import pipeline), facilities, boundaries,
│   │   │               tiles, analytics, accessibility, gaps, population, reports,
│   │   │               public, settings, categories, audit
│   │   ├── db/         pool, migrate.ts, seed.ts, demo-data.ts
│   │   └── middleware/ auth (roles), errors, rate limits
│   ├── tests/          unit tests (cleaning rules, scoring, map tiles, sign-in …)
│   └── Dockerfile
├── frontend/           Next.js + TypeScript web client (public + admin portals)
│   ├── src/app/        routes: (public)/…, login, admin/…
│   ├── src/features/   page views (dashboard, datasets, analysis, reports …)
│   ├── src/components/ ui, layout, map (MapLibre), relief (3D model), charts (Recharts)
│   ├── src/lib/        API client, auth, theme, map style, palette, formatting, types
│   ├── scripts/        draw the pictures and outlines under src/ from the data
│   └── Dockerfile
├── gis-processing/     Python + GeoPandas batch pipeline
│   ├── geobayan_etl/   extract (OSM Overpass / .pbf), transform (clean, dedupe),
│   │                   load (facilities, boundaries, population), analysis, report
│   ├── config/         OSM tag → category mapping
│   ├── tests/
│   └── Dockerfile
├── docs/               architecture, deployment, API, methodology, data sources
├── docker-compose.yml  optional: run everything together on one machine
└── .env.example        settings for docker-compose
```

## Architecture

```
 Browser ──HTTPS──▶ frontend (Next.js)            static pages + client-side app
    │                   │
    │ big uploads,      │ forwards /api: REST/JSON, portal tiles (sign-in cookie)
    │ images,           │
    │ public tiles      ▼
    └─────────────▶ backend (Express API)
                        │  SQL
                        ▼
                    PostgreSQL + PostGIS ◀──SQL── gis-processing
                    (facilities, boundaries,      (batch jobs)
                     population, analyses)
```

The frontend never talks to the database: it only calls the API. The browser calls it on the website's own address (`/api`, forwarded to `NEXT_PUBLIC_API_URL`), so the sign-in is a first-party HttpOnly cookie. Large uploads go to the API directly with a 10-minute upload pass, and public images and public map tiles also load from it directly. The backend allows the frontend origin through `CORS_ORIGINS`. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

Requirements: Node.js 20.12+ (Node 24 recommended). Python 3.11+ only for the data pipeline.

### One command (development)

From the repository root:

```bash
npm run dev        # database + API + web app; opens http://localhost:3000 (Ctrl+C stops all)
npm run stop       # stops anything left running on ports 3000, 4000 and 5433
```

On Windows you can double-click `start-geobayan.bat` (and `stop-geobayan.bat`). On the first run the launcher installs missing `node_modules`, creates `backend/.env` for the embedded database (with a random JWT secret), creates the database, applies migrations and seeds the admin account plus the synthetic demo data. Later runs only apply new migrations. Options: `--no-open`, `--demo`, `--skip-install`.

The launcher (`scripts/dev.mjs`, no dependencies) is a convenience for development only: the three apps stay independent and are still built and deployed separately. To run the pieces by hand, use Option A.

### Option A: no Docker, no PostgreSQL installed (embedded dev database)

The backend ships a development database (PostgreSQL + PostGIS compiled to WebAssembly). It is fine for trying the system and for demos; use real PostgreSQL in production.

```bash
# Terminal 1 - database
cd backend
npm install
cp .env.example .env          # then set DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres and DB_POOL_MAX=1
npm run db:local              # keep running

# Terminal 2 - API
cd backend
npm run db:migrate
npm run db:seed:demo          # admin user + clearly labeled SYNTHETIC demo data (optional)
npm run dev                   # http://localhost:4000/api/health

# Terminal 3 - web app
cd frontend
npm install
npm run dev                   # http://localhost:3000
```

Sign in at <http://localhost:3000/login> with `admin@geobayan.local` / `GeoBayan2026` (development default; change it in *Settings > Password*, or set `ADMIN_EMAIL`/`ADMIN_PASSWORD` before seeding).

The maps work the same on every database: PostGIS writes the vector tiles itself where it can, and the API writes them where it cannot (the embedded database has no protobuf support).

### Option B: Docker Compose

```bash
cp .env.example .env                       # set JWT_SECRET and ADMIN_PASSWORD
docker compose up -d --build
docker compose exec backend node dist/db/seed.js           # first administrator
docker compose exec backend node dist/db/seed.js --demo    # optional demo data
```

### Option C: your own PostgreSQL 14+ with PostGIS 3.3+

Create a database, then set `DATABASE_URL` in `backend/.env` and follow Option A without `npm run db:local` (and keep the default `DB_POOL_MAX=10`). Required extensions (`postgis`, `pg_trgm`, `btree_gist`) are created by the first migration.

## Loading real data

Use the admin portal (*Datasets > Import data*) for CSV/GeoJSON files: choose many files or a whole folder at once. GeoBayan recognises each file's kind and level, checks its columns before uploading, imports everything in the right order (boundaries, then population, then facilities) into one dataset per kind, and keeps importing in the background. Big files are fine: the 115,654-row national OSM facility file imports in about 3 minutes while sign-in and maps keep working, and the Datasets page shows how far each file is (reading, saving *X* of *Y* rows, linking, finishing). Use the Python pipeline for national-scale loads:

```bash
cd gis-processing
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                              # same DATABASE_URL as the backend
python -m geobayan_etl load-boundaries --file data/raw/phl_admbnda_adm4.shp --level barangay \
    --dataset "PSA/NAMRIA barangay boundaries" --source-name "PSA and NAMRIA via OCHA HDX" --license "<license from source>"
python -m geobayan_etl load-population --file data/raw/population_2020.csv --year 2020 \
    --dataset "2020 CPH population" --source-name "Philippine Statistics Authority" --license "<terms from source>"
python -m geobayan_etl osm-pipeline --bbox 122.3,10.6,122.8,11.0     # or: --source pbf --download (whole country)
python -m geobayan_etl inventory                                     # verifies the 100,000-record target
```

See [gis-processing/README.md](gis-processing/README.md) and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Verifying the 100,000-record target

The target is checked against what is actually in the database, not assumed:

- Admin portal: *Reports > Dataset inventory* (counts, sources, licenses; demo data excluded), or
- Pipeline: `python -m geobayan_etl inventory` writes a Markdown + JSON report to `gis-processing/data/reports/`.

Records = facility points + administrative boundary polygons + population records. The target is a setting (`data.target_records`).

## Deploying the parts separately

| Part | Typical hosting | Notes |
|---|---|---|
| Database | Managed PostgreSQL with PostGIS (e.g. Supabase, Neon, AWS RDS) or the `postgis/postgis` image | Run backend migrations once |
| `backend/` | Any Node.js or Docker host (Render, Railway, Fly.io, a VPS) | Env: `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS` |
| `frontend/` | Vercel, or any Node.js/Docker host | Build-time env: `NEXT_PUBLIC_API_URL` |
| `gis-processing/` | Run on a workstation, a scheduled container or CI job | Env: `DATABASE_URL` |

**Ready-made setup: Vercel + Render + Neon** (free plans, deployed from GitHub): follow [docs/DEPLOY-VERCEL-RENDER-NEON.md](docs/DEPLOY-VERCEL-RENDER-NEON.md). The repository includes the Render Blueprint (`render.yaml`) and scripts that copy your local data to Neon.

Other hosts and every setting: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tests

```bash
cd backend && npm test && npm run typecheck
cd frontend && npm run typecheck && npm run build
cd gis-processing && pip install -r requirements-dev.txt && pytest
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md): components, database schema, security, performance
- [Deploy on Vercel + Render + Neon](docs/DEPLOY-VERCEL-RENDER-NEON.md): step-by-step, from GitHub
- [Deployment](docs/DEPLOYMENT.md): hosting each part separately, production checklist
- [API reference](docs/API.md): REST endpoints
- [Methodology](docs/METHODOLOGY.md): accessibility, 2SFCA, Underserved Index, cleaning and de-duplication, limitations
- [Data sources](docs/DATA_SOURCES.md): sources, licenses and the data acquisition plan

## Important notes

- **Planning thresholds** (service radius, people per facility) are configurable defaults, not official standards. Review them against current DOH, DepEd, BFP, PNP and DILG guidance in *Settings*.
- **Distances are straight-line** from a barangay's representative point; road travel is longer.
- **Demo data is synthetic.** It is flagged in the database, marked "Demo" in the dataset lists and excluded from the record target. Remove it with `npm run db:demo:remove` (in `backend/`) or by deleting the three "DEMO" datasets in the admin portal.
- **Basemaps need no API key.** GeoBayan draws its own map from the open vector tiles of OpenFreeMap; Satellite and Hybrid use Esri World Imagery, and the elevation is the Terrain Tiles dataset on AWS Open Data. Sources and terms: [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md#map-services). To use a map of your own, see `frontend/.env.example`.
- Map data © OpenStreetMap contributors (ODbL).
