/**
 * What the world's surfaces are made of, once, for the web game and the native ports: each look's photograph
 * (laid on by world position: photo.ts) and, where there's no photo or photos are off, its made-up surface
 * detail (surfaces.ts). The web game builds its materials from this table and names each material by its
 * look; the native bake tags every mesh with that name and writes the table beside the world, so the native
 * renderer draws the same.
 */
import type { PhotoOptions } from "./photo";
import type { Detail } from "./surfaces";

export type Look = "ground" | "ground-covered" | "road-paved" | "road-unpaved" | "wall" | "roof" | "castle" | "leaves" | "glass" | "water" | "plain";

export type PhotoSpec = { set: string; metres: number; from: "above" | "all sides"; colour: "photo" | "brightness"; wash: number; relief: number; gain: number };
export type DetailSpec = { kind: Detail; metres: number; strength: number; from: "above" | "all sides" };
/** water: shaded as water (waterLook.ts), the sea and the lakes. */
export type LookSpec = { photo?: PhotoSpec; detail?: DetailSpec; water?: boolean };

const photo = (set: string, metres: number, o: Partial<Omit<PhotoSpec, "set" | "metres">> = {}): PhotoSpec => ({
  set,
  metres,
  from: o.from ?? "all sides",
  colour: o.colour ?? "photo",
  wash: o.wash ?? 0,
  relief: o.relief ?? 1,
  gain: o.gain ?? 2,
});
const detail = (kind: Detail, metres: number, strength: number, from: "above" | "all sides" = "all sides"): DetailSpec => ({ kind, metres, strength, from });

export const LOOKS: Record<Look, LookSpec> = {
  // grass and earth grain on the ground, at two scales so it never looks tiled
  ground: { photo: photo("grass004", 4, { from: "above", colour: "brightness", relief: 0.6 }), detail: detail("ground", 7, 0.5, "above") },
  "ground-covered": { photo: photo("grass004", 4, { from: "above", colour: "brightness", relief: 0.6 }), detail: detail("ground", 7, 0.55, "above") },
  "road-paved": { photo: photo("asphalt031", 3, { from: "above", wash: 0.6, relief: 0.5 }), detail: detail("tarmac", 2.5, 0.55, "above") },
  "road-unpaved": { detail: detail("ground", 4, 0.45, "above") },
  // Harlech's stone walls, and slate roofs
  wall: { photo: photo("tiles130", 2.6, { wash: 0.85, relief: 0.9 }), detail: detail("stone", 3.2, 0.55) },
  roof: { photo: photo("roofingtiles003", 2.2, { wash: 0.35, relief: 1, gain: 3.2 }), detail: detail("slate", 2.4, 0.6) },
  // the castle's masonry
  castle: { photo: photo("tiles130", 3.5, { wash: 0.9, relief: 1 }), detail: detail("stone", 4, 0.6) },
  // clumps of leaves
  leaves: { detail: detail("ground", 1.6, 0.7) },
  glass: {},
  // the sea and the lakes: waves, the sky reflected, the sun's glint, deeper darker (waterLook.ts)
  water: { water: true },
  plain: {},
};

/** A look's photo as photo.ts takes it. */
export const photoOptions = (p: PhotoSpec): PhotoOptions => ({ metres: p.metres, from: p.from, colour: p.colour, wash: p.wash, relief: p.relief, gain: p.gain });

/** A mesh's look from its material's name (applyLook names it): one of the looks, else plain. */
export const lookOf = (name: string | undefined): Look => (name && name in LOOKS ? (name as Look) : "plain");
