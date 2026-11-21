"""Settings, constants and a tiny .env loader (no extra dependency)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # .../gis-processing


def _load_dotenv(path: Path) -> None:
    """Loads KEY=VALUE lines; variables already set in the environment win."""
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv(ROOT / ".env")

# Generous envelope of Philippine territory incl. the Kalayaan Island Group:
# (min_lon, min_lat, max_lon, max_lat). Same values as the backend importer.
PH_BOUNDS = (114.0, 4.0, 127.0, 21.5)

# Metric CRS for distance work. UTM zone 51N covers most of the country; the
# error for western Palawan (zone 50) is < 0.6 % - fine for the short radii
# used in duplicate detection. Final distances use geodesic calculations.
UTM_PH = "EPSG:32651"

# Identifies the client to public services without personal information.
USER_AGENT = "GeoBayan-ETL/1.0 (community infrastructure research)"


@dataclass(frozen=True)
class Settings:
    database_url: str
    overpass_url: str
    overpass_pause: float
    pbf_url: str
    data_dir: Path

    @property
    def raw_dir(self) -> Path:
        return self.data_dir / "raw"

    @property
    def processed_dir(self) -> Path:
        return self.data_dir / "processed"

    @property
    def reports_dir(self) -> Path:
        return self.data_dir / "reports"


def get_settings() -> Settings:
    data_dir = Path(os.environ.get("DATA_DIR", "data"))
    if not data_dir.is_absolute():
        data_dir = ROOT / data_dir
    return Settings(
        database_url=os.environ.get("DATABASE_URL", ""),
        overpass_url=os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter"),
        overpass_pause=float(os.environ.get("OVERPASS_PAUSE_SECONDS", "5")),
        pbf_url=os.environ.get("OSM_PBF_URL", "https://download.geofabrik.de/asia/philippines-latest.osm.pbf"),
        data_dir=data_dir,
    )
