/**
 * The counties joined on to the map being played (docs/superpowers/specs/2026-12-24-one-map-design.md): which, and how
 * far each one's own metres are moved. A game saved while one of them was a world of its own is taken up at the same
 * spot on the one map.
 */
import type { SaveState, SavedCar } from "../save";

export type Join = { region: string; x: number; z: number };

export function joinedSave(s: SaveState, base: string, joins: Join[]): SaveState {
  if (!joins.length) return s;
  const car = (c: SavedCar, j: Join): SavedCar => ({ ...c, x: c.x + j.x, z: c.z + j.z });
  let out = s;
  const from = joins.find((j) => j.region === s.region);
  if (from) {
    // (its boats' moorings are numbered in its own world: you're put on the bank)
    const { boat: _boat, ...rest } = s;
    out = {
      ...rest,
      region: base,
      camera: { ...s.camera, x: s.camera.x + from.x, z: s.camera.z + from.z },
      walker: { ...s.walker, x: s.walker.x + from.x, z: s.walker.z + from.z },
      ...(s.car ? { car: car(s.car, from) } : {}),
    };
  }
  if (out.elsewhere) {
    const elsewhere = { ...out.elsewhere };
    let mine = out.car;
    for (const j of joins) {
      const left = elsewhere[j.region];
      delete elsewhere[j.region];
      if (left) mine ??= car(left, j);
    }
    // (left on the map itself, by a game saved in one of them)
    if (from && elsewhere[base]) {
      mine ??= elsewhere[base];
      delete elsewhere[base];
    }
    out = { ...out, elsewhere, ...(mine ? { car: mine } : {}) };
  }
  return out;
}
