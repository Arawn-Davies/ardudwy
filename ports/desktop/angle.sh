#!/bin/sh
# ANGLE for the Mac game (OpenGL ES on Metal), prebuilt: Mozilla's, as a pinned Firefox release ships it (libEGL.dylib,
# libGLESv2.dylib, and libmozglue.dylib, which they link against), into ports/build/angle/. Nothing is installed
# or built: ports/desktop/native.sh puts them inside the app with their licences (ports/desktop/licences/:
# ANGLE's BSD, and the MPL 2.0 for Mozilla's glue). Downloads one disk image from Mozilla's
# release archive (about 160 MB), checked against the SHA-256 Mozilla publishes.
#   ports/desktop/angle.sh
# (Firefox's ESR builds leave ANGLE out, as Electron's now build it into their framework: the release has it.)
# To move to a newer Firefox: change VERSION and SHA256 (from that release's SHA256SUMS, "mac/en-GB/Firefox
# VERSION.dmg").
set -e
VERSION=162.0
SHA256=0f1180e445edec3046c68f5424f08ca8bc0295b513b055df118776aad9f95554
DMG="Firefox $VERSION.dmg"
URL="https://archive.mozilla.org/pub/firefox/releases/$VERSION/mac/en-GB/Firefox%20$VERSION.dmg"
cd "$(dirname "$0")/../.."
dir=ports/build/angle
if [ -f "$dir/version.txt" ] && [ "$(cat "$dir/version.txt")" = "firefox-$VERSION" ] && [ -f "$dir/libEGL.dylib" ] && [ -f "$dir/libGLESv2.dylib" ]; then
  echo "angle: up to date (Firefox $VERSION)"
  exit 0
fi
work=ports/build/angle-download
mkdir -p "$work"
if [ ! -f "$work/$DMG" ] || [ "$(shasum -a 256 "$work/$DMG" | cut -d' ' -f1)" != "$SHA256" ]; then
  curl -fsSL --proto =https -o "$work/$DMG.part" "$URL"
  mv -f "$work/$DMG.part" "$work/$DMG"
fi
got=$(shasum -a 256 "$work/$DMG" | cut -d' ' -f1)
if [ "$got" != "$SHA256" ]; then
  echo "angle: $DMG's SHA-256 is $got, not the $SHA256 Mozilla published: not used" >&2
  exit 1
fi
# (the disk image mounted read-only, out of sight, just long enough to copy the libraries out)
mnt=$(mktemp -d "${TMPDIR:-/tmp}/ardudwy-angle.XXXXXX")
hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$mnt" "$work/$DMG" > /dev/null 2>&1
trap 'hdiutil detach "$mnt" -quiet 2> /dev/null; rmdir "$mnt" 2> /dev/null' EXIT
mkdir -p "$dir"
for lib in libEGL.dylib libGLESv2.dylib libmozglue.dylib; do
  cp -f "$mnt/Firefox.app/Contents/MacOS/$lib" "$dir/$lib"
  chmod u+w "$dir/$lib"
done
echo "firefox-$VERSION" > "$dir/version.txt"
echo "angle: Firefox $VERSION's ANGLE in $dir"
