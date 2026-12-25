import { expect, test, vi } from "vitest";
import { createPlayer, moversFrame } from "./port";

vi.mock("../npc/appearance", async (original) => {
  const real = await original<typeof import("../npc/appearance")>();
  return { ...real, appearanceFrom: () => ({ ...real.defaultLook("Female"), top: "Mini dress", legs: "Mini skirt" }) };
});

type Frame = { added: { id: number; name: string; position: Float32Array }[]; draws: { id: number }[] };
const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };

test("a skirt is sent again as it moves, as the same shape, and not while it's still", () => {
  const p = createPlayer(0, 0, () => 10, places);
  const step = (pad: object) => p.step({ ...still, ...pad } as never, 1 / 60);
  const frame = () => {
    const f = moversFrame() as unknown as Frame;
    return f.added.filter((a) => a.name === "skirt").map((a) => ({ id: a.id, position: a.position.slice(), drawn: f.draws.some((d) => d.id === a.id) }));
  };
  step({});
  const first = frame();
  expect(first.length).toBe(1);
  expect(first[0].drawn).toBe(true);
  step({});
  expect(frame()).toEqual([]);
  for (let k = 0; k < 10; k++) step({ moveY: 1 });
  const moved = frame();
  expect(moved.map((m) => m.id)).toEqual([first[0].id]);
  expect(moved[0].position).not.toEqual(first[0].position);
});
