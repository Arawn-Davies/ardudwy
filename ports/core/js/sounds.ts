// Render the game's sounds (src/audio/render.ts, the web game's own) for the native ports: every take, in the order
// the rules number them (catalogue.ts TAKES), as 16-bit mono PCM end to end in sounds.pcm, and how long each is.
//   node ports/core/js/sounds.ts OUT_DIR/
import { mkdirSync, writeFileSync } from "node:fs";
import { TAKES } from "../../../src/audio/catalogue.ts";
import { SAMPLE_RATE } from "../../../src/audio/dsp.ts";
import { renderTake } from "../../../src/audio/render.ts";

const out = process.argv[2] ?? "ports/build/sounds/";
mkdirSync(out, { recursive: true });
const takes = TAKES.map(({ name, take }) => Int16Array.from(renderTake(name, take), (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)))));
writeFileSync(`${out}sounds.pcm`, Buffer.concat(takes.map((s) => Buffer.from(s.buffer))));
writeFileSync(`${out}sounds.json`, JSON.stringify({ rate: SAMPLE_RATE, lengths: takes.map((s) => s.length) }));
console.log(`sounds: ${takes.length} takes at ${SAMPLE_RATE} Hz, ${(takes.reduce((n, s) => n + s.length * 2, 0) / 1e6).toFixed(1)} MB`);
