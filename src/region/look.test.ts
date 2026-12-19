import { expect, test } from "vitest";
import { gogleddCymru } from "../../regions/gogledd-cymru";
import { districtAt } from "../world/districts";
import { REGION_API, type Region } from "./api";
import { ENGINE_LOOK, resolvedLook } from "./look";

const bare: Region = { api: REGION_API, id: "bare", names: { en: "Bare" }, languages: ["en"], worldPath: "regions/bare/", seaLevel: 0, bridgeDatum: 0, start: { x: 0, z: 0, y: 50, yaw: 0, pitch: 0 } };

test("a region without a look gets the engine's own, and its towns aren't split by height", () => {
  const look = resolvedLook(bare);
  expect(look).toEqual(ENGINE_LOOK);
  expect(look.districts).toBeUndefined();
  expect(look.terraceHouse).toEqual({ width: 5.5, depth: [5, 12.5] });
  expect(look.mapRange).toBe(12000);
  const town = { places: [{ name: "Townsville", kind: "town", x: 0, z: 0 }], areas: [] };
  expect(districtAt(town, 10, 10, 80, look.districts ?? null)).toBe("Townsville");
});

test("Gogledd Cymru's look is today's: its towns split at 35 m into upper and lower", () => {
  const look = resolvedLook(gogleddCymru);
  expect(look.paints).toEqual([0xeae3d2, 0xf2efe8, 0xdcd8cf, 0xe8dcc0, 0xd9e2e3, 0xe9d7cf, 0xe2e6d3]);
  expect(look.doors).toEqual([0x1f3a5f, 0x5a1e24, 0x2e4a2e, 0x3a3a3a, 0xf0ece2, 0x6b4a2a, 0x2a5a66, 0x7a6a1e]);
  expect(look.step).toBe(0x6d6f73);
  expect(look.districts).toEqual({ splitAbove: 35, upper: "Upper Town", lower: "Lower Town" });
  const town = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
  expect(districtAt(town, 10, 10, 80, look.districts)).toBe("Harlech · Upper Town");
  expect(districtAt(town, 10, 10, 5, look.districts)).toBe("Harlech · Lower Town");
});
