import { expect, test } from "vitest";
import { homeField } from "./homeField";

const runway = (x: number, z: number, len: number) => ({ points: [x, z, x, z - len], width: 45 });
const square = (x: number, z: number, s: number) => [x, z, x + s, z, x + s, z + s, x, z + s];

test("the region's own airfield is the one near its named place, not a bigger one elsewhere (RAF Valley beside Llanbedr)", () => {
  const field = {
    runways: [runway(0, 0, 2200), runway(-60000, 90000, 2400)],
    taxiways: [{ points: [10, 0, 10, -100], width: 15 }, { points: [-60000, 90000, -60010, 90000], width: 15 }],
    aprons: [square(50, -50, 80), square(-60100, 90000, 300)],
    hangars: [square(150, -50, 30), square(-60200, 90000, 40)],
  };
  const home = homeField(field, { x: 100, z: -500 });
  expect(home.runways).toEqual([field.runways[0]]);
  expect(home.taxiways).toEqual([field.taxiways[0]]);
  expect(home.aprons).toEqual([field.aprons[0]]);
  expect(home.hangars).toEqual([field.hangars[0]]);
});

test("with nothing mapped near its named place, the region's airfield is all of them, as before", () => {
  const field = { runways: [runway(-60000, 90000, 2400)], taxiways: [], aprons: [], hangars: [] };
  expect(homeField(field, { x: 0, z: 0 })).toBe(field);
});
