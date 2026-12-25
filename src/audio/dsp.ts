/** What the sounds are made with: noise, filters (the Audio EQ Cookbook's, as Web Audio's), envelopes and mixing. */

/** Samples a second the effects are rendered at. */
export const SAMPLE_RATE = 32000;

export type Step = { at: number; value: number; kind: "set" | "linear" | "exp" };

/** A value moved over time as a Web Audio AudioParam is: set, ramped in a straight line, or exponentially. */
export function param(initial: number, steps: Step[]): (t: number) => number {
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

export type FilterKind = "highpass" | "lowpass" | "bandpass";

/**
 * A biquad filter (as Web Audio's), its frequency perhaps moving: filters `x` in place. `loop`: x goes round and
 * round, so the filter's run in over its end first, and what comes out goes round without a join.
 */
export function biquad(x: Float32Array, kind: FilterKind, freq: number | ((t: number) => number), q = 0.707, start = 0, loop = false): Float32Array {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  const set = (hz: number) => {
    const w = (2 * Math.PI * Math.min(hz, SAMPLE_RATE * 0.49)) / SAMPLE_RATE;
    const cw = Math.cos(w), sw = Math.sin(w);
    const alpha = sw / (2 * q);
    const a0 = 1 + alpha;
    if (kind === "highpass") {
      b0 = b2 = (1 + cw) / 2 / a0;
      b1 = -(1 + cw) / a0;
    } else if (kind === "lowpass") {
      b0 = b2 = (1 - cw) / 2 / a0;
      b1 = (1 - cw) / a0;
    } else {
      b0 = alpha / a0;
      b1 = 0;
      b2 = -alpha / a0;
    }
    a1 = (-2 * cw) / a0;
    a2 = (1 - alpha) / a0;
  };
  const n = x.length;
  if (typeof freq === "number") set(freq);
  for (let i = loop ? -Math.min(n, 12000) : 0; i < n; i++) {
    if (typeof freq !== "number" && (i & 31) === 0) set(freq(start + i / SAMPLE_RATE));
    const v = x[i < 0 ? n + i : i];
    const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    if (i >= 0) x[i] = y;
  }
  return x;
}

export const noise = (n: number, rand: () => number) => {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = rand() * 2 - 1;
  return x;
};

/** Add `src` (starting `at` seconds in, each sample times `gain(t)` for t since the sound began) into `out`. */
export function mixIn(out: Float32Array, src: Float32Array, at: number, gain: (t: number) => number): void {
  const o = Math.round(at * SAMPLE_RATE);
  for (let i = 0; i < src.length && o + i < out.length; i++) if (o + i >= 0) out[o + i] += src[i] * gain((o + i) / SAMPLE_RATE);
}

export const samples = (seconds: number) => Math.ceil(seconds * SAMPLE_RATE);
