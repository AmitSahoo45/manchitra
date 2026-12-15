from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from manchitra.places import build_places, load_admin1, load_geonames

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def rng() -> np.random.Generator:
    return np.random.default_rng(0)


@pytest.fixture
def raw() -> pd.DataFrame:
    return load_geonames(FIXTURES / "geonames_sample.tsv")


@pytest.fixture
def admin1() -> dict[str, str]:
    return load_admin1(FIXTURES / "admin1_sample.txt")


@pytest.fixture
def places(raw: pd.DataFrame, admin1: dict[str, str]) -> pd.DataFrame:
    return build_places(raw, admin1)
