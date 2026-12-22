#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tools/lab.sh "${1:-12}" > /tmp/space-try.txt
awk 'NR<=7' /tmp/space-try.txt
grep best /tmp/space-try.txt | head -1
grep -E "^ +[a-z]+ (close|middle|far) " /tmp/space-try.txt | cut -c1-36 | paste - - -
tail -5 /tmp/space-try.txt | cut -c1-420
