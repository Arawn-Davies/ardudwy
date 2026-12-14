#!/bin/sh
# Where the game on the Switch is spending its time, without stopping it for long: attach through
# Atmosphère's GDB stub, take every thread's stack, detach; N times (a poor man's profiler).
#
#   ports/switch/sample.sh <switch-ip> [N]
#
# The game must be running (as a title: its process is "Application") and the stub on (README.md).
set -e
cd "$(dirname "$0")/../.."
[ -n "$1" ] || { echo "usage: $0 <switch-ip> [samples]"; exit 2; }
HOST=$1 N=${2:-5}
GDB="docker run --rm -v $PWD:/work -w /work ardudwy-switch /opt/devkitpro/devkitA64/bin/aarch64-none-elf-gdb -q -batch"
mkdir -p ports/build
PID=$($GDB -ex "target extended-remote $HOST:22225" -ex "info os processes" 2>/dev/null | awk '$2 == "Application" { p = $1 } END { print p }')
[ -n "$PID" ] || { echo "the game isn't running as a title (no Application process)"; exit 1; }
BASE=$($GDB -ex "target extended-remote $HOST:22225" -ex "attach $PID" -ex "monitor get info" -ex "detach" 2>/dev/null | sed -n 's/^ *\(0x[0-9a-fA-F]*\) - 0x[0-9a-fA-F]* *ardudwy.*/\1/p' | head -1)
[ -n "$BASE" ] || { echo "couldn't find the game's module in process $PID"; exit 1; }
echo "process $PID, the game at $BASE"
for i in $(seq 1 "$N"); do
  echo "--- sample $i"
  $GDB -ex "set pagination off" -ex "target extended-remote $HOST:22225" -ex "attach $PID" \
       -ex "add-symbol-file ports/switch/out/ardudwy.elf -o $BASE" -ex "thread apply all bt 30" -ex "detach" 2>/dev/null |
    grep -E "^#[0-9]+ " | grep -v "JS_CallInternal\|quickjs.c\|libnx" | sed 's/ (this=[^)]*)//; s/ at \/work\// /' | head -8
done
