"""Administrative boundaries: read Shapefile / GeoPackage / GeoJSON, map
columns to PSGC fields and upsert into admin_boundaries.

Presets
  hdx       OCHA HDX "Philippines - Subnational Administrative Boundaries"
            (COD-AB): ADM{n}_PCODE, ADM{n}_EN, parent ADM{n-1}_PCODE
  geobayan  psgc_code, name, parent_psgc, region_psgc, province_psgc, municipality_psgc
"""

from __future__ import annotations

import logging
from typing import Any

import geopandas as gpd
import pandas as pd
import psycopg
from shapely.geometry import MultiPolygon
from shapely.geometry.base import BaseGeometry

from ..db import bulk_insert, is_embedded_dev_db
from ..transform.clean import clean_text, normalize_psgc, pad_psgc_9_to_10

log = logging.getLogger(__name__)

LEVEL_N = {"region": 1, "province": 2, "municipality": 3, "barangay": 4}


def _preset(preset: str, level: str) -> dict[str, str | None]:
    n = LEVEL_N[level]
    if preset == "hdx":
        return {
            "code": f"ADM{n}_PCODE",
            "name": f"ADM{n}_EN",
            "parent": f"ADM{n - 1}_PCODE" if n > 1 else None,
            "region": "ADM1_PCODE",
            "province": "ADM2_PCODE" if n >= 2 else None,
            "municipality": "ADM3_PCODE" if n >= 3 else None,
        }
    if preset == "geobayan":
        return {
            "code": "psgc_code",
            "name": "name",
            "parent": "parent_psgc",
            "region": "region_psgc",
            "province": "province_psgc",
            "municipality": "municipality_psgc",
        }
    raise ValueError(f"Unknown column preset {preset!r} (use hdx or geobayan)")


def polygonal(geom: BaseGeometry | None) -> MultiPolygon | None:
    """Keeps only the polygonal part of a geometry, as a MultiPolygon."""
    if geom is None or geom.is_empty:
        return None
    if geom.geom_type == "MultiPolygon":
        return geom  # type: ignore[return-value]
    if geom.geom_type == "Polygon":
        return MultiPolygon([geom])
    if geom.geom_type == "GeometryCollection":
        parts = []
        for g in geom.geoms:  # type: ignore[attr-defined]
            if g.geom_type == "Polygon":
                parts.append(g)
            elif g.geom_type == "MultiPolygon":
                parts.extend(g.geoms)
        return MultiPolygon(parts) if parts else None
    return None


def read_boundaries(
    path: str,
    level: str,
    preset: str = "hdx",
    layer: str | None = None,
    overrides: dict[str, str] | None = None,
    pad_psgc: bool = False,
) -> tuple[gpd.GeoDataFrame, dict[str, int]]:
    gdf = gpd.read_file(path, layer=layer) if layer else gpd.read_file(path)
    report = {"input_rows": int(len(gdf))}
    if gdf.crs is None:
        log.warning("No CRS in %s - assuming WGS 84 (EPSG:4326)", path)
        gdf = gdf.set_crs("EPSG:4326")
    elif gdf.crs.to_epsg() != 4326:
        gdf = gdf.to_crs("EPSG:4326")

    mapping = {**_preset(preset, level), **(overrides or {})}
    lower = {c.lower(): c for c in gdf.columns}

    def column(key: str) -> pd.Series:
        name = mapping.get(key)
        if not name:
            return pd.Series([None] * len(gdf), index=gdf.index, dtype=object)
        actual = lower.get(name.lower())
        if actual is None:
            if key in ("code", "name"):
                raise SystemExit(f"Column {name!r} not found in {path}. Available: {', '.join(gdf.columns)}")
            return pd.Series([None] * len(gdf), index=gdf.index, dtype=object)
        return gdf[actual]

    def codes(key: str) -> pd.Series:
        values = column(key).map(normalize_psgc)
        return values.map(pad_psgc_9_to_10) if pad_psgc else values

    out = gpd.GeoDataFrame(
        {
            "psgc_code": codes("code").astype(object),
            "name": column("name").map(lambda v: clean_text(v, 150)).astype(object),
            "level": level,
            "parent_psgc": codes("parent").astype(object),
            "region_psgc": codes("region").astype(object),
            "province_psgc": codes("province").astype(object),
            "municipality_psgc": codes("municipality").astype(object),
        },
        geometry=gdf.geometry.make_valid().map(polygonal),
        crs="EPSG:4326",
        index=gdf.index,
    )
    invalid = out["psgc_code"].isna() | out["name"].isna() | out.geometry.isna()
    report["dropped_invalid"] = int(invalid.sum())
    out = out.loc[~invalid].copy()
    dup = out.duplicated(subset=["psgc_code"], keep="last")
    report["dropped_duplicate_code"] = int(dup.sum())
    out = out.loc[~dup].reset_index(drop=True)
    report["output_rows"] = int(len(out))
    return out, report


UPSERT_SQL = """
WITH upserted AS (
  INSERT INTO admin_boundaries
    (psgc_code, name, level, parent_psgc, region_psgc, province_psgc, municipality_psgc, geom, source, dataset_id)
  SELECT b.psgc_code, b.name, b.level, b.parent_psgc, b.region_psgc, b.province_psgc, b.municipality_psgc,
         ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromWKB(decode(b.wkb, 'hex')), 4326)), 3)),
         %(source)s, %(dataset)s::uuid
    FROM etl_boundaries b
  ON CONFLICT (psgc_code) DO UPDATE SET
    name              = EXCLUDED.name,
    level             = EXCLUDED.level,
    parent_psgc       = COALESCE(EXCLUDED.parent_psgc, admin_boundaries.parent_psgc),
    region_psgc       = COALESCE(EXCLUDED.region_psgc, admin_boundaries.region_psgc),
    province_psgc     = COALESCE(EXCLUDED.province_psgc, admin_boundaries.province_psgc),
    municipality_psgc = COALESCE(EXCLUDED.municipality_psgc, admin_boundaries.municipality_psgc),
    geom              = EXCLUDED.geom,
    source            = EXCLUDED.source,
    dataset_id        = EXCLUDED.dataset_id
  RETURNING (xmax = 0) AS inserted
)
SELECT count(*) FILTER (WHERE inserted) AS inserted_rows, count(*) FILTER (WHERE NOT inserted) AS updated_rows FROM upserted
"""


def load_boundaries(conn: psycopg.Connection, gdf: gpd.GeoDataFrame, dataset_id: str, source: str) -> dict[str, Any]:
    with conn.cursor() as cur:
        cur.execute(
            """CREATE TEMP TABLE etl_boundaries (
                 psgc_code text, name text, level text, parent_psgc text, region_psgc text,
                 province_psgc text, municipality_psgc text, wkb text
               ) ON COMMIT DROP"""
        )
        bulk_insert(
            cur,
            "etl_boundaries",
            ["psgc_code", "name", "level", "parent_psgc", "region_psgc", "province_psgc", "municipality_psgc", "wkb"],
            ["text"] * 8,
            (
                (r.psgc_code, r.name, r.level, r.parent_psgc, r.region_psgc, r.province_psgc, r.municipality_psgc, r.geometry.wkb_hex)
                for r in gdf.itertuples(index=False)
            ),
            use_copy=not is_embedded_dev_db(conn),
            chunk=200,  # polygons can be large
        )
        cur.execute(UPSERT_SQL, {"source": source, "dataset": dataset_id})
        inserted, updated = cur.fetchone()  # type: ignore[misc]
        log.info("Boundaries: %d inserted, %d updated", inserted, updated)
        cur.execute("SELECT rebuild_boundary_hierarchy()")
        cur.execute("SELECT assign_facility_admin_areas(NULL, true)")
        assigned = cur.fetchone()[0]  # type: ignore[index]
        cur.execute("SELECT refresh_area_population()")
    return {"inserted_rows": int(inserted), "updated_rows": int(updated), "facilities_assigned": int(assigned)}
