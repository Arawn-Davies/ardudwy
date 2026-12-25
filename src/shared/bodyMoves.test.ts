import { expect, test } from "vitest";
import { BONE_COUNT } from "../npc/body";
import { createPlayer, moversFrame } from "./port";

type Frame = { added: { id: number; name: string; position: Float32Array; bone?: Uint8Array; share?: Float32Array }[]; skins: { id: number; matrices: Float32Array }[] };

test("the body's sent to the native game once, then only how its bones stand, when they've moved", () => {
  const p = createPlayer(0, 0, () => 10, { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] });
  const step = (pad: object) => p.step({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false, ...pad } as never, 1 / 60);
  step({});
  const first = moversFrame() as unknown as Frame, body = first.added.filter((a) => ["bodySkin", "bodyCloth", "bodyWoven"].includes(a.name));
  expect(body.map((b) => b.name)).toContain("bodySkin");
  for (const b of body) {
    const points = b.position.length / 3;
    expect(b.bone!.length).toBe(4 * points);
    expect(b.share!.length).toBe(4 * points);
    expect(Math.max(...b.bone!.slice(0, 4000))).toBeLessThan(BONE_COUNT);
    expect(first.skins.find((s) => s.id === b.id)!.matrices.length).toBe(16 * BONE_COUNT);
  }
  // walking: new places for its bones, and no new shape
  const ids = new Set(body.map((b) => b.id));
  let moved = 0;
  for (let k = 0; k < 20; k++) {
    step({ moveY: 1 });
    const f = moversFrame() as unknown as Frame;
    expect(f.added.filter((a) => ids.has(a.id))).toEqual([]);
    if (f.skins.some((s) => ids.has(s.id))) moved++;
  }
  expect(moved).toBeGreaterThan(10);
  expect((moversFrame() as unknown as Frame).skins).toEqual([]); // (nothing's moved since)
});
