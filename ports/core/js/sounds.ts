// Render the game's sound effects (src/audio/synth.ts, the web game's own) for the native ports: a few
// takes of each, as 16-bit mono PCM at SAMPLE_RATE, so the Switch plays them without rendering them live.
//   node ports/core/js/sounds.ts OUT_DIR/
import { mkdirSync, writeFileSync } from "node:fs";
import { SAMPLE_RATE, renderCheer, renderSmash } from "../../../src/audio/synth.ts";

const out = process.argv[2] ?? "ports/build/sounds/";
mkdirSync(out, { recursive: true });
// a seeded random, so every build has the same takes
let seed = 12345;
const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32); // (imul: the float product lost its low bits, and the noise looped every 275 ms)
const pcm = (x: Float32Array) => {
  const s = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) s[i] = Math.max(-32767, Math.min(32767, Math.round(x[i] * 0.6 * 32767)));
  return new Uint8Array(s.buffer);
};
const takes: Record<string, number> = {};
for (let k = 0; k < 3; k++) writeFileSync(`${out}smash-${k}.pcm`, pcm(renderSmash(rand)));
takes.smash = 3;
for (let k = 0; k < 3; k++) writeFileSync(`${out}cheer-${k}.pcm`, pcm(renderCheer(6 + k * 3, rand)));
takes.cheer = 3;
writeFileSync(`${out}sounds.json`, JSON.stringify({ rate: SAMPLE_RATE, takes }));
console.log(`sounds: ${Object.entries(takes).map(([n, c]) => `${c} × ${n}`).join(", ")} at ${SAMPLE_RATE} Hz`);
