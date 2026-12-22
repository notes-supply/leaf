#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
cargo build --release --target wasm32-unknown-unknown -p rules 2>&1 | grep -E '^(error|warning)' -A9 || true
cp target/wasm32-unknown-unknown/release/rules.wasm web/src/rules.wasm
cd web
npx tsc --noEmit
npx vite build 2>&1 | grep -iE "error|built"
