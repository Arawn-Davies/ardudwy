/**
 * The game, as the sounds need to know it (scene.ts): both games hand over the same things as they have them (your
 * car, the traffic, the trains, the weather) and this makes of them what's to be heard. So neither decides anything
 * about the sound for itself.
 */
import { engineCount } from "../air/birds";
import type { Aircraft } from "../air/flight";
import type { AircraftKind } from "../air/types";
import type { Boat } from "../boats/boat";
import type { Car } from "../player/car";
import { CAR_KINDS, type CarKind } from "../player/carKinds";
import { type SoundName, TAKES } from "./catalogue";
import { type At, type Ground, type Other, type Ridden, type Voice, createSoundScene } from "./scene";

export type HearState = {
  camera: At;
  /** Which way the camera looks (it needn't be level, nor a unit long). */
  look: { x: number; z: number };
  you: At;
  mode: "walk" | "drive" | "pilot" | "fly";
  minutes: number;
  paused: boolean;
  /** The settings, 0 to 1: everything, and the weather and wildlife besides. */
  volume: number;
  ambience: number;
  engines?: number;
  effects?: number;
  /** The building you're in, a pub or not. */
  indoors?: { pub?: unknown };
  grounded: boolean;
  swimming: boolean;
  /** Under a parachute; and how hard the jetpack's burning, 0 to 1. */
  canopy: boolean;
  jetpack: number;
  /** On a train or a bus, or in a boat: not on your own feet. */
  carried: boolean;
  car?: Car;
  carKind?: CarKind;
  /** On a bicycle, or a motorbike, instead of in the car. */
  cycling?: { motor?: boolean };
  drive?: { throttle: number; handbrake: boolean };
  plane?: Aircraft;
  boat?: Boat;
  boatThrottle?: number;
  sea: number;
  ground: (x: number, z: number) => number;
  road: (x: number, z: number) => boolean;
  /** The water's level here, if there's any. */
  water?: (x: number, z: number) => number | undefined;
  traffic?: { vehicles: { speed: number; y?: number }[]; poses: { x: number; z: number }[] };
  trains?: { of: object; x: number; y: number; z: number; speed: number }[];
  buses?: { of: object; x: number; y: number; z: number; speed: number }[];
  flights?: { kind: AircraftKind; x: number; y: number; z: number; speed: number; phase: string }[];
  sheep?: { x: number; z: number }[];
  wanted: number;
  health: number;
  down: boolean;
  cash: number;
  police: At[];
  fires: At[];
  rain: number;
  storm: boolean;
  lightning: boolean;
};

/** The weather, the sea and what lives about: turned down on its own. */
const ENGINES = new Set<SoundName>(["engine-idle", "engine-mid", "engine-high", "moto", "diesel", "prop", "jet", "rotor", "ignition"]);
const AMBIENT = new Set<SoundName>(["wind", "rain", "rain-roof", "sea", "thunder", "bird", "gull", "owl", "sheep", "babble"]);
/** Quicker than this (m/s) you didn't go there on your feet; further than this in a step (m) you were put there. */
const CARRIED = 90, PUT = 15, PUT_FLYING = 250;
/** Everything's turned up this much past the catalogue's gains, all in proportion: the everyday comes out as loud as other
 * games' does, and a bang close by, which would be past full, is held down by whatever plays it (each has a limiter). */
const LOUDER = 2.2;
/** How high each car's engine sings: the bigger the lower. */
const PITCH: Record<CarKind, number> = { hatchback: 1, suv: 0.86, touring: 1.1, gt: 0.94 };

export function createHearing(o: { max?: number; rand?: () => number } = {}) {
  const rand = o.rand ?? Math.random;
  const scene = createSoundScene(o);
  const ids = new WeakMap<object, number>();
  let nextId = 1;
  const idOf = (of: object) => {
    let id = ids.get(of);
    if (id === undefined) ids.set(of, (id = nextId++));
    return id;
  };
  let was: At | undefined, rumble = 12;

  const ridden = (s: HearState): Ridden | undefined => {
    if (s.boat) {
      const b = s.boat, engine = b.kind === "motor" || b.kind === "jetski" || b.kind === "dinghy" || (b.kind === "yacht" && !b.sail);
      return { x: b.x, y: b.y, z: b.z, speed: b.speed, throttle: s.boatThrottle ?? 0, kind: engine ? "outboard" : "none", afloat: true };
    }
    if (s.mode === "pilot" && s.plane) {
      const p = s.plane;
      return { x: p.x, y: p.y, z: p.z, speed: p.speed, throttle: p.throttle * (1 - (p.failed ?? 0) / engineCount(p)), kind: p.kind === "light" ? "prop" : "jet", airborne: !p.grounded, road: true, boosting: p.boosting, damage: p.wrecked || (p.failed ?? 0) >= engineCount(p) ? 100 : 0 };
    }
    if (s.mode !== "drive" || !s.car) return undefined;
    const c = s.car, kind = s.carKind && CAR_KINDS[s.carKind] ? s.carKind : "hatchback";
    return {
      x: c.x, y: c.y + 0.6, z: c.z, speed: c.speed, throttle: s.drive?.throttle ?? 0, handbrake: s.drive?.handbrake,
      kind: s.cycling ? (s.cycling.motor ? "bike" : "none") : "petrol", pitch: s.cycling ? 1 : PITCH[kind],
      road: s.road(c.x, c.z), slip: c.slip, airborne: c.airborne, boosting: c.boosting, damage: c.damage,
    };
  };

  const underfoot = (s: HearState): Ground => {
    if (s.indoors) return "boards";
    const { x, y, z } = s.you, wet = s.water?.(x, z);
    if (wet !== undefined && wet > y + 0.05) return "water";
    if (s.road(x, z)) return "road";
    return y < s.sea + 2.5 ? "sand" : "grass"; // (along the shore)
  };

  const others = (s: HearState): Other[] => {
    const out: Other[] = [];
    s.traffic?.poses.forEach((p, k) => {
      const v = s.traffic!.vehicles[k];
      if (!v || Math.abs(p.x - s.camera.x) > 170 || Math.abs(p.z - s.camera.z) > 170) return;
      out.push({ id: idOf(v), kind: "car", x: p.x, y: (v.y ?? s.ground(p.x, p.z)) + 0.6, z: p.z, speed: Math.abs(v.speed) });
    });
    for (const t of s.trains ?? []) out.push({ id: idOf(t.of), kind: "train", x: t.x, y: t.y + 1, z: t.z, speed: Math.abs(t.speed) });
    for (const b of s.buses ?? []) out.push({ id: idOf(b.of), kind: "bus", x: b.x, y: b.y + 1, z: b.z, speed: Math.abs(b.speed) });
    for (const f of s.flights ?? []) if (f.phase !== "wreck" && !(f.phase === "landed" && f.speed < 1)) out.push({ id: idOf(f), kind: f.kind === "light" ? "prop" : "jet", x: f.x, y: f.y, z: f.z, speed: f.speed });
    return out;
  };

  return {
    /** A sound, once: from `at`, or from where you are. */
    play: scene.play,
    /** One of the menu's own, heard while the game's paused. */
    ui: scene.ui,
    /** Your car, or you, hitting something at `speed` m/s. */
    knock(speed: number, at: At) {
      if (speed > 9) scene.play("crash", at, { gain: Math.min(1, 0.5 + (speed - 9) / 30) });
      else if (speed > 1.2) scene.play("bump", at, { gain: Math.min(1, 0.3 + speed / 12) });
    },
    /** A game loaded: nothing left sounding from before it. */
    reset() {
      scene.reset();
      was = undefined;
    },
    /** What should be sounding now. */
    step(s: HearState, dt: number): Voice[] {
      const moved = was && dt > 0 ? { over: Math.hypot(s.you.x - was.x, s.you.z - was.z) / dt, down: (was.y - s.you.y) / dt } : { over: 0, down: 0 };
      const swept = moved.over > CARRIED || Math.abs(moved.down) > CARRIED; // (out of a car, a step to the side of it)
      const far = was ? Math.hypot(s.you.x - was.x, s.you.y - was.y, s.you.z - was.z) : 0;
      const put = swept && far > (s.mode === "pilot" || s.mode === "fly" ? PUT_FLYING : PUT);
      if (!s.paused) was = { x: s.you.x, y: s.you.y, z: s.you.z };
      if (put) scene.reset();
      if (s.storm && !s.paused && (rumble -= dt) <= 0) {
        rumble = 9 + rand() * 26;
        const a = rand() * 2 * Math.PI;
        scene.play("thunder", { x: s.camera.x + Math.cos(a) * 900, y: s.camera.y + 400, z: s.camera.z + Math.sin(a) * 900 }, { delay: 0, gain: 0.3 + 0.5 * rand() });
      }
      const onFoot = s.mode === "walk" && !s.carried && !s.boat;
      const voices = scene.step(
        {
          ears: s.camera, yaw: Math.atan2(-s.look.x, -s.look.z), you: s.you, minutes: s.minutes, paused: s.paused,
          indoors: !!s.indoors, pub: !!s.indoors?.pub, carried: s.carried && !s.boat,
          foot: onFoot ? { speed: swept ? 0 : moved.over, falling: swept ? 0 : Math.max(0, moved.down), grounded: s.grounded, swimming: s.swimming, ground: underfoot(s), canopy: s.canopy, jetpack: s.jetpack } : undefined,
          vehicle: ridden(s), others: others(s), police: s.police, wanted: s.wanted, health: s.health, down: s.down, cash: s.cash, fires: s.fires,
          rain: s.rain, wind: s.storm ? 1 : 0.35 + 0.25 * Math.sin((2 * Math.PI * (s.minutes - 540)) / 1440), lightning: s.lightning, sea: s.sea, ground: s.ground, sheep: s.sheep,
        },
        dt,
      );
      for (const v of voices) {
        const name = TAKES[v.take].name;
        const level = AMBIENT.has(name) ? s.ambience : ENGINES.has(name) ? s.engines ?? 1 : s.effects ?? 1;
        v.gain *= LOUDER * s.volume * level;
      }
      return voices.filter((v) => v.gain > 0.0012);
    },
  };
}
export type Hearing = ReturnType<typeof createHearing>;

/** Numbers to a voice, as the native ports are handed them (ports/core/src/mixer.h reads them in this order). */
export const VOICE_NUMBERS = 9;
export function packVoices(voices: Voice[], out = new Float32Array(64 * VOICE_NUMBERS)): Float32Array {
  const n = Math.min(voices.length, Math.floor(out.length / VOICE_NUMBERS));
  for (let k = 0; k < n; k++) {
    const v = voices[k];
    out.set([v.id, v.take, v.gain, v.pan, v.rate, v.cut, v.loop ? 1 : 0, v.delay, v.from], k * VOICE_NUMBERS);
  }
  return out.subarray(0, n * VOICE_NUMBERS);
}
