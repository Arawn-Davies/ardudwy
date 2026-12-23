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

test("Gogledd Cymru's look is today's: Harlech split at 35 m into upper and lower", () => {
  const look = resolvedLook(gogleddCymru);
  expect(look.paints).toEqual([0xeae3d2, 0xf2efe8, 0xdcd8cf, 0xe8dcc0, 0xd9e2e3, 0xe9d7cf, 0xe2e6d3]);
  expect(look.doors).toEqual([0x1f3a5f, 0x5a1e24, 0x2e4a2e, 0x3a3a3a, 0xf0ece2, 0x6b4a2a, 0x2a5a66, 0x7a6a1e]);
  expect(look.step).toBe(0x6d6f73);
  expect(look.districts).toEqual({ town: "Harlech", splitAbove: 35, upper: "Upper Town", lower: "Lower Town" });
  const town = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
  expect(districtAt(town, 10, 10, 80, look.districts)).toBe("Harlech · Upper Town");
  expect(districtAt(town, 10, 10, 5, look.districts)).toBe("Harlech · Lower Town");
});

test("a region's own walls and roofs (Leicestershire's red brick and clay tile); the engine's stone and slate otherwise", async () => {
  const { buildingColours } = await import("../world/buildings");
  const { WALL_COLOUR, ROOF_COLOUR } = await import("../shared/look");
  expect(resolvedLook(bare).wall).toBe(WALL_COLOUR);
  expect(resolvedLook(bare).roof).toBe(ROOF_COLOUR);
  const brick = resolvedLook({ ...bare, look: { wall: 0xa0523a, roof: 0x7a3b2e, paints: [] } });
  const b = { id: 7, base: 0, top: 6, kind: "house", points: [0, 0, 6, 0, 6, 6, 0, 6] };
  const c = buildingColours(b, brick);
  // (each its own shade of the region's: the red brick's red well over its blue)
  expect(c.wall.r).toBeGreaterThan(c.wall.b * 1.5);
  expect(c.roof.r).toBeGreaterThan(c.roof.b * 1.5);
});
