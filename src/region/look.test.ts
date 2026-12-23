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
  expect(look.doors).toEqual([0x1f3a5f, 0x5a1e24, 0x2e4a2e, 0x3a3a3a, 0xf0ece2, 0x6b4a2a, 0x2a5a66, 0x7a6a1e]);
  expect(look.step).toBe(0x6d6f73);
  expect(look.districts).toEqual({ town: "Harlech", splitAbove: 35, upper: "Upper Town", lower: "Lower Town" });
  const town = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
  expect(districtAt(town, 10, 10, 80, look.districts)).toBe("Harlech · Upper Town");
  expect(districtAt(town, 10, 10, 5, look.districts)).toBe("Harlech · Lower Town");
});

test("a region's places are built its own way: Leicestershire's brick, Gwynedd's stone and slate", async () => {
  const { styleOf } = await import("../world/houseStyle");
  const { leicestershire } = await import("../../regions/leicestershire");
  const at = (x: number, z: number, id: number) => ({ id, base: 0, top: 7.5, kind: "house", points: [x, z, x + 8, z, x + 8, z + 7, x, z + 7] });
  const share = (r: Region, cx: number, cz: number, is: RegExp, of: "wall" | "roof") => {
    let n = 0;
    for (let i = 0; i < 400; i++) if (is.test(styleOf(at(cx + (i % 20) * 60, cz + Math.floor(i / 20) * 60, i + 1), r.look!.building)[of])) n++;
    return n / 400;
  };
  expect(share(leicestershire, -1800, 9000, /^brick/, "wall")).toBeGreaterThan(0.85);
  expect(share(leicestershire, -1800, 9000, /^tile/, "roof")).toBeGreaterThan(0.7);
  expect(share(gogleddCymru, -20000, -20000, /^brick/, "wall")).toBe(0);
  expect(share(gogleddCymru, -20000, -20000, /^slate/, "roof")).toBeGreaterThan(0.7);
  expect(share(gogleddCymru, 75000, -20000, /^brick/, "wall")).toBeGreaterThan(0.6);
});
