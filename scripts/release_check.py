"""Recompute every headline number in the README from the released tables (plan Task 13).

A checked number carries an HTML comment with its key just before it, which GitHub does not
show: ``<!--qwen3-8b.median_km-->342 km``. Keys are ``<model_key>.<column>`` from
``results/scorecard.csv`` (prompt P1, block split), ``<model_key>.<tier>.<column>`` from
``results/tiers.csv`` (the same rows by tier), or ``places.total``, ``places.dev`` and
``places.eval`` from ``results/places_main.parquet``. A number followed by % is compared as a
percentage. A number may start with - or the minus sign. Each number is compared at the precision
it is written with (half up). A marker must be followed by a plain number: a marker before bold
text, a tilde or a word fails, so no marked number goes unchecked. A comment whose text has no
dot is not a marker.

Usage: python scripts/release_check.py [--readme README.md] [--results results]

Exits 0 when every checked number matches. Exits 1 on a mismatch, an unknown key, or a README
with no checked numbers at all.
"""

from __future__ import annotations

import argparse
import re
import sys
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import pandas as pd

MARK = re.compile(r"<!--\s*([\w+-]+(?:\.[\w+-]+)+)\s*-->")
NUMBER = re.compile(r"\s*([-\u2212]?)([0-9][0-9,]*(?:\.[0-9]+)?)(\s*%)?")


def table_values(results: Path) -> dict[str, float]:
    """Every number a README may quote, by key."""
    out: dict[str, float] = {}
    card = pd.read_csv(results / "scorecard.csv")
    card = card[(card["prompt"] == "P1") & (card["split"] == "block")]
    for row in card.to_dict("records"):
        for column, value in row.items():
            if isinstance(value, int | float) and not isinstance(value, bool):
                out[f"{row['model_key']}.{column}"] = float(value)
    tiers = pd.read_csv(results / "tiers.csv")
    tiers = tiers[(tiers["prompt"] == "P1") & (tiers["split"] == "block")]
    for row in tiers.to_dict("records"):
        for column, value in row.items():
            if isinstance(value, int | float) and not isinstance(value, bool):
                out[f"{row['model_key']}.{row['tier']}.{column}"] = float(value)
    pools = pd.read_parquet(results / "places_main.parquet", columns=["pool"])["pool"]
    out["places.total"] = float(len(pools))
    for pool in ("dev", "eval"):
        out[f"places.{pool}"] = float((pools == pool).sum())
    return out


def check(text: str, values: dict[str, float]) -> tuple[int, list[str]]:
    """Count the checked numbers and list every problem."""
    problems: list[str] = []
    marks = list(MARK.finditer(text))
    for m in marks:
        key, num = m.group(1), NUMBER.match(text, m.end())
        if num is None:
            problems.append(f"{key}: the marker is not followed by a plain number")
            continue
        if key not in values:
            problems.append(f"{key}: no such number in the tables")
            continue
        sign, digits_shown, percent = num.group(1), num.group(2), bool(num.group(3))
        shown = ("-" if sign else "") + digits_shown
        digits = len(digits_shown.split(".")[1]) if "." in digits_shown else 0
        step = Decimal(1).scaleb(-digits)
        want = Decimal(repr(values[key] * (100 if percent else 1))).quantize(step, ROUND_HALF_UP)
        got = Decimal(shown.replace(",", ""))
        if got != want:
            unit = "%" if percent else ""
            problems.append(f"{key}: README says {shown}{unit}, the tables give {want:,}{unit}")
    return len(marks), problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--readme", type=Path, default=Path("README.md"))
    parser.add_argument("--results", type=Path, default=Path("results"))
    args = parser.parse_args(argv)
    try:
        n, problems = check(args.readme.read_text(encoding="utf-8"), table_values(args.results))
    except FileNotFoundError as e:
        print(f"missing: {e.filename}")
        return 1
    if n == 0:
        print(f"{args.readme}: no checked numbers (mark each one as <!--key-->number)")
        return 1
    for problem in problems:
        print(problem)
    if problems:
        print(f"{len(problems)} of {n} numbers do not match the tables")
        return 1
    print(f"{n} numbers checked, all match the tables")
    return 0


if __name__ == "__main__":
    sys.exit(main())
