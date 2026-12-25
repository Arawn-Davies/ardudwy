// @ts-expect-error (the game has no node types; its tests run in node)
import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { shutGardens } from "./gardenWalk";
import { SAME_HOUSE, builtShare, houseAt } from "./gardenFit";
import { gardenPlots } from "./gardens";
import { leicestershire } from "../../regions/leicestershire";

const rows = leicestershire.gardens!, infill = leicestershire.infill!.map((b) => b.points);
// (the mapped houses too, where the region's world has been built)
const file = "public/regions/leicestershire/buildings.json";
const mapped: number[][] = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")).buildings as { points: number[] }[]).map((b) => b.points) : [];

test("every garden can be walked out of", () => {
  expect(shutGardens(rows, [...infill, ...mapped]).map((r) => [r.x, r.z, r.front ?? false])).toEqual([]);
}, 60_000);

test("no garden has a house standing in it, nor a house put in where the map has one", () => {
  const inHouse = houseAt([...infill, ...mapped]), inMapped = houseAt(mapped);
  const covered = rows.filter((r) => {
    const { at } = gardenPlots(r);
    let hit = 0;
    for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) if (inHouse(...at((r.width * i) / 8, (r.depth * j) / 8))) hit++;
    return hit > 2;
  });
  expect(covered.length).toBe(0);
  expect(infill.filter((p) => builtShare(p, inMapped) > SAME_HOUSE).length).toBe(0);
});
