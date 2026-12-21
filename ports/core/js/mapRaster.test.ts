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
