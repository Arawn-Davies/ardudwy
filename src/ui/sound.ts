import { SAMPLE_RATE, renderCheer, renderSmash } from "../audio/synth";

/**
 * Sound effects made on the fly (audio/synth.ts, shared with the native ports), so there are no recordings
 * to license: a glass smashing, and a pub full of people cheering. Played through Web Audio.
 */

let ctx: AudioContext | undefined;
function audio(): AudioContext | undefined {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return undefined;
  }
}

function play(samples: Float32Array): void {
  const c = audio();
  if (!c) return;
  const buf = c.createBuffer(1, samples.length, SAMPLE_RATE);
  buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const src = c.createBufferSource();
  src.buffer = buf;
  src.connect(c.destination);
  src.start();
}

// Rendering a take is slow (a cheer about 50 ms): made when you go into the pub (a heavy moment anyway, the
// room being built) and kept, so the moment the glass goes the game doesn't stall. Used once a visit.
const ready = new Map<string, Float32Array>();
const making = new Set<string>();
const make = (key: string, render: () => Float32Array) => {
  if (ready.has(key) || making.has(key)) return;
  making.add(key);
  setTimeout(() => {
    ready.set(key, render());
    making.delete(key);
  }, 0);
};
const take = (key: string, render: () => Float32Array): Float32Array => {
  const got = ready.get(key);
  ready.delete(key);
  return got ?? render();
};

/** Get the pub's sounds ready (on going in): the smash, and a cheer for this many voices. */
export function prepare(voices: number): void {
  make("smash", () => renderSmash());
  make(`cheer${voices}`, () => renderCheer(voices));
}

/** A glass hitting a stone floor: a bright crack and tinkling shards. */
export function smash(): void {
  play(take("smash", () => renderSmash()));
}

/** A room of people roaring "waheyyy": voices rising and falling over a crowd hubbub. */
export function cheer(voices = 8): void {
  play(take(`cheer${voices}`, () => renderCheer(voices)));
}
