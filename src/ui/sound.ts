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

/** A glass hitting a stone floor: a bright crack and tinkling shards. */
export function smash(): void {
  play(renderSmash());
}

/** A room of people roaring "waheyyy": voices rising and falling over a crowd hubbub. */
export function cheer(voices = 8): void {
  play(renderCheer(voices));
}
