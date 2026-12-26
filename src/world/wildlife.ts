import type { Aircraft } from "../air/flight";
import { birdStrike } from "../air/birds";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Sample = (x: number, z: number) => boolean;
type Animal = { x: number; z: number; heading: number; bird: boolean; phase: number; stride: number };

function deerBody() {
  function oval(x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    return new THREE.SphereGeometry(1, 10, 7).scale(w, h, d).rotateX(tilt).translate(x, y, z);
  }
  return mergeGeometries([
    oval(0, 0.85, 0, 0.22, 0.28, 0.63),
    oval(0, 1.12, -0.48, 0.14, 0.39, 0.15, -0.51),
    oval(0, 1.45, -0.69, 0.14, 0.15, 0.24),
    oval(0, 1.39, -0.89, 0.094, 0.088, 0.146),
    oval(0, 0.92, 0.6, 0.065, 0.15, 0.068, -0.48),
    ...[-1, 1].map((s) => oval(s * 0.12, 1.61, -0.59, 0.055, 0.15, 0.068, 0.36)),
  ])!;
}

/** A small local population. Habitat checks use the streamed map and never request more tiles. */
export function woodlandWildlife(add: (mesh: THREE.InstancedMesh) => void, wooded: Sample, ground: (x: number, z: number) => number) {
  function batch(name: string, geometry: THREE.BufferGeometry, color: number, count: number) {
    const m = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), count);
    m.name = "wildlife:" + name;
    m.frustumCulled = false;
    m.userData.cullRadius = 1e9;
    m.count = 0;
    add(m);
    return m;
  }
  const bodies = batch("deer", deerBody(), 0x885637, 3);
  const legs = batch("legs", new THREE.CylinderGeometry(0.061, 0.025, 0.78, 6).translate(0, -0.39, 0), 0x623d29, 12);
  const birds = batch("birds", new THREE.SphereGeometry(1, 8, 5).scale(0.085, 0.09, 0.26), 0x29282c, 6);
  const wings = batch("wings", new THREE.SphereGeometry(1, 8, 4).scale(0.28, 0.023, 0.12).translate(0.27, 0, 0), 0x363439, 12);
  const batches = [bodies, legs, birds, wings];
  const local = new THREE.Matrix4(),
    world = new THREE.Matrix4();
  let animals: Animal[] = [];
  let tick = 0,
    next = 0,
    seed = 7812;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const crossed = new WeakSet<Animal>();
  function strike(plane: Aircraft, from: {x:number;y:number;z:number}) {
    for (const a of animals) {
      if (!a.bird || crossed.has(a)) continue;
      const y = ground(a.x,a.z) + 8 + Math.sin(tick + a.phase*0.05);
      const hit = birdStrike(plane,from,{x:a.x,y,z:a.z},random);
      if (hit) { crossed.add(a); return hit; }
    }
  }
  const update = (x: number, z: number, dt: number) => {
    if (dt <= 0) return;
    tick += dt;
    if (tick >= next) {
      next = tick + 0.35;
      animals = animals.filter((a) => Math.hypot(x - a.x, z - a.z) < 95 && wooded(a.x, a.z));
      for (let i = 0; i < 4 && animals.length < 9; i++) {
        const h = random() * Math.PI * 2,
          distance = 25 + random() * 43;
        const px = x + distance * Math.cos(h),
          pz = z + distance * Math.sin(h);
        if (!wooded(px, pz) || !wooded(px + 3, pz) || !wooded(px - 3, pz) || !wooded(px, pz + 3) || !wooded(px, pz - 3)) continue;
        const bird = animals.filter((a) => !a.bird).length >= 3 || (animals.filter((a) => a.bird).length < 6 && random() < 0.6);
        animals.push({ x: px, z: pz, heading: h, bird, phase: random() * 6.28, stride: 0 });
      }
      for (const a of animals) {
        const scared = Math.hypot(x - a.x, z - a.z) < 16;
        if (scared) a.heading = Math.atan2(x - a.x, z - a.z);
        else a.heading += 0.19 * Math.sin(tick + a.phase);
        const d = a.bird ? 1.6 : scared ? 1.45 : 0.24;
        const px = a.x - Math.sin(a.heading) * d,
          pz = a.z - Math.cos(a.heading) * d;
        if (!wooded(px, pz)) a.heading += Math.PI * 0.72;
        a.stride = d / 0.35;
      }
    }
    if (!animals.length && !bodies.count && !birds.count) return;
    for (const m of batches) m.count = 0;
    for (const a of animals) {
      const d = a.stride * Math.min(dt, 0.1);
      const px = a.x - Math.sin(a.heading) * d,
        pz = a.z - Math.cos(a.heading) * d;
      if (wooded(px, pz)) {
        a.x = px;
        a.z = pz;
      } else {
        a.stride = 0;
        if (!wooded(a.x, a.z)) continue;
      }
      a.phase += dt * (a.bird ? 18 : a.stride * 3);
      const y = ground(a.x, a.z);
      world.makeRotationY(a.heading).setPosition(a.x, y + (a.bird ? 8 + Math.sin(tick + a.phase * 0.05) : 0), a.z);
      if (a.bird) {
        birds.setMatrixAt(birds.count++, world);
        for (const side of [-1, 1]) {
          local.makeRotationZ(side === 1 ? 0.65 * Math.sin(a.phase) : Math.PI - 0.65 * Math.sin(a.phase));
          wings.setMatrixAt(wings.count++, local.premultiply(world));
        }
      } else {
        bodies.setMatrixAt(bodies.count++, world);
        for (const side of [-1, 1])
          for (const end of [-1, 1]) {
            local
              .makeRotationX(side * end * Math.sin(a.phase) * Math.min(0.57, a.stride * 0.38))
              .setPosition(side * 0.12, 0.75, end * 0.39);
            legs.setMatrixAt(legs.count++, local.premultiply(world));
          }
      }
    }
    for (const m of batches) m.instanceMatrix.needsUpdate = true;
  };
  return Object.assign(update,{strike});
}
