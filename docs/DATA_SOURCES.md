# Data sources and acquisition plan

Every dataset loaded into GeoBayan records its **source, source URL, license and required attribution** (*Datasets* in the admin portal, or the `--source-name`, `--source-url`, `--license` and `--attribution` options of the pipeline). A dataset cannot be published without a source. Always confirm the current license and terms on the provider's page at download time and record exactly what it says.

## Candidate sources

| Data | Source | Use in GeoBayan | License / terms to record |
|---|---|---|---|
| Facilities (all categories) | OpenStreetMap: [Geofabrik Philippines extract](https://download.geofabrik.de/asia/philippines.html) (whole country) or the [Overpass API](https://overpass-api.de) (areas) | `osm-pipeline` | Open Database License (ODbL 1.0); attribution "© OpenStreetMap contributors" |
| Barangay, municipal, provincial and regional boundaries | OCHA HDX "Philippines - Subnational Administrative Boundaries" ([cod-ab-phl](https://data.humdata.org/dataset/cod-ab-phl)), compiled from PSA and NAMRIA | `load-boundaries --preset hdx` | As stated on the HDX dataset page |
| Area codes and names | PSA Philippine Standard Geographic Code ([psa.gov.ph/classification/psgc](https://psa.gov.ph/classification/psgc)) | PSGC keys for boundaries and population | PSA terms of use |
| Population by barangay | PSA Census of Population (e.g. 2015 POPCEN, 2020 CPH, 2024 POPCEN). The 2024 POPCEN barangay tables (total population, household population, households; one table per region) are served by the PSA OpenSTAT API: `https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB/1A/PO_2024/` | `load-population`, or *Import data* after converting to a CSV with `psgc_code` | PSA terms of use |
| Health facilities | DOH National Health Facility Registry ([nhfr.doh.gov.ph](https://nhfr.doh.gov.ph)) | Import as a facilities dataset (CSV) | As published by DOH |
| Schools | DepEd school masterlists (as published by DepEd / on data.gov.ph) | Import as a facilities dataset (CSV) | As published by DepEd |
| Evacuation centers, barangay halls, local facilities | LGU offices (MPDO, MDRRMO, barangays) | Admin portal upload; verified records | LGU-owned; decide whether to publish |

Notes:

- **PSGC formats.** Newer PSA releases use 10-digit PSGC codes; some older tables use 9 digits. Population and boundaries only join when both use the same format. `--pad-psgc` converts 9-digit codes by widening the province segment (valid for regular provinces; verify NCR and special codes against the PSA publication). Import reports list codes that did not match a boundary.
- **2024 POPCEN tables have no PSGC codes**: barangays are listed by name under their region, province and city/municipality (shown by leading dots), so they must be matched to boundary codes by name. Known quirks: footnote marks in names ("1/", "²"), some tables in Windows-1252 encoding, the CAR table repeats part of the Region II rows, Sulu is listed under Region IX, and the Negros Island Region (2024) is a separate table.
- **OpenStreetMap coverage** differs by area and category. Evacuation centers in particular are rarely mapped; upload LGU lists for them.

## Map services

These are not loaded into GeoBayan; its maps show them under the data. None needs a key, and the maps show the attribution by themselves. Their terms still apply: review them for your expected traffic, or use a map of your own ([how](DEPLOYMENT.md#3-frontend-frontend)).

| Service | Used for | Terms |
|---|---|---|
| [OpenFreeMap](https://openfreemap.org): vector tiles (OpenStreetMap data, OpenMapTiles schema) and Noto Sans map fonts | *Streets*, *Terrain*, *Light*, *Dark*; roads and names on *Hybrid* | Free, no limits, no guarantee of service ([terms](https://openfreemap.org/tos/)); attribution "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, on AWS Open Data) | Hills and 3D terrain; mountains of the 3D model | Attribution: Mapzen; "global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey" ([list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)) |
| Esri World Imagery | *Satellite*, *Hybrid*, close-up of a facility without a photo | Esri's terms of use; attribution as shown on the map |
| OpenStreetMap picture tiles | Only while the vector tiles cannot be reached | Light use only ([tile usage policy](https://operations.osmfoundation.org/policies/tiles/)) |

Names and numbers on the maps are set in Plus Jakarta Sans (SIL Open Font License, `frontend/src/components/map/fonts/OFL.txt`).

## The 100,000-record target

The proposal sets a measurable requirement: at least 100,000 imported geographic records across multiple categories and Philippine regions, with documented sources and licenses, cleaned, de-duplicated and validated. GeoBayan treats this as something to **measure, not assume**:

1. *Records* = facility points + administrative boundary polygons + population records, excluding synthetic demo data.
2. The target is a setting (`data.target_records`, default 100,000).
3. Verify at any time with either:
   - *Admin portal > Reports > Dataset inventory*: counts per dataset, category, source and level, the datasets missing a license, and whether the target is met; or
   - `python -m geobayan_etl inventory`: the same check as a Markdown and JSON report in `gis-processing/data/reports/` for your documentation.
4. Cleaning and de-duplication results for every load are kept in the import history (rows read, valid, inserted, updated, duplicates, rejected, auto-corrected).

### Planning estimate (to be replaced by measured counts)

These orders of magnitude help plan acquisition; they are not measurements.

| Component | Expected scale |
|---|---|
| Barangay boundary polygons | about 42,000 nationwide |
| City/municipality, province and region polygons | about 1,800 |
| Barangay population records | about 42,000 per census year |
| OpenStreetMap facilities in the 19 categories | tens of thousands nationwide; varies by category and area |

Loading national boundaries, two census years of barangay population and the national OpenStreetMap extract is the most direct route past 100,000 records across all regions. Confirm the actual total with the inventory report after loading.
