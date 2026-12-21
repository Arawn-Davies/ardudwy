import { expect, test } from "vitest";
import { districtAt, parsePlaces, placeRank, placeReach, placeStyle } from "./districts";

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

test("on Llanbedr airfield the place line says so, not 'Near Llandanwg'; and the airfield names no streets round it", () => {
  const data = parsePlaces({
    places: [
      { name: "Llandanwg", kind: "hamlet", x: 0, z: 0 },
      { name: "Llanbedr Airfield", kind: "aerodrome", x: 2000, z: 0 },
    ],
    areas: [{ name: "Llanbedr Airfield", kind: "aerodrome", points: [1000, -1000, 3000, -1000, 3000, 1000, 1000, 1000] }],
  });
  expect(districtAt(data, 2000, 0, 5)).toBe("Llanbedr Airfield");
  expect(districtAt(data, 2000, 1100, 5)).toBe("Near Llandanwg");
});

test("the map names the airfield as it does a village: at every zoom, before the hamlets", () => {
  expect(placeRank("town")).toBe(0);
  expect(placeRank("village")).toBe(1);
  expect(placeRank("aerodrome")).toBe(1);
  expect(placeRank("hamlet")).toBe(2);
});

test("the land's names ranked below the towns and villages, each shown out to its own range and in its own style", () => {
  // peaks, lakes, islands and bays with the hamlets; rivers, woods, valleys, passes with the localities; farms last
  expect(["hamlet", "peak", "water", "island", "bay"].map(placeRank)).toEqual([2, 2, 2, 2, 2]);
  expect(["locality", "neighbourhood", "river", "wood", "valley", "pass", "cape", "islet"].map(placeRank)).toEqual([3, 3, 3, 3, 3, 3, 3, 3]);
  expect(["farm", "isolated_dwelling"].map(placeRank)).toEqual([4, 4]);
  // the further out the map's zoomed, the fewer: towns and villages always; then by rank
  expect([0, 1, 2, 3, 4].map(placeReach)).toEqual([Infinity, Infinity, 8000, 4000, 1500]);
  expect(placeStyle("peak")).toEqual({ colour: "#f0d9a8", italic: true, mark: "▲ " });
  expect(placeStyle("water").colour).toBe("#a8d4ff");
  expect(placeStyle("river").colour).toBe("#a8d4ff");
  expect(placeStyle("wood").colour).toBe("#bfe3a4");
  expect(placeStyle("town")).toEqual({ colour: "#fff4c8", italic: false, mark: "" });
  expect(placeStyle("hamlet")).toEqual({ colour: "#f2f2f2", italic: true, mark: "" });
});

test("at a landmark you're at it (the Clock Tower); in a city's streets, in the city; a river or a peak isn't where you are", () => {
  const city = parsePlaces({
    places: [
      { name: "Leicester", kind: "city", x: 0, z: 0 },
      { name: "Braunstone Town", kind: "village", x: -3000, z: 2500 },
      { name: "Clock Tower", kind: "landmark", x: 40, z: -30 },
      { name: "River Soar", kind: "river", x: -600, z: 100 },
      { name: "Bardon Hill", kind: "peak", x: 5000, z: 0 },
    ],
    areas: [],
  });
  expect(districtAt(city, 50, -20, 60, null)).toBe("Clock Tower");
  expect(districtAt(city, 600, 400, 60, null)).toBe("Leicester");
  expect(districtAt(city, -610, 100, 60, null)).toBe("Leicester"); // (on the river's bank: still the city)
  expect(districtAt(city, 5010, 0, 200, null)).toBe("Near Leicester"); // (on the hill: near the nearest settlement)
  expect(placeRank("city")).toBe(0);
});

test("a town split into upper and lower is the town the region names (Harlech), not every town", () => {
  const two = parsePlaces({ places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }, { name: "Caernarfon", kind: "town", x: 30000, z: 0 }], areas: [] });
  const split = { town: "Harlech", splitAbove: 40, upper: "Upper Town", lower: "Lower Town" };
  expect(districtAt(two, 10, 0, 60, split)).toBe("Harlech · Upper Town");
  expect(districtAt(two, 30010, 0, 10, split)).toBe("Caernarfon");
});
