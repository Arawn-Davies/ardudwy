import { finish, type Job } from "../shared/slices";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CAR_KINDS, carKindFor } from "../player/carKinds";
import { SEA_LEVEL } from "../shared/look";
import type { Road } from "../world/roads";
import { type DriveGraph, type Vehicle, buildDriveGraph, densityAt, spawnVehicle, driveGraphJob, stepTraffic, vehiclePose } from "./traffic";
import { carBodyGeometry, carGlassGeometry } from "../player/carMesh";

/** Cars about at once, at the busiest. */
export const MAX_TRAFFIC = 36;
export { TRAFFIC_RADIUS } from "./traffic";
/** Metres from a car in the traffic within which you can take it. */
export const STEAL_REACH = 3.2;
/** Metres: cars further than this from you are taken off. */
export const TRAFFIC_NEAR = 650;

export type TrafficPose = { x: number; z: number; heading: number };

/**
 * Traffic: cars on the public roads, more by day and at rush hour, few at night, coming and going out
 * of sight, drawn as four instanced meshes (body, cabin, wheels, lamps). The web game and the native
 * ports both drive it, so the two keep the same traffic.
 */
/** `groundHeight` takes a car's own height (as it was drawn last): on a bridge's deck over a lane it stays on it. */
/** A family car in the traffic, life-size (about 4.3 x 1.8 m): the player's hatchback's shapes (player/carMesh.ts, a
 * Micra's 3.8 x 1.67 m) stretched, with its wheels (a 2.65 m wheelbase) and headlamps. */
export function trafficShapes(): { body: THREE.BufferGeometry; glass: THREE.BufferGeometry; wheels: THREE.BufferGeometry; lamps: THREE.BufferGeometry } {
  const stretch = [1.8 / 1.67, 1.0, 4.3 / 3.8] as const;
  const body = carBodyGeometry().scale(...stretch);
  body.computeBoundingBox();
  const nose = body.boundingBox!.min.z;
  const TYRE = 0.31, AXLE = 2.65 / 2;
  // Four separate tyres, alloy faces, rear lights and plates batched in
  // the existing wheel and cabin draws. Traffic still costs four instanced draws.
  const details: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const rgb = new Float32Array(g.getAttribute("position").count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    g.deleteAttribute("uv");
    details.push(g);
  };
  const rear = body.boundingBox!.max.z;
  for (const side of [-1, 1]) {
    for (const z of [-AXLE, AXLE]) {
      add(new THREE.CylinderGeometry(TYRE, TYRE, 0.19, 16).rotateZ(Math.PI / 2).translate(side * 0.79, TYRE, z), 0x16171a);
      add(new THREE.RingGeometry(0.055, 0.191, 16).rotateY(side * Math.PI / 2).translate(side * 0.89, TYRE, z), 0x9fa5a9);
    }
  }
  const wheels = mergeGeometries(details);
  details.length = 0;
  // Shadow line at the sill, mirror housings and a recessed lower grille.
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.05, 0.045, 1.84).translate(side * 0.85, 0.28, 0), 0x292a2b);
    add(new THREE.SphereGeometry(1, 6, 4).scale(0.105, 0.06, 0.084).translate(side * 0.936, 1, -0.75), 0x25282a);
  }
  add(new THREE.BoxGeometry(0.78, 0.13, 0.07).translate(0, 0.32, nose + 0.025), 0x17191b);
  add(new THREE.BoxGeometry(0.51, 0.11, 0.035).translate(0, 0.46, nose), 0xeeeada);
  add(carGlassGeometry().scale(...stretch), 0x1c2630);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.26, 0.125, 0.135).translate(side * 0.615, 0.68, rear - 0.093), 0xa20f14);
  }
  add(new THREE.BoxGeometry(0.51, 0.113, 0.025).translate(0, 0.43, rear), 0xf1c537);
  const l = new THREE.BoxGeometry(0.32, 0.14, 0.05);
  return {
    body,
    glass: mergeGeometries(details),
    wheels,
    lamps: mergeGeometries([l.clone().translate(-0.6, 0.64, nose + 0.01), l.clone().translate(0.6, 0.64, nose + 0.01)])!,
  };
}

export function createTraffic(roads: Road[], groundHeight: (x: number, z: number, y?: number) => number) {
  let driveGraph = buildDriveGraph(roads);
  /** The road points with a way on, by 256 m tile, for spawning near you and finding the nearest. */
  function* tilesOf(graph: DriveGraph): Job<Map<string, number[]>> {
    const tiles = new Map<string, number[]>();
    for (let n = 0; n < graph.count; n++) {
      if (n && n % 1000 === 0) yield;
      if (!graph.neighbours(n).length) continue;
      const key = `${Math.floor(graph.x(n) / 256)}_${Math.floor(graph.z(n) / 256)}`;
      const list = tiles.get(key);
      if (list) list.push(n);
      else tiles.set(key, [n]);
    }
    return tiles;
  }
  let driveNodesByTile = finish(tilesOf(driveGraph));
  /** The road point nearest (x, z) in its tile or those round it, if there's one. */
  const nearest = (x: number, z: number): number | undefined => {
    const tx = Math.floor(x / 256), tz = Math.floor(z / 256);
    let best: number | undefined, bestD = Infinity;
    for (let i = tx - 1; i <= tx + 1; i++)
      for (let j = tz - 1; j <= tz + 1; j++)
        for (const n of driveNodesByTile.get(`${i}_${j}`) ?? []) {
          const d = (driveGraph.x(n) - x) ** 2 + (driveGraph.z(n) - z) ** 2;
          if (d < bestD || (d === bestD && n < best!)) (bestD = d), (best = n);
        }
    return best;
  };
  const vehicles: Vehicle[] = [];
  let poses: TrafficPose[] = [];
  const shapes = trafficShapes();
  const body = new THREE.InstancedMesh(shapes.body, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide }), MAX_TRAFFIC);
  const cabin = new THREE.InstancedMesh(shapes.glass, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.5 }), MAX_TRAFFIC);
  const wheels = new THREE.InstancedMesh(shapes.wheels, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }), MAX_TRAFFIC);
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0x000000 });
  const lamps = new THREE.InstancedMesh(shapes.lamps, headlightMat, MAX_TRAFFIC);
  const meshes = [body, cabin, wheels, lamps];
  for (const m of meshes) {
    m.count = 0;
    m.castShadow = true;
    m.frustumCulled = false;
    m.name = "traffic";
  }
  let spawnAt = 0;
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), POS = new THREE.Vector3(), COLOUR = new THREE.Color();

  return {
    /** The roads driven, as a graph (made anew by setRoads). */
    get driveGraph() {
      return driveGraph;
    },
    /**
     * The roads given again (a sector of the map come or gone): the graph made anew, and each car put on the new
     * roads' nearest point to where it was, heading on along them (it moves no more than a road point's spacing).
     */
    setRoads(next: Road[]) {
      finish(this.setRoadsJob(next));
    },
    /** setRoads a few roads at a time (slices.ts): the cars keep to the old ones until the new are ready. */
    *setRoadsJob(next: Road[]): Job {
      const graph = yield* driveGraphJob(next);
      const tiles = yield* tilesOf(graph);
      const was = driveGraph;
      driveGraph = graph;
      driveNodesByTile = tiles;
      for (let i = vehicles.length - 1; i >= 0; i--) {
        const v = vehicles[i];
        const at = vehiclePose(v, was);
        const n = nearest(at.x, at.z);
        const on = n === undefined ? [] : driveGraph.neighbours(n);
        if (n === undefined || !on.length) {
          vehicles.splice(i, 1);
          continue;
        }
        // (on towards the neighbour most nearly the way it was heading)
        const fx = -Math.sin(at.heading), fz = -Math.cos(at.heading);
        let to = on[0], best = -Infinity;
        for (const m of on) {
          const dx = driveGraph.x(m) - driveGraph.x(n), dz = driveGraph.z(m) - driveGraph.z(n), l = Math.hypot(dx, dz) || 1;
          if ((dx * fx + dz * fz) / l > best) {
            best = (dx * fx + dz * fz) / l;
            to = m;
          }
        }
        v.from = n;
        v.to = to;
        v.along = 0;
      }
      poses = vehicles.map((v) => vehiclePose(v, driveGraph));
    },
    vehicles,
    meshes,
    headlightMat,
    /** Where each car is, as of the last step. */
    poses: () => poses,
    /** Take a car out of the traffic (you've taken it). */
    remove(i: number) {
      vehicles.splice(i, 1);
      poses.splice(i, 1);
    },
    /**
     * Keep the numbers to the time of day (`scale` more or fewer), bring cars on 180-550 m off and take
     * them off well away and out of sight, then drive them round `inTheWay` and pose them.
     */
    step(o: {
      me: { x: number; z: number };
      camera: { x: number; z: number };
      minutes: number;
      scale: number;
      inTheWay: { x: number; z: number }[];
      dt: number;
      now: number; // seconds
      lampsOn: boolean;
      random?: () => number;
    }) {
      const random = o.random ?? Math.random;
      const { me } = o;
      const want = Math.min(vehicles.length + 3, Math.round(MAX_TRAFFIC * densityAt(o.minutes) * o.scale), MAX_TRAFFIC);
      for (let i = vehicles.length - 1; i >= 0; i--) {
        const p = vehiclePose(vehicles[i], driveGraph);
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        const seen = Math.hypot(o.camera.x - p.x, o.camera.z - p.z) < 200;
        if (d > TRAFFIC_NEAR || (vehicles.length > want + 2 && d > 250 && !seen)) vehicles.splice(i, 1);
      }
      if (o.now > spawnAt && vehicles.length < want && driveNodesByTile.size) {
        spawnAt = o.now + 0.4;
        // a road point 180-550 m off: drawn from the tiles round about (the whole map is far too big to
        // pick from at random), a few tries
        const tx = Math.floor(me.x / 256), tz = Math.floor(me.z / 256);
        const near: number[][] = [];
        for (let i = tx - 3; i <= tx + 3; i++)
          for (let j = tz - 3; j <= tz + 3; j++) {
            const list = driveNodesByTile.get(`${i}_${j}`);
            if (list) near.push(list);
          }
        for (let tries = 0; tries < 6 && near.length; tries++) {
          const list = near[Math.floor(random() * near.length)];
          const n = list[Math.floor(random() * list.length)];
          const d = Math.hypot(driveGraph.x(n) - me.x, driveGraph.z(n) - me.z);
          if (d > 180 && d < 550) {
            const next = driveGraph.neighbours(n);
            const v = spawnVehicle(driveGraph, n, next[Math.floor(random() * next.length)], random);
            v.kind = carKindFor(random());
            vehicles.push(v);
            break;
          }
        }
      }
      stepTraffic(vehicles, driveGraph, o.dt, random, o.inTheWay);
      poses = vehicles.map((v) => vehiclePose(v, driveGraph));
      poses.forEach((p, i) => {
        Q.setFromAxisAngle(UP, p.heading);
        const sc = CAR_KINDS[vehicles[i].kind ?? "hatchback"].scale;
        const y = Math.max(groundHeight(p.x, p.z, vehicles[i].y), SEA_LEVEL);
        vehicles[i].y = y;
        M4.compose(POS.set(p.x, y, p.z), Q, ONE.set(sc[0], sc[1], sc[2]));
        for (const m of meshes) m.setMatrixAt(i, M4);
        body.setColorAt(i, COLOUR.setHex(vehicles[i].colour));
      });
      for (const m of meshes) {
        m.count = vehicles.length;
        m.instanceMatrix.needsUpdate = true;
      }
      if (body.instanceColor) body.instanceColor.needsUpdate = true;
      headlightMat.emissive.setHex(o.lampsOn ? 0xfff0c0 : 0x000000);
      headlightMat.emissiveIntensity = o.lampsOn ? 3 : 0;
      return poses;
    },
  };
}
