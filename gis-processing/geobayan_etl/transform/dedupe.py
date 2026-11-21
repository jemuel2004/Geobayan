"""Spatial + name duplicate detection for facility points."""

from __future__ import annotations

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
from rapidfuzz import fuzz

from ..config import UTM_PH
from .clean import is_missing


def name_similarity(a: object, b: object) -> float | None:
    """0..1 similarity (word-order insensitive); 1.0 when both are unnamed; None when only one is."""
    a_missing, b_missing = is_missing(a) or not str(a).strip(), is_missing(b) or not str(b).strip()
    if a_missing and b_missing:
        return 1.0
    if a_missing or b_missing:
        return None
    return fuzz.token_sort_ratio(str(a).lower(), str(b).lower()) / 100.0


def spatial_duplicates(
    gdf: gpd.GeoDataFrame,
    radius_m: float = 30.0,
    min_similarity: float = 0.6,
) -> tuple[pd.Series, pd.DataFrame]:
    """Flags later rows that duplicate an earlier row: same category, within
    `radius_m` meters and with similar names (or both unnamed).

    Returns (boolean mask aligned to gdf.index, table of duplicate pairs).
    """
    columns = ["kept_index", "duplicate_index", "category_code", "kept_name", "duplicate_name", "distance_m", "similarity"]
    if gdf.empty or radius_m <= 0:
        return pd.Series(False, index=gdf.index), pd.DataFrame(columns=columns)

    projected = gdf.to_crs(UTM_PH)
    geoms = np.asarray(projected.geometry.to_numpy(), dtype=object)
    tree = shapely.STRtree(geoms)
    left, right = tree.query(geoms, predicate="dwithin", distance=radius_m)
    earlier = left < right
    left, right = left[earlier], right[earlier]

    categories = gdf["category_code"].to_numpy(dtype=object)
    names = gdf["name"].to_numpy(dtype=object)
    drop = np.zeros(len(gdf), dtype=bool)
    pairs: list[dict[str, object]] = []
    for i, j in zip(left.tolist(), right.tolist()):
        if categories[i] != categories[j]:
            continue
        similarity = name_similarity(names[i], names[j])
        if similarity is None or similarity < min_similarity:
            continue
        drop[j] = True
        pairs.append(
            {
                "kept_index": gdf.index[i],
                "duplicate_index": gdf.index[j],
                "category_code": categories[i],
                "kept_name": names[i],
                "duplicate_name": names[j],
                "distance_m": round(float(shapely.distance(geoms[i], geoms[j])), 1),
                "similarity": round(similarity, 3),
            }
        )
    return pd.Series(drop, index=gdf.index), pd.DataFrame(pairs, columns=columns)
