#!/usr/bin/env bash
# ssh blackbox "ssh sequoia 'bash -s -- [minutes]'" < apps/api/scripts/world-watch.sh
# Opening day at a glance, over the last `minutes` (default 15): homes held; claims, moves, give-ups and rides by result;
# pages that found no free home fitting their member's yard; `catching_up` answers; the work of keeping yards live; and
# Leaf's own health beside them (docs/opening-the-world.md says what each means and when to close the world again).
# Read-only: it asks the server's Prometheus (sequoia-monitor) and nothing else, and names no player.
set -u
w=${1:-15}
p=$(docker ps --format '{{.Names}}' | grep -i prometheus | head -1)
[ -n "$p" ] || { echo "no Prometheus container on this server"; exit 1; }

# Each series of a query as "labels value", one a line; "-" where the query has none.
q() {
  local out
  out=$(docker exec "$p" wget -qO- --post-data="query=$1" "http://localhost:9090/api/v1/query" 2>/dev/null |
    grep -o '"metric":{[^}]*},"value":\[[^]]*\]' |
    sed -E 's/"metric":\{([^}]*)\},"value":\[[^,]*,"([^"]*)"\]/\1 \2/; s/"([a-z_]+)":"([^"]*)"/\1=\2/g; s/,/ /g')
  if [ -z "$out" ]; then echo "  -"; else echo "$out" | awk '{ v = $NF; $NF = ""; printf "  %-40s %s\n", ($0 == "" ? "(all)" : $0), v }'; fi
}
r="[${w}m]"
# A counter's first count is not in increase() (it has no sample before it), so the world's counters are shown both ways:
# over the window, and in all since Leaf last started.

echo "Leaf's world, the last $w minutes, at $(date -u +%H:%M) UTC"
echo "homes held now:"
q 'leaf_world_homes'
echo "claims by result (held a first home, moved, again the same site, or the refusal):"
q "sum by (result) (round(increase(leaf_world_claims_total$r)))"
echo "  since Leaf started:"
q "sum by (result) (leaf_world_claims_total)"
echo "give-ups by result:"
q "sum by (result) (round(increase(leaf_world_give_ups_total$r)))"
echo "  since Leaf started:"
q "sum by (result) (leaf_world_give_ups_total)"
echo "rides sent by result:"
q "sum by (result) (round(increase(leaf_world_rides_total$r)))"
echo "  since Leaf started:"
q "sum by (result) (leaf_world_rides_total)"
echo "pages that found no free home fitting their member's yard:"
q "sum(round(increase(leaf_world_nowhere_total$r)))"
echo "  since Leaf started:"
q "sum(leaf_world_nowhere_total)"
echo "catching_up answers (202), by route:"
q "sum by (route) (round(increase(http_requests_total{service=\"sequoia-leaf\",status=\"202\"}$r)))"
echo "world routes answered 5xx, by route and status:"
q "sum by (route, status) (round(increase(http_requests_total{service=\"sequoia-leaf\",route=~\"/v1/game/world.*\",status=~\"5..\"}$r)))"
echo "keeping yards live: cores spent (the queue's wait left out), and keeps a second:"
q "sum(rate(leaf_play_job_seconds_sum{kind=\"keep\",phase!=\"queue\"}$r))"
q "sum(rate(leaf_play_job_seconds_count{kind=\"keep\",phase=\"simulation\"}$r))"
echo "longest overdue tend, seconds, by game:"
q 'max by (game) (leaf_play_overdue_seconds)'
echo "event loop delay p99 now, seconds; resident memory, MB:"
q 'max(leaf_event_loop_delay_p99_seconds)'
q 'max(process_resident_memory_bytes{service="sequoia-leaf"}) / 1e6'
echo "Leaf's alerts firing:"
q 'ALERTS{alertstate="firing",alertname=~"Leaf.*"}'
