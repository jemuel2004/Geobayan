"""Batch accessibility analysis for large areas (nationwide or a region):
nearest facility of a category for every barangay, with geodesic distances.

The backend computes the same measure on demand for one area at a time; this
batch version produces research-ready tables for the whole country.
"""

from __future__ import annotations

import logging
from typing import Any

import geopandas as gpd
import numpy as np
import pandas as pd
import psycopg
import shapely
from pyproj import Geod

from ..config import UTM_PH

log = logging.getLogger(__name__)
GEOD = Geod(ellps="WGS84")


def _frame(rows: list[tuple[Any, ...]], columns: list[str]) -> gpd.GeoDataFrame:
    df = pd.DataFrame(rows, columns=[*columns, "wkb"])
    geometry = shapely.from_wkb(df["wkb"].map(bytes).to_numpy()) if len(df) else []
    return gpd.GeoDataFrame(df.drop(columns="wkb"), geometry=geometry, crs="EPSG:4326")


def barangay_access(conn: psycopg.Connection, category: str, area: str | None = None) -> tuple[gpd.GeoDataFrame, dict[str, Any]]:
    radius = conn.execute("SELECT service_radius_m FROM facility_categories WHERE code = %s", (category,)).fetchone()
    if not radius:
        raise SystemExit(f"Unknown category {category!r}")
    radius_m = float(radius[0])

    scope, params = "", []
    if area:
        level = conn.execute("SELECT level FROM admin_boundaries WHERE psgc_code = %s", (area,)).fetchone()
        if not level:
            raise SystemExit(f"Area {area} not found")
        column = {"region": "region_psgc", "province": "province_psgc", "municipality": "municipality_psgc", "barangay": "psgc_code"}[level[0]]
        scope, params = f"AND b.{column} = %s", [area]

    barangays = _frame(
        conn.execute(
            f"""SELECT b.psgc_code, b.name, b.municipality_psgc, p.population, ST_AsBinary(b.centroid)
                  FROM admin_boundaries b LEFT JOIN mv_area_population p ON p.psgc_code = b.psgc_code
                 WHERE b.level = 'barangay' AND b.centroid IS NOT NULL {scope}""",
            params,
        ).fetchall(),
        ["psgc_code", "name", "municipality_psgc", "population"],
    )
    facilities = _frame(
        conn.execute(
            """SELECT id, name, ST_AsBinary(geom) FROM facilities
                WHERE category_code = %s AND status IN ('operational', 'unknown')""",
            (category,),
        ).fetchall(),
        ["facility_id", "facility_name"],
    )
    log.info("%d barangays, %d %s facilities", len(barangays), len(facilities), category)
    if barangays.empty:
        raise SystemExit("No barangay boundaries loaded for this area")

    if facilities.empty:
        result = barangays.assign(facility_id=None, facility_name=None, distance_m=np.nan)
    else:
        # Nearest neighbour in a metric CRS, then exact geodesic distance on the ellipsoid.
        joined = gpd.sjoin_nearest(barangays.to_crs(UTM_PH), facilities.to_crs(UTM_PH), how="left")
        joined = joined[~joined.index.duplicated(keep="first")]  # ties
        fac_xy = facilities.set_index("facility_id").geometry
        matched = fac_xy.loc[joined["facility_id"].to_numpy()]
        _, _, dist = GEOD.inv(
            barangays.geometry.x.to_numpy(), barangays.geometry.y.to_numpy(), matched.x.to_numpy(), matched.y.to_numpy()
        )
        result = barangays.assign(
            facility_id=joined["facility_id"].to_numpy(),
            facility_name=joined["facility_name"].to_numpy(),
            distance_m=np.round(dist, 1),
        )

    result["category"] = category
    result["radius_m"] = radius_m
    result["within_radius"] = result["distance_m"] <= radius_m
    pop = pd.to_numeric(result["population"], errors="coerce").fillna(0)
    covered = pop[result["within_radius"].fillna(False)].sum()
    summary = {
        "category": category,
        "radius_m": radius_m,
        "barangays": int(len(result)),
        "barangays_within_radius": int(result["within_radius"].sum()),
        "population": int(pop.sum()),
        "population_within_radius": int(covered),
        "population_coverage": float(covered / pop.sum()) if pop.sum() else None,
        "median_distance_m": float(result["distance_m"].median()) if result["distance_m"].notna().any() else None,
    }
    return result, summary
