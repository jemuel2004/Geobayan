"""Command line interface: python -m geobayan_etl <command> --help"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from datetime import date
from pathlib import Path
from typing import Any

import geopandas as gpd
import pandas as pd

from . import __version__
from .categories import load_rules
from .config import get_settings
from .transform.clean import clean_facilities, normalize_key

log = logging.getLogger("geobayan_etl")

OSM_SOURCE = "OpenStreetMap contributors"
OSM_LICENSE = "ODbL-1.0"
OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"


# ---------------------------------------------------------------------------
# File helpers
# ---------------------------------------------------------------------------

def read_facilities(path: Path, default_category: str | None = None) -> gpd.GeoDataFrame:
    """GeoParquet, GeoJSON, GeoPackage, Shapefile or CSV (latitude/longitude columns)."""
    suffix = path.suffix.lower()
    if suffix == ".parquet":
        gdf = gpd.read_parquet(path)
    elif suffix == ".csv":
        df = pd.read_csv(path, dtype=str, encoding="utf-8-sig")
        cols = {normalize_key(c): c for c in df.columns}
        lat = next((cols[k] for k in ("latitude", "lat", "y") if k in cols), None)
        lon = next((cols[k] for k in ("longitude", "lon", "lng", "long", "x") if k in cols), None)
        if not lat or not lon:
            raise SystemExit("CSV needs latitude and longitude columns (decimal degrees, WGS 84)")
        gdf = gpd.GeoDataFrame(
            df.rename(columns={cols.get(k, k): k for k in ("name", "category", "category_code", "source_id", "address", "status", "capacity") if k in cols}),
            geometry=gpd.points_from_xy(pd.to_numeric(df[lon], errors="coerce"), pd.to_numeric(df[lat], errors="coerce")),
            crs="EPSG:4326",
        )
        if "category_code" not in gdf.columns and "category" in gdf.columns:
            gdf["category_code"] = gdf["category"]
    else:
        gdf = gpd.read_file(path)
    if "category_code" not in gdf.columns:
        if not default_category:
            raise SystemExit("No category_code column: pass --category for a single-category file")
        gdf["category_code"] = default_category
    elif default_category:
        gdf["category_code"] = gdf["category_code"].fillna(default_category)
    if "source" not in gdf.columns:
        gdf["source"] = None
    return gdf


def write_frame(gdf: gpd.GeoDataFrame, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.suffix.lower() == ".parquet":
        gdf.to_parquet(path)
    else:
        gdf.to_file(path)
    log.info("Wrote %d rows to %s", len(gdf), path)


def dataset_args(p: argparse.ArgumentParser, *, osm_defaults: bool = False) -> None:
    g = p.add_argument_group("dataset (provenance shown in GeoBayan)")
    if osm_defaults:
        # Stable name: monthly re-runs update the same dataset instead of creating new ones.
        g.add_argument("--dataset", default="OpenStreetMap facilities", help="Dataset name (default: %(default)s)")
    else:
        g.add_argument("--dataset", required=True, help="Dataset name; re-running with the same name updates it")
    g.add_argument("--source-name", default=OSM_SOURCE if osm_defaults else None, required=not osm_defaults)
    g.add_argument("--source-url", default="https://www.openstreetmap.org" if osm_defaults else None)
    g.add_argument("--license", default=OSM_LICENSE if osm_defaults else None, required=not osm_defaults)
    g.add_argument("--attribution", default=OSM_ATTRIBUTION if osm_defaults else None)
    g.add_argument("--coverage", help="Coverage area, e.g. 'Philippines' or 'Region VI'")
    g.add_argument("--description")
    g.add_argument("--publish", action="store_true", help="Make the dataset visible on the public portal")


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------

def extract(args: argparse.Namespace) -> gpd.GeoDataFrame:
    settings = get_settings()
    rules = load_rules()
    categories = [c.strip() for c in args.categories.split(",")] if args.categories else None
    if args.source == "pbf":
        from .extract.osm_pbf import download, extract_pbf

        pbf = Path(args.pbf) if args.pbf else settings.raw_dir / "philippines-latest.osm.pbf"
        if args.download:
            download(settings.pbf_url, pbf)
        if not pbf.exists():
            raise SystemExit(f"{pbf} not found. Pass --download or --pbf PATH (https://download.geofabrik.de/asia/philippines.html)")
        gdf = extract_pbf(pbf, rules)
        if categories:
            gdf = gdf[gdf["category_code"].isin(categories)].copy()
        if args.bbox:
            min_lon, min_lat, max_lon, max_lat = args.bbox
            gdf = gdf.cx[min_lon:max_lon, min_lat:max_lat].copy()
    else:
        from .extract.overpass import extract_overpass

        gdf = extract_overpass(rules, settings, bbox=tuple(args.bbox) if args.bbox else None, categories=categories)
    log.info("Extracted %d OSM facilities", len(gdf))
    return gdf


def clean_and_dedupe(gdf: gpd.GeoDataFrame, valid: set[str], radius: float, similarity: float) -> tuple[gpd.GeoDataFrame, dict[str, Any], pd.DataFrame]:
    from .transform.dedupe import spatial_duplicates

    cleaned, report = clean_facilities(gdf, valid)
    mask, pairs = spatial_duplicates(cleaned, radius_m=radius, min_similarity=similarity)
    report["dropped_spatial_duplicates"] = int(mask.sum())
    result = cleaned.loc[~mask].reset_index(drop=True)
    report["output_rows"] = int(len(result))
    return result, report, pairs


def summarize(report: dict[str, Any], load: dict[str, Any]) -> dict[str, Any]:
    invalid = sum(int(report.get(k, 0)) for k in ("dropped_missing_geometry", "dropped_outside_philippines", "dropped_unknown_category"))
    duplicates = int(report.get("dropped_duplicate_source_id", 0)) + int(report.get("dropped_spatial_duplicates", 0))
    warnings = []
    if load.get("unassigned"):
        warnings.append(f"{load['unassigned']:,} facilities are outside the loaded barangay boundaries.")
    if report.get("fixed_swapped_coordinates"):
        warnings.append(f"{report['fixed_swapped_coordinates']:,} rows had swapped latitude/longitude (fixed).")
    return {
        "total_rows": int(report.get("input_rows", 0)),
        "valid_rows": int(report.get("output_rows", 0)),
        "inserted_rows": int(load.get("inserted_rows", 0)),
        "updated_rows": int(load.get("updated_rows", 0)),
        "duplicate_rows": duplicates,
        "invalid_rows": invalid,
        "fixed_rows": int(report.get("fixed_swapped_coordinates", 0)) + int(report.get("converted_to_point", 0)),
        "warnings": warnings,
    }


def load_into_db(gdf: gpd.GeoDataFrame, report: dict[str, Any], args: argparse.Namespace, file_label: str) -> None:
    from .db import connect, ensure_dataset, finish_dataset, finish_job, start_job, valid_category_codes
    from .load.facilities import load_facilities

    settings = get_settings()
    with connect(settings.database_url) as conn:
        valid = valid_category_codes(conn)
        unknown = ~gdf["category_code"].isin(list(valid))
        if unknown.any():
            log.warning("Skipping %d rows whose category is not in the database taxonomy", int(unknown.sum()))
            report["dropped_unknown_category"] = int(report.get("dropped_unknown_category", 0)) + int(unknown.sum())
            gdf = gdf.loc[~unknown]
        dataset_id = ensure_dataset(
            conn,
            name=args.dataset,
            kind="facilities",
            source_name=args.source_name,
            source_url=args.source_url,
            license=args.license,
            attribution=args.attribution,
            coverage_area=args.coverage,
            description=args.description,
        )
        job_id = start_job(conn, dataset_id, file_label, {"pipeline": "gis-processing", "report": report})
        conn.commit()
        try:
            load = load_facilities(conn, gdf, dataset_id)
            summary = summarize(report, load)
            finish_job(conn, job_id, summary)
            records = finish_dataset(conn, dataset_id, "facilities", summary, publish=args.publish)
            conn.commit()
        except Exception as err:
            conn.rollback()
            finish_job(conn, job_id, summarize(report, {}), error=str(err)[:1000])
            conn.execute("UPDATE datasets SET status = CASE WHEN record_count > 0 THEN 'ready' ELSE 'error' END WHERE id = %s::uuid", (dataset_id,))
            conn.commit()
            raise
    log.info("Dataset %r now holds %d facilities (%d new, %d updated)", args.dataset, records, load["inserted_rows"], load["updated_rows"])


def cmd_extract_osm(args: argparse.Namespace) -> None:
    gdf = extract(args)
    out = Path(args.out) if args.out else get_settings().processed_dir / f"osm_facilities_{date.today():%Y%m%d}.parquet"
    write_frame(gdf, out)


def cmd_clean(args: argparse.Namespace) -> None:
    rules = load_rules()
    gdf = read_facilities(Path(args.input), args.category)
    result, report, pairs = clean_and_dedupe(gdf, set(rules.categories()) | set(args.extra_categories or []), args.radius, args.similarity)
    out = Path(args.out)
    write_frame(result, out)
    report_path = out.with_suffix(".report.json")
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    if len(pairs):
        pairs.to_csv(out.with_suffix(".duplicates.csv"), index=False)
    log.info("Cleaning report: %s", json.dumps(report))


def cmd_load_facilities(args: argparse.Namespace) -> None:
    path = Path(args.input)
    gdf = read_facilities(path, args.category)
    report_path = path.with_suffix(".report.json")
    report = json.loads(report_path.read_text(encoding="utf-8")) if report_path.exists() else {"input_rows": len(gdf), "output_rows": len(gdf)}
    if not args.skip_clean:
        from .db import connect, valid_category_codes

        with connect(get_settings().database_url) as conn:
            valid = valid_category_codes(conn)
        gdf, report, _ = clean_and_dedupe(gdf, valid, args.radius, args.similarity)
    load_into_db(gdf, report, args, path.name)


def cmd_osm_pipeline(args: argparse.Namespace) -> None:
    gdf = extract(args)
    settings = get_settings()
    raw_out = settings.processed_dir / f"osm_facilities_{date.today():%Y%m%d}.parquet"
    write_frame(gdf, raw_out)
    result, report, pairs = clean_and_dedupe(gdf, set(load_rules().categories()), args.radius, args.similarity)
    clean_out = raw_out.with_name(raw_out.stem + "_clean.parquet")
    write_frame(result, clean_out)
    clean_out.with_suffix(".report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    if len(pairs):
        pairs.to_csv(clean_out.with_suffix(".duplicates.csv"), index=False)
    log.info("Cleaning report: %s", json.dumps(report))
    load_into_db(result, report, args, f"osm-{args.source}-{date.today():%Y%m%d}")


def cmd_load_boundaries(args: argparse.Namespace) -> None:
    from .db import connect, ensure_dataset, finish_dataset, finish_job, start_job
    from .load.boundaries import load_boundaries, read_boundaries

    overrides = {k: v for k, v in {"code": args.code_col, "name": args.name_col, "parent": args.parent_col}.items() if v}
    gdf, report = read_boundaries(args.file, args.level, args.preset, args.layer, overrides, args.pad_psgc)
    log.info("Boundary file report: %s", json.dumps(report))
    with connect(get_settings().database_url) as conn:
        dataset_id = ensure_dataset(
            conn, name=args.dataset, kind="boundaries", source_name=args.source_name, source_url=args.source_url,
            license=args.license, attribution=args.attribution, coverage_area=args.coverage, description=args.description,
        )
        job_id = start_job(conn, dataset_id, Path(args.file).name, {"pipeline": "gis-processing", "level": args.level, "report": report})
        conn.commit()
        load = load_boundaries(conn, gdf, dataset_id, args.source_name)
        summary = {
            "total_rows": report["input_rows"],
            "valid_rows": report["output_rows"],
            "inserted_rows": load["inserted_rows"],
            "updated_rows": load["updated_rows"],
            "duplicate_rows": report.get("dropped_duplicate_code", 0),
            "invalid_rows": report.get("dropped_invalid", 0),
            "warnings": [f"{load['facilities_assigned']:,} facilities were assigned to barangays."] if load["facilities_assigned"] else [],
        }
        finish_job(conn, job_id, summary)
        finish_dataset(conn, dataset_id, "boundaries", summary, publish=args.publish)
        conn.commit()
    log.info("Boundaries loaded: %s", json.dumps(load))


def cmd_load_population(args: argparse.Namespace) -> None:
    from .db import connect, ensure_dataset, finish_dataset, finish_job, start_job
    from .load.population import load_population, read_population

    df, report = read_population(args.file, args.year, args.code_col, args.pop_col, args.households_col, args.sheet, args.pad_psgc)
    log.info("Population file report: %s", json.dumps(report))
    with connect(get_settings().database_url) as conn:
        dataset_id = ensure_dataset(
            conn, name=args.dataset, kind="population", source_name=args.source_name, source_url=args.source_url,
            license=args.license, attribution=args.attribution, coverage_area=args.coverage, description=args.description,
        )
        job_id = start_job(conn, dataset_id, Path(args.file).name, {"pipeline": "gis-processing", "year": args.year, "report": report})
        conn.commit()
        load = load_population(conn, df, dataset_id, args.source_name)
        warnings = []
        if load["unmatched_codes"]:
            warnings.append(f"{load['unmatched_codes']:,} PSGC codes have no boundary yet (check 9- vs 10-digit codes; see --pad-psgc).")
        summary = {
            "total_rows": report["input_rows"],
            "valid_rows": report["output_rows"],
            "inserted_rows": load["inserted_rows"],
            "updated_rows": load["updated_rows"],
            "duplicate_rows": report.get("dropped_duplicate", 0),
            "invalid_rows": report.get("dropped_invalid", 0),
            "warnings": warnings,
        }
        finish_job(conn, job_id, summary)
        finish_dataset(conn, dataset_id, "population", summary, publish=args.publish)
        conn.commit()
    log.info("Population loaded: %s", json.dumps(load))


def cmd_accessibility(args: argparse.Namespace) -> None:
    from .analysis.accessibility import barangay_access
    from .db import connect

    with connect(get_settings().database_url) as conn:
        result, summary = barangay_access(conn, args.category, args.area)
    out = Path(args.out) if args.out else get_settings().reports_dir / f"access_{args.category}_{args.area or 'PH'}.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    table = pd.DataFrame(result.drop(columns=result.geometry.name))
    table["lon"], table["lat"] = result.geometry.x.round(6), result.geometry.y.round(6)
    table.to_csv(out, index=False)
    if args.geoparquet:
        result.to_parquet(out.with_suffix(".parquet"))
    out.with_suffix(".summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    log.info("Accessibility summary: %s", json.dumps(summary))
    log.info("Wrote %s", out)


def cmd_inventory(args: argparse.Namespace) -> None:
    from .db import connect
    from .report.inventory import inventory, write_report

    with connect(get_settings().database_url) as conn:
        result = inventory(conn, args.target)
    md, js = write_report(result, Path(args.out) if args.out else get_settings().reports_dir)
    status = "MET" if result["target_met"] else "NOT MET"
    print(f"Records: {result['total']:,} of {result['target']:,} target - {status}")
    print(f"Report: {md}\nData:   {js}")


# ---------------------------------------------------------------------------

def bbox_arg(value: str) -> list[float]:
    parts = [float(v) for v in value.split(",")]
    if len(parts) != 4 or parts[0] >= parts[2] or parts[1] >= parts[3]:
        raise argparse.ArgumentTypeError("bbox must be min_lon,min_lat,max_lon,max_lat")
    return parts


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m geobayan_etl", description="GeoBayan GIS processing pipeline")
    parser.add_argument("--version", action="version", version=__version__)
    parser.add_argument("-v", "--verbose", action="store_true")
    sub = parser.add_subparsers(dest="command", required=True)

    def extract_args(p: argparse.ArgumentParser) -> None:
        p.add_argument("--source", choices=["overpass", "pbf"], default="overpass", help="overpass (areas) or pbf (whole country)")
        p.add_argument("--pbf", help="Path to an .osm.pbf extract")
        p.add_argument("--download", action="store_true", help="Download the Geofabrik Philippines extract first")
        p.add_argument("--bbox", type=bbox_arg, help="min_lon,min_lat,max_lon,max_lat (default: whole country)")
        p.add_argument("--categories", help="Comma separated category codes (default: all)")

    def dedupe_args(p: argparse.ArgumentParser) -> None:
        p.add_argument("--radius", type=float, default=30.0, help="Duplicate search radius in meters (default 30)")
        p.add_argument("--similarity", type=float, default=0.6, help="Minimum name similarity 0-1 (default 0.6)")

    p = sub.add_parser("extract-osm", help="Extract facilities from OpenStreetMap to a GeoParquet file")
    extract_args(p)
    p.add_argument("--out", help="Output .parquet/.geojson/.gpkg")
    p.set_defaults(func=cmd_extract_osm)

    p = sub.add_parser("clean", help="Validate, fix and de-duplicate a facility file")
    p.add_argument("--in", dest="input", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--category", help="Category code for files without a category column")
    p.add_argument("--extra-categories", nargs="*", help="Additional valid category codes")
    dedupe_args(p)
    p.set_defaults(func=cmd_clean)

    p = sub.add_parser("load-facilities", help="Load a facility file into the database")
    p.add_argument("--in", dest="input", required=True)
    p.add_argument("--category", help="Category code for files without a category column")
    p.add_argument("--skip-clean", action="store_true", help="File was already cleaned with the clean command")
    dedupe_args(p)
    dataset_args(p)
    p.set_defaults(func=cmd_load_facilities)

    p = sub.add_parser("osm-pipeline", help="Extract + clean + de-duplicate + load OSM facilities")
    extract_args(p)
    dedupe_args(p)
    dataset_args(p, osm_defaults=True)
    p.set_defaults(func=cmd_osm_pipeline)

    p = sub.add_parser("load-boundaries", help="Load administrative boundaries (Shapefile, GeoPackage, GeoJSON)")
    p.add_argument("--file", required=True)
    p.add_argument("--level", required=True, choices=["region", "province", "municipality", "barangay"])
    p.add_argument("--preset", choices=["hdx", "geobayan"], default="hdx")
    p.add_argument("--layer")
    p.add_argument("--code-col")
    p.add_argument("--name-col")
    p.add_argument("--parent-col")
    p.add_argument("--pad-psgc", action="store_true", help="Convert 9-digit PSGC codes to 10 digits")
    dataset_args(p)
    p.set_defaults(func=cmd_load_boundaries)

    p = sub.add_parser("load-population", help="Load census population by PSGC code (CSV or Excel)")
    p.add_argument("--file", required=True)
    p.add_argument("--year", type=int, help="Census year when the file has no year column")
    p.add_argument("--sheet")
    p.add_argument("--code-col")
    p.add_argument("--pop-col")
    p.add_argument("--households-col")
    p.add_argument("--pad-psgc", action="store_true", help="Convert 9-digit PSGC codes to 10 digits")
    dataset_args(p)
    p.set_defaults(func=cmd_load_population)

    p = sub.add_parser("accessibility", help="Nearest-facility distance for every barangay (batch)")
    p.add_argument("--category", required=True)
    p.add_argument("--area", help="PSGC code of a region/province/city (default: whole country)")
    p.add_argument("--out", help="Output CSV")
    p.add_argument("--geoparquet", action="store_true", help="Also write a GeoParquet file")
    p.set_defaults(func=cmd_accessibility)

    p = sub.add_parser("inventory", help="Verify record counts against the acquisition target")
    p.add_argument("--target", type=int, help="Record target (default: the data.target_records setting)")
    p.add_argument("--out", help="Output directory (default data/reports)")
    p.set_defaults(func=cmd_inventory)
    return parser


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)-7s %(message)s",
        datefmt="%H:%M:%S",
        stream=sys.stderr,
    )
    args.func(args)
