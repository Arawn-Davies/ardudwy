/**
 * The railway's track, for any road (the line, a loop's other road, a siding): ballast 3.2 m wide, two rails
 * 1.44 m apart, sampled every STEP metres, and a sleeper every SLEEPER metres, each at its height above the
 * line's own ground. Built as numbers here; main.ts makes the meshes.
 */
import { type Track, trackAt } from "./railway";

const STEP = 3;
const SLEEPER = 0.7;

export type TrackGeometry = {
  /** Triangles, x y z each corner: the ballast. */
  ballast: Float32Array;
  /** Triangles: both rails. */
  rails: Float32Array;
  /** Where each sleeper lies, and its heading. */
  sleepers: { x: number; y: number; z: number; heading: number }[];
};

export function trackGeometry(roads: Track[], ground: (x: number, z: number) => number): TrackGeometry {
  const ballast: number[] = [];
  const rails: number[] = [];
  const sleepers: TrackGeometry["sleepers"] = [];
  type P = { x: number; z: number; heading: number };
  const strip = (out: number[], a: P, b: P, off: number, half: number, lift: number) => {
    const corner = (p: P, side: number) => {
      const rx = Math.cos(p.heading), rz = -Math.sin(p.heading);
      // (at the line's own height across its width: from the ground at its middle, not at each edge, which
      // rose by the platforms and buried the track)
      return [p.x + rx * (off + side * half), ground(p.x, p.z) + lift, p.z + rz * (off + side * half)];
    };
    const [a0, a1, b0, b1] = [corner(a, -1), corner(a, 1), corner(b, -1), corner(b, 1)];
    out.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1);
  };
  for (const road of roads) {
    for (let s = 0; s < road.length; s += STEP) {
      const a = trackAt(road, s), b = trackAt(road, Math.min(road.length, s + STEP));
      strip(ballast, a, b, 0, 1.6, 0.12);
      strip(rails, a, b, -0.72, 0.04, 0.32);
      strip(rails, a, b, 0.72, 0.04, 0.32);
    }
    const count = Math.floor(road.length / SLEEPER);
    for (let i = 0; i < count; i++) {
      const p = trackAt(road, i * SLEEPER);
      sleepers.push({ x: p.x, y: ground(p.x, p.z) + 0.2, z: p.z, heading: p.heading });
    }
  }
  return { ballast: new Float32Array(ballast), rails: new Float32Array(rails), sleepers };
}
