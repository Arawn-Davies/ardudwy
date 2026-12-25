#!/bin/sh
# Y Gororau (the Marches): Powys and Shropshire's squares that Gogledd Cymru hasn't, and the strip east of
# Shrewsbury that joins it to Leicestershire (docs/superpowers/specs/2026-12-24-one-map-design.md). Defines the pack a
# 10 km square at a time, each step run till it succeeds; done squares are kept, so it can be stopped and run again.
#   scripts/borders-start.sh LOG
set -u
cd "$(dirname "$0")/.."
log=$1; id=y-gororau; pack=regions/$id
run() { scripts/until-done.sh "$log" -- docker compose run --rm pipeline python -m ardudwy_pipeline "$@"; }
[ -f "$pack/sources.toml" ] || run new-region $id --bounds 320000 300000 330000 310000 --origin 258100 331250 || exit 1
grep -q '^beside' "$pack/region.toml" || sed -i.bak 's/^tile_size = 256$/tile_size = 256\nbeside = ["gogledd-cymru"]/' "$pack/region.toml"
rm -f "$pack/region.toml.bak"
square() { grep -q "1m-$1\"" "$pack/sources.toml" || run add-area --region $id "$@" || exit 1; }
# Shrewsbury and the A5 first, then west to Welshpool and Newtown, then the rest
for n in 300 310 320; do square gb-340-$n 340000 ${n}000 350000 $((n + 10))000; square gb-350-$n 350000 ${n}000 359000 $((n + 10))000; done
for e in 330 310 300; do square gb-$e-300 ${e}000 300000 $((e + 10))000 310000; done
for e in 330 320 310 300; do for n in 310 320; do square gb-$e-$n ${e}000 ${n}000 $((e + 10))000 $((n + 10))000; done; done
square gb-290-310 290000 310000 300000 320000
square gb-290-300 290000 300000 300000 310000
for e in 290 300 310 320 330 340; do square gb-$e-283 ${e}000 283000 $((e + 10))000 300000; done
square gb-350-283 350000 283000 359000 300000
for n in 330 340 350; do square gb-350-$n 350000 ${n}000 359000 $((n + 10))000; done
# Chester, and the strip beside it
for n in 360 370 380; do square gb-340-$n 340000 ${n}000 350000 $((n + 10))000; done
# what was left bare round them: Birkenhead and Liverpool, east of Chester, and between Machynlleth and Llanbrynmair
square gb-330-380 330000 380000 340000 390000
for n in 360 370 380; do square gb-350-$n 350000 ${n}000 359000 $((n + 10))000; done
square gb-280-290 280000 290000 290000 300000
echo "== $(date '+%Y-%m-%d %H:%M:%S') the squares are all defined" >> "$log"
