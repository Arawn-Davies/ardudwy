#!/bin/sh
# Double-click to time Ardudwy at its ten reference views (about 5 minutes; leave it be while it runs).
# Writes bench.csv beside this file at the web game's render size (1920x1080), and bench-retina.csv at the
# screen's own sharpness, then opens the first. If the bench fails, it says so and opens nothing.
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/Ardudwy.app/Contents/MacOS/Ardudwy"
if "$app" --bench --out "$here/bench.csv" && "$app" --bench --retina --out "$here/bench-retina.csv"; then
  open "$here/bench.csv"
else
  echo "The bench didn't finish (see above). Nothing was opened."
  exit 1
fi
