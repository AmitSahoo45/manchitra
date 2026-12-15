"""Rebuilt tables and site data match the committed copies, to float noise (CI job site-data).

``manchitra tables`` and ``manchitra bundle`` rewrite ``results/*.csv`` and ``site/public/data``
in place. On another CPU the last digits of a float can differ (a median of distances summed in a
different order), so a byte comparison fails at random. This compares each rewritten file with its
committed copy (``git show HEAD:<path>``): numbers in CSV cells and JSON values within a relative
and an absolute tolerance of 1e-9; every other cell, key and string exactly; any other file byte
for byte. A file added or removed under the given paths fails.

Usage: python scripts/check_reproduces.py [path ...]   (default: results site/public/data)

Exits 0 when everything matches, 1 otherwise, printing each mismatch.
"""

from __future__ import annotations

import csv
import io
import json
import math
import subprocess
import sys
from typing import Any

TOL = 1e-9


def close(a: float, b: float) -> bool:
    return math.isclose(a, b, rel_tol=TOL, abs_tol=TOL)


def as_float(s: str) -> float | None:
    try:
        return float(s)
    except ValueError:
        return None


def csv_problem(old: str, new: str) -> str | None:
    a = list(csv.reader(io.StringIO(old)))
    b = list(csv.reader(io.StringIO(new)))
    if len(a) != len(b):
        return f"{len(a)} rows committed, {len(b)} rebuilt"
    for r, (ra, rb) in enumerate(zip(a, b, strict=True), start=1):
        if len(ra) != len(rb):
            return f"row {r}: {len(ra)} cells committed, {len(rb)} rebuilt"
        for ca, cb in zip(ra, rb, strict=True):
            if ca == cb:
                continue
            fa, fb = as_float(ca), as_float(cb)
            if fa is None or fb is None or not close(fa, fb):
                return f"row {r}: {ca!r} committed, {cb!r} rebuilt"
    return None


def json_problem(a: Any, b: Any, where: str = "") -> str | None:
    here = f"{where or 'top'}: {a!r} committed, {b!r} rebuilt"
    numbers = all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (a, b))
    if not numbers:
        if type(a) is not type(b):
            return here
        if isinstance(a, dict):
            if a.keys() != b.keys():
                return f"{where or 'top'}: keys differ"
            for k in a:
                p = json_problem(a[k], b[k], f"{where}.{k}")
                if p:
                    return p
            return None
        if isinstance(a, list):
            if len(a) != len(b):
                return f"{where or 'top'}: {len(a)} items committed, {len(b)} rebuilt"
            for i, (x, y) in enumerate(zip(a, b, strict=True)):
                p = json_problem(x, y, f"{where}[{i}]")
                if p:
                    return p
            return None
        return None if a == b else here
    return None if close(float(a), float(b)) else here


def committed(path: str) -> bytes:
    return subprocess.run(["git", "show", f"HEAD:{path}"], check=True, capture_output=True).stdout


def problem(path: str) -> str | None:
    old = committed(path)
    with open(path, "rb") as f:
        new = f.read()
    if old == new:
        return None
    if path.endswith(".csv"):
        return csv_problem(old.decode(), new.decode())
    if path.endswith(".json"):
        return json_problem(json.loads(old), json.loads(new))
    return "bytes differ"


def main(argv: list[str]) -> int:
    paths = argv or ["results", "site/public/data"]
    status = subprocess.run(
        ["git", "status", "--porcelain=v1", "-z", "--untracked-files=all", "--", *paths],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    failures: list[str] = []
    for entry in filter(None, status.split("\0")):
        code, path = entry[:2], entry[3:]
        if code == " M":
            p = problem(path)
            if p:
                failures.append(f"{path}: {p}")
        else:
            what = "added" if code == "??" else "removed" if "D" in code else code.strip()
            failures.append(f"{path}: {what}")
    for line in failures:
        print(line)
    if failures:
        print(f"{len(failures)} file(s) differ from the committed copies.")
        return 1
    print("Rebuilt tables and site data match the committed copies.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
