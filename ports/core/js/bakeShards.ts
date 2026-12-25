/**
 * The native bake's blocks (bakeBlocks.ts) put together: each block's units and pack files joined onto the whole map's
 * (mergeShard): their files are more parts of the one pack (no bytes copied), their meshes' places in it moved after
 * what's packed before them, their own stand-ins renumbered.
 */

type Block = [number, number, number];
type Part = { file: string; at: number };
type Mesh = { position: Block; normal: Block; colour?: Block; index?: Block; instance?: Block; tint?: Block };
type Unit = { kind?: string; standIn?: number; meshes: Mesh[] };

/** What a shard leaves for the first: its parts (offsets as it counted them), its own units, and the shared start. */
export type ShardOut = { pre: number; preBytes: number; parts: Part[]; packed: number; units: Unit[] };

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
