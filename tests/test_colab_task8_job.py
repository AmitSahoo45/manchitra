"""scripts/colab_task8.sh against a fake colab CLI: spend safety, integrity, resume and the queue.

The fake keeps its sessions in a JSON file and serves the machine's files from a folder, so every
path of the job runs here without a Colab machine. Linux only: the job runs in a Linux shell.
"""

import contextlib
import hashlib
import io
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tarfile
import threading
import time
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
COPIED = (
    "scripts/colab_task8.sh",
    "scripts/colab_task8_detached.sh",
    "scripts/colab_task8_remote.py",
    "src/manchitra/__init__.py",
    "src/manchitra/config.py",
    "results/runs.md",
)

pytestmark = pytest.mark.skipif(
    sys.platform == "win32" or not all(shutil.which(t) for t in ("bash", "flock", "git")),
    reason="the job script runs in a Linux shell",
)

FAKE_COLAB = r"""#!/usr/bin/env python3
import glob, hashlib, json, os, shutil, sys
D = os.environ["FAKE_COLAB"]
cfg = json.load(open(os.path.join(D, "config.json")))
path = os.path.join(D, "state.json")
state = json.load(open(path)) if os.path.exists(path) else {"sessions": [], "usage": 0, "made": 0}
args = sys.argv[1:]
with open(os.path.join(D, "calls.txt"), "a") as f:
    f.write(" ".join(args) + "\n")
def save():
    json.dump(state, open(path, "w"))
def opt(name):
    return args[args.index(name) + 1]
remote = os.path.join(D, "remote")
cmd = args[0]
if cmd == "usage":
    k = state.get("ucalls", 0)
    state["ucalls"] = k + 1
    save()
    if state["usage"] >= cfg.get("usage_fail_from", 10**6) or k in cfg.get("usage_fail_at", []):
        print("colab usage: the request failed")
        sys.exit(1)
    b = cfg["balances"][min(state["usage"], len(cfg["balances"]) - 1)]
    state["usage"] += 1
    save()
    n = len(state["sessions"]) + (state["made"] if cfg.get("phantom") else 0)
    n += cfg.get("assigned", 0) if state["usage"] < cfg.get("assigned_until", 10**6) else 0
    print("Current balance: %.2f compute units" % b)
    print("Usage rate: 0.00/hr")
    print("Active assignments: %d" % n)
elif cmd == "sessions":
    for name, ep, gpu in state["sessions"]:
        print("[%s] %s | Hardware: %s | Shape: standard" % (name, ep, gpu))
elif cmd == "new":
    s, gpu = opt("-s"), opt("--gpu")
    state["made"] += 1
    if cfg.get("new") == "fail":
        if cfg.get("ghost"):
            state["sessions"].append(["?", "ep-ghost", gpu])
        save()
        print("colab new: request timed out")
        sys.exit(1)
    if cfg.get("on_new"):  # something happens elsewhere while the machine starts
        import subprocess
        subprocess.run(cfg["on_new"], check=True, capture_output=True)
    if cfg.get("rewrite_remote"):  # someone edits the driver in the work tree during the run
        with open(cfg["rewrite_remote"], "a") as f:
            f.write("# edited in the work tree\n")
    if cfg.get("drop_in"):  # someone else's draft appears under results/ during the run
        with open(cfg["drop_in"], "w") as f:
            f.write("a draft that is not the job's\n")
    if cfg.get("rewrite"):  # edit the checkout's job script in place, as a rebase might
        data = open(cfg["rewrite"], "rb").read()
        with open(cfg["rewrite"], "r+b") as f:
            f.seek(data.rindex(b'exit "$STATUS"'))
            f.write(b"echo INJECTED-BY-EDIT; exit 0\n")
    state["sessions"].append([s, "ep-" + s, gpu])
    save()
    print("Session '%s' is ready" % s)
elif cmd == "stop":
    s = opt("-s")
    state["sessions"] = [x for x in state["sessions"] if s not in (x[0], x[1])]
    save()
    print("stopped " + s)
elif cmd == "upload":
    dst = remote + args[-1]
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(args[-2], dst)
elif cmd == "download":
    src = remote + args[-2]
    if not os.path.exists(src):
        print("Download failed: no such file")
        sys.exit(1)
    shutil.copyfile(src, args[-1])
elif cmd == "exec":
    base = os.path.basename(opt("-f"))
    if base == "ready.py":
        if cfg.get("ready") == "fail":
            print("the kernel did not answer")
            sys.exit(1)
        print("m8-ready")
        if cfg.get("watchdog") == "missing":
            print("watchdog NOT RUNNING (TBE_RUNTIME_ADDR not set)")
        else:
            print("watchdog 4242")
    elif base == "join.py":
        parts = sorted(glob.glob(remote + "/content/m8/parts/bundle.tar.gz.part*"))
        h = hashlib.sha256()
        for p in parts:
            h.update(open(p, "rb").read())
        print("parts %d" % len(parts))
        print("sha256 " + h.hexdigest())
    elif base == "colab_task8_remote.py":
        with open(os.path.join(D, "sent.txt"), "a") as f:
            f.write(hashlib.sha256(open(opt("-f"), "rb").read()).hexdigest() + "\n")
        step = [a.split("=", 1)[1] for a in args if a.startswith("M8_STEP=")][0]
        if step == str(cfg.get("fail_step")):
            d = remote + "/content/m8/out/step-" + step
            os.makedirs(d, exist_ok=True)
            failed = {"ok": False, "step": step, "error": "RuntimeError: boom"}
            json.dump(failed, open(d + "/status.json", "w"))
            print("m8-done failed")
        else:
            print("m8-done ok")
    elif base == "idle.py":
        print("m8-idle")
    else:
        sys.exit(1)
else:
    sys.exit(2)
"""

# Stands in for huggingface_hub: the repo is gated or not, and the token is read-only or not.
FAKE_HUB = """
import json, os
_cfg = json.load(open(os.path.join(os.environ["FAKE_COLAB"], "config.json")))
class _Info:
    gated = "manual" if _cfg.get("gated") else False
class HfApi:
    def model_info(self, repo, revision=None, token=None):
        return _Info()
def auth_check(repo, token=None):
    return None
def whoami(token=None):
    return {"name": "tester", "auth": {"accessToken": {"role": _cfg.get("role", "read")}}}
"""
TOKEN = "fake-read-token-1234"
# Called as "PYTHON -I - ARGS...": the fake module goes first on the path; stdin runs with ARGS.
HUB_PYTHON = """#!/bin/sh
shift 2
exec python3 -c \\
  'import sys; sys.path.insert(0, sys.argv.pop(1)); sys.argv[0] = "-"; exec(sys.stdin.read())' \\
  "$FAKE_HUB" "$@"
"""

# What each step of the machine sends back; {m} is the model key. Some entries must never be taken.
STEP_FILES: dict[str, dict[str, bytes]] = {
    "1": {
        "data/acts/{m}/P1/dev/manifest.json": b'{"layers": [0, 1]}',
        "data/acts/{m}/P1/dev/layer_00.npy": bytes(range(256)) * 40,
    },
    "2": {
        "results/layers/{m}__P1__block__dev.csv": b"layer,median_km\n1,500\n",
        "results/oof/{m}__P1__block__dev.parquet": b"PAR1 dev",
        "results/oof/{m}__P1__block__dev__floor-ridge.parquet": b"PAR1 dev ridge floor",
        "results/oof/{m}__P1__block__dev__floor-gbt.parquet": b"PAR1 dev gbt floor",
        "results/layers/sarvam-m__P1__block__dev.csv": b"another model",
        "results/pilot/gates/{m}__P1__block__eval.json": b"the pilot",
        "src/manchitra/config.py": b"broken",
    },
    "3": {
        "data/acts/{m}/P1/eval/manifest.json": b'{"layers": [1]}',
        "data/acts/{m}/P1/eval/layer_01.npy": bytes(range(256)) * 160,
        "data/acts/{m}/P1/dev/manifest.json": b"stale dev store",
    },
    "4": {
        "results/layers/{m}__P1__block__eval.csv": b"layer,median_km\n1,400\n",
        "results/oof/{m}__P1__block__eval.parquet": b"PAR1 eval",
        "results/oof/{m}__P1__block__eval__floor-ridge.parquet": b"PAR1 eval ridge floor",
        "results/oof/{m}__P1__block__eval__floor-gbt.parquet": b"PAR1 eval gbt floor",
        "results/gates/{m}__P1__block__eval.json": b'{"g1_pass": true}',
        "results/layers/{m}__P1__block__dev.csv": b"stale dev curve",
    },
}


def files(step: str, model: str) -> dict[str, bytes]:
    return {k.format(m=model): v for k, v in STEP_FILES[step].items()}


def never_taken(name: str, data: bytes) -> bool:
    return (
        data.startswith(b"stale")
        or name.startswith("src/")
        or "/pilot/" in name
        or "sarvam-m" in name
    )


def origin_tip(origin: Path) -> str:
    return subprocess.run(
        ["git", "--git-dir", str(origin), "rev-parse", "build"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def is_ancestor(repo: Path, old: str, new: str) -> bool:
    cmd = ["git", "-C", str(repo), "merge-base", "--is-ancestor", old, new]
    return subprocess.run(cmd).returncode == 0


class Job:
    def __init__(self, tmp: Path, **cfg: Any) -> None:
        self.repo, self.fake, self.home = tmp / "repo", tmp / "fake", tmp / "home"
        for rel in COPIED:
            (self.repo / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / rel, self.repo / rel)
        (self.repo / "results/places_main.parquet").write_bytes(b"PAR1 places")
        (self.repo / ".gitignore").write_text("data/\n__pycache__/\n")
        self.git("init", "-q", "-b", "build")
        self.git("config", "user.name", "test")
        self.git("config", "user.email", "test@users.noreply.github.com")
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "init")
        bin_dir = tmp / "bin"
        bin_dir.mkdir()
        (bin_dir / "colab").write_text(FAKE_COLAB)
        (bin_dir / "hub-python").write_text(HUB_PYTHON)
        for f in bin_dir.iterdir():
            f.chmod(0o755)
        hub = tmp / "fakehub" / "huggingface_hub"
        hub.mkdir(parents=True)
        (hub / "__init__.py").write_text(FAKE_HUB)
        self.fake.mkdir()
        self.configure(**cfg)
        self.env = {
            **os.environ,
            "PATH": f"{bin_dir}:{os.environ['PATH']}",
            "HOME": str(self.home),
            "FAKE_COLAB": str(self.fake),
            "FAKE_HUB": str(tmp / "fakehub"),
            "M8_HF_PYTHON": str(bin_dir / "hub-python"),
            "M8_POLL_S": "0",
            "M8_MIN_FREE_GB": "1",
            "M8_KEEP_AWAKE": "0",
        }
        for key in (
            "WSL_DISTRO_NAME",
            "DRY_RUN",
            "M8_HF_READ_TOKEN_FILE",
            "M8_RERUN",
            "M8_ALLOW_ASSIGNED",
        ):
            self.env.pop(key, None)

    def configure(self, **cfg: Any) -> None:
        cfg.setdefault("balances", [100.0, 99.5])
        (self.fake / "config.json").write_text(json.dumps(cfg))

    def add_origin(self, reject_pushes: int = 0) -> Path:
        """A bare origin holding build; its hook refuses the first REJECT_PUSHES pushes."""
        origin = self.repo.parent / "origin.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "build", str(origin)], check=True)
        self.git("remote", "add", "origin", str(origin))
        self.git("push", "-q", "origin", "build")
        if reject_pushes:
            hook = origin / "hooks" / "pre-receive"
            hook.write_text(
                "#!/bin/sh\n"
                "n=$(($(cat tries 2>/dev/null || echo 0) + 1))\n"
                'echo "$n" > tries\n'
                f'[ "$n" -gt {reject_pushes} ] || {{ echo "refused for the test" >&2; exit 1; }}\n'
            )
            hook.chmod(0o755)
        return origin

    def commit_elsewhere(self, rel: str, text: str) -> Path:
        """Another clone of origin appends TEXT to REL and commits it; returns the clone."""
        other = self.repo.parent / "other"
        origin = self.repo.parent / "origin.git"
        subprocess.run(["git", "clone", "-q", "-b", "build", str(origin), str(other)], check=True)
        path = other / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("ab") as f:
            f.write(text.encode())
        who = ["-c", "user.name=other", "-c", "user.email=other@example.invalid"]
        for args in (["add", "-A"], [*who, "commit", "-q", "-m", "other work"]):
            subprocess.run(["git", "-C", str(other), *args], check=True)
        return other

    def push_elsewhere(self, rel: str, text: str) -> str:
        """Another clone appends TEXT to REL on origin's build; returns the new commit."""
        other = self.commit_elsewhere(rel, text)
        subprocess.run(["git", "-C", str(other), "push", "-q", "origin", "build"], check=True)
        return origin_tip(self.repo.parent / "origin.git")

    def push_elsewhere_during_the_run(self, rel: str, text: str) -> str:
        """As push_elsewhere, but the push happens while the first machine starts."""
        other = self.commit_elsewhere(rel, text)
        self.configure(on_new=["git", "-C", str(other), "push", "-q", "origin", "build"])
        return subprocess.run(
            ["git", "-C", str(other), "rev-parse", "HEAD"],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()

    def token_file(self, mode: int = 0o600) -> Path:
        path = self.home / ".config" / "manchitra" / "hf-read-token"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(TOKEN + "\n")
        path.chmod(mode)
        return path

    def git(self, *args: str) -> str:
        return subprocess.run(
            ["git", "-C", str(self.repo), *args], check=True, capture_output=True, text=True
        ).stdout

    def machine_outputs(
        self,
        model: str = "qwen3-8b",
        corrupt_step: str = "",
        cut_step: str = "",
        without: str = "",
        bad_gate: bool = False,
    ) -> None:
        """The machine's outputs. CUT_STEP: that step's tar is cut short (the sha256 lines still
        match the parts). WITHOUT: files whose name contains it are left out. BAD_GATE: the gate
        file is not JSON."""
        out = self.fake / "remote" / "content" / "m8" / "out"
        (out / "step-setup").mkdir(parents=True, exist_ok=True)
        status = {"ok": True, "gpu": "NVIDIA L4", "model_key": model, "step": "setup"}
        (out / "step-setup" / "status.json").write_text(json.dumps(status))
        (out / "log.txt").write_text(f"=== {model}: remote log\n")
        for step in "1234":
            d = out / f"step-{step}"
            d.mkdir(exist_ok=True)
            buf = io.BytesIO()
            with tarfile.open(fileobj=buf, mode="w") as tar:
                for name, data in files(step, model).items():
                    if without and without in name:
                        continue
                    if bad_gate and name.startswith("results/gates/"):
                        data = b"{not json"
                    info = tarfile.TarInfo(name)
                    info.size = len(data)
                    tar.addfile(info, io.BytesIO(data))
            raw, size, lines = buf.getvalue(), 16 * 1024, []
            if step == cut_step:
                raw = raw[: 2 * 512 + 300]  # inside the second member's header
            for i in range(0, len(raw), size):
                name = f"out.tar.part{i // size:03d}"
                (d / name).write_bytes(raw[i : i + size])
                lines.append(f"{hashlib.sha256(raw[i : i + size]).hexdigest()}  {name}\n")
            (d / "parts.sha256").write_text("".join(lines))
            if step == corrupt_step:
                part = d / "out.tar.part001"
                part.write_bytes(b"x" + part.read_bytes()[1:])
            status = {"ok": True, "model_key": model, "step": step}
            (d / "status.json").write_text(json.dumps(status))

    def run(self, *models: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            ["bash", "scripts/colab_task8.sh", *models],
            cwd=self.repo,
            env=self.env,
            capture_output=True,
            text=True,
            timeout=600,
        )

    def calls(self) -> list[str]:
        path = self.fake / "calls.txt"
        return path.read_text().splitlines() if path.exists() else []

    def steps_run(self) -> list[str]:
        return [
            c.split("M8_STEP=")[1].split()[0] for c in self.calls() if "colab_task8_remote.py" in c
        ]

    def sessions(self) -> list[list[str]]:
        path = self.fake / "state.json"
        return json.loads(path.read_text())["sessions"] if path.exists() else []

    def sent(self) -> list[str]:
        path = self.fake / "sent.txt"
        return path.read_text().split() if path.exists() else []

    def subjects(self) -> list[str]:
        return self.git("log", "--format=%s").splitlines()

    def committed(self) -> list[str]:
        return self.git("show", "--name-only", "--format=").split()


def test_a_finished_model_takes_only_its_files_step_by_step(tmp_path: Path) -> None:
    job = Job(tmp_path)
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert job.steps_run() == ["setup", "1", "2", "3", "4"]
    repo = job.repo
    for step in "1234":
        for name, data in files(step, "qwen3-8b").items():
            if not never_taken(name, data):
                assert (repo / name).read_bytes() == data, name
    assert not (repo / "results/layers/sarvam-m__P1__block__dev.csv").exists()
    assert not (repo / "results/pilot").exists()
    assert (repo / "src/manchitra/config.py").read_bytes() == (
        ROOT / "src/manchitra/config.py"
    ).read_bytes()
    assert job.subjects()[0] == "results: qwen3-8b Task 8 full run"
    tracked = job.git("ls-files").splitlines()
    assert "results/gates/qwen3-8b__P1__block__eval.json" in tracked
    for pool in ("dev", "eval"):
        for decoder in ("ridge", "gbt"):
            assert f"results/oof/qwen3-8b__P1__block__{pool}__floor-{decoder}.parquet" in tracked
    assert any(t.startswith("results/logs/") and t.endswith("/task8-qwen3-8b.txt") for t in tracked)
    assert not any(t.startswith("data/") for t in tracked)
    row = (repo / "results/runs.md").read_text().splitlines()[-1]
    assert "| qwen3-8b |" in row and "| 0.50 |" in row and "| ok; code " in row
    assert "100.00" not in (repo / "results/runs.md").read_text()  # units used, never the balance
    assert "stop -s m8-qwen3-8b" in job.calls() and job.sessions() == []
    assert job.git("status", "--porcelain") == ""


def test_a_failed_step_keeps_the_steps_before_it_and_stops_the_queue(tmp_path: Path) -> None:
    job = Job(tmp_path, fail_step="4")
    job.machine_outputs()
    res = job.run("qwen3-8b", "sarvam-m")
    assert res.returncode == 1, res.stdout + res.stderr
    assert job.steps_run() == ["setup", "1", "2", "3", "4"]
    assert not any(c.startswith("new -s m8-sarvam-m") for c in job.calls())
    assert "stop -s m8-qwen3-8b" in job.calls() and job.sessions() == []
    assert job.subjects()[0] == "results: qwen3-8b Task 8 run failed"
    committed = job.committed()
    assert "results/layers/qwen3-8b__P1__block__dev.csv" in committed
    assert "results/gates/qwen3-8b__P1__block__eval.json" not in committed
    assert (job.repo / "data/acts/qwen3-8b/P1/eval/manifest.json").exists()
    runs = (job.repo / "results/runs.md").read_text()
    assert "FAILED: on the machine, step 4: RuntimeError: boom" in runs


def test_a_rerun_resumes_at_step_3_then_skips_the_finished_model(tmp_path: Path) -> None:
    job = Job(tmp_path, fail_step="3")
    job.machine_outputs()
    assert job.run("qwen3-8b").returncode == 1
    (job.fake / "calls.txt").unlink()
    job.configure()
    job.machine_outputs()  # a new machine: no status left from the failed try
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert job.steps_run() == ["setup", "3", "4"]
    curve = "results/layers/qwen3-8b__P1__block__dev.csv"
    assert curve in job.git("show", "--name-only", "--format=", "HEAD~1")  # in the bundle
    assert not any(curve in c for c in job.calls())  # no unchecked extra upload
    assert "resumed at step 3" in (job.repo / "results/runs.md").read_text().splitlines()[-1]
    assert (job.repo / "results/gates/qwen3-8b__P1__block__eval.json").exists()
    (job.fake / "calls.txt").unlink()
    res = job.run("qwen3-8b")
    assert res.returncode == 0 and "results already committed" in res.stdout
    assert not any(c.startswith("new") for c in job.calls())


def test_a_failed_machine_start_stops_its_machine_and_the_queue(tmp_path: Path) -> None:
    job = Job(tmp_path, ready="fail")
    res = job.run("qwen3-8b", "sarvam-m")
    assert res.returncode == 1, res.stdout + res.stderr
    calls = job.calls()
    assert "new -s m8-qwen3-8b --gpu L4" in calls and "stop -s m8-qwen3-8b" in calls
    assert not any(c.startswith("new -s m8-sarvam-m") for c in calls)
    assert job.sessions() == []
    assert job.subjects()[0] == "results: qwen3-8b Task 8 run failed"
    assert job.committed() == ["results/runs.md"]
    assert "FAILED: the machine does not answer" in (job.repo / "results/runs.md").read_text()


def test_a_failed_colab_new_still_stops_a_machine_that_shows_up(tmp_path: Path) -> None:
    job = Job(tmp_path, new="fail", ghost=True)
    res = job.run("qwen3-8b")
    assert res.returncode == 1, res.stdout + res.stderr
    assert "stop -s ep-ghost" in job.calls() and job.sessions() == []


def test_a_corrupt_download_is_never_unpacked(tmp_path: Path) -> None:
    job = Job(tmp_path)
    job.machine_outputs(corrupt_step="3")
    res = job.run("qwen3-8b")
    assert res.returncode == 1, res.stdout + res.stderr
    assert not (job.repo / "data/acts/qwen3-8b/P1/eval").exists()
    assert (job.repo / "data/acts/qwen3-8b/P1/dev/manifest.json").exists()  # step 1 was fine
    assert not (job.repo / "results/gates/qwen3-8b__P1__block__eval.json").exists()
    assert job.sessions() == []
    assert job.subjects()[0] == "results: qwen3-8b Task 8 run failed"
    assert all(c.startswith("results/") for c in job.committed())


@pytest.mark.parametrize("case", ["dirty tree", "low balance"])
def test_refusals_start_no_machine_and_commit_nothing(tmp_path: Path, case: str) -> None:
    job = Job(tmp_path, balances=[15.0] if case == "low balance" else [100.0])
    if case == "dirty tree":
        with (job.repo / "src/manchitra/__init__.py").open("a") as f:
            f.write("# not committed\n")
    res = job.run("qwen3-8b", "sarvam-m")
    assert res.returncode == 1, res.stdout + res.stderr
    assert not any(c.startswith("new") for c in job.calls())
    assert job.subjects() == ["init"]


def test_a_machine_still_assigned_after_stop_is_reported(tmp_path: Path) -> None:
    job = Job(tmp_path, phantom=True)
    job.machine_outputs()
    res = job.run("qwen3-8b", "sarvam-m")
    assert res.returncode == 3, res.stdout + res.stderr
    assert "WARNING: colab usage shows 1 machines assigned, 0 before this model" in res.stdout
    assert not any(c.startswith("new -s m8-sarvam-m") for c in job.calls())


@pytest.mark.parametrize(
    ("case", "message"),
    [
        ("no file", "no read-only token file"),
        ("others can read it", "chmod 600"),
        ("write role", "not read-only"),
    ],
)
def test_a_gated_model_is_skipped_without_a_private_read_only_token(
    tmp_path: Path, case: str, message: str
) -> None:
    job = Job(tmp_path, gated=True, role="write" if case == "write role" else "read")
    if case != "no file":
        job.token_file(0o644 if case == "others can read it" else 0o600)
    res = job.run("llama31-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert message in res.stdout and str(job.home) not in res.stdout
    assert not any(c.startswith(("new", "upload")) for c in job.calls())
    assert job.subjects() == ["init"]


def test_a_gated_model_gets_the_read_only_token_as_a_file_never_in_output(tmp_path: Path) -> None:
    job = Job(tmp_path, gated=True, role="read")
    job.token_file()
    job.machine_outputs(model="llama31-8b")
    res = job.run("llama31-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    remote_token = job.fake / "remote" / "root" / ".cache" / "huggingface" / "token"
    assert remote_token.read_text().strip() == TOKEN
    assert TOKEN not in res.stdout + res.stderr
    logs = list((job.repo / "data" / "task8").glob("*/job.log"))
    assert logs and all(TOKEN not in log.read_text() for log in logs)
    assert TOKEN not in job.git("log", "-p", "--all")


def test_the_detached_runner_logs_the_whole_job(tmp_path: Path) -> None:
    job = Job(tmp_path)
    job.machine_outputs()
    res = subprocess.run(
        ["bash", "scripts/colab_task8_detached.sh", "qwen3-8b"],
        cwd=job.repo,
        env=job.env,
        capture_output=True,
        text=True,
        timeout=600,
    )
    assert res.returncode == 0 and res.stdout == "", res.stdout + res.stderr
    log = (job.repo / "data" / "task8" / "detached.log").read_text()
    assert "start: qwen3-8b" in log and "end: exit code 0" in log
    assert "step 4: unpacked and checked" in log
    assert job.subjects()[0] == "results: qwen3-8b Task 8 full run"


def test_results_are_rebased_onto_new_work_on_origin_then_pushed(tmp_path: Path) -> None:
    job = Job(tmp_path)
    origin = job.add_origin()
    other = job.push_elsewhere("notes/other.txt", "work pushed from elsewhere\n")
    job.machine_outputs()
    res = job.run("qwen3-8b", "qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert "SKIPPED: results already committed" in res.stdout  # no new code: the queue went on
    tip = origin_tip(origin)
    assert tip == job.git("rev-parse", "HEAD").strip()
    assert job.git("log", "-1", "--format=%s", tip).strip() == "results: qwen3-8b Task 8 full run"
    assert is_ancestor(job.repo, other, tip)
    assert (job.repo / "notes/other.txt").exists()
    assert job.git("status", "--porcelain") == ""


def test_a_rebase_conflict_keeps_the_results_local_and_the_queue_goes_on(tmp_path: Path) -> None:
    job = Job(tmp_path)
    origin = job.add_origin()
    row = "| 20261215-0100 | elsewhere | - | - | - | - | - | a row pushed from elsewhere |\n"
    other = job.push_elsewhere("results/runs.md", row)
    job.machine_outputs()
    res = job.run("qwen3-8b", "qwen3-8b")
    out = res.stdout + res.stderr
    assert res.returncode == 0, out
    assert "the results stay local" in out
    after = out.split("the results stay local", 1)[1]
    assert "SKIPPED: results already committed" in after  # the queue went on to the next model
    assert not (job.repo / ".git/rebase-merge").exists()
    assert not (job.repo / ".git/rebase-apply").exists()
    assert job.git("status", "--porcelain") == ""
    assert job.subjects()[0] == "results: qwen3-8b Task 8 full run"
    assert origin_tip(origin) == other


def test_a_refused_push_is_tried_again_and_never_forced(tmp_path: Path) -> None:
    job = Job(tmp_path)
    origin = job.add_origin(reject_pushes=2)
    before = origin_tip(origin)
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert (origin / "tries").read_text().strip() == "3"
    tip = origin_tip(origin)
    assert tip == job.git("rev-parse", "HEAD").strip() and is_ancestor(job.repo, before, tip)


def test_four_refused_pushes_keep_the_commit_local(tmp_path: Path) -> None:
    job = Job(tmp_path)
    origin = job.add_origin(reject_pushes=99)
    before = origin_tip(origin)
    job.machine_outputs()
    res = job.run("qwen3-8b")
    out = res.stdout + res.stderr
    assert res.returncode == 0, out
    assert (origin / "tries").read_text().strip() == "4"
    assert origin_tip(origin) == before
    assert "stays local" in out
    assert job.subjects()[0] == "results: qwen3-8b Task 8 full run"


def test_the_job_runs_from_a_copy_so_an_edit_of_the_checkout_cannot_change_it(
    tmp_path: Path,
) -> None:
    job = Job(tmp_path, rewrite=str(tmp_path / "repo" / "scripts" / "colab_task8.sh"))
    tmp = tmp_path / "tmp"
    tmp.mkdir()
    job.env["TMPDIR"] = str(tmp)
    job.machine_outputs()
    res = job.run("qwen3-8b")
    out = res.stdout + res.stderr
    assert "INJECTED-BY-EDIT" not in out
    assert res.returncode == 0, out
    assert not list(tmp.glob("m8job.*"))  # the copy is gone


def test_no_watchdog_on_the_machine_stops_it_before_any_step(tmp_path: Path) -> None:
    job = Job(tmp_path, watchdog="missing")
    job.machine_outputs()
    res = job.run("qwen3-8b", "sarvam-m")
    assert res.returncode == 1, res.stdout + res.stderr
    assert job.steps_run() == []
    assert "stop -s m8-qwen3-8b" in job.calls() and job.sessions() == []
    assert not any(c.startswith("new -s m8-sarvam-m") for c in job.calls())
    assert "FAILED: no watchdog on the machine" in (job.repo / "results/runs.md").read_text()


def test_a_failed_colab_new_with_no_machine_in_sight_exits_3(tmp_path: Path) -> None:
    job = Job(tmp_path, new="fail")
    res = job.run("qwen3-8b", "sarvam-m")
    assert res.returncode == 3, res.stdout + res.stderr
    assert "a machine may still appear: run colab sessions" in res.stdout
    assert not any(c.startswith("new -s m8-sarvam-m") for c in job.calls())


def test_machines_already_assigned_start_no_machine(tmp_path: Path) -> None:
    job = Job(tmp_path, assigned=1)
    res = job.run("qwen3-8b", "sarvam-m")
    assert res.returncode == 1, res.stdout + res.stderr
    assert "already assigned" in res.stdout
    assert not any(c.startswith("new") for c in job.calls())
    assert job.subjects() == ["init"]


def test_an_unreadable_count_after_stop_is_reported(tmp_path: Path) -> None:
    job = Job(tmp_path, usage_fail_from=1)
    job.machine_outputs()
    res = job.run("qwen3-8b", "sarvam-m")
    assert res.returncode == 3, res.stdout + res.stderr
    assert "could not confirm that the machine was released" in res.stdout
    assert not any(c.startswith("new -s m8-sarvam-m") for c in job.calls())


def test_a_stop_signal_before_the_first_model_starts_no_machine(tmp_path: Path) -> None:
    job = Job(tmp_path)
    origin = job.add_origin()
    hook = origin / "hooks" / "pre-receive"
    hook.write_text("#!/bin/sh\ntouch started\nsleep 3\n")
    hook.chmod(0o755)
    (job.repo / "notes.txt").write_text("a commit not pushed yet\n")
    job.git("add", "notes.txt")
    job.git("commit", "-q", "-m", "local work")
    job.machine_outputs()
    proc = subprocess.Popen(
        ["bash", "scripts/colab_task8.sh", "qwen3-8b"],
        cwd=job.repo,
        env=job.env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    for _ in range(300):
        if (origin / "started").exists():
            break
        time.sleep(0.05)
    proc.send_signal(signal.SIGTERM)
    out, _ = proc.communicate(timeout=120)
    assert (origin / "started").exists(), out
    assert "stopped: no further models" in out
    assert not any(c.startswith("new") for c in job.calls())


def test_a_cut_probe_output_is_never_moved_or_committed(tmp_path: Path) -> None:
    job = Job(tmp_path)
    job.machine_outputs(cut_step="4")
    res = job.run("qwen3-8b")
    assert res.returncode == 1, res.stdout + res.stderr
    assert not (job.repo / "results/layers/qwen3-8b__P1__block__eval.csv").exists()
    assert not (job.repo / "results/gates/qwen3-8b__P1__block__eval.json").exists()
    assert not (job.repo / "data/task8/state/qwen3-8b/step-4.ok").exists()
    assert job.subjects()[0] == "results: qwen3-8b Task 8 run failed"


def test_a_step_4_without_its_gate_file_fails(tmp_path: Path) -> None:
    job = Job(tmp_path)
    job.machine_outputs(without="results/gates/")
    res = job.run("qwen3-8b")
    assert res.returncode == 1, res.stdout + res.stderr
    assert not (job.repo / "results/layers/qwen3-8b__P1__block__eval.csv").exists()
    assert job.subjects()[0] == "results: qwen3-8b Task 8 run failed"


def test_each_step_runs_the_committed_driver_not_the_work_tree_copy(tmp_path: Path) -> None:
    driver = tmp_path / "repo" / "scripts" / "colab_task8_remote.py"
    job = Job(tmp_path, rewrite_remote=str(driver))
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    committed = hashlib.sha256((ROOT / "scripts" / "colab_task8_remote.py").read_bytes())
    assert job.sent() and set(job.sent()) == {committed.hexdigest()}


def test_a_changed_driver_or_m8_rerun_starts_again_at_step_1(tmp_path: Path) -> None:
    job = Job(tmp_path, fail_step="3")
    job.machine_outputs()
    assert job.run("qwen3-8b").returncode == 1
    for case in ("changed driver", "M8_RERUN"):
        (job.fake / "calls.txt").unlink()
        job.configure(fail_step="3")
        job.machine_outputs()
        if case == "changed driver":
            with (job.repo / "scripts" / "colab_task8_remote.py").open("a") as f:
                f.write("# a new pin\n")
            job.git("commit", "-q", "-am", "driver change")
        else:
            job.env["M8_RERUN"] = "1"
        res = job.run("qwen3-8b")
        assert res.returncode == 1, res.stdout + res.stderr
        assert job.steps_run() == ["setup", "1", "2", "3"], case


def test_a_dry_run_keeps_the_resume_marks(tmp_path: Path) -> None:
    job = Job(tmp_path, fail_step="3")
    job.machine_outputs()
    assert job.run("qwen3-8b").returncode == 1
    marks = sorted((job.repo / "data/task8/state/qwen3-8b").glob("step-*.ok"))
    assert [m.name for m in marks] == ["step-1.ok", "step-2.ok"]
    job.git("checkout", "-q", "-b", "other")
    with (job.repo / "src/manchitra/__init__.py").open("a") as f:
        f.write("# other code\n")
    job.git("commit", "-q", "-am", "other code")
    job.env["DRY_RUN"] = "1"
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert sorted((job.repo / "data/task8/state/qwen3-8b").glob("step-*.ok")) == marks


def test_only_this_models_files_are_committed(tmp_path: Path) -> None:
    job = Job(tmp_path, drop_in=str(tmp_path / "repo" / "results" / "draft.md"))
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert "results/draft.md" not in job.committed()
    assert "results/gates/qwen3-8b__P1__block__eval.json" in job.committed()


def test_an_identity_other_than_the_noreply_address_refuses_the_queue(tmp_path: Path) -> None:
    job = Job(tmp_path)
    job.git("config", "user.email", "someone@example.com")
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 2, res.stdout + res.stderr
    assert "noreply" in res.stdout + res.stderr
    assert not any(c.startswith("new") for c in job.calls())
    assert job.subjects() == ["init"]


def test_a_stray_untracked_file_does_not_stop_the_next_model(tmp_path: Path) -> None:
    job = Job(tmp_path, drop_in=str(tmp_path / "repo" / "results" / "draft.md"))
    job.machine_outputs()
    res = job.run("qwen3-8b", "sarvam-m")
    out = res.stdout + res.stderr
    assert "dirty" not in out
    assert any(c.startswith("new -s m8-sarvam-m") for c in job.calls()), out


def test_new_code_on_origin_stops_the_queue_once_the_results_are_pushed(tmp_path: Path) -> None:
    job = Job(tmp_path)
    origin = job.add_origin()
    other = job.push_elsewhere_during_the_run("src/manchitra/extra.py", "X = 1\n")
    job.machine_outputs()
    res = job.run("qwen3-8b", "sarvam-m")
    out = res.stdout + res.stderr
    assert res.returncode == 6, out
    assert "new code reached origin/build" in out
    tip = origin_tip(origin)
    assert tip == job.git("rev-parse", "HEAD").strip() and is_ancestor(job.repo, other, tip)
    assert job.git("log", "-1", "--format=%s", tip).strip() == "results: qwen3-8b Task 8 full run"
    assert not any(c.startswith("new -s m8-sarvam-m") for c in job.calls())


@pytest.mark.parametrize("local", [False, True])
def test_new_code_on_origin_at_start_up_starts_no_machine(tmp_path: Path, local: bool) -> None:
    job = Job(tmp_path)
    origin = job.add_origin()
    if local:
        (job.repo / "notes.txt").write_text("a commit not pushed yet\n")
        job.git("add", "notes.txt")
        job.git("commit", "-q", "-m", "local work")
    other = job.push_elsewhere("scripts/colab_task8_remote.py", "# a new pin\n")
    job.machine_outputs()
    res = job.run("qwen3-8b")
    out = res.stdout + res.stderr
    assert res.returncode == 6, out
    assert "not starting: origin/build has new code" in out
    assert not any(c.startswith("new") for c in job.calls())
    assert origin_tip(origin) == other


@pytest.mark.parametrize("rel", ["scripts/colab_task8_detached.sh", "uv.lock", "docs/ledger.md"])
def test_work_the_machine_does_not_run_lets_the_queue_go_on(tmp_path: Path, rel: str) -> None:
    job = Job(tmp_path)
    origin = job.add_origin()
    other = job.push_elsewhere_during_the_run(rel, "# work pushed from elsewhere\n")
    job.machine_outputs()
    res = job.run("qwen3-8b", "qwen3-8b")
    out = res.stdout + res.stderr
    assert res.returncode == 0, out
    assert "new code reached" not in out
    assert "SKIPPED: results already committed" in out
    tip = origin_tip(origin)
    assert tip == job.git("rev-parse", "HEAD").strip() and is_ancestor(job.repo, other, tip)


def test_a_checkout_switched_off_build_during_a_run_stops_the_queue(tmp_path: Path) -> None:
    job = Job(
        tmp_path, on_new=["git", "-C", str(tmp_path / "repo"), "checkout", "-q", "-b", "other"]
    )
    job.machine_outputs()
    res = job.run("qwen3-8b", "sarvam-m")
    out = res.stdout + res.stderr
    assert res.returncode == 6, out
    assert "the checkout is on other, not build: nothing committed" in out
    assert not any(c.startswith("new -s m8-sarvam-m") for c in job.calls())
    assert job.subjects() == ["init"]


@pytest.mark.parametrize(
    "rel", ["src/manchitra/newmod.py", "results/oof/qwen3-8b__P1__block__dev__old.parquet"]
)
def test_untracked_code_or_files_named_like_the_models_results_refuse_it(
    tmp_path: Path, rel: str
) -> None:
    job = Job(tmp_path)
    (job.repo / rel).parent.mkdir(parents=True, exist_ok=True)
    (job.repo / rel).write_text("not committed\n")
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 1, res.stdout + res.stderr
    assert "the work tree is dirty" in res.stdout and rel in res.stdout
    assert not any(c.startswith("new") for c in job.calls())
    assert job.subjects() == ["init"]


def test_a_local_commit_without_the_noreply_address_is_never_pushed(tmp_path: Path) -> None:
    job = Job(tmp_path)
    origin = job.add_origin()
    before = origin_tip(origin)
    (job.repo / "notes.txt").write_text("local work\n")
    job.git("add", "notes.txt")
    job.git("-c", "user.email=someone@example.com", "commit", "-q", "-m", "local work")
    job.machine_outputs()
    res = job.run("qwen3-8b")
    out = res.stdout + res.stderr
    assert res.returncode == 0, out
    assert origin_tip(origin) == before
    assert "not the GitHub noreply one: nothing pushed" in out
    assert "someone@example.com" not in out
    assert job.subjects()[0] == "results: qwen3-8b Task 8 full run"


def test_a_missing_spelling_floor_file_fails_the_step(tmp_path: Path) -> None:
    job = Job(tmp_path)
    job.machine_outputs(without="__floor-gbt")
    res = job.run("qwen3-8b")
    assert res.returncode == 1, res.stdout + res.stderr
    assert job.steps_run() == ["setup", "1", "2"]
    assert not (job.repo / "results/layers/qwen3-8b__P1__block__dev.csv").exists()
    assert not (job.repo / "results/oof/qwen3-8b__P1__block__dev__floor-ridge.parquet").exists()
    assert job.subjects()[0] == "results: qwen3-8b Task 8 run failed"


def test_a_gate_file_that_is_not_json_fails_step_4(tmp_path: Path) -> None:
    job = Job(tmp_path)
    job.machine_outputs(bad_gate=True)
    res = job.run("qwen3-8b")
    assert res.returncode == 1, res.stdout + res.stderr
    assert "not valid JSON" in res.stdout
    assert not (job.repo / "results/gates/qwen3-8b__P1__block__eval.json").exists()
    assert not (job.repo / "results/layers/qwen3-8b__P1__block__eval.csv").exists()
    assert job.subjects()[0] == "results: qwen3-8b Task 8 run failed"


def test_one_failed_usage_call_after_stop_is_tried_again(tmp_path: Path) -> None:
    job = Job(tmp_path, usage_fail_at=[1])
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert "could not confirm" not in res.stdout


def test_a_machine_assigned_a_moment_ago_is_waited_for(tmp_path: Path) -> None:
    job = Job(tmp_path, assigned=1, assigned_until=2)
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert "already assigned: checking again" in res.stdout
    assert any(c.startswith("new -s m8-qwen3-8b") for c in job.calls())


def test_m8_allow_assigned_runs_beside_an_assigned_machine(tmp_path: Path) -> None:
    job = Job(tmp_path, assigned=1)
    job.env["M8_ALLOW_ASSIGNED"] = "1"
    job.machine_outputs()
    res = job.run("qwen3-8b")
    assert res.returncode == 0, res.stdout + res.stderr
    assert any(c.startswith("new -s m8-qwen3-8b") for c in job.calls())


def ready_cell(tmp: Path) -> Path:
    """The job's first cell, pointed at TMP instead of /content and with short waits."""
    text = (ROOT / "scripts" / "colab_task8.sh").read_text()
    body = text.split("cat >\"$TMPD/ready.py\" <<'EOF'\n", 1)[1].split("\nEOF\n", 1)[0]
    assert "time.sleep(5)" in body
    body = body.replace("/content/m8", str(tmp / "m8")).replace("time.sleep(5)", "time.sleep(0.2)")
    body = body.replace("/root/.cache/huggingface", str(tmp / "hf"))
    path = tmp / "ready.py"
    path.write_text(body + "\n")
    return path


def run_ready(tmp: Path, port: int) -> str:
    env = {**os.environ, "M8_RELEASE_IN_S": "600", "TBE_RUNTIME_ADDR": f"127.0.0.1:{port}"}
    cell = ready_cell(tmp)
    res = subprocess.run(
        [sys.executable, str(cell)], env=env, capture_output=True, text=True, timeout=120
    )
    pid = tmp / "m8" / "watchdog" / "pid"
    if pid.exists():
        os.kill(int(pid.read_text()), signal.SIGTERM)  # the watchdog would wait 10 minutes
    return res.stdout + res.stderr


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@pytest.mark.parametrize("when", ["at once", "a moment late", "never"])
def test_the_ready_cell_arms_the_watchdog_only_if_the_runtime_answers(
    tmp_path: Path, when: str
) -> None:
    port = free_port()
    servers: list[socket.socket] = []

    def listen() -> None:
        servers.append(socket.create_server(("127.0.0.1", port)))

    if when == "at once":
        listen()
    elif when == "a moment late":
        threading.Timer(0.5, listen).start()
    try:
        out = run_ready(tmp_path, port)
    finally:
        time.sleep(0.6)
        for srv in servers:
            srv.close()
    assert "m8-ready" in out
    if when == "never":
        assert "watchdog NOT RUNNING (TBE_RUNTIME_ADDR set, does not answer)" in out
        assert not (tmp_path / "m8" / "watchdog" / "pid").exists()
    else:
        assert any(
            line.startswith("watchdog ") and line.split()[1].isdigit() for line in out.splitlines()
        ), out


def test_the_keep_awake_helper_never_keeps_the_lock_after_the_job(tmp_path: Path) -> None:
    """The Linux side of a Windows program can outlive its input: the lock must still be free."""
    job = Job(tmp_path)
    pid_file = tmp_path / "awake.pid"
    helper = tmp_path / "bin" / "powershell.exe"
    helper.write_text(f'#!/bin/sh\necho $$ > "{pid_file}"\ncat >/dev/null\nexec sleep 60\n')
    helper.chmod(0o755)
    job.env["M8_KEEP_AWAKE"] = "1"
    job.machine_outputs()
    try:
        res = job.run("qwen3-8b")
        assert res.returncode == 0, res.stdout + res.stderr
        assert "Windows stays awake while the job runs" in res.stdout
        lock = job.home / ".cache" / "manchitra-task8.lock"
        assert subprocess.run(["flock", "-n", str(lock), "true"]).returncode == 0, "lock still held"
        pid = int(pid_file.read_text())
        for _ in range(50):
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                break
            time.sleep(0.1)
        else:
            pytest.fail("the keep-awake helper outlived the job")
    finally:
        if pid_file.exists():
            with contextlib.suppress(ProcessLookupError):
                os.kill(int(pid_file.read_text()), signal.SIGKILL)
