import geopandas as gpd
from shapely.geometry import Point, Polygon

from geobayan_etl.transform.clean import (
    clean_facilities,
    clean_text,
    normalize_psgc,
    normalize_status,
    pad_psgc_9_to_10,
    parse_int,
)

VALID = {"school", "health_center"}


def frame(rows):
    return gpd.GeoDataFrame(
        [{k: v for k, v in r.items() if k != "geometry"} for r in rows],
        geometry=[r["geometry"] for r in rows],
        crs="EPSG:4326",
    )


def test_clean_facilities_rules():
    gdf = frame(
        [
            {"source": "osm", "source_id": "node/1", "category_code": "school", "name": "  San Isidro   ES ", "status": None, "geometry": Point(121.0, 14.6)},
            {"source": "osm", "source_id": "node/2", "category_code": "school", "name": "Swapped", "status": "Closed", "geometry": Point(14.6, 121.05)},
            {"source": "osm", "source_id": "node/3", "category_code": "school", "name": "Tokyo", "status": None, "geometry": Point(139.7, 35.6)},
            {"source": "osm", "source_id": "node/4", "category_code": "spaceport", "name": "Unknown", "status": None, "geometry": Point(121.0, 14.6)},
            {"source": "osm", "source_id": "node/1", "category_code": "school", "name": "Repeat", "status": None, "geometry": Point(121.0, 14.6)},
            {
                "source": "osm",
                "source_id": "way/5",
                "category_code": "health_center",
                "name": "Clinic",
                "status": "active",
                "geometry": Polygon([(121.0, 14.0), (121.002, 14.0), (121.002, 14.002), (121.0, 14.002)]),
            },
        ]
    )
    out, report = clean_facilities(gdf, VALID)
    assert report["input_rows"] == 6
    assert report["fixed_swapped_coordinates"] == 1
    assert report["dropped_outside_philippines"] == 1
    assert report["dropped_unknown_category"] == 1
    assert report["dropped_duplicate_source_id"] == 1
    assert report["converted_to_point"] == 1
    assert report["output_rows"] == 3
    assert list(out["name"]) == ["San Isidro ES", "Swapped", "Clinic"]
    swapped = out.loc[out["name"] == "Swapped"].geometry.iloc[0]
    assert (swapped.x, swapped.y) == (121.05, 14.6)
    assert list(out["status"]) == ["operational", "non_operational", "operational"]
    assert all(out.geom_type == "Point")


def test_helpers():
    assert clean_text("  a   b ") == "a b"
    assert clean_text(float("nan")) is None
    assert normalize_status("Under Construction") == "under_construction"
    assert normalize_status("weird") == "unknown"
    assert parse_int("12,345") == 12345
    assert parse_int("abc") is None
    assert normalize_psgc("PH0102801001") == "0102801001"
    assert normalize_psgc("102801001.0") == "102801001"
    assert normalize_psgc("x") is None
    assert pad_psgc_9_to_10("012801001") == "0102801001"
    assert pad_psgc_9_to_10("0102801001") == "0102801001"
