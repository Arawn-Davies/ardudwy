# Incremental world builds

A small change shouldn't rebuild a county. Two halves keep what they've already made: the **bake** (the web
world turned into the native ports' pack) and the **pipeline** (map data turned into the web world).

## The bake

Run from the repository root on macOS or Linux (Python 3.11+, Node, and the project's `npm ci`).

```sh
ports/bake.sh                                    # Gogledd Cymru, into ports/build/world/
ports/bake.sh --region leicestershire            # another region, into ports/build/world-leicestershire/
ports/bake.sh --switch                           # the Switch's pack, into ports/build/world-switch/
ports/bake.sh --dry-run                          # what would be done, and nothing written
ports/bake.sh --only map                         # one part: map, textures or places
ports/bake.sh --force                            # everything, whatever the record says
```

- **Blocks.** The map is baked in squares of 64 tiles (16 km), several at once, each kept in
  `ports/build/blocks/<region>/`. A block's key is a hash of what it's made from: its own tiles and those one sector
  round it, the sectors over them, and the few files that belong to the whole map (`ports/bakeblocks.py`). Only
  blocks whose key has changed are baked again. An interrupted bake carries on with the blocks it hadn't done.
- **The join.** The blocks are then joined into one pack. The code only the join uses is recorded apart, so a change
  there bakes no block again.
- **The parts.** The map's picture, the texture files and the place names each have a record of their own, and can be
  remade alone with `--only`.
- **Changing the bake's code** (anything Vite lists as an input of `ports/core/js/bake.ts`) does change every block's
  key. Don't edit those files while a bake is running.
- **The swap.** The new world is made beside the old one and swapped in when it's whole, so allow room for both.

| Setting | |
|---|---|
| `ARDUDWY_BAKE_JOBS` | blocks baked at once |
| `ARDUDWY_BAKE_HEAP` | Node's memory for each, in MiB (default 12288) |
| `ARDUDWY_BAKE_OUT` | another folder to write the world to |

`node scripts/check-world.mjs ports/build/world public/regions/gogledd-cymru` checks a finished pack without changing it.

## The pipeline

- **Tiles** are kept in `data/cache/tiles/` under what they're made from: the LiDAR, the ways that touch them and the
  code that makes them. Height and cover have separate code keys.
- **Slow stages** (buildings, roofs, woods) are done a square of the map at a time and kept in `data/cache/stages/`
  (`squares.py`, `stagecache.py`). A road moved in Bala measures Bala's houses again, not six counties'.
- **An edit that changes no tile** doesn't have to rebuild them: `scripts/same-tiles.py REGION` makes a few hundred
  tiles again, compares them byte for byte with the kept ones, and prints the lines to add to `tilecache.py`. Leave
  `ARDUDWY_CODE_KEY` unset.
- **Known fault:** with nothing changed at all, a Gogledd Cymru build still takes about an hour, because every tile is
  levelled across its roads again (39 of the 59 minutes, measured 2026-12-24).

## Tests

`python3 -m unittest discover -s ports` tests the bake's planning, and needs no regional data. The pipeline's own tests
are in `pipeline/tests`.
