# Methodology

This document describes how GeoBayan measures accessibility, supply and need, how data is cleaned, and the limitations to report with any result. The same rules are implemented in the backend (on-demand analysis) and the `gis-processing` pipeline (batch analysis).

## 1. Spatial units

- **Areas** follow the Philippine Standard Geographic Code (PSGC): region > province > city/municipality > barangay. Every area has a polygon, an area in km² (computed on the WGS 84 ellipsoid) and a **representative point** (`ST_PointOnSurface`), which is always inside the polygon (unlike a centroid, which can fall outside an irregular barangay).
- **Population** is the latest census figure available for each area. When an area has no figure of its own, it is the sum of its barangays (*aggregated*; marked with `*` in tables).
- **Facilities** are points. Polygons from OpenStreetMap (e.g. a school compound) are converted to a representative point. Each facility is assigned to the barangay polygon that contains it; points just outside every polygon (coastal facilities, simplified boundaries) snap to the nearest barangay within about 1 km.
- Facilities count as available when their status is *operational* or *unknown*. *Non-operational* and *under construction* facilities are excluded from analyses.

## 2. Distance to the nearest facility

For each barangay *i* and facility category *c*:

1. The five nearest candidate facilities are found with a spatial index (PostGIS KNN on the GiST index).
2. Their exact **geodesic distance** on the WGS 84 spheroid is computed and the smallest is kept: *d<sub>ic</sub>*.

Coverage uses a category service radius *r<sub>c</sub>* (configurable, *Settings > Facility categories*):

- barangay *i* is **covered** when *d<sub>ic</sub> ≤ r<sub>c</sub>*;
- population coverage = Σ population of covered barangays / Σ population;
- the average distance is weighted by barangay population.

## 3. Supply relative to population: two-step floating catchment area (2SFCA)

Following Luo and Wang (2003), with every facility given the same capacity (*S<sub>j</sub> = 1*):

- **Step 1.** For each facility *j*, the supply-to-demand ratio is *R<sub>j</sub> = S<sub>j</sub> / Σ<sub>k : d<sub>kj</sub> ≤ r</sub> P<sub>k</sub>*, the population *P* of all barangays within the radius of the facility, **including barangays outside the analysed area** (no edge effect at municipal borders).
- **Step 2.** For each barangay *i*, the accessibility ratio is *A<sub>i</sub> = Σ<sub>j : d<sub>ij</sub> ≤ r</sub> R<sub>j</sub>* (facilities per person reachable).

The **supply index** compares *A<sub>i</sub>* with the category planning threshold *ppf<sub>c</sub>* (people per facility): *supply index = A<sub>i</sub> × ppf<sub>c</sub>*. A value of 1.0 means supply meets the threshold; 0.4 means 40 % of it. Categories without a threshold are not used for supply.

The admin portal shows *A<sub>i</sub> × 10,000* as "supply per 10k" (facilities reachable per 10,000 people).

## 4. Underserved Index

A transparent composite score between 0 (well served) and 1 (underserved), computed per barangay over a set of essential categories:

| Component | Definition | Range |
|---|---|---|
| Distance *D* | mean over categories of min(*d<sub>ic</sub>* / *r<sub>c</sub>*, 2) / 2; no facility of the category at all = 1 | 0–1 |
| Supply *S* | mean over categories with a threshold of 1 − min(supply index, 1) | 0–1 |
| Population *P* | percent rank of the barangay population within the analysed area | 0–1 |

*UI = (w<sub>D</sub>·D + w<sub>S</sub>·S + w<sub>P</sub>·P) / (sum of the weights of the components that have data)*

- Default weights: distance 0.45, supply 0.35, population 0.20 (*Settings > Analysis*; adjustable per run in *Gap analysis*).
- A component without data (e.g. no census population) is dropped and the remaining weights are renormalised, so missing data never creates an artificial score. Such barangays are labelled "scored on distance only".
- Need classes: **high** ≥ 0.6, **moderate** ≥ 0.35, otherwise **low** (configurable).
- Every result lists its categories, radii, thresholds and weights, and each barangay shows the reasons behind its score.

Recommended for research use: report a **sensitivity analysis** (e.g. ranks under alternative weights such as 1/3 each) and the share of barangays scored without population data.

## 5. Map classification and color

- Choropleths use quantile classes (up to five) of the areas currently shown, with duplicate class breaks removed, on a single-hue scale: the more, the darker by day and the lighter by night. Shading therefore compares areas *within the current view*; the legend lists the class limits.
- In 3D, areas are also raised in proportion to their value. A value more than twice the next one would make all others look flat (the density of Metro Manila, for example), so at most one area in twenty, and only among five areas or more, is drawn at full height instead of its true one, and the legend says so.
- Seen from far away, facilities appear as counted groups (facilities in service); closer up, or when a single service is analysed, every facility has its own point.
- The 3D model of the country adds up facilities and residents in equal hexagonal cells, 12 km from side to side. Residents count where the representative point of their barangay lies. Cells outside every city and municipality are left out.
- Distance bands (under 1 km, 1–2, 2–5, 5–10, 10 km or more) use an ordered single-hue scale. The same colors are used on the map and in the chart. Printed pages always use the colors of the day.
- Facility maps color at most **three** service groups at a time (the limit at which categorical colors stay distinguishable for people with color-vision deficiencies); other facilities are drawn in gray. Need classes and facility status always pair their color with an icon and a text label.
- Every chart has a table view with the exact values.

## 6. Data cleaning and validation

Applied by the admin importer (`backend/src/modules/datasets/import/normalize.ts`) and the pipeline (`gis-processing/geobayan_etl/transform/clean.py`):

| Rule | Action |
|---|---|
| Missing/invalid coordinates (decimal degrees expected) | reject row |
| Projected coordinates (e.g. UTM metres) | reject row with a reprojection hint |
| Latitude and longitude swapped | fix automatically, count as corrected |
| Point outside the Philippine envelope (114–127° E, 4–21.5° N) | reject row |
| Line/polygon geometry | replace by a representative point |
| Category given as code, name, OSM tag (`amenity=clinic`) or local term (BHS, RHU, palengke) | resolve; unknown → reject (or use the chosen default category) |
| Status text (active, closed, ongoing…) | map to operational / non-operational / under construction / unknown |
| Extra whitespace in names | collapse |
| Same source ID twice in one file | keep the first, report the rest as duplicates |
| PSGC P-codes (`PH0102801001`) | strip the prefix, keep digits |

Rejected rows, automatic fixes and duplicates are reported per import (*Datasets > Import history*) and per pipeline run (`*.report.json`).

## 7. Duplicate detection

Two records are duplicates when they have the **same category**, lie **within 30 m** of each other (configurable) and have **similar names** (similarity ≥ 0.6) or are both unnamed. The earlier record is kept.

- Admin importer: PostgreSQL `pg_trgm` trigram similarity; checked within the file and against facilities already in the database. Records with the same source and source ID update the existing facility instead of duplicating it.
- Pipeline: RapidFuzz token-sort ratio (insensitive to word order); duplicate pairs are written to `*.duplicates.csv` for review.

## 8. Limitations

- **Straight-line distance** understates travel along roads, across rivers, mountains and between islands. Network distance (e.g. with OSRM or pgRouting on OpenStreetMap roads) is the natural extension.
- **One point per barangay**: people living far from the barangay's representative point are not modelled individually. Gridded population (e.g. WorldPop) would allow finer analysis.
- **Data completeness**: open data (OpenStreetMap) is uneven between areas and categories; low facility counts may reflect missing data rather than missing facilities. Verified LGU inventories should take precedence, and field verification is tracked per facility.
- **Equal capacity**: 2SFCA treats every facility of a category as equal; bed counts or classroom data can be added as capacity later.
- **Planning thresholds** are configurable defaults, not official standards; document the values used with every result.
- **Census timing**: population figures may come from different census years for different areas; the year is shown per area.

## Reference

Luo, W., & Wang, F. (2003). Measures of spatial accessibility to health care in a GIS environment: synthesis and a case study in the Chicago region. *Environment and Planning B: Planning and Design, 30*(6), 865–884.
