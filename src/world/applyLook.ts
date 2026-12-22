import type * as THREE from "three";
import { type Look, LOOKS, photoOptions } from "./materials";
import { type PhotoOptions, addPhoto, loadPhotoSet } from "./photo";
import { addDetail, makeDetail } from "./surfaces";
import { eryriFailed } from "../render/eryri";

/**
 * ERYRI's scans (public/textures/README.md: Poly Haven, CC0): [set, metres across, gain of its relief], laid at
 * their real size. Classic keeps its own smaller sets (materials.ts), as the native ports do.
 */
const SCANS: Partial<Record<Look, [string, number, number]>> = {
  ground: ["grass_ground", 3.8, 7.4],
  "ground-covered": ["grass_ground", 3.8, 7.4],
  "road-paved": ["asphalt_02", 3, 8.2],
  wall: ["mossy_stone_wall", 2.8, 12],
  castle: ["castle_wall_slates", 3.7, 4.4],
  roof: ["roof_slates_02", 3, 3.9],
};
/** The rock on ERYRI's steep ground (photo.ts `cliff`). */
const CLIFF = "rock_face_03";

/** The photograph a look is drawn with (undefined: its surface detail): its own, or with `scans` (ERYRI) its scan. */
export function lookPhoto(look: Look, photos: boolean, scans: boolean): { set: string; opts: PhotoOptions; cliff?: string } | undefined {
  const spec = LOOKS[look].photo;
  if (!photos || !spec) return undefined;
  const scan = scans ? SCANS[look] : undefined;
  if (!scan) return { set: spec.set, opts: photoOptions(spec) };
  const [set, metres, gain] = scan;
  const ground = look === "ground" || look === "ground-covered";
  return { set, opts: { ...photoOptions(spec), metres, gain, packed: true, weathering: true }, ...(ground ? { cliff: CLIFF } : {}) };
}

/**
 * ERYRI's looks for the native ports (the bake writes them as looks-eryri.json, beside Classic's looks.json): each
 * look that has a scan, with its options as lookPhoto gives them, and every photo set they need (the cliff's too).
 */
export function eryriLookTable(): { looks: Record<string, { set: string; cliff?: string } & Omit<PhotoOptions, "cliff">>; sets: string[] } {
  const looks: Record<string, { set: string; cliff?: string } & Omit<PhotoOptions, "cliff">> = {};
  const sets = new Set<string>();
  for (const look of Object.keys(SCANS) as Look[]) {
    const p = lookPhoto(look, true, true);
    if (!p) continue;
    looks[look] = { set: p.set, ...p.opts, ...(p.cliff ? { cliff: p.cliff } : {}) } as (typeof looks)[string];
    sets.add(p.set);
    if (p.cliff) sets.add(p.cliff);
  }
  return { looks, sets: [...sets] };
}

/**
 * Give a material its look (materials.ts): its photograph when photos are wanted and it has one (ERYRI's scan of
 * it with `scans`), else its surface detail; and name it by the look, for the native bake to tag its meshes with.
 */
/** `shrink`: ERYRI's scans loaded at 1/shrink their size (Video Settings: Texture quality). */
export function applyLook(material: THREE.MeshStandardMaterial, look: Look, photos: boolean, scans = false, shrink = 1): void {
  material.name = look;
  const spec = LOOKS[look];
  const photo = lookPhoto(look, photos, scans);
  // (a scan that won't load: ERYRI can't start, and it's back to Classic: render/eryri.ts)
  const failed = scans ? (url: string) => eryriFailed(`${url} wouldn't load`) : undefined;
  const size = scans ? shrink : 1;
  if (photo) addPhoto(material, loadPhotoSet(photo.set, undefined, failed, size), { ...photo.opts, ...(photo.cliff ? { cliff: loadPhotoSet(photo.cliff, undefined, failed, size) } : {}) });
  else if (spec.detail) addDetail(material, makeDetail(spec.detail.kind), spec.detail.metres, spec.detail.strength, spec.detail.from);
}
