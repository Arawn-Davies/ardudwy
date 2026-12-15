import { describe, expect, it, test } from "vitest";
import { type Building, roofOf } from "./buildings";
import { splitTerraces } from "./terraces";

const area = (p: number[]) => {
  let s = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    s += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return s / 2;
};

// a row 30 m long (x 0 to 30) and 7 m deep (z 0 to 7), its front door on the street side (z 7)
const row: Building = { id: 500, base: 10, top: 17, points: [0, 0, 30, 0, 30, 7, 0, 7], kind: "residential", door: [15, 7] };

describe("terraces as houses: a row mapped as one building is split into its houses", () => {
  const houses = splitTerraces([row]);
  it("splits a 30 m row into houses about 5.5 m wide, filling it exactly", () => {
    expect(houses.length).toBe(5);
    const total = houses.reduce((s, h) => s + Math.abs(area(h.points)), 0);
    expect(total).toBeCloseTo(30 * 7, 3);
    for (const h of houses) {
      const xs = h.points.filter((_, i) => i % 2 === 0);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(6, 3);
      expect(Math.sign(area(h.points)), "(wound as the row was)").toBe(Math.sign(area(row.points)));
    }
  });
  it("gives each house its own door on the row's street side, each its own id", () => {
    for (const h of houses) {
      expect(h.door![1], "on the front").toBeCloseTo(7, 6);
      const xs = h.points.filter((_, i) => i % 2 === 0);
      expect(h.door![0]).toBeGreaterThan(Math.min(...xs));
      expect(h.door![0]).toBeLessThan(Math.max(...xs));
    }
    expect(new Set(houses.map((h) => h.id)).size).toBe(5);
    expect(houses.every((h) => h.id !== row.id)).toBe(true);
  });
  it("keeps the row's roof: each house's ridge runs along the street, not front to back", () => {
    for (const h of houses) {
      const r = roofOf(h);
      expect(Math.abs(r.rect.u[0]), "the ridge along x, the row's length").toBeCloseTo(1, 6);
      expect(r.depth, "the roof spans the house front to back").toBeCloseTo(7, 6);
    }
  });
  it("leaves alone a detached house, a pub or a shop, a named building, and a footprint that isn't a rectangle", () => {
    const house: Building = { id: 1, base: 0, top: 7, points: [0, 0, 9, 0, 9, 8, 0, 8], kind: "house", door: [4, 8] };
    const pub: Building = { ...row, id: 2, kind: "pub" };
    const named: Building = { ...row, id: 3, name: "Plas Newydd" };
    const ell: Building = { id: 4, base: 0, top: 7, kind: "residential", points: [0, 0, 30, 0, 30, 7, 7, 7, 7, 20, 0, 20], door: [15, 7] };
    expect(splitTerraces([house, pub, named, ell]).map((b) => b.id)).toEqual([1, 2, 3, 4]);
  });
  it("splits a building mapped as a terrace even when it's short", () => {
    expect(splitTerraces([{ ...row, kind: "terrace", points: [0, 0, 11, 0, 11, 7, 0, 7], door: [5, 7] }]).length).toBe(2);
  });
});

test("splitting twice splits nothing more (a house of a row isn't a row, however deep)", () => {
  const deep: Building = { ...row, points: [0, 0, 30, 0, 30, 11, 0, 11], door: [15, 11] }; // (houses 6 by 11 m: long rectangles too)
  const once = splitTerraces([deep]);
  expect(once.length).toBe(5);
  expect(splitTerraces(once).length).toBe(once.length);
});

describe("a row mapped only as a building (`yes`, as most of Harlech is)", () => {
  // (a street's worth of houses round it: six more within 35 m, across the road and along it)
  const street: Building[] = [-12, 34].flatMap((x, k) => [0, 20, -20].map((z, m) => ({ id: 900 + k * 3 + m, base: 10, top: 17, points: [x, z, x + 8, z, x + 8, z + 7, x, z + 7], kind: "yes", door: [x + 4, z + 7] as [number, number] })));
  const yesRow: Building = { ...row, kind: "yes" };
  it("is split into houses where it stands in a street of others, two storeys high", () => {
    expect(splitTerraces([yesRow, ...street]).filter((b) => Math.floor(b.id / 100) === row.id).length).toBe(5);
  });
  it("is left whole out in the fields (a barn, a range of sheds): too few buildings round it", () => {
    expect(splitTerraces([yesRow, ...street.slice(0, 3)]).map((b) => b.id)).toContain(row.id);
  });
  it("is left whole when it's low (a range of garages or sheds, under two storeys), or too deep for a house", () => {
    const low: Building = { ...yesRow, top: 13 };
    const deep: Building = { ...yesRow, points: [0, 0, 30, 0, 30, 14, 0, 14], door: [15, 14] };
    expect(splitTerraces([low, ...street]).map((b) => b.id)).toContain(row.id);
    expect(splitTerraces([deep, ...street]).map((b) => b.id)).toContain(row.id);
  });
  it("is split on an estate mapped as a few long rows (nothing small round them): each row is the other's street", () => {
    // (Penyrhwylfa, recovered from LiDAR: a row 60 m by 12.2 m, with extensions, and one 40 m by 9.4 m across the way)
    const a: Building = { id: -1326, base: 10, top: 17, kind: "yes", points: [0, 0, 60, 0, 60, 12.2, 0, 12.2] };
    const b: Building = { id: -1329, base: 10, top: 17, kind: "yes", points: [10, 30, 49.6, 30, 49.6, 39.4, 10, 39.4] };
    const out = splitTerraces([a, b]);
    expect(out.filter((h) => Math.ceil(h.id / 100) === -1326 || h.id === -1326).length).toBeGreaterThan(5);
    expect(out.map((h) => h.id)).not.toContain(-1326);
    expect(out.map((h) => h.id)).not.toContain(-1329);
  });
});
