/**
 * The game's sound effects, made from nothing (so there are no recordings to license), rendered to samples:
 * a glass smashing on a stone floor, and a pub full of people roaring "waheyyy". The web game plays the
 * samples through Web Audio, the native ports through their own audio; both hear the same thing.
 *
 * The parts are Web Audio's own: noise and oscillators, biquad filters (the Audio EQ Cookbook's, as Web
 * Audio's), and gains moved by set / linear / exponential steps.
 */

/** Samples a second the effects are rendered at. */
export const SAMPLE_RATE = 22050;

type Step = { at: number; value: number; kind: "set" | "linear" | "exp" };

/** A value moved over time as a Web Audio AudioParam is: set, ramped in a straight line, or exponentially. */
function param(initial: number, steps: Step[]): (t: number) => number {
  const s = [...steps].sort((a, b) => a.at - b.at);
  return (t) => {
    let v = initial;
    let from = { at: 0, value: initial };
    for (const st of s) {
      if (t < st.at) {
        // ramping towards this step
        if (st.kind === "set") return v;
        const f = (t - from.at) / Math.max(1e-9, st.at - from.at);
        if (st.kind === "linear") return from.value + (st.value - from.value) * f;
        const a = Math.max(1e-6, from.value), b = Math.max(1e-6, st.value);
        return a * Math.pow(b / a, f);
      }
      v = st.value;
      from = { at: st.at, value: st.value };
    }
    return v;
  };
}

type FilterKind = "highpass" | "bandpass";

/** A biquad filter (as Web Audio's), its frequency perhaps moving: filters `x` in place. */
function biquad(x: Float32Array, kind: FilterKind, freq: (t: number) => number, q: number, start = 0): void {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % 32 === 0) {
      const w = (2 * Math.PI * Math.min(freq(start + i / SAMPLE_RATE), SAMPLE_RATE * 0.49)) / SAMPLE_RATE;
      const cw = Math.cos(w), sw = Math.sin(w);
      const alpha = sw / (2 * q);
      const a0 = 1 + alpha;
      if (kind === "highpass") {
        b0 = (1 + cw) / 2 / a0;
        b1 = -(1 + cw) / a0;
        b2 = (1 + cw) / 2 / a0;
      } else {
        b0 = alpha / a0;
        b1 = 0;
        b2 = -alpha / a0;
      }
      a1 = (-2 * cw) / a0;
      a2 = (1 - alpha) / a0;
    }
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
}

const noise = (n: number, rand: () => number) => Float32Array.from({ length: n }, () => rand() * 2 - 1);

/** Add `src` (starting `at` seconds in, each sample times `gain(t)` for t since the sound began) into `out`. */
function mixIn(out: Float32Array, src: Float32Array, at: number, gain: (t: number) => number): void {
  const o = Math.round(at * SAMPLE_RATE);
  for (let i = 0; i < src.length && o + i < out.length; i++) if (o + i >= 0) out[o + i] += src[i] * gain((o + i) / SAMPLE_RATE);
}

/** A glass hitting a stone floor: a bright crack and tinkling shards. */
export function renderSmash(rand: () => number = Math.random): Float32Array {
  const out = new Float32Array(Math.ceil(SAMPLE_RATE * 0.8));
  const crack = noise(Math.ceil(SAMPLE_RATE * 0.4), rand);
  biquad(crack, "highpass", () => 2500, 1);
  mixIn(out, crack, 0, param(0.9, [{ at: 0, value: 0.9, kind: "set" }, { at: 0.35, value: 0.001, kind: "exp" }]));
  // shards: short high pings scattered over half a second
  for (let i = 0; i < 14; i++) {
    const at = 0.03 + rand() * 0.5;
    const f = 3000 + rand() * 5000;
    const decay = 0.08 + rand() * 0.1;
    const ping = Float32Array.from({ length: Math.ceil(SAMPLE_RATE * 0.25) }, (_, k) => Math.sin((2 * Math.PI * f * k) / SAMPLE_RATE));
    mixIn(out, ping, at, param(0.0001, [{ at, value: 0.12, kind: "set" }, { at: at + decay, value: 0.0001, kind: "exp" }]));
  }
  return out;
}

/** A room of people roaring "waheyyy": voices rising and falling over a crowd hubbub. */
export function renderCheer(voices = 8, rand: () => number = Math.random): Float32Array {
  const t = 0.25;
  const length = 2.4;
  const out = new Float32Array(Math.ceil(SAMPLE_RATE * (t + length + 0.6)));
  const crowd = noise(Math.ceil(SAMPLE_RATE * (length + 0.5)), rand);
  biquad(crowd, "bandpass", () => 900, 0.8);
  mixIn(out, crowd, t, param(0.0001, [{ at: t, value: 0.0001, kind: "set" }, { at: t + 0.25, value: 0.5, kind: "linear" }, { at: t + length, value: 0.001, kind: "exp" }]));
  for (let i = 0; i < voices; i++) {
    const start = t + rand() * 0.2;
    const f = 140 + rand() * 160;
    // "wa-heyyy": a dip, then up and held, then falling away
    const pitch = param(f, [
      { at: 0, value: f, kind: "set" },
      { at: 0.2, value: f * 0.85, kind: "linear" },
      { at: 0.5, value: f * 1.5, kind: "linear" },
      { at: 1.6, value: f * 1.3, kind: "linear" },
      { at: 2.2, value: f * 0.9, kind: "linear" },
    ]);
    const n = Math.ceil(SAMPLE_RATE * 2.4);
    const v = new Float32Array(n);
    let phase = 0;
    for (let k = 0; k < n; k++) {
      phase += pitch(k / SAMPLE_RATE) / SAMPLE_RATE;
      v[k] = 2 * (phase - Math.floor(phase + 0.5)); // a sawtooth
    }
    biquad(v, "bandpass", param(700, [{ at: 0, value: 700, kind: "set" }, { at: 0.5, value: 1800, kind: "linear" }]), 3); // "a" to "ey"
    const gain = param(0.0001, [
      { at: start, value: 0.0001, kind: "set" },
      { at: start + 0.15, value: 0.16, kind: "linear" },
      { at: start + 1.5, value: 0.16, kind: "set" },
      { at: start + 2.3, value: 0.001, kind: "exp" },
    ]);
    mixIn(out, v, start, gain);
  }
  return out;
}
