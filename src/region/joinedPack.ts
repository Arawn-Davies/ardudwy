/**
 * Several regions played as one map (docs/superpowers/specs/2026-12-24-one-map-design.md): the first region's pack with
 * what the regions joined on to it bring (their landmarks, gardens, named spots...) moved to where they stand. The rules
 * that aren't of a place (its languages, its sea, its people's talk) are the first's.
 */
import type { Region } from "./api";

/** A region joined on: how far its own metres are moved, by whole sectors. `backdrop`: whether its distant ground is
 * drawn too (not where the first's already covers it; it is, if not given). */
export type JoinedOn = { region: string; x: number; z: number; backdrop?: boolean };
type At = { x: number; z: number };

const moved = <T extends At>(list: T[] | undefined, at: At): T[] => (list ?? []).map((v) => ({ ...v, x: v.x + at.x, z: v.z + at.z }));
const movedPoints = (p: number[], at: At) => p.map((v, i) => v + (i % 2 ? at.z : at.x));

/** `list` with `more` after it; left out altogether when there's neither. */
function both<T>(list: T[] | undefined, more: T[]): T[] | undefined {
  return list || more.length ? [...(list ?? []), ...more] : undefined;
}

/** `base` with each region of `joins` (those `packs` has) joined on. */
export function joinedPack(base: Region, joins: JoinedOn[], packs: Record<string, Region>): Region {
  const here = joins.filter((j) => Object.hasOwn(packs, j.region));
  const out: Region = { ...base, joins: here };
  if (out.neighbours) out.neighbours = out.neighbours.filter((n) => !here.some((j) => j.region === n.region));
  for (const at of here) {
    const r = packs[at.region];
    const add: Partial<Region> = {
      landmarks: both(out.landmarks, moved(r.landmarks, at)),
      gardens: both(out.gardens, moved(r.gardens, at)),
      spots: both(out.spots, moved(r.spots, at)),
      railCuttings: both(out.railCuttings, moved(r.railCuttings, at)),
      infill: both(out.infill, (r.infill ?? []).map((b) => ({ ...b, points: movedPoints(b.points, at), region: r.id }))),
      // (one stretch of surveyed line: two put end to end would be a line across the country between them)
      railProfile: out.railProfile ?? r.railProfile?.map(([x, z, h]): [number, number, number] => [x + at.x, z + at.z, h]),
      suspensionSpans: both(
        out.suspensionSpans,
        (r.suspensionSpans ?? []).map((s) => ({
          ...s,
          from: [s.from[0] + at.x, s.from[1] + at.z] as [number, number],
          to: [s.to[0] + at.x, s.to[1] + at.z] as [number, number],
          ...(s.approaches ? { approaches: s.approaches.map(([x, z, h]) => [x + at.x, z + at.z, h]) as typeof s.approaches } : {}),
        })),
      ),
      pubs: both(out.pubs, r.pubs ?? []), // (by their building's OpenStreetMap id: the same wherever it stands)
      barbedWire: both(out.barbedWire, r.barbedWire ?? []),
      characters: both(out.characters, (r.characters ?? []).map((c) => ({ ...c, haunts: moved(c.haunts, at) }))),
    };
    for (const [k, v] of Object.entries(add)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
    if (r.text?.cy) out.text = { ...out.text, cy: { ...r.text.cy, ...out.text?.cy } };
  }
  return out;
}

/** The pack whose map region `id` is on (the one that joins it on, else its own), and where it stands there. */
export function mapOf(id: string, packs: Record<string, Region>): { map: Region; at: At } {
  for (const map of Object.values(packs)) {
    const join = map.joins?.find((j) => j.region === id);
    if (join) return { map, at: { x: join.x, z: join.z } };
  }
  return { map: packs[id], at: { x: 0, z: 0 } };
}
