"""Fail if a map library, map tiles or boundary data appear under a directory (rule R1).

Usage: python scripts/check_no_map_lib.py <dir>

Exits 0 when <dir> is absent or clean. Exits 1 and prints each offending file otherwise.
The site draws dots on its own canvas; it must never load a base map, tiles or outlines.
"""

from __future__ import annotations

import sys
from pathlib import Path

BANNED = (
    "leaflet",
    "mapbox",
    "maplibre",
    "openlayers",
    "google.maps",
    "tile.openstreetmap",
    "cesium",
    "deck.gl",
    "geojson",
    "topojson",
)
SKIPPED_DIRS = {"node_modules", "dist"}


def offending_files(root: Path) -> list[tuple[Path, str]]:
    hits: list[tuple[Path, str]] = []
    for path in sorted(root.rglob("*")):
        if not path.is_file() or SKIPPED_DIRS & set(path.relative_to(root).parts):
            continue
        text = path.read_bytes().decode("utf-8", errors="ignore").lower()
        for word in BANNED:
            if word in text:
                hits.append((path, word))
                break
    return hits


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: check_no_map_lib.py <dir>", file=sys.stderr)
        return 2
    root = Path(argv[1])
    if not root.exists():
        return 0
    hits = offending_files(root)
    for path, word in hits:
        print(f"{path}: contains '{word}'")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
