import { expect, test } from "vitest";
import { bngToWorld, worldToBng } from "./coords";

const O = { e: 258100, n: 331250 };

test("origin maps to zero", () => expect(bngToWorld(258100, 331250, O)).toEqual({ x: 0, z: 0 }));
test("north is -z, east is +x", () =>
  expect(bngToWorld(258200, 331350, O)).toEqual({ x: 100, z: -100 }));
test("round trip", () =>
  expect(worldToBng(-12.5, 40.25, O)).toEqual({ e: 258087.5, n: 331209.75 }));
