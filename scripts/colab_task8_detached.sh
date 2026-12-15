#!/usr/bin/env bash
# Runs scripts/colab_task8.sh MODEL [MODEL ...] so that it outlives the terminal or session that started it:
# hangups are ignored, there is no terminal input, and all output is appended to data/task8/detached.log
# (gitignored). On Windows start it with scripts/colab_task8_detached.ps1: Windows stops the Linux shell's distro
# once no wsl.exe client is attached, so the wsl.exe that runs this script must live as long as the job, and this
# script stays in the foreground for exactly that time.
# A rerun resumes: models whose results are committed are skipped, and a model whose steps 1 and 2 were
# fetched with the same code starts at step 3 (see scripts/colab_task8.sh).
# To stop the job: pkill -TERM -f scripts/colab_task8.sh   (its EXIT trap stops the machine and records the run)
set -uo pipefail
if [ -n "${WSL_DISTRO_NAME:-}" ] && command -v git.exe >/dev/null 2>&1; then GIT=git.exe; else GIT=git; fi
cd "$(dirname "$0")" || exit 1
ROOT=$($GIT rev-parse --show-toplevel | tr -d '\r') || { echo "not inside the repo" >&2; exit 1; }
[ "$GIT" = git ] || ROOT=$(wslpath -u "$ROOT") || exit 1
cd "$ROOT" || exit 1
mkdir -p data/task8 || exit 1
log=data/task8/detached.log
{ echo; echo "=== $(TZ=Asia/Kolkata date '+%d %b %H:%M:%S IST') start: $*"; } >>"$log"
nohup bash scripts/colab_task8.sh "$@" </dev/null >>"$log" 2>&1
rc=$?
echo "=== $(TZ=Asia/Kolkata date '+%d %b %H:%M:%S IST') end: exit code $rc" >>"$log"
exit "$rc"
