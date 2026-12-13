#!/bin/sh
# Debug the game live on a Switch, through Atmosphère's GDB stub, with devkitPro's GDB in Docker.
#
#   ports/switch/debug.sh <switch-ip>
#
# Then start the game on the Switch: GDB attaches, loads the symbols and runs it; a crash or a C++
# throw stops it, and `bt` shows where. Needs a build from build.sh (ports/switch/out/ardudwy.elf
# must be the one built with the .nro on the card) and the stub turned on (README.md).
set -e
cd "$(dirname "$0")/../.."
[ -n "$1" ] || { echo "usage: $0 <switch-ip>"; exit 2; }
[ -f ports/switch/out/ardudwy.elf ] || { echo "no ports/switch/out/ardudwy.elf: run ports/switch/build.sh"; exit 1; }
docker build -q -t ardudwy-switch ports/switch >/dev/null
exec docker run --rm -it -v "$PWD":/work -w /work -e ARDUDWY_ELF=ports/switch/out/ardudwy.elf ardudwy-switch \
  /opt/devkitpro/devkitA64/bin/aarch64-none-elf-gdb -q \
    -x ports/switch/debug.gdb \
    -ex "target extended-remote $1:22225" \
    -ex "ardudwy-attach"
