import { quakeForce } from "./disasters";
import { treeDamage } from "./treeDamage";
import { fragments } from "./fragments";
import type { Settings } from "../input/gamepad";
import * as THREE from "three";
import { buildClutterGeometry, type Placed } from "./clutter";
import { postSolid } from "./solids";
import { addToIndex, eachNear, removeFromIndex, type ObstacleIndex } from "./obstacles";
import { spatialCells } from "./spatialCells";

export const fragile = new Set(["wheelie_bin", "bench", "plant_pots", "recycling", "traffic_cone", "gnome", "trolley", "flamingo"]);
type Point = { x: number; z: number };
type Fall = { shattered: boolean; start: number; direction: number; slide: number };
const key = (p: Point) => Math.round(p.x * 100) + ":" + Math.round(p.z * 100);
const nearby = spatialCells<Placed>(32, (p) => ({ x0: p.x, x1: p.x, z0: p.z, z1: p.z }));

// Only remove the small square lamp base. A wall or tree at the same point must stay solid.
function clearPost(index: ObstacleIndex, p: Point) {
  const remove: number[][] = [];
  eachNear(index, p.x - 0.2, p.z - 0.2, p.x + 0.2, p.z + 0.2, new Set(), (f) => {
    if (
      f.length === 8 &&
      Math.abs(f[0] - p.x + 0.12) < 0.02 &&
      Math.abs(f[1] - p.z + 0.12) < 0.02 &&
      Math.abs(f[4] - p.x - 0.12) < 0.02 &&
      Math.abs(f[5] - p.z - 0.12) < 0.02
    )
      remove.push(f);
  });
  if (remove.length) removeFromIndex(index, remove);
}

export function streetDamage(add: (o: THREE.Object3D) => void, ground: (x: number, z: number) => number, lightweight = false,
  blood: () => Settings["blood"] = () => "low", timber?: (at: Point & { y:number }) => void) {
  const effects = fragments(add, ground, lightweight, blood);
  const trees = treeDamage(ground, (at, broken) => {
    timber?.(at);
    if (broken) effects.burst("wood", at.x, at.y, at.z);
  });
  const capacity = lightweight ? 64 : 128;
  const range = lightweight ? 60 : 95;
  const bases = new Map<Placed, number[]>();
  let held: ObstacleIndex | undefined;
  const meshes = new Map<string, THREE.InstancedMesh>();
  const fallen = new Map<string, Fall>();
  let props: Placed[] = [],
    lamps: Placed[] = [],
    active: Placed[] = [];
  let collisions: Placed[] = [];
  let time = 0,
    until = -1,
    cx = Infinity,
    cz = Infinity,
    revision = 0;
  const pivot = new THREE.Object3D();
  const axis = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const id = (p: Placed) => p.id + key(p);
  for (const kind of [...fragile, "lamp"]) {
    const pole = kind === "lamp";
    const geo = pole ? new THREE.CylinderGeometry(0.07, 0.09, 6, 6).translate(0, 3, 0) : buildClutterGeometry(kind);
    const mesh = new THREE.InstancedMesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: !pole,
        color: pole ? 0x3a3d40 : 0xffffff,
        roughness: 0.75,
      }),
      capacity,
    );
    mesh.name = "damage:" + kind;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.userData.still = true;
    mesh.userData.cullRadius = 1e9;
    meshes.set(kind, mesh);
    add(mesh);
  }

  function smash(p: Placed, speed: number, direction: number, index = held) {
    const pole = p.id === "lamp";
    if (speed < (pole ? 7 : 2) || fallen.has(id(p)) || (!pole && !bases.has(p))) return;
    const pottery = p.id === "plant_pots" || p.id === "gnome";
    const shattered = pottery || (p.id === "bench" && speed >= 8);
    if (shattered) effects.burst(pottery ? "clay" : "wood", p.x, ground(p.x, p.z) + 0.45, p.z);
    fallen.set(id(p), { start: time, direction, shattered, slide: pole ? 0 : Math.min(3, speed * 0.14) });
    const base = bases.get(p);
    if (held && base) removeFromIndex(held, [base]);
    bases.delete(p);
    until = time + 1.1;
    if (pole) {
      revision++;
      if (index) clearPost(index, p);
    }
  }

  return {
    trees,
    burst: effects.burst,
    ground,
    quake(x: number, z: number, magnitude: number) {
      for (const p of active) {
        const dx = p.x - x, dz = p.z - z;
        const force = quakeForce(magnitude, Math.hypot(dx, dz));
        if (force > 0) smash(p, force, Math.atan2(dx, dz));
      }
    },
    blast(x: number, y: number, z: number) {
      for (const p of active) {
        const dx = p.x - x, dz = p.z - z;
        if (dx * dx + dz * dz > 144) continue;
        const distance = Math.hypot(dx, dz, ground(p.x, p.z) - y);
        smash(p, 25 * (1 - distance / 12), Math.atan2(dx, dz));
      }
    },
    setProps(list: Placed[]) {
      props = list.filter((p) => fragile.has(p.id));
      cx = Infinity;
    },
    setLamps(list: Point[]) {
      lamps = list.map((p) => ({ x: p.x, z: p.z, id: "lamp", building: 0, yaw: 0 }));
      cx = Infinity;
    },
    brokenLamp(p: Point) {
      return fallen.has("lamp" + key(p));
    },
    get revision() {
      return revision;
    },
    strike(x: number, z: number, radius: number, car: { speed: number; y: number; heading: number }, index?: ObstacleIndex) {
      const speed = Math.abs(car.speed);
      if (speed < 2) return;
      for (const p of collisions) {
        const pole = p.id === "lamp";
        const reach = radius + (pole ? 0.18 : 0.35);
        if ((p.x - x) ** 2 + (p.z - z) ** 2 > reach * reach) continue;
        if (Math.abs(car.y - ground(p.x, p.z)) <= 1.6)
          smash(p, speed, car.heading + (car.speed > 0 ? Math.PI : 0), index);
      }
    },
    update(x: number, z: number, dt: number, index?: ObstacleIndex) {
      trees.update(x,z,dt);
      effects.update(dt);
      const refresh = index !== held || (x - cx) ** 2 + (z - cz) ** 2 > 20 ** 2;
      const animate = time <= until;
      time += dt;
      if (!refresh && !animate) return;
      if (refresh) {
        if (held && bases.size) removeFromIndex(held, [...bases.values()]);
        if (held !== index || cx === Infinity) trees.refresh(index);
        held = index;
        bases.clear();
        cx = x;
        cz = z;
        active = [...nearby(props, x, z, range), ...nearby(lamps, x, z, range)];
        active = active.filter((p) => (p.x - x) ** 2 + (p.z - z) ** 2 <= range * range);
        collisions = active.filter((p) => (p.x - x) ** 2 + (p.z - z) ** 2 <= 32 * 32);
        if (active.length > capacity) active.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2);
      }
      for (const mesh of meshes.values()) mesh.count = 0;
      for (const p of active) {
        const pole = p.id === "lamp",
          fall = fallen.get(id(p));
        if (fall?.shattered || (pole && !fall)) continue;
        if (pole && refresh && index) clearPost(index, p);
        const mesh = meshes.get(p.id)!;
        if (mesh.count >= capacity) continue;
        if (refresh && !pole && !fall) bases.set(p, postSolid(p.x, p.z, 0.35));
        pivot.position.set(p.x, ground(p.x, p.z), p.z);
        pivot.rotation.set(0, p.yaw, 0);
        if (fall) {
          const t = Math.min(1, (time - fall.start) / (pole ? 1 : 0.65));
          const u = pole ? t * t : 1 - (1 - t) ** 2;
          const dx = Math.sin(fall.direction),
            dz = Math.cos(fall.direction);
          pivot.position.x += dx * fall.slide * u;
          pivot.position.z += dz * fall.slide * u;
          pivot.position.y += (pole ? 0.09 : 0.24) * u + (pole ? 0 : 1.6 * t * (1 - t));
          pivot.quaternion.premultiply(tilt.setFromAxisAngle(axis.set(dz, 0, -dx), (u * Math.PI) / 2));
        }
        pivot.updateMatrix();
        mesh.setMatrixAt(mesh.count++, pivot.matrix);
      }
      if (refresh && held) addToIndex(held, [...bases.values()]);
      for (const mesh of meshes.values()) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
