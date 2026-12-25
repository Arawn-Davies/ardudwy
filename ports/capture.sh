#!/bin/sh
# Capture the static things the web game's main.ts adds beside the world (railway, platforms, street
# lamps, doorstep clutter, bus stops, signs) from a development build in headless Chrome, into
# ports/build/extras.json for the bake (ports/bake.sh). Needs Google Chrome; run it when those change, with
# no other Vite dev server running (two share one dependency cache and keep reloading each other's pages).
# --region ID: that region's, by itself (?region=ID&alone), into ports/build/extras-ID.json, as ports/bake.sh --region ID reads.
set -e
REGION=
if [ "$1" = "--region" ]; then REGION=$2; shift 2; fi
OUT=ports/build/extras.json
QUERY="?plain"
[ -n "$REGION" ] && OUT=ports/build/extras-$REGION.json && QUERY="?plain&region=$REGION&alone"
cd "$(dirname "$0")/.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PORT=5199
PROFILE="$PWD/ports/build/chrome-profile"  # kept: the game's saved settings make later runs start at once
mkdir -p "$PROFILE"
npx vite --port $PORT --strictPort --host 127.0.0.1 >/dev/null 2>&1 &
VITE=$!
trap 'kill $VITE 2>/dev/null' EXIT
sleep 3
mkdir -p ports/build
# a first visit, so Vite has optimised its dependencies (which reloads the page) before the real one
echo '(async () => { await new Promise((r) => setTimeout(r, 25000)); return "warm"; })()' > ports/build/warm.js
node ports/core/js/chrome.mjs "$CHROME" "$PROFILE" "http://127.0.0.1:$PORT/$QUERY" ports/build/warm.js >/dev/null
node ports/core/js/chrome.mjs "$CHROME" "$PROFILE" "http://127.0.0.1:$PORT/$QUERY" ports/core/js/capture.js > "$OUT.part"
case "$(head -c 1 "$OUT.part")" in
  "[") mv "$OUT.part" "$OUT"; echo "capture: $OUT, $(wc -c < "$OUT") bytes" ;;
  *) echo "capture failed: $(head -c 400 "$OUT.part")"; exit 1 ;;
esac
