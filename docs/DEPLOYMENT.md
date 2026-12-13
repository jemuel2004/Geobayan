# Deployment

The database, API, web app and data pipeline are deployed separately. Deploy in this order: database → backend → frontend, then load data.

**Quickest path:** Vercel (website) + Render (API) + Neon (database), all from GitHub. Step-by-step guide: [DEPLOY-VERCEL-RENDER-NEON.md](DEPLOY-VERCEL-RENDER-NEON.md). The rest of this page covers other hosts and every setting.

## 1. Database: PostgreSQL + PostGIS

Use PostgreSQL 14 or newer with PostGIS 3.3 or newer. Options:

- **Managed**: Supabase, Neon, AWS RDS / Aurora, Google Cloud SQL, Azure Database for PostgreSQL (enable the PostGIS extension).
- **Self-hosted**: the `postgis/postgis` Docker image (used by `docker-compose.yml`).

The first migration creates the extensions `postgis`, `pg_trgm` and `btree_gist`; the database user needs permission to do so (or create them once as an administrator). Vector tiles need PostGIS built with protobuf support, which the official image and the major managed services provide; without it the maps fall back to GeoJSON automatically.

Back up the database regularly; it holds all data and settings.

## 2. Backend API (`backend/`)

Any Node.js 20.12+ host or Docker platform (Render, Railway, Fly.io, a VPS with Docker or systemd).

### Environment

| Variable | Required | Example / default | Notes |
|---|---|---|---|
| `DATABASE_URL` | yes | `postgresql://user:pass@host:5432/geobayan` | |
| `JWT_SECRET` | yes | 64+ random characters | The server refuses development placeholders in production |
| `CORS_ORIGINS` | yes | `https://geobayan.your-lgu.gov.ph` | Comma separated frontend origins; also the only sites allowed to send changes with the sign-in cookie |
| `NODE_ENV` | | `production` | |
| `PORT` | | `4000` | |
| `DB_SSL` | | `disable` / `require` / `no-verify` | Most managed databases need `require` |
| `DB_POOL_MAX` | | `10` | |
| `TRUST_PROXY` | | `1` | Behind a load balancer, for correct client IPs and rate limiting. Behind the Vercel website (it forwards `/api`): `true` |
| `COOKIE_SECURE` | | on in production | Sign-in cookies over HTTPS only (browsers accept them on `http://localhost` too). `false` only for a plain-HTTP server on another address |
| `MIGRATE_ON_START` | | `false` | `true` applies pending migrations at startup |
| `JWT_EXPIRES_IN` | | `8h` | |
| `UPLOAD_MAX_MB`, `GEOJSON_MAX_MB` | | `200`, `50` | Upload limits |

### Steps (Docker)

```bash
docker build -t geobayan-backend ./backend
docker run -d -p 4000:4000 --env-file backend.env geobayan-backend
docker exec <container> node dist/db/migrate.js         # or MIGRATE_ON_START=true
docker exec -e ADMIN_EMAIL=you@lgu.gov.ph -e ADMIN_PASSWORD='<strong password>' <container> node dist/db/seed.js
```

### Steps (Node.js without Docker)

```bash
cd backend
npm ci && npm run build
npm run db:migrate:prod
ADMIN_EMAIL=you@lgu.gov.ph ADMIN_PASSWORD='<strong password>' npm run db:seed:prod
npm start
```

Health check: `GET /api/health` (returns database status, PostGIS version and vector tile support).

Imports run inside the API process and temporary upload files are deleted afterwards, so ephemeral disks are fine. Files are read as a stream (GeoJSON feature by feature), so a 512 MB instance handles the national files. Run a **single instance** while imports are in use (the import queue is in-process); scale out analysis traffic later by moving the queue and the analysis cache to Redis.

**Neon and other serverless PostgreSQL:** use the direct connection string (pooling off). `sslmode=require` and `channel_binding=require` in the string are honoured. Copy an existing local database with `scripts/export-local-data.ps1` and `scripts/restore-to-neon.ps1` (see the guide above).

**Render:** [`render.yaml`](../render.yaml) defines the service (`npm run start:prod` applies migrations and creates the first administrator before starting).

## 3. Frontend (`frontend/`)

`NEXT_PUBLIC_*` variables are compiled into the browser bundle: set them **before building** and rebuild after changing them.

| Variable | Example | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `https://api.geobayan.your-lgu.gov.ph` | Backend origin, without `/api`. The website forwards `/api` there (first-party sign-in cookie); browsers call it directly only for large uploads, images and public map tiles |
| `API_PROXY_URL` | `http://backend:4000` | Only when the web server reaches the backend under another name than browsers do (Docker) |
| `NEXT_PUBLIC_MAP_STYLE_URL` | (empty) | Optional MapLibre vector style URL |
| `NEXT_PUBLIC_RASTER_TILES_URL` | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | Raster basemap used when no style URL is set |
| `NEXT_PUBLIC_RASTER_ATTRIBUTION` | `© OpenStreetMap contributors` | Must match the tile provider's requirement |

### Vercel

1. Import the repository and set **Root Directory** to `frontend`.
2. Add the environment variables above and deploy.
3. Add the Vercel domain to the backend's `CORS_ORIGINS`, and set `TRUST_PROXY=true` on the backend: requests reach it through Vercel, which puts the visitor's address first.

### Docker / any Node.js host

```bash
docker build -t geobayan-frontend --build-arg NEXT_PUBLIC_API_URL=https://api.geobayan.your-lgu.gov.ph ./frontend
docker run -d -p 3000:3000 geobayan-frontend
```

Without Docker: `npm ci && npm run build && npm start` (set the variables in `.env.local` or the environment first). The app needs a Node.js server (it has dynamic routes), so a purely static host is not enough.

**Basemap tiles:** the public OpenStreetMap tile servers are for light use only. For production, use a tile service (or host your own) and set `NEXT_PUBLIC_MAP_STYLE_URL` or `NEXT_PUBLIC_RASTER_TILES_URL` with the matching attribution; that becomes the *Streets* basemap.

The other basemaps in the map's layers button need no API key: *Satellite*, *Hybrid*, *Light* and *Dark* use Esri's public basemap services, *Terrain* uses OpenTopoMap (community-run, best for light use). Attribution is shown automatically. Review each provider's terms of use for your expected traffic before going live; the default basemap is chosen in *Settings > Map*.

**Facility pictures** in the details card come from three places, in this order: a photo uploaded by staff (stored in the database), a Wikimedia Commons photo that OpenStreetMap links to the facility (`wikidata`, `wikimedia_commons` or `image` tag; looked up by the browser through Wikimedia's public APIs and shown with its author and license), else a satellite close-up from the same Esri imagery as the *Satellite* basemap. Browsers therefore contact `wikidata.org`, `commons.wikimedia.org`, `upload.wikimedia.org` and `server.arcgisonline.com`; allow them if you add a Content Security Policy.

**Uploaded images** (profile pictures, the custom logo and facility photos) are stored in the database, so nothing extra is needed on the API host; they are included in database backups.

## 4. Data pipeline (`gis-processing/`)

Runs on demand or on a schedule; it needs only `DATABASE_URL`.

```bash
docker build -t geobayan-etl ./gis-processing
docker run --rm -e DATABASE_URL=... -v "$PWD/gis-processing/data:/app/data" geobayan-etl inventory
```

A monthly job such as `osm-pipeline --source pbf --download` keeps OpenStreetMap facilities current; records are upserted by OSM ID, so re-runs update instead of duplicating. Run an `inventory` afterwards to document record counts.

## 5. Single server with Docker Compose

`docker-compose.yml` runs PostGIS, the API and the web app together. For a public server, put a reverse proxy with HTTPS (e.g. Caddy or Nginx) in front, set `PUBLIC_API_URL` and `FRONTEND_ORIGIN` to the public HTTPS addresses, and stop publishing the database port.

## Production checklist

- [ ] HTTPS for both the frontend and the API
- [ ] Strong `JWT_SECRET`, database password and first admin password; development defaults not used
- [ ] `CORS_ORIGINS` lists only your frontend domain(s)
- [ ] `TRUST_PROXY` set when behind a proxy or load balancer (`true` behind the Vercel website)
- [ ] Database backups scheduled and restore tested
- [ ] Basemap tile provider configured with correct attribution
- [ ] Synthetic demo data removed (`npm run db:demo:remove`) before real use
- [ ] Planning thresholds reviewed in *Settings > Facility categories*
- [ ] Every published dataset has a source, license and attribution
