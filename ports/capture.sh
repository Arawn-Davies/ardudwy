#!/bin/sh
# Capture the static things the web game's main.ts adds beside the world (railway, platforms, street
# lamps, doorstep clutter, bus stops, signs) from a development build in headless Chrome, into
# ports/build/extras.json for the bake (ports/bake.sh). Needs Google Chrome; run it when those change, with
# no other Vite dev server running (two share one dependency cache and keep reloading each other's pages).
set -e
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
node ports/core/js/chrome.mjs "$CHROME" "$PROFILE" "http://127.0.0.1:$PORT/?plain" ports/build/warm.js >/dev/null
node ports/core/js/chrome.mjs "$CHROME" "$PROFILE" "http://127.0.0.1:$PORT/?plain" ports/core/js/capture.js > ports/build/extras.json.part
case "$(head -c 1 ports/build/extras.json.part)" in
  "[") mv ports/build/extras.json.part ports/build/extras.json; echo "capture: $(wc -c < ports/build/extras.json) bytes" ;;
  *) echo "capture failed: $(head -c 400 ports/build/extras.json.part)"; exit 1 ;;
esac
