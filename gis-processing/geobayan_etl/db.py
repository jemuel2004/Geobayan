"""PostgreSQL/PostGIS helpers (psycopg 3). The schema is owned by the backend:
run `npm run db:migrate` in backend/ before using the pipeline."""

from __future__ import annotations

import logging
from collections.abc import Iterable
from typing import Any

import psycopg
from psycopg.types.json import Jsonb

log = logging.getLogger(__name__)

KIND_TABLE = {"facilities": "facilities", "boundaries": "admin_boundaries", "population": "population_stats"}


def connect(database_url: str) -> psycopg.Connection:
    if not database_url:
        raise SystemExit("DATABASE_URL is not set. Copy .env.example to .env and point it at the GeoBayan database.")
    conn = psycopg.connect(database_url)
    try:
        conn.execute("SELECT 1 FROM schema_migrations LIMIT 1")
    except psycopg.errors.UndefinedTable as err:
        conn.close()
        raise SystemExit("GeoBayan schema not found. Run `npm run db:migrate` in backend/ first.") from err
    return conn


def is_embedded_dev_db(conn: psycopg.Connection) -> bool:
    """True for the backend's embedded development database (PGlite), which
    does not support COPY ... FROM STDIN over its socket."""
    row = conn.execute("SELECT version()").fetchone()
    return bool(row and "PGlite" in str(row[0]))


def bulk_insert(
    cur: psycopg.Cursor,
    table: str,
    columns: list[str],
    types: list[str],
    rows: Iterable[tuple[Any, ...]],
    *,
    use_copy: bool,
    chunk: int = 2000,
) -> int:
    """Fast load into a (temporary) table: COPY on PostgreSQL, chunked
    INSERT ... SELECT FROM unnest(...) where COPY is unavailable."""
    column_list = ", ".join(columns)
    count = 0
    if use_copy:
        with cur.copy(f"COPY {table} ({column_list}) FROM STDIN") as copy:
            for row in rows:
                copy.write_row(row)
                count += 1
        return count

    arrays = ", ".join(f"%s::{t}[]" for t in types)
    sql = f"INSERT INTO {table} ({column_list}) SELECT * FROM unnest({arrays})"
    batch: list[tuple[Any, ...]] = []
    for row in rows:
        batch.append(row)
        if len(batch) >= chunk:
            cur.execute(sql, [list(col) for col in zip(*batch)])
            count += len(batch)
            batch = []
    if batch:
        cur.execute(sql, [list(col) for col in zip(*batch)])
        count += len(batch)
    return count


def valid_category_codes(conn: psycopg.Connection) -> set[str]:
    return {row[0] for row in conn.execute("SELECT code FROM facility_categories").fetchall()}


def ensure_dataset(
    conn: psycopg.Connection,
    *,
    name: str,
    kind: str,
    source_name: str | None,
    source_url: str | None = None,
    license: str | None = None,  # noqa: A002 - matches the column name
    attribution: str | None = None,
    coverage_area: str | None = None,
    description: str | None = None,
) -> str:
    """Returns the id of the dataset with this name and kind, creating it if needed."""
    row = conn.execute("SELECT id FROM datasets WHERE name = %s AND kind = %s", (name, kind)).fetchone()
    if row:
        conn.execute(
            """UPDATE datasets
                  SET source_name = COALESCE(%s, source_name), source_url = COALESCE(%s, source_url),
                      license = COALESCE(%s, license), attribution = COALESCE(%s, attribution),
                      coverage_area = COALESCE(%s, coverage_area), description = COALESCE(%s, description),
                      status = 'importing'
                WHERE id = %s""",
            (source_name, source_url, license, attribution, coverage_area, description, row[0]),
        )
        return str(row[0])
    row = conn.execute(
        """INSERT INTO datasets (name, kind, source_name, source_url, license, attribution, coverage_area, description, status)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'importing') RETURNING id""",
        (name, kind, source_name, source_url, license, attribution, coverage_area, description),
    ).fetchone()
    assert row is not None
    return str(row[0])


def start_job(conn: psycopg.Connection, dataset_id: str, file_name: str, options: dict[str, Any]) -> str:
    """Records the pipeline run in the dataset's import history (visible in the admin portal)."""
    row = conn.execute(
        """INSERT INTO import_jobs (dataset_id, file_name, file_format, status, options, started_at)
           VALUES (%s::uuid, %s, 'pipeline', 'running', %s, now()) RETURNING id""",
        (dataset_id, file_name, Jsonb(options)),
    ).fetchone()
    assert row is not None
    return str(row[0])


def finish_job(conn: psycopg.Connection, job_id: str, summary: dict[str, Any], *, error: str | None = None) -> None:
    conn.execute(
        """UPDATE import_jobs
              SET status = %s, finished_at = now(), error_message = %s,
                  total_rows = %s, valid_rows = %s, inserted_rows = %s, updated_rows = %s,
                  duplicate_rows = %s, invalid_rows = %s, fixed_rows = %s, warnings = %s
            WHERE id = %s::uuid""",
        (
            "failed" if error else "completed",
            error,
            int(summary.get("total_rows", 0)),
            int(summary.get("valid_rows", 0)),
            int(summary.get("inserted_rows", 0)),
            int(summary.get("updated_rows", 0)),
            int(summary.get("duplicate_rows", 0)),
            int(summary.get("invalid_rows", 0)),
            int(summary.get("fixed_rows", 0)),
            Jsonb(summary.get("warnings", [])),
            job_id,
        ),
    )


def finish_dataset(conn: psycopg.Connection, dataset_id: str, kind: str, summary: dict[str, Any], *, publish: bool = False) -> int:
    """Updates record count, status and quality summary; optionally publishes."""
    table = KIND_TABLE[kind]
    total = int(summary.get("total_rows", 0)) or 0
    quality = {
        "pipeline": "gis-processing",
        "totalRows": total,
        "validRows": int(summary.get("valid_rows", 0)),
        "insertedRows": int(summary.get("inserted_rows", 0)),
        "updatedRows": int(summary.get("updated_rows", 0)),
        "duplicateRows": int(summary.get("duplicate_rows", 0)),
        "invalidRows": int(summary.get("invalid_rows", 0)),
        "fixedRows": int(summary.get("fixed_rows", 0)),
        "validityRate": (int(summary.get("valid_rows", 0)) / total) if total else None,
    }
    row = conn.execute(
        f"""UPDATE datasets
               SET record_count = (SELECT count(*) FROM {table} WHERE dataset_id = %s::uuid),
                   status = 'ready', quality = %s,
                   is_published = CASE WHEN %s THEN true ELSE is_published END,
                   published_at = CASE WHEN %s AND NOT is_published THEN now() ELSE published_at END
             WHERE id = %s::uuid
         RETURNING record_count""",
        (dataset_id, Jsonb(quality), publish, publish, dataset_id),
    ).fetchone()
    return int(row[0]) if row else 0
