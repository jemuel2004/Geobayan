# GeoBayan frontend (web app)

Next.js 16 + TypeScript web client with two portals:

- **Public portal**: home with a 3D model of the country, explore map in 3D (nearest facility, drill-down by area), statistics, open data with licenses and downloads, methodology.
- **Admin portal** (`/admin`): dashboard, GIS map, datasets (import, cleaning reports, publishing), facilities, infrastructure, accessibility, gap analysis, population, reports, users, settings, audit log.

Both have a day and a night theme. The app is deployed on its own and talks only to the GeoBayan API (`NEXT_PUBLIC_API_URL`).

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
| `API_PROXY_URL` | empty | Where this server forwards `/api`, when it reaches the backend under another name than browsers do (Docker) |
| `NEXT_PUBLIC_SITE_URL` | set by Vercel, else `http://localhost:3000` | Address of the website itself, for link previews, the sitemap and search engines |
| `NEXT_PUBLIC_MAP_STYLE_URL` | empty | A MapLibre style of your own, shown as *Streets* |
| `NEXT_PUBLIC_RASTER_TILES_URL` | empty | The same with picture tiles |
| `NEXT_PUBLIC_RASTER_ATTRIBUTION` | `© OpenStreetMap contributors` | Attribution of those picture tiles |

The maps need none of them: GeoBayan draws its own map from open vector tiles, without a key.

## Structure

```
src/
  app/                 routes only: (public)/…, login, admin/…; error pages, icons, link preview, sitemap
  features/            page views by feature (public, dashboard, map, datasets, facilities,
                       analysis, reports, users, settings, audit)
  components/
    ui/                buttons, cards, fields, dialog, data table, badges, toasts, theme button…
    layout/            public header/footer, admin shell, banners, logo
    map/               MapView (2D / 3D, basemaps), ChoroplethLayer (raised areas), FacilityLayer,
                       NumberedPins, OverlayLayer, legends, map fonts
    relief/            the 3D model of the country (home and sign-in page)
    layers/            one island taken apart into the layers of its map (Open data page)
    access/            the distance analysis drawn on one real island (About page)
    charts/            RankedBars, StripPlot, BarListChart, ScatterPlot, ChartFrame (chart/table toggle)
  lib/                 api client (SWR), auth, theme, map style, palette, classification, formatting, types
scripts/               copy-maplibre-worker (runs by itself) and the build-*.mjs below
```

Maps: MapLibre GL 6 renders in a web worker loaded from `public/maplibre-gl-worker.mjs` (copied on install/build). Facilities come as vector tiles from the API. The basemap is drawn in the browser from open vector tiles (`src/lib/map-style.ts`), in the colors of the theme.

3D: the maps tilt and raise each area by its value (the *3D* button). The country model in `components/relief` is drawn with WebGL 2 without a 3D library, from one small picture of the real relief and one answer of the API (`/public/density`). It rests when it is out of view, draws fewer pixels on slow devices, stands still for visitors who ask their device for less motion, and gives way to the text where WebGL 2 is missing. A map that cannot be drawn says so in its own box, and the rest of the page goes on working.

Waiting and errors: pages read the API through `useApi` (`src/lib/api.ts`). While the API is starting, published data is asked for again for up to 70 seconds, and `WaitingNote` says why it takes so long. What fails after that is shown by `LoadProblem`, with a button that asks for it once more. A list that could not be loaded never reads as an empty one.

Browsers: Chrome and Edge 111, Safari 16.4 or Firefox 128 and later (Tailwind CSS 4 needs them); the 3D views need WebGL 2. Checked in the engines of Edge, Firefox and Safari, on desktop and phone sizes.

Speed: text comes first. Maps and models stand in boxes that have their size before the code for them has loaded, so nothing moves when they appear; what is far down a page loads when somebody scrolls to it (`useCameNear`); and a canvas is opened only once the browser's graphics process answers (`src/lib/graphics.ts`), because waiting for it inside the page freezes it.

Theme: every color is a CSS variable with a value for the day and one for the night (`src/app/globals.css`); Tailwind classes, charts and maps read the same variables. Use those names (`bg-surface`, `text-ink`, `var(--series-1)` …) instead of fixed colors, and both themes follow.

Charts and map colors follow fixed rules (see `src/lib/palette.ts`): one color for a single series, a teal scale for ordered classes and magnitudes, at most three highlighted facility groups on maps, status colors always paired with an icon and label, and a table view for every chart.

## Pictures built from the data

Some pictures and outlines are computed once from the data and committed, so that the pages need no extra request. Run a script again only when its source changes (`build-access`, `build-coast` and `build-relief` need the API running):

| Script | Builds | Run it again after |
|---|---|---|
| `node scripts/build-relief.mjs` | Coast and mountains of the 3D model | new boundaries |
| `node scripts/build-coast.mjs` | The stretch of coast under the page headers | (only to show another coast) |
| `node scripts/build-access.mjs` | The worked example of the About page | new hospitals, boundaries or census |
| `node scripts/build-icons.mjs` | Icons for phones and older browsers | a new logo in `src/app/icon.svg` |

## Deployment

- **Vercel**: set the project root to `frontend` and add the environment variables.
- **Docker**: `docker build -t geobayan-frontend --build-arg NEXT_PUBLIC_API_URL=https://api.example.org .` then `docker run -p 3000:3000 geobayan-frontend`.

Details: [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md#3-frontend-frontend).
