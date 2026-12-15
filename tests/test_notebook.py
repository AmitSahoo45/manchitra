import ast
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

NOTEBOOK = Path(__file__).resolve().parents[1] / "notebooks" / "run_model.ipynb"


def _cells(kind: str | None = None) -> list[str]:
    nb = json.loads(NOTEBOOK.read_text())
    return ["".join(c["source"]) for c in nb["cells"] if kind is None or c["cell_type"] == kind]


def test_notebook_code_cells_compile() -> None:
    code = _cells("code")
    assert len(code) >= 4
    for src in code:
        ast.parse(src)


def test_notebook_hides_tokens_and_uses_the_cli() -> None:
    text = "\n".join(_cells())
    assert "userdata.get(name)" in text  # Colab secret first
    assert "getpass(" in text  # else asked for, hidden, when the cell runs
    assert 'secret("GH_TOKEN")' in text
    assert 'secret("HF_TOKEN")' in text
    assert '"***"' in text  # tokens are masked in printed commands
    assert "python -m manchitra.cli " in text
    assert "subprocess.Popen(" in text  # output streams while a step runs
    assert "still running" in text  # heartbeat when a step is quiet
    assert 'cli("extract"' in text
    assert 'cli("probe"' in text
    assert not re.search(r"hf_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_\w{20,}", text)


def _function(name: str) -> str:
    """Source of a top-level function defined in a notebook code cell."""
    for src in _cells("code"):
        for node in ast.parse(src).body:
            if isinstance(node, ast.FunctionDef) and node.name == name:
                segment = ast.get_source_segment(src, node)
                assert segment is not None
                return segment
    raise AssertionError(f"no function {name} in the notebook")


@pytest.mark.skipif(
    sys.platform == "win32", reason="sh() runs bash commands; the notebook runs on Colab (Linux)"
)
def test_notebook_sh_streams_masks_and_reports_quiet_steps(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    ns: dict[str, Any] = {}
    head = "import os, queue, subprocess, threading, time\nSECRETS = ['tok123']\nQUIET_S = 0.3\n"
    exec(head + _function("mask") + "\n" + _function("sh"), ns)
    log = tmp_path / "logs" / "step.txt"
    cmd = "echo start tok123; printf 'bar 1\\rbar 2\\n'; sleep 1; echo end"
    assert ns["sh"](cmd, log=str(log)) == 0
    out = capsys.readouterr().out
    assert "start ***" in out and "tok123" not in out
    assert "bar 2" in out and "bar 1" not in out  # a progress bar shows its last state only
    assert "still running" in out  # heartbeat while the command is quiet
    assert out.rstrip().endswith("end")
    assert log.read_text() == "start ***\nbar 1\nbar 2\nend\n"  # the log keeps every state
    with pytest.raises(RuntimeError, match="exit code 3"):
        ns["sh"]("exit 3")
    assert ns["sh"]("exit 3", check=False) == 3


def test_notebook_imports_the_package_without_a_restart(tmp_path: Path) -> None:
    # In Colab, /content is on sys.path, so the clone /content/manchitra (no __init__.py) is
    # picked up as an empty namespace package, and pip install -e only reaches new processes.
    content = tmp_path / "content"
    pkg = content / "manchitra" / "src" / "manchitra"
    pkg.mkdir(parents=True)
    (pkg / "__init__.py").write_text("")
    (pkg / "config.py").write_text("MODELS = {'m': 1}\n")
    script = "\n".join([
        "import importlib, sys",
        f"sys.path.insert(0, {str(content)!r})",
        "try:",
        "    import manchitra.config",
        "except ModuleNotFoundError:",
        "    print('shadowed')",
        f"WORK = {str(content / 'manchitra')!r}",
        _function("use_repo_code"),
        "use_repo_code()",
        "from manchitra.config import MODELS",
        "print('ok', MODELS)",
    ])  # fmt: skip
    run = subprocess.run([sys.executable, "-I", "-S", "-c", script], capture_output=True, text=True)
    assert run.stdout.split() == ["shadowed", "ok", "{'m':", "1}"], run.stderr


def test_notebook_calls_the_import_fix_before_importing_and_guards_g2() -> None:
    text = "\n".join(_cells("code"))
    assert text.index("use_repo_code()") < text.index("from manchitra.config import MODELS")
    assert "total_memory" in text  # G2 is skipped on a GPU too small for sarvam-m
    assert "raise SystemExit(" in text  # a runtime without a GPU stops at setup


def test_notebook_secret_strips_whitespace_from_both_sources() -> None:
    class Secrets:
        def __init__(self, value: str | None) -> None:
            self.value = value

        def get(self, name: str) -> str:
            if self.value is None:
                raise KeyError(name)
            return self.value

    ns: dict[str, Any] = {"getpass": lambda prompt: " tok456\n"}
    exec(_function("secret"), ns)
    ns["userdata"] = Secrets("tok123 \n")
    assert ns["secret"]("HF_TOKEN") == "tok123"  # a Colab secret with a stray newline
    ns["userdata"] = Secrets(None)
    assert ns["secret"]("HF_TOKEN") == "tok456"  # typed at the prompt


def test_notebook_masks_tokens_in_g2_errors_and_git_config() -> None:
    ns: dict[str, Any] = {"SECRETS": ["tok123"]}
    exec(_function("mask"), ns)
    assert ns["mask"]("clone https://u:tok123@github.com failed") == (
        "clone https://u:***@github.com failed"
    )
    text = "\n".join(_cells("code"))
    assert "error=mask(" in text  # a G2 failure message is masked before it is pushed
    assert "git remote set-url origin https://github.com/" in text  # no token in .git/config


def test_generator_reproduces_the_committed_notebook(tmp_path: Path) -> None:
    root = NOTEBOOK.parents[1]
    out = tmp_path / "run_model.ipynb"
    make = root / "scripts" / "make_notebook.py"
    subprocess.run([sys.executable, str(make), str(out)], check=True)
    config = str(root / "pyproject.toml")
    ruff = [sys.executable, "-m", "ruff"]
    subprocess.run([*ruff, "format", "-q", "--config", config, str(out)], check=True)
    subprocess.run([*ruff, "check", "-q", "--fix", "--config", config, str(out)], check=False)
    assert json.loads(out.read_text()) == json.loads(NOTEBOOK.read_text())
