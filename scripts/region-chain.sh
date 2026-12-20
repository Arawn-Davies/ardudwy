#!/bin/sh
# A region's world made from scratch to the end, each step run till it succeeds (scripts/until-done.sh): waits for
# its pack (new-region, run by whoever started it), then refresh-osm, refresh-places, fetch and build (which ends
# with its sectors and their budgets).
#   scripts/region-chain.sh REGION LOG
set -u
cd "$(dirname "$0")/.."
region=$1; log=$2
echo "== $(date '+%Y-%m-%d %H:%M:%S') waiting for regions/$region/sources.toml" >> "$log"
while [ ! -f "regions/$region/sources.toml" ]; do sleep 60; done
for step in refresh-osm refresh-places fetch build; do
  echo "== $(date '+%Y-%m-%d %H:%M:%S') $step" >> "$log"
  scripts/until-done.sh "$log" -- docker compose run --rm pipeline python -m ardudwy_pipeline --region "$region" "$step" || { echo "== $step gave up" >> "$log"; exit 1; }
done
echo "== $(date '+%Y-%m-%d %H:%M:%S') all done" >> "$log"
