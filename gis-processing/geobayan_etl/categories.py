"""OpenStreetMap tag -> GeoBayan category rules (config/osm_categories.yml)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from .config import ROOT

DEFAULT_RULES_PATH = ROOT / "config" / "osm_categories.yml"


@dataclass(frozen=True)
class CategoryRules:
    """Ordered (category, key, value) rules; the first matching rule wins."""

    rules: list[tuple[str, str, str]]
    keep_tags: list[str] = field(default_factory=list)

    def categories(self) -> list[str]:
        seen: dict[str, None] = {}
        for category, _, _ in self.rules:
            seen.setdefault(category, None)
        return list(seen)

    def rules_for(self, category: str) -> list[tuple[str, str]]:
        return [(k, v) for c, k, v in self.rules if c == category]

    def keys(self) -> set[str]:
        return {k for _, k, _ in self.rules}

    def match(self, tags: Mapping[str, str]) -> str | None:
        for category, key, value in self.rules:
            if tags.get(key) == value:
                return category
        return None


def load_rules(path: Path | None = None) -> CategoryRules:
    doc = yaml.safe_load((path or DEFAULT_RULES_PATH).read_text(encoding="utf-8"))
    rules: list[tuple[str, str, str]] = []
    for category, tags in (doc.get("categories") or {}).items():
        for tag in tags:
            key, sep, value = str(tag).partition("=")
            if not sep or not key.strip() or not value.strip():
                raise ValueError(f"Invalid tag rule {tag!r} for category {category!r} (expected key=value)")
            rules.append((str(category), key.strip(), value.strip()))
    return CategoryRules(rules=rules, keep_tags=[str(t) for t in doc.get("keep_tags") or []])
