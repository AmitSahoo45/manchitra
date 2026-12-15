"""GeoNames India -> place table.

Filters (design 7.1): populated places with feature codes PPL, PPLA, PPLA2, PPLA3, PPLA4, PPLC
and PPLL; no digits or brackets in the name; at least 3 letters. The name used is `asciiname`
with whitespace collapsed. A namesake group is every kept place with the same name after
lower-casing. The main set is the places whose name is unique, with villages sampled to at most
`village_cap_per_state` per state. The main set is split into a `dev` pool (layer choice only)
and an `eval` pool (every reported number).
"""

from __future__ import annotations

import csv
import re
from collections.abc import Mapping
from pathlib import Path

import numpy as np
import pandas as pd

from manchitra.geo import cell_id

GEONAMES_COLUMNS = (
    "geonameid",
    "name",
    "asciiname",
    "alternatenames",
    "latitude",
    "longitude",
    "feature_class",
    "feature_code",
    "country_code",
    "cc2",
    "admin1_code",
    "admin2_code",
    "admin3_code",
    "admin4_code",
    "population",
    "elevation",
    "dem",
    "timezone",
    "modification_date",
)
_NUMERIC = {
    "geonameid": "int64",
    "latitude": "float64",
    "longitude": "float64",
    "population": "int64",
}
PLACE_COLUMNS = (
    "place_id",
    "name",
    "lat",
    "lon",
    "state",
    "state_code",
    "district_code",
    "population",
    "feature_code",
    "tier",
    "namesake_count",
    "is_main",
    "cell",
    "pool",
)
KEEP_FEATURE_CODES = frozenset({"PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLC", "PPLL"})
CITY_MIN = 100_000
TOWN_MIN = 5_000
TOWN_MIN_FALLBACK = 1_000
MIN_MAIN_TOWNS = 1_500
UNKNOWN_STATE = "Unknown"
_BAD_NAME = re.compile(r"[0-9()\[\]{}]")


def load_geonames(path: Path) -> pd.DataFrame:
    """Read a GeoNames dump file (tab separated, no header) with the 19 readme columns."""
    dtypes: dict[str, str] = {c: _NUMERIC.get(c, "str") for c in GEONAMES_COLUMNS}
    return pd.read_csv(
        path,
        sep="\t",
        header=None,
        names=list(GEONAMES_COLUMNS),
        dtype=dtypes,
        keep_default_na=False,
        quoting=csv.QUOTE_NONE,
        encoding="utf-8",
    )


def load_admin1(path: Path) -> dict[str, str]:
    """Map India's admin1 codes ('21') to state names, from admin1CodesASCII.txt."""
    out: dict[str, str] = {}
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        parts = line.split("\t")
        if len(parts) >= 2 and parts[0].startswith("IN."):
            out[parts[0][3:]] = parts[1]
    return out


def normalize_name(name: str) -> str:
    """Trim and collapse inner whitespace."""
    return " ".join(name.split())


def build_places(
    raw: pd.DataFrame,
    admin1: Mapping[str, str],
    *,
    seed: int = 0,
    village_cap_per_state: int = 600,
    dev_size: int = 5000,
    town_min: int = TOWN_MIN,
) -> pd.DataFrame:
    """Filter GeoNames rows and add namesakes, tiers, cells, the main set and pools."""
    df = raw[(raw["feature_class"] == "P") & raw["feature_code"].isin(KEEP_FEATURE_CODES)]
    df = df.sort_values("geonameid", kind="stable")
    names = df["asciiname"].astype(str).map(normalize_name)
    keep = ~names.str.contains(_BAD_NAME) & (names.str.count(r"[A-Za-z]") >= 3)
    df, names = df[keep], names[keep]

    keys = names.str.lower()
    namesake_count = keys.map(keys.value_counts()).to_numpy(dtype=np.int64)
    population = df["population"].to_numpy(dtype=np.int64)
    tier = np.select(
        [population >= CITY_MIN, population >= town_min], ["city", "town"], default="village"
    )
    state_code = df["admin1_code"].astype(str).str.strip().to_numpy(dtype=object)
    state = np.array([admin1.get(c, UNKNOWN_STATE) for c in state_code], dtype=object)
    lat = df["latitude"].to_numpy(dtype=np.float64)
    lon = df["longitude"].to_numpy(dtype=np.float64)

    rng = np.random.default_rng(seed)
    # Villages: keep a seeded random sample of at most `village_cap_per_state` per state.
    order_key = rng.random(len(df))
    unique = namesake_count == 1
    unique_village = unique & (tier == "village")
    kept_village = np.zeros(len(df), dtype=bool)
    for s in sorted(set(state[unique_village])):
        idx = np.flatnonzero(unique_village & (state == s))
        kept_village[idx[np.argsort(order_key[idx], kind="stable")[:village_cap_per_state]]] = True
    is_main = unique & ((tier != "village") | kept_village)

    main_idx = np.flatnonzero(is_main)
    n_dev = min(dev_size, len(main_idx) // 2)
    pool = np.full(len(df), "none", dtype=object)
    pool[main_idx] = "eval"
    pool[rng.choice(main_idx, size=n_dev, replace=False)] = "dev"

    out = pd.DataFrame(
        {
            "place_id": df["geonameid"].to_numpy(dtype=np.int64),
            "name": names.to_numpy(dtype=object),
            "lat": lat,
            "lon": lon,
            "state": state,
            "state_code": state_code,
            "district_code": df["admin2_code"].astype(str).str.strip().to_numpy(dtype=object),
            "population": population,
            "feature_code": df["feature_code"].to_numpy(dtype=object),
            "tier": tier.astype(object),
            "namesake_count": namesake_count,
            "is_main": is_main,
            "cell": [cell_id(a, b) for a, b in zip(lat, lon, strict=True)],
            "pool": pool,
        }
    )
    for col in (
        "name",
        "state",
        "state_code",
        "district_code",
        "feature_code",
        "tier",
        "cell",
        "pool",
    ):
        out[col] = out[col].astype("str")
    return out[list(PLACE_COLUMNS)].reset_index(drop=True)


def build_places_with_town_rule(
    raw: pd.DataFrame, admin1: Mapping[str, str], *, seed: int = 0
) -> tuple[pd.DataFrame, int]:
    """Build the table; if the main town tier has under 1,500 places, lower 5,000 to 1,000."""
    places = build_places(raw, admin1, seed=seed)
    n_towns = int(((places["tier"] == "town") & places["is_main"]).sum())
    if n_towns >= MIN_MAIN_TOWNS:
        return places, TOWN_MIN
    return build_places(raw, admin1, seed=seed, town_min=TOWN_MIN_FALLBACK), TOWN_MIN_FALLBACK


SPOT_CHECK_COLUMNS = (
    "place_id",
    "name",
    "state",
    "tier",
    "lat",
    "lon",
    "geonames_url",
    "osm_url",
    "wrong",
    "note",
)


def spot_check(places: pd.DataFrame, n: int = 20, *, seed: int = 0) -> pd.DataFrame:
    """`n` random main-set places, with links, for a person to check against a second source.

    `wrong` and `note` are left blank for the person to fill in.
    """
    main = places[places["is_main"].astype(bool)]
    if n > len(main):
        raise ValueError(f"asked for {n} places; there are {len(main)} main-set places")
    rows = main.sample(n=n, random_state=seed).sort_values(["state", "name"])
    out = rows[["place_id", "name", "state", "tier", "lat", "lon"]].reset_index(drop=True)
    out["geonames_url"] = [f"https://www.geonames.org/{pid}" for pid in out["place_id"]]
    out["osm_url"] = [
        f"https://www.openstreetmap.org/?mlat={la:.5f}&mlon={lo:.5f}#map=14/{la:.5f}/{lo:.5f}"
        for la, lo in zip(out["lat"], out["lon"], strict=True)
    ]
    out["wrong"] = ""
    out["note"] = ""
    return out[list(SPOT_CHECK_COLUMNS)]
