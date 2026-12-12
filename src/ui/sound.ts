/**
 * Sound effects made on the fly with Web Audio, so there are no recordings
 * to license: a glass smashing, and a pub full of people cheering.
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

function noise(c: AudioContext, seconds: number): AudioBufferSourceNode {
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  return src;
}

/** A glass hitting a stone floor: a bright crack and tinkling shards. */
export function smash(): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const crack = noise(c, 0.4);
  const hp = c.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 2500;
  const g = c.createGain();
  g.gain.setValueAtTime(0.9, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  crack.connect(hp).connect(g).connect(c.destination);
  crack.start(t);
  // shards: short high pings scattered over half a second
  for (let i = 0; i < 14; i++) {
    const o = c.createOscillator();
    const og = c.createGain();
    const at = t + 0.03 + Math.random() * 0.5;
    o.type = "sine";
    o.frequency.value = 3000 + Math.random() * 5000;
    og.gain.setValueAtTime(0.0001, t);
    og.gain.setValueAtTime(0.12, at);
    og.gain.exponentialRampToValueAtTime(0.0001, at + 0.08 + Math.random() * 0.1);
    o.connect(og).connect(c.destination);
    o.start(at);
    o.stop(at + 0.25);
  }
}

/** A room of people roaring "waheyyy": voices rising and falling over a crowd hubbub. */
export function cheer(voices = 8): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + 0.25;
  const length = 2.4;
  const crowd = noise(c, length + 0.5);
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 900;
  bp.Q.value = 0.8;
  const cg = c.createGain();
  cg.gain.setValueAtTime(0.0001, t);
  cg.gain.linearRampToValueAtTime(0.5, t + 0.25);
  cg.gain.exponentialRampToValueAtTime(0.001, t + length);
  crowd.connect(bp).connect(cg).connect(c.destination);
  crowd.start(t);
  for (let i = 0; i < voices; i++) {
    const v = c.createOscillator();
    v.type = "sawtooth";
    const start = t + Math.random() * 0.2;
    const f = 140 + Math.random() * 160;
    // "wa-heyyy": a dip, then up and held, then falling away
    v.frequency.setValueAtTime(f, start);
    v.frequency.linearRampToValueAtTime(f * 0.85, start + 0.2);
    v.frequency.linearRampToValueAtTime(f * 1.5, start + 0.5);
    v.frequency.linearRampToValueAtTime(f * 1.3, start + 1.6);
    v.frequency.linearRampToValueAtTime(f * 0.9, start + 2.2);
    const formant = c.createBiquadFilter();
    formant.type = "bandpass";
    formant.frequency.setValueAtTime(700, start);
    formant.frequency.linearRampToValueAtTime(1800, start + 0.5); // "a" to "ey"
    formant.Q.value = 3;
    const vg = c.createGain();
    vg.gain.setValueAtTime(0.0001, start);
    vg.gain.linearRampToValueAtTime(0.16, start + 0.15);
    vg.gain.setValueAtTime(0.16, start + 1.5);
    vg.gain.exponentialRampToValueAtTime(0.001, start + 2.3);
    v.connect(formant).connect(vg).connect(c.destination);
    v.start(start);
    v.stop(start + 2.4);
  }
}
