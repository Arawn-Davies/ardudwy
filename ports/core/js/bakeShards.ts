/**
 * The native bake in shards: several processes, each the whole world loaded but only its own tiles' ground stand-ins
 * built, each baking a band of the map's tile rows (one process baked a county's 139,000 tiles one after another, on
 * one core, for hours; and every tile's stand-in in every shard ran a 32 GB Mac out of memory at four).
 *
 * Every shard builds the same first units (what's always drawn, the backdrop, water: `pre` of them, `preBytes` of
 * pack), the first shard alone writing them; then each its own tiles' stand-ins and chunks, into its own pack files.
 * The first shard joins the others' on (mergeShard): their files are more parts of the one pack (no bytes copied),
 * their units' blocks past the shared start moved after what's packed before them, their own stand-ins renumbered.
 */

type Block = [number, number, number];
type Part = { file: string; at: number };
type Mesh = { position: Block; normal: Block; colour?: Block; index?: Block; instance?: Block; tint?: Block };
type Unit = { kind?: string; standIn?: number; meshes: Mesh[] };

/** What a shard leaves for the first: its parts (offsets as it counted them), its own units, and the shared start. */
export type ShardOut = { pre: number; preBytes: number; parts: Part[]; packed: number; units: Unit[] };

/** This process's shard, from ARDUDWY_BAKE_SHARD ("k/n"): the one (0 of 1) when not given. */
export function shardOf(spec: string | undefined): { k: number; n: number } {
  if (!spec) return { k: 0, n: 1 };
  const m = /^(\d+)\/(\d+)$/.exec(spec);
  if (!m) throw new Error(`ARDUDWY_BAKE_SHARD: "${spec}" isn't k/n`);
  const k = Number(m[1]), n = Number(m[2]);
  if (n < 1 || k >= n) throw new Error(`ARDUDWY_BAKE_SHARD: shard ${k} of ${n}`);
  return { k, n };
}

/** The band (shard) of each tile row: `n` contiguous runs of rows, about as many tiles each; rows beyond the edges in
 * the first or last. `tzs`: every tile's row. */
export function bandOf(tzs: number[], n: number): (tz: number) => number {
  const count = new Map<number, number>();
  for (const tz of tzs) count.set(tz, (count.get(tz) ?? 0) + 1);
  const rows = [...count.keys()].sort((a, b) => a - b);
  // (each band's first row after the first: a band closes once its running count reaches its share; a row is
  // never split, and no band is left empty while rows remain)
  const ends: number[] = [];
  let sum = 0;
  rows.forEach((tz, i) => {
    sum += count.get(tz)!;
    const left = rows.length - 1 - i;
    if (ends.length < n - 1 && left > 0 && (sum >= (tzs.length * (ends.length + 1)) / n || left === n - 1 - ends.length)) ends.push(rows[i + 1]);
  });
  return (tz: number) => {
    let b = 0;
    while (b < ends.length && tz >= ends[b]) b++;
    return b;
  };
}

const BLOCKS = ["position", "normal", "colour", "index", "instance", "tint"] as const;

/** Join a shard's units onto `units` (the first shard's), its blocks and parts moved to start at `base` (what's
 * packed before it): its new parts and what's packed after it. */
export function mergeShard(units: Unit[], shard: ShardOut, start: { pre: number; preBytes: number }, base: number): { parts: Part[]; packed: number } {
  // (a shard that built the start must have built it the same, or its blocks found there would be wrong; one that
  // built none, 0 bytes of it, has every block its own)
  if (shard.pre !== start.pre || (shard.preBytes !== 0 && shard.preBytes !== start.preBytes))
    throw new Error(`bake: a shard's shared start (${shard.pre} units, ${shard.preBytes} bytes) isn't the first's (${start.pre}, ${start.preBytes})`);
  const delta = base - shard.preBytes;
  const move = (b: Block): Block => (b[0] >= shard.preBytes ? [b[0] + delta, b[1], b[2]] : b);
  const first = units.length;
  for (const u of shard.units) {
    for (const m of u.meshes) for (const f of BLOCKS) if (m[f]) m[f] = move(m[f]!);
    if (u.standIn !== undefined && u.standIn >= shard.pre) u.standIn = first + (u.standIn - shard.pre);
    units.push(u);
  }
  return { parts: shard.parts.map((p) => ({ file: p.file, at: p.at + delta })), packed: base + (shard.packed - shard.preBytes) };
}

/** What a later shard holds of the world (bakeShards: the first holds it all, for the map and the floor): its own
 * rows `tz0`..`tz1` and `margin` rows either side, the tiles' 4 m heights and every sector over them (`tileSize`,
 * `sectorSize` metres), so whatever reaches into its rows, a road, a house, the ground round them, is there. */
export function shardHold(rows: { tz0: number; tz1: number }, margin: number, tileSize: number, sectorSize: number) {
  const z0 = (rows.tz0 - margin) * tileSize, z1 = (rows.tz1 + margin + 1) * tileSize; // (metres: [z0, z1))
  return {
    row: (tz: number) => tz >= rows.tz0 - margin && tz <= rows.tz1 + margin,
    sector: (sz: number) => sz * sectorSize < z1 && (sz + 1) * sectorSize > z0,
  };
}
