"""Task 8 on the Colab GPU machine: one step of one model per call.

scripts/colab_task8.sh sends this file with colab exec once per step, which runs it as one notebook
cell and puts "import os" and one os.environ line per --env value in front of it:

    M8_MODEL        model key in manchitra.config.MODELS
    M8_STAMP        run stamp in IST, YYYYMMDD-HHMM
    M8_STEP         setup (unpack the code bundle, install), or 1 to 4 (the steps in commands())
    M8_MAX_SECONDS  time limit for this step

The code bundle (git archive of the commit) must be at /content/m8/bundle.tar.gz. Each step
writes /content/m8/out/step-STEP/status.json and, for steps 1 to 4, that step's outputs as one tar
in 16 MiB parts (out.tar.partNNN) with parts.sha256, so the local machine can fetch each step as
soon as it ends. Everything printed also goes to /content/m8/out/log.txt, each line with the IST
clock and the seconds since the line before (so the log shows each layer's fit time).

As a notebook cell this file has no future import, does not use its own file name, and is ASCII.
"""

import hashlib
import json
import os
import queue
import shutil
import subprocess
import sys
import tarfile
import threading
import time
from pathlib import Path
from typing import IO

WORK = Path("/content/manchitra")
M8 = Path("/content/m8")
OUT = M8 / "out"
BUNDLE = M8 / "bundle.tar.gz"
TOKEN = Path("/root/.cache/huggingface/token")
PROMPT = "P1"
PLACES = "results/places_main.parquet"
PACKAGES = ("transformers==5.27.1", "accelerate==1.16.0", "bitsandbytes==0.51.0")
PART_BYTES = 16 * 1024 * 1024
QUIET_S = 60  # print a "still running" line after this many seconds without output
IST_S = 5.5 * 3600  # IST is UTC+05:30
STEPS = ("setup", "1", "2", "3", "4")


def commands(model: str) -> list[tuple[str, list[str]]]:
    """The four CLI steps of Task 8 for one model: (label, arguments after manchitra.cli)."""
    acts = f"data/acts/{model}/{PROMPT}"
    curve = f"results/layers/{model}__{PROMPT}__block__dev.csv"
    common = ["--model", model, "--places", PLACES, "--prompt", PROMPT, "--tiers", "all"]
    return [
        (
            "extract dev, every layer",
            ["extract", *common, "--pool", "dev", "--layers", "all", "--out", "data/acts"],
        ),
        ("probe dev", ["probe", "--acts", f"{acts}/dev", "--places", PLACES, "--out", "results"]),
        (
            "extract eval, the best dev layer and its neighbours",
            ["extract", *common, "--pool", "eval", "--layers-from", curve, "--out", "data/acts"],
        ),
        (
            "probe eval",
            [
                "probe",
                "--acts",
                f"{acts}/eval",
                "--places",
                PLACES,
                "--out",
                "results",
                "--best-layer-from",
                curve,
            ],
        ),
    ]


def outputs(root: Path, model: str, step: str) -> list[Path]:
    """What step 1 to 4 sends back, relative to root: an activation store (1: dev, 3: eval) or the
    results files of a probe (2: dev, 4: eval)."""
    pool = "dev" if step in ("1", "2") else "eval"
    if step in ("1", "3"):
        store = root / "data" / "acts" / model / PROMPT / pool
        return [store.relative_to(root)] if store.is_dir() else []
    found: list[Path] = []
    for sub, suffix in (("layers", ".csv"), ("oof", ".parquet"), ("gates", ".json")):
        found += sorted((root / "results" / sub).glob(f"{model}__{PROMPT}__block__{pool}*{suffix}"))
    return [p.relative_to(root) for p in found]


class SplitWriter:
    """A write-only file that cuts what it gets into numbered parts of at most part_bytes."""

    def __init__(self, folder: Path, name: str, part_bytes: int = PART_BYTES) -> None:
        self.folder, self.name, self.part_bytes = folder, name, part_bytes
        self.parts: list[tuple[str, str]] = []  # (sha256, file name)
        self._file: IO[bytes] | None = None
        self._hash = hashlib.sha256()
        self._left = 0

    def _next(self) -> IO[bytes]:
        self._close_part()
        part = f"{self.name}.part{len(self.parts):03d}"
        self._file = open(self.folder / part, "wb")  # noqa: SIM115 (closed in _close_part)
        self._hash = hashlib.sha256()
        self._left = self.part_bytes
        self.parts.append(("", part))
        return self._file

    def _close_part(self) -> None:
        if self._file is not None:
            self._file.close()
            self.parts[-1] = (self._hash.hexdigest(), self.parts[-1][1])
            self._file = None

    def write(self, data: bytes) -> int:
        view = memoryview(data)
        while len(view):
            f = self._file if self._file is not None and self._left > 0 else self._next()
            chunk = view[: self._left]
            f.write(chunk)
            self._hash.update(chunk)
            self._left -= len(chunk)
            view = view[len(chunk) :]
        return len(data)

    def close(self) -> None:
        self._close_part()

    def sha256_lines(self) -> str:
        return "".join(f"{sha}  {part}\n" for sha, part in self.parts)


def pack(root: Path, items: list[Path], out: Path, part_bytes: int = PART_BYTES) -> list[Path]:
    """Write items (relative to root) as one tar, in parts, plus parts.sha256 in out."""
    for old in out.glob("out.tar.part*"):  # a retried step must not leave parts of an earlier try
        old.unlink()
    writer = SplitWriter(out, "out.tar", part_bytes)
    with tarfile.open(fileobj=writer, mode="w|") as tar:  # type: ignore[call-overload]
        for item in items:
            tar.add(root / item, arcname=item.as_posix())
    writer.close()
    (out / "parts.sha256").write_text(writer.sha256_lines(), encoding="ascii")
    return items


class Log:
    """Prints lines as they come, with the Hugging Face token hidden, and keeps them in a file."""

    def __init__(self, path: Path, secrets: list[str]) -> None:
        self.path, self.secrets = path, [s for s in secrets if s]
        self.last = time.time()

    def line(self, text: str) -> None:
        for s in self.secrets:
            text = text.replace(s, "***")
        now = time.time()
        clock = time.strftime("%H:%M:%S", time.gmtime(now + IST_S))
        text = f"{clock} +{now - self.last:.0f}s {text}"
        self.last = now
        print(text, flush=True)
        with open(self.path, "a", encoding="utf-8") as f:
            f.write(text + "\n")


def run(cmd: list[str], log: Log, deadline: float, env: dict[str, str]) -> None:
    """Run cmd in WORK, stream its output, and stop it at the deadline. Raises on failure."""
    log.line("$ " + " ".join(cmd))
    p = subprocess.Popen(cmd, cwd=WORK, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    lines: queue.Queue[bytes | None] = queue.Queue()

    def read() -> None:
        assert p.stdout is not None
        for raw in p.stdout:
            lines.put(raw)
        lines.put(None)

    threading.Thread(target=read, daemon=True).start()
    t0 = quiet_since = time.time()
    while True:
        if time.time() > deadline:
            p.kill()
            p.wait()
            raise TimeoutError("time limit reached")
        try:
            raw = lines.get(timeout=5)
        except queue.Empty:
            if time.time() - quiet_since >= QUIET_S:
                log.line(f"... still running ({(time.time() - t0) / 60:.0f} min)")
                quiet_since = time.time()
            continue
        if raw is None:
            break
        quiet_since = time.time()
        log.line(raw.decode(errors="replace").rstrip("\r\n").split("\r")[-1])  # bar: last state
    code = p.wait()
    if code != 0:
        raise RuntimeError(f"exit code {code}")


def model_facts(env: dict[str, str]) -> dict[str, str]:
    """Repo, revision and quantisation from the bundled config, and the GPU's name."""
    code = (
        "import json, sys; from manchitra.config import MODELS; s = MODELS[sys.argv[1]]; "
        "print(json.dumps({'repo_id': s.repo_id, 'revision': s.revision, 'quant': s.quant}))"
    )
    model = env["M8_MODEL"]
    facts: dict[str, str] = json.loads(
        subprocess.run(
            [sys.executable, "-c", code, model],
            cwd=WORK,
            env=env,
            capture_output=True,
            text=True,
            check=True,
        ).stdout
    )
    gpu = subprocess.run(
        ["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
        capture_output=True,
        text=True,
        check=False,
    )
    facts["gpu"] = gpu.stdout.strip().splitlines()[0] if gpu.stdout.strip() else "unknown"
    return facts


def main() -> None:
    model, stamp, step = os.environ["M8_MODEL"], os.environ["M8_STAMP"], os.environ["M8_STEP"]
    if step not in STEPS:
        raise SystemExit(f"M8_STEP must be one of {', '.join(STEPS)}, not {step}")
    deadline = time.time() + float(os.environ.get("M8_MAX_SECONDS", "9000"))
    folder = OUT / f"step-{step}"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    token = TOKEN.read_text(encoding="utf-8").strip() if TOKEN.exists() else ""
    log = Log(OUT / "log.txt", [token])
    env = dict(os.environ, PYTHONUNBUFFERED="1", HF_HUB_DISABLE_PROGRESS_BARS="1")
    env["PYTHONPATH"] = str(WORK / "src")  # never the empty namespace package /content/manchitra
    if token:
        env["HF_TOKEN"] = token
    status: dict[str, object] = {"model_key": model, "stamp": stamp, "step": step, "ok": False}
    t0 = time.time()
    try:
        if step == "setup":
            log.line(f"=== {model}: unpack the code bundle (CPUs: {os.cpu_count()})")
            shutil.rmtree(WORK, ignore_errors=True)
            WORK.mkdir(parents=True)
            with tarfile.open(BUNDLE) as tar:
                tar.extractall(WORK, filter="data")
            log.line(f"=== {model}: install packages")
            run(
                [sys.executable, "-m", "pip", "install", "-q", "-e", ".", *PACKAGES],
                log,
                deadline,
                env,
            )
            status.update(model_facts(env))
            log.line(
                f"=== {model}: {status['repo_id']} at {status['revision']}, on {status['gpu']}"
            )
        else:
            label, args = commands(model)[int(step) - 1]
            log.line(f"=== {model}: step {step} of 4, {label}")
            run([sys.executable, "-m", "manchitra.cli", *args], log, deadline, env)
            items = outputs(WORK, model, step)
            if not items:
                raise RuntimeError(f"step {step} wrote no outputs")
            log.line(f"=== {model}: pack step {step}: {', '.join(i.as_posix() for i in items)}")
            status["packed"] = [i.as_posix() for i in pack(WORK, items, folder)]
        status["ok"] = True
    except BaseException as e:  # also KeyboardInterrupt: the local machine must learn what happened
        status["error"] = f"{type(e).__name__}: {e}"[:500]
        log.line(f"FAILED at step {step}: {status['error']}")
    status["minutes"] = round((time.time() - t0) / 60, 1)
    (folder / "status.json").write_text(json.dumps(status, indent=1), encoding="utf-8")
    print("m8-done", "ok" if status["ok"] else "failed", flush=True)


if __name__ == "__main__":
    main()
