/**
 * The web game's ears: plays the voices the shared scene asks for (audio/scene.ts) through Web Audio. The sounds
 * are made in code by a worker, each the first time it's wanted and the rest while nothing's happening.
 */
import { TAKES } from "../audio/catalogue";
import { SAMPLE_RATE } from "../audio/dsp";
import { renderTake } from "../audio/render";
import type { Voice } from "../audio/scene";

const EASE = 0.025; // seconds a voice takes over most of a change
const LET_GO = 0.06; // and to fade away
const LATE = 0.25; // a sound that isn't ready within this of being wanted has missed its moment

type Playing = { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode; over: boolean };

/** `ahead`: make them all as soon as there's sound, not just as they're wanted (more memory: not on a phone). */
export function createSoundPlayer(o: { ahead: boolean }) {
  let ctx: AudioContext | undefined, out: AudioNode | undefined;
  const buffers = new Map<number, AudioBuffer>();
  const asked = new Set<number>();
  const playing = new Map<number, Playing>();
  const waiting = new Map<number, number>(); // voices whose sound isn't made yet, since when
  let worker: Worker | undefined;

  const keep = (take: number, samples: Float32Array) => {
    if (!ctx) return;
    const b = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
    b.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    buffers.set(take, b);
  };
  const ask = (take: number) => {
    if (asked.has(take)) return;
    asked.add(take);
    if (worker) worker.postMessage(take);
    else setTimeout(() => keep(take, renderTake(TAKES[take].name, TAKES[take].take)), 0);
  };

  /** Browsers allow no sound till you've touched something: from the first key, click or tap. */
  const wake = () => {
    if (!ctx) {
      try {
        ctx = new AudioContext({ latencyHint: "interactive" });
      } catch {
        return;
      }
      // (several loud things at once are held down, not cut off)
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -4;
      limit.knee.value = 2;
      limit.ratio.value = 20;
      limit.attack.value = 0.002;
      limit.release.value = 0.2;
      // (a browser's compressor turns everything up to make up for what it holds down: put back)
      const even = ctx.createGain();
      even.gain.value = 0.77;
      limit.connect(even).connect(ctx.destination);
      out = limit;
      try {
        worker = new Worker(new URL("./soundWorker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (e: MessageEvent<{ take: number; samples: Float32Array }>) => keep(e.data.take, e.data.samples);
        // (no worker to be had: made here, a take at a time)
        worker.onerror = () => {
          worker = undefined;
          const lost = [...asked].filter((t) => !buffers.has(t));
          asked.clear();
          for (const t of buffers.keys()) asked.add(t);
          lost.forEach(ask);
        };
      } catch {
        worker = undefined;
      }
      if (o.ahead) TAKES.forEach((_, take) => ask(take));
    }
    if (ctx.state === "suspended" && !document.hidden) void ctx.resume().catch(() => {});
  };
  for (const e of ["pointerdown", "keydown", "touchend"]) window.addEventListener(e, wake, { passive: true });
  // (hidden, the game stops: so does the sound, rather than hang on its last note)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void ctx?.suspend().catch(() => {});
    else if (ctx) wake();
  });

  const start = (v: Voice, buffer: AudioBuffer, late: number): void => {
    const c = ctx!, now = c.currentTime;
    const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner();
    source.buffer = buffer;
    source.loop = v.loop;
    source.playbackRate.value = v.rate;
    filter.type = "lowpass";
    filter.frequency.value = v.cut;
    filter.Q.value = 0.5;
    pan.pan.value = v.pan;
    gain.gain.value = v.loop ? 0 : v.gain;
    if (v.loop) gain.gain.setTargetAtTime(v.gain, now, EASE);
    source.connect(filter).connect(gain).connect(pan).connect(out!);
    source.start(now + Math.max(0, v.delay - late), v.loop ? v.from * buffer.duration : 0);
    const p: Playing = { source, filter, gain, pan, over: false };
    source.onended = () => {
      p.over = true;
      pan.disconnect();
    };
    playing.set(v.id, p);
  };

  return {
    /** What should be sounding now: called every frame. */
    play(voices: Voice[]) {
      if (!ctx || ctx.state !== "running") {
        waiting.clear();
        return;
      }
      const now = ctx.currentTime;
      const heard = new Set<number>();
      for (const v of voices) {
        heard.add(v.id);
        const p = playing.get(v.id);
        if (p) {
          if (p.over) continue;
          p.gain.gain.setTargetAtTime(v.gain, now, EASE);
          p.pan.pan.setTargetAtTime(v.pan, now, EASE);
          p.source.playbackRate.setTargetAtTime(v.rate, now, EASE);
          p.filter.frequency.setTargetAtTime(v.cut, now, EASE);
          continue;
        }
        const since = waiting.get(v.id) ?? now, buffer = buffers.get(v.take);
        waiting.set(v.id, since);
        if (!buffer) ask(v.take);
        else if (v.loop || now - since < LATE + v.delay) {
          start(v, buffer, now - since);
          waiting.delete(v.id);
        }
      }
      for (const [id, p] of playing) {
        if (heard.has(id)) continue;
        if (!p.over) {
          p.gain.gain.setTargetAtTime(0, now, LET_GO / 3);
          p.source.stop(now + LET_GO * 2);
        }
        playing.delete(id);
      }
      for (const id of waiting.keys()) if (!heard.has(id)) waiting.delete(id);
    },
    /** For checking: whether there's sound yet, how many are playing and how many are made. */
    state: () => ({ context: ctx?.state ?? "none", playing: [...playing.values()].filter((p) => !p.over).length, made: buffers.size, of: TAKES.length }),
  };
}
