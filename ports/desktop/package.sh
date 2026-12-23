#!/bin/sh
# Package the native desktop game with its world, for the platform this runs on, and put the zip in
# SHARE_DIR (the latest only: it replaces the last one).
#   ports/desktop/package.sh SHARE_DIR
# Builds the game here (ports/desktop/native.sh), captures the scenery afresh (ports/capture.sh: needs Google
# Chrome, and no other Vite dev server of this project running), bakes the world if it's changed, puts
# the world inside (macOS: Annwn.app/Contents/Resources/world; elsewhere Annwn/world), and zips it as
# Annwn-<platform>.zip. The share's path is given each time, never written into the repo.
set -e
share="$1"
if [ -z "$share" ] || [ ! -d "$share" ]; then
  echo "usage: ports/desktop/package.sh SHARE_DIR   (an existing directory to put the zip in)" >&2
  exit 2
fi
share="$(cd "$share" && pwd -P)"  # (as a full path, before moving to the repo: a relative one meant from here)
cd "$(dirname "$0")/../.."
case "$(uname -s)" in
  Darwin) platform=macos ;;
  MINGW* | MSYS* | CYGWIN*) platform=windows ;;
  *) platform=linux ;;
esac
# the Mac game with ANGLE inside it (prebuilt, Firefox's: fetched once, checked, kept)
if [ "$platform" = macos ]; then ports/desktop/angle.sh; fi
ports/desktop/native.sh
# the scenery main.ts builds (platforms, signs, shelters, lamps), captured afresh every time: a stale capture
# drew last week's platforms over this week's solid ones (you stood waist deep in a slab that wasn't there)
ports/capture.sh
ports/bake.sh
pkg=ports/desktop/out/package
if [ -d "$pkg/Annwn.app" ]; then data="$pkg/Annwn.app/Contents/Resources"; else data="$pkg/Annwn"; fi
# the world, mirrored in (not linked: the zip carries it): exactly the baked one, so a file a re-bake dropped
# doesn't ride along; then the Mac app signed again, as its contents changed
if command -v rsync > /dev/null 2>&1; then
  rsync -a --delete ports/build/world/ "$data/world/"
elif command -v robocopy > /dev/null 2>&1; then
  robocopy "$(cygpath -w ports/build/world 2>/dev/null || echo ports/build/world)" "$(cygpath -w "$data/world" 2>/dev/null || echo "$data/world")" //MIR //NJH //NJS //NFL //NDL > /dev/null || [ $? -lt 8 ]
else
  cmake -E copy_directory ports/build/world "$data/world"  # (nothing to mirror with: copied over what's there)
fi
if [ -d "$pkg/Annwn.app" ]; then codesign --force --deep -s - "$pkg/Annwn.app"; fi
zip="Annwn-$platform.zip"
out="ports/desktop/out/$zip"
# written fresh under its own name, then moved into place (zip -y keeps the bundle's links; no macOS metadata)
fresh="ports/desktop/out/.$zip.$$"
(cd "$pkg" && COPYFILE_DISABLE=1 zip -qry "../$(basename "$fresh")" . -x 'Ardudwy.app/*' -x 'Ardudwy/*' -x '*.DS_Store' -x '._*')
mv -f "$fresh" "$out"
# onto the share: the latest only, no ._ files left there
if [ "$platform" = macos ]; then cp -X "$out" "$share/$zip"; else cp "$out" "$share/$zip"; fi
find "$share" -maxdepth 1 -name '._*' -delete
size=$(wc -c < "$share/$zip" | tr -d ' ')
sum=$(shasum -a 256 "$share/$zip" 2>/dev/null || sha256sum "$share/$zip")
echo "packaged: $share/$zip ($size bytes, sha256 $(echo "$sum" | cut -c1-12))"
