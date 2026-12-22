#!/usr/bin/env bash
set -euo pipefail
out=$1
size=$2
shift 2
magick "$@" -resize "$size" -bordercolor white -border 6 +append "$out"
