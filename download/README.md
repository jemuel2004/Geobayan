# Import test files

Every file here is ready for **Datasets > Import data** in GeoBayan: no conversion needed. Only current data is kept:

- **Boundaries:** official PSA/NAMRIA set, version of 13 February 2025
- **Population:** 2024 Census of Population (POPCEN), counted 1 July 2024, the newest official count
- **Facilities:** OpenStreetMap, 17 November 2026

## Import everything at once

1. **Datasets > Import data > Choose a folder**, and pick this `download` folder (or drag the folder onto the window).
2. Check the list: every file shows its type, in import order (regions → provinces → cities/municipalities → barangays → population → facilities). This README is listed as skipped.
3. Under **Save to**, type the source for each type (see below), then **Import 22 files**.
4. When all files are uploaded you can close the window: the server keeps importing, one file at a time, and the Datasets page shows the progress. Files still waiting can be cancelled there.

| Folder | Type | Files | Records |
|---|---|---|---|
| `1-boundaries/` | Boundaries | `1-regions`, `2-provinces`, `3-cities-municipalities`, and `4-barangays/` (one file per region, 17 files) | 17 regions, 88 provinces, 1,642 cities and municipalities, 42,048 barangays |
| `2-population/` | Population | `population-2024-barangay.csv` | 41,914 barangays, with households |
| `3-facilities/` | Facilities | `osm-facilities.csv` | 115,654 facilities in 19 categories; 970 carry OpenStreetMap photo links (`wikidata`, `wikimedia_commons`, `image` columns) that the map turns into real photos |

You can still import a single file, or a few: choose files instead of the folder. Boundaries come first because population and facilities are matched to the barangays; the window takes care of that order.

## What a correct import should show

Every file was run through GeoBayan's own import rules beforehand (without saving anything). A working import shows **0 rejected rows** for every file:

| File | Rows read | Rejected |
|---|---|---|
| `1-regions.geojson` | 17 | 0 |
| `2-provinces.geojson` | 88 | 0 |
| `3-cities-municipalities.geojson` | 1,642 | 0 |
| `4-barangays/01-region-i-ilocos-region.geojson` | 3,267 | 0 |
| `4-barangays/02-region-ii-cagayan-valley.geojson` | 2,311 | 0 |
| `4-barangays/03-region-iii-central-luzon.geojson` | 3,105 | 0 |
| `4-barangays/04-region-iv-a-calabarzon.geojson` | 4,020 | 0 |
| `4-barangays/05-region-v-bicol-region.geojson` | 3,471 | 0 |
| `4-barangays/06-region-vi-western-visayas.geojson` | 4,051 | 0 |
| `4-barangays/07-region-vii-central-visayas.geojson` | 3,003 | 0 |
| `4-barangays/08-region-viii-eastern-visayas.geojson` | 4,365 | 0 |
| `4-barangays/09-region-ix-zamboanga-peninsula.geojson` | 1,907 | 0 |
| `4-barangays/10-region-x-northern-mindanao.geojson` | 2,024 | 0 |
| `4-barangays/11-region-xi-davao-region.geojson` | 1,163 | 0 |
| `4-barangays/12-region-xii-soccsksargen.geojson` | 1,098 | 0 |
| `4-barangays/13-national-capital-region-ncr.geojson` | 1,712 | 0 |
| `4-barangays/14-cordillera-administrative-region-car.geojson` | 1,178 | 0 |
| `4-barangays/16-region-xiii-caraga.geojson` | 1,311 | 0 |
| `4-barangays/17-mimaropa-region.geojson` | 1,470 | 0 |
| `4-barangays/19-bangsamoro-autonomous-region-in-muslim-mindanao-barmm.geojson` | 2,592 | 0 |
| `population-2024-barangay.csv` | 41,914 | 0 |
| `osm-facilities.csv` | 115,654 | 0 |

When the file is chosen, the window should show a green ✓ for every required column (boundaries: PSGC code, Name, Level, Parent code; population: PSGC code, Population, Year, Households; facilities: Latitude, Longitude, Category, Name).

Importing the same file twice should update rows instead of adding them again. Once all barangays are loaded, every population code finds its barangay.

## Source and license to enter

| Files | Source | License | Attribution |
|---|---|---|---|
| Boundaries | NAMRIA and PSA via OCHA HDX | CC BY-IGO | NAMRIA, PSA; OCHA HDX |
| Population | Philippine Statistics Authority (2024 Census of Population) | PSA terms of use | Philippine Statistics Authority |
| `osm-facilities.csv` | OpenStreetMap contributors | ODbL-1.0 | © OpenStreetMap contributors |

Type the source in the import window; add the license and attribution afterwards with **Edit details** on the dataset page.

## Good to know

- **Boundaries:** shapes were simplified slightly so the files fit the upload limit (about 2 m for barangays, 5 m for cities and municipalities, 11–22 m for provinces and regions).
- **Population (2024):** downloaded from the PSA's official statistics database (OpenSTAT). The PSA tables list names only, so each barangay was matched to the 2025 boundary codes by region, city/municipality and barangay name. The file covers **99.74%** of the 2024 census total (112,433,012 of 112,727,776 people) and includes the number of households.
  - Negros Island Region (created 2024) and Sulu (listed under Region IX by the PSA since the 2024 Supreme Court ruling) are matched to where the 2025 boundaries put them (Regions VI/VII and BARMM).
  - Caloocan's Barangay 176 was split into 176-A to 176-F after the boundary date; their populations are added up into Barangay 176.
  - 100 rows could not be matched safely and are left out; they are listed, with the reason, in `gis-processing/data/reports/real-data/population-2024-barangay-unmatched.csv`.
- **OpenStreetMap:** facilities were cleaned before export (4,648 duplicates and 12 points outside the Philippines removed).
- The original downloads (OpenStreetMap country file, full-detail boundaries, PSA census tables) are in `gis-processing/data/raw`.
