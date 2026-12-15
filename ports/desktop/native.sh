#!/bin/sh
# Build the native desktop game on the machine it runs on (macOS, Windows under Git Bash, Linux), with the
# platform's own compiler and CMake: nothing installed (SDL2 is built from source and linked in).
#   ports/desktop/native.sh           ports/desktop/out/package/      (Ardudwy.app, or Ardudwy/ elsewhere)
#   ports/desktop/native.sh --gles    ports/desktop/out/package-gles/ (OpenGL ES 3.0, for ANGLE)
# The world isn't included: ports/desktop/package.sh adds it (or copy ports/build/world/ in by hand).
set -e
cd "$(dirname "$0")/../.."
name=package
gl=ON
if [ "$1" = "--gles" ]; then name=package-gles; gl=OFF; fi
# macOS with ANGLE fetched (ports/desktop/angle.sh: Firefox's, prebuilt): OpenGL ES on Metal, ANGLE inside the
# app (faster than Apple's OpenGL: docs/desktop-bench.md); without it, OpenGL 4.1
angle=""
if [ "$(uname -s)" = Darwin ] && [ -f ports/build/angle/libEGL.dylib ] && [ -f ports/build/angle/libGLESv2.dylib ]; then
  angle=yes
  gl=OFF
fi
build="ports/desktop/out/native-$name"
out="ports/desktop/out/$name"
# the rules (the logic bundle) and the sound effects, from the shared TypeScript
npx vite build --config ports/core/js/vite.config.ts > /dev/null
node ports/core/js/sounds.ts ports/build/sounds/ > /dev/null
gen=""
if command -v ninja > /dev/null 2>&1; then gen="-G Ninja"; fi
# shellcheck disable=SC2086
cmake -S ports -B "$build" $gen -DCMAKE_BUILD_TYPE=Release -DARDUDWY_DESKTOP_GL=$gl -Wno-dev > /dev/null
cmake --build "$build" --config Release
# (installed over what's there: the game's files are replaced in place)
cmake --install "$build" --config Release --component game --prefix "$out" > /dev/null
# (built without ANGLE: none left in the app from an earlier build)
if [ -z "$angle" ] && [ -d "$out/Ardudwy.app/Contents/Frameworks" ]; then
  rm -f "$out/Ardudwy.app/Contents/Frameworks/"*.dylib
fi
if [ -n "$angle" ] && [ -d "$out/Ardudwy.app" ]; then
  mkdir -p "$out/Ardudwy.app/Contents/Frameworks"
  cp ports/build/angle/libEGL.dylib ports/build/angle/libGLESv2.dylib ports/build/angle/libmozglue.dylib "$out/Ardudwy.app/Contents/Frameworks/"
  mkdir -p "$out/Ardudwy.app/Contents/Resources/licences"
  cp ports/desktop/licences/*.txt "$out/Ardudwy.app/Contents/Resources/licences/"
  echo "with ANGLE ($(cat ports/build/angle/version.txt 2>/dev/null))"
fi
# macOS: sign it ad hoc (Apple Silicon won't run an unsigned program at all)
if [ -d "$out/Ardudwy.app" ]; then codesign --force --deep -s - "$out/Ardudwy.app"; fi
echo "built: $out"
