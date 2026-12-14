import { expect, test } from "vitest";
import { buildTopIndex, topNear } from "../world/obstacles";
import { newAircraft, stepAircraft } from "./flight";

test("an aircraft hits a building only below its top: over it, or low past a fence, is clear", () => {
  const house = [0, 0, 10, 0, 10, 10, 0, 10];
  const index = buildTopIndex([house], [18], 256); // a roof at 18 m
  expect(topNear(5, 5, 2, index)).toBe(18); // over it
  expect(topNear(11.5, 5, 2, index)).toBe(18); // a wing's reach off its wall
  expect(topNear(20, 5, 2, index)).toBe(-Infinity); // well clear
  // flying at 12 m: into it; at 25 m: over it
  expect(12 < topNear(5, 5, 2, index)).toBe(true);
  expect(25 < topNear(5, 5, 2, index)).toBe(false);
});

test("the wide-body gets off the ground in well under a kilometre and a quarter", () => {
  const a = newAircraft(0, 0, 0, () => 0, 0, "trijet");
  let run = 0;
  for (let t = 0; t < 120 && a.grounded; t += 0.05) {
    const before = a.z;
    stepAircraft(a, { throttle: 1, pitch: a.speed > 84 ? 1 : 0, roll: 0, yaw: 0 }, 0.05, () => 0);
    run += Math.abs(a.z - before);
  }
  expect(a.grounded).toBe(false);
  expect(run).toBeLessThan(1250);
});
