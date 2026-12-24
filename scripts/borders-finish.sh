#!/bin/sh
# The Marches after its squares and roads are in (borders-start.sh, refresh-osm): the ground, the place names and the
# railway fetched, each asked for again until it comes, then the world built.
#   scripts/borders-finish.sh LOG
set -u
log=$1
for step in fetch refresh-places refresh-railway build; do
  echo "== $(date '+%Y-%m-%d %H:%M:%S') $step" >> "$log"
  scripts/until-done.sh "$log" -- docker compose run --rm -T pipeline python -m ardudwy_pipeline --region y-gororau "$step" || { echo "$step gave up" | tee -a "$log"; exit 1; }
done
echo "== $(date '+%Y-%m-%d %H:%M:%S') the Marches are built" | tee -a "$log"
