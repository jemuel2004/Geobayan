"""Census population (PSA CPH / POPCEN tables) by PSGC code."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import pandas as pd
import psycopg

from ..db import bulk_insert, is_embedded_dev_db
from ..transform.clean import normalize_key, normalize_psgc, pad_psgc_9_to_10, parse_int

log = logging.getLogger(__name__)

CODE_KEYS = ["psgc_code", "psgc", "code", "pcode", "geocode", "adm4_pcode", "adm3_pcode", "adm2_pcode", "adm1_pcode"]
POP_KEYS = ["population", "total_population", "pop", "pop_total", "total"]
HH_KEYS = ["households", "number_of_households", "hh_count", "hh"]
YEAR_KEYS = ["year", "census_year"]


def _find(columns: dict[str, str], explicit: str | None, keys: list[str]) -> str | None:
    if explicit:
        actual = columns.get(normalize_key(explicit))
        if not actual:
            raise SystemExit(f"Column {explicit!r} not found. Available: {', '.join(columns.values())}")
        return actual
    for key in keys:
        if key in columns:
            return columns[key]
    return None


def read_population(
    path: str,
    year: int | None = None,
    code_col: str | None = None,
    pop_col: str | None = None,
    hh_col: str | None = None,
    sheet: str | None = None,
    pad_psgc: bool = False,
) -> tuple[pd.DataFrame, dict[str, int]]:
    suffix = Path(path).suffix.lower()
    if suffix in (".xlsx", ".xlsm", ".xls"):
        df = pd.read_excel(path, sheet_name=sheet or 0, dtype=str)
    else:
        df = pd.read_csv(path, dtype=str, encoding="utf-8-sig")
    report = {"input_rows": int(len(df))}
    columns = {normalize_key(str(c)): str(c) for c in df.columns}

    code = _find(columns, code_col, CODE_KEYS)
    pop = _find(columns, pop_col, POP_KEYS)
    if not code or not pop:
        raise SystemExit(f"Could not find PSGC and population columns. Available: {', '.join(df.columns)}")
    hh = _find(columns, hh_col, HH_KEYS)
    year_column = _find(columns, None, YEAR_KEYS)

    out = pd.DataFrame(
        {
            "psgc_code": df[code].map(normalize_psgc),
            "population": df[pop].map(parse_int),
            "households": df[hh].map(parse_int) if hh else None,
            "year": df[year_column].map(parse_int) if year_column else year,
        }
    ).astype(object)
    if pad_psgc:
        out["psgc_code"] = out["psgc_code"].map(pad_psgc_9_to_10)
    if out["year"].isna().all():
        raise SystemExit("No census year: pass --year or include a 'year' column")
    invalid = out["psgc_code"].isna() | out["population"].isna() | out["year"].isna() | (out["population"].fillna(0) < 0)
    report["dropped_invalid"] = int(invalid.sum())
    out = out.loc[~invalid].copy()
    dup = out.duplicated(subset=["psgc_code", "year"], keep="last")
    report["dropped_duplicate"] = int(dup.sum())
    out = out.loc[~dup].reset_index(drop=True)
    report["output_rows"] = int(len(out))
    return out, report


def load_population(conn: psycopg.Connection, df: pd.DataFrame, dataset_id: str, source: str) -> dict[str, Any]:
    with conn.cursor() as cur:
        cur.execute(
            "CREATE TEMP TABLE etl_population (psgc_code text, year integer, population integer, households integer) ON COMMIT DROP"
        )
        bulk_insert(
            cur,
            "etl_population",
            ["psgc_code", "year", "population", "households"],
            ["text", "int", "int", "int"],
            (
                (r.psgc_code, int(r.year), int(r.population), None if pd.isna(r.households) else int(r.households))
                for r in df.itertuples(index=False)
            ),
            use_copy=not is_embedded_dev_db(conn),
        )
        cur.execute(
            """WITH upserted AS (
                 INSERT INTO population_stats (psgc_code, year, population, households, source, dataset_id)
                 SELECT p.psgc_code, p.year, p.population, p.households, %(source)s, %(dataset)s::uuid FROM etl_population p
                 ON CONFLICT (psgc_code, year) DO UPDATE SET
                   population = EXCLUDED.population,
                   households = COALESCE(EXCLUDED.households, population_stats.households),
                   source     = EXCLUDED.source,
                   dataset_id = EXCLUDED.dataset_id
                 RETURNING (xmax = 0) AS inserted)
               SELECT count(*) FILTER (WHERE inserted) AS inserted_rows, count(*) FILTER (WHERE NOT inserted) AS updated_rows FROM upserted""",
            {"source": source, "dataset": dataset_id},
        )
        inserted, updated = cur.fetchone()  # type: ignore[misc]
        cur.execute(
            """SELECT count(*) FROM population_stats p
                WHERE p.dataset_id = %s::uuid
                  AND NOT EXISTS (SELECT 1 FROM admin_boundaries b WHERE b.psgc_code = p.psgc_code)""",
            (dataset_id,),
        )
        unmatched = cur.fetchone()[0]  # type: ignore[index]
        cur.execute("SELECT refresh_area_population()")
    log.info("Population: %d inserted, %d updated, %d codes without boundary", inserted, updated, unmatched)
    return {"inserted_rows": int(inserted), "updated_rows": int(updated), "unmatched_codes": int(unmatched)}
