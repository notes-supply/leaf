#!/usr/bin/env bash
# Read thasus metrics in Apollo's Mimir, including pods replaced during the window.
set -euo pipefail
minutes=${1:-15}
[[ $# -le 1 && $minutes =~ ^[1-9][0-9]{0,2}$ ]] || { echo "usage: $0 [minutes, 1-999]" >&2; exit 2; }
source='cluster="thasus",job="leaf"'
window="[${minutes}m]"
query=
# One time and one trip to Mimir for the whole report. Preserve a row's name through aggregation.
row() {
  query+="${query:+ or }label_replace(($2), \"reading\", \"$1\", \"\", \"\")"
}
row scrape "max(up{$source})"
row homes "max(leaf_world_homes{$source})"
row regions "max(leaf_world_regions{$source})"
for name in claims give_ups rides outpost_takes nowhere growth_failed; do
  counter="leaf_world_${name}_total{$source}"
  row "$name" "round(sum by (result) (increase($counter$window)))"
  # A first event before the first scrape is invisible to increase().
  row "${name}_since_start" "sum by (result) ($counter)"
done
row catching_up "round(sum by (route) (increase(http_requests_total{$source,status=\"202\"}$window)))"
row world_errors "round(sum by (route,status) (increase(http_requests_total{$source,route=~\"/v1/game/world.*\",status=~\"5..\"}$window)))"
row cores "sum by (kind) (rate(leaf_play_job_seconds_sum{$source,kind=~\"keep|tend\",phase!=\"queue\"}$window))"
row simulations_per_second "sum by (kind) (rate(leaf_play_job_seconds_count{$source,kind=~\"keep|tend\",phase=\"simulation\"}$window))"
row overdue_seconds "max by (game) (leaf_play_overdue_seconds{$source})"
row event_loop_p99_seconds "max(leaf_event_loop_delay_p99_seconds{$source})"
row rss_MiB "round(max(process_resident_memory_bytes{$source}) / 1048576)"
row current_MiB "round(max(leaf_container_memory_current_bytes{$source}) / 1048576)"
row limit_MiB "round(max(leaf_container_memory_limit_bytes{$source}) / 1048576)"
row boot_peak_MiB "round(max by (pod) (max_over_time(leaf_container_memory_peak_bytes{$source}$window)) / 1048576)"
row alerts 'count by (alertname) (ALERTS{cluster="thasus",alertstate="firing",alertname=~"Leaf.*"})'

path=/api/v1/namespaces/monitoring/services/http:mimir:9009/proxy/prometheus/api/v1/query
echo "Leaf on thasus, $minutes min to $(date -u +%H:%M) UTC. Only sampled series are shown."
kubectl --context apollo --request-timeout=20s get --raw "$path?query=$(jq -rn --arg q "$query" '$q|@uri')" |
  jq -er '
    if .status != "success" or (.warnings | length) > 0 then error("Incomplete metrics query") else .data.result end
    | if any(.[]; .metric.reading == "scrape" and .value[1] == "1") then . else error("No healthy Leaf scrape") end
    | sort_by(.metric.reading, .metric.result, .metric.pod)[]
    | [.metric.reading, (.metric | .result, .kind, .game, .route, .status, .pod, .alertname), .value[1]]
    | map(select(. != null)) | @tsv'
