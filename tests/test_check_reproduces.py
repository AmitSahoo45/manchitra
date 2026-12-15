"""CI job site-data: rebuilt tables and site data match the committed copies, to float noise."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check_reproduces.py"

CSV = "model_key,state,n,median_km\nqwen3-8b,Goa,247,631.0368940165122\nqwen3-8b,Unknown,17,\n"


def git(repo: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=repo, check=True, capture_output=True)


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    git(tmp_path, "init", "-q")
    (tmp_path / "results").mkdir()
    (tmp_path / "results" / "by_state.csv").write_text(CSV)
    data = tmp_path / "site" / "public" / "data"
    (data / "pred").mkdir(parents=True)
    models = [{"key": "qwen3-8b", "median_km": 502.123456, "layers": [1.5, None]}]
    (data / "models.json").write_text(json.dumps(models))
    (data / "pred" / "qwen3-8b.bin").write_bytes(b"\x00\x01\x02\x03")
    git(tmp_path, "add", "-A")
    who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"]
    git(tmp_path, *who, "commit", "-qm", "base")
    return tmp_path


def run(repo: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SCRIPT), "results", "site/public/data"],
        cwd=repo,
        capture_output=True,
        text=True,
    )


def test_an_unchanged_tree_passes(repo: Path) -> None:
    assert run(repo).returncode == 0


def test_a_float_that_differs_in_its_last_digits_passes(repo: Path) -> None:
    noisy = CSV.replace("631.0368940165122", "631.0368940165123")
    (repo / "results" / "by_state.csv").write_text(noisy)
    data = repo / "site" / "public" / "data" / "models.json"
    data.write_text(data.read_text().replace("502.123456", "502.12345600000004"))
    result = run(repo)
    assert result.returncode == 0, result.stdout + result.stderr


def test_a_number_that_really_changed_fails_and_names_the_file(repo: Path) -> None:
    (repo / "results" / "by_state.csv").write_text(CSV.replace("631.0368940165122", "631.04"))
    result = run(repo)
    assert result.returncode == 1
    assert "results/by_state.csv" in result.stdout


def test_a_changed_word_fails(repo: Path) -> None:
    (repo / "results" / "by_state.csv").write_text(CSV.replace("Goa", "Gao"))
    assert run(repo).returncode == 1


def test_an_empty_cell_that_gains_a_number_fails(repo: Path) -> None:
    (repo / "results" / "by_state.csv").write_text(CSV.replace("17,\n", "17,12.5\n"))
    assert run(repo).returncode == 1


def test_an_added_row_fails(repo: Path) -> None:
    (repo / "results" / "by_state.csv").write_text(CSV + "qwen3-8b,Delhi,163,425.5\n")
    assert run(repo).returncode == 1


def test_a_json_number_that_really_changed_fails(repo: Path) -> None:
    data = repo / "site" / "public" / "data" / "models.json"
    data.write_text(data.read_text().replace("502.123456", "502.2"))
    result = run(repo)
    assert result.returncode == 1
    assert "models.json" in result.stdout


def test_a_json_null_that_becomes_a_number_fails(repo: Path) -> None:
    data = repo / "site" / "public" / "data" / "models.json"
    data.write_text(data.read_text().replace("null", "0.0"))
    assert run(repo).returncode == 1


def test_a_changed_byte_in_a_dot_file_fails(repo: Path) -> None:
    (repo / "site" / "public" / "data" / "pred" / "qwen3-8b.bin").write_bytes(b"\x00\x01\x02\x04")
    assert run(repo).returncode == 1


def test_a_new_file_fails(repo: Path) -> None:
    (repo / "results" / "extra.csv").write_text("a\n1\n")
    result = run(repo)
    assert result.returncode == 1
    assert "results/extra.csv" in result.stdout


def test_a_removed_file_fails(repo: Path) -> None:
    (repo / "results" / "by_state.csv").unlink()
    assert run(repo).returncode == 1
