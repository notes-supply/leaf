#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
cargo build --release -p lab 2>&1 | grep -E '^(error|warning)' -A9 || true
out=$HOME/.cache/sr-tmp/space-ships/lab
mkdir -p "$out"
target/release/lab table > "$out/table.txt" &
target/release/lab evolve "${1:-14}" "$out/best.json" > "$out/evolve.txt"
wait
cat "$out/table.txt"
grep -v '^bred' "$out/evolve.txt" | sed -n '1,/^beaten ships/p'
