/**
 * What you hear, and from where: each frame it's told how things stand (you, what you're in, what's about, the
 * weather) and answers with the voices that should be sounding. Both games ask it and play just what it says, so
 * they sound the same: how loud, how far to the left or right, how high and how muffled are all settled here.
 */
import { SOUNDS, type SoundName, lasts, takeNumber } from "./catalogue";
import { type Motor, type Revs, layersOf, newRevs, stepRevs } from "./engine";

export type At = { x: number; y: number; z: number };
/** A sound playing. A player starts it when its id's new, moves it towards these as they change, and lets it go when it's no longer listed. */
export type Voice = {
  id: number;
  /** Which take of which sound (catalogue.ts TAKES). */
  take: number;
  gain: number;
  /** -1 all to the left, 1 all to the right. */
  pan: number;
  /** How fast it's played: 1 as it was made. */
  rate: number;
  /** Everything above this is taken off, Hz: far away, or through a wall. */
  cut: number;
  loop: boolean;
  /** Seconds before it starts: what's far off is heard late. */
  delay: number;
  /** How far through a loop starts, 0 to 1: two of the same aren't in step. */
  from: number;
};

export type Ground = "road" | "grass" | "sand" | "boards" | "water";
/** What you're in, or on: its engine ("none": a bicycle, a rowing boat, a yacht sailing). */
export type Ridden = At & {
  kind: Motor | "prop" | "jet" | "rotor" | "outboard" | "none";
  speed: number;
  throttle: number;
  /** The car's own voice: 1 a hatchback's, lower for something bigger. */
  pitch?: number;
  /** On water, not wheels. */
  afloat?: boolean;
  /** Its wheels are on a road, not the ground beside it. */
  road?: boolean;
  slip?: number;
  handbrake?: boolean;
  airborne?: boolean;
  boosting?: boolean;
  /** 0 as new to 100 wrecked. */
  damage?: number;
};
/** Something else going by. `id` stays the same while it's the same one. */
export type Other = At & { id: number; kind: "car" | "bus" | "train" | "prop" | "jet" | "rotor"; speed: number };

export type SoundWorld = {
  /** The camera, and which way it looks (0 north, positive to the left). */
  ears: At;
  yaw: number;
  /** Your feet. */
  you: At;
  /** The time of day. */
  minutes: number;
  paused: boolean;
  indoors: boolean;
  /** Indoors, in a pub. */
  pub: boolean;
  /** On your own feet (not carried, nor flying the camera). `falling`: how fast you're coming down, m/s. */
  foot?: { speed: number; grounded: boolean; swimming: boolean; ground: Ground; falling?: number; canopy?: boolean; jetpack?: number };
  /** What you're driving, flying or sailing. */
  vehicle?: Ridden;
  /** Carried in a train or a bus: the weather's outside. */
  carried?: boolean;
  others: Other[];
  police: At[];
  wanted: number;
  health: number;
  /** Knocked out: the Wasted screen's up. */
  down: boolean;
  cash: number;
  fires: At[];
  /** 0 to 1. */
  rain: number;
  wind: number;
  /** Lightning struck this frame. */
  lightning: boolean;
  /** The sea's level, and the height of the ground. */
  sea: number;
  ground: (x: number, z: number) => number;
  sheep?: { x: number; z: number }[];
};

const OPEN = 16000; // Hz: nothing taken off
const WALL = 750; // what gets through one
const SOUND = 343; // m/s
const MOTION: Record<Other["kind"], SoundName> = { car: "traffic", bus: "diesel", train: "train", prop: "prop", jet: "jet", rotor: "rotor" };
const MOST_CARS = 8; // the nearest: any more is only a muddle
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type Shot = { id: number; take: number; name: SoundName; at?: At; gain: number; rate: number; age: number; /** (Unset till it's known how far off it is.) */ delay?: number; screen: boolean };
type Opts = { gain?: number; rate?: number; delay?: number };

export function createSoundScene(o: { max?: number; rand?: () => number } = {}) {
  const max = o.max ?? 48, rand = o.rand ?? Math.random;
  let nextId = 1;
  const loops = new Map<string, { id: number; seen: number; dist?: number; rate: number }>();
  let shots: Shot[] = [];
  let frame = 0;
  let last: SoundWorld | undefined;
  // what's remembered from one step to the next
  let revs: (Revs & { since: number }) | undefined, starting = 0;
  let stride = 0, foot = 0, falling = 0, beat = 0, hurtFor = 0;
  let bird = 3, owl = 9, gull = 4, bleat = 3;
  let shore = Infinity, probe = 0, nearest = Infinity;
  let siren = 0, seaNow = 0;

  const add = (name: SoundName, at: At | undefined, p: Opts, screen: boolean) => {
    const s = SOUNDS[name];
    const take = takeNumber(name, Math.min(s.takes - 1, Math.floor(rand() * s.takes)));
    shots.push({ id: nextId++, take, name, at: at && { ...at }, gain: p.gain ?? 1, rate: (p.rate ?? 1) * (s.takes > 1 && !screen ? 0.95 + 0.1 * rand() : 1), age: 0, delay: p.delay, screen });
    if (shots.length > 40) shots.shift();
  };

  const self = {
    /** A sound, once: from `at`, or (without) from where you are. */
    play(name: SoundName, at?: At, p: Opts = {}) {
      add(name, at, p, false);
    },
    /** One of the screen's own (the menu's clicks): heard whatever's going on. */
    ui(name: SoundName) {
      add(name, undefined, {}, true);
    },
    /** A game loaded, or you put somewhere else altogether: nothing left sounding, and nothing made of the difference. */
    reset() {
      shots = shots.filter((s) => s.screen);
      loops.clear();
      last = undefined;
      revs = undefined;
      stride = falling = beat = starting = siren = seaNow = hurtFor = 0;
      shore = nearest = Infinity;
    },

    step(w: SoundWorld, dt: number): Voice[] {
      frame++;
      const out: Voice[] = [];
      const right = { x: Math.cos(w.yaw), z: -Math.sin(w.yaw) };
      const boxed = w.indoors || !!w.carried;

      /** Where `at` puts a sound: its loudness, side and dullness from here. */
      const heard = (name: SoundName, at: At | undefined, inside = false) => {
        const s = SOUNDS[name];
        if (!at) return { gain: s.gain, pan: 0, cut: OPEN, d: 0 };
        const dx = at.x - w.ears.x, dy = at.y - w.ears.y, dz = at.z - w.ears.z, d = Math.hypot(dx, dy, dz);
        if (d >= s.far) return undefined;
        const spread = s.near / Math.max(s.near, d), edge = clamp((s.far - d) / (s.far * 0.4), 0, 1);
        const wall = boxed && !inside;
        const pan = d < 0.01 ? 0 : clamp(((dx * right.x + dz * right.z) / d) * Math.min(1, d / 3), -1, 1) * 0.9;
        return { gain: s.gain * spread * edge * (wall ? 0.4 : 1), pan, cut: wall ? WALL : Math.max(500, OPEN * Math.exp(-d / 420)), d };
      };
      const voice = (id: number, take: number, h: { gain: number; pan: number; cut: number }, gain: number, rate: number, loop: boolean, delay = 0, from = 0) => {
        const g = Math.min(1, h.gain * gain);
        if (g > 0.0015) out.push({ id, take, gain: g, pan: h.pan, rate: clamp(rate, 0.25, 3.5), cut: h.cut, loop, delay, from });
      };
      /** A loop that goes on as long as it's asked for each step. `key`: which one it is. */
      const hum = (key: string, name: SoundName, at: At | undefined, gain: number, rate = 1, p: { cut?: number; inside?: boolean; moves?: boolean } = {}) => {
        const h = gain > 0 ? heard(name, at, p.inside) : undefined;
        if (!h) return;
        let l = loops.get(key);
        if (!l) loops.set(key, (l = { id: nextId++, seen: frame, rate: 1 }));
        l.seen = frame;
        // coming at you it's higher, going away lower
        if (p.moves && dt > 0) {
          const by = l.dist === undefined ? 0 : (h.d - l.dist) / dt;
          l.dist = h.d;
          if (Math.abs(by) < 330) l.rate += (clamp(SOUND / (SOUND + by), 0.7, 1.5) - l.rate) * Math.min(1, 8 * dt);
        }
        if (p.cut) h.cut = Math.min(h.cut, p.cut);
        voice(l.id, takeNumber(name), h, gain, rate * l.rate, true, 0, (l.id * 0.618) % 1);
      };

      if (!w.paused) {
        const was = last;
        world(w, was, dt, hum);
        last = w;
      } else shots = shots.filter((s) => s.screen); // (the world stops; what was sounding doesn't start again after)
      for (const [key, l] of loops) if (l.seen !== frame) loops.delete(key);

      for (const s of shots) {
        const far = s.at ? Math.hypot(s.at.x - w.ears.x, s.at.y - w.ears.y, s.at.z - w.ears.z) : 0;
        s.delay ??= far > 30 ? Math.min(8, far / SOUND) : 0;
      }
      shots = shots.filter((s) => s.age <= s.delay! + lasts(s.name) / Math.min(1, s.rate));
      for (const s of shots) {
        const h = heard(s.name, s.at, boxed);
        if (h) voice(s.id, s.take, h, s.gain, s.rate, false, s.delay);
        s.age += s.screen ? Math.max(dt, 1 / 60) : dt;
      }
      if (out.length > max) {
        out.sort((a, b) => b.gain - a.gain);
        out.length = max;
      }
      return out;
    },
  };

  type Hum = (key: string, name: SoundName, at: At | undefined, gain: number, rate?: number, p?: { cut?: number; inside?: boolean; moves?: boolean }) => void;

  function world(w: SoundWorld, was: SoundWorld | undefined, dt: number, hum: Hum) {
    last = w;
    const v = w.vehicle, f = w.foot;
    const shelter = w.indoors || !!w.carried;

    // ---- what's changed since the last step ----
    if (was) {
      if (w.wanted > was.wanted) self.play("star");
      if (w.cash > was.cash) self.play("cash");
      if (w.down && !was.down) self.play("wasted");
      hurtFor = Math.max(0, hurtFor - dt);
      if (!w.down && was.health - w.health > 3 && hurtFor <= 0) self.play("hurt", undefined, { gain: clamp((was.health - w.health) / 25, 0.5, 1) }), (hurtFor = 0.5);
      if (w.lightning && !was.lightning) {
        const off = 0.5 + 5 * rand(), a = rand() * 2 * Math.PI; // (how far off it struck: seconds)
        self.play("thunder", { x: w.ears.x + Math.cos(a) * 500, y: w.ears.y + 300, z: w.ears.z + Math.sin(a) * 500 }, { delay: off, gain: 1 - off * 0.1 });
      }
      if (f?.swimming && was.foot && !was.foot.swimming) self.play("splash", undefined, { gain: 0.5 + Math.min(0.5, falling / 14) });
      const engine = !!v && v.kind !== "none", had = !!was.vehicle && was.vehicle.kind !== "none";
      const car = (x: Ridden | undefined) => x?.kind === "petrol" || x?.kind === "diesel";
      if (engine && !had) {
        if (car(v)) self.play("car-door", v);
        if ((v!.damage ?? 0) < 100 && Math.abs(v!.speed) < 4 && (car(v) || v!.kind === "bike")) self.play("ignition", v), (starting = 0.7);
      } else if (!engine && had && car(was.vehicle)) self.play("car-door", was.vehicle);
    }

    // ---- on foot ----
    if (f) {
      if (!f.grounded && !f.swimming) falling = Math.max(falling, f.falling ?? 0);
      if (f.grounded && falling > 0) {
        if (falling > 2.5 && !f.swimming) self.play("land", undefined, { gain: clamp(falling / 11, 0.25, 1) });
        falling = 0;
        stride = 0;
      }
      if (f.swimming) {
        stride += dt * (f.speed > 0.2 ? 1 : 0.35);
        if (stride > 1.15) (stride = 0), self.play("swim", undefined, { gain: f.speed > 0.2 ? 1 : 0.5 });
      } else if (f.grounded && f.speed > 0.3) {
        stride += Math.min(f.speed, 12) * dt;
        const pace = clamp(0.62 + f.speed * 0.13, 0.7, 1.7); // metres to a step: longer at a run
        if (stride >= pace) {
          stride -= pace;
          if (stride > pace) stride = 0;
          foot = 1 - foot;
          self.play(`step-${f.ground}`, undefined, { gain: clamp(0.5 + f.speed * 0.09, 0.5, 1), rate: foot ? 1.03 : 0.98 });
        }
      } else if (f.speed < 0.1) stride = 0.4; // (setting off, the first step's soon)
      if (f.canopy && was?.foot && !was.foot.canopy) self.play("chute");
      const air = f.grounded || f.swimming ? 0 : (f.falling ?? 0);
      hum("fall", "rush", undefined, f.canopy ? 0.35 : clamp((air - 7) / 40, 0, 1), f.canopy ? 0.8 : 0.8 + Math.min(0.7, air / 70));
      hum("jetpack", "nitro", undefined, (f.jetpack ?? 0) * 0.75, 0.75 + 0.35 * (f.jetpack ?? 0));
    } else stride = falling = 0;
    if (!w.down && w.health < 30) {
      beat -= dt;
      if (beat <= 0) (beat = 0.65 + w.health * 0.018), self.play("heartbeat", undefined, { gain: 1 - w.health / 45 });
    } else beat = 0;

    // ---- what you're in ----
    if (v) ride(v, dt, hum);
    else revs = undefined;

    // ---- what's about ----
    const cars = w.others.filter((c) => c.kind === "car");
    const dist = (a: { x: number; z: number }) => (a.x - w.ears.x) ** 2 + (a.z - w.ears.z) ** 2;
    if (cars.length > MOST_CARS) cars.sort((a, b) => dist(a) - dist(b)).length = MOST_CARS;
    for (const c of cars) {
      if (c.speed > 0.8) hum(`car${c.id}`, "traffic", c, clamp(0.45 + c.speed / 22, 0, 1.2), 0.62 + c.speed / 34, { moves: true });
      else hum(`car${c.id}`, "engine-idle", c, 0.45, 0.95 + (c.id % 7) * 0.03);
    }
    for (const c of w.others) {
      if (c.kind === "car") continue;
      const going = Math.abs(c.speed);
      if (c.kind === "bus") hum(`bus${c.id}`, "diesel", c, 0.6 + Math.min(0.4, going / 14), going < 0.5 ? 0.5 : 0.75 + (going % 6) / 12, { moves: true });
      else if (c.kind === "train") hum(`train${c.id}`, "train", c, clamp(0.18 + going / 16, 0, 1.1), clamp(0.45 + going / 28, 0.45, 1.7), { moves: true });
      else hum(`${c.kind}${c.id}`, MOTION[c.kind], c, 0.8, 0.9, { moves: true });
    }
    w.fires.slice(0, 4).forEach((at, k) => hum(`fire${k}`, "fire", at, 1));
    if (w.wanted >= 2 && !w.down) {
      // two-tones coming: from where the nearest of them is, a street or two behind while there are only two stars
      siren = Math.min(1, siren + dt / 3);
      const near = [...w.police].sort((a, b) => dist(a) - dist(b))[0];
      const dx = near ? near.x - w.ears.x : 1, dz = near ? near.z - w.ears.z : 0, l = Math.hypot(dx, dz) || 1;
      const off = Math.max(l, 260 - 45 * w.wanted);
      hum("siren", "siren", { x: w.ears.x + (dx / l) * off, y: w.ears.y, z: w.ears.z + (dz / l) * off }, siren * (0.7 + 0.12 * w.wanted));
    } else siren = 0;

    // ---- the weather ----
    const roofed = shelter || (!!v && (v.kind === "petrol" || v.kind === "diesel" || v.kind === "prop" || v.kind === "rotor" || v.kind === "jet"));
    hum("rain", "rain", undefined, w.rain * (roofed ? 0.35 : 1), 1, { cut: roofed ? 1600 : OPEN });
    if (roofed) hum("roof", "rain-roof", undefined, w.rain * (w.indoors ? 0.45 : 0.9));
    const high = clamp((w.ears.y - w.sea - 150) / 700, 0, 1);
    const blow = clamp(0.1 + 0.3 * w.wind + 0.6 * high + 0.35 * w.rain, 0, 1.2);
    hum("wind", "wind", undefined, blow * (shelter ? 0.25 : roofed ? 0.4 : 1), 0.85 + 0.3 * high + 0.15 * w.rain, { cut: shelter ? WALL : OPEN });
    if (w.indoors && w.pub) hum("babble", "babble", undefined, 1);

    // ---- the sea: how far off the shore is, asked of the ground a spot at a time ----
    const under = (x: number, z: number) => w.ground(x, z) < w.sea - 0.2;
    const atSea = under(w.ears.x, w.ears.z);
    for (let k = 0; k < 2; k++) {
      const ring = [25, 60, 120, 200, 320, 480][Math.floor(probe / 12) % 6], a = ((probe % 12) / 12) * 2 * Math.PI;
      if (under(w.ears.x + Math.cos(a) * ring, w.ears.z + Math.sin(a) * ring) !== atSea) nearest = Math.min(nearest, ring);
      if (++probe % 72 === 0) (shore = nearest), (nearest = Infinity);
      else if (nearest < shore) shore = nearest; // (nearer than was thought: at once; further, once it's looked all round)
    }
    const up = Math.max(0, w.ears.y - w.sea - 30);
    const breaking = shore === Infinity ? 0 : clamp(1.05 - shore / 520, 0, 1) ** 1.6;
    const surf = Math.max(breaking, atSea ? 0.25 : 0) * clamp(1 - up / 250, 0, 1); // (out in the open, only the lap of it)
    seaNow += (surf - seaNow) * Math.min(1, dt * 1.5);
    if (seaNow > 0.005) hum("sea", "sea", undefined, seaNow * (roofed ? 0.3 : 1) * (0.75 + 0.35 * w.wind + 0.3 * w.rain), 1, { cut: shelter ? WALL : OPEN * Math.exp(-Math.min(shore, 480) / 260) });

    // ---- what lives about: now and then, from somewhere near ----
    if (shelter || w.rain > 0.5 || high > 0.75) return;
    const day = w.minutes > 330 && w.minutes < 1230, dawn = w.minutes > 300 && w.minutes < 480;
    const from = (near: number, far: number, over: number): At => {
      const a = rand() * 2 * Math.PI, d = near + rand() * (far - near), x = w.ears.x + Math.cos(a) * d, z = w.ears.z + Math.sin(a) * d;
      return { x, y: Math.max(w.sea, w.ground(x, z)) + over, z };
    };
    const low = w.ears.y - Math.max(w.sea, w.ground(w.ears.x, w.ears.z)) < 40; // (not from an aeroplane)
    if (!low) return;
    const onLand = (name: SoundName, at: At, gain: number) => under(at.x, at.z) || self.play(name, at, { gain }); // (in a tree)
    if (day && (bird -= dt) <= 0) (bird = (dawn ? 0.6 : 1.8) + rand() * (dawn ? 2.5 : 7)), onLand("bird", from(8, 45, 5), 0.6 + 0.4 * rand());
    if (!day && (owl -= dt) <= 0) (owl = 14 + rand() * 40), onLand("owl", from(30, 130, 8), 1);
    if (day && shore < 500 && (gull -= dt) <= 0) (gull = 4 + rand() * 12), self.play("gull", from(20, 110, 18));
    if (w.sheep?.length && (bleat -= dt) <= 0) {
      bleat = 2.5 + rand() * 7;
      const s = w.sheep[Math.floor(rand() * w.sheep.length)];
      self.play("sheep", { x: s.x, y: w.ground(s.x, s.z) + 0.8, z: s.z });
    }
  }

  function ride(v: Ridden, dt: number, hum: Hum) {
    const speed = Math.abs(v.speed), afloat = !!v.afloat || v.kind === "outboard", rolling = !v.airborne && !afloat;
    const dead = (v.damage ?? 0) >= 100;
    // the engine sits with you, not in front of you: its place gives a little to left or right as you look about
    if (!dead && (v.kind === "petrol" || v.kind === "bike" || v.kind === "diesel")) {
      revs ??= newRevs(v.kind);
      stepRevs(revs, v.kind, { speed: v.speed, throttle: v.throttle, free: v.airborne || (v.handbrake && speed > 3) }, dt);
      starting = Math.max(0, starting - dt);
      // (knocked about, it misses)
      const rough = (v.damage ?? 0) > 55 ? 1 - 0.35 * rand() : 1;
      if (starting < 0.25) for (const l of layersOf(revs, v.kind, v.pitch)) hum(`my-${l.sound}`, l.sound, v, l.gain * 2.2 * rough, l.rate, { inside: true, cut: 2600 + 9000 * revs.load });
    } else revs = undefined;
    if (!dead && v.kind === "outboard") {
      const pull = Math.min(1, Math.abs(v.throttle));
      hum("my-moto", "moto", v, 0.9 + 0.8 * pull, 0.34 + 0.3 * pull + speed * 0.022, { inside: true, cut: 2400 + 3000 * pull });
    }
    if (!dead && (v.kind === "prop" || v.kind === "jet" || v.kind === "rotor")) {
      const pull = clamp(Math.abs(v.throttle), 0, 1);
      hum("my-air", v.kind, v, 0.7 + 0.5 * pull, v.kind === "rotor" ? 0.88 + 0.16 * pull : 0.6 + 0.5 * pull + Math.min(0.15, speed / 600), { inside: true });
    }
    if (v.boosting) hum("nitro", "nitro", v, 1.6, 1, { inside: true });
    if (afloat) hum("wash", "wash", v, clamp(speed / 7, 0, 1.4), 0.75 + Math.min(0.6, speed / 20), { inside: true });
    else if (rolling && speed > 1) {
      // sliding, the tyres howl on a road and scrabble off it
      const slide = Math.max(0, Math.abs(v.slip ?? 0) - 1.6, v.handbrake && speed > 5 ? 2 : 0);
      if (v.road !== false) {
        hum("tyres", "tyres", v, clamp(speed / 24, 0, 1.6), 0.7 + Math.min(0.8, speed / 45), { inside: true });
        if (slide > 0) hum("skid", "skid", v, clamp(slide / 4, 0.15, 1.5), 0.85 + Math.min(0.35, speed / 70), { inside: true });
      } else hum("rough", "gravel", v, clamp(speed / 12 + slide / 4, 0, 2), 0.75 + Math.min(0.7, speed / 40), { inside: true });
    }
    if (speed > 12) hum("rush", "rush", undefined, clamp((speed - 12) / (v.kind === "jet" || v.kind === "prop" ? 90 : 34), 0, 1), 0.75 + Math.min(0.8, speed / 90));
  }

  return self;
}

export type SoundScene = ReturnType<typeof createSoundScene>;
