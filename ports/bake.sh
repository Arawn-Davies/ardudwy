#!/bin/sh
# Bake the web game's world for the native ports (ports/core/js/bake.ts) into ports/build/world/:
# again only when the region's world (public/regions/<id>/), its pack (regions/<id>/), the bake's or the world's code or the captured scenery (ports/build/extras.json) has
# changed since the last bake (or with --force).
#   ports/bake.sh [--force] [--switch]
# --switch bakes the Switch's pack into ports/build/world-switch/: the ground beyond the towns at half the detail
# (ports/core/js/switchTerrain.ts).
set -e
cd "$(dirname "$0")/.."
FORCE=
TARGET=desktop
OUT=ports/build/world/
for a in "$@"; do
  case "$a" in
    --force) FORCE=1 ;;
    --switch) TARGET=switch; OUT=ports/build/world-switch/ ;;
  esac
done
# the region baked: the game's default (the native ports play one region; its world is public/regions/<id>/, and
# its pack is in the logic the bake runs)
WORLD=public/regions/gogledd-cymru
if [ ! -f "$WORLD/manifest.json" ]; then
  echo "bake: no world in $WORLD (run the pipeline first); skipping"
  exit 0
fi
if [ -z "$FORCE" ] && [ -f "$OUT/pack.json" ] && [ -z "$(find "$WORLD" ports/core/js/bake.ts ports/core/js/switchTerrain.ts src/world src/region src/shared/look.ts regions ports/build/extras.json -newer "$OUT/pack.json" -print -quit 2>/dev/null)" ]; then
  echo "bake: up to date"
  exit 0
fi
npx vite build --config ports/core/js/bake.config.ts >/dev/null
node --max-old-space-size=6144 ports/build/bake.mjs public/ "$OUT" ports/build/extras.json "$TARGET"
