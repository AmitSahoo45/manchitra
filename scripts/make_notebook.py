"""Write the Colab notebook from the cell sources below.

    python scripts/make_notebook.py notebooks/run_model.ipynb
    uv run ruff format notebooks/run_model.ipynb && uv run ruff check --fix notebooks/run_model.ipynb

tests/test_notebook.py checks the result.
"""

# ruff: noqa: E501  (cell sources are formatted in the notebook by ruff format, after writing)
import json
import sys


def md(text):
    return {
        "cell_type": "markdown",
        "metadata": {},
        "source": text.strip("\n").splitlines(keepends=True),
    }


def code(text):
    return {
        "cell_type": "code",
        "metadata": {},
        "execution_count": None,
        "outputs": [],
        "source": text.strip("\n").splitlines(keepends=True),
    }


cells = [
    md("""
# manchitra: pilot run and gate checks (G1, G2)

**What it does**

1. **Pilot (gate G1).** Llama-3.1-8B in 4-bit (falls back to Qwen3-8B-Base if the Llama licence
   is not approved yet). City and town places only. Reads every layer on the `dev` pool, picks the
   best layer there, then reads that layer and its two neighbours on the `eval` pool and scores it
   beside the spelling-only floor.
2. **Load test (gate G2).** sarvam-m in 4-bit: load it, read every layer for 100 places, record
   time and memory.

Results are pushed to a new branch `runs/<date-time>` after each stage, so nothing is lost if the
machine disconnects.

**Once, before the first run**

1. Two tokens. Add them as Colab secrets (key icon in the left bar, notebook access on), or
   paste each one when the setup cell asks for it:
   - `HF_TOKEN`: a read-only Hugging Face token.
   - `GH_TOKEN`: a GitHub fine-grained token for repository `AmitSahoo45/manchitra` only,
     permission *Contents: Read and write*.
2. *Runtime → Change runtime type → L4 GPU*. A T4 is enough for the pilot; on a GPU under
   20 GB the sarvam-m stage skips itself.

**Each run:** *Runtime → Run all*. Keep the tab open. It takes about 30 to 45 minutes.
Output appears while each step runs. A `... still running (N min)` line means a quiet step is
still working, such as a model download. When it ends, tell Claude in the project thread.
"""),
    code("""
# Settings
MODEL = "llama31-8b"   # pilot model; if access is refused, FALLBACK is used
FALLBACK = "qwen3-8b"
PROMPT = "P1"
TIERS = "city,town"    # gate G1 is on towns and cities
RUN_PILOT = True
RUN_G2 = True          # sarvam-m 4-bit load test
REPO = "AmitSahoo45/manchitra"
BRANCH = "build"
"""),
    code('''
# Setup: secrets, code, packages, GPU
import datetime
import importlib
import json
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
from getpass import getpass

import torch
from google.colab import userdata

if not torch.cuda.is_available():
    raise SystemExit("No GPU. Runtime → Change runtime type → L4 (or T4), then Run all again.")
GPU = torch.cuda.get_device_name(0)


def secret(name):
    """A Colab secret if it is set and shared with this notebook; else ask for it (input hidden)."""
    try:
        return userdata.get(name).strip()
    except Exception:
        return getpass(f"Paste {name} and press Enter: ").strip()


HF_TOKEN = secret("HF_TOKEN")
GH_TOKEN = secret("GH_TOKEN")
os.environ["HF_TOKEN"] = HF_TOKEN
SECRETS = [t for t in (HF_TOKEN, GH_TOKEN) if t]


QUIET_S = 60  # print a "still running" line after this many seconds without output


def mask(text):
    """Hide every token in text."""
    for t in SECRETS:
        text = text.replace(t, "***")
    return text


def sh(cmd, check=True, log=None):
    """Run a shell command, print its output as it comes with tokens hidden, optionally save it."""
    env = dict(os.environ, PYTHONUNBUFFERED="1", HF_HUB_DISABLE_PROGRESS_BARS="1")
    p = subprocess.Popen(cmd, shell=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env)
    lines = queue.Queue()

    def read():
        for raw in p.stdout:
            lines.put(raw)
        lines.put(None)

    threading.Thread(target=read, daemon=True).start()
    out, t0 = [], time.time()
    while True:
        try:
            raw = lines.get(timeout=QUIET_S)
        except queue.Empty:
            print(f"... still running ({(time.time() - t0) / 60:.0f} min)", flush=True)
            continue
        if raw is None:
            break
        parts = [s for s in mask(raw.decode(errors="replace").rstrip("\\r\\n")).split("\\r") if s]
        print(parts[-1] if parts else "", flush=True)  # a progress bar shows its last state
        out.append("\\n".join(parts) + "\\n")  # the log keeps every state
    code = p.wait()
    if log:
        os.makedirs(os.path.dirname(log), exist_ok=True)
        with open(log, "a") as f:
            f.write("".join(out))
    if check and code != 0:
        raise RuntimeError(f"command failed with exit code {code}")
    return code


AUTH_URL = f"https://{REPO.split('/')[0]}:{GH_TOKEN}@github.com/{REPO}.git"  # user + token
WORK = "/content/manchitra"
if not os.path.exists(WORK):
    sh(f"git clone -q --depth 1 -b {BRANCH} {AUTH_URL} {WORK}")
os.chdir(WORK)
sh(f"git remote set-url origin https://github.com/{REPO}.git")  # keep the token out of .git/config
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
STAMP = datetime.datetime.now(IST).strftime("%Y%m%d-%H%M")
RUN_BRANCH = f"runs/{STAMP}"
sh(f"git checkout -q -b {RUN_BRANCH}")
sh('git config user.name "AmitSahoo45"')
sh('git config user.email "72258273+AmitSahoo45@users.noreply.github.com"')
print("installing packages, about 2 minutes", flush=True)
sh("pip install -q -e . transformers==5.27.1 accelerate==1.16.0 bitsandbytes==0.51.0")


def use_repo_code():
    """Import manchitra from WORK/src in this kernel. pip install -e reaches only new processes,
    and /content/manchitra on sys.path would otherwise pass for an empty namespace package."""
    sys.path.insert(0, f"{WORK}/src")
    importlib.invalidate_caches()
    for k in [k for k in sys.modules if k.split(".")[0] == "manchitra"]:
        del sys.modules[k]


use_repo_code()
sh("nvidia-smi --query-gpu=name,memory.total --format=csv")
sh("df -h /content | tail -1")

print("GPU:", GPU, "| torch", torch.__version__)


def push(message):
    """Commit everything under results/ and push it to the run branch."""
    sh("git add results")
    if sh("git diff --cached --quiet", check=False) == 0:
        print("nothing new to push")
        return
    sh(f'git commit -q -m "{message}"')
    sh(f"git push -q {AUTH_URL} HEAD:{RUN_BRANCH}")
    print("pushed to", RUN_BRANCH)


def log_run(model, stage, minutes, note=""):
    path = "results/runs.md"
    if not os.path.exists(path):
        with open(path, "w") as f:
            f.write("| Run (IST) | Model | Stage | GPU | Minutes | Note |\\n|---|---|---|---|---|---|\\n")
    with open(path, "a") as f:
        f.write(f"| {STAMP} | {model} | {stage} | {GPU} | {minutes:.0f} | {note} |\\n")
'''),
    code("""
# Stage 1: pilot and gate G1
from huggingface_hub import auth_check

from manchitra.config import MODELS

PLACES = "results/places_main.parquet"


def can_access(key):
    try:
        auth_check(MODELS[key].repo_id, token=HF_TOKEN)
        return True
    except Exception as e:  # gated and not approved, or a bad token
        print(f"no access to {MODELS[key].repo_id}: {type(e).__name__}")
        return False


def cli(*args, log):
    sh("python -m manchitra.cli " + " ".join(args), log=log)


def step(text):
    print(f"\\n=== {datetime.datetime.now(IST):%H:%M} IST: {text}", flush=True)


pilot_model = None
if RUN_PILOT:
    m = pilot_model = MODEL if can_access(MODEL) else FALLBACK
    note = "" if m == MODEL else f"fallback: no access to {MODEL}"
    dev_log = f"results/logs/{STAMP}/pilot-dev.txt"
    eval_log = f"results/logs/{STAMP}/pilot-eval.txt"
    acts = f"data/acts/{m}/{PROMPT}"
    curve = f"results/layers/{m}__{PROMPT}__block__dev.csv"
    common = f"--model {m} --places {PLACES} --prompt {PROMPT} --tiers {TIERS} --out data/acts"
    try:
        t0 = time.time()
        step(f"step 1 of 4: {m}, dev places, every layer (a first run downloads the model)")
        cli("extract", common, "--pool dev --layers all", log=dev_log)
        step("step 2 of 4: probes on dev, one per layer")
        cli("probe", f"--acts {acts}/dev --places {PLACES} --out results", log=dev_log)
        log_run(m, "pilot dev, all layers", (time.time() - t0) / 60, note)
        push(f"results: {m} pilot dev curve")
        t1 = time.time()
        step("step 3 of 4: eval places, the chosen layer and its two neighbours")
        cli("extract", common, f"--pool eval --layers-from {curve}", log=eval_log)
        step("step 4 of 4: probes on eval and the G1 check")
        cli("probe", f"--acts {acts}/eval --places {PLACES} --out results",
            f"--best-layer-from {curve}", log=eval_log)
        log_run(m, "pilot eval, chosen layer and neighbours", (time.time() - t1) / 60, note)
    except Exception as e:
        log_run(m, "pilot", 0, f"FAILED: {type(e).__name__}")
        print("PILOT FAILED:", e)
    push(f"results: {m} pilot eval and G1 check")
"""),
    code("""
# Stage 2: gate G2, sarvam-m in 4-bit
import gc

import numpy as np
import pandas as pd

if RUN_G2 and torch.cuda.get_device_properties(0).total_memory < 20e9:
    print(f"G2 skipped: sarvam-m needs an L4 or A100; this GPU is {GPU}")
    RUN_G2 = False
if RUN_G2:
    from manchitra.adapters import HFAdapter
    from manchitra.config import render

    shutil.rmtree(os.path.expanduser("~/.cache/huggingface/hub"), ignore_errors=True)  # free disk
    gc.collect()
    torch.cuda.empty_cache()
    spec = MODELS["sarvam-m"]
    result = {"model_key": spec.key, "repo_id": spec.repo_id, "revision": spec.revision,
              "quant": spec.quant, "gpu": GPU, "time": STAMP}
    t0 = time.time()
    try:
        torch.cuda.reset_peak_memory_stats()
        adapter = HFAdapter(spec)
        result["load_s"] = round(time.time() - t0)
        names = pd.read_parquet(PLACES).query("pool == 'dev'")["name"].head(100).tolist()
        layers = list(range(adapter.n_layers + 1))
        t1 = time.time()
        parts = []
        for i in range(0, 100, 25):
            prompts = [render("P1", n) for n in names[i : i + 25]]
            parts.append(adapter.encode(prompts, layers))
        stacked = {k: np.concatenate([p[k] for p in parts]) for k in layers}
        result.update(
            ok=True,
            n_layers=adapter.n_layers,
            d_model=adapter.d_model,
            path="output_hidden_states",
            shapes_ok=all(v.shape == (100, adapter.d_model) for v in stacked.values()),
            finite=bool(all(np.isfinite(v).all() for v in stacked.values())),
            max_abs=float(max(np.abs(v).max() for v in stacked.values())),
            encode_s=round(time.time() - t1, 1),
            peak_gpu_gb=round(torch.cuda.max_memory_allocated() / 1e9, 1),
        )
    except Exception as e:
        result.update(ok=False, error=mask(f"{type(e).__name__}: {e}")[:800])
    result["minutes"] = round((time.time() - t0) / 60, 1)
    os.makedirs("results/gates", exist_ok=True)
    with open("results/gates/G2-sarvam-m.json", "w") as f:
        json.dump(result, f, indent=1)
    print(json.dumps(result, indent=1))
    log_run("sarvam-m", "G2 load test", result["minutes"], "ok" if result.get("ok") else "FAILED")
    push("results: sarvam-m G2 load test")
"""),
    code("""
# Summary
for path in sorted(os.listdir("results/gates")):
    if path.endswith(".json"):
        print("==", path)
        with open(os.path.join("results/gates", path)) as f:
            print(f.read()[:1500])
print("Results branch:", RUN_BRANCH)
"""),
]
nb = {
    "cells": cells,
    "metadata": {
        "accelerator": "GPU",
        "colab": {"provenance": [], "gpuType": "L4"},
        "kernelspec": {"display_name": "Python 3", "name": "python3"},
        "language_info": {"name": "python"},
    },
    "nbformat": 4,
    "nbformat_minor": 5,
}
for i, c in enumerate(nb["cells"]):
    c["id"] = f"cell-{i}"
with open(sys.argv[1], "w", encoding="utf-8") as f:
    json.dump(nb, f, indent=1, ensure_ascii=False)
    f.write("\n")
