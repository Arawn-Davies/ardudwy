#!/bin/sh
# Bake the web game's world for the native ports (ports/core/js/bake.ts) into ports/build/world/:
# again only when public/world/ has changed since the last bake (or with --force).
set -e
cd "$(dirname "$0")/.."
OUT=ports/build/world/
if [ ! -f public/world/manifest.json ]; then
  echo "bake: no world in public/world (run the pipeline first); skipping"
  exit 0
fi
if [ "$1" != "--force" ] && [ -f "$OUT/pack.json" ] && [ -z "$(find public/world ports/core/js/bake.ts src/world -newer "$OUT/pack.json" -print -quit)" ]; then
  echo "bake: up to date"
  exit 0
fi
npx vite build --config ports/core/js/bake.config.ts >/dev/null
node --max-old-space-size=6144 ports/build/bake.mjs public/ "$OUT"
