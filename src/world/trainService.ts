import * as THREE from "three";
import { SEA_LEVEL } from "../shared/look";
import { BRAKE, DWELL, LINE_SPEED, type Railway, type Train, newTrain, roadAt, roadOf, stepTrain } from "./railway";
import { FOLLOW_GAP, crowdsSight, limits, meetingInSight, resolve, sightWindow } from "./signalling";
import { alongAfter, servicesAround, type servicesFor, timeAt } from "./timetable";

/** Metres: one car of the two-car diesel unit. */
export const CAR_LENGTH = 23;

/**
 * One car of the two-car diesel unit, its front along -Z: its body's section (straight sides, a curved roof)
 * along its length, the red stripe, the window band (`trainWindows`: lit after dark), two doors a side, the
 * underframe and two bogies on their wheels; on the front car, a nose sloping back to the cab's screen, in the
 * yellow warning paint, with its lights.
 */
export function buildTrainCar(front: boolean): THREE.Group {
  const g = new THREE.Group();
  const len = CAR_LENGTH - 0.6, W = 2.8, FLOOR = 1.0, TOP = 3.85;
  const grey = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.4, metalness: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb8202a, roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.1, metalness: 0.5, emissive: 0x000000 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x6a6e73, roughness: 0.4, metalness: 0.7 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c21a, roughness: 0.5 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0x605a40 });
  const doorM = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.5 });
  const named = <T extends THREE.Object3D>(o: T, name: string) => ((o.name = name), o);
  // the body: its section extruded along it (the section's x across, y up)
  const section = new THREE.Shape();
  section.moveTo(-W / 2 + 0.05, FLOOR);
  section.lineTo(W / 2 - 0.05, FLOOR);
  section.lineTo(W / 2, 3.0);
  section.quadraticCurveTo(W / 2 - 0.1, TOP - 0.05, 0, TOP);
  section.quadraticCurveTo(-W / 2 + 0.1, TOP - 0.05, -W / 2, 3.0);
  section.closePath();
  const noseLen = front ? 1.6 : 0;
  const bodyG = new THREE.ExtrudeGeometry(section, { depth: len - noseLen, bevelEnabled: false, curveSegments: 6 });
  bodyG.translate(0, 0, -(len / 2) + noseLen);
  bodyG.computeVertexNormals();
  g.add(new THREE.Mesh(bodyG, grey));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.35, len - noseLen), red);
  stripe.position.set(0, 1.45, noseLen / 2);
  // (its own glass: lit after dark, which the doors' panes and the cab's screen aren't)
  const windows = named(new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.8, len - 4), glass.clone()), "trainWindows");
  windows.position.set(0, 2.5, noseLen / 2);
  g.add(stripe, windows);
  // two doors a side, a quarter of the way in from each end
  const doors = named(new THREE.Group(), "doors");
  for (const s of [-1, 1]) {
    for (const z of [-len / 4, len / 4]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 1.3), doorM);
      d.position.set(s * (W / 2 + 0.03), FLOOR + 1.1, z + noseLen / 2);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.9), glass);
      pane.position.set(s * (W / 2 + 0.04), FLOOR + 1.55, z + noseLen / 2);
      doors.add(d, pane);
    }
  }
  g.add(doors);
  // the underframe and the bogies, each on four wheels
  const under = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, len - 6), dark);
  under.position.y = 0.75;
  g.add(under);
  const bogies = named(new THREE.Group(), "bogies");
  const wheelG = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 14).rotateZ(Math.PI / 2);
  for (const bz of [-len / 2 + 3.2, len / 2 - 3.2]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 2.9), dark);
    frame.position.set(0, 0.6, bz);
    bogies.add(frame);
    for (const az of [-1.05, 1.05]) {
      for (const s of [-1, 1]) {
        const w = named(new THREE.Mesh(wheelG, steel), "wheel");
        w.position.set(s * 0.72, 0.42, bz + az);
        bogies.add(w);
      }
    }
  }
  g.add(bogies);
  if (front) {
    // the nose: from the floor sloping back to the roof, yellow; the cab's screen in it, the lights below
    const nose = new THREE.Shape();
    nose.moveTo(0, FLOOR);
    nose.lineTo(noseLen, FLOOR);
    nose.lineTo(noseLen, TOP - 0.1);
    nose.lineTo(0.5, 3.1);
    nose.lineTo(0, 2.0);
    nose.closePath();
    const noseG = new THREE.ExtrudeGeometry(nose, { depth: W - 0.1, bevelEnabled: false });
    noseG.rotateY(-Math.PI / 2); // (its x along -z, extruded across)
    noseG.translate((W - 0.1) / 2, 0, -len / 2);
    noseG.computeVertexNormals();
    const noseMesh = new THREE.Mesh(noseG, yellow);
    noseMesh.name = "nose";
    g.add(noseMesh);
    const screen = named(new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, 0.9, 0.05), glass), "cabScreen");
    screen.position.set(0, 2.65, -len / 2 + 0.28);
    screen.rotation.x = 0.55;
    g.add(screen);
    const heads = named(new THREE.Group(), "headlights");
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.2, 0.05), lamp);
      h.position.set(s * 0.9, 1.55, -len / 2 - 0.01);
      heads.add(h);
    }
    g.add(heads);
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}

/** A train on the line: its state, its cars, its service, and `order`, when that service left (minutes): the later waits. */
export type RunningTrain = {
  t: Train;
  cars: THREE.Group[];
  done?: boolean;
  service?: string;
  order: number;
  /** Seconds it's stood held at a signal out of sight: at JUMP_AFTER it goes on past what you can see. */
  held?: number;
};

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

/** Metres a train being sent out is moved back along its run at a time, out of a meeting in sight. */
const BACK_OFF = 200;
/** Real seconds a train stands held out of sight before it goes on past what you can see (two minutes: at one,
 * held trains jumped before the way cleared, and from Harlech you saw one up train a day; trainService.test.ts). */
export const JUMP_AFTER = 120;
/** Metres past the edge of sight a train that's gone on is put. */
const JUMP_CLEAR = 100;

export function createTrainService(rail: Railway, railHeight: (x: number, z: number) => number, add: (car: THREE.Group) => void) {
  const trains: RunningTrain[] = [];
  const sent = new Set<string>(); // services already under way today
  const pose = (k: number, car: number) => {
    const t = trains[k].t;
    // the front car leads in the direction of travel
    const along = t.along + t.dir * (car === 0 ? CAR_LENGTH / 2 : -CAR_LENGTH / 2);
    // on its own road through a passing loop (keeping left), else the line's
    const p = roadAt(rail, along, roadOf(rail, along, t.dir));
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
    dispatch(day: number, minutes: number, viewer?: { x: number; z: number }) {
      const window = sightWindow(rail, viewer);
      const replaced: { svc: ReturnType<typeof servicesFor>[number]; minutesIn: number }[] = [];
      for (const svc of servicesAround(day, rail)) {
        const leaves = svc.depart + svc.delay;
        const runFor = (timeAt(svc, rail, svc.dir === 1 ? rail.stations[rail.stations.length - 1].name : rail.stations[0].name) ?? svc.depart) - svc.depart;
        if (sent.has(svc.id) || minutes < leaves || minutes > leaves + runFor) continue;
        const minutesIn = minutes - leaves; // already on its way when the game began
        if (!svc.replaced) {
          // (where the timetable has it: running, and stood at each station it's passed; but further back along
          // its run, out of a meeting in sight with a train coming the other way; back past its start, it
          // hasn't left yet, and goes when it's clear)
          let along = Math.min(rail.length, Math.max(0, alongAfter(svc, rail, minutesIn * 2)));
          const live = trains.filter((x) => !x.done).map((x) => x.t);
          const meets = (a: number) => {
            const c = newTrain(a, svc.dir);
            return crowdsSight(c, live, window) || live.some((o) => meetingInSight(rail, c, o, window));
          };
          while (meets(along) && along >= 0 && along <= rail.length) along -= svc.dir * BACK_OFF;
          if (along < 0 || along > rail.length) continue;
          sent.add(svc.id);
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
            slot.order = leaves;
            slot.cars.forEach((c) => (c.visible = true));
          } else {
            const cars = [buildTrainCar(true), buildTrainCar(false)];
            cars.forEach(add);
            trains.push({ t: placed(), cars, service: svc.id, order: leaves });
          }
        } else {
          sent.add(svc.id);
          replaced.push({ svc, minutesIn });
        }
      }
      return replaced;
    },
    /**
     * Run each train on for `dt` seconds and put its cars on the line, windows lit after dark. A run is
     * over at the end of the line (unless `keep(k)`, someone riding it). Returns each train's event.
     */
    step(dt: number, lampsOn: boolean, keep: (k: number) => boolean = () => false, viewer?: { x: number; z: number }) {
      // the signals (signalling.ts), from where you are: a meeting in sight resolved (the later service moved
      // back out of sight, or its run over), then how far each may go
      const window = sightWindow(rail, viewer);
      const live = trains.map((tr, k) => ({ tr, k })).filter(({ tr }) => !tr.done);
      for (const g of resolve(rail, live.map(({ tr }) => tr), window)) {
        const { tr, k } = live[g];
        if (keep(k)) continue;
        tr.done = true;
        tr.cars.forEach((c) => (c.visible = false));
      }
      const running = live.filter(({ tr }) => !tr.done);
      const limit = new Map<number, number | undefined>();
      limits(rail, running.map(({ tr }) => tr), window).forEach((l, i) => limit.set(running[i].k, l));
      return trains.map((tr, k) => {
        const { t, cars } = tr;
        if (tr.done) return undefined;
        const ev = stepTrain(t, rail, dt, limit.get(k));
        // held out of sight a while: it goes on, out of sight the far side of what you can see (the line can't
        // pass a train each way every hour through two loops; what isn't seen can't be seen to skip)
        const l = limit.get(k);
        const out = window && (t.along < window[0] || t.along > window[1]);
        const heldHere = l !== undefined && t.speed === 0 && t.waiting <= 0 && !t.at && out && !keep(k);
        tr.held = heldHere ? (tr.held ?? 0) + dt : 0;
        if (heldHere && tr.held >= JUMP_AFTER && window && (t.dir === 1 ? t.along < window[0] : t.along > window[1])) {
          tr.held = 0;
          let to = t.dir === 1 ? window[1] + JUMP_CLEAR : window[0] - JUMP_CLEAR;
          // (clear of any train already there: a following gap from those going its way, ahead or behind, so it
          // isn't bunched at the edge and holding up the ones in sight; a train's length from those coming)
          const crowded = (a: number) => trains.some((o) => o !== tr && !o.done && Math.abs(o.t.along - a) < (o.t.dir === t.dir ? FOLLOW_GAP : 2 * CAR_LENGTH));
          while (crowded(to) && to >= 0 && to <= rail.length) to += t.dir * 2 * CAR_LENGTH;
          if (to < 0 || to > rail.length) {
            tr.done = true;
            cars.forEach((c) => (c.visible = false));
            return undefined;
          }
          t.along = to;
        }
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
