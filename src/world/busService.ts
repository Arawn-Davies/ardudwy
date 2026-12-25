import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildHumanFigure } from "../npc/human";
import { type Job, finish } from "../shared/slices";
import { nearestNode, routeJob } from "../npc/busroute";
import { type DriveGraph, laneOffset } from "../npc/traffic";
import type { Places } from "./districts";
import { nearestAlong, PLATFORM_WIDTH, type Railway, type Station, stationSpot } from "./railway";
import { signBoard } from "./signBoard";
import { boardFor, hhmm } from "./timetable";
import { region } from "../region/active";
import type { BusEncounter } from "../region/api";

/**
 * The buses: a stop at every station (where the rail replacement coach calls) and on the main road
 * through each town and village, with someone waiting who may have a word; the timetable you can read at
 * a stop or a station; the departure boards on the platforms; and the coaches sent out by road for the
 * trains that are cancelled. Shared by the web game and the native ports.
 */

export type BusStop = { x: number; z: number; name: string; station?: string; waiting: ReturnType<typeof buildHumanFigure>[]; spokeHour: number };

/** What people waiting at a stop say or do (the region's; a plain one if it has none). */
export const ENCOUNTERS: BusEncounter[] = region().busEncounters ?? [{ say: "Bus is late again." }];

/** m/s: how fast a replacement coach goes. */
export const COACH_SPEED = 12;
/** Seconds a coach waits at each station. */
const COACH_WAIT = 20;
/** The fare on the bus (fares.ts). */
export { BUS_FARE } from "./fares";

/**
 * The regular bus along the coast road: one from each end of the route every hour, 07:00 to 21:00, calling
 * at every stop (the stations' and the towns'). `[from, to)` are minutes into the day: the buses due to set
 * off in that time, each with its id (the day, the way it runs, its time) and which way (1: the line's order).
 */
export function busesDue(day: number, from: number, to: number): { id: string; dir: 1 | -1 }[] {
  const out: { id: string; dir: 1 | -1 }[] = [];
  for (let h = 7; h <= 21; h++)
    for (const [dir, past] of [[1, 15], [-1, 45]] as const) {
      const t = h * 60 + past;
      if (t >= from && t < to) out.push({ id: `bus:${day}:${dir}:${t}`, dir });
    }
  return out;
}

/** The stops in the order the coast road passes them (as the railway does), for the bus to call at. */
export function stopsInOrder(stops: BusStop[], rail: Railway): BusStop[] {
  return [...stops].map((s) => ({ s, at: nearestAlong(rail, s.x, s.z) })).sort((a, b) => a.at - b.at).map((p) => p.s);
}

/** BUS STOP in yellow on the road: the bay's box, the words along it. */
function stopMarking(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 480;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(255,210,63,.9)";
  g.lineWidth = 8;
  g.setLineDash([24, 16]);
  g.strokeRect(6, 6, 116, 468);
  g.fillStyle = "rgba(255,210,63,.9)";
  g.font = "bold 46px Helvetica, Arial, sans-serif";
  g.textAlign = "center";
  g.save();
  g.translate(64, 240);
  g.rotate(-Math.PI / 2);
  g.fillText("BUS STOP", 0, 16);
  g.restore();
  return new THREE.CanvasTexture(c);
}

/** A bus stop's sign: "BWS · BUS" over the stop's name, as the flag on its pole. */
function stopSign(name: string): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 320;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffd23f";
  g.fillRect(0, 0, 256, 320);
  g.fillStyle = "#1a1a1a";
  g.fillRect(14, 14, 228, 150);
  g.fillStyle = "#ffd23f";
  g.font = "bold 64px Helvetica, Arial, sans-serif";
  g.textAlign = "center";
  g.fillText("BWS", 128, 80);
  g.fillText("BUS", 128, 148);
  g.fillStyle = "#1a1a1a";
  g.font = "bold 34px Helvetica, Arial, sans-serif";
  const words = name.split(" ");
  const lines = words.length > 1 && name.length > 12 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [name];
  lines.forEach((l, k) => g.fillText(l, 128, 220 + k * 44, 236));
  return new THREE.CanvasTexture(c);
}

/**
 * Place the stops by the kerb of a plain stretch of road near each station and town, with their poles and
 * flags (merged, one mesh each) and one or two people waiting (each added with `add`).
 */
export function placeBusStops(
  stations: Station[],
  places: Places,
  graph: DriveGraph,
  ground: (x: number, z: number) => number,
  add: (o: THREE.Object3D) => void,
): { stops: BusStop[]; poles?: THREE.Mesh; flags?: THREE.Mesh } {
  const stops: BusStop[] = [];
  const wanted: { x: number; z: number; name: string; station?: string }[] = [
    ...stations.map((st) => ({ x: st.x, z: st.z, name: `${st.name} station`, station: st.name })), // (not two stops called Harlech)
    ...places.places.filter((p) => p.kind === "town" || p.kind === "village").map((p) => ({ x: p.x, z: p.z, name: p.name })),
  ];
  // the nearest point on a plain stretch of road (not a junction, where the kerb runs into the side road)
  const plainNear = (x: number, z: number) => {
    let best: number | undefined;
    let bestD = Infinity;
    for (let n = 0; n < graph.count; n++) {
      if (graph.neighbours(n).length !== 2) continue;
      const d = (graph.x(n) - x) ** 2 + (graph.z(n) - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best ?? nearestNode(graph, x, z);
  };
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6);
  const markMaterial = typeof document !== "undefined" ? new THREE.MeshBasicMaterial({ map: stopMarking(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }) : undefined;
  const flagGeo = new THREE.BoxGeometry(0.06, 0.45, 0.6);
  const poleList: THREE.BufferGeometry[] = [];
  const flagList: THREE.BufferGeometry[] = [];
  for (const w of wanted) {
    const n = plainNear(w.x, w.z);
    if (n === undefined) continue;
    const rx = graph.x(n), rz = graph.z(n);
    if (Math.hypot(rx - w.x, rz - w.z) > 400) continue; // no road anywhere near
    if (stops.some((b) => Math.hypot(b.x - rx, b.z - rz) < 150)) continue;
    // by the kerb: off the road to one side, however the road runs
    const nb = graph.neighbours(n)[0];
    const ex = nb !== undefined ? graph.x(nb) - rx : 1, ez = nb !== undefined ? graph.z(nb) - rz : 0;
    const el = Math.hypot(ex, ez) || 1;
    const out = (nb !== undefined ? graph.edge(n, nb).width : 5) / 2 + 1.5;
    const x = rx - (ez / el) * out, z = rz + (ex / el) * out;
    const y = ground(x, z);
    poleList.push(poleGeo.clone().translate(x, y + 1.35, z));
    // the flag: a proper sign, BWS · BUS and the stop's name, facing along the road (read from either way)
    if (typeof document !== "undefined") {
      const sign = signBoard(stopSign(w.name), 0.8, 1.0, { facing: Math.atan2(ex, ez), bottom: 1.75, posts: false });
      sign.position.set(x, y, z);
      add(sign);
      // and BUS STOP painted on the road in yellow, in the lane beside it, as on the real road
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 9).rotateX(-Math.PI / 2), markMaterial!);
      const mx = rx - (ez / el) * (out - 2.6), mz = rz + (ex / el) * (out - 2.6);
      mark.position.set(mx, ground(mx, mz) + 0.04, mz);
      mark.rotation.y = Math.atan2(ex, ez);
      mark.renderOrder = 1;
      add(mark);
    } else flagList.push(flagGeo.clone().translate(x, y + 2.5, z + 0.3));
    const waiting: ReturnType<typeof buildHumanFigure>[] = [];
    for (let k = 0; k < 1 + (Math.abs(Math.round(x + z)) % 2); k++) {
      const f = buildHumanFigure(Math.round(x * 3 + z) + k);
      f.group.position.set(x + 0.8 + k * 0.7, y, z - 0.6);
      f.group.rotation.y = Math.PI / 2;
      add(f.group);
      waiting.push(f);
    }
    stops.push({ x, z, name: w.name, station: w.station, waiting, spokeHour: -1 });
  }
  if (!poleList.length) return { stops };
  const poles = new THREE.Mesh(mergeGeometries(poleList)!, new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: 0.6 }));
  const flags = new THREE.Mesh(flagList.length ? mergeGeometries(flagList)! : new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5 }));
  poles.name = "bus stop poles";
  flags.name = "bus stop flags";
  return { stops, poles, flags };
}

export const nearestStop = (stops: BusStop[], x: number, z: number, within: number) => stops.find((b) => Math.hypot(b.x - x, b.z - z) < within);

/**
 * Whoever's waiting at the stop you've come to has a word, once an hour: what they say (and what it does
 * to your cash and sanity, done here), or undefined.
 */
export function stopEncounter(stop: BusStop, day: number, minutes: number, wallet: { cash: number }, habit: { sanity: number }): string | undefined {
  const hour = Math.floor((day * 1440 + minutes) / 60);
  if (stop.spokeHour === hour) return undefined;
  stop.spokeHour = hour;
  const e = ENCOUNTERS[(hour * 7 + Math.round(stop.x)) % ENCOUNTERS.length];
  if (e.cash && wallet.cash + e.cash >= 0) wallet.cash += e.cash;
  if (e.sanity) habit.sanity = Math.min(100, habit.sanity + e.sanity);
  return `At the bus stop: "${e.say}"${e.cash ? (e.cash > 0 ? ` (+£${e.cash})` : ` (-£${-e.cash})`) : ""}`;
}

/** The timetable for the nearest station (or the bus stop you're at), as the web game shows it. */
export function timetableText(rail: Railway, stops: BusStop[], x: number, z: number, minutes: number, day: number): string {
  const st = [...rail.stations].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
  const stop = nearestStop(stops, x, z, 60);
  const rows = boardFor(stop?.station ?? st.name, minutes, day, rail, 6);
  const lines = rows.map((r) => `${hhmm(r.due)}  to ${r.to.padEnd(18)} ${r.status}`);
  const head = stop && !stop.station ? `${stop.name} bus stop. Local bus every hour at :15 and :45.\nTrains from ${st.name}:` : `${st.name} station: departures`;
  return `${head}\n\n${lines.join("\n") || "No more trains today."}`;
}

/** Where each station's departure board stands: on the platform, beside the track (not on the line). */
export function boardSpots(rail: Railway): { name: string; x: number; z: number; facing: number }[] {
  return rail.stations.map((st) => {
    // on the station's platform (railway.ts stationSpot), 1 m in from its back edge, facing across the line
    // towards the track (radians, 0 faces +z): read from the platform, and from a train pulling in
    const sp = stationSpot(rail, st);
    const rx = Math.cos(sp.heading), rz = -Math.sin(sp.heading);
    const back = PLATFORM_WIDTH / 2 - 1;
    return { name: st.name, x: sp.x + rx * sp.side * back, z: sp.z + rz * sp.side * back, facing: Math.atan2(-rx * sp.side, -rz * sp.side) };
  });
}

/** What a departure board says: its next three departures (due, to, status). */
export function boardLines(name: string, minutes: number, day: number, rail: Railway): { due: string; to: string; status: string; onTime: boolean }[] {
  return boardFor(name, minutes, day, rail, 3).map((r) => ({ due: hhmm(r.due), to: r.to, status: r.status, onTime: r.status === "On time" }));
}

/**
 * A rail replacement coach (white, a red band) or the regular bus (red, a cream band), 11.5 m long and 2.5 m
 * wide, its front along -Z, on six wheels: its body's corners rounded, a deep windscreen and the destination
 * blind over it, the side windows, the door at the front on the kerb side, lights front and back, mirrors.
 */
export function buildCoach(bus = false): THREE.Group {
  const g = new THREE.Group();
  const L = 11.5, W = 2.5, H = 3.2, FLOOR = 0.45;
  const paint = new THREE.MeshStandardMaterial({ color: bus ? 0xb3202a : 0xf4f4f0, roughness: 0.45, metalness: 0.15 });
  const bandM = new THREE.MeshStandardMaterial({ color: bus ? 0xf1e6c8 : 0xc8102e, roughness: 0.5 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x1d2a36, roughness: 0.08, metalness: 0.4 });
  const black = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb4b8bc, roughness: 0.3, metalness: 0.7 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0x605a40 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xb01010, emissive: 0x400404 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0x6a4000 });
  const named = <T extends THREE.Object3D>(o: T, name: string) => ((o.name = name), o);
  // the body: a box with its upright edges rounded (its plan a rounded rectangle, extruded up)
  const plan = new THREE.Shape();
  const r = 0.35;
  plan.moveTo(-W / 2 + r, -L / 2);
  plan.lineTo(W / 2 - r, -L / 2);
  plan.quadraticCurveTo(W / 2, -L / 2, W / 2, -L / 2 + r);
  plan.lineTo(W / 2, L / 2 - r);
  plan.quadraticCurveTo(W / 2, L / 2, W / 2 - r, L / 2);
  plan.lineTo(-W / 2 + r, L / 2);
  plan.quadraticCurveTo(-W / 2, L / 2, -W / 2, L / 2 - r);
  plan.lineTo(-W / 2, -L / 2 + r);
  plan.quadraticCurveTo(-W / 2, -L / 2, -W / 2 + r, -L / 2);
  const bodyG = new THREE.ExtrudeGeometry(plan, { depth: H, bevelEnabled: false, curveSegments: 4 });
  bodyG.rotateX(-Math.PI / 2); // (the plan's y as -z; extruded upwards; the plan's symmetric)
  bodyG.translate(0, FLOOR, 0);
  bodyG.computeVertexNormals();
  const body = new THREE.Mesh(bodyG, paint);
  g.add(body);
  const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.4, L - 0.7), bandM);
  band.position.y = FLOOR + 0.75;
  g.add(band);
  // the side windows, a long dark band each side above the band
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.05, L - 2.6), glassM);
    w.position.set(s * (W / 2 + 0.01), FLOOR + 1.85, 0.5);
    g.add(w);
  }
  // the windscreen, deep, and the destination blind over it; the rear window
  const screen = named(new THREE.Mesh(new THREE.BoxGeometry(W - 0.3, 1.45, 0.03), glassM), "windscreen");
  screen.position.set(0, FLOOR + 1.7, -L / 2 - 0.01);
  const blind = named(new THREE.Mesh(new THREE.BoxGeometry(W - 0.6, 0.28, 0.03), amber), "destination");
  blind.position.set(0, FLOOR + 2.68, -L / 2 - 0.012);
  const rear = new THREE.Mesh(new THREE.BoxGeometry(W - 0.6, 0.8, 0.03), glassM);
  rear.position.set(0, FLOOR + 2.1, L / 2 + 0.01);
  g.add(screen, blind, rear);
  // the door, at the front on the kerb side (the left: driving on the left)
  const door = named(new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.2, 1.0), glassM), "door");
  door.position.set(-W / 2 - 0.015, FLOOR + 1.15, -L / 2 + 1.1);
  g.add(door);
  // lights
  const heads = named(new THREE.Group(), "headlights");
  const tails = named(new THREE.Group(), "taillights");
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.04), lamp);
    h.position.set(s * 0.85, FLOOR + 0.45, -L / 2 - 0.01);
    heads.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 0.04), tail);
    t.position.set(s * 1.0, FLOOR + 0.6, L / 2 + 0.01);
    tails.add(t);
  }
  g.add(heads, tails);
  // the mirrors, out on arms at the front corners
  const mirrors = named(new THREE.Group(), "mirrors");
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.2), black);
    m.position.set(s * (W / 2 + 0.18), FLOOR + 2.0, -L / 2 + 0.05);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), black);
    arm.position.set(s * (W / 2 + 0.08), FLOOR + 2.2, -L / 2 + 0.05);
    mirrors.add(m, arm);
  }
  g.add(mirrors);
  // a bumper at each end
  for (const z of [-L / 2 + 0.06, L / 2 - 0.06]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.3, 0.14), black);
    b.position.set(0, FLOOR + 0.1, z);
    g.add(b);
  }
  // six wheels: the front axle, and the two at the back (a tag axle)
  const tyreG = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 16).rotateZ(Math.PI / 2);
  const hubG = mergeGeometries([
    new THREE.CylinderGeometry(0.275, 0.275, 0.34, 18).rotateZ(Math.PI / 2),
    new THREE.CylinderGeometry(0.117, 0.117, 0.39, 12).rotateZ(Math.PI / 2),
    ...[-1, 1].map(s => new THREE.TorusGeometry(0.258, 0.018, 5, 18).rotateY(Math.PI / 2).translate(s * 0.17, 0, 0)),
  ]);
  for (const z of [-L / 2 + 2.4, L / 2 - 2.8, L / 2 - 1.75]) {
    for (const s of [-1, 1]) {
      const w = named(new THREE.Mesh(tyreG, black), "wheel");
      w.position.set(s * (W / 2 - 0.18), 0.5, z);
      const h = new THREE.Mesh(hubG, metal);
      h.position.copy(w.position);
      g.add(w, h);
    }
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}

export type Coach = {
  mesh: THREE.Group;
  path: { x: number; z: number }[];
  leg: number;
  at: number;
  wait: number;
  stops: number[];
  /** The name of each stop it calls at, by `stops`' order. */
  names: string[];
  service: string;
  /** The regular bus (else a rail replacement coach). */
  bus: boolean;
  done?: boolean;
};

/**
 * The rail replacement coaches: one sent out by road, station to station, for each train cancelled (a
 * coach is reused once its run is done); each added with `add`.
 */
const STOP_REACH = 600; // metres from a stop to the nearest point of a road, at most
export function createCoaches(graph: DriveGraph | (() => DriveGraph), ground: (x: number, z: number) => number, add: (o: THREE.Object3D) => void) {
  // (the roads held now: a getter, as they change with the sectors; a coach already on its way keeps its path)
  const roads = typeof graph === "function" ? graph : () => graph;
  const coaches: Coach[] = [];
  return {
    coaches,
    /** A coach for a cancelled service, running `dir` along the line (1: the line's order). */
    send(stations: Station[], dir: number, service: string) {
      this.sendVia(dir === 1 ? stations : [...stations].reverse(), service, false);
    },
    /** A coach or the regular bus, by road through `calls` in order, waiting a while at each. */
    sendVia(calls: { x: number; z: number; name: string }[], service: string, bus: boolean) {
      finish(this.sendViaJob(calls, service, bus));
    },
    /** sendVia a little at a time (slices.ts): on the road once its way's worked out. A stop no road held comes near
     * is passed by (the whole coast's bus, seen from another county, was a second's search for nothing). */
    *sendViaJob(calls: { x: number; z: number; name: string }[], service: string, bus: boolean): Job {
      const path: { x: number; z: number }[] = [];
      const stops: number[] = [];
      const names: string[] = [];
      for (let i = 0; i + 1 < calls.length; i++) {
        const leg = yield* routeJob(roads(), calls[i], calls[i + 1], STOP_REACH);
        if (!leg) continue;
        if (!path.length) names.push(calls[i].name);
        if (path.length) leg.shift();
        path.push(...leg);
        stops.push(path.length - 1);
        names.push(calls[i + 1].name);
      }
      if (path.length < 2) return;
      const slot = coaches.find((c) => c.done && c.bus === bus);
      const coach = slot ?? { mesh: buildCoach(bus), path, leg: 0, at: 0, wait: 0, stops, names, service, bus };
      Object.assign(coach, { path, leg: 0, at: 0, wait: COACH_WAIT, stops, names, service, bus, done: false });
      coach.mesh.visible = true;
      if (!slot) {
        add(coach.mesh);
        coaches.push(coach);
      }
    },
    /** Which coach is standing at a stop with (x, z) within `reach` metres of it, if any. */
    standingNear(x: number, z: number, reach: number): number | undefined {
      const k = coaches.findIndex((c) => !c.done && c.wait > 0 && Math.hypot(c.mesh.position.x - x, c.mesh.position.z - z) < reach);
      return k >= 0 ? k : undefined;
    },
    /** Where coach `k` stops next (its name), or undefined at the end of its run. */
    nextStop(k: number): string | undefined {
      const c = coaches[k];
      const i = c.stops.findIndex((s) => s > c.leg);
      return i >= 0 ? c.names[i + 1] : undefined;
    },
    /** Drive them on `dt` seconds, waiting a while at each stop. Returns the coaches that came to a stop
     * this step, and where (by index). */
    step(dt: number): Map<number, string> {
      const arrived = new Map<number, string>();
      for (const [k, c] of coaches.entries()) {
        if (c.done) continue;
        if (c.wait > 0) {
          c.wait -= dt;
        } else {
          let move = COACH_SPEED * dt;
          while (move > 0 && c.leg + 1 < c.path.length) {
            const a = c.path[c.leg], b = c.path[c.leg + 1];
            const len = Math.hypot(b.x - a.x, b.z - a.z);
            if (c.at + move < len) {
              c.at += move;
              move = 0;
            } else {
              move -= len - c.at;
              c.leg++;
              c.at = 0;
              if (c.stops.includes(c.leg)) {
                c.wait = COACH_WAIT;
                arrived.set(k, c.names[c.stops.indexOf(c.leg) + 1]);
                break;
              }
            }
          }
          if (c.leg + 1 >= c.path.length) {
            if (!arrived.has(k)) arrived.set(k, c.names[c.names.length - 1]);
            c.done = true;
            c.mesh.visible = false;
          }
        }
        if (!c.done) {
          const a = c.path[c.leg], b = c.path[Math.min(c.leg + 1, c.path.length - 1)];
          const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          const x = a.x + ((b.x - a.x) * c.at) / len, z = a.z + ((b.z - a.z) * c.at) / len;
          const side = laneOffset(6.5);
          const h = Math.atan2(-(b.x - a.x), -(b.z - a.z));
          c.mesh.position.set(x + Math.cos(h) * side, ground(x, z), z - Math.sin(h) * side);
          c.mesh.rotation.y = h;
        }
      }
      return arrived;
    },
    /** Where the ones on the road are (for the maps). */
    running: () => coaches.filter((c) => !c.done).map((c) => ({ x: c.mesh.position.x, z: c.mesh.position.z })),
  };
}
