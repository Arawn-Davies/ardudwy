/**
 * The sounds, made from nothing: each take of each sound in the catalogue, as samples at SAMPLE_RATE. The web game
 * makes them as it runs (in a worker), the native ports' build writes them to files; both get the same samples.
 */
import type { SoundName } from "./catalogue.ts";
import { SAMPLE_RATE as SR, biquad, mixIn, noise, param, samples } from "./dsp.ts";
import { renderCheer, renderSmash } from "./synth.ts";

type Rand = () => number;

/** A random number maker from a seed (mulberry32): every build's takes the same. */
function seeded(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = 2 * Math.PI;
const between = (rand: Rand, a: number, b: number) => a + (b - a) * rand();

/** Made as loud as `rms` on average, its peaks no higher than 0.95 (squashed, not cut off). */
function level(x: Float32Array, rms: number): Float32Array {
  let s = 0;
  for (const v of x) s += v * v;
  const k = rms / (Math.sqrt(s / x.length) || 1);
  for (let i = 0; i < x.length; i++) x[i] = 0.95 * Math.tanh((x[i] * k) / 0.95);
  return x;
}

/** Its highest peak at `top`, and its two ends brought to nothing (a click otherwise). */
function shaped(x: Float32Array, top = 0.9, lead = 0.0015, tail = 0.03): Float32Array {
  const a = samples(lead), b = Math.min(samples(tail), x.length >> 1);
  for (let i = 0; i < a; i++) x[i] *= i / a;
  for (let i = 0; i < b; i++) x[x.length - 1 - i] *= i / b;
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  for (let i = 0; i < x.length; i++) x[i] *= top / (m || 1);
  return x;
}

/** Noise through a band, dying away with time constant `decay`: the stuff of steps, bangs and knocks. */
function burst(rand: Rand, seconds: number, decay: number, low: number, high: number, attack = 0.001): Float32Array {
  const x = noise(samples(seconds), rand);
  biquad(x, "highpass", low);
  biquad(x, "lowpass", high);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    x[i] *= Math.min(1, t / attack) * Math.exp(-t / decay);
  }
  return x;
}

/** A tone sliding from f0 to f1 (time constant `slide`), dying away with time constant `decay`. */
function thump(seconds: number, f0: number, f1: number, slide: number, decay: number): Float32Array {
  const x = new Float32Array(samples(seconds));
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    phase += (f1 + (f0 - f1) * Math.exp(-t / slide)) / SR;
    x[i] = Math.sin(TAU * phase) * Math.min(1, t / 0.002) * Math.exp(-t / decay);
  }
  return x;
}

/** Struck metal or a bell: tones at `partials` ([hz, how loud, seconds to die away]). */
function rung(seconds: number, partials: [number, number, number][]): Float32Array {
  const x = new Float32Array(samples(seconds));
  for (const [f, a, d] of partials) for (let i = 0; i < x.length; i++) x[i] += a * Math.sin((TAU * f * i) / SR) * Math.exp(-i / SR / d);
  return x;
}

const mix = (seconds: number, ...parts: [Float32Array, number, number?][]): Float32Array => {
  const out = new Float32Array(samples(seconds));
  for (const [x, gain, at = 0] of parts) mixIn(out, x, at, () => gain);
  return out;
};

/** Noise that goes round without a join, through a band. */
function hiss(rand: Rand, seconds: number, low: number, high: number, q = 0.707): Float32Array {
  const x = noise(samples(seconds), rand);
  biquad(x, "highpass", low, q, 0, true);
  return biquad(x, "lowpass", high, q, 0, true);
}

/** A slow, uneven swell that goes round: 1 on average, `depth` either way, `waves` of it to the loop. */
function swell(rand: Rand, n: number, depth: number, waves: number[]): (i: number) => number {
  const parts = waves.map((w) => ({ w, p: rand() * TAU, a: between(rand, 0.6, 1) }));
  const sum = parts.reduce((s, p) => s + p.a, 0);
  return (i) => 1 + (depth * parts.reduce((s, p) => s + p.a * Math.sin((TAU * p.w * i) / n + p.p), 0)) / sum;
}

/**
 * An engine at one speed: each cylinder's firing a thud of gas down the exhaust, no two cylinders quite alike
 * (that's the burble), rung through the pipe's own notes, with the hiss of the intake and the valves' tick.
 */
function engine(
  rand: Rand,
  o: { hz: number; cylinders: number; cycles: number; pipe: [number, number, number][]; top: number; rough: number; tick: number; drive: number; beats?: number[] },
): Float32Array {
  const n = Math.round((o.cycles * o.cylinders * SR) / o.hz);
  const x = new Float32Array(n), air = new Float32Array(n);
  const own = Array.from({ length: o.cylinders }, () => ({ a: 1 + o.rough * (rand() - 0.5) * 2, t: o.rough * 0.08 * (rand() - 0.5) }));
  const decay = Math.min(0.006, 0.35 / o.hz) * SR, rise = decay * 0.22;
  for (let c = 0; c < o.cycles; c++)
    for (let k = 0; k < o.cylinders; k++) {
      const beat = o.beats ? o.beats[k] : k / o.cylinders;
      const at = Math.round(((c + beat + own[k].t) * n) / o.cycles);
      const a = own[k].a * (1 + o.rough * 0.25 * (rand() - 0.5));
      for (let j = 0; j < decay * 7; j++) {
        const i = (at + j + n) % n;
        x[i] += a * (Math.exp(-j / decay) - Math.exp(-j / rise));
        air[i] += a * (rand() * 2 - 1) * Math.exp(-j / (decay * 0.7));
      }
    }
  biquad(x, "highpass", 28, 0.707, 0, true);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = x[i] * 0.55;
  for (const [f, q, g] of o.pipe) {
    const y = biquad(x.slice(), "bandpass", f, q, 0, true);
    for (let i = 0; i < n; i++) out[i] += y[i] * g;
  }
  biquad(air, "highpass", 1400, 0.707, 0, true);
  biquad(air, "lowpass", 5500, 0.707, 0, true);
  for (let i = 0; i < n; i++) out[i] += air[i] * o.tick;
  level(out, 0.25);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * o.drive);
  biquad(out, "lowpass", o.top, 0.707, 0, true);
  return level(out, 0.2);
}

const PIPE: [number, number, number][] = [[95, 2.2, 0.9], [190, 2.5, 0.8], [410, 3, 0.55], [880, 3, 0.35]];

/** Something crunched underfoot or under a tyre: `count` little grains spread over the loop (or the step). */
function grains(rand: Rand, n: number, count: number, low: number, high: number, loop: boolean, when: () => number = rand): Float32Array {
  const x = new Float32Array(n);
  for (let g = 0; g < count; g++) {
    const at = Math.floor(when() * n), a = between(rand, 0.2, 1) ** 2, d = between(rand, 0.0008, 0.004) * SR;
    const f = Math.exp(between(rand, Math.log(low), Math.log(high))) / SR, p = rand() * TAU;
    for (let j = 0; j < d * 6; j++) {
      const i = at + j;
      if (i >= n && !loop) break;
      x[i % n] += a * Math.sin(TAU * f * j + p) * Math.exp(-j / d) * Math.min(1, j / 6);
    }
  }
  return x;
}

type Note = { at: number; for: number; f0: number; f1: number; a?: number; trill?: number; deep?: number };
/** A bird's phrase: whistled notes, each sliding, some trilled. */
function whistled(seconds: number, notes: Note[]): Float32Array {
  const x = new Float32Array(samples(seconds));
  for (const o of notes) {
    let phase = 0;
    const n = samples(o.for), from = samples(o.at);
    for (let j = 0; j < n && from + j < x.length; j++) {
      const u = j / n;
      const f = o.f0 + (o.f1 - o.f0) * u + (o.trill ? (o.deep ?? 0) * Math.sin((TAU * o.trill * j) / SR) : 0);
      phase += f / SR;
      const e = Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.7;
      x[from + j] += (o.a ?? 1) * e * (Math.sin(TAU * phase) + 0.12 * Math.sin(2 * TAU * phase));
    }
  }
  return x;
}

const BIRDS: ((r: Rand) => [number, Note[]])[] = [
  // a blackbird's slow, fluty phrase
  (r) => [1.9, [0, 0.24, 0.5, 0.78, 1.1].map((at, k) => ({ at, for: 0.2, f0: between(r, 1700, 2500), f1: between(r, 1600, 2700), trill: k === 4 ? 28 : 0, deep: 260 }))],
  // a robin's thin, tumbling one
  (r) => [1.7, Array.from({ length: 12 }, (_, k) => ({ at: 0.02 + k * 0.13, for: 0.1, f0: between(r, 3200, 5600), f1: between(r, 2600, 5200), a: between(r, 0.4, 1) }))],
  // a great tit: "teacher, teacher"
  () => [1.5, [0, 1, 2, 3].flatMap((k) => [{ at: 0.02 + k * 0.34, for: 0.13, f0: 4200, f1: 4100 }, { at: 0.17 + k * 0.34, for: 0.13, f0: 3100, f1: 3050 }])],
  // sparrows' chirps
  (r) => [1.3, Array.from({ length: 5 }, (_, k) => ({ at: 0.02 + k * 0.24 + r() * 0.05, for: 0.07, f0: between(r, 4200, 5200), f1: between(r, 2800, 3400) }))],
  // a chaffinch: a rattle running down, and a flourish
  () => [1.9, [...Array.from({ length: 11 }, (_, k) => ({ at: 0.02 + k * 0.115, for: 0.08, f0: 5000 - k * 190, f1: 3700 - k * 130 })), { at: 1.32, for: 0.3, f0: 2700, f1: 4600, trill: 22, deep: 500 }]],
  // a wren's trill, far louder than it ought to be
  (r) => [2.1, [...Array.from({ length: 6 }, (_, k) => ({ at: 0.02 + k * 0.11, for: 0.08, f0: between(r, 4300, 6000), f1: between(r, 3800, 5400) })), { at: 0.75, for: 0.75, f0: 4700, f1: 4500, trill: 30, deep: 900 }, { at: 1.6, for: 0.3, f0: 5600, f1: 4300 }]],
];

/** A voice of sorts: a buzz at `pitch(t)` through the mouth's notes. `rough`: how much it shakes. */
function voiced(rand: Rand, seconds: number, pitch: (t: number) => number, formants: [number, number, number][], shake: [number, number], envelope: (t: number) => number, breath = 0.08): Float32Array {
  const n = samples(seconds);
  const x = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    phase += (pitch(t) * (1 + shake[1] * 0.06 * Math.sin(TAU * shake[0] * t))) / SR;
    const u = phase - Math.floor(phase);
    x[i] = (2 * u - 1 + (rand() * 2 - 1) * breath) * (1 - shake[1] * 0.5 * (1 + Math.sin(TAU * shake[0] * t))) * envelope(t);
  }
  const out = new Float32Array(n);
  for (const [f, q, g] of formants) {
    const y = biquad(x.slice(), "bandpass", f, q);
    for (let i = 0; i < n; i++) out[i] += y[i] * g;
  }
  return out;
}

const hump = (seconds: number, rise = 0.12, fall = 0.4) => (t: number) => Math.max(0, Math.min(1, t / (seconds * rise), (seconds - t) / (seconds * fall)));

/** A shot: the crack, the blast behind it, the thud in your chest and the echo off the hills. */
function gunshot(r: Rand, o: { crack: number; body: number; low: number; tail: number; dull: number }): Float32Array {
  const s = 0.25 + o.tail * 3.2;
  const x = mix(s,
    [burst(r, 0.05, 0.004, 2500, 14000, 0.0002), 1.2 * o.crack],
    [burst(r, 0.5, o.body, 250, o.dull, 0.0006), 1.6],
    [thump(0.4, 170 * o.low, 48 * o.low, 0.03, 0.09), 1.1],
    [burst(r, s, o.tail, 120, 900, 0.03), 0.5, 0.02],
    [burst(r, s - 0.2, o.tail * 0.8, 200, 700, 0.05), 0.28, 0.17]);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 2.2);
  return shaped(x, 0.95, 0.0004, 0.12);
}

/** Metal hitting something: the crunch, the panels ringing, bits coming off. */
function wreckage(r: Rand, s: number, hard: number): Float32Array {
  const panels = Array.from({ length: 16 }, (): [number, number, number] => [Math.exp(between(r, Math.log(130), Math.log(2600))), between(r, 0.15, 0.6), between(r, 0.03, 0.16 * hard)]);
  const x = mix(s, [burst(r, 0.4, 0.05 * hard, 180, 5200, 0.0008), 1.7], [thump(0.35, 130, 52, 0.04, 0.09), 1.3], [rung(s, panels), 0.5]);
  for (let k = 0; k < 5 * hard; k++) mixIn(x, burst(r, 0.12, 0.018, 600, 6500), between(r, 0.03, 0.2 * hard), () => between(r, 0.3, 0.9) * 0.6);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 1.6);
  return shaped(x, 0.92, 0.0006, 0.08);
}

/** A foot put down: heel, then toe. */
const footfall = (heel: Float32Array, toe: Float32Array, apart: number, s = 0.32) => shaped(mix(s, [heel, 1], [toe, 0.6, apart]), 0.8);

type Render = (r: Rand, take: number) => Float32Array;
const RENDER: Record<SoundName, Render> = {
  // ---- engines ----
  "engine-idle": (r) => engine(r, { hz: 30, cylinders: 4, cycles: 14, pipe: PIPE, top: 2200, rough: 0.35, tick: 0.35, drive: 1.6 }),
  "engine-mid": (r) => engine(r, { hz: 88, cylinders: 4, cycles: 34, pipe: PIPE, top: 3600, rough: 0.2, tick: 0.3, drive: 2.4 }),
  "engine-high": (r) => engine(r, { hz: 176, cylinders: 4, cycles: 64, pipe: PIPE, top: 5600, rough: 0.14, tick: 0.3, drive: 3.2 }),
  moto: (r) => engine(r, { hz: 80, cylinders: 2, cycles: 60, pipe: [[140, 2, 1], [330, 3, 0.8], [1100, 3, 0.5]], top: 5200, rough: 0.16, tick: 0.35, drive: 3, beats: [0, 0.42] }),
  diesel: (r) => {
    const x = engine(r, { hz: 48, cylinders: 4, cycles: 20, pipe: [[70, 2, 1], [150, 2.5, 0.8], [320, 3, 0.4]], top: 2600, rough: 0.3, tick: 0.3, drive: 2 });
    // the clatter of it
    const knock = new Float32Array(x.length), every = x.length / 80;
    for (let k = 0; k < 80; k++) {
      const at = Math.round(k * every), a = between(r, 0.5, 1);
      for (let j = 0; j < 260; j++) knock[(at + j) % x.length] += a * (r() * 2 - 1) * Math.exp(-j / 45);
    }
    biquad(knock, "bandpass", 1900, 1.4, 0, true);
    for (let i = 0; i < x.length; i++) x[i] += knock[i] * 0.55;
    return level(x, 0.2);
  },
  prop: (r) => {
    const x = engine(r, { hz: 100, cylinders: 4, cycles: 60, pipe: [[85, 1.6, 1.2], [210, 2, 0.8], [520, 2.5, 0.4]], top: 3000, rough: 0.16, tick: 0.2, drive: 2.4 });
    // the blades, cutting the air
    const air = hiss(r, x.length / SR, 300, 2400);
    const n = x.length;
    for (let i = 0; i < n; i++) x[i] += air[i] * 0.4 * (0.4 + 0.6 * Math.abs(Math.sin((TAU * 100 * i) / n))) ** 2;
    return level(x, 0.2);
  },
  jet: (r) => {
    const roar = hiss(r, 3, 60, 1100), high = hiss(r, 3, 1200, 5200), n = roar.length, s = swell(r, n, 0.12, [2, 5, 9]);
    for (let i = 0; i < n; i++) {
      const whine = Math.sin((TAU * 6600 * i) / n) * 0.5 + Math.sin((TAU * 9930 * i) / n) * 0.3;
      roar[i] = (roar[i] * 1.6 + high[i] * 0.35) * s(i) + whine * 0.05;
    }
    return level(roar, 0.2);
  },
  rotor: (r) => {
    const x = hiss(r, 2, 60, 900), whine = hiss(r, 2, 1500, 4000), n = x.length;
    for (let i = 0; i < n; i++) {
      const u = (i * 22) / n % 1; // (two blades, eleven of each to the loop: 11 thuds a second)
      const slap = Math.exp(-((u - 0.12) ** 2) / 0.006);
      x[i] = x[i] * (0.25 + 2.6 * slap) + Math.sin((TAU * 70 * i) / n) * 0.05 + 0.5 * slap * Math.sin(TAU * u * 3) + whine[i] * 0.12 + 0.03 * Math.sin((TAU * 3700 * i) / n);
    }
    return level(x, 0.19);
  },

  // ---- the road, the air and the water ----
  traffic: (r) => {
    const x = engine(r, { hz: 72, cylinders: 4, cycles: 40, pipe: PIPE, top: 1500, rough: 0.2, tick: 0.1, drive: 1.6 });
    const road = hiss(r, x.length / SR, 180, 1500), s = swell(r, x.length, 0.15, [2, 3, 7]);
    for (let i = 0; i < x.length; i++) x[i] = x[i] * 0.55 + road[i] * 1.1 * s(i);
    return level(x, 0.2);
  },
  tyres: (r) => {
    const x = hiss(r, 2.5, 110, 850), top = hiss(r, 2.5, 900, 3200), s = swell(r, x.length, 0.16, [2, 5, 11]);
    for (let i = 0; i < x.length; i++) x[i] = (x[i] + top[i] * 0.3) * s(i);
    return level(x, 0.2);
  },
  gravel: (r) => {
    const n = samples(2), x = grains(r, n, 1500, 700, 5200, true), low = hiss(r, 2, 80, 500);
    for (let i = 0; i < n; i++) x[i] += low[i] * 0.9;
    return level(x, 0.18);
  },
  skid: (r) => {
    // rubber letting go and catching, hundreds of times a second: a howl that never quite holds its note
    const n = samples(2), x = new Float32Array(n), air = hiss(r, 2, 500, 4500);
    for (const [cycles, a] of [[1740, 1], [2090, 0.7], [2610, 0.35], [3480, 0.4]] as const) {
      const p = r() * TAU, w1 = 3 + Math.floor(r() * 4), w2 = 11 + Math.floor(r() * 7), q = r() * TAU;
      for (let i = 0; i < n; i++) {
        const u = i / n;
        x[i] += a * Math.sin(TAU * cycles * u + p + 5 * Math.sin(TAU * w1 * u + q) + 1.6 * Math.sin(TAU * w2 * u));
      }
    }
    const s = swell(r, n, 0.35, [3, 7, 13]);
    for (let i = 0; i < n; i++) x[i] = Math.tanh(x[i] * 0.9) * 0.6 * s(i) + air[i] * 0.55;
    return level(x, 0.18);
  },
  rush: (r) => {
    const x = hiss(r, 4, 220, 1700), s = swell(r, x.length, 0.25, [2, 3, 7, 11]);
    for (let i = 0; i < x.length; i++) x[i] *= s(i);
    return level(x, 0.2);
  },
  wash: (r) => {
    const x = hiss(r, 3, 260, 2600), s = swell(r, x.length, 0.5, [4, 7, 13, 19]), g = grains(r, x.length, 160, 350, 1300, true);
    for (let i = 0; i < x.length; i++) x[i] = x[i] * s(i) + g[i] * 0.35;
    return level(x, 0.19);
  },
  nitro: (r) => {
    const x = hiss(r, 2, 140, 1400), top = hiss(r, 2, 2200, 9000), s = swell(r, x.length, 0.3, [17, 29, 41]);
    for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 3 * s(i)) + top[i] * 0.6;
    return level(x, 0.2);
  },
  train: (r) => {
    // the engine under the floor, the wheels' rumble, and the joints: two axles, then the next bogie's two
    const x = engine(r, { hz: 60, cylinders: 6, cycles: 24, pipe: [[60, 2, 1.2], [130, 2.5, 0.7], [300, 3, 0.3]], top: 1200, rough: 0.2, tick: 0.1, drive: 1.6 });
    const n = x.length, roll = hiss(r, n / SR, 45, 420), sing = hiss(r, n / SR, 1500, 3200);
    for (let i = 0; i < n; i++) x[i] = x[i] * 0.45 + roll[i] * 1.5 + sing[i] * 0.12;
    for (const at of [0.06, 0.15, 0.56, 0.65]) {
      const hit = mix(0.2, [burst(r, 0.12, 0.018, 250, 2600), 1.1], [rung(0.2, [[410, 0.4, 0.03], [1130, 0.25, 0.02]]), 1], [thump(0.2, 90, 60, 0.02, 0.05), 1]);
      const o = Math.round(at * n);
      for (let j = 0; j < hit.length; j++) x[(o + j) % n] += hit[j] * 0.55;
    }
    return level(x, 0.2);
  },

  // ---- the weather and the place ----
  wind: (r) => {
    const x = hiss(r, 8, 70, 420), whistle = biquad(noise(samples(8), r), "bandpass", 640, 5, 0, true), n = x.length;
    const s = swell(r, n, 0.55, [1, 2, 3, 5]), w = swell(r, n, 0.9, [1, 3, 4]);
    for (let i = 0; i < n; i++) x[i] = x[i] * s(i) + whistle[i] * 0.35 * w(i);
    return level(x, 0.18);
  },
  rain: (r) => {
    const x = hiss(r, 4, 900, 9000), n = x.length, drops = grains(r, n, 1400, 1400, 7000, true), s = swell(r, n, 0.12, [1, 2, 5]);
    for (let i = 0; i < n; i++) x[i] = x[i] * 0.55 * s(i) + drops[i] * 0.5;
    return level(x, 0.17);
  },
  "rain-roof": (r) => {
    const x = hiss(r, 4, 200, 1300), n = x.length, drops = grains(r, n, 900, 260, 1500, true);
    for (let i = 0; i < n; i++) x[i] = x[i] * 0.4 + drops[i];
    return level(x, 0.18);
  },
  sea: (r) => {
    // two waves: each swells, breaks, and draws back through the stones
    const s = 13, x = hiss(r, s, 90, 700), n = x.length, foam = hiss(r, s, 700, 5200), out = new Float32Array(n);
    const wave = (t: number, at: number, big: number) => {
      const u = (((t - at) % s) + s) % s;
      return big * (u < 1.6 ? (u / 1.6) ** 2 : Math.exp(-(u - 1.6) / 1.5));
    };
    for (let i = 0; i < n; i++) {
      const t = i / SR, body = wave(t, 0.4, 1) + wave(t, 6.6, 0.75), spray = wave(t, 0.9, 1) + wave(t, 7.2, 0.7);
      out[i] = x[i] * (0.28 + body) + foam[i] * (0.06 + 0.7 * spray);
    }
    return level(out, 0.17);
  },
  fire: (r) => {
    const x = hiss(r, 3, 60, 500), n = x.length, s = swell(r, n, 0.4, [4, 9, 14]), snap = grains(r, n, 260, 900, 6500, true);
    for (let i = 0; i < n; i++) x[i] = x[i] * s(i) + snap[i] * 0.9;
    return level(x, 0.17);
  },
  babble: (r) => {
    // a dozen people talking at once, no word of it to be made out
    const s = 6, n = samples(s), out = new Float32Array(n);
    for (let v = 0; v < 12; v++) {
      const f = between(r, 95, 230), x = new Float32Array(n), cycles = Math.round(f * s), p = r();
      const w = 2 + Math.floor(r() * 5), d = between(r, 1, 4), rate = 14 + Math.floor(r() * 12), pause = 1 + Math.floor(r() * 3), q = r() * TAU;
      for (let i = 0; i < n; i++) {
        const u = i / n, ph = cycles * u + p + d * Math.sin(TAU * w * u);
        const talk = Math.max(0, Math.sin(TAU * rate * u + 2 * Math.sin(TAU * 3 * u + q))) * Math.max(0, Math.min(1, 0.6 + 1.6 * Math.sin(TAU * pause * u + q)));
        x[i] = (2 * (ph - Math.floor(ph)) - 1) * talk;
      }
      const a = biquad(x.slice(), "bandpass", between(r, 420, 720), 3, 0, true), b = biquad(x, "bandpass", between(r, 1100, 2000), 4, 0, true);
      for (let i = 0; i < n; i++) out[i] += a[i] + b[i] * 0.5;
    }
    const room = hiss(r, s, 200, 900);
    for (let i = 0; i < n; i++) out[i] += room[i] * 0.12;
    return level(out, 0.15);
  },
  siren: (r) => {
    // two tones, turn about; the horn's own buzz on them, and the street's echo
    const s = 2.2, n = samples(s), x = new Float32Array(n);
    const hi = Math.round(960 * s * 0.5), lo = Math.round(770 * s * 0.5);
    for (let i = 0; i < n; i++) {
      const first = i < n / 2, u = first ? (2 * i) / n : (2 * i) / n - 1, k = first ? hi : lo;
      const e = Math.min(1, u * 40, (1 - u) * 40);
      for (let h = 1; h <= 7; h++) x[i] += (e * Math.sin(TAU * k * h * u)) / h ** 0.8;
    }
    const late = samples(0.11), out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = x[i] + 0.3 * x[(i - late + n) % n] + 0.15 * x[(i - 2 * late + n) % n] + (r() - 0.5) * 0.02;
    biquad(out, "lowpass", 3600, 0.707, 0, true);
    return level(out, 0.18);
  },

  // ---- you ----
  "step-road": (r) => footfall(mix(0.3, [burst(r, 0.08, 0.009, 900, between(r, 3200, 4800)), 1], [thump(0.12, between(r, 130, 170), 85, 0.02, 0.025), 0.8]), burst(r, 0.1, 0.014, 1300, 5200, 0.004), between(r, 0.05, 0.075)),
  "step-grass": (r) => footfall(mix(0.3, [burst(r, 0.22, 0.045, 1500, 6500, 0.012), 1], [thump(0.12, 100, 65, 0.02, 0.03), 0.7]), burst(r, 0.2, 0.04, 2200, 8000, 0.015), between(r, 0.05, 0.08)),
  "step-sand": (r) => footfall(mix(0.3, [burst(r, 0.25, 0.05, 350, 2600, 0.014), 1], [thump(0.12, 85, 60, 0.02, 0.03), 0.6]), burst(r, 0.2, 0.05, 500, 3400, 0.02), between(r, 0.07, 0.1)),
  "step-boards": (r) => footfall(mix(0.3, [thump(0.2, between(r, 190, 240), 125, 0.015, 0.045), 1.2], [rung(0.2, [[between(r, 270, 330), 0.4, 0.03], [between(r, 560, 700), 0.25, 0.018]]), 1], [burst(r, 0.06, 0.006, 700, 3500), 0.6]), thump(0.12, 170, 120, 0.01, 0.025), between(r, 0.06, 0.09)),
  "step-water": (r) => shaped(mix(0.42, [burst(r, 0.4, 0.09, 500, 5200, 0.012), 1], [grains(r, samples(0.4), 26, 450, 1900, false, () => r() * 0.7), 0.8], [thump(0.15, 140, 80, 0.03, 0.04), 0.5]), 0.8),
  land: (r) => shaped(mix(0.45, [thump(0.35, 120, 46, 0.04, 0.08), 1.4], [burst(r, 0.2, 0.03, 300, 3600), 0.9], [burst(r, 0.25, 0.05, 900, 5000, 0.01), 0.35, 0.05])),
  splash: (r) => shaped(mix(1.3, [burst(r, 1.2, 0.22, 350, 6500, 0.012), 1], [thump(0.4, 120, 52, 0.05, 0.1), 0.9], [grains(r, samples(1.2), 130, 500, 2800, false, () => 0.08 + r() ** 1.7 * 0.8), 0.8]), 0.9, 0.0015, 0.2),
  swim: (r) => shaped(mix(0.8, [burst(r, 0.75, 0.16, 400, 3200, 0.1), 1], [grains(r, samples(0.7), 34, 380, 1500, false, () => 0.1 + r() * 0.65), 0.7]), 0.7, 0.01, 0.15),
  chute: (r) => shaped(mix(1.1, [burst(r, 0.9, 0.2, 180, 2600, 0.09), 1], [thump(0.5, 95, 46, 0.05, 0.13), 1.5, 0.22], [burst(r, 0.4, 0.05, 700, 6000), 0.9, 0.22]), 0.9, 0.005, 0.2),
  heartbeat: () => shaped(mix(0.55, [thump(0.2, 72, 46, 0.03, 0.05), 1], [thump(0.2, 62, 42, 0.03, 0.05), 0.7, 0.24]), 0.9, 0.004, 0.06),
  hurt: (r) => {
    const s = between(r, 0.24, 0.34), f = between(r, 135, 165);
    const cry = voiced(r, s, (t) => f * (1.25 - (0.55 * t) / s), [[620, 4, 1], [1080, 5, 0.6], [2500, 6, 0.2]], [38, 0.25], hump(s, 0.08, 0.6), 0.25);
    return shaped(mix(s + 0.08, [cry, 1], [thump(0.2, 105, 60, 0.02, 0.04), 0.35]), 0.85, 0.003, 0.05);
  },

  // ---- fighting ----
  swing: (r) => {
    const s = 0.26, x = noise(samples(s), r), top = between(r, 1100, 1700);
    biquad(x, "bandpass", (t) => 350 + top * Math.sin((Math.PI * Math.min(t, s)) / s) ** 2, 1.3);
    const e = hump(s, 0.45, 0.5);
    for (let i = 0; i < x.length; i++) x[i] *= e(i / SR) ** 2;
    return shaped(x, 0.8);
  },
  punch: (r) => shaped(mix(0.28, [thump(0.25, between(r, 150, 200), 62, 0.02, 0.05), 1.3], [burst(r, 0.1, 0.012, 500, 4200), 1], [burst(r, 0.2, 0.03, 200, 1100), 0.5]), 0.92, 0.0008),
  pistol: (r) => gunshot(r, { crack: 1, body: 0.045, low: 1.1, tail: 0.2, dull: 4200 }),
  shotgun: (r) => gunshot(r, { crack: 0.7, body: 0.09, low: 0.8, tail: 0.32, dull: 2700 }),
  smg: (r) => gunshot(r, { crack: 0.9, body: 0.03, low: 1.25, tail: 0.1, dull: 4600 }),
  rifle: (r) => gunshot(r, { crack: 1.5, body: 0.07, low: 0.9, tail: 0.48, dull: 5200 }),
  airgun: (r) => shaped(mix(0.2, [burst(r, 0.12, 0.014, 900, 7000), 1], [thump(0.1, 330, 190, 0.01, 0.018), 0.7])),
  click: (r) => shaped(mix(0.08, [burst(r, 0.03, 0.002, 1800, 9000, 0.0003), 1], [rung(0.07, [[2350, 0.5, 0.007], [3900, 0.3, 0.004]]), 1]), 0.7, 0.0005, 0.02),
  reload: (r) => {
    const clack = (f: number) => mix(0.14, [burst(r, 0.06, 0.005, 1100, 8000), 1], [rung(0.12, [[f, 0.5, 0.012], [f * 2.3, 0.3, 0.007]]), 1], [thump(0.08, 220, 130, 0.01, 0.015), 0.6]);
    return shaped(mix(1.15, [clack(1250), 0.7], [clack(900), 1, 0.52], [burst(r, 0.1, 0.03, 1500, 6000, 0.02), 0.3, 0.8], [clack(1500), 0.95, 0.9]), 0.85);
  },
  boom: (r) => {
    const x = noise(samples(3.4), r);
    biquad(x, "lowpass", (t) => 90 + 3400 * Math.exp(-t / 0.22), 0.8);
    const e = param(0, [{ at: 0.006, value: 1, kind: "linear" }, { at: 0.5, value: 0.42, kind: "exp" }, { at: 3.3, value: 0.001, kind: "exp" }]);
    for (let i = 0; i < x.length; i++) x[i] *= e(i / SR);
    const y = mix(3.4, [x, 2.4], [thump(1.6, 88, 27, 0.13, 0.42), 1.5], [burst(r, 0.1, 0.008, 1500, 12000, 0.0004), 0.9], [grains(r, samples(2.6), 90, 500, 4500, false, () => 0.1 + r() ** 1.5 * 0.8), 0.22, 0.2]);
    for (let i = 0; i < y.length; i++) y[i] = Math.tanh(y[i] * 1.7);
    return shaped(y, 0.96, 0.0008, 0.4);
  },

  // ---- vehicles knocked about, and doors ----
  timber: (r) => shaped(mix(0.95,
    [thump(0.46, 143, 44, 0.024, 0.105), 1.5],
    [burst(r, 0.095, 0.003, 250, 2350), 0.95],
    [grains(r, samples(0.55), 32, 430, 3100, false, () => 0.15 + r() * 0.65), 0.48, 0.025],
    [burst(r, 0.68, 0.09, 1350, 5700), 0.26, 0.12]), 0.91, 0.001, 0.15),
  crash: (r) => {
    const x = mix(1.5, [wreckage(r, 1.3, 1.6), 1], [renderSmash(r), 0.45, 0.05]);
    return shaped(x, 0.95, 0.0006, 0.2);
  },
  bump: (r) => wreckage(r, 0.45, 0.6),
  "car-door": (r) => shaped(mix(0.42, [burst(r, 0.05, 0.004, 1200, 6000), 0.4], [thump(0.3, 135, 62, 0.02, 0.055), 1.5, 0.05], [burst(r, 0.2, 0.022, 180, 1900), 0.9, 0.05], [rung(0.25, [[310, 0.25, 0.04], [740, 0.12, 0.025]]), 1, 0.05])),
  ignition: (r) => {
    // the starter motor's whinny, then the engine catching
    const n = samples(1.15), x = new Float32Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, on = t < 0.62 ? Math.min(1, t / 0.03) : Math.exp(-(t - 0.62) / 0.03);
      phase += (178 + 26 * Math.sin(TAU * 9.5 * t)) / SR;
      const u = phase - Math.floor(phase);
      x[i] = on * ((2 * u - 1) * 0.5 + (r() * 2 - 1) * 0.35) * (0.65 + 0.35 * Math.sin(TAU * 9.5 * t));
    }
    biquad(x, "bandpass", 900, 0.8);
    const e = engine(r, { hz: 62, cylinders: 4, cycles: 9, pipe: PIPE, top: 3000, rough: 0.35, tick: 0.3, drive: 2.4 });
    const g = param(0, [{ at: 0.6, value: 0, kind: "set" }, { at: 0.7, value: 1, kind: "linear" }, { at: 1.12, value: 0.05, kind: "linear" }]);
    mixIn(x, e, 0.58, (t) => g(t) * 1.3);
    return shaped(x, 0.85, 0.004, 0.08);
  },
  horn: () => {
    const s = 0.62, n = samples(s), x = new Float32Array(n), e = hump(s, 0.03, 0.08);
    for (const f of [415, 522]) for (let h = 1; h <= 9; h++) for (let i = 0; i < n; i++) x[i] += (Math.sin((TAU * f * h * i) / SR + h) / h ** 0.7) * e(i / SR);
    biquad(x, "lowpass", 3400);
    return shaped(x, 0.8, 0.004, 0.04);
  },
  door: (r) => shaped(mix(0.62, [burst(r, 0.05, 0.004, 1500, 6500), 0.6], [rung(0.1, [[1700, 0.2, 0.01]]), 1, 0.02], [thump(0.3, between(r, 150, 180), 78, 0.02, 0.06), 1.3, 0.24], [burst(r, 0.2, 0.025, 200, 1700), 0.8, 0.24], [burst(r, 0.05, 0.004, 1400, 6000), 0.45, 0.3])),

  // ---- the pub ----
  smash: (r) => shaped(renderSmash(r), 0.9, 0.0005, 0.1),
  cheer: (r, take) => shaped(renderCheer(6 + take * 3, r), 0.9, 0.01, 0.2),

  // ---- the sky, and what lives under it ----
  thunder: (r, take) => {
    const s = 6.2, x = noise(samples(s), r), rolls = Array.from({ length: 6 }, (_, k) => ({ at: k ? between(r, 0.3, 3.6) : 0.02, a: k ? between(r, 0.3, 0.9) : 1, d: between(r, 0.35, 1.1) }));
    biquad(x, "lowpass", (t) => 70 + (take === 0 ? 1500 : 480) * Math.exp(-t / 0.9), 0.8);
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      let e = 0;
      for (const o of rolls) if (t > o.at) e += o.a * Math.min(1, (t - o.at) / 0.06) * Math.exp(-(t - o.at) / o.d);
      x[i] *= e;
    }
    const y = mix(s, [x, 1], ...(take === 0 ? [[burst(r, 0.5, 0.06, 700, 9000, 0.001), 0.16] as [Float32Array, number]] : []));
    return shaped(level(y, 0.22), 0.95, 0.004, 0.9);
  },
  bird: (r, take) => {
    const [s, notes] = BIRDS[take](r);
    return shaped(whistled(s, notes), 0.8, 0.004, 0.04);
  },
  gull: (r, take) => {
    const calls = 2 + take, s = 0.35 + calls * 0.42, out = new Float32Array(samples(s));
    for (let k = 0; k < calls; k++) {
      const long = between(r, 0.3, 0.4), f = between(r, 900, 1060);
      mixIn(out, voiced(r, long, (t) => f * (0.82 + 0.5 * Math.sin((Math.PI * Math.min(1, t / long)) ** 0.8)), [[1500, 3, 1], [2700, 4, 0.8], [3900, 5, 0.3]], [32, 0.15], hump(long, 0.15, 0.45), 0.1), k * 0.42 + 0.01, () => 1);
    }
    return shaped(out, 0.8, 0.004, 0.06);
  },
  owl: (r, take) => {
    // a tawny owl: "hoo ... hu, hu-hooooo", or "kewick"
    const notes: Note[] = take
      ? [{ at: 0.02, for: 0.13, f0: 1000, f1: 1500 }, { at: 0.17, for: 0.17, f0: 1650, f1: 1000 }]
      : [{ at: 0.02, for: 0.55, f0: 720, f1: 690 }, { at: 1.35, for: 0.12, f0: 700, f1: 690, a: 0.6 }, { at: 1.6, for: 1, f0: 740, f1: 680, trill: 13, deep: 22 }];
    void r;
    return shaped(whistled(take ? 0.45 : 2.75, notes), 0.8, 0.01, 0.08);
  },
  sheep: (r, take) => {
    const s = between(r, 0.65, 1.15), f = take === 3 ? 390 : between(r, 200, 285); // (the last a lamb)
    return shaped(voiced(r, s, (t) => f * (1.08 - 0.16 * (t / s)), [[take === 3 ? 950 : 700, 4, 1], [1500, 5, 0.7], [2700, 6, 0.35]], [between(r, 7.5, 9.5), 0.75], hump(s, 0.1, 0.3), 0.12), 0.8, 0.005, 0.06);
  },

  // ---- the screen ----
  tick: () => shaped(rung(0.05, [[1900, 1, 0.007], [3800, 0.3, 0.004]]), 0.6, 0.001, 0.015),
  choose: () => shaped(mix(0.2, [rung(0.12, [[880, 1, 0.03], [1760, 0.25, 0.02]]), 0.8], [rung(0.14, [[1320, 1, 0.035], [2640, 0.2, 0.02]]), 1, 0.055]), 0.7, 0.002, 0.03),
  back: () => shaped(mix(0.2, [rung(0.12, [[990, 1, 0.03]]), 0.8], [rung(0.14, [[660, 1, 0.035]]), 1, 0.055]), 0.7, 0.002, 0.03),
  cash: (r) => shaped(mix(0.75, [burst(r, 0.08, 0.008, 900, 6000), 0.5], [rung(0.65, [[2093, 1, 0.16], [4190, 0.5, 0.09], [6270, 0.25, 0.05]]), 0.7, 0.07], [rung(0.6, [[2637, 1, 0.16], [5280, 0.4, 0.07]]), 0.6, 0.13]), 0.75, 0.001, 0.08),
  star: () => shaped(mix(0.6, ...[0, 0.13, 0.26].map((at, k): [Float32Array, number, number] => [rung(0.3, [[466 * (k === 2 ? 1.5 : 1), 1, 0.07], [932 * (k === 2 ? 1.5 : 1), 0.5, 0.05], [1398, 0.25, 0.04]]), 1, at])), 0.8, 0.002, 0.05),
  wasted: (r) => {
    const s = 3.6, x = mix(s, [thump(2, 72, 30, 0.2, 0.7), 1.6], [burst(r, 1.2, 0.2, 60, 700, 0.002), 1]);
    let phase = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      phase += (196 * 0.5 ** (Math.min(t, 3) / 3)) / SR;
      const e = Math.min(1, t / 0.25) * Math.exp(-t / 1.3);
      for (const [m, a] of [[1, 0.5], [1.189, 0.35], [1.498, 0.35], [0.5, 0.5]] as const) x[i] += a * e * Math.sin(TAU * phase * m) * 0.7;
    }
    return shaped(x, 0.9, 0.002, 0.5);
  },
};

/** Take `take` of a sound: the same samples every time. */
export function renderTake(name: SoundName, take: number): Float32Array {
  let seed = 2166136261;
  for (const c of `${name}/${take}`) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  return RENDER[name](seeded(seed), take);
}
