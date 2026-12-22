#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
site=$HOME/.cache/sr-tmp/space-ships/site
tools/build.sh
mkdir -p "$site"
cp -r web/dist/assets "$site/"
cp web/dist/index.html "$site/index.html"
if ! systemctl --user is-active -q space-ships.service; then
  systemctl --user stop shipyard-range.service 2>/dev/null || true
  systemd-run --user --unit=space-ships --description="Space age ship trials" -p MemoryMax=128M -p Restart=always \
    /usr/bin/python3 -m http.server 4400 --bind 127.0.0.1 --directory "$site"
fi
sleep 0.5
curl -fsS -o /dev/null -w "%{http_code} %{url}\n" http://127.0.0.1:4400/
