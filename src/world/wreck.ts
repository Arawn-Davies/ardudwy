import * as THREE from "three";

type Saved = { material: THREE.Material | THREE.Material[]; position: THREE.Vector3; rotation: THREE.Euler };
const KEY = "wreck";

// one charred copy per original material, shared by every wreck that uses it
const charred = new Map<THREE.Material, THREE.Material>();
const charOf = (m: THREE.Material): THREE.Material => {
  let c = charred.get(m);
  if (!c) {
    c = new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 1, metalness: 0 });
    // a hint of what it was, under the soot
    const was = (m as THREE.MeshStandardMaterial).color;
    if (was) (c as THREE.MeshStandardMaterial).color.lerp(was, 0.06);
    charred.set(m, c);
  }
  return c;
};

/** A repeatable random number in [-1, 1). */
const jolt = (seed: number) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

/**
 * Make a vehicle plainly destroyed (or put it back): every part burnt black and knocked out of place
 * by up to `crumple` metres (and as many tenths of a radian), the parts named in `throwOff` (wings,
 * the tail) thrown clear. Undoing restores each part's own material, place and angle.
 */
export function setWrecked(root: THREE.Object3D, wrecked: boolean, opts: { seed?: number; crumple?: number; throwOff?: string[] } = {}): void {
  const seed = opts.seed ?? 1, crumple = opts.crumple ?? 0.3, throwOff = new Set(opts.throwOff ?? []);
  let k = 0;
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh || o === root) return;
    const m = o as THREE.Mesh;
    const saved = m.userData[KEY] as Saved | undefined;
    if (!wrecked) {
      if (!saved) return;
      m.material = saved.material;
      m.position.copy(saved.position);
      m.rotation.copy(saved.rotation);
      delete m.userData[KEY];
      return;
    }
    if (saved) return; // already a wreck
    m.userData[KEY] = { material: m.material, position: m.position.clone(), rotation: m.rotation.clone() } satisfies Saved;
    m.material = Array.isArray(m.material) ? m.material.map(charOf) : charOf(m.material);
    const s = seed * 97 + ++k * 13;
    const far = throwOff.has(m.name) ? 2.5 + Math.abs(jolt(s + 7)) * 2 : 0;
    const away = jolt(s + 8) * Math.PI; // which way a thrown-off part went
    m.position.x += jolt(s + 1) * crumple + Math.cos(away) * far;
    m.position.y += -Math.abs(jolt(s + 2)) * (crumple * 0.5 + far * 0.3);
    m.position.z += jolt(s + 3) * crumple + Math.sin(away) * far;
    m.rotation.x += jolt(s + 4) * crumple * (far ? 3 : 1);
    m.rotation.y += jolt(s + 5) * crumple * (far ? 3 : 1);
    m.rotation.z += jolt(s + 6) * crumple * (far ? 3 : 1);
  });
}

/** Whether `root` is wrecked by setWrecked. */
export const isWrecked = (root: THREE.Object3D): boolean => {
  let any = false;
  root.traverse((o) => (any ||= o.userData[KEY] !== undefined));
  return any;
};

/**
 * Before throwing a wreck away: its charred copies are freed and forgotten, and each part gets its own
 * material back (so disposing the parts then frees those too). Otherwise the originals and the charred
 * copies stay held by the shared map for ever.
 */
export function releaseWreck(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    const saved = m.userData?.[KEY] as Saved | undefined;
    if (!saved) return;
    for (const orig of Array.isArray(saved.material) ? saved.material : [saved.material]) {
      charred.get(orig)?.dispose();
      charred.delete(orig);
    }
    m.material = saved.material;
    delete m.userData[KEY];
  });
}

/** How many charred copies are held (for the tests). */
export const charredHeld = (): number => charred.size;
