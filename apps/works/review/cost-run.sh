#!/usr/bin/env bash
# Run by cost.ts. Each launch has its own profile, play server and worktree.
set -euo pipefail

# Check after the slot opens. A missing or unreadable count must also stop the run.
enough_memory() {
  awk '$1 == "MemAvailable:" && $2 ~ /^[0-9]+$/ && $3 == "kB" { free = $2 } END { exit !(free >= 6291456) }'
}
if [[ ${1:-} = --check ]]; then
  enough_memory <<< 'MemAvailable: 6291456 kB'
  if enough_memory <<< 'MemAvailable: 6291455 kB' || enough_memory </dev/null; then exit 1; fi
  exit 0
fi
export -f enough_memory

root="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export XDG_RUNTIME_DIR="$root"
export TMPDIR="${COST_TMPDIR:-$HOME/.cache/sr-tmp/perf}"
locks="$root/sequoia-heavy"
mkdir -p "$locks" "$TMPDIR"
control=$(mktemp -d "$TMPDIR/works-control.XXXXXX")
trap 'rm -rf "$control"' EXIT
export COST_REGION_CACHE="${COST_REGION_CACHE:-$TMPDIR/world}"
tool="$(dirname "$0")/cost.ts"
cores=8-15
if [[ $2 = swiftshader ]]; then cores=0-5; fi
modes=(one both)
profile=0
for arg in "$@"; do
  if [[ $arg = --exclusive ]]; then modes=(both); fi
  if [[ $arg = --profile || $arg = --gc || $arg = --knockout || $arg = --proof ]]; then profile=1; fi
done
export COST_SCOPED=1
# Take both samples in one slot when the first is short. Release between long launches.
# 43 means another batch of region growth, 44 means a separate slot for the second sample.
run_samples() {
  local start=$SECONDS
  bun "$@" || return $?
  if [[ ${COST_PASS:-} = 1 ]]; then
    if (( SECONDS - start > 70 )); then return 44; fi
    COST_PASS=2 bun "$@"
  fi
}
export -f run_samples
# A queued lock on either slot. The first owner runs the job while the other waiter exits.
under_slot() {
  local mode=$1
  shift
  local job
  job=$(mktemp -d "$control/slot.XXXXXX")
  export COST_MODE="$mode"
  local -a scope=(systemd-run --user --scope -q --expand-environment=no -p MemoryMax=6G -p MemorySwapMax=2G -p CPUWeight=10000
    timeout -k 3 176 taskset -c "$cores" bash -c 'run_samples "$@"' _ "$tool" "$@")
  if [[ $mode = both ]]; then
    until (
      flock -w 3300 8 || exit 1
      flock -w 120 9 || exit 1
      echo both > "$job/locked"
      enough_memory </proc/meminfo || { echo "Need 6 GiB available" >&2; exit 3; }
      "${scope[@]}"
    ) 8>"$locks/slot-1.lock" 9>"$locks/slot-2.lock"; do
      local rc=$?
      if [[ -f $job/locked ]]; then return "$rc"; fi
    done
    return 0
  fi
  local -a waiting
  for k in 1 2; do
    flock -w 3300 "$locks/slot-$k.lock" bash -c '
      mkdir "$1/locked" 2>/dev/null || exit 98
      shift
      enough_memory </proc/meminfo || { echo "Need 6 GiB available" >&2; exit 3; }
      exec "$@"
    ' _ "$job" "${scope[@]}" &
    waiting+=("$!")
  done
  local done rc=0
  wait -n -p done "${waiting[@]}" || rc=$?
  for pid in "${waiting[@]}"; do
    if [[ $pid = "$done" ]]; then continue; fi
    if [[ $rc = 98 ]]; then wait "$pid"; return $?; fi
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
  return "$rc"
}
batch() {
  local code=0
  until under_slot "$@"; do
    code=$?
    if [[ $code != 43 ]]; then return "$code"; fi
  done
}
# Parse the rest of the script before waiting. A long queue can outlast a checkout of a new version.
launch() {
  # Avoid two high-priority recordings on the same cores. Queue before taking any heavy slot.
  if [[ ${modes[0]} = one ]]; then
    exec 7>"$locks/works-cost-$cores.lock"
    flock -w 3300 7
  fi
  if (( profile )); then
    batch one "$@"
    exit 0
  fi
  for mode in "${modes[@]}"; do
    export COST_FIRST="$control/$mode.json"
    export COST_PASS=1
    rc=0
    batch "$mode" "$@" || rc=$?
    if (( rc == 44 )); then
      export COST_PASS=2
      rc=0
      batch "$mode" "$@" || rc=$?
    fi
    if [[ $rc != 42 || $mode = both ]]; then exit "$rc"; fi
    # Both slots already exclude any other recording. Free the pin while waiting for them.
    exec 7>&-
    echo 'A/A outside tolerance. Repeating with both slots.'
  done
}
launch "$@"
