import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three";
import { releaseWreck, setWrecked } from "../world/wreck";
import { inPoly } from "../world/publicLand";
import type { Airfield } from "../world/world";
import { homeField } from "./homeField";
import { type Aircraft, meetObstacles, newAircraft, nozzlesDown, stepAircraft } from "./flight";
import { PLANE_THROWN_OFF, buildPlaneMesh, showGear, spinPropeller, swivelNozzles } from "./planeMesh";
import { showNitro } from "../player/nitroFx";
import { AIRFIELD, type Plane, newFlight, stepPlane } from "./planes";
import { AIRCRAFT, type AircraftKind } from "./types";

/** Aircraft out of Llanbedr at a time (light aircraft mostly, now and then an airliner). */
export const FLIGHTS = 6;
/** The airfield's aircraft: a dozen at most, at least four standing ready, another wheeled out every 20 s while short. */
export const FLEET_MAX = 12;
export const KEEP_READY = 4;
export const RESTOCK_EVERY = 20;

export type Parked = { craft: Aircraft; mesh: THREE.Group; wreckedAt?: number };
/** A wreck's middle, lying on its belly. */
const WRECK_LIFT: Record<AircraftKind, number> = { light: -0.3, twinjet: 1.2, trijet: 2, fighter: 0, jumpjet: 0 };

const lineLength = (p: number[]) => {
  let l = 0;
  for (let i = 0; i + 3 < p.length; i += 2) l += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
  return l;
};
const polyArea = (p: number[]) => {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += (p[j] + p[i]) * (p[j + 1] - p[i + 1]);
  return Math.abs(a / 2);
};
const centroidOf = (p: number[]) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) {
    x += p[i] / (p.length / 2);
    z += p[i + 1] / (p.length / 2);
  }
  return { x, z };
};

/**
 * The region's airfield as mapped, and its aircraft (none without one): the flights in and out (rolling from the end of its
 * longest runway), the fleet parked on its main apron and outside its hangars (wheeled out again as
 * they're taken), and the wrecks of those that come down. The web game and the native ports both run it;
 * each draws explosions and fire its own way (`onCrash`).
 */
export function createAirport(field: Airfield | undefined, airGround: (x: number, z: number) => number, add: (o: THREE.Object3D) => void, remove: (o: THREE.Object3D) => void, nowSeconds: number) {
  // (the region's own, of all those mapped: Llanbedr, not RAF Valley)
  if (field) field = homeField(field, AIRFIELD);
  if (field?.runways.length) {
    const main = field.runways.reduce((a, b) => (lineLength(a.points) >= lineLength(b.points) ? a : b)).points;
    const end = main.length - 2;
    Object.assign(AIRFIELD, { x: main[0], z: main[1], heading: Math.atan2(-(main[end] - main[0]), -(main[end + 1] - main[1])) });
  }
  // an aircraft (or its wreck) gone for good: off the scene, and its geometry and materials (each its own) freed
  const drop = (mesh: THREE.Object3D) => {
    remove(mesh);
    releaseWreck(mesh); // a wreck's own materials back, its charred copies freed
    mesh.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) mat.dispose();
    });
  };
  // the flights: a take-off every half minute or so
  const flights: { plane: Plane; mesh: THREE.Group; waitUntil: number }[] = [];
  /** The flight's mesh, rebuilt when the next flight is a different kind. */
  const flightMesh = (f: { plane: Plane; mesh?: THREE.Group }) => {
    if (f.mesh?.userData.kind === f.plane.kind) return f.mesh;
    if (f.mesh) drop(f.mesh);
    const mesh = buildPlaneMesh(f.plane.kind);
    mesh.userData.kind = f.plane.kind;
    mesh.visible = false;
    add(mesh);
    return mesh;
  };
  // (none with no airfield: a region without one has nothing flying from it)
  for (let k = 0; k < (field ? FLIGHTS : 0); k++) {
    const plane = newFlight(k, Math.random);
    flights.push({ plane, mesh: flightMesh({ plane }), waitUntil: nowSeconds + k * 25 });
  }
  const mainApron = field?.aprons.length ? field.aprons.reduce((a, b) => (polyArea(a) >= polyArea(b) ? a : b)) : undefined;
  const apron = mainApron ? centroidOf(mainApron) : { x: AIRFIELD.x + Math.cos(AIRFIELD.heading) * 45, z: AIRFIELD.z - Math.sin(AIRFIELD.heading) * 45 };
  // where aircraft are parked: a row on the main apron, and one outside each hangar's doors
  const parkingSlots: { x: number; z: number; heading: number; kind: AircraftKind }[] = [];
  {
    const faceRunway = (x: number, z: number) => Math.atan2(-(AIRFIELD.x - x), -(AIRFIELD.z - z));
    if (mainApron) {
      // the biggest first, wherever its wings clear the apron's edges and the others already placed:
      // a wide-body, a twin-jet, then light aircraft
      const c = centroidOf(mainApron);
      const want: AircraftKind[] = ["trijet", "twinjet", "fighter", "jumpjet", "light", "light", "light"];
      const placed: { x: number; z: number; r: number }[] = [];
      for (const kind of want) {
        const r = AIRCRAFT[kind].span / 2 + 2;
        let best: { x: number; z: number; d: number } | undefined;
        for (let dx = -80; dx <= 80; dx += 4)
          for (let dz = -60; dz <= 60; dz += 4) {
            const x = c.x + dx, z = c.z + dz;
            const fits = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]].every(([ox, oz]) => inPoly(mainApron, x + ox, z + oz));
            if (!fits || placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r)) continue;
            const d = Math.hypot(dx, dz) + (kind === "light" ? 0 : -Math.abs(dx)); // big ones to the ends, small in the middle
            if (!best || d < best.d) best = { x, z, d };
          }
        if (!best) continue;
        placed.push({ x: best.x, z: best.z, r });
        parkingSlots.push({ x: best.x, z: best.z, heading: faceRunway(best.x, best.z), kind });
      }
    }
    for (const h of field?.hangars ?? []) {
      const hc = centroidOf(h);
      const dx = apron.x - hc.x, dz = apron.z - hc.z, l = Math.hypot(dx, dz) || 1;
      const out = Math.sqrt(polyArea(h)) / 2 + 14; // just outside its doors, towards the apron
      const x = hc.x + (dx / l) * out, z = hc.z + (dz / l) * out;
      parkingSlots.push({ x, z, heading: Math.atan2(dx / l, dz / l) + Math.PI, kind: "light" }); // nose out of the hangar
    }
    if (!parkingSlots.length && field) parkingSlots.push({ x: apron.x, z: apron.z, heading: AIRFIELD.heading, kind: "light" });
  }
  // one at every spot to begin with
  const fleet: Parked[] = [];
  let lastRestock = -Infinity;
  const wheelOut = (spot: { x: number; z: number; heading: number; kind?: AircraftKind } = parkingSlots[0]) => {
    const kind = spot.kind ?? "light";
    const mesh = buildPlaneMesh(kind);
    add(mesh);
    const entry: Parked = { craft: newAircraft(spot.x, 0, spot.z, airGround, spot.heading, kind), mesh };
    fleet.push(entry);
    return entry;
  };
  for (const spot of parkingSlots) wheelOut(spot);
  // wrecks: burnt black and broken up where they came down, cleared after two minutes; and their fires
  const debris: { mesh: THREE.Group; until: number }[] = [];
  const fires: { x: number; y: number; z: number; until: number }[] = [];
  /** A plane mesh, wrecked, flat on the ground at (x, z). */
  const groundWreck = (mesh: THREE.Object3D, x: number, z: number, heading: number, seed: number, kind: AircraftKind = "light") => {
    setWrecked(mesh, true, { seed, crumple: kind === "light" ? 0.35 : 1.2, throwOff: PLANE_THROWN_OFF });
    mesh.position.set(x, airGround(x, z) + WRECK_LIFT[kind], z); // settled into the ground, not resting on its wheels
    mesh.rotation.set(-0.12, heading, 0.35);
  };
  /** Leave a burning wreck where one came down. */
  const leaveWreck = (x: number, z: number, heading: number, at: number, kind: AircraftKind = "light") => {
    const mesh = buildPlaneMesh(kind);
    groundWreck(mesh, x, z, heading, Math.round(x * 7 + z), kind);
    add(mesh);
    debris.push({ mesh, until: at + 120 });
    fires.push({ x, y: airGround(x, z), z, until: at + 45 });
  };

  let fleetSecs = 0;
  return {
    flights,
    fleet,
    parkingSlots,
    apron,
    debris,
    fires,
    wheelOut,
    groundWreck,
    leaveWreck,
    /**
     * The fleet: clear wrecks a minute old, keep enough standing ready (a dozen at most, the oldest left far
     * from `me` going first), and put each on its wheels or, wrecked, on its belly. `flying` is the one
     * you're in.
     */
    stepFleet(secs: number, me: { x: number; z: number }, flying: Aircraft | undefined) {
      const dt = Math.min(0.1, Math.max(0, secs - fleetSecs)); // (the time since the last step: the propellers' turn)
      fleetSecs = secs;
      for (let i = fleet.length - 1; i >= 0; i--) {
        const f = fleet[i];
        if (f.craft.wrecked && f.wreckedAt === undefined) f.wreckedAt = secs;
        if (f.craft.wrecked && secs - (f.wreckedAt ?? secs) > 60) {
          drop(f.mesh);
          fleet.splice(i, 1);
        }
      }
      const atSpot = (f: Parked) => parkingSlots.some((sp) => Math.hypot(f.craft.x - sp.x, f.craft.z - sp.z) < 15);
      const ready = fleet.filter((f) => f.craft !== flying && !f.craft.wrecked && f.craft.grounded && atSpot(f)).length;
      if (ready < KEEP_READY && secs - lastRestock > RESTOCK_EVERY) {
        const free = parkingSlots.find((sp) => !fleet.some((f) => Math.hypot(f.craft.x - sp.x, f.craft.z - sp.z) < 12));
        if (free) {
          lastRestock = secs;
          if (fleet.length >= FLEET_MAX) {
            const k = fleet.findIndex((f) => f.craft !== flying && Math.hypot(f.craft.x - me.x, f.craft.z - me.z) > 300);
            if (k >= 0) {
              drop(fleet[k].mesh);
              fleet.splice(k, 1);
            }
          }
          wheelOut(free);
        }
      }
      for (const f of fleet) {
        const a = f.craft;
        if (a.wrecked) {
          // down: burnt and broken where it hit, on the ground (not hanging where it stopped, in one piece)
          if (!f.mesh.userData.downed) {
            f.mesh.userData.downed = true;
            groundWreck(f.mesh, a.x, a.z, a.heading, Math.round(a.x * 3 + a.z), a.kind);
            fires.push({ x: a.x, y: airGround(a.x, a.z), z: a.z, until: secs + 45 });
          }
          continue;
        }
        f.mesh.position.set(a.x, a.y, a.z);
        f.mesh.rotation.set(a.pitch, a.heading, -a.roll, "YXZ"); // (heading, then pitch, then roll: as flight.ts reads them back from its attitude)
        spinPropeller(f.mesh, a.throttle > 0 || a.speed > 1 ? Math.max(0.1, a.throttle) : 0, dt);
        swivelNozzles(f.mesh, nozzlesDown(a));
        showGear(f.mesh, !a.gearUp);
        showNitro(f.mesh, !!a.boosting, secs);
      }
    },
    /** The flights: on with their runs, a wreck where one comes down (`onCrash` for the rest), the next sent out. */
    stepFlights(dt: number, secs: number, me: { x: number; y: number; z: number }, onCrash: (x: number, y: number, z: number) => void) {
      for (const f of flights) {
        if (secs < f.waitUntil) continue;
        const ev = stepPlane(f.plane, dt, me, airGround);
        f.mesh.visible = f.plane.phase !== "wreck" && f.plane.phase !== "landed";
        f.mesh.position.set(f.plane.x, f.plane.y + AIRCRAFT[f.plane.kind].gear, f.plane.z);
        f.mesh.rotation.set(f.plane.phase === "dive" ? -0.5 : 0, f.plane.heading, 0);
        spinPropeller(f.mesh, 1, dt);
        if (ev === "crash") {
          onCrash(f.plane.x, f.plane.y, f.plane.z);
          leaveWreck(f.plane.x, f.plane.z, f.plane.heading, secs, f.plane.kind);
        }
        if (f.plane.phase === "landed" || f.plane.phase === "wreck") {
          f.plane = newFlight(0, Math.random);
          f.mesh = flightMesh(f);
          f.waitUntil = secs + (ev === "crash" ? 45 : 8);
          f.mesh.visible = false;
        }
      }
    },
    /** Clear wrecks two minutes old, and fires that have burnt out. */
    stepWrecks(secs: number) {
      for (let i = debris.length - 1; i >= 0; i--) {
        if (secs < debris[i].until) continue;
        drop(debris[i].mesh);
        debris.splice(i, 1);
      }
      for (let i = fires.length - 1; i >= 0; i--) if (secs >= fires[i].until) fires.splice(i, 1);
    },
  };
}

/** A grounded, sound aircraft of `fleet` within reach of you on foot at (x, y, z), if any. */
export function planeInReach(fleet: Parked[], x: number, y: number, z: number): Parked | undefined {
  let best: Parked | undefined;
  let bestD = Infinity;
  for (const f of fleet) {
    const a = f.craft;
    const type = AIRCRAFT[a.kind];
    if (a.wrecked || !a.grounded || Math.abs(y - (a.y - type.gear)) > 3) continue;
    const d = Math.hypot(x - a.x, z - a.z);
    if (d < Math.max(7, type.length * 0.45) && d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

/** Where you climb out of `a`: clear of the fuselage, ahead of the wing on the big ones. */
export function besidePlane(a: Aircraft): { x: number; z: number } {
  const out = a.kind === "light" ? 4 : AIRCRAFT[a.kind].length * 0.08 + 4;
  const fwd = a.kind === "light" ? 0 : AIRCRAFT[a.kind].length * 0.3;
  return { x: a.x + Math.cos(a.heading) * out - Math.sin(a.heading) * fwd, z: a.z - Math.sin(a.heading) * out - Math.cos(a.heading) * fwd };
}

/** The input a plane you've bailed out of flies on with: throttle back, nose dropping, banking. */
const UNPILOTED = { throttle: -0.3, pitch: -0.12, roll: 0.15, yaw: 0 };
const ROLLING = { throttle: -0.5, pitch: 0, roll: 0, yaw: 0 }; // (left on the ground, its throttle falls shut)

/**
 * A plane you've bailed out of, a step on: in the air it flies on till it comes down ("crash", wrecked); on the ground
 * it rolls on till it stops ("stopped", as good as parked) or runs into something. `into`: what it has met, if anything
 * (flight.ts meetObstacles), `wet` whether it's over water.
 */
export function stepUnpiloted(a: Aircraft, dt: number, ground: (x: number, z: number) => number, into: () => { x: number; z: number } | undefined, wet: () => boolean,
  trees?: (from: {x:number;y:number;z:number}) => void): "crash" | "stopped" | undefined {
  if (a.caught) return "stopped";
  const rolling = a.grounded;
  const from = {x:a.x, y:a.y, z:a.z};
  let ev = stepAircraft(a, rolling ? ROLLING : UNPILOTED, dt, ground);
  trees?.(from);
  if (a.caught) return "stopped";
  ev = meetObstacles(a, ev, into(), wet());
  if (ev === "crash" || a.wrecked || (!rolling && a.grounded)) {
    a.wrecked = true;
    return "crash";
  }
  if (rolling && a.grounded && Math.abs(a.speed) < 0.3) {
    a.speed = a.throttle = 0;
    return "stopped";
  }
  return undefined;
}

/** An aircraft's velocity, m/s: what you leave it with. */
export function velocityOf(a: Aircraft): { x: number; y: number; z: number } {
  const c = Math.cos(a.pitch), v = a.speed;
  return { x: -Math.sin(a.heading) * c * v, y: a.grounded ? 0 : a.climb, z: -Math.cos(a.heading) * c * v };
}

export function buildEjectionSeat() {
  const seat = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color:0x333a3d, roughness:0.52 });
  const pad = new THREE.MeshStandardMaterial({ color:0x454a32 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.51,0.95,0.14),frame);
  back.position.set(0,1.27,0.21);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.52,0.12,0.55),pad);
  base.position.set(0,0.76,-0.02);
  const rest = new THREE.Mesh(new THREE.BoxGeometry(0.34,0.3,0.21),pad);
  rest.position.set(0,1.66,0.17);
  seat.add(back,base,rest);
  seat.visible = false;
  return seat;
}

/** A parachute: an orange dome with a white band, and its lines down to you. */
export function buildCanopy(): THREE.Group {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4),
    new THREE.MeshStandardMaterial({ color: 0xe8662a, roughness: 0.7, side: THREE.DoubleSide }),
  );
  dome.position.y = 4.2;
  dome.scale.y = 0.55;
  const stripe = new THREE.Mesh(new THREE.SphereGeometry(3.22, 16, 2, 0, Math.PI * 2, Math.PI / 6, Math.PI / 12), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  stripe.position.y = 4.2;
  stripe.scale.y = 0.55;
  // Native captures triangle meshes. Batch the risers and suspension
  // lines together and anchor them to the actual edge of the scaled dome.
  const lines: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0,1,0);
  function cord(from: THREE.Vector3, to: THREE.Vector3, radius: number) {
    const axis = to.clone().sub(from);
    const mesh = new THREE.CylinderGeometry(radius,radius,axis.length(),5,1,true);
    mesh.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,axis.normalize()));
    mesh.translate((from.x+to.x)/2,(from.y+to.y)/2,(from.z+to.z)/2);
    lines.push(mesh);
  }
  const rim = Math.PI/2.4, r = 3.2*Math.sin(rim);
  for (const side of [-1,1]) {
    const grip = new THREE.Vector3(side*0.33,2.07,0);
    cord(new THREE.Vector3(side*0.18,1.33,0.05),grip,0.018);
    for (let k=0;k<8;k++) {
      const angle = (k-3.5)*Math.PI/8;
      cord(grip,new THREE.Vector3(side*r*Math.cos(angle),4.2+1.76*Math.cos(rim),r*Math.sin(angle)),0.007);
    }
  }
  g.add(dome,stripe,new THREE.Mesh(mergeGeometries(lines),new THREE.MeshStandardMaterial({color:0x393639})));
  g.visible = false;
  return g;
}

/** God Mode's (and the console's) aircraft, by what you ask for. */
export const PLANE_SPAWNS: Record<string, AircraftKind> = { plane: "light", jet: "twinjet", widebody: "trijet", fighter: "fighter", jumpjet: "jumpjet", vtol: "jumpjet" };

/**
 * An aircraft wheeled out ahead of you (at x, z, facing `heading`), far enough off for its size: what to
 * say, or undefined if `what` isn't an aircraft. Shared by the web game and the native ports.
 */
export function spawnPlane(
  wheelOut: (spot: { x: number; z: number; heading: number; kind?: AircraftKind }) => void,
  x: number,
  z: number,
  heading: number,
  what: string,
): string | undefined {
  const kind = PLANE_SPAWNS[what];
  if (!kind) return undefined;
  const type = AIRCRAFT[kind];
  const d = Math.round(10 + Math.max(type.length, type.span) / 2);
  wheelOut({ x: x - Math.sin(heading) * d, z: z - Math.cos(heading) * d, heading, kind });
  return `${type.name[0].toUpperCase()}${type.name.slice(1)} · ${d} m ahead`;
}
