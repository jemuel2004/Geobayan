# GeoBayan backend (API)

Express 5 + TypeScript REST API on PostgreSQL/PostGIS. It owns the database schema (SQL migrations in `db/migrations`) and serves both the public portal and the admin portal. It is deployed on its own; the frontend reaches it over HTTP.

## Requirements

- Node.js 20.12+ (24 recommended)
- PostgreSQL 14+ with PostGIS 3.3+, **or** the embedded development database (`npm run db:local`)

## Setup

```bash
npm install
cp .env.example .env        # edit DATABASE_URL, JWT_SECRET, CORS_ORIGINS
npm run db:migrate          # create/upgrade the schema
npm run db:seed             # first administrator (ADMIN_EMAIL / ADMIN_PASSWORD)
npm run db:seed:demo        # optional: SYNTHETIC demo area, population and facilities
npm run dev                 # http://localhost:4000/api/health
```

### No PostgreSQL installed?

```bash
npm run db:local            # PostgreSQL + PostGIS in WebAssembly on 127.0.0.1:5433 (keep running)
```

Then in `.env`: `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres` and `DB_POOL_MAX=1` (the embedded database is single-session). Data is kept in `.localdb/`. It cannot write vector tiles, so the API writes them itself (`src/utils/vector-tile.ts`). Use real PostgreSQL in production.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | API with reload (tsx) |
| `npm run build` / `npm start` | Compile to `dist/` / run compiled server |
| `npm test` | Unit tests (cleaning rules, file readers, Underserved Index scoring, vector tiles, cells of the 3D model, CSV, images, sign-in) |
| `npm run typecheck` | TypeScript check incl. tests |
| `npm run db:migrate` / `db:migrate:prod` | Apply migrations (source / compiled) |
| `npm run db:seed` / `db:seed:prod` | Create the first administrator if none exists |
| `npm run db:seed:demo` | Administrator + synthetic demo data (`-- --reset` to regenerate) |
| `npm run db:demo:remove` | Delete all synthetic demo data |
| `npm run db:local` | Embedded development database |

## Configuration

See `.env.example` and [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md#2-backend-api-backend). The essentials are `DATABASE_URL`, `JWT_SECRET` and `CORS_ORIGINS` (the frontend origin).

## Structure

```
db/migrations/        001 core · 002 datasets · 003 geography · 004 facilities · 005 reports
                      006 reference data (categories, settings) · 007 pipeline jobs · 008 images
                      009-010 fast imports · 011 facility photos · 012 analysis indexes
                      013 sign-in security · 014 two-step sign-in
src/
  server.ts, app.ts, routes.ts
  config/             environment (validated with zod)
  db/                 pool, migrations runner, seed, synthetic demo generator, capability detection
  middleware/         auth (JWT, roles), error handling, rate limiting
  modules/<feature>/  *.routes.ts (HTTP) + *.service.ts (SQL / logic)
  utils/              validation helpers, cache, answers a CDN may share, vector tiles, CSV, HTTP errors
tests/                vitest unit tests
scripts/local-db.mjs  embedded development database
```

API reference: [docs/API.md](../docs/API.md). Methods: [docs/METHODOLOGY.md](../docs/METHODOLOGY.md).

## Docker

```bash
docker build -t geobayan-backend .
docker run -p 4000:4000 --env-file .env geobayan-backend
```

The image contains the migrations: run `node dist/db/migrate.js` once (or set `MIGRATE_ON_START=true`) and `node dist/db/seed.js` with `ADMIN_EMAIL`/`ADMIN_PASSWORD` for the first administrator.
