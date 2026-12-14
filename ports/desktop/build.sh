#!/bin/sh
# Build the Linux desktop port in Docker; with `shot X Z OUT.png [lang]`, render a frame there to a PNG.
#   ports/desktop/build.sh                 build ports/desktop/out/ardudwy
#   ports/desktop/build.sh shot 109 140 ports/desktop/out/harlech.png
set -e
cd "$(dirname "$0")/../.."
ports/bake.sh
npx vite build --config ports/core/js/vite.config.ts >/dev/null
node ports/core/js/sounds.ts ports/build/sounds/ >/dev/null  # the sound effects, from the shared synth
docker build -q -t ardudwy-desktop ports/desktop >/dev/null
docker run --rm -v "$PWD":/work ardudwy-desktop sh -c \
  "cmake -S ports -B ports/desktop/out/cmake -DCMAKE_BUILD_TYPE=Release >/dev/null && cmake --build ports/desktop/out/cmake --target ardudwy -j4 2>&1 | grep -E 'error|warning: unused|Linking|Built target ardudwy' ; cp ports/desktop/out/cmake/ardudwy ports/desktop/out/ardudwy"
if [ "$1" = "shot" ]; then
  docker run --rm -v "$PWD":/work ${MESA_GL_VERSION_OVERRIDE:+-e MESA_GL_VERSION_OVERRIDE=$MESA_GL_VERSION_OVERRIDE} ${MESA_GLSL_VERSION_OVERRIDE:+-e MESA_GLSL_VERSION_OVERRIDE=$MESA_GLSL_VERSION_OVERRIDE} -e SDL_AUDIODRIVER=dummy -e LIBGL_ALWAYS_SOFTWARE=1 ardudwy-desktop sh -c \
    "xvfb-run -s '-screen 0 1280x720x24' ports/desktop/out/ardudwy --at $2 $3 ${TIME:+--time $TIME} --splash-shot /tmp/splash.ppm --shot /tmp/shot.ppm --frames ${FRAMES:-240} --lang ${5:-en} ${PRESS:+--press $PRESS} ${SAVE:+--save $SAVE} ${CMD:+--command '$CMD'} ${CMD2:+--command '$CMD2'} ${YAW:+--yaw $YAW} && pnmtopng /tmp/shot.ppm > $4 && pnmtopng /tmp/splash.ppm > ${4%.png}-splash.png"
fi
