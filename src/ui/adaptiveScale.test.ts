import { expect, test } from "vitest";
import { adaptiveScale } from "./adaptiveScale";

test("the frame budget tolerates spikes, reduces sustained load and restores quality slowly", () => {
  const scale = adaptiveScale();
  const play = (n: number, ms: number, target: 30 | 60 = 60) => {
    let value = 1;
    while (n--) value = scale.frame(ms, target);
    return value;
  };
  play(2, 98);
  expect(play(100, 16.7)).toBe(1);
  expect(play(60, 30)).toBe(0.9);
  expect(play(300, 30)).toBe(0.7);
  expect(play(120, 16.7)).toBe(0.7);
  expect(play(1600, 16.7)).toBe(1);
  scale.reset();
  expect(play(300, 33.4, 30)).toBe(1);
});
