"""Turns OSM objects (tags + coordinates) into GeoBayan facility records."""

from __future__ import annotations

import json
from collections.abc import Iterable, Mapping
from typing import Any

import geopandas as gpd
import pandas as pd

from ..categories import CategoryRules
from ..transform.clean import empty_facilities, parse_int


def osm_status(tags: Mapping[str, str]) -> str:
    if tags.get("disused") == "yes" or tags.get("abandoned") == "yes" or tags.get("opening_hours") == "closed":
        return "non_operational"
    if tags.get("construction") or tags.get("building") == "construction":
        return "under_construction"
    return "operational"


def osm_address(tags: Mapping[str, str]) -> str | None:
    parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:barangay") or tags.get("addr:suburb") or tags.get("addr:village"),
        tags.get("addr:city") or tags.get("addr:municipality"),
        tags.get("addr:province"),
    ]
    text = ", ".join(p for p in parts if p)
    return text or None


def osm_record(
    osm_type: str,
    osm_id: int,
    tags: Mapping[str, str],
    lon: float,
    lat: float,
    rules: CategoryRules,
) -> dict[str, Any] | None:
    category = rules.match(tags)
    if category is None:
        return None
    attributes = {k: tags[k] for k in rules.keep_tags if k in tags}
    return {
        "source": "osm",
        "source_id": f"{osm_type}/{osm_id}",
        "category_code": category,
        "name": tags.get("name") or tags.get("name:en") or tags.get("official_name"),
        "address": osm_address(tags),
        "status": osm_status(tags),
        "capacity": parse_int(tags.get("capacity") or tags.get("beds")),
        # JSON text: survives Parquet/GeoJSON round trips unchanged.
        "attributes": json.dumps(attributes, ensure_ascii=False),
        "lon": float(lon),
        "lat": float(lat),
    }


def records_to_gdf(records: Iterable[dict[str, Any]]) -> gpd.GeoDataFrame:
    df = pd.DataFrame(list(records))
    if df.empty:
        return empty_facilities()
    geometry = gpd.points_from_xy(df["lon"], df["lat"], crs="EPSG:4326")
    return gpd.GeoDataFrame(df.drop(columns=["lon", "lat"]), geometry=geometry)
