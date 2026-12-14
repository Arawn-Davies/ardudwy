# GDB commands for debugging the game on a Switch through Atmosphère's GDB stub (debug.sh, README.md).
#   ardudwy-attach   wait for the next homebrew to start, attach to it, load the game's symbols where it
#                    was loaded, stop on any C++ throw, and let it run
#   ardudwy-symbols  load the symbols again (after attaching by hand)
set pagination off
set confirm off

define ardudwy-symbols
  set logging file /tmp/ardudwy-info.txt
  set logging overwrite on
  set logging enabled on
  monitor get info
  set logging enabled off
  shell ports/switch/debug-next.sh symbols /tmp/ardudwy-info.txt /tmp/ardudwy-symbols.gdb
  source /tmp/ardudwy-symbols.gdb
end

define ardudwy-attach
  echo Waiting: start Ardudwy on the Switch now (from your forwarder, or hold R over a game).\n
  set logging file /tmp/ardudwy-wait.txt
  set logging overwrite on
  set logging enabled on
  monitor wait homebrew
  set logging enabled off
  shell ports/switch/debug-next.sh attach /tmp/ardudwy-wait.txt /tmp/ardudwy-attach.gdb
  source /tmp/ardudwy-attach.gdb
  ardudwy-symbols
  catch throw
  echo Attached. Running: a crash or a C++ throw stops it here; then bt shows where.\n
  continue
end
