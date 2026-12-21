import { expect, test } from "vitest";
import { createTown, moversFrame } from "./port";

test("natively the lamps' copies are worked out once per placing, not every frame (they don't move)", () => {
  const roads = [{ id: "1:0", kind: "residential", width: 6, points: [0, 0, 300, 0] }];
  const town = createTown(roads as never, () => 2) as unknown as { step: (...a: unknown[]) => unknown };
  town.step(10, 0, 1 / 60, 22 * 60, 10, 0, true);
  const first = moversFrame(10, 0) as unknown as { added: { id: number; name: string }[]; draws: { id: number; matrices: Float32Array }[] };
  const id = first.added.find((a) => a.name === "lamps:posts")!.id;
  const a = first.draws.find((d) => d.id === id)!.matrices;
  town.step(10, 0, 1 / 60, 22 * 60, 10, 0, true);
  const b = (moversFrame(10, 0) as unknown as typeof first).draws.find((d) => d.id === id)!.matrices;
  expect(a.length).toBeGreaterThan(16);
  expect(b, "the same copies, unchanged: the same array").toBe(a);
});
