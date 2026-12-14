import * as THREE from "three";
import { SEA_LEVEL } from "../shared/look";
import { BRAKE, DWELL, LINE_SPEED, type Railway, type Train, newTrain, stepTrain, trackAt } from "./railway";
import { alongAfter, servicesAround, type servicesFor, timeAt } from "./timetable";

/** Metres: one car of the two-car diesel unit. */
export const CAR_LENGTH = 23;

/** One car of a train: grey body, red stripe, window band (lit after dark), underframe, a yellow nose on the front. */
export function buildTrainCar(front: boolean): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.0, CAR_LENGTH - 0.6), new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.4, metalness: 0.3 }));
  body.position.y = 2.0;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.35, CAR_LENGTH - 0.6), new THREE.MeshStandardMaterial({ color: 0xb8202a, roughness: 0.5 }));
  stripe.position.y = 1.0;
  const windows = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.8, CAR_LENGTH - 3), new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.1, metalness: 0.5, emissive: 0x000000 }));
  windows.position.y = 2.5;
  windows.name = "trainWindows";
  const under = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, CAR_LENGTH - 4), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }));
  under.position.y = 0.55;
  g.add(body, stripe, windows, under);
  if (front) {
    const nose = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.6, 0.6), new THREE.MeshStandardMaterial({ color: 0xf2c21a, roughness: 0.5 })); // the yellow warning front
    nose.position.set(0, 1.6, -(CAR_LENGTH / 2 - 0.2));
    g.add(nose);
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}

export type RunningTrain = { t: Train; cars: THREE.Group[]; done?: boolean; service?: string };

/**
 * The trains on the line, sent out by the timetable (a slot reused once its run is done): the web game
 * and the native ports both run them. `add` puts a new train's cars in the scene; `railHeight` is the
 * line's own height (the terrain and its bridges).
 */
/**
 * Whether (x, z) is beside a carriage posed at `p` (its centre and heading): along its 23 m length, give or
 * take 3 m, and within 6 m of its middle line. (Within 9 m of its centre missed most of a carriage, and the
 * station's own spot, where teleports put you, was out of reach of both.)
 */
export function besideCar(p: { x: number; z: number; heading: number }, x: number, z: number): boolean {
  const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
  const ax = x - p.x, az = z - p.z;
  return Math.abs(ax * fx + az * fz) <= CAR_LENGTH / 2 + 3 && Math.abs(-ax * fz + az * fx) <= 6;
}

export function createTrainService(rail: Railway, railHeight: (x: number, z: number) => number, add: (car: THREE.Group) => void) {
  const trains: RunningTrain[] = [];
  const sent = new Set<string>(); // services already under way today
  const pose = (k: number, car: number) => {
    const t = trains[k].t;
    // the front car leads in the direction of travel
    const along = t.along + t.dir * (car === 0 ? CAR_LENGTH / 2 : -CAR_LENGTH / 2);
    const p = trackAt(rail, along);
    return { ...p, heading: t.dir === 1 ? p.heading : p.heading + Math.PI };
  };
  return {
    trains,
    /** The stations along the line. */
    stations: rail.stations,
    /** Where car `car` (0 the front) of train `k` is. */
    pose,
    /**
     * Send out what's due on day `day` at `minutes`: trains for the services running, each already on its
     * way if the game began after it left. Returns the services the timetable replaced by coaches, for
     * the caller to run.
     */
    dispatch(day: number, minutes: number) {
      const replaced: { svc: ReturnType<typeof servicesFor>[number]; minutesIn: number }[] = [];
      for (const svc of servicesAround(day, rail)) {
        const leaves = svc.depart + svc.delay;
        const runFor = (timeAt(svc, rail, svc.dir === 1 ? rail.stations[rail.stations.length - 1].name : rail.stations[0].name) ?? svc.depart) - svc.depart;
        if (sent.has(svc.id) || minutes < leaves || minutes > leaves + runFor) continue;
        sent.add(svc.id);
        const minutesIn = minutes - leaves; // already on its way when the game began
        if (!svc.replaced) {
          // (where the timetable has it: running, and stood at each station it's passed)
          const along = Math.min(rail.length, Math.max(0, alongAfter(svc, rail, minutesIn * 2)));
          // stood at a station, as the timetable has it: stopped there (boardable, as the board says), not
          // passing through from rest; between stations, at speed (from rest it fell ten minutes behind)
          const placed = (): Train => {
            const t = newTrain(along, svc.dir);
            const st = rail.stations.find((x) => Math.abs(x.along - along) < 1);
            if (st) {
              t.at = st.name;
              t.waiting = DWELL / 2;
            } else {
              // at speed, but no faster than it can still stop at the next station from (placed just short of
              // one at full speed, it ran straight through)
              const ahead = rail.stations.filter((x) => (x.along - along) * svc.dir > 0.5);
              const next = svc.dir === 1 ? ahead[0] : ahead[ahead.length - 1];
              const togo = Math.abs((next ? next.along : svc.dir === 1 ? rail.length : 0) - along);
              t.speed = Math.min(LINE_SPEED * 0.8, Math.sqrt(2 * BRAKE * Math.max(0, togo - 0.5)));
            }
            return t;
          };
          const slot = trains.find((x) => x.done);
          if (slot) {
            Object.assign(slot.t, placed());
            slot.done = false;
            slot.service = svc.id;
            slot.cars.forEach((c) => (c.visible = true));
          } else {
            const cars = [buildTrainCar(true), buildTrainCar(false)];
            cars.forEach(add);
            trains.push({ t: placed(), cars, service: svc.id });
          }
        } else replaced.push({ svc, minutesIn });
      }
      return replaced;
    },
    /**
     * Run each train on for `dt` seconds and put its cars on the line, windows lit after dark. A run is
     * over at the end of the line (unless `keep(k)`, someone riding it). Returns each train's event.
     */
    step(dt: number, lampsOn: boolean, keep: (k: number) => boolean = () => false) {
      return trains.map((tr, k) => {
        const { t, cars } = tr;
        if (tr.done) return undefined;
        const ev = stepTrain(t, rail, dt);
        // at the end of the line, its run is over: the slot waits for the next service
        if (!t.at && t.waiting > 0 && (t.along <= 0.5 || t.along >= rail.length - 0.5) && !keep(k) && t.waited > 0) {
          tr.done = true;
          cars.forEach((c) => (c.visible = false));
          return undefined;
        }
        cars.forEach((g, c) => {
          const p = pose(k, c);
          g.position.set(p.x, Math.max(railHeight(p.x, p.z), SEA_LEVEL) + 0.3, p.z);
          g.rotation.y = p.heading;
          const w = g.getObjectByName("trainWindows") as THREE.Mesh;
          (w.material as THREE.MeshStandardMaterial).emissive.setHex(lampsOn ? 0xffe0a0 : 0x000000);
          (w.material as THREE.MeshStandardMaterial).emissiveIntensity = lampsOn ? 0.6 : 0;
        });
        return ev;
      });
    },
  };
}
