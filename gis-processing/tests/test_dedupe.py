import geopandas as gpd
from shapely.geometry import Point

from geobayan_etl.transform.dedupe import name_similarity, spatial_duplicates

# ~0.0001 degree of latitude is ~11 m.
BASE = (122.5, 10.7)


def frame(rows):
    return gpd.GeoDataFrame(
        [{"category_code": c, "name": n} for c, n, _ in rows],
        geometry=[Point(BASE[0] + dx, BASE[1] + dy) for _, _, (dx, dy) in rows],
        crs="EPSG:4326",
    )


def test_flags_close_similar_same_category():
    gdf = frame(
        [
            ("health_center", "San Isidro Health Center", (0, 0)),
            ("health_center", "Health Center San Isidro", (0, 0.0001)),  # ~11 m, same words
            ("school", "San Isidro Health Center", (0, 0.0001)),  # other category
            ("health_center", "Totally Different Clinic", (0, 0.0002)),  # name differs
            ("health_center", "San Isidro Health Center", (0.01, 0)),  # ~1 km away
        ]
    )
    mask, pairs = spatial_duplicates(gdf, radius_m=30, min_similarity=0.6)
    assert mask.tolist() == [False, True, False, False, False]
    assert len(pairs) == 1
    assert pairs.iloc[0]["distance_m"] < 30


def test_unnamed_points_are_duplicates_of_each_other_only():
    gdf = frame([("school", None, (0, 0)), ("school", None, (0, 0.00005)), ("school", "Named", (0, 0.00008))])
    mask, _ = spatial_duplicates(gdf, radius_m=30)
    assert mask.tolist() == [False, True, False]


def test_name_similarity():
    assert name_similarity(None, None) == 1.0
    assert name_similarity("A", None) is None
    assert name_similarity("Barangay Hall", "barangay hall") == 1.0
