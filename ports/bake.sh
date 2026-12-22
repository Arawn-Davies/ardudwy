#!/bin/sh
# Bake the web game's world for the native ports (ports/core/js/bake.ts) into ports/build/world/:
# again only when the region's world (public/regions/<id>/), its pack (regions/<id>/), the bake's or the world's code or the captured scenery (ports/build/extras.json) has
# changed since the last bake (or with --force).
#   ports/bake.sh [--force] [--switch] [--region ID]
# --switch bakes the Switch's pack into ports/build/world-switch/: the ground beyond the towns at half the detail
# (ports/core/js/switchTerrain.ts). --region bakes another region than the default (its pack regions/ID/, its world
# public/regions/ID/) into ports/build/world-ID/ (with --switch, world-switch-ID/).
set -e
cd "$(dirname "$0")/.."
FORCE=
TARGET=desktop
REGION=
next=
for a in "$@"; do
  if [ "$next" = region ]; then REGION=$a; next=; continue; fi
  case "$a" in
    --force) FORCE=1 ;;
    --switch) TARGET=switch ;;
    --region) next=region ;;
  esac
done
OUT=ports/build/world
[ "$TARGET" = switch ] && OUT=ports/build/world-switch
[ -n "$REGION" ] && OUT="$OUT-$REGION"
OUT="$OUT/"
# the region baked: the game's default (the native ports play one region; its world is public/regions/<id>/, and
# its pack is in the logic the bake runs)
WORLD=public/regions/${REGION:-gogledd-cymru}
if [ ! -f "$WORLD/manifest.json" ]; then
  echo "bake: no world in $WORLD (run the pipeline first); skipping"
  exit 0
fi
if [ -z "$FORCE" ] && [ -f "$OUT/pack.json" ] && [ -z "$(find "$WORLD" ports/core/js/bake.ts ports/core/js/switchTerrain.ts src/world src/region src/shared/look.ts regions ports/build/extras.json -newer "$OUT/pack.json" -print -quit 2>/dev/null)" ]; then
  echo "bake: up to date"
  exit 0
fi
npx vite build --config ports/core/js/bake.config.ts >/dev/null
# the meshes are deflated on libuv's threads (bake.ts, put): eight, not its four
export UV_THREADPOOL_SIZE=${UV_THREADPOOL_SIZE:-8}
# (another region's own scenery isn't captured yet: none, rather than Ardudwy's railway and lamps in it)
EXTRAS=ports/build/extras.json
[ -n "$REGION" ] && EXTRAS=ports/build/extras-$REGION.json
# (a county held whole: Leicestershire, with its far forms, ran out at 6 GB; ARDUDWY_BAKE_HEAP picks another, in MB)
# ARDUDWY_BAKE_SHARDS=n: n processes, a band of the map's tile rows each, the first joining the others' on
# (ports/core/js/bakeShards.ts): a county's 139,000 tiles one after another was hours on one core
SHARDS=${ARDUDWY_BAKE_SHARDS:-1}
if [ "$SHARDS" -le 1 ]; then
  ARDUDWY_REGION=$REGION node --max-old-space-size=${ARDUDWY_BAKE_HEAP:-12288} ports/build/bake.mjs public/ "$OUT" "$EXTRAS" "$TARGET"
  exit 0
fi
mkdir -p "$OUT"
# (a shard's files from an earlier bake: never taken for this one's)
for f in "$OUT"shard-* "$OUT"pack.s*.bin; do [ -e "$f" ] && rm -f -- "$f"; done
pids=
k=1
while [ "$k" -lt "$SHARDS" ]; do
  ARDUDWY_BAKE_SHARD=$k/$SHARDS ARDUDWY_REGION=$REGION node --max-old-space-size=${ARDUDWY_BAKE_HEAP:-12288} ports/build/bake.mjs public/ "$OUT" "$EXTRAS" "$TARGET" > "${OUT%/}.shard-$k.log" 2>&1 &
  pids="$pids $!"
  k=$((k + 1))
done
ARDUDWY_BAKE_SHARD=0/$SHARDS ARDUDWY_REGION=$REGION node --max-old-space-size=${ARDUDWY_BAKE_HEAP:-12288} ports/build/bake.mjs public/ "$OUT" "$EXTRAS" "$TARGET" &
first=$!
for p in $pids; do
  if ! wait "$p"; then
    echo "bake: a shard failed (its log: ${OUT%/}.shard-*.log); stopping"
    kill "$first" $pids 2>/dev/null || true
    exit 1
  fi
done
wait "$first"
