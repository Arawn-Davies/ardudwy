import { expect, test } from "vitest";
import { boatControl, triggersFight } from "./boatInput";

test("in a boat, the stick or the triggers drive it: RT ahead, LT astern, the stick's push ahead, across steers", () => {
  expect(boatControl({ moveX: 0, moveY: 0, throttle: 1, brake: 0 })).toEqual({ throttle: 1, steer: 0 });
  expect(boatControl({ moveX: 0, moveY: 0, throttle: 0, brake: 1 })).toEqual({ throttle: -1, steer: 0 });
  expect(boatControl({ moveX: -0.5, moveY: -1, throttle: 0, brake: 0 })).toEqual({ throttle: 1, steer: -0.5 });
  // (both at once: no more than full ahead)
  expect(boatControl({ moveX: 0, moveY: -1, throttle: 1 }).throttle).toBe(1);
  expect(boatControl({ moveX: 2, moveY: 0 }).steer).toBe(1);
});

test("the triggers fight and aim only on foot, not sat in a boat (there they're its throttle)", () => {
  expect(triggersFight("walk", -1)).toBe(true);
  expect(triggersFight("walk", 0)).toBe(false);
  expect(triggersFight("drive", -1)).toBe(false);
});
