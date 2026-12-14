import { type Habit, type SubstanceId, substance } from "./substances";

/**
 * What being high or drunk does to your hands and feet, as the real things do, on top of the view's
 * colours and sway (substances.ts):
 * - **slow reactions:** the controls lag (cannabis, opioids, ketamine, drink)
 * - **drift:** walking and steering wander (drink, ketamine, psychedelics, opioids)
 * - **tremor:** shaky aim (stimulants, MDMA, come-downs, low sanity)
 * - **left and right swapped:** for a few seconds at a time (psychedelics, ketamine)
 * - **tripping over:** down for a moment, now and then, more often running (drink, ketamine, psychedelics)
 * - **nodding off:** the screen dims and the controls go, a second or three at a time (heroin)
 * Shared by the web game and the native ports.
 */

type Kind = ReturnType<typeof substance>["kind"];

/** How much of each a kind brings (0 to 1, and per second for the chances). */
type Profile = { lag: number; drift: number; tremor: number; swapRate: number; tripRate: number; nodRate: number };
const NONE: Profile = { lag: 0, drift: 0, tremor: 0, swapRate: 0, tripRate: 0, nodRate: 0 };
const HIGH: Record<Kind, Profile> = {
  cannabis: { lag: 0.3, drift: 0.06, tremor: 0, swapRate: 0, tripRate: 0.004, nodRate: 0 },
  stimulant: { lag: 0, drift: 0.03, tremor: 0.7, swapRate: 0, tripRate: 0.004, nodRate: 0 },
  empathogen: { lag: 0.1, drift: 0.08, tremor: 0.4, swapRate: 0, tripRate: 0.006, nodRate: 0 },
  dissociative: { lag: 0.6, drift: 0.3, tremor: 0.1, swapRate: 0.04, tripRate: 0.06, nodRate: 0 },
  opioid: { lag: 0.7, drift: 0.12, tremor: 0, swapRate: 0, tripRate: 0.01, nodRate: 0.07 },
  psychedelic: { lag: 0.15, drift: 0.18, tremor: 0.15, swapRate: 0.07, tripRate: 0.015, nodRate: 0 },
};
const COMEDOWN: Profile = { lag: 0.25, drift: 0.04, tremor: 0.35, swapRate: 0, tripRate: 0.003, nodRate: 0 };

/** What tripping over or nodding off was, to say. */
const TRIPS = [
  "You trip over a kerb.",
  "You trip over your own feet.",
  "You catch your foot on a loose paving slab and go flying.",
  "You trip over nothing at all.",
  "You go over on your ankle.",
  "You stumble into a wall and down you go.",
];

export type ImpairmentNow = {
  /** Left and right are swapped. */
  swapped: boolean;
  /** Seconds left of being down after a trip (no moving). */
  down: number;
  /** Nodding off: 0 awake, up to 1 gone (the screen dims and the controls go). */
  nod: number;
  /** How shaky (0 to 1): a jitter on the aim and the view. */
  tremor: number;
  /** Something to say, the frame it happens: a trip, nodding off, coming to. */
  say?: string;
  /** Health lost the frame you trip. */
  hurt?: number;
};

/** The sum of everything taken and drunk now (drink by its units, as items/pubs.ts counts them). */
export function profileOf(h: Habit, drinkUnits = 0): Profile {
  const p = { ...NONE };
  const add = (q: Profile, k = 1) => {
    p.lag = Math.min(0.9, p.lag + q.lag * k);
    p.drift = Math.min(0.6, p.drift + q.drift * k);
    p.tremor = Math.min(1, p.tremor + q.tremor * k);
    p.swapRate += q.swapRate * k;
    p.tripRate += q.tripRate * k;
    p.nodRate += q.nodRate * k;
  };
  for (const a of h.active) add(a.down ? COMEDOWN : HIGH[substance(a.id as SubstanceId).kind]);
  // drink: from a few units you're slower and wander; well gone, you fall over
  const drunk = Math.min(1.5, Math.max(0, drinkUnits - 2) / 8);
  add({ lag: 0.35, drift: 0.2, tremor: 0, swapRate: 0, tripRate: 0.025, nodRate: 0 }, drunk);
  // losing your grip: shaky
  if (h.sanity < 40) add({ ...NONE, tremor: 0.5 }, (40 - h.sanity) / 40);
  return p;
}

export function createImpairment(rand: () => number = Math.random) {
  let swapFor = 0; // seconds left of left and right swapped
  let downFor = 0; // seconds left down after a trip
  let nodFor = 0; // seconds left nodding off
  let nodLen = 0; // how long this one was to last (the fade in is from its start, not a fixed 3.5 s)
  let clock = 0;
  const phase = [rand() * 100, rand() * 100, rand() * 100];
  const lagged = { x: 0, y: 0, steer: 0 };
  let p: Profile = { ...NONE };
  let now: ImpairmentNow = { swapped: false, down: 0, nod: 0, tremor: 0 };
  // a slow wander, -1 to 1, its own for each axis
  const wander = (k: number) => Math.sin(clock * 0.53 + phase[k]) * 0.6 + Math.sin(clock * 1.37 + phase[k] * 1.7) * 0.4;
  const smooth = (dt: number, from: number, to: number) => (p.lag <= 0 ? to : from + (to - from) * (1 - Math.exp(-dt / (p.lag * 0.6))));
  return {
    /**
     * Step on `dt` seconds with what's taken and drunk; `onFoot`, `moving` and `running` for the chance of
     * tripping. Returns what's happening.
     */
    step(dt: number, h: Habit, drinkUnits: number, onFoot: boolean, moving: boolean, running: boolean): ImpairmentNow {
      clock += dt;
      p = profileOf(h, drinkUnits);
      now = { swapped: false, down: 0, nod: 0, tremor: p.tremor };
      swapFor = Math.max(0, swapFor - dt);
      downFor = Math.max(0, downFor - dt);
      const wasNodding = nodFor > 0;
      nodFor = Math.max(0, nodFor - dt);
      if (swapFor === 0 && rand() < p.swapRate * dt) swapFor = 3 + rand() * 4;
      if (nodFor === 0 && rand() < p.nodRate * dt) {
        nodFor = nodLen = 1.5 + rand() * 2;
        now.say = "You're nodding off…";
      } else if (wasNodding && nodFor === 0) now.say = "You come to with a start.";
      if (onFoot && moving && downFor === 0 && rand() < p.tripRate * (running ? 2.5 : 1) * dt) {
        downFor = 1.6;
        now.say = TRIPS[Math.floor(rand() * TRIPS.length)];
        now.hurt = 2 + Math.round(rand() * 3);
      }
      now.swapped = swapFor > 0;
      now.down = downFor;
      // nodding: it comes over you and lifts, not all at once
      now.nod = nodFor > 0 ? Math.min(1, nodFor * 2, (nodLen - nodFor) * 2) : 0;
      return now;
    },
    /** Walking (or the free camera): the stick or keys as you mean them, to what your feet do. */
    move(x: number, y: number, dt: number): [number, number] {
      if (now.down > 0 || now.nod > 0.5) {
        lagged.x = lagged.y = 0;
        return [0, 0];
      }
      const sx = now.swapped ? -x : x;
      const going = Math.min(1, Math.hypot(x, y));
      lagged.x = smooth(dt, lagged.x, sx + p.drift * wander(0) * going);
      lagged.y = smooth(dt, lagged.y, y);
      return [lagged.x, lagged.y];
    },
    /** Steering (a car, a bike, an aircraft's roll), -1 to 1. */
    steer(v: number, dt: number): number {
      if (now.nod > 0.5) return lagged.steer; // gone: the wheel stays where it was
      lagged.steer = Math.max(-1, Math.min(1, smooth(dt, lagged.steer, (now.swapped ? -v : v) + p.drift * wander(1))));
      return lagged.steer;
    },
    /** Into or out of a vehicle: what your hands and feet were doing doesn't carry over. */
    reset() {
      lagged.x = lagged.y = lagged.steer = 0;
    },
    /** A shake to add to the look (radians): yaw, pitch. */
    shake(): [number, number] {
      if (now.tremor <= 0) return [0, 0];
      const k = now.tremor * 0.004;
      return [(rand() - 0.5) * k + Math.sin(clock * 9.1 + phase[2]) * k, (rand() - 0.5) * k + Math.sin(clock * 7.3) * k];
    },
    /** A CSS filter for nodding off (the screen dimming), or "". */
    filter(): string {
      return now.nod > 0 ? `brightness(${(1 - now.nod * 0.85).toFixed(2)})` : "";
    },
    now: () => now,
  };
}
