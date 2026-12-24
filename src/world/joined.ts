/**
 * One map made of several baked worlds (docs/superpowers/specs/2026-12-24-one-map-design.md): the first where it was
 * baked, each of the others moved by whole sectors to where it stands beside it. What's here moves the positions in
 * their files, for the web game and the native ports (through port.ts) alike; the meshes are moved as they're drawn.
 */

import { type Sector, sectorKey } from "./sectors";

/** Where a joined world stands: how far its own metres are moved. */
export type At = { x: number; z: number };
type Json = Record<string, unknown>;

/** Points [x, z, x, z...], moved in place. */
function movePoints(p: number[], at: At): void {
  for (let i = 0; i + 1 < p.length; i += 2) {
    p[i] += at.x;
    p[i + 1] += at.z;
  }
}

/** Every position in a file's JSON, moved in place: an object's x and z, its `points` and its `door`, and lists of
 * bare points (an airfield's aprons and hangars, a railway's crossings). */
function moveAll(v: unknown, at: At): void {
  if (Array.isArray(v)) {
    if (typeof v[0] === "number") movePoints(v as number[], at);
    else for (const x of v) moveAll(x, at);
    return;
  }
  if (typeof v !== "object" || v === null) return;
  const o = v as Json;
  if (typeof o.x === "number" && typeof o.z === "number") {
    o.x += at.x;
    o.z += at.z;
  }
  for (const k of ["points", "door"]) if (Array.isArray(o[k])) movePoints(o[k] as number[], at);
}

/** The lists in each whole-map file that hold positions. */
const LISTS = {
  places: ["places", "streets", "areas"],
  water: ["water"],
  airfield: ["runways", "taxiways", "aprons", "hangars"],
} as const;

/** A whole-map file (its text) with the joined worlds' own added after it, moved. A world without one adds nothing. */
export function joinedWorld(kind: keyof typeof LISTS | "sectors", text: string, others: (At & { text: string })[]): string {
  const more = others.map((o, i) => ({ ...o, world: i + 1 })).filter((o) => o.text);
  if (!more.length) return text;
  const j = JSON.parse(text || "{}") as Record<string, unknown[]>;
  if (kind === "sectors") {
    // (a square an earlier world has ground in too is listed again with this world's number: each part held by itself)
    const size = (j as unknown as { size: number }).size;
    const taken = new Set((j.list as [number, number][]).map(sectorKey));
    for (const o of more) {
      const s = JSON.parse(o.text) as { size: number; list: [number, number][] };
      const dx = o.x / size, dz = o.z / size;
      if (s.size !== size || !Number.isInteger(dx) || !Number.isInteger(dz)) throw new Error("a joined world must be moved by whole sectors of the same size");
      for (const [a, b] of s.list) {
        const at: Sector = [a + dx, b + dz];
        j.list.push(taken.has(sectorKey(at)) ? [...at, o.world] : at);
        taken.add(sectorKey(at));
      }
    }
    return JSON.stringify(j);
  }
  for (const o of more) {
    const add = JSON.parse(o.text) as Record<string, unknown[]>;
    for (const k of LISTS[kind]) {
      const list = (j[k] ??= []);
      for (const v of add[k] ?? []) {
        moveAll(v, o);
        list.push(v);
      }
    }
  }
  return JSON.stringify(j);
}

/** A sector's footprints, moved in place. */
export function moveFootprints(footprints: number[][], at: At): void {
  for (const f of footprints) movePoints(f, at);
}

/** Numbers to a deck's strip (bridges.ts): two ends (x, z, x, z), then their heights and its half width. */
const STRIP = 7;

/** A sector's decks, public roads and buildings, moved in place. */
export function moveSector(s: { decks: Record<string, number[]>; roads: unknown[]; buildings: unknown[] }, at: At): void {
  for (const d of Object.values(s.decks))
    for (let i = 0; i + STRIP <= d.length; i += STRIP) {
      d[i] += at.x;
      d[i + 1] += at.z;
      d[i + 2] += at.x;
      d[i + 3] += at.z;
    }
  for (const r of s.roads) moveAll(r, at);
  for (const b of s.buildings) moveAll(b, at);
}
