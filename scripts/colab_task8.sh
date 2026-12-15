#!/usr/bin/env bash
# Task 8 full runs: each model on a Colab GPU machine through Google's Colab CLI, one model after another.
# Run it in a Linux shell where the colab CLI is installed and signed in, from anywhere in the repo:
#   bash scripts/colab_task8.sh MODEL [MODEL ...]     for example: bash scripts/colab_task8.sh qwen3-8b sarvam-m
#   DRY_RUN=1 bash scripts/colab_task8.sh qwen3-8b    prints every colab and git command instead of running it
#
# For each model:
#  1. Skips it if results/gates/MODEL__P1__block__eval.json is already committed (M8_RERUN=1 runs it again). Stops if
#     the work tree is dirty. Packs the commit with git archive (HEAD, tar.gz), which holds results/places_main.parquet.
#     Gated models (meta-llama) need a read-only Hugging Face token in M8_HF_READ_TOKEN_FILE (default
#     ~/.config/manchitra/hf-read-token, mode 600; R4): without it, or without access, the model is skipped.
#  2. colab usage: no machine may be assigned already (M8_ALLOW_ASSIGNED=1 runs anyway), and the balance must cover
#     M8_MIN_BALANCE plus the machine time at M8_RATE units an hour. Then colab new -s m8-MODEL --gpu L4. From here
#     the EXIT trap stops that machine whatever happens, and a watchdog on the machine releases it M8_MAX_MINUTES +
#     M8_DOWNLOAD_MINUTES after the start, in case this script is gone. Without a watchdog the model fails at once.
#  3. Uploads the bundle in 16 MiB parts (sha256 checked on the machine) and, for a gated model, the token file to
#     the machine's ~/.cache/huggingface/token (never printed or logged).
#  4. Runs the commit's scripts/colab_task8_remote.py with colab exec once per step: setup (install), 1 extract dev
#     (every layer), 2 probe dev, 3 extract eval (best dev layer and its neighbours), 4 probe eval. After each of
#     steps 1 to 4 it downloads that step's outputs (each 16 MiB part sha256 checked), unpacks them into a staging
#     folder (tar checked; every expected file must be there) and moves only this model's files of that step into
#     the repo (results/ is tracked; data/acts is gitignored and keeps the activations as the backup), the gate file
#     last, and marks the step done in data/task8/state/MODEL. A rerun with the same code (src/, the place table,
#     the driver, pyproject.toml and uv.lock) after steps 1 and 2 were fetched starts at step 3; the committed dev
#     curve travels in the bundle.
#  5. Stops the machine, colab usage again: units used, and a check that no machine of this job is still assigned.
#     Adds a row to results/runs.md (IST stamp, model, revision, GPU, quant, minutes, units used, note), commits
#     this model's files under results/ ("results: MODEL Task 8 full run"), fetches, rebases the local commits onto
#     origin/build (other work may land there meanwhile) and runs git push origin build: 4 tries with waits, never
#     forced, and only if every commit to push carries the GitHub noreply address. A rebase conflict is undone and
#     logged: the results stay local and the queue goes on. If the rebase brings new code (src/, the place table,
#     the driver or pyproject.toml), the results are pushed and the queue stops: later models would run code this
#     job was not started with. At start-up the job fetches and starts no machine if origin/build already has such
#     code that the checkout lacks. A checkout switched off build stops the queue too.
#  6. If a step fails: FAILED and the reason go in the row, the steps already fetched are committed with it, the
#     machine is stopped, and the queue stops: later models do not start.
# On Windows a helper process keeps the computer awake until the job ends (SetThreadExecutionState; no setting is
# changed); a sleep that the user or a power setting starts still applies. To run it detached, use
# scripts/colab_task8_detached.sh.
# Settings (environment): M8_GPU (L4), M8_MAX_MINUTES (260: setup, the four steps and their downloads),
# M8_DOWNLOAD_MINUTES (40; the watchdog releases the machine after M8_MAX_MINUTES + M8_DOWNLOAD_MINUTES, 5 hours by
# default), M8_MIN_BALANCE (5 units left after the model), M8_RATE (2.8 units an hour), M8_MIN_FREE_GB (10, on the
# repo's drive), M8_POLL_S (30: seconds between session-list checks; the other waits scale with it), M8_HF_PYTHON (a
# Python with huggingface_hub; default: the huggingface-hub uv tool), M8_HF_READ_TOKEN_FILE, M8_RERUN (1: run a
# committed model again, from step 1), M8_KEEP_AWAKE (1; 0 turns the helper off), M8_ALLOW_ASSIGNED.
# Work files and the job log of each model: data/task8/STAMP-MODEL/ (gitignored).
# A model refused before a machine is asked for (dirty tree, disk, balance) gets no row and no commit.
# Exit code: 0 every model done or skipped; 1 a model failed or was refused (the queue stops there); 2 bad arguments;
# 3 a machine may still be running or may still appear: run colab sessions and stop it; 6 the queue stopped early
# or did not start, because origin/build has new code or the checkout needs a look by hand (the log says which):
# pull origin/build or fix the checkout, then start the job again.
set -uo pipefail
trap '' PIPE  # a closed console must not kill the job: the EXIT trap has to stop the machine

usage() { awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0" >&2; exit 2; }
[ $# -ge 1 ] || usage
# bash reads a script as it runs it, and the rebase before each push can rewrite this file in the checkout: the job
# runs from a private copy, removed at once (bash keeps it open).
if [ -z "${M8_JOB_COPY:-}" ]; then
  here=$(cd "$(dirname "$0")" && pwd -P) || exit 1
  copy=$(mktemp -d "${TMPDIR:-/tmp}/m8job.XXXXXX") && mkdir "$copy/scripts" &&
    cp "$here/$(basename "$0")" "$copy/scripts/colab_task8.sh" || { echo "could not copy the job script" >&2; exit 1; }
  M8_JOB_COPY=$copy M8_JOB_HOME=$here exec bash "$copy/scripts/colab_task8.sh" "$@"
fi
[[ $M8_JOB_COPY =~ ^/.+/m8job\.[A-Za-z0-9]{6}$ ]] && rm -rf -- "$M8_JOB_COPY"
JOB_HOME=${M8_JOB_HOME:-$(dirname "$0")}
unset M8_JOB_COPY M8_JOB_HOME
DRY=${DRY_RUN:-0}
GPU=${M8_GPU:-L4}
MAX_MINUTES=${M8_MAX_MINUTES:-260}
DL_MINUTES=${M8_DOWNLOAD_MINUTES:-40}
FLOOR=${M8_MIN_BALANCE:-5}
RATE=${M8_RATE:-2.8}
MIN_FREE_GB=${M8_MIN_FREE_GB:-10}
POLL_S=${M8_POLL_S:-30}
TOKEN_FILE=${M8_HF_READ_TOKEN_FILE:-$HOME/.config/manchitra/hf-read-token}  # read-only; gated models only
BRANCH=build
PROMPT=P1  # as in scripts/colab_task8_remote.py
PLACES=results/places_main.parquet
CODE_PATHS=(src "$PLACES" scripts/colab_task8_remote.py pyproject.toml)  # what the machine installs and runs
RDIR=/content/m8/out  # outputs on the machine (scripts/colab_task8_remote.py)
for v in MAX_MINUTES DL_MINUTES MIN_FREE_GB; do
  [[ ${!v} =~ ^[1-9][0-9]{0,3}$ ]] || { echo "M8_$v must be a whole number, not ${!v}" >&2; exit 2; }
done
for v in FLOOR RATE; do
  [[ ${!v} =~ ^[0-9]{1,4}([.][0-9]{1,2})?$ ]] ||
    { echo "M8_MIN_BALANCE and M8_RATE must be numbers such as 50 or 2.8, not ${!v}" >&2; exit 2; }
done
[[ $GPU =~ ^[A-Za-z0-9]+$ ]] || { echo "M8_GPU must be a GPU name such as L4, not $GPU" >&2; exit 2; }
[[ $DRY =~ ^[01]$ ]] || { echo "DRY_RUN must be 0 or 1, not $DRY" >&2; exit 2; }
[[ $POLL_S =~ ^[0-9]{1,3}$ ]] || { echo "M8_POLL_S must be a whole number of seconds, not $POLL_S" >&2; exit 2; }

# In a Linux shell on Windows, the Windows git runs the repo: it shares the checkout's line endings and GitHub sign-in.
if [ -n "${WSL_DISTRO_NAME:-}" ] && command -v git.exe >/dev/null 2>&1; then GIT=git.exe; else GIT=git; fi
cd "$JOB_HOME" || exit 1
ROOT=$($GIT rev-parse --show-toplevel | tr -d '\r') || { echo "not inside the repo" >&2; exit 1; }
[ "$GIT" = git ] || ROOT=$(wslpath -u "$ROOT") || exit 1
cd "$ROOT" || exit 1
export PATH="$HOME/.local/bin:$PATH" PYTHONUNBUFFERED=1 REQUEST_TIMEOUT=60  # REQUEST_TIMEOUT: colab kernel client

# Model keys -> "key repo revision quant", from the package's own config (standard library only).
SPECS=$(python3 -I - "$@" <<'EOF'
import sys

sys.path.insert(0, "src")
from manchitra.config import MODELS

bad = [m for m in sys.argv[1:] if m not in MODELS]
if bad:
    sys.exit("unknown model key: " + ", ".join(bad) + " (known: " + ", ".join(MODELS) + ")")
for m in sys.argv[1:]:
    s = MODELS[m]
    print(m, s.repo_id, s.revision, s.quant)
EOF
) || exit 2
branch=$($GIT rev-parse --abbrev-ref HEAD | tr -d '\r')
if [ "$branch" != "$BRANCH" ]; then
  [ "$DRY" = 1 ] || { echo "check out $BRANCH first (on $branch)" >&2; exit 2; }
  echo "DRY_RUN: on branch $branch; a real run needs $BRANCH"
fi
if [ "$DRY" != 1 ]; then  # every commit the job pushes must carry the GitHub noreply address
  for v in GIT_AUTHOR_IDENT GIT_COMMITTER_IDENT; do
    [[ $($GIT var "$v" 2>/dev/null | tr -d '\r') =~ \<[^@\<\>]+@users\.noreply\.github\.com\> ]] || {
      echo "git would commit with an address that is not the GitHub noreply one ($v): set user.email" >&2
      exit 2
    }
  done
fi
if [ "$DRY" != 1 ] && ! command -v colab >/dev/null 2>&1; then
  echo "the colab CLI is not on PATH" >&2
  exit 2
fi
mkdir -p "$HOME/.cache" data/task8 || exit 1
exec 8>"$HOME/.cache/manchitra-task8.lock" || exit 1
flock -n 8 || { echo "another colab_task8.sh is running: wait until it ends" >&2; exit 1; }

LOGF=''
CHILD=''
say() {  # a status line (IST), on the console and in the model's job log
  local line
  line="$(TZ=Asia/Kolkata date +%H:%M:%S) $*"
  printf '%s\n' "$line"
  [ -z "$LOGF" ] || printf '%s\n' "$line" >>"$LOGF"
}
show() { cat "$1"; [ -z "$LOGF" ] || cat "$1" >>"$LOGF"; }
# bg OUT COMMAND...: runs COMMAND in the background and waits, so that a signal is handled at once. OUT: - for the
# console, = for the console and the job log, or a file for its output.
bg() {
  local out=$1
  shift
  case $out in  # no stdin, and not the keep-awake pipe (fd 7), the lock (fd 8) or the model list (fd 9)
    -) "$@" </dev/null 7>&- 8>&- 9<&- & ;;
    =) "$@" </dev/null 7>&- 8>&- 9<&- > >(tee -a "$LOGF") 2>&1 & ;;
    *) "$@" </dev/null 7>&- 8>&- 9<&- >"$out" 2>&1 & ;;
  esac
  CHILD=$!
  wait "$CHILD"
  local rc=$?
  CHILD=''
  return "$rc"
}
# cb OUT SECONDS ARGS...: colab ARGS with a time limit. In a dry run it prints the command and writes into OUT
# what the rest of the script reads from a real run (no real balance, endpoint or file).
cb() {
  local out=$1 secs=$2
  shift 2
  if [ "$DRY" = 1 ]; then
    say "DRY_RUN> colab $*"
    [ "$out" = - ] || [ "$out" = = ] || fake "$out" "$@"
    return 0
  fi
  if [ "$1" = new ]; then  # one assignment request: a retried one could leave an unwatched machine behind
    bg "$out" timeout -k 30 "$secs" env COLAB_CLI_REQUEST_TIMEOUT=300 COLAB_CLI_ASSIGN_RETRIES=0 colab "$@"
  else
    bg "$out" timeout -k 30 "$secs" colab "$@"
  fi
}
fake() {
  local out=$1 dst
  shift
  case "$1 ${*: -1}" in
    usage*) printf 'Current balance: 999.00 compute units\nUsage rate: 0.00/hr\nActive assignments: 0\n' >"$out" ;;
    exec*ready.py) printf 'm8-ready\nwatchdog 0 (dry run)\n' >"$out" ;;
    exec*join.py) printf 'parts %s\nsha256 %s\n' "$BUNDLE_N" "$BUNDLE_SHA" >"$out" ;;
    exec*idle.py) printf 'm8-idle\n' >"$out" ;;
    download*)
      dst=${*: -1}
      case ${dst##*/} in
        status.json) printf '{"ok": true, "gpu": "NVIDIA %s (dry run)", "model_key": "%s"}\n' "$GPU" "$M" >"$dst" ;;
        log.txt) printf 'dry run: no remote log\n' >"$dst" ;;
        *) : >"$dst" ;;
      esac
      : >"$out" ;;
    *) : >"$out" ;;
  esac
}
usage_value() { sed -n "s/^$1: \\([0-9.][0-9.]*\\).*/\\1/p" "$2" 2>/dev/null | tail -n 1; }
nap() { local s=$(($1 * POLL_S / 30)); [ "$s" -le 0 ] || bg - sleep "$s"; }  # SECONDS, scaled by M8_POLL_S

# ---- one model, in a subshell: its EXIT trap stops its machine and writes its runs.md row to $W/row ----
run_one() {
  M=$1
  local repo=$2 rev=$3 quant=$4
  S="m8-${M//./-}"
  W="data/task8/$STAMP-$M"
  DL="$W/download"
  mkdir -p "$DL" || exit 5  # 5: refused before a machine was asked for (no row, no commit)
  LOGF="$W/job.log"
  TMPD=$(mktemp -d -p /dev/shm 2>/dev/null || mktemp -d) || exit 5
  phase=pre  # pre: no machine asked for; new: colab new started; up: colab new succeeded
  NOTE='FAILED: the job ended early'
  GPU_NAME=''
  balance=''
  ASSIGNED=''
  T_UP=''
  WATCH_FOUND=0
  trap finish EXIT
  trap 'on_signal 1' HUP
  trap 'on_signal 2' INT
  trap 'on_signal 15' TERM
  say "model $M ($repo at ${rev:0:12}, $quant), GPU $GPU, session $S, time limit $MAX_MINUTES min"

  # 1. Clean tree, commit, free space, access, bundle
  local dirty
  dirty=$($GIT status --porcelain --untracked-files=no | tr -d '\r')  # the bundle is git archive HEAD
  # Untracked files matter in two places: code the machine would lack, and files record() would take as this
  # model's results. Any other untracked file is ignored.
  local f
  for f in results/layers/"${M}__${PROMPT}"__block__* results/oof/"${M}__${PROMPT}"__block__* \
    results/gates/"${M}__${PROMPT}"__block__*; do
    [ ! -e "$f" ] || $GIT ls-files --error-unmatch -- "$f" >/dev/null 2>&1 || dirty+=$'\n'"?? $f"
  done
  dirty+=$'\n'$($GIT ls-files --others --exclude-standard -- "${CODE_PATHS[@]}" | tr -d '\r' | sed 's/^/?? /')
  dirty=$(sed '/^$/d' <<<"$dirty")
  if [ -n "$dirty" ]; then
    [ "$DRY" = 1 ] || fail "the work tree is dirty (changed tracked files, untracked code or untracked files" \
      "named like this model's results): commit or move them first: $(head -n 3 <<<"$dirty" | tr '\n' ' ')"
    say "DRY_RUN: the work tree is dirty; a real run stops here. Changed:"
    head -n 20 <<<"$dirty"
  fi
  if [ "$($GIT symbolic-ref -q HEAD | tr -d '\r')" != "refs/heads/$BRANCH" ] && [ "$DRY" != 1 ]; then
    fail "the checkout is not on $BRANCH"
  fi
  COMMIT=$($GIT rev-parse HEAD | tr -d '\r') || fail "git rev-parse failed"
  say "code: commit $COMMIT"
  if [ "${M8_RERUN:-0}" != 1 ] &&
    $GIT cat-file -e "HEAD:results/gates/${M}__${PROMPT}__block__eval.json" 2>/dev/null; then
    NOTE="SKIPPED: results already committed (M8_RERUN=1 runs it again)"; say "$NOTE"; exit 4
  fi
  # The machine runs the commit's driver, never the work tree's (the tree may change while the job runs).
  DRIVER="$W/colab_task8_remote.py"
  $GIT show "$COMMIT:scripts/colab_task8_remote.py" >"$DRIVER" || fail "cannot read the driver from the commit"
  # Resume key: everything steps 1 and 2 depend on (package code, place table, driver, dependency files).
  local kf kv
  CODE_KEY=''
  for kf in src "$PLACES" scripts/colab_task8_remote.py pyproject.toml uv.lock; do
    kv=$($GIT rev-parse -q --verify "HEAD:$kf" 2>/dev/null | tr -d '\r')
    case $kf in pyproject.toml | uv.lock) ;; *) [ -n "$kv" ] || fail "git rev-parse failed for $kf" ;; esac
    CODE_KEY+="$kv:"
  done
  STATE="data/task8/state/$M"
  FIRST=$(first_step "$M")
  [ "$FIRST" = 1 ] || say "steps 1 and 2 were fetched earlier with this code: resuming at step 3"
  local free_kb
  free_kb=$(df -Pk . | awk 'NR == 2 { print $4 }')
  [ "${free_kb:-0}" -ge $((MIN_FREE_GB * 1024 * 1024)) ] ||
    fail "only $((free_kb / 1024 / 1024)) GB free on the repo's drive (M8_MIN_FREE_GB=$MIN_FREE_GB)"
  say "free on the repo's drive: $((free_kb / 1024 / 1024)) GB"
  local acc
  acc=$(access "$repo" "$rev")
  case $acc in
    public) TOKEN=0; say "$repo is public on Hugging Face" ;;
    gated) TOKEN=1; say "$repo is gated; the read-only token has access: the token file goes to the machine" ;;
    *) NOTE="SKIPPED: $acc ($repo)"; say "$NOTE"; exit 4 ;;
  esac
  rm -f "$W"/bundle.tar.gz*
  $GIT -c core.autocrlf=false archive --format=tar.gz -o "$W/bundle.tar.gz" HEAD || fail "git archive failed"
  split -b 16M -d -a 3 "$W/bundle.tar.gz" "$W/bundle.tar.gz.part" || fail "split failed"
  local parts=("$W"/bundle.tar.gz.part[0-9]*)
  BUNDLE_N=${#parts[@]}
  BUNDLE_SHA=$(sha256sum <"$W/bundle.tar.gz" | cut -c 1-64)
  say "bundle: $(stat -c %s "$W/bundle.tar.gz") bytes in $BUNDLE_N part(s)"

  # 2. Balance, sessions, machine
  cb "$TMPD/usage.before" 300 usage || fail "colab usage failed: check the sign-in"
  show "$TMPD/usage.before"
  balance=$(usage_value 'Current balance' "$TMPD/usage.before")
  ASSIGNED=$(assigned_now "$TMPD/usage.before")
  local again=0  # a machine already assigned would bill beside this one, unseen by the checks below
  while [ "${ASSIGNED:-0}" -gt 0 ] && [ "${M8_ALLOW_ASSIGNED:-0}" != 1 ]; do
    again=$((again + 1))
    [ "$again" -le 4 ] || fail "colab usage shows $ASSIGNED machine(s) already assigned: run colab sessions and stop" \
      "them (M8_ALLOW_ASSIGNED=1 runs anyway)"
    say "colab usage shows $ASSIGNED machine(s) already assigned: checking again in a minute"
    nap 60
    cb "$TMPD/usage.before" 300 usage || fail "colab usage failed: check the sign-in"
    balance=$(usage_value 'Current balance' "$TMPD/usage.before")
    ASSIGNED=$(assigned_now "$TMPD/usage.before")
  done
  [ -n "$balance" ] || fail "cannot read the balance from colab usage"
  local need
  need=$(awk -v f="$FLOOR" -v r="$RATE" -v m="$((MAX_MINUTES + DL_MINUTES + 15))" 'BEGIN { printf "%.2f", f + r * m / 60 }')
  awk -v b="$balance" -v n="$need" 'BEGIN { exit !(b + 0 >= n + 0) }' ||
    fail "balance below $need units ($FLOOR + $RATE units/h for $((MAX_MINUTES + DL_MINUTES + 15)) min)"
  cb "$TMPD/sessions.before" 300 sessions || fail "colab sessions failed"
  show "$TMPD/sessions.before"
  awk '/ \| Hardware: / { print $2 }' "$TMPD/sessions.before" >"$TMPD/before.endpoints"
  ! awk -v n="[$S]" '$1 == n { f = 1 } END { exit !f }' "$TMPD/sessions.before" ||
    fail "a session named $S exists: stop it first"
  phase=new
  say "asking for machine $S ($GPU)"
  cb "$TMPD/new.out" 1500 new -s "$S" --gpu "$GPU"
  local rc=$?
  show "$TMPD/new.out"
  [ "$rc" -eq 0 ] || fail "colab new failed (exit code $rc)"
  phase=up
  T_UP=$(date +%s)

  # 3. First cell (folders, watchdog), uploads
  write_cells
  cell "$TMPD/ready.py" 180 "M8_RELEASE_IN_S=$(((MAX_MINUTES + DL_MINUTES) * 60))" ||
    cell "$TMPD/ready.py" 180 "M8_RELEASE_IN_S=$(((MAX_MINUTES + DL_MINUTES) * 60))" ||
    fail "the machine does not answer"  # the first exec on a new machine can hang: try twice
  grep -q '^m8-ready' "$TMPD/cell.out" || fail "the first cell did not finish"
  grep -q '^watchdog [0-9]' "$TMPD/cell.out" ||
    fail "no watchdog on the machine (it releases the machine if this script is killed)"
  local p
  for p in "${parts[@]}"; do
    put "$p" "/content/m8/parts/${p##*/}" || fail "upload of ${p##*/} failed"
  done
  cell "$TMPD/join.py" 600 || fail "joining the bundle on the machine failed"
  [ "$(sed -n 's/^parts \([0-9][0-9]*\)$/\1/p' "$TMPD/cell.out" | tail -n 1)" = "$BUNDLE_N" ] &&
    [ "$(sed -n 's/^sha256 \([0-9a-f]\{64\}\)$/\1/p' "$TMPD/cell.out" | tail -n 1)" = "$BUNDLE_SHA" ] ||
    fail "the bundle on the machine does not match (parts or sha256)"
  rm -f "${parts[@]}"
  say "uploaded the bundle, sha256 checked"
  if [ "$TOKEN" = 1 ]; then put_token || fail "upload of the Hugging Face token failed"; fi

  # 4. Setup, then the steps; each step's outputs come back as soon as the step ends (R6). A resumed model
  # (steps 1 and 2 already fetched with this code) starts at step 3; its committed dev curve is in the bundle.
  DEADLINE=$(($(date +%s) + MAX_MINUTES * 60))
  remote_step setup
  IFS='|' read -r _ GPU_NAME _ <<<"$(read_status "$DL/step-setup/status.json")"
  [ "$FIRST" = 1 ] || say "resumed: steps 1 and 2 were fetched earlier with this code; the bundle holds the dev curve"
  local step
  for step in $(seq "$FIRST" 4); do
    remote_step "$step"
    take_step "$step"
  done
  NOTE="ok; code ${COMMIT:0:7}"
  [ "$FIRST" = 1 ] || NOTE="$NOTE; resumed at step 3"
  exit 0
}

# remote_step STEP: runs scripts/colab_task8_remote.py for STEP (setup, 1 to 4), then fetches its status and the log.
# colab exec can end while the step still runs (a dropped connection); a cell queued behind it tells when it ends.
remote_step() {
  local step=$1 left rc st err
  left=$((DEADLINE - $(date +%s)))
  [ "$left" -ge 60 ] || fail "time limit (M8_MAX_MINUTES=$MAX_MINUTES) reached before step $step"
  say "step $step on the machine (at most $((left / 60)) min left)"
  cb = $((left + 120)) exec -s "$S" --timeout 1800 --env "M8_MODEL=$M" --env "M8_STAMP=$STAMP" \
    --env "M8_STEP=$step" --env "M8_MAX_SECONDS=$left" -f "$DRIVER"
  rc=$?
  if [ "$rc" -ne 0 ]; then
    say "colab exec ended with exit code $rc: waiting for step $step to end"
    while :; do
      left=$((DEADLINE + 300 - $(date +%s)))
      [ "$left" -ge 60 ] || break
      if cell "$TMPD/idle.py" "$left" && grep -q '^m8-idle' "$TMPD/cell.out"; then break; fi
      ! grep -qE "appears to be lost|Session '[^']*' not found" "$TMPD/cell.out" || fail "the colab CLI lost the machine"
      nap 20
    done
  fi
  mkdir -p "$DL/step-$step"
  if fetch log.txt; then
    if [ "$DRY" = 1 ]; then
      say "DRY_RUN> copy the remote log to results/logs/$STAMP/task8-$M.txt"
    else
      mkdir -p "results/logs/$STAMP" && cp -f "$DL/log.txt" "results/logs/$STAMP/task8-$M.txt"
    fi
  else
    say "WARNING: no log.txt from the machine"
  fi
  fetch "step-$step/status.json" || fail "no status.json for step $step from the machine"
  IFS='|' read -r st _ err <<<"$(read_status "$DL/step-$step/status.json")"
  [ "$st" = ok ] || fail "on the machine, step $step: ${err:-no reason given}"
}

# take_step STEP (1 to 4): downloads the step's parts (each sha256 checked), unpacks them into a staging folder and
# moves only this model's files of that step into the repo, then marks the step done for this code (resume).
take_step() {
  local step=$1 pool=dev sha name n_parts i=0 stage f
  [ "$step" -le 2 ] || pool=eval
  local d="$DL/step-$step"
  fetch "step-$step/parts.sha256" || fail "no parts.sha256 for step $step from the machine"
  ! grep -qvE '^[0-9a-f]{64}  out\.tar\.part[0-9]{3}$' "$d/parts.sha256" ||
    fail "parts.sha256 of step $step has a line that is not a part"
  n_parts=$(wc -l <"$d/parts.sha256")
  say "step $step: downloading $n_parts part(s) of 16 MiB"
  while read -r sha name; do
    fetch "step-$step/$name" "$sha" || fail "download of step $step $name failed"
    i=$((i + 1))
    [ $((i % 10)) -ne 0 ] || say "  $i of $n_parts parts"
  done <"$d/parts.sha256"
  [ "$n_parts" -gt 0 ] || { [ "$DRY" = 1 ] && return 0; fail "step $step sent no parts"; }
  (cd "$d" && sha256sum -c --quiet parts.sha256) || fail "the parts of step $step fail sha256sum -c"
  # Staging first: a failed unpack leaves the repo as it was. Only this model's files of this step are taken.
  stage="$W/unpacked-$step"
  rm -rf "$stage" && mkdir -p "$stage" || fail "cannot make $stage"
  if [ "$step" = 1 ] || [ "$step" = 3 ]; then
    cat "$d"/out.tar.part[0-9]* | tar -xf - -C "$stage" --no-same-owner --wildcards "data/acts/$M/$PROMPT/$pool/*" ||
      fail "unpacking step $step failed"
    [ -s "$stage/data/acts/$M/$PROMPT/$pool/manifest.json" ] || fail "step $step sent no $pool activation store"
    if [ -d "data/acts/$M/$PROMPT/$pool" ]; then  # an earlier run's store is kept, out of the way
      mkdir -p data/acts-earlier && mv "data/acts/$M/$PROMPT/$pool" "data/acts-earlier/$M-$pool-before-$STAMP" ||
        fail "cannot move the earlier data/acts/$M/$PROMPT/$pool aside"
      say "earlier $pool activations moved to data/acts-earlier/$M-$pool-before-$STAMP"
    fi
    mkdir -p "data/acts/$M/$PROMPT" && mv "$stage/data/acts/$M/$PROMPT/$pool" "data/acts/$M/$PROMPT/$pool" ||
      fail "cannot move the $pool activations into data/acts"
  else
    local tag="${M}__${PROMPT}__block__${pool}" pats
    pats=("results/layers/$tag.csv" "results/oof/$tag.parquet" "results/oof/${tag}__floor-ridge.parquet"
      "results/oof/${tag}__floor-gbt.parquet")  # the probe and both spelling floors (R3)
    [ "$step" = 2 ] || pats+=("results/gates/$tag.json")  # the dev probe writes no gate file
    cat "$d"/out.tar.part[0-9]* | tar -xf - -C "$stage" --no-same-owner --wildcards "${pats[@]}" ||
      fail "unpacking step $step failed (an expected file is missing or the parts are cut short)"
    [ -s "$stage/results/layers/$tag.csv" ] || fail "step $step sent no $pool layer curve"
    if [ "$step" = 4 ]; then
      python3 -I -c 'import json, sys; json.load(open(sys.argv[1], encoding="utf-8"))' \
        "$stage/results/gates/$tag.json" 2>/dev/null || fail "step 4 sent a gate file that is not valid JSON"
    fi
    mkdir -p results/layers results/oof results/gates
    # The gate file goes last: once committed, it marks the model done.
    for f in "$stage"/results/layers/"${M}"__* "$stage"/results/oof/"${M}"__* "$stage"/results/gates/"${M}"__*; do
      [ -e "$f" ] || continue
      mv -f "$f" "results/${f#"$stage"/results/}" || fail "cannot move ${f##*/} into results"
    done
  fi
  rm -rf "$stage" "$d"/out.tar.part[0-9]*
  mkdir -p "$STATE" && { echo "$CODE_KEY"; cat "$d/parts.sha256"; } >"$STATE/step-$step.ok" ||
    fail "cannot write $STATE/step-$step.ok"
  say "step $step: unpacked and checked"
}

# first_step MODEL: 3 if steps 1 and 2 were fetched earlier with this code (CODE_KEY), the dev store is here and the
# dev curve is committed, unless M8_RERUN=1; else 1, after clearing the model's step marks (kept in a dry run).
first_step() {
  local m=$1 st="data/task8/state/$1" ok=1 f
  [ "${M8_RERUN:-0}" != 1 ] || ok=0
  for f in "$st/step-1.ok" "$st/step-2.ok"; do
    [ -f "$f" ] && [ "$(head -n 1 "$f")" = "$CODE_KEY" ] || ok=0
  done
  [ -s "data/acts/$m/$PROMPT/dev/manifest.json" ] || ok=0
  $GIT cat-file -e "HEAD:results/layers/${m}__${PROMPT}__block__dev.csv" 2>/dev/null || ok=0  # it goes in the bundle
  if [ "$ok" = 1 ]; then echo 3; return 0; fi
  [ "$DRY" = 1 ] || rm -f "$st"/step-*.ok
  echo 1
}

fail() { NOTE="FAILED: $*"; say "$NOTE"; exit 1; }
on_signal() {
  trap '' HUP INT TERM
  NOTE="FAILED: stopped by signal $1"
  say "signal $1: ending the job"
  if [ -n "$CHILD" ]; then kill -TERM "$CHILD" 2>/dev/null; wait "$CHILD" 2>/dev/null; fi
  exit $((128 + $1))
}

# Sessions of this job in the list $1: after a successful colab new, the one named [S]; after a failed or cut-short
# one, sessions with this job's GPU that were not listed before. Lines: "[name] endpoint | Hardware: L4 | ...".
job_sessions() {
  if [ "$phase" = up ]; then
    awk -v n="[$S]" '/ \| Hardware: / && $1 == n { print $2 }' "$1"
  else
    awk -v g="$GPU" 'FILENAME == ARGV[1] { old[$1] = 1; next }
      / \| Hardware: / && $5 == g && !($2 in old) { print $2 }' "$TMPD/before.endpoints" "$1"
  fi
}
stop_machine() {  # returns 0 once the session list shows no machine of this job
  local try targets t polls=1 quiet=0 found=0 tries
  if [ "$phase" = up ]; then
    say "stopping $S"
    cb "$TMPD/stop.out" 400 stop -s "$S"
    show "$TMPD/stop.out"
  elif ! grep -qE 'Backend rejected accelerator|Allocation refused' "$TMPD/new.out" 2>/dev/null; then
    polls=10  # a machine from a failed or cut-short colab new can show up minutes later, named [?]
    say "colab new did not finish: watching the session list for a new $GPU session for about $((polls * POLL_S / 60)) min"
  fi
  tries=$((polls + 5))
  for try in $(seq 1 "$tries"); do
    if cb "$TMPD/sessions.end" 300 sessions; then
      targets=$(job_sessions "$TMPD/sessions.end")
      if [ -z "$targets" ]; then
        if [ "$phase" = up ] || [ "$found" -eq 1 ]; then return 0; fi
        quiet=$((quiet + 1))
        [ "$quiet" -lt "$polls" ] || return 0
      else
        found=1
        WATCH_FOUND=1
        for t in $targets; do
          say "stopping $t"
          cb "$TMPD/stop.out" 400 stop -s "$t"
          show "$TMPD/stop.out"
        done
      fi
    fi
    [ "$try" -eq "$tries" ] || nap 30
  done
  return 1
}
assigned_now() {  # FILE: "Active assignments" from colab usage output
  sed -n 's/^Active assignments: \([0-9][0-9]*\).*/\1/p' "$1" | tail -n 1
}
finish() {
  local status=$? minutes=0 units=- after
  trap '' HUP INT TERM
  if [ "$phase" = pre ]; then  # no machine was asked for: no row, no commit
    [ "$status" -eq 0 ] || [ "$status" -eq 4 ] || status=5
  else
    stop_machine || { say "WARNING: a machine from this job may still be running: run colab sessions"; status=3; }
    [ -z "$T_UP" ] || minutes=$((($(date +%s) - T_UP + 30) / 60))
    if [ "$phase" = new ] && [ "$WATCH_FOUND" = 0 ] &&
      ! grep -qE 'Backend rejected accelerator|Allocation refused' "$TMPD/new.out" 2>/dev/null; then
      say "WARNING: colab new did not finish and no machine showed up: a machine may still appear: run colab sessions"
      NOTE="$NOTE; a machine may still appear: run colab sessions"
      status=3
    fi
    local try n_now=''
    for try in 1 2 3; do  # Colab can take a minute to drop a stopped machine from its count; usage can fail once
      if cb "$TMPD/usage.after" 300 usage; then
        n_now=$(assigned_now "$TMPD/usage.after")
        { [ -n "$n_now" ] && [ -n "$ASSIGNED" ] && [ "$n_now" -gt "$ASSIGNED" ]; } || break
      fi
      [ "$try" -eq 3 ] || nap 30
    done
    if [ -z "$n_now" ] && [ "$DRY" != 1 ]; then
      say "WARNING: could not confirm that the machine was released (no count from colab usage): run colab sessions"
      status=3
    fi
    if [ -s "$TMPD/usage.after" ]; then
      show "$TMPD/usage.after"
      after=$(usage_value 'Current balance' "$TMPD/usage.after")
      if [ "$DRY" != 1 ] && [ -n "$after" ] && [ -n "$balance" ]; then
        units=$(awk -v a="$balance" -v b="$after" 'BEGIN { printf "%.2f", a - b }')
      fi
    fi
    if [ -n "$n_now" ] && [ -n "$ASSIGNED" ] && [ "$n_now" -gt "$ASSIGNED" ]; then
      say "WARNING: colab usage shows $n_now machines assigned, $ASSIGNED before this model: run colab sessions"
      status=3
    fi
  fi
  local note=${NOTE//|//}
  printf '| %s | %s | %s | %s | %s | %s | %s | %s |\n' "$STAMP" "$M" "${REV:0:12}" "${GPU_NAME:-$GPU}" "$QUANT" \
    "$minutes" "$units" "${note//$'\n'/ }" >"$W/row"
  rm -rf "$TMPD"
  say "exit code $status"
  exit "$status"
}

write_cells() {
  cat >"$TMPD/ready.py" <<'EOF'
import os, subprocess, sys, time

WATCHDOG = r'''
import os, sys, time, urllib.request
base, addr, at = sys.argv[1], sys.argv[2], float(sys.argv[3])
def log(text):
    with open(os.path.join(base, "log.txt"), "a") as f:
        f.write(time.strftime("%H:%M:%S UTC ", time.gmtime()) + text + "\n")
log("watchdog %d: releases the machine at %s" % (os.getpid(), time.strftime("%H:%M UTC", time.gmtime(at))))
while time.time() < at:
    time.sleep(min(30.0, max(at - time.time(), 0.1)))
for attempt in range(1, 21):  # the request google.colab.runtime.unassign() sends
    try:
        req = urllib.request.Request("http://%s/unassign" % addr, data=b"", method="POST")
        with urllib.request.urlopen(req, timeout=30) as r:
            log("unassign %d: HTTP %d" % (attempt, r.status))
            if r.status == 200:
                break
    except Exception as e:
        log("unassign %d failed: %r" % (attempt, e))
    time.sleep(15)
'''

base = "/content/m8/watchdog"
for d in ("/content/m8/parts", "/content/m8/out", base):
    os.makedirs(d, exist_ok=True)
os.makedirs("/root/.cache/huggingface", mode=0o700, exist_ok=True)
at = time.time() + float(os.environ["M8_RELEASE_IN_S"])
addr = os.environ.get("TBE_RUNTIME_ADDR", "")


def reachable(a, tries=6):  # the runtime address the watchdog posts to must answer; a new machine may be slow
    import socket
    host, _, port = a.rpartition(":")
    for i in range(tries):
        try:
            socket.create_connection((host, int(port)) if host else (a, 80), timeout=5).close()
            return True
        except Exception:
            if i < tries - 1:
                time.sleep(5)
    return False


ok = bool(addr) and reachable(addr)
pid = None
if os.path.exists(base + "/pid"):  # the first try of this cell may have started it
    with open(base + "/pid") as f:
        old = int(f.read().strip() or "0")
    if old and os.path.exists("/proc/%d" % old):
        pid = old
if pid is None and ok:
    with open(base + "/watchdog.py", "w") as f:
        f.write(WATCHDOG)
    with open(base + "/out.txt", "ab") as out:
        child = subprocess.Popen([sys.executable, "-I", base + "/watchdog.py", base, addr, "%d" % at],
                                 stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT,
                                 start_new_session=True, close_fds=True)
    with open(base + "/pid", "w") as f:
        f.write("%d\n" % child.pid)
    time.sleep(2)
    pid = child.pid if child.poll() is None else None
print("m8-ready")
why = "not set" if not addr else ("set, does not answer" if not ok else "set")
print("watchdog %s" % (pid or "NOT RUNNING (TBE_RUNTIME_ADDR %s)" % why))
EOF
  cat >"$TMPD/join.py" <<'EOF'
import glob, hashlib, os
parts = sorted(glob.glob("/content/m8/parts/bundle.tar.gz.part*"))
digest = hashlib.sha256()
with open("/content/m8/bundle.tar.gz", "wb") as out:
    for p in parts:
        with open(p, "rb") as f:
            data = f.read()
        out.write(data)
        digest.update(data)
        os.remove(p)
print("parts", len(parts))
print("sha256", digest.hexdigest())
EOF
  printf 'print("m8-idle")\n' >"$TMPD/idle.py"
}
cell() {  # FILE SECONDS [NAME=VALUE...]: runs FILE in the machine's kernel; its output is also in $TMPD/cell.out
  local file=$1 secs=$2 e envs=()
  shift 2
  for e in "$@"; do envs+=(--env "$e"); done
  cb "$TMPD/cell.out" "$secs" exec -s "$S" --timeout 0 "${envs[@]}" -f "$file"
  local rc=$?
  show "$TMPD/cell.out"
  return "$rc"
}
put() {  # LOCAL REMOTE, two tries
  cb "$TMPD/put.out" 600 upload -s "$S" "$1" "$2" || cb "$TMPD/put.out" 600 upload -s "$S" "$1" "$2"
  local rc=$?
  [ "$rc" -eq 0 ] || show "$TMPD/put.out"
  return "$rc"
}
fetch() {  # NAME [SHA256]: downloads $RDIR/NAME into $DL, three tries; with SHA256, checks it
  local try
  for try in 1 2 3; do
    rm -f "$DL/$1"
    if cb "$TMPD/dl.out" 600 download -s "$S" "$RDIR/$1" "$DL/$1" && [ -f "$DL/$1" ]; then
      [ -n "${2:-}" ] || return 0
      [ "$(sha256sum <"$DL/$1" | cut -c 1-64)" != "$2" ] || return 0
      say "$1: sha256 does not match"
    else
      show "$TMPD/dl.out"
    fi
    [ "$try" -eq 3 ] || nap 10
  done
  return 1
}
read_status() {  # status.json -> "ok|GPU|error" or "failed|GPU|error"
  python3 -I - "$1" <<'EOF'
import json
import sys

try:
    with open(sys.argv[1], encoding="utf-8") as f:
        s = json.load(f)
except Exception as e:
    print("failed||status.json unreadable: " + type(e).__name__)
    sys.exit(0)
err = " ".join(str(s.get("error", "")).replace("|", "/").split())
gpu = " ".join(str(s.get("gpu", "")).replace("|", "/").split())
print(("ok" if s.get("ok") is True else "failed") + "|" + gpu + "|" + err)
EOF
}
hub_python() {  # M8_HF_PYTHON, else the Python of the huggingface-hub uv tool, if installed
  local d
  if [ -n "${M8_HF_PYTHON:-}" ]; then printf '%s\n' "$M8_HF_PYTHON"; return 0; fi
  d=$(uv tool dir 2>/dev/null) && [ -x "$d/huggingface-hub/bin/python" ] && printf '%s\n' "$d/huggingface-hub/bin/python"
}
access() {  # REPO REVISION -> "public", "gated" (the read-only token file has access) or "no access: REASON"
  local py
  py=$(hub_python) || { echo "no access: huggingface_hub not found (uv tool install huggingface-hub)"; return; }
  timeout 120 "$py" -I - "$1" "$2" "$TOKEN_FILE" <<'EOF' 2>/dev/null || echo "no access: the check failed"
import os
import stat
import sys

from huggingface_hub import HfApi, auth_check, whoami

repo, rev, path = sys.argv[1:4]
shown = path.replace(os.path.expanduser("~"), "~", 1)
try:
    gated = HfApi().model_info(repo, revision=rev, token=False).gated  # anonymous: no token needed
except Exception as e:
    print("no access: model_info " + type(e).__name__)
    sys.exit(0)
if not gated:
    print("public")
    sys.exit(0)
if not os.path.isfile(path):
    print("no access: no read-only token file at " + shown)
    sys.exit(0)
mode = stat.S_IMODE(os.stat(path).st_mode)
if mode & 0o077:
    print("no access: others can read %s (mode %o): chmod 600 it" % (shown, mode))
    sys.exit(0)
with open(path, encoding="utf-8") as f:
    token = f.read().strip()
if not token:
    print("no access: %s is empty" % shown)
    sys.exit(0)
try:
    auth_check(repo, token=token)
    role = ((whoami(token=token).get("auth") or {}).get("accessToken") or {}).get("role")
except Exception as e:
    print("no access: " + type(e).__name__)
    sys.exit(0)
if role != "read":  # R4: only a read-only token goes to the machine
    print("no access: the token in %s is not read-only (role %s)" % (shown, role))
else:
    print("gated")
EOF
}
put_token() {  # the read-only token file -> the machine's token file; never printed
  if [ "$DRY" = 1 ]; then
    say "DRY_RUN> colab upload -s $S <the read-only token file> /root/.cache/huggingface/token"
    return 0
  fi
  put "$TOKEN_FILE" /root/.cache/huggingface/token
}

add_row() {  # ROW: appended to the Task 8 table of results/runs.md (made if missing), in the file's line endings
  python3 -I - "$1" <<'EOF'
import sys

path, row = "results/runs.md", sys.argv[1]
head = "## Task 8 full runs"
with open(path, encoding="utf-8", newline="") as f:
    text = f.read()
nl = "\r\n" if "\r\n" in text else "\n"
if text and not text.endswith(nl):
    text += nl
if head not in text:
    text += nl.join([
        "", head, "",
        "Units used: the balance before colab new minus the balance after colab stop, account-wide;",
        "Colab can count a few minutes late.", "",
        "| Run (IST) | Model | Revision | GPU | Quant | Minutes | Units used | Note |",
        "|---|---|---|---|---|---|---|---|", "",
    ])
text += row + nl
with open(path, "w", encoding="utf-8", newline="") as f:
    f.write(text)
EOF
}
record() {  # MODEL EXIT_CODE: the row, then commit and push (a skipped or refused model gets neither)
  local m=$1 rc=$2 row msg
  [ "$rc" -ne 4 ] && [ "$rc" -ne 5 ] || return 0
  LOGF="$W/job.log"
  if [ -f "$W/row" ]; then
    row=$(cat "$W/row")
  else
    row="| $STAMP | $m | ${REV:0:12} | - | $QUANT | - | - | FAILED: the job was killed before it could finish |"
  fi
  msg="results: $m Task 8 full run"
  [ "$rc" -eq 0 ] || msg="results: $m Task 8 run failed"
  # Only sha256-checked step outputs ever land in results/, so a failed model also commits the steps it finished.
  local paths=("results/runs.md" "results/*/${m}__${PROMPT}__block__*" "results/logs/$STAMP/task8-$m.txt")
  if [ "$DRY" = 1 ]; then
    say "DRY_RUN> add to results/runs.md: $row"
    say "DRY_RUN> $GIT add ${paths[*]}"
    say "DRY_RUN> $GIT commit -q -m \"$msg\""
    push_results
    return 0
  fi
  local br f
  br=$($GIT rev-parse --abbrev-ref HEAD | tr -d '\r')
  if [ "$br" != "$BRANCH" ]; then
    HALT="the checkout is on $br, not $BRANCH: nothing committed (this model's files stay in results/, untracked)"
    say "WARNING: $HALT"
    return 1
  fi
  paths=(results/runs.md)  # this model's files only: anything else under results/ is someone else's
  for f in results/layers/"${m}__${PROMPT}"__block__* results/oof/"${m}__${PROMPT}"__block__* \
    results/gates/"${m}__${PROMPT}"__block__* "results/logs/$STAMP/task8-$m.txt"; do
    [ ! -e "$f" ] || paths+=("$f")
  done
  add_row "$row" || { say "could not add the row to results/runs.md: $row"; return 1; }
  $GIT add -- "${paths[@]}" || { say "git add failed"; return 1; }
  $GIT commit -q -m "$msg" -- "${paths[@]}" || { say "git commit failed"; return 1; }
  say "committed: $msg ($($GIT rev-parse --short HEAD | tr -d '\r'))"
  push_results
}
push_results() {  # rebase the local commits onto origin's branch, then push; 4 tries; never forced
  local try ahead out
  if [ "$DRY" = 1 ]; then
    say "DRY_RUN> $GIT fetch origin $BRANCH; $GIT rebase origin/$BRANCH; $GIT push origin $BRANCH"
    return 0
  fi
  local pre idents
  for try in 1 2 3 4; do
    [ "$try" -eq 1 ] || nap $((15 << (try - 2)))  # 15, 30, 60 s
    # The rebase acts on HEAD while the push sends the branch: they must be the same.
    if [ "$($GIT symbolic-ref -q HEAD | tr -d '\r')" != "refs/heads/$BRANCH" ]; then
      HALT="the checkout is not on $BRANCH: nothing pushed"
      say "WARNING: $HALT"
      return 1
    fi
    if ! timeout -k 30 300 $GIT fetch -q origin "$BRANCH"; then
      say "fetch from origin failed (try $try of 4)"
      continue
    fi
    if ! $GIT merge-base --is-ancestor "origin/$BRANCH" HEAD; then
      if [ -n "$($GIT status --porcelain --untracked-files=no)" ]; then
        say "WARNING: the work tree has changes, so no rebase: the results stay local"
        return 1
      fi
      pre=$($GIT rev-parse HEAD | tr -d '\r')
      if ! out=$($GIT -c core.editor=true -c rebase.autoStash=false rebase -q "origin/$BRANCH" 2>&1); then
        $GIT rebase --abort >/dev/null 2>&1
        printf '%s\n' "$out" | head -n 8 | while IFS= read -r line; do say "  git: $line"; done
        if [ "$($GIT symbolic-ref -q HEAD | tr -d '\r')" != "refs/heads/$BRANCH" ] ||
          [ "$($GIT rev-parse HEAD | tr -d '\r')" != "$pre" ] ||
          [ -e "$($GIT rev-parse --git-path rebase-merge | tr -d '\r')" ] ||
          [ -e "$($GIT rev-parse --git-path rebase-apply | tr -d '\r')" ]; then
          HALT="the rebase onto origin/$BRANCH could not be undone: the checkout needs a look (git status)"
          say "WARNING: $HALT"
          return 1
        fi
        say "WARNING: the rebase onto origin/$BRANCH failed and was undone: the results stay local (commit" \
          "$($GIT rev-parse --short HEAD | tr -d '\r')); the queue goes on"
        return 1
      fi
      say "rebased onto origin/$BRANCH (new work there)"
      if ! $GIT diff --quiet "$pre" HEAD -- "${CODE_PATHS[@]}"; then
        HALT="new code reached origin/$BRANCH (src/, the place table, the driver or pyproject.toml): later"
        HALT+=" models would run code this job was not started with; restart the job to run them"
        say "WARNING: $HALT"
      fi
    fi
    ahead=$($GIT rev-list --count "origin/$BRANCH..HEAD" | tr -d '\r')
    [ "${ahead:-0}" -gt 0 ] 2>/dev/null || return 0
    # Every commit that goes out must carry the GitHub noreply address (the address itself is never printed).
    if ! idents=$($GIT log --format='%ae%n%ce' "origin/$BRANCH..HEAD" | tr -d '\r') || [ -z "$idents" ] ||
      grep -qv '@users\.noreply\.github\.com$' <<<"$idents"; then
      say "WARNING: a local commit carries an address that is not the GitHub noreply one: nothing pushed"
      return 1
    fi
    if timeout -k 30 300 $GIT push origin "$BRANCH"; then
      say "pushed $ahead commit(s) to origin $BRANCH ($($GIT rev-parse --short HEAD | tr -d '\r'))"
      return 0
    fi
    say "push failed (try $try of 4)"
  done
  say "WARNING: no push after 4 tries: the commit stays local; the next run pushes it first"
  return 1
}

keep_awake() {  # Windows: a helper holds off sleep until fd 7 closes, which happens when this script ends
  [ "${M8_KEEP_AWAKE:-1}" = 1 ] && command -v powershell.exe >/dev/null 2>&1 || return 0
  if [ "$DRY" = 1 ]; then
    echo "DRY_RUN> keep Windows awake while the job runs (SetThreadExecutionState helper)"
    return 0
  fi
  local code
  code=$(iconv -f UTF-8 -t UTF-16LE <<'EOF' | base64 -w 0
$k = Add-Type -Name Awake -Namespace M8 -PassThru -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
[void]$k::SetThreadExecutionState([uint32]2147483649)  # ES_CONTINUOUS | ES_SYSTEM_REQUIRED, this thread only
[void][Console]::In.ReadToEnd()  # until the job closes the pipe; the request ends with this process
EOF
  ) || return 0
  # Not the lock (fd 8): the Linux side of a Windows program can outlive its input and would hold the lock.
  exec 7> >(exec powershell.exe -NoProfile -NonInteractive -EncodedCommand "$code" >/dev/null 2>&1 8>&-)
  AWAKE_PID=$!
  echo "Windows stays awake while the job runs (a sleep started by the user or a power setting still applies)"
}

end_awake() {  # on exit: end the helper's input, and stop a helper that is still there
  [ -n "${AWAKE_PID:-}" ] || return 0
  exec 7>&-
  kill "$AWAKE_PID" 2>/dev/null
  AWAKE_PID=''
}

# ---- main ----
STOP=0
trap 'STOP=1' HUP INT TERM
STATUS=0
HALT=''  # set by record and push_results: the queue must not go on
AWAKE_PID=''
trap end_awake EXIT
keep_awake
if [ "$DRY" != 1 ]; then
  # Code on origin that this checkout lacks would only surface at the first push, a model later: check now.
  if timeout -k 30 300 $GIT fetch -q origin "$BRANCH" 2>/dev/null; then
    if ! $GIT diff --quiet "HEAD...origin/$BRANCH" -- "${CODE_PATHS[@]}"; then
      echo "not starting: origin/$BRANCH has new code (src/, the place table, the driver or pyproject.toml) that" \
        "this checkout lacks: pull it, review it, then start the job again"
      exit 6
    fi
  else
    echo "WARNING: fetch from origin failed: no check that origin/$BRANCH has newer code"
  fi
  # A commit an earlier run could not push goes first.
  ahead=$($GIT rev-list --count "origin/$BRANCH..HEAD" 2>/dev/null | tr -d '\r')
  if [ "${ahead:-0}" -gt 0 ] 2>/dev/null; then
    echo "$ahead local commit(s) not on origin yet: pushing them first"
    push_results
    [ -z "$HALT" ] || { echo "not starting: $HALT"; exit 6; }
  fi
fi
while read -r -u 9 M REPO REV QUANT; do
  [ "$STOP" -eq 0 ] || { echo "stopped: no further models"; break; }
  STAMP=$(TZ=Asia/Kolkata date +%Y%m%d-%H%M)
  W="data/task8/$STAMP-$M"
  (run_one "$M" "$REPO" "$REV" "$QUANT") </dev/null
  rc=$?
  record "$M" "$rc"
  case $rc in
    0 | 4) ;;
    *)
      if [ "$rc" -eq 3 ]; then STATUS=3; elif [ "$STATUS" -ne 3 ]; then STATUS=1; fi
      echo "stopping the queue: $M did not finish (exit code $rc); later models do not start"
      break
      ;;
  esac
  [ -z "$HALT" ] || { echo "stopping the queue: $HALT"; STATUS=6; break; }
  [ "$STOP" -eq 0 ] || { echo "stopped: no further models"; break; }
done 9<<<"$SPECS"
exit "$STATUS"
