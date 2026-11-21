"""Loads cleaned facility points into PostGIS (upsert on source + source_id)."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from typing import Any

import geopandas as gpd
import psycopg

from ..db import bulk_insert, is_embedded_dev_db
from ..transform.clean import is_missing, parse_int

log = logging.getLogger(__name__)

UPSERT_SQL = """
WITH upserted AS (
  INSERT INTO facilities (dataset_id, category_code, name, source, source_id, address, status, capacity, attributes, geom)
  SELECT %(dataset)s::uuid, e.category_code, e.name, e.source, e.source_id, e.address,
         COALESCE(e.status, 'operational'), e.capacity, COALESCE(e.attributes, '{}'::jsonb),
         ST_SetSRID(ST_MakePoint(e.lon, e.lat), 4326)
    FROM etl_facilities e
  ON CONFLICT (source, source_id) WHERE source_id IS NOT NULL DO UPDATE SET
    dataset_id        = EXCLUDED.dataset_id,
    category_code     = EXCLUDED.category_code,
    name              = COALESCE(EXCLUDED.name, facilities.name),
    address           = COALESCE(EXCLUDED.address, facilities.address),
    status            = EXCLUDED.status,
    capacity          = COALESCE(EXCLUDED.capacity, facilities.capacity),
    attributes        = facilities.attributes || EXCLUDED.attributes,
    geom              = EXCLUDED.geom,
    barangay_psgc     = NULL,
    municipality_psgc = NULL,
    province_psgc     = NULL,
    region_psgc       = NULL
  RETURNING (xmax = 0) AS inserted
)
SELECT count(*) FILTER (WHERE inserted) AS inserted_rows, count(*) FILTER (WHERE NOT inserted) AS updated_rows FROM upserted
"""


def _attributes(value: Any) -> str:
    if is_missing(value):
        return "{}"
    if isinstance(value, dict):
        return json.dumps(value, ensure_ascii=False)
    text = str(value)
    try:
        json.loads(text)
        return text
    except ValueError:
        return json.dumps({"note": text}, ensure_ascii=False)


def _text(value: Any) -> str | None:
    return None if is_missing(value) else str(value)


def _rows(gdf: gpd.GeoDataFrame) -> Iterator[tuple[Any, ...]]:
    for rec in gdf.itertuples(index=False):
        geom = rec.geometry
        yield (
            rec.category_code,
            _text(rec.name),
            _text(rec.source) or "upload",
            _text(rec.source_id),
            _text(rec.address),
            _text(rec.status) or "operational",
            parse_int(rec.capacity),
            _attributes(rec.attributes),
            round(float(geom.x), 7),
            round(float(geom.y), 7),
        )


def load_facilities(conn: psycopg.Connection, gdf: gpd.GeoDataFrame, dataset_id: str) -> dict[str, int]:
    """Inserts new facilities and updates ones already loaded from the same source."""
    with conn.cursor() as cur:
        cur.execute(
            """CREATE TEMP TABLE etl_facilities (
                 category_code text, name text, source text, source_id text, address text,
                 status text, capacity integer, attributes jsonb, lon double precision, lat double precision
               ) ON COMMIT DROP"""
        )
        bulk_insert(
            cur,
            "etl_facilities",
            ["category_code", "name", "source", "source_id", "address", "status", "capacity", "attributes", "lon", "lat"],
            ["text", "text", "text", "text", "text", "text", "int", "jsonb", "float8", "float8"],
            _rows(gdf),
            use_copy=not is_embedded_dev_db(conn),
        )
        cur.execute(UPSERT_SQL, {"dataset": dataset_id})
        inserted, updated = cur.fetchone()  # type: ignore[misc]
        log.info("Facilities: %d inserted, %d updated", inserted, updated)
        cur.execute("SELECT assign_facility_admin_areas(%s::uuid, true)", (dataset_id,))
        assigned = cur.fetchone()[0]  # type: ignore[index]
        cur.execute("SELECT count(*) FROM facilities WHERE dataset_id = %s::uuid AND barangay_psgc IS NULL", (dataset_id,))
        unassigned = cur.fetchone()[0]  # type: ignore[index]
    return {"inserted_rows": int(inserted), "updated_rows": int(updated), "assigned": int(assigned), "unassigned": int(unassigned)}
