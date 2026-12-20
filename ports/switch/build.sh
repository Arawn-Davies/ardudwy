#!/bin/sh
# Build the Switch port (ports/switch/out/ardudwy.nro, and ardudwy.elf: its symbols, for debug.sh) with devkitPro's toolchain in Docker.
set -e
cd "$(dirname "$0")/../.."
ports/bake.sh --switch  # (the Switch's pack: ports/build/world-switch/, the ground beyond the towns at half the detail)
npx vite build --config ports/core/js/vite.config.ts >/dev/null
node ports/core/js/sounds.ts ports/switch/out/romfs/sounds/ >/dev/null  # the sound effects, from the shared synth
mkdir -p ports/switch/out/romfs && cp ports/build/logic.js ports/switch/out/romfs/logic.js && cp public/logo.png ports/switch/out/romfs/logo.png && cp ports/core/assets/DejaVuSans-Bold.ttf ports/switch/out/romfs/
# (BuildKit asks the keychain for registry credentials even for a public image, which a session that can't unlock
# it can't give: the classic builder, then, which uses the image as it is)
docker build -q -t ardudwy-switch ports/switch >/dev/null 2>&1 || DOCKER_BUILDKIT=0 docker build -q -t ardudwy-switch ports/switch >/dev/null
# the .nro is repacked every time: CMake doesn't see the romfs (the logic bundle) as an input, so a
# change to the shared code alone would otherwise leave the old bundle inside
rm -f ports/switch/out/cmake/ardudwy.nro
docker run --rm -v "$PWD":/work -w /work ardudwy-switch sh -c \
  "cmake -S ports -B ports/switch/out/cmake -DCMAKE_TOOLCHAIN_FILE=/opt/devkitpro/cmake/Switch.cmake -DROMFS_DIR=/work/ports/switch/out/romfs -DCMAKE_BUILD_TYPE=RelWithDebInfo >/dev/null && cmake --build ports/switch/out/cmake --target ardudwy_nro -j4 2>&1 | grep -E 'error|Linking|Built target|nro' ; cp ports/switch/out/cmake/ardudwy.nro ports/switch/out/ardudwy.nro && cp ports/switch/out/cmake/ardudwy.elf ports/switch/out/ardudwy.elf"
ls -la ports/switch/out/ardudwy.nro
