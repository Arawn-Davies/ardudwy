#!/bin/sh
# Turns what Atmosphère's GDB stub printed into the next GDB command (devkitPro's GDB has no Python):
#   debug-next.sh attach  LOG OUT   "Send `attach 0x..` to attach." -> attach 0x..
#   debug-next.sh symbols LOG OUT   the module list of `monitor get info` -> add-symbol-file at the game's base
# If it can't tell, OUT echoes what the stub said and how to finish by hand.
mode=$1 log=$2 out=$3 elf=${ARDUDWY_ELF:-ports/switch/out/ardudwy.elf}
case $mode in
  attach)
    pid=$(sed -n 's/.*attach \(0x[0-9a-fA-F]*\).*/\1/p' "$log" | sed -n 1p)
    if [ -n "$pid" ]; then echo "attach $pid" > "$out"
    else echo 'echo No process id in the stub reply above: type `attach <id>` then `ardudwy-symbols`.\n' > "$out"; fi ;;
  symbols)
    mods=$(sed -n 's/.*\(0x[0-9a-fA-F]\{6,\}\)[ ]*-[ ]*0x[0-9a-fA-F]\{6,\}[ ]\{1,\}\([^ ]*\).*/\1 \2/p' "$log")
    base=$(echo "$mods" | sed -n '/[Aa]rdudwy/{s/ .*//;p;}' | sed -n '$p')
    [ -n "$base" ] || base=$(echo "$mods" | sed '/[Hh]bl/d' | sed -n '$s/ .*//p')
    if [ -n "$base" ]; then printf 'echo The game is at %s\\n\nadd-symbol-file %s -o %s\n' "$base" "$elf" "$base" > "$out"
    else printf 'echo Could not tell which module is the game: add-symbol-file %s -o <its base>, base from `monitor get info`.\\n\n' "$elf" > "$out"; fi ;;
esac
