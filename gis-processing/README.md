# GeoBayan GIS processing

Python + GeoPandas batch pipeline for national-scale data work: extract facilities from OpenStreetMap, clean and de-duplicate them, load boundaries, census population and facilities into the GeoBayan database, run batch accessibility analysis, and verify the data acquisition target.

It runs as command-line jobs (on a workstation, a scheduled container or CI) and connects directly to the same PostgreSQL/PostGIS database as the backend. Run the backend migrations first (`npm run db:migrate` in `backend/`).

## Setup

```bash
python -m venv .venv
source .venv/bin/activate              # Windows: .venv\Scripts\activate
pip install -r requirements.txt        # add requirements-pbf.txt for .osm.pbf files
cp .env.example .env                   # DATABASE_URL = the GeoBayan database
python -m geobayan_etl --help
```

**Windows 11 with Smart App Control:** if imports fail with *"An Application Control policy has blocked this file"*, install the pinned, widely used versions instead:

```powershell
pip install -r requirements-dev.txt -r requirements-pbf.txt -c constraints-windows.txt
```

**Embedded dev database:** the pipeline also works against the backend's embedded database (`npm run db:local`, `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres`). That server does not support `COPY`, so loads detect it and switch to batched inserts automatically; use real PostgreSQL/PostGIS for national-scale loads.

## Commands

All commands accept `--help`. Loading commands take dataset provenance options (`--dataset`, `--source-name`, `--source-url`, `--license`, `--attribution`, `--coverage`, `--publish`); re-running with the same `--dataset` name updates that dataset. Each load appears in the admin portal under *Datasets > Import history*.

### OpenStreetMap facilities

```bash
# One area through the Overpass API (min_lon,min_lat,max_lon,max_lat)
python -m geobayan_etl osm-pipeline --bbox 122.3,10.6,122.8,11.0 --dataset "OSM facilities - Iloilo"

# Whole country from the Geofabrik extract (needs requirements-pbf.txt, several GB of RAM)
python -m geobayan_etl osm-pipeline --source pbf --download

# Step by step
python -m geobayan_etl extract-osm --bbox 122.3,10.6,122.8,11.0 --out data/processed/iloilo.parquet
python -m geobayan_etl clean --in data/processed/iloilo.parquet --out data/processed/iloilo_clean.parquet
python -m geobayan_etl load-facilities --in data/processed/iloilo_clean.parquet --skip-clean \
    --dataset "OSM facilities - Iloilo" --source-name "OpenStreetMap contributors" --license ODbL-1.0
```

`osm-pipeline` defaults to the dataset "OpenStreetMap facilities" with ODbL licensing and attribution. Facilities are upserted by OSM ID, so re-runs update rather than duplicate. The tag-to-category mapping is in `config/osm_categories.yml` (keep it in sync with the backend categories).

The `clean` step writes `<name>.report.json` (rows dropped and fixed, by rule) and `<name>.duplicates.csv` (duplicate pairs for review).

### Other facility lists (DOH, DepEd, LGU)

```bash
python -m geobayan_etl load-facilities --in data/raw/health_facilities.csv \
    --dataset "DOH health facilities 2026" --source-name "Department of Health (NHFR)" --license "<terms from source>"
```

CSV files need `latitude`/`longitude` columns and a `category_code` (or `category`) column with GeoBayan category codes; for single-category files pass `--category school`.

### Administrative boundaries

```bash
# OCHA HDX COD-AB shapefiles (ADM4 = barangays). Load the upper levels first.
python -m geobayan_etl load-boundaries --file data/raw/phl_admbnda_adm1.shp --level region   --dataset "Regions" --source-name "PSA/NAMRIA via OCHA HDX" --license "<license>"
python -m geobayan_etl load-boundaries --file data/raw/phl_admbnda_adm2.shp --level province --dataset "Provinces" --source-name "PSA/NAMRIA via OCHA HDX" --license "<license>"
python -m geobayan_etl load-boundaries --file data/raw/phl_admbnda_adm3.shp --level municipality --dataset "Cities and municipalities" --source-name "PSA/NAMRIA via OCHA HDX" --license "<license>"
python -m geobayan_etl load-boundaries --file data/raw/phl_admbnda_adm4.shp --level barangay --dataset "Barangays" --source-name "PSA/NAMRIA via OCHA HDX" --license "<license>"
```

Other files: `--preset geobayan` (columns `psgc_code`, `name`, `parent_psgc`) or `--code-col/--name-col/--parent-col`. Any CRS is reprojected to WGS 84; invalid polygons are repaired. Loading boundaries also assigns waiting facilities to barangays.

### Census population

```bash
python -m geobayan_etl load-population --file data/raw/2020_cph_barangay.xlsx --sheet Sheet1 --year 2020 \
    --code-col "PSGC" --pop-col "Total Population" \
    --dataset "2020 CPH population" --source-name "Philippine Statistics Authority" --license "<terms from source>"
```

Codes must match the boundary codes (9- vs 10-digit PSGC; see `--pad-psgc`). The report lists codes without a matching boundary.

### Batch accessibility

```bash
python -m geobayan_etl accessibility --category health_center                 # whole country
python -m geobayan_etl accessibility --category school --area 0600000000 --geoparquet
```

Writes, per barangay, the nearest facility and its geodesic distance, whether it is within the category's service radius, plus a summary JSON, to `data/reports/`.

### Verify the 100,000-record target

```bash
python -m geobayan_etl inventory
```

Counts facility points, boundary polygons and population records in the database (excluding synthetic demo data), compares them with the target setting (`--target` to override), and writes `data/reports/acquisition-report-<date>.md` and `.json` with sources and licenses.

## Tests

```bash
pip install -r requirements-dev.txt
pytest
```

## Docker

```bash
docker build -t geobayan-etl .
docker run --rm -e DATABASE_URL=postgresql://... -v "$PWD/data:/app/data" geobayan-etl inventory
```

With the root `docker-compose.yml`: `docker compose run --rm etl osm-pipeline --bbox ...`.

Methods and cleaning rules: [docs/METHODOLOGY.md](../docs/METHODOLOGY.md). Sources and licenses: [docs/DATA_SOURCES.md](../docs/DATA_SOURCES.md).
