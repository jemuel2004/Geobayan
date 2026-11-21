"""Data acquisition verification: counts what is actually in the database
(excluding synthetic demo data) and compares it with the record target."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import psycopg

NOT_DEMO = "NOT EXISTS (SELECT 1 FROM datasets d WHERE d.id = {alias}.dataset_id AND d.is_demo)"


def inventory(conn: psycopg.Connection, target: int | None = None) -> dict[str, Any]:
    if target is None:
        row = conn.execute("SELECT value FROM system_settings WHERE key = 'data.target_records'").fetchone()
        target = int(row[0]) if row and row[0] is not None else 100_000

    def scalar(sql: str) -> int:
        row = conn.execute(sql).fetchone()
        return int(row[0]) if row else 0

    totals = {
        "facilities": scalar(f"SELECT count(*) FROM facilities f WHERE {NOT_DEMO.format(alias='f')}"),
        "boundaries": scalar(f"SELECT count(*) FROM admin_boundaries b WHERE {NOT_DEMO.format(alias='b')}"),
        "population": scalar(f"SELECT count(*) FROM population_stats p WHERE {NOT_DEMO.format(alias='p')}"),
    }
    total = sum(totals.values())
    by_category = conn.execute(
        f"""SELECT g.name, c.name, count(f.id)
              FROM facility_categories c
              JOIN facility_groups g ON g.code = c.group_code
              LEFT JOIN facilities f ON f.category_code = c.code AND {NOT_DEMO.format(alias='f')}
             GROUP BY g.name, c.name, g.sort_order, c.sort_order
             ORDER BY g.sort_order, c.sort_order"""
    ).fetchall()
    by_source = conn.execute(
        f"SELECT f.source, count(*) FROM facilities f WHERE {NOT_DEMO.format(alias='f')} GROUP BY f.source ORDER BY 2 DESC"
    ).fetchall()
    by_level = conn.execute(
        f"""SELECT b.level, count(*) FROM admin_boundaries b WHERE {NOT_DEMO.format(alias='b')} GROUP BY b.level
             ORDER BY CASE b.level WHEN 'region' THEN 1 WHEN 'province' THEN 2 WHEN 'municipality' THEN 3 ELSE 4 END"""
    ).fetchall()
    regions_with_facilities = scalar(
        f"SELECT count(DISTINCT f.region_psgc) FROM facilities f WHERE f.region_psgc IS NOT NULL AND {NOT_DEMO.format(alias='f')}"
    )
    datasets = conn.execute(
        """SELECT name, kind, record_count, source_name, source_url, license, is_published, is_demo
             FROM datasets ORDER BY kind, name"""
    ).fetchall()
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "target": target,
        "totals": totals,
        "total": total,
        "target_met": total >= target,
        "categories_with_records": sum(1 for _, _, n in by_category if n > 0),
        "regions_with_facilities": regions_with_facilities,
        "by_category": [{"group": g, "category": c, "count": int(n)} for g, c, n in by_category],
        "by_source": [{"source": s, "count": int(n)} for s, n in by_source],
        "by_level": [{"level": lv, "count": int(n)} for lv, n in by_level],
        "datasets": [
            {
                "name": n,
                "kind": k,
                "records": int(rc),
                "source": s,
                "source_url": u,
                "license": lic,
                "published": bool(p),
                "demo": bool(d),
            }
            for n, k, rc, s, u, lic, p, d in datasets
        ],
    }


def write_report(result: dict[str, Any], out_dir: Path) -> tuple[Path, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    json_path = out_dir / f"acquisition-report-{stamp}.json"
    md_path = out_dir / f"acquisition-report-{stamp}.md"
    json_path.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")

    t = result["totals"]
    status = "MET" if result["target_met"] else "NOT MET"
    lines = [
        "# GeoBayan data acquisition report",
        "",
        f"Generated: {result['generated_at']} (UTC)",
        "",
        f"**Target: {result['target']:,} records - {status}** ({result['total']:,} records counted)",
        "",
        "| Record type | Count |",
        "|---|---:|",
        f"| Facility points | {t['facilities']:,} |",
        f"| Administrative boundary polygons | {t['boundaries']:,} |",
        f"| Population records | {t['population']:,} |",
        f"| **Total** | **{result['total']:,}** |",
        "",
        f"Facility categories with records: {result['categories_with_records']} · Regions with facilities: {result['regions_with_facilities']}",
        "",
        "Counts come from the database at generation time; synthetic demo datasets are excluded.",
        "",
        "## Datasets, sources and licenses",
        "",
        "| Dataset | Kind | Records | Source | License | Published |",
        "|---|---|---:|---|---|---|",
    ]
    for d in result["datasets"]:
        name = f"{d['name']} (demo, excluded)" if d["demo"] else d["name"]
        lines.append(
            f"| {name} | {d['kind']} | {d['records']:,} | {d['source'] or 'missing'} | {d['license'] or '**missing**'} | {'yes' if d['published'] else 'no'} |"
        )
    lines += ["", "## Facilities by category", "", "| Group | Category | Records |", "|---|---|---:|"]
    lines += [f"| {r['group']} | {r['category']} | {r['count']:,} |" for r in result["by_category"]]
    lines += ["", "## Boundaries by level", "", "| Level | Polygons |", "|---|---:|"]
    lines += [f"| {r['level']} | {r['count']:,} |" for r in result["by_level"]]
    lines += ["", "## Facilities by source", "", "| Source | Records |", "|---|---:|"]
    lines += [f"| {r['source']} | {r['count']:,} |" for r in result["by_source"]]
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return md_path, json_path
