#!/bin/sh
# ANGLE for the Mac game (OpenGL ES on Metal): the latest successful build from CI (.github/workflows/angle.yml),
# downloaded into ports/build/angle/ (libEGL.dylib, libGLESv2.dylib, commit.txt, its licence). Nothing is
# installed: ports/desktop/native.sh puts them inside the app.
set -e
cd "$(dirname "$0")/../.."
# (main's builds only: a branch's trial ANGLE never ends up in the app)
run=$(gh run list --workflow angle.yml --branch main --status success --limit 1 --json databaseId --jq '.[0].databaseId')
if [ -z "$run" ]; then
  echo "angle: no successful ANGLE build in CI yet (run the ANGLE workflow); the Mac game uses OpenGL" >&2
  exit 1
fi
dir=ports/build/angle
if [ -f "$dir/run.txt" ] && [ "$(cat "$dir/run.txt")" = "$run" ]; then
  echo "angle: up to date (CI run $run, ANGLE $(cut -c1-10 "$dir/commit.txt"))"
  exit 0
fi
mkdir -p "$dir.part"
gh run download "$run" --name angle-macos-arm64 --dir "$dir.part"
mkdir -p "$dir"
cp "$dir.part"/* "$dir"/
echo "$run" > "$dir/run.txt"
echo "angle: CI run $run, ANGLE $(cut -c1-10 "$dir/commit.txt")"
