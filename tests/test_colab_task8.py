"""scripts/colab_task8_remote.py: the file colab exec runs on the GPU machine for Task 8."""

import ast
import hashlib
import importlib.util
import re
import tarfile
from pathlib import Path
from types import ModuleType

import pytest

from manchitra.cli import build_parser

ROOT = Path(__file__).resolve().parents[1]
REMOTE = ROOT / "scripts" / "colab_task8_remote.py"
JOB = ROOT / "scripts" / "colab_task8.sh"


@pytest.fixture(scope="module")
def remote() -> ModuleType:
    spec = importlib.util.spec_from_file_location("colab_task8_remote", REMOTE)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_remote_file_runs_as_a_notebook_cell() -> None:
    raw = REMOTE.read_bytes()
    raw.decode("ascii")  # colab exec sends it as cell text
    tree = ast.parse(raw)
    for node in ast.walk(tree):
        assert not (isinstance(node, ast.ImportFrom) and node.module == "__future__")
        assert not (isinstance(node, ast.Name) and node.id == "__file__")


def test_commands_parse_with_the_cli(remote: ModuleType) -> None:
    steps = remote.commands("qwen3-8b")
    assert [args[0] for _, args in steps] == ["extract", "probe", "extract", "probe"]
    parsed = [build_parser().parse_args(args) for _, args in steps]
    curve = Path("results/layers/qwen3-8b__P1__block__dev.csv")
    assert parsed[0].pool == "dev" and parsed[0].layers == "all" and parsed[0].tiers == "all"
    assert parsed[1].acts == Path("data/acts/qwen3-8b/P1/dev") and parsed[1].best_layer_from is None
    assert parsed[2].pool == "eval" and parsed[2].layers_from == curve
    assert parsed[3].acts == Path("data/acts/qwen3-8b/P1/eval")
    assert parsed[3].best_layer_from == curve
    assert all(p.places == Path("results/places_main.parquet") for p in parsed)


def _tree(root: Path) -> None:
    for name in (
        "results/layers/m__P1__block__dev.csv",
        "results/oof/m__P1__block__dev__floor-gbt.parquet",
        "results/gates/m__P1__block__eval.json",
        "results/layers/other__P1__block__dev.csv",
        "results/places_main.parquet",
        "data/acts/m/P1/dev/layer_00.npy",
        "data/acts/m/P1/dev/manifest.json",
        "data/acts/other/P1/dev/layer_00.npy",
    ):
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(hashlib.sha256(name.encode()).digest() * 40)


def test_each_step_sends_back_only_its_own_outputs(remote: ModuleType, tmp_path: Path) -> None:
    _tree(tmp_path)
    assert remote.outputs(tmp_path, "m", "1") == [Path("data/acts/m/P1/dev")]
    assert remote.outputs(tmp_path, "m", "2") == [
        Path("results/layers/m__P1__block__dev.csv"),
        Path("results/oof/m__P1__block__dev__floor-gbt.parquet"),
    ]
    assert remote.outputs(tmp_path, "m", "3") == []  # no eval store yet
    assert remote.outputs(tmp_path, "m", "4") == [Path("results/gates/m__P1__block__eval.json")]
    assert all(remote.outputs(tmp_path, "absent", step) == [] for step in "1234")


def test_pack_round_trip_in_parts(remote: ModuleType, tmp_path: Path) -> None:
    root, out = tmp_path / "root", tmp_path / "out"
    _tree(root)
    out.mkdir()
    (out / "out.tar.part999").write_bytes(b"left by an earlier try")
    items = remote.outputs(root, "m", "1") + remote.outputs(root, "m", "2")
    packed = remote.pack(root, items, out, part_bytes=1000)
    assert packed == items and not (out / "out.tar.part999").exists()
    lines = (out / "parts.sha256").read_text(encoding="ascii").splitlines()
    assert len(lines) > 3  # small parts: the tar is cut several times
    joined = b""
    for line in lines:
        sha, name = line.split("  ")
        data = (out / name).read_bytes()
        assert hashlib.sha256(data).hexdigest() == sha and len(data) <= 1000
        joined += data
    (tmp_path / "joined.tar").write_bytes(joined)
    with tarfile.open(tmp_path / "joined.tar") as tar:
        names = set(tar.getnames())
        tar.extractall(tmp_path / "back", filter="data")
    assert "results/layers/other__P1__block__dev.csv" not in names
    for name in (
        "results/oof/m__P1__block__dev__floor-gbt.parquet",
        "data/acts/m/P1/dev/manifest.json",
    ):
        assert (tmp_path / "back" / name).read_bytes() == (root / name).read_bytes()


def test_shell_scripts_keep_lf_endings() -> None:
    scripts = sorted((ROOT / "scripts").glob("*.sh"))
    assert JOB in scripts and len(scripts) >= 2
    assert all(b"\r\n" not in s.read_bytes() for s in scripts)


def test_log_lines_carry_an_ist_clock_and_hide_the_token(
    remote: ModuleType, tmp_path: Path
) -> None:
    log = remote.Log(tmp_path / "log.txt", ["secret-value"])
    log.line("fitted layer 3 (4 of 37): 610 km, token secret-value")
    written = (tmp_path / "log.txt").read_text(encoding="utf-8")
    assert re.fullmatch(
        r"\d\d:\d\d:\d\d \+\d+s fitted layer 3 \(4 of 37\): 610 km, token \*\*\*\n", written
    )


def test_the_job_never_force_pushes() -> None:
    lines = [ln for ln in JOB.read_text().splitlines() if "push" in ln and "$GIT" in ln]
    assert lines
    assert not any(re.search(r"--force|\s-f\b|\+\$|\+build|--mirror", ln) for ln in lines)
