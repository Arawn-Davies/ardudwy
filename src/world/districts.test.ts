import { expect, test } from "vitest";
import { districtAt, parsePlaces } from "./districts";

const data = parsePlaces({
  places: [
    { name: "Harlech", kind: "town", x: 0, z: 0 },
    { name: "Llanfair", kind: "village", x: 0, z: 1800 },
    { name: "Fronhill", kind: "hamlet", x: 300, z: 1500 },
  ],
  areas: [
    { name: "Morfa Harlech", kind: "nature_reserve", points: [-3000, -3000, -500, -3000, -500, 0, -3000, 0] },
    { name: "Traeth Harlech", kind: "beach", points: [-1500, -1000, -800, -1000, -800, 0, -1500, 0] },
    { name: "Cae Du", kind: "residential", points: [100, 100, 200, 100, 200, 200, 100, 200] },
  ],
});

test("in a named area, you're in it; the smallest one wins where they overlap", () => {
  expect(districtAt(data, 150, 150, 60)).toBe("Cae Du, Harlech");
  expect(districtAt(data, -1000, -500, 2)).toBe("Traeth Harlech");
  expect(districtAt(data, -2500, -2500, 2)).toBe("Morfa Harlech");
});

test("in Harlech the town splits into upper and lower by height", () => {
  expect(districtAt(data, 0, 300, 70)).toBe("Harlech · Upper Town");
  expect(districtAt(data, -300, 0, 8)).toBe("Harlech · Lower Town");
});

test("near a village or hamlet you're there; the closest for its size wins", () => {
  expect(districtAt(data, 0, 1850, 20)).toBe("Llanfair");
  expect(districtAt(data, 320, 1480, 20)).toBe("Fronhill");
});

test("anywhere else is near the nearest town or village", () => expect(districtAt(data, 5000, 5000, 200)).toMatch(/^Near /));
test("with no towns or villages at all, it's the open country", () =>
  expect(districtAt({ places: [], areas: [] }, 5000, 5000, 200)).toBe("Open country"));

test("bad data is refused", () => expect(() => parsePlaces({ places: "no" })).toThrow());
