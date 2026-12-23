import { expect, test } from "vitest";
import { MAP_STYLE } from "../../../src/ui/minimap";
import { rasterMap } from "./mapRaster";

const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

test("the sea is drawn as water on the map (below sea level), the land beside it as land", () => {
  const map = rasterMap({
    extent: { x0: 0, z0: 0, x1: 1000, z1: 1000 },
    roads: [],
    buildings: [],
    water: [],
    ground: (x) => (x < 500 ? -2 : 10), // the west half sea
    seaLevel: 0,
  });
  const at = (fx: number) => {
    const i = (Math.floor(map.height / 2) * map.width + Math.floor(map.width * fx)) * 3;
    return [...map.image.slice(i, i + 3)];
  };
  expect(at(0.25)).toEqual(rgb(MAP_STYLE.water));
  expect(at(0.75)).toEqual(rgb(MAP_STYLE.land));
});

test("a clear line along the coast, between the sea and the land", () => {
  const map = rasterMap({ extent: { x0: 0, z0: 0, x1: 1000, z1: 1000 }, roads: [], buildings: [], water: [], ground: (x) => (x < 500 ? -2 : 10), seaLevel: 0 });
  const row = Math.floor(map.height / 2);
  const colours = Array.from({ length: map.width }, (_, c) => map.image.slice((row * map.width + c) * 3, (row * map.width + c) * 3 + 3).join(","));
  const coast = colours.map((c, i) => (c === rgb(MAP_STYLE.coast).join(",") ? i : -1)).filter((i) => i >= 0);
  expect(coast.length).toBeGreaterThanOrEqual(2); // (two pixels wide: clear at the whole region's scale)
  expect(colours[coast[0] - 1]).toBe(rgb(MAP_STYLE.water).join(","));
  expect(colours[coast[coast.length - 1] + 1]).toBe(rgb(MAP_STYLE.land).join(","));
});

test("where no ground is known, sea only if it joins the sea: none round a county with no coast", () => {
  const known = (x: number, z: number) => x > 300 && x < 700 && z > 300 && z < 700;
  const inland = rasterMap({ extent: { x0: 0, z0: 0, x1: 1000, z1: 1000 }, roads: [], buildings: [], water: [], ground: (x, z) => (known(x, z) ? 120 : undefined), seaLevel: 0 });
  const sea = rgb(MAP_STYLE.water);
  const water = sea.join(",");
  // Scan every pixel without allocating a slice, string and matcher for each one.
  const pixels = inland.image;
  expect(pixels.length).toBe(inland.width * inland.height * 3);
  for (let i = 0; i < pixels.length; i += 3) {
    if (pixels[i] === sea[0] && pixels[i + 1] === sea[1] && pixels[i + 2] === sea[2])
      throw new Error(`Unexpected inland sea at pixel ${i / 3}`);
  }
  const bay = rasterMap({ extent: { x0: 0, z0: 0, x1: 1000, z1: 1000 }, roads: [], buildings: [], water: [], ground: (x) => (x > 600 ? 10 : x > 400 ? -2 : undefined), seaLevel: 0 });
  const mid = Math.floor(bay.height / 2) * bay.width;
  expect(bay.image.slice(mid * 3, mid * 3 + 3).join(",")).toBe(water); // (past the last tiles: the open sea)
});
