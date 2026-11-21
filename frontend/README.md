# GeoBayan frontend (web app)

Next.js 16 + TypeScript web client with two portals:

- **Public portal**: home, explore map (nearest facility, drill-down by area), statistics, open data with licenses, methodology.
- **Admin portal** (`/admin`): dashboard, GIS map, datasets (import, cleaning reports, publishing), facilities, infrastructure, accessibility, gap analysis, population, reports, users, settings, audit log.

It is deployed on its own and talks only to the GeoBayan API (`NEXT_PUBLIC_API_URL`).

## Setup

```bash
npm install                  # also copies the MapLibre worker into public/
cp .env.example .env.local   # point NEXT_PUBLIC_API_URL at the backend
npm run dev                  # http://localhost:3000
```

The backend must allow this origin in its `CORS_ORIGINS`.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Development server on port 3000 |
| `npm run build` / `npm start` | Production build / server |
| `npm run typecheck` | TypeScript check |

## Configuration

`NEXT_PUBLIC_*` values are compiled into the bundle: rebuild after changing them.

| Variable | Default | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Backend origin (without `/api`) |
| `NEXT_PUBLIC_MAP_STYLE_URL` | empty | Optional MapLibre vector style |
| `NEXT_PUBLIC_RASTER_TILES_URL` | OpenStreetMap tiles | Raster basemap when no style is set |
| `NEXT_PUBLIC_RASTER_ATTRIBUTION` | `© OpenStreetMap contributors` | Basemap attribution |

The public OpenStreetMap tile servers are for light use only; configure a tile provider for production.

## Structure

```
src/
  app/                 routes only: (public)/…, login, admin/…
  features/            page views by feature (public, dashboard, map, datasets, facilities,
                       analysis, reports, users, settings, audit)
  components/
    ui/                buttons, cards, fields, dialog, data table, badges, toasts…
    layout/            public header/footer, admin shell, banners, logo
    map/               MapView, FacilityLayer, ChoroplethLayer, OverlayLayer, legends
    charts/            BarListChart, ScatterPlot, ChartFrame (chart/table toggle)
  lib/                 api client (SWR), auth, palette, classification, formatting, types
scripts/copy-maplibre-worker.mjs
```

Maps: MapLibre GL 6 renders in a web worker loaded from `public/maplibre-gl-worker.mjs` (copied on install/build). Facilities come as vector tiles from the API, or as GeoJSON for the current view when the database cannot produce tiles.

Charts and map colors follow fixed rules (see `src/lib/palette.ts`): one color for nominal bars, ordered blues for ordered bins and magnitudes, at most three highlighted facility groups on maps, status colors always paired with an icon and label, and a table view for every chart.

## Deployment

- **Vercel**: set the project root to `frontend` and add the environment variables.
- **Docker**: `docker build -t geobayan-frontend --build-arg NEXT_PUBLIC_API_URL=https://api.example.org .` then `docker run -p 3000:3000 geobayan-frontend`.

Details: [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md#3-frontend-frontend).
