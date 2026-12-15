import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check_no_map_lib.py"


def run_check(path: Path) -> subprocess.CompletedProcess[bytes]:
    return subprocess.run([sys.executable, str(SCRIPT), str(path)], capture_output=True)


def test_flags_a_map_library(tmp_path: Path) -> None:
    (tmp_path / "package.json").write_text('{"dependencies": {"Leaflet": "1.9.4"}}')
    assert run_check(tmp_path).returncode == 1


def test_passes_clean_and_missing_dirs(tmp_path: Path) -> None:
    (tmp_path / "a.ts").write_text("const dots = 1;")
    assert run_check(tmp_path).returncode == 0
    assert run_check(tmp_path / "absent").returncode == 0


def test_prints_the_offending_file(tmp_path: Path) -> None:
    (tmp_path / "src").mkdir()
    (tmp_path / "src" / "map.ts").write_text("import x from 'maplibre-gl';")
    result = run_check(tmp_path)
    assert result.returncode == 1
    assert b"map.ts" in result.stdout


def test_skips_node_modules_and_dist(tmp_path: Path) -> None:
    for skipped in ("node_modules", "dist"):
        (tmp_path / skipped).mkdir()
        (tmp_path / skipped / "x.js").write_text("L.tileLayer('https://tile.openstreetmap.org')")
    assert run_check(tmp_path).returncode == 0
