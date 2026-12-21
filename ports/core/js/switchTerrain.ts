/**
 * The Switch's pack: the ground beyond the towns at half the detail (call taken for the owner, 2026-12-19: "2 m
 * beyond the towns"). A terrain tile's finest level is most of the pack (its 2 m mesh: 80% of the tiles' bytes),
 * and a county's tiles would not fit the Switch's card and memory at it; in the towns, where you walk, it's kept.
 */

/** How far round a place its ground keeps every level, metres: a town's, a village's (hamlets and the rest: none). */
const TOWN_REACH: Record<string, number> = { town: 1500, city: 2500, village: 700 };

/** Whether (x, z) is in a town or village, by the region's places (places.json). */
export function inTowns(places: { kind: string; x: number; z: number }[]): (x: number, z: number) => boolean {
  const near = places.flatMap((p) => (TOWN_REACH[p.kind] ? [{ x: p.x, z: p.z, r: TOWN_REACH[p.kind] }] : []));
  return (x, z) => near.some((p) => Math.hypot(x - p.x, z - p.z) <= p.r);
}

/** A terrain tile's levels as packed: [the level's index, drawn from, to (metres)]. Beyond the towns (`coarser`), its
 * finest is left out and the next drawn from right under you. */
export function terrainLevels(levels: { distance: number }[], coarser: boolean): [number, number, number][] {
  const all = levels.map((l, i): [number, number, number] => [i, l.distance, levels[i + 1]?.distance ?? Infinity]);
  if (!coarser || all.length < 2) return all;
  return [[1, 0, all[1][2]], ...all.slice(2)];
}
