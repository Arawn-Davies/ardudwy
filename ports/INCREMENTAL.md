# Incremental world builds

Run these from the repository root on macOS or Linux (Python 3.11+, Node and installed project dependencies).

```sh
ports/bake.sh --dry-run
ports/bake.sh --region leicestershire --dry-run
ports/bake.sh --only map
ports/bake.sh --region leicestershire --only textures
ports/bake.sh --region leicestershire --only places
```

Use the default region without a region flag for the existing Gogledd Cymru world. The dry run writes nothing. Existing worlds predate the dependency record. **A normal invocation without a record builds geometry.** Use an explicit target for small updates on those worlds. A partial update only records the selected target. Switch uses a raster map and needs places for terrain selection.

The Vite bundle supplies a dependency list. The planner hashes sources and checks data file sizes and modification times. Map vector code, texture files and desktop place names can change independently. Changes to shared bake code or world geometry still invalidate the native geometry pack. Use --force to ignore recorded state, including after changing data while preserving its size and timestamp.

Shard count controls restart granularity. ARDUDWY_BAKE_SHARDS defaults to one. Shards run sequentially to bound concurrent memory. ARDUDWY_BAKE_HEAP sets the Node old-space allowance in MiB, excluding native allocations. Retry with the same options after interruption to reuse completed nonzero shards. Shard zero performs the final join and restarts if interrupted. Allow space for the old and new worlds together. The first complete replacement of an untracked world preserves it beside the output in a hidden directory named with a previous suffix.

The Python pipeline uses the existing cache directory for roof pieces and ordered batches of 1,024 building candidates. Reuse the same cache on retry. Height, cover and road levelling have separate producer fingerprints. Leave ARDUDWY_CODE_KEY unset for automatic invalidation.

Run the planner tests with `python3 -m unittest discover -s ports`. No regional data is needed.
