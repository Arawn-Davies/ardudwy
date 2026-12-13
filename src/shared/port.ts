/**
 * The game's rules for the Switch port, which runs this bundle in QuickJS and does only the drawing,
 * the input and the file loading in C++. Everything here is the web game's own code (the walker, the
 * follow camera, the place names, the language, the look), so the two versions can't drift apart.
 * Plain numbers and objects in and out: nothing here touches the DOM or draws.
 */
import { WALKER_RADIUS, followCamera, stepWalker, type Walker } from "../player/walker";
import { type ObstacleIndex, buildObstacleIndex, resolve } from "../world/obstacles";
import { districtAt, parsePlaces, type Places } from "../world/districts";
import { t, useLang, type Lang } from "../ui/lang";
import { wastedWord } from "../ui/wasted";
import * as look from "./look";
import { clockText, lightingAt, newWeather, stepClock, stepWeather, sunAt, type Clock } from "../world/sky";
import { dateText, moonPhase, today } from "../world/calendar";
import { DEFAULT_SETTINGS, type Settings } from "../input/gamepad";
import { addOptions, createMenuModel } from "../ui/menuModel";
import * as THREE from "three";
import type { Road } from "../world/roads";
import { PEDESTRIANS, PEDESTRIAN_RANGE, type Pedestrian, type PedestrianPose, buildWalkGraph, pedestrianPoseInto, spawnPedestrians, stepPedestrians } from "../npc/pedestrians";
import { createCrowd } from "../npc/human";
import { chooseDealers, dealerCorners } from "../items/dealers";
import { createTraffic } from "../npc/trafficSystem";

export { look };

/** The ground under (x, z), from the C++ side (the same heights the web game uses). */
export type FloorAt = (x: number, z: number) => number;

/** What the controller says this frame: the left stick to move, the right to look. */
export type PadInput = { moveX: number; moveY: number; lookX: number; lookY: number; run: boolean; jump: boolean };

export type View = {
  /** Where your feet are. */
  x: number;
  y: number;
  z: number;
  /** Which way you face (0 north, positive left) and look (positive up). */
  yaw: number;
  pitch: number;
  /** The camera: where it is and what it looks at. */
  camera: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  /** The name of where you are, in the chosen language. */
  place: string;
};

const LOOK_SPEED = 2.4; // radians a second at full stick
const CAMERA_DISTANCE = 4.5;
const HEAD = 1.5;

/** Everything solid (the bake's solids.bin), once it's read: the walls you and everyone walk round. */
let obstacles: ObstacleIndex | undefined;
const clearOf = (x: number, z: number, radius: number) => (obstacles ? resolve(x, z, radius, obstacles) : { x, z });

/** Read the bake's solids.bin: a u32 count, then each footprint as a u32 length and that many f32s. */
export function setSolids(buffer: ArrayBuffer, tileSize: number): number {
  const view = new DataView(buffer);
  const n = view.getUint32(0, true);
  const footprints: number[][] = [];
  let at = 4;
  for (let k = 0; k < n; k++) {
    const len = view.getUint32(at, true);
    at += 4;
    const f = new Array<number>(len);
    for (let i = 0; i < len; i++) f[i] = view.getFloat32(at + i * 4, true);
    at += len * 4;
    footprints.push(f);
  }
  obstacles = buildObstacleIndex(footprints, tileSize);
  return n;
}

/** How looking about feels: the pause menu's Options, the same settings as the web game's. */
export const settings: Settings = { ...DEFAULT_SETTINGS };
const deadzone = (v: number) => (Math.abs(v) < settings.deadzone ? 0 : (v - Math.sign(v) * settings.deadzone) / (1 - settings.deadzone));

export function createPlayer(x: number, z: number, floorAt: FloorAt, placesJson: unknown, language: Lang = "en") {
  useLang(language);
  const places: Places = parsePlaces(placesJson);
  const walker: Walker = { pos: { x, y: floorAt(x, z), z } as Walker["pos"], vy: 0, grounded: true };
  let yaw = 0;
  let pitch = -0.15;
  return {
    /** Advance `dt` seconds with this frame's controller input, and say where everything is. */
    step(pad: PadInput, dt: number): View {
      const speed = LOOK_SPEED * settings.sensitivity;
      yaw -= deadzone(pad.lookX) * speed * dt;
      pitch = Math.max(-1.2, Math.min(0.6, pitch - deadzone(pad.lookY) * (settings.invertY ? -1 : 1) * speed * dt));
      stepWalker(walker, { forward: -deadzone(pad.moveY), right: deadzone(pad.moveX), run: pad.run, jump: pad.jump }, yaw, dt, floorAt);
      const clear = clearOf(walker.pos.x, walker.pos.z, WALKER_RADIUS);
      walker.pos.x = clear.x;
      walker.pos.z = clear.z;
      const cam = followCamera(walker.pos, yaw, pitch, CAMERA_DISTANCE);
      // never under the ground
      cam.y = Math.max(cam.y, floorAt(cam.x, cam.z) + 0.4);
      const p = walker.pos;
      return {
        x: p.x,
        y: p.y,
        z: p.z,
        yaw,
        pitch,
        camera: { x: cam.x, y: cam.y, z: cam.z },
        target: { x: p.x, y: p.y + HEAD, z: p.z },
        place: t(districtAt(places, p.x, p.z, p.y)),
      };
    },
  };
}

/** A word for going down, in the chosen language. */
export const goneDown = (r: number, language: Lang) => wastedWord(r, language);

/** The clock, the weather and the light: the web game's own. */
export function createSky(minutes = 10 * 60, day = today()) {
  const clock: Clock = { minutes, day };
  const weather = newWeather();
  return {
    /** Advance `dt` seconds, and say how the world is lit and what the clock says. */
    tick(dt: number, rand = Math.random()) {
      stepClock(clock, dt);
      stepWeather(weather, dt, () => rand);
      const light = lightingAt(clock.minutes, weather);
      const sun = sunAt(clock.minutes);
      const kind = weather.blend >= 1 ? weather.kind : weather.next;
      return {
        minutes: clock.minutes,
        time: clockText(clock.minutes),
        date: t(dateText(clock.day ?? day)),
        weather: t({ clear: "Clear", cloudy: "Cloudy", rain: "Rain", fog: "Fog" }[kind]),
        moon: light.night > 0.5 ? t(moonPhase(clock.day ?? day, clock.minutes).name) : "",
        sun: { x: sun.x, y: sun.y, z: sun.z },
        sunStrength: light.sun,
        ambient: light.ambient,
        fog: light.fog,
        rain: light.rain,
        night: light.night,
        lampsOn: light.lampsOn,
      };
    },
    setTime: (m: number) => (clock.minutes = m),
  };
}

/** The Switch's buttons, for the Controls page. */
const SWITCH_CONTROLS: [string, string][] = [
  ["Left stick", "move"],
  ["Right stick", "look"],
  ["B (hold) or L-stick click", "run"],
  ["A", "jump"],
  ["+", "this menu"],
  ["D-pad, A, B", "move about the menu, choose, back"],
];

/**
 * The pause menu: the web game's own pages and moving about them (src/ui/menuModel.ts), the Options it
 * shares with the web game, and the port's Controls, About and Quit. The port draws `view()` and sends
 * the buttons pressed to `command()`.
 */
export function createMenu(about: string) {
  const model = createMenuModel();
  let quit = false;
  addOptions(model, settings, () => {}, () => {});
  const controls = model.makePage("controls", "Controls");
  const cui = model.uiFor(controls);
  for (const [k, v] of SWITCH_CONTROLS) cui.note(() => `${t(k)}: ${t(v)}`);
  const aboutPage = model.makePage("about", "About & Credits");
  model.uiFor(aboutPage).note(about);
  model.linkLast("Controls…", "controls");
  model.linkLast("About & Credits…", "about");
  model.linkAction("Quit Game", () => (quit = true));
  return {
    /** "toggle" (+), "back" (B), "choose" (A), "up", "down", "left", "right". */
    command(name: string) {
      if (name === "toggle") return model.isOpen() ? model.close() : model.open();
      if (!model.isOpen()) return;
      if (name === "back") model.back();
      else if (name === "choose") model.choose();
      else if (name === "up") model.move(-1);
      else if (name === "down") model.move(1);
      else if (name === "left") model.adjust(-1);
      else if (name === "right") model.adjust(1);
    },
    /** What to draw, as JSON: the page showing (or none), its buttons, which is highlighted, and whether to quit. */
    view(): string {
      const page = model.current();
      const focused = model.focused();
      return JSON.stringify({
        open: !!page,
        quit,
        title: page ? t(page.title) : "",
        h1: !!page?.h1,
        grid: !!page?.grid,
        items: (page?.items ?? []).map((i) => ({
          kind: i.kind,
          text: i.text(),
          wide: !!i.wide,
          done: !!i.done,
          focused: i === focused,
          at: i.slider ? (i.slider.get() - i.slider.min) / (i.slider.max - i.slider.min) : -1,
        })),
      });
    },
  };
}

/** Figures drawn at once on the Switch: the people nearest you (the web game draws everyone within range). */
const PEOPLE_SLOTS = 80;
/** How often (seconds) who's near is worked out again. */
const PEOPLE_REFRESH = 0.5;

/** A shape to draw many of: its arrays, colour (sRGB hex) and whether it glows after dark. */
type Shape = { name: string; position: Float32Array; normal: Float32Array; index?: Uint32Array; hex: number; glow: number };
const shapeOf = (m: THREE.InstancedMesh, glow = 0): Shape => {
  const g = m.geometry;
  const mat = m.material as THREE.MeshStandardMaterial;
  return {
    name: m.name,
    position: g.getAttribute("position").array as Float32Array,
    normal: g.getAttribute("normal").array as Float32Array,
    index: g.getIndex() ? new Uint32Array(g.getIndex()!.array) : undefined,
    hex: mat.color ? mat.color.getHex() : 0xffffff,
    glow,
  };
};
/** An instanced mesh's matrices and colours this frame, for the port to draw. */
const instancesOf = (m: THREE.InstancedMesh) => ({
  matrices: (m.instanceMatrix.array as Float32Array).subarray(0, m.count * 16),
  colours: m.instanceColor ? (m.instanceColor.array as Float32Array).subarray(0, m.count * 3) : new Float32Array(m.count * 3).fill(1),
});

/**
 * The life of the place: the people walking the streets and the traffic on the roads, both the web
 * game's own (src/npc/pedestrians.ts, human.ts, items/dealers.ts, trafficSystem.ts), on the public roads
 * the bake wrote. Only the people near you are walked and drawn, in a fixed number of slots, each
 * dressed as themselves. `shapes()` once, then `step()` each frame: each shape's instances.
 */
export function createTown(roads: Road[], floorAt: FloorAt) {
  const people = createPeople(roads, floorAt);
  const traffic = createTraffic(roads, (x, z) => floorAt(x, z));
  let clockSeconds = 0;
  const timing = { people: 0, traffic: 0, frames: 0 };
  return {
    shapes: (): Shape[] => [...people.parts.map((m) => shapeOf(m)), ...traffic.meshes.map((m, k) => shapeOf(m, k === 3 ? 1 : 0))],
    /** Advance `dt` seconds with you at (x, z), the camera at (camX, camZ), at `minutes` past midnight. */
    step(x: number, z: number, dt: number, minutes: number, camX: number, camZ: number, lampsOn: boolean) {
      clockSeconds += dt;
      const t0 = Date.now();
      people.step(x, z, dt);
      const t1 = Date.now();
      traffic.step({
        me: { x, z },
        camera: { x: camX, z: camZ },
        minutes,
        scale: 1,
        inTheWay: [...people.positions(), { x, z }],
        dt,
        now: clockSeconds,
        lampsOn,
      });
      const t2 = Date.now();
      timing.people += t1 - t0;
      timing.traffic += t2 - t1;
      timing.frames++;
      if (timing.frames === 1800) {
        console.log(`town: people ${(timing.people / 1800).toFixed(2)} ms, traffic ${(timing.traffic / 1800).toFixed(2)} ms a frame`);
        timing.people = timing.traffic = timing.frames = 0;
      }
      return [...people.parts, ...traffic.meshes].map(instancesOf);
    },
  };
}

/**
 * The people walking the streets: the web game's own walk graph, spawning, walking and figures, the
 * nearest PEOPLE_SLOTS of them walked and posed into the crowd's instanced body parts.
 */
function createPeople(roads: Road[], floorAt: FloorAt) {
  const graph = buildWalkGraph(roads);
  const peds = spawnPedestrians(graph, PEDESTRIANS, 2026);
  const dealers = chooseDealers(peds.length, 31);
  const corners = dealerCorners(graph, dealers.size, 77);
  [...dealers].forEach((i, k) => {
    const c = corners[k];
    if (c && peds[i]) peds[i].free = { x: c.x, z: c.z, heading: c.heading };
  });
  const crowd = createCrowd(PEOPLE_SLOTS);
  crowd.group.updateMatrixWorld(true);
  const parts = crowd.group.children as THREE.InstancedMesh[];
  const ground = (x: number, z: number) => Math.max(floorAt(x, z), look.SEA_LEVEL);
  const pose = { x: 0, z: 0, heading: 0, fallen: 0 } as PedestrianPose;
  let near: Pedestrian[] = [];
  let nearIdx: number[] = [];
  let since = Infinity;
  return {
    parts,
    /** Where the people near you are (for the traffic to stop for). */
    positions: () =>
      near.map((p) => {
        const at = pedestrianPoseInto(p, graph, { x: 0, z: 0, heading: 0, fallen: 0 } as PedestrianPose);
        return { x: at.x, z: at.z };
      }),
    step(x: number, z: number, dt: number) {
      since += dt;
      if (since >= PEOPLE_REFRESH) {
        // who's near now, nearest first; each keeps their own clothes whichever slot they're in
        since = 0;
        const by: { i: number; d: number }[] = [];
        for (let i = 0; i < peds.length; i++) {
          pedestrianPoseInto(peds[i], graph, pose);
          const d = Math.hypot(pose.x - x, pose.z - z);
          if (d <= PEDESTRIAN_RANGE + 50) by.push({ i, d });
        }
        by.sort((a, b) => a.d - b.d);
        const next = by.slice(0, PEOPLE_SLOTS).map((b) => b.i);
        next.forEach((i, slot) => {
          if (nearIdx[slot] !== i) crowd.dress(slot, false, dealers.has(i), i);
        });
        nearIdx = next;
        near = next.map((i) => peds[i]);
      }
      stepPedestrians(near, graph, dt, ground, (px, pz) => clearOf(px, pz, 0.3));
      crowd.update(near, graph, ground, x, z, PEDESTRIAN_RANGE, dt);
    },
  };
}
