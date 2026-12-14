#!/bin/sh
# Double-click to time Ardudwy at its ten reference views (about 2.5 minutes; leave it be while it runs).
# Writes bench.csv beside this file, at the web game's render size (1920x1080) and then at the screen's own.
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/Ardudwy.app/Contents/MacOS/Ardudwy"
"$app" --bench --out "$here/bench.csv" && "$app" --bench --retina --out "$here/bench-retina.csv"
open "$here/bench.csv"
