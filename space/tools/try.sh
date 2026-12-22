#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
cargo build -q --profile quick -p lab
out=$HOME/.cache/sr-tmp/space-ships/lab
mkdir -p "$out"
export LAB_HANDS=${LAB_HANDS:-4}
for salt in 1 2; do target/quick/lab evolve "${1:-16}" "$out/best$salt.json" "$salt" > "$out/try$salt.txt" & done
wait
target/quick/lab table | cut -c1-74
for salt in 1 2; do
  grep best "$out/try$salt.txt" | head -1
  grep "^finished" "$out/try$salt.txt"
  grep -E "^ +[a-z]+ (close|middle|far) " "$out/try$salt.txt" | cut -c1-36 | paste - - - -
  grep "loses to" "$out/try$salt.txt" | head -"${2:-3}"
done
grep -E "^each ship|^fights last|^first cause|^beaten" "$out/try1.txt" | cut -c1-430
