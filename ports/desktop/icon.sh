#!/bin/sh
# Generate the macOS icon only when the shared logo changes.
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
icons="$dir/Annwn.iconset"
mkdir "$icons"
for size in 16 32 128 256 512; do
  double=$((size * 2))
  sips -z "$size" "$size" "$1" --out "$icons/icon_${size}x${size}.png" >/dev/null
  sips -z "$double" "$double" "$1" --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$2"
