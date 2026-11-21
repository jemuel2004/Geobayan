"""Facility extraction from an OpenStreetMap .osm.pbf extract (e.g. Geofabrik
Philippines) with pyosmium. Handles the whole country in one pass."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import geopandas as gpd
import requests
import shapely.wkb

from ..categories import CategoryRules
from ..config import USER_AGENT
from .osm_common import osm_record, records_to_gdf

log = logging.getLogger(__name__)


def download(url: str, dest: Path) -> Path:
    """Streams a (large) file to disk; skips the download when it already exists."""
    if dest.exists():
        log.info("Using existing %s", dest)
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    log.info("Downloading %s", url)
    with requests.get(url, stream=True, headers={"User-Agent": USER_AGENT}, timeout=60) as response:
        response.raise_for_status()
        total = int(response.headers.get("content-length", 0))
        done = 0
        with tmp.open("wb") as fh:
            for chunk in response.iter_content(chunk_size=1 << 20):
                fh.write(chunk)
                done += len(chunk)
                if total and done % (50 << 20) < (1 << 20):
                    log.info("    %.0f%%", 100 * done / total)
    tmp.replace(dest)
    return dest


def extract_pbf(path: Path, rules: CategoryRules) -> gpd.GeoDataFrame:
    try:
        import osmium
    except ImportError as err:  # optional dependency
        raise SystemExit("The .osm.pbf route needs pyosmium: pip install -r requirements-pbf.txt") from err

    keys = rules.keys()

    class FacilityHandler(osmium.SimpleHandler):
        def __init__(self) -> None:
            super().__init__()
            self.records: list[dict[str, Any]] = []
            self.wkb = osmium.geom.WKBFactory()

        @staticmethod
        def _relevant(tags: Any) -> bool:
            return any(k in tags for k in keys)

        def node(self, n: Any) -> None:
            if not self._relevant(n.tags) or not n.location.valid():
                return
            record = osm_record("node", n.id, {t.k: t.v for t in n.tags}, n.location.lon, n.location.lat, rules)
            if record:
                self.records.append(record)

        def area(self, a: Any) -> None:
            # Closed ways and multipolygon relations (buildings, compounds).
            if not self._relevant(a.tags):
                return
            tags = {t.k: t.v for t in a.tags}
            if rules.match(tags) is None:
                return
            try:
                geom = shapely.wkb.loads(self.wkb.create_multipolygon(a), hex=True)
            except Exception:  # broken geometry in OSM - skip the object
                return
            point = geom.representative_point()
            osm_type = "way" if a.from_way() else "relation"
            record = osm_record(osm_type, a.orig_id(), tags, point.x, point.y, rules)
            if record:
                self.records.append(record)

    handler = FacilityHandler()
    log.info("Reading %s (this can take several minutes for the whole country)", path)
    handler.apply_file(str(path), locations=True, idx="flex_mem")
    log.info("Found %d facilities", len(handler.records))
    return records_to_gdf(handler.records)
