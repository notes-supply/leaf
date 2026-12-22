#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node tools/fence.mjs
tools/build.sh
cargo build --profile quick -p lab 2>&1 | grep -E '^(error|warning)' -A9 || true
cargo test --profile quick -p rules 2>&1 | grep -E "test result: .* [1-9][0-9]* passed|FAILED|panicked" &
node tools/same.mjs &
wait -n
wait -n
