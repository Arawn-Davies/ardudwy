import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildPlaneMesh, showGear } from "../air/planeMesh";
import type { MapMarker } from "../ui/minimap";

type Point = { x: number; z: number };
type Position = Point & { y: number };
type Kind = "helicopter" | "tank" | "fighter";

export function dispatch(stars: number, airborne: boolean): Kind[] {
  if (stars < 3) return [];
  if (stars === 3) return ["helicopter"];
  if (airborne) return stars === 5 ? ["fighter", "fighter"] : ["fighter"];
  return stars === 5 ? ["helicopter", "tank", "tank"] : ["helicopter", "tank"];
}

function vehicle(kind: Kind) {
  if (kind === "fighter") {
    const jet = buildPlaneMesh("fighter");
    // The interceptor flies with its gear retracted.
    showGear(jet, false);
    return jet;
  }
  const group = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  const paint = kind === "tank" ? 0x53593b : 0x394853,
    dark = 0x20242a;
  function part(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, round = false) {
    const g = round ? new THREE.SphereGeometry(0.5, 12, 8).scale(w, h, d) : new THREE.BoxGeometry(w, h, d);
    const c = new THREE.Color(hex);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    parts.push(g.translate(x, y, z));
  }
  if (kind === "tank") {
    part(3.2, 1.18, 6.1, 0, 1, 0, paint);
    part(2.7, 0.87, 3.5, 0, 1.93, -0.22, 0x60664b);
    part(0.22, 0.22, 4.8, 0, 2, -4, paint);
    part(0.31, 0.31, 0.54, 0, 2, -6.2, dark);
    part(0.95, 0.16, 0.85, 0.48, 2.41, 0.3, dark);
    for (const side of [-1, 1]) {
      part(0.7, 1.1, 6.4, side * 1.46, 0.56, 0, dark);
      part(0.85, 0.25, 6.52, side * 1.46, 1.18, 0, paint);
      for (let i = -3; i <= 3; i++) part(0.32, 0.78, 0.78, side * 1.79, 0.51, i * 0.83, paint, true);
    }
  } else {
    part(2.7, 2.6, 5.9, 0, 0, 0, paint, true);
    part(2.44, 1.7, 3.3, 0, 0.18, -1.38, 0x172732, true);
    part(0.54, 0.58, 6.6, 0, 0.22, 4.4, paint);
    part(0.2, 2.4, 1.1, 0, 1, 7.3, paint);
    part(2.7, 0.12, 0.62, 0, 0.52, 6.3, paint);
    part(0.2, 1, 0.2, 0, 1.38, 0, dark);
    for (const side of [-1, 1]) {
      part(0.12, 0.12, 4, side, -1.6, 0, dark);
      for (const z of [-0.85, 0.85]) part(0.12, 1, 0.12, side, -1.15, z, dark);
      part(0.18, 0.15, 0.2, side * 1.32, 0, 0, side === 1 ? 0x38ed84 : 0xff4535);
    }
    const rotor = new THREE.Group();
    rotor.name = "mainRotor";
    for (const a of [0, Math.PI / 2]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(12, 0.055, 0.23), new THREE.MeshStandardMaterial({ color: dark }));
      blade.rotation.y = a;
      rotor.add(blade);
    }
    rotor.position.y = 1.86;
    group.add(rotor);
  }
  group.add(new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true })));
  return group;
}

type Unit = { kind: Kind; model: THREE.Group; next: number; side: number; angle: number };
export function response(scene: THREE.Scene, ground: (x: number, z: number) => number) {
  const pool = new Map<string, Unit>();
  let last: Point | undefined;
  let marks: MapMarker[] = [];
  let previous = "";
  return {
    markers: () => marks,
    update(
      stars: number,
      target: Position,
      airborne: boolean,
      seen: boolean,
      now: number,
      dt: number,
      clear: (x: number, z: number) => Point,
      visible: (x: number, z: number, x1: number, z1: number) => boolean,
      shoot: (from: Position, damage: number) => void,
    ) {
      if (!stars && !last) return;
      marks = [];
      if (!stars) last = undefined;
      else if (seen || !last) last = { x: target.x, z: target.z };
      const kinds = dispatch(stars, airborne);
      const signature = kinds.join();
      if (signature !== previous) {
        for (const u of pool.values()) u.model.visible = false;
        previous = signature;
      }
      let spotted = false;
      kinds.forEach((kind, i) => {
        const key = kind + i;
        let u = pool.get(key);
        if (!u) {
          const model = vehicle(kind);
          model.visible = false;
          scene.add(model);
          u = { kind, model, next: 0, side: i % 2 ? -1 : 1, angle: 0 };
          pool.set(key, u);
        }
        const { model, side } = u,
          p = model.position;
        const jet = kind === "fighter",
          tank = kind === "tank";
        if (!model.visible) {
          p.set(target.x + side * (jet ? 280 : 100), target.y + (jet ? 35 : 60), target.z + (tank ? 65 : 100));
          model.visible = true;
          u.next = now + (jet ? 0.65 : 3);
          u.angle = Math.atan2(p.x - target.x, p.z - target.z);
        }
        const dx = target.x - p.x,
          dz = target.z - p.z,
          d = Math.hypot(dx, dz);
        if (d > (jet ? 1500 : 550)) {
          model.visible = false;
          return;
        }
        const heading = Math.atan2(-dx, -dz);
        if (tank) {
          const travel = Math.min(13 * dt, Math.max(0, d - 32));
          const next = clear(p.x - Math.sin(heading) * travel, p.z - Math.cos(heading) * travel);
          p.set(next.x, ground(next.x, next.z), next.z);
          model.rotation.y = heading;
        } else if (jet) {
          if (d > 80) {
            const error = Math.atan2(Math.sin(heading - u.angle), Math.cos(heading - u.angle));
            u.angle += Math.max(-1.55 * dt, Math.min(1.55 * dt, error));
            model.rotation.z = -0.8 * Math.sin(error);
          }
          const speed = 190 * dt;
          p.x -= Math.sin(u.angle) * speed;
          p.z -= Math.cos(u.angle) * speed;
          p.y = Math.max(ground(p.x, p.z) + 32, p.y + Math.max(-65 * dt, Math.min(65 * dt, target.y + 20 - p.y)));
          model.rotation.y = u.angle;
        } else {
          const a = now * 0.32;
          const tx = target.x + Math.cos(a) * 42,
            tz = target.z + Math.sin(a) * 42;
          const f = Math.min(1, dt * 1.4, (48 * dt) / Math.max(1, Math.hypot(tx - p.x, tz - p.z)));
          p.x += (tx - p.x) * f;
          p.z += (tz - p.z) * f;
          p.y = Math.max(ground(p.x, p.z) + 36, p.y + Math.max(-12 * dt, Math.min(12 * dt, target.y + 42 - p.y)));
          model.rotation.y = heading;
          model.getObjectByName("mainRotor")!.rotation.y += 27 * dt;
        }
        marks.push({ x: p.x, z: p.z, shape: tank ? "square" : "plane", size: 5, colour: "#ff573e", label: kind });
        if (Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z) > (jet ? 260 : 95) || !visible(p.x, p.z, target.x, target.z)) return;
        spotted = true;
        if (now >= u.next && (stars >= 4 || jet) && (!jet || Math.cos(heading - u.angle) > 0.85)) {
          u.next = now + (tank ? 4 : 2);
          shoot({ x: p.x, y: p.y + (tank ? 2 : 0), z: p.z }, tank ? 18 : 7);
        }
      });
      if (spotted) last = { x: target.x, z: target.z };
      if (last) marks.unshift({ ...last, shape: "search", size: 60 + stars * 14, colour: seen || spotted ? "#f34c48" : "#f6b33d" });
      return spotted;
    },
  };
}
