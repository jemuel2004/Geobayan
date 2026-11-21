"""Facility extraction from the Overpass API (good for provinces/regions;
for the whole country prefer the Geofabrik .osm.pbf route)."""

from __future__ import annotations

import logging
import time
from typing import Any

import geopandas as gpd
import requests

from ..categories import CategoryRules
from ..config import USER_AGENT, Settings
from .osm_common import osm_record, records_to_gdf

log = logging.getLogger(__name__)

BBox = tuple[float, float, float, float]  # min_lon, min_lat, max_lon, max_lat


def build_query(pairs: list[tuple[str, str]], bbox: BBox | None, timeout: int = 900) -> str:
    """Overpass QL for nodes, ways and relations carrying any of the key=value pairs."""
    if bbox:
        min_lon, min_lat, max_lon, max_lat = bbox
        prefix, scope = "", f"({min_lat},{min_lon},{max_lat},{max_lon})"  # Overpass order: S,W,N,E
    else:
        prefix, scope = 'area["ISO3166-1"="PH"][admin_level=2]->.ph;', "(area.ph)"
    body = "".join(f'nwr["{k}"="{v}"]{scope};' for k, v in pairs)
    return f"[out:json][timeout:{timeout}];{prefix}({body});out center tags;"


def fetch(url: str, query: str, pause: float, retries: int = 4) -> dict[str, Any]:
    for attempt in range(retries):
        response = requests.post(url, data={"data": query}, headers={"User-Agent": USER_AGENT}, timeout=960)
        if response.status_code == 200:
            return response.json()
        if response.status_code in (429, 502, 503, 504):
            wait = pause * (2 ** (attempt + 1))
            log.warning("Overpass returned %s, retrying in %.0fs", response.status_code, wait)
            time.sleep(wait)
            continue
        response.raise_for_status()
    raise RuntimeError("Overpass request kept failing; try again later or use the .osm.pbf route")


def extract_overpass(
    rules: CategoryRules,
    settings: Settings,
    bbox: BBox | None = None,
    categories: list[str] | None = None,
) -> gpd.GeoDataFrame:
    """One request per category, one request at a time (Overpass usage policy)."""
    records: dict[str, dict[str, Any]] = {}
    wanted = categories or rules.categories()
    for n, category in enumerate(wanted, start=1):
        pairs = rules.rules_for(category)
        if not pairs:
            log.warning("No OSM rules for category %s - skipped", category)
            continue
        log.info("[%d/%d] Overpass: %s (%s)", n, len(wanted), category, ", ".join(f"{k}={v}" for k, v in pairs))
        data = fetch(settings.overpass_url, build_query(pairs, bbox), settings.overpass_pause)
        added = 0
        for element in data.get("elements", []):
            tags = element.get("tags") or {}
            if element.get("type") == "node":
                lon, lat = element.get("lon"), element.get("lat")
            else:
                center = element.get("center") or {}
                lon, lat = center.get("lon"), center.get("lat")
            if lon is None or lat is None:
                continue
            record = osm_record(element["type"], element["id"], tags, lon, lat, rules)
            if record and record["source_id"] not in records:
                records[record["source_id"]] = record
                added += 1
        log.info("    %d features", added)
        if n < len(wanted):
            time.sleep(settings.overpass_pause)
    return records_to_gdf(records.values())
