"""Task 13: every headline number in the README is recomputed from the released tables."""

import subprocess
import sys
from pathlib import Path

import pandas as pd
import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "release_check.py"

README = """# Results

| Model | Median error | Spelling only | Gain |
|---|---|---|---|
| Qwen3-8B | <!--qwen3-8b.median_km-->342 km | <!--qwen3-8b.floor_median_km-->553 km | \
<!--qwen3-8b.gain_km-->211 km (<!--qwen3-8b.rel_gain-->38.1%) |

The test set holds <!--places.eval-->2,647 places.
"""


@pytest.fixture
def results(tmp_path: Path) -> Path:
    root = tmp_path / "results"
    root.mkdir()
    pd.DataFrame(
        [
            {
                "model_key": "qwen3-8b",
                "prompt": "P1",
                "split": "block",
                "median_km": 342.07,
                "floor_median_km": 552.97,
                "gain_km": 210.90,
                "gain_ci_lo": -10.4,
                "rel_gain": 0.38140,
            },
            {
                "model_key": "qwen3-8b",
                "prompt": "P1",
                "split": "random",
                "median_km": 999.0,
                "floor_median_km": 999.0,
                "gain_km": 0.0,
                "gain_ci_lo": 0.0,
                "rel_gain": 0.0,
            },
        ]
    ).to_csv(root / "scorecard.csv", index=False)
    tier = {"prompt": "P1", "split": "block", "n": 120, "median_km": 410.2}
    pd.DataFrame(
        [
            {"model_key": "qwen3-8b", "tier": "town", **tier, "gain_km": 76.4, "gain_ci_lo": 5.0},
            {"model_key": "qwen3-8b", "tier": "town", **tier, "split": "random", "gain_km": 9.0},
        ]
    ).to_csv(root / "tiers.csv", index=False)
    pool = ["eval"] * 2647 + ["dev"] * 10
    pd.DataFrame({"place_id": range(len(pool)), "pool": pool}).to_parquet(
        root / "places_main.parquet"
    )
    return root


def run_check(readme: str, results: Path, tmp_path: Path) -> subprocess.CompletedProcess[str]:
    path = tmp_path / "README.md"
    path.write_text(readme)
    cmd = [sys.executable, str(SCRIPT), "--readme", str(path), "--results", str(results)]
    return subprocess.run(cmd, capture_output=True, text=True)


def test_readme_numbers_match_tables(results: Path, tmp_path: Path) -> None:
    ok = run_check(README, results, tmp_path)
    assert ok.returncode == 0, ok.stdout + ok.stderr
    assert "5 numbers checked" in ok.stdout


def test_one_wrong_number_fails(results: Path, tmp_path: Path) -> None:
    bad = run_check(README.replace("-->553 km", "-->533 km"), results, tmp_path)
    assert bad.returncode == 1
    assert "qwen3-8b.floor_median_km" in bad.stdout and "553" in bad.stdout


def test_an_unknown_key_fails(results: Path, tmp_path: Path) -> None:
    bad = run_check(README.replace("qwen3-8b.gain_km", "qwen3-8b.gain"), results, tmp_path)
    assert bad.returncode == 1
    assert "qwen3-8b.gain" in bad.stdout


def test_a_readme_without_checked_numbers_fails(results: Path, tmp_path: Path) -> None:
    assert run_check("# Results\n\n342 km\n", results, tmp_path).returncode == 1


def test_a_marker_without_a_plain_number_fails(results: Path, tmp_path: Path) -> None:
    for shown in ("**553** km", "~553 km", "about 553 km"):
        bad = run_check(README.replace("-->553 km", f"-->{shown}"), results, tmp_path)
        assert bad.returncode == 1, shown
        assert "qwen3-8b.floor_median_km" in bad.stdout, shown


def test_a_wrong_negative_number_fails(results: Path, tmp_path: Path) -> None:
    for minus in ("-", "\u2212"):
        bad = run_check(README.replace("-->211 km", f"-->{minus}211 km"), results, tmp_path)
        assert bad.returncode == 1, minus
        assert "qwen3-8b.gain_km" in bad.stdout, minus


def test_a_right_negative_number_passes(results: Path, tmp_path: Path) -> None:
    for minus in ("-", "\u2212"):
        text = README + f"\nThe gain interval starts at <!--qwen3-8b.gain_ci_lo-->{minus}10 km.\n"
        ok = run_check(text, results, tmp_path)
        assert ok.returncode == 0, ok.stdout
        assert "6 numbers checked" in ok.stdout


def test_a_plain_comment_is_not_a_marker(results: Path, tmp_path: Path) -> None:
    ok = run_check(README + "\n<!-- TODO: add the figure -->\n", results, tmp_path)
    assert ok.returncode == 0, ok.stdout


def test_tier_numbers_are_checked(results: Path, tmp_path: Path) -> None:
    # Keys <model_key>.<tier>.<column> come from results/tiers.csv (prompt P1, block split).
    good = (
        README
        + "\nTowns: <!--qwen3-8b.town.gain_km-->76 km (<!--qwen3-8b.town.gain_ci_lo-->5.0).\n"
    )
    assert run_check(good, results, tmp_path).returncode == 0
    bad = README + "\nTowns: <!--qwen3-8b.town.gain_km-->9 km.\n"
    out = run_check(bad, results, tmp_path)
    assert out.returncode == 1 and "qwen3-8b.town.gain_km" in out.stdout
