"""Cleaning and validation rules (mirrors backend/src/modules/datasets/import/normalize.ts)."""

from __future__ import annotations

import math
import re
from typing import Any

import geopandas as gpd
import numpy as np
import pandas as pd

from ..config import PH_BOUNDS

FACILITY_COLUMNS = ["source", "source_id", "category_code", "name", "address", "status", "capacity", "attributes"]

STATUS_ALIASES = {
    "operational": "operational",
    "active": "operational",
    "open": "operational",
    "functional": "operational",
    "existing": "operational",
    "in_operation": "operational",
    "yes": "operational",
    "non_operational": "non_operational",
    "nonoperational": "non_operational",
    "not_operational": "non_operational",
    "closed": "non_operational",
    "inactive": "non_operational",
    "non_functional": "non_operational",
    "abandoned": "non_operational",
    "disused": "non_operational",
    "damaged": "non_operational",
    "under_construction": "under_construction",
    "construction": "under_construction",
    "ongoing": "under_construction",
    "being_built": "under_construction",
    "unknown": "unknown",
}


def is_missing(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, float) and math.isnan(value):
        return True
    try:
        return bool(pd.isna(value))
    except (TypeError, ValueError):
        return False


def normalize_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", value.strip().lower()).strip("_")


def clean_text(value: Any, max_len: int = 300) -> str | None:
    if is_missing(value):
        return None
    text = re.sub(r"\s+", " ", str(value)).strip()
    return text[:max_len] if text else None


def normalize_status(value: Any) -> str:
    if is_missing(value) or not str(value).strip():
        return "operational"
    return STATUS_ALIASES.get(normalize_key(str(value)), "unknown")


def parse_int(value: Any) -> int | None:
    if is_missing(value):
        return None
    text = str(value).replace(",", "").replace(" ", "").strip()
    try:
        number = float(text)
    except ValueError:
        return None
    if math.isnan(number) or math.isinf(number):
        return None
    return int(round(number))


def normalize_psgc(value: Any) -> str | None:
    """'PH0102801001' -> '0102801001'; returns None for anything that is not 2-12 digits."""
    if is_missing(value):
        return None
    text = str(value).strip()
    if text.endswith(".0"):  # codes read as floats from spreadsheets
        text = text[:-2]
    digits = re.sub(r"\D", "", re.sub(r"^PH", "", text, flags=re.IGNORECASE))
    return digits if 2 <= len(digits) <= 12 else None


def pad_psgc_9_to_10(code: str | None) -> str | None:
    """Converts a 9-digit PSGC (RR PP MM BBB) to the 10-digit form (RR PPP MM BBB)
    by widening the province segment. Valid for regular provinces; verify NCR and
    special codes against the PSA PSGC publication before relying on it."""
    if code and len(code) == 9:
        return f"{code[:2]}0{code[2:]}"
    return code


def in_philippines(lon: float, lat: float) -> bool:
    min_lon, min_lat, max_lon, max_lat = PH_BOUNDS
    return min_lon <= lon <= max_lon and min_lat <= lat <= max_lat


def empty_facilities() -> gpd.GeoDataFrame:
    return gpd.GeoDataFrame({c: pd.Series(dtype="object") for c in FACILITY_COLUMNS}, geometry=gpd.GeoSeries([], crs="EPSG:4326"))


def clean_facilities(gdf: gpd.GeoDataFrame, valid_categories: set[str]) -> tuple[gpd.GeoDataFrame, dict[str, int]]:
    """Validates and normalizes facility points. Returns (clean rows, report)."""
    report: dict[str, int] = {"input_rows": int(len(gdf))}
    if gdf.empty:
        return empty_facilities(), report | {"output_rows": 0}

    df = gdf.copy()
    if df.crs is None:
        df = df.set_crs("EPSG:4326")
    elif df.crs.to_epsg() != 4326:
        df = df.to_crs("EPSG:4326")
    for col in FACILITY_COLUMNS:
        if col not in df.columns:
            df[col] = None

    # 1. Geometry must exist.
    missing = df.geometry.isna() | df.geometry.is_empty
    report["dropped_missing_geometry"] = int(missing.sum())
    df = df.loc[~missing].copy()

    # 2. Lines and polygons are represented by a point guaranteed to lie on them.
    report["converted_to_point"] = int((df.geom_type != "Point").sum())
    points = df.geometry.representative_point()
    x = points.x.to_numpy(dtype=float)
    y = points.y.to_numpy(dtype=float)

    # 3. Swapped coordinates are fixed; anything else outside the country is dropped.
    min_lon, min_lat, max_lon, max_lat = PH_BOUNDS
    inside = (x >= min_lon) & (x <= max_lon) & (y >= min_lat) & (y <= max_lat)
    swapped = ~inside & (y >= min_lon) & (y <= max_lon) & (x >= min_lat) & (x <= max_lat)
    report["fixed_swapped_coordinates"] = int(swapped.sum())
    keep = inside | swapped
    report["dropped_outside_philippines"] = int((~keep).sum())
    new_x = np.round(np.where(swapped, y, x), 7)
    new_y = np.round(np.where(swapped, x, y), 7)
    df = gpd.GeoDataFrame(
        df.drop(columns=df.geometry.name),
        geometry=gpd.points_from_xy(new_x, new_y, crs="EPSG:4326"),
        index=df.index,
    )
    df = df.loc[keep].copy()

    # 4. Category must exist in the GeoBayan taxonomy.
    unknown = ~df["category_code"].isin(list(valid_categories))
    report["dropped_unknown_category"] = int(unknown.sum())
    df = df.loc[~unknown].copy()

    # 5. Text fields and status.
    df["name"] = df["name"].map(lambda v: clean_text(v, 200)).astype(object)
    df["address"] = df["address"].map(lambda v: clean_text(v, 300)).astype(object)
    df["status"] = df["status"].map(normalize_status).astype(object)
    df["source"] = df["source"].map(lambda v: clean_text(v, 60) or "upload").astype(object)
    df["source_id"] = df["source_id"].map(lambda v: clean_text(v, 100)).astype(object)
    df["capacity"] = df["capacity"].map(parse_int).astype(object)

    # 6. The same source record must appear only once.
    has_id = df["source_id"].notna()
    dup_source = has_id & df.duplicated(subset=["source", "source_id"], keep="first")
    report["dropped_duplicate_source_id"] = int(dup_source.sum())
    df = df.loc[~dup_source].copy()

    report["output_rows"] = int(len(df))
    return df.reset_index(drop=True), report
