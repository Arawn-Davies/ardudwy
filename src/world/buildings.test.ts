import { expect, test } from "vitest";
import { RECESS, buildBuildingGeometries, canopySolids, parseBuildings } from "./buildings";
import { facadeLayout } from "./facades";
import { HEADROOM, inTheWay } from "./obstacles";

const sq = (pts: number[]) => ({ id: 1, base: 0, top: 6, points: pts });
const CCW = [0, 0, 10, 0, 10, 10, 0, 10];
const CW = [0, 0, 0, 10, 10, 10, 10, 0];
const L = [0, 0, 20, 0, 20, 10, 10, 10, 10, 20, 0, 20];

function facing(g: { getAttribute(n: string): any }, t: number): number {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const a = [p.getX(t), p.getY(t), p.getZ(t)];
  const u = [p.getX(t + 1) - a[0], p.getY(t + 1) - a[1], p.getZ(t + 1) - a[2]];
  const v = [p.getX(t + 2) - a[0], p.getY(t + 2) - a[1], p.getZ(t + 2) - a[2]];
  return (
    (u[1] * v[2] - u[2] * v[1]) * n.getX(t) +
    (u[2] * v[0] - u[0] * v[2]) * n.getY(t) +
    (u[0] * v[1] - u[1] * v[0]) * n.getZ(t)
  );
}

function roofArea(g: { getAttribute(n: string): any }): number {
  const p = g.getAttribute("position");
  let area = 0;
  for (let t = 0; t < p.count; t += 3) {
    const ux = p.getX(t + 1) - p.getX(t);
    const uz = p.getZ(t + 1) - p.getZ(t);
    const vx = p.getX(t + 2) - p.getX(t);
    const vz = p.getZ(t + 2) - p.getZ(t);
    area += Math.abs(ux * vz - uz * vx) / 2;
  }
  return area;
}

test("parseBuildings accepts the pipeline format", () => {
  const b = parseBuildings({ buildings: [{ id: 7, base: 39.05, top: 47.5, points: CCW }] });
  expect(b).toEqual([{ id: 7, base: 39.05, top: 47.5, points: CCW }]);
});
test("parseBuildings rejects a footprint with fewer than three corners", () =>
  expect(() => parseBuildings({ buildings: [{ id: 7, base: 0, top: 5, points: [0, 0, 1, 1] }] })).toThrow(
    /buildings\[0\]\.points/,
  ));
test("parseBuildings rejects something that is not a building list", () =>
  expect(() => parseBuildings([])).toThrow(/buildings/));

const RECT = [0, 0, 10, 0, 10, 6, 0, 6]; // 10 m along x, 6 m deep
const house = (pts: number[], top = 8) => ({ id: 1, base: 0, top, points: pts });
const ys = (g: { getAttribute(n: string): any }) => {
  const p = g.getAttribute("position");
  return Array.from({ length: p.count }, (_, i) => p.getY(i));
};

test("a house's walls rise to the eaves and its gables to the ridge", () => {
  const { walls } = buildBuildingGeometries([house(RECT)], 0.5);
  walls.computeBoundingBox();
  const b = walls.boundingBox!;
  expect([b.min.x, b.min.y, b.min.z, b.max.x, b.max.z]).toEqual([0, -0.5, 0, 10, 6]);
  expect(b.max.y).toBeCloseTo(8); // the gable ends reach the ridge
  const below = ys(walls).filter((y) => y > 0 && y < 7.9);
  expect(Math.max(...below)).toBeCloseTo(8 - 0.35 * 6); // eaves: a 35 degree pitch across 6 m
});

test("its roof is pitched, with the ridge along the long side", () => {
  const { roofs } = buildBuildingGeometries([house(RECT)], 0.5);
  const p = roofs.getAttribute("position");
  const ridge: number[][] = [];
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - 8) < 1e-6) ridge.push([p.getX(i), p.getZ(i)]);
  expect(ridge.length).toBeGreaterThan(0);
  for (const [, z] of ridge) expect(z).toBeCloseTo(3); // the ridge runs along the middle of the 10 m side
  const xs = ridge.map(([x]) => x);
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(9.9);
  expect(Math.min(...ys(roofs))).toBeLessThan(8 - 0.35 * 6 + 0.01); // the slopes come down to the eaves
});

test("a building too low for a roof keeps a flat one", () => {
  const { roofs } = buildBuildingGeometries([house(RECT, 2.6)], 0.5);
  for (const y of ys(roofs)) expect(y).toBeCloseTo(2.6);
});

test("an L-shaped house has a pitched roof over each wing, up to its measured top", () => {
  const { roofs, walls } = buildBuildingGeometries([{ id: 2, base: 0, top: 8, points: L }], 0);
  const n = roofs.getAttribute("normal");
  let sloping = 0;
  const ways = new Set<string>();
  for (let i = 0; i < n.count; i++) if (n.getY(i) < 0.99) sloping++, ways.add(`${Math.sign(Math.round(n.getX(i) * 100))},${Math.sign(Math.round(n.getZ(i) * 100))}`);
  expect(sloping).toBeGreaterThan(0);
  expect(ways.size).toBe(4); // two wings, at right angles
  expect(Math.max(...ys(roofs))).toBeCloseTo(8);
  expect(Math.max(...ys(walls))).toBeLessThanOrEqual(8 + 1e-6);
});

test("a round tower isn't given wings: its roof is flat", () => {
  const points = Array.from({ length: 24 }, (_, i) => [8 * Math.cos((i / 12) * Math.PI), 8 * Math.sin((i / 12) * Math.PI)]).flat();
  const { roofs } = buildBuildingGeometries([{ id: 3, base: 0, top: 12, points }], 0);
  expect(new Set(ys(roofs).map((y) => y.toFixed(3))).size).toBe(1);
});

test.each([["anticlockwise", CCW], ["clockwise", CW]])("walls face outwards for a %s footprint", (_n, pts) => {
  const { walls, roofs } = buildBuildingGeometries([sq(pts)], 0.5);
  const p = walls.getAttribute("position");
  const n = walls.getAttribute("normal");
  for (let t = 0; t < p.count; t += 3) {
    expect(facing(walls, t)).toBeGreaterThan(0);
    const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3 - 5;
    const cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3 - 5;
    expect(cx * n.getX(t) + cz * n.getZ(t)).toBeGreaterThan(0);
  }
  for (let t = 0; t < roofs.getAttribute("position").count; t += 3) {
    expect(facing(roofs, t)).toBeGreaterThan(0);
    expect(roofs.getAttribute("normal").getY(t)).toBeGreaterThan(0.5); // roofs face the sky
  }
});

test("a low L-shaped building's flat roof covers exactly the footprint", () => {
  const { roofs, walls } = buildBuildingGeometries([{ id: 2, base: 0, top: 2.6, points: L }], 0);
  expect(roofArea(roofs)).toBeCloseTo(300);
  expect(walls.getAttribute("position").count).toBe(6 * 6);
});

test("several buildings are merged", () => {
  const far = CCW.map((v, i) => (i % 2 === 0 ? v + 12 : v)); // (next door: built the same)
  const one = buildBuildingGeometries([sq(CCW)], 0.5);
  const { walls, roofs } = buildBuildingGeometries([sq(CCW), sq(far)], 0.5);
  expect(walls.getAttribute("position").count).toBe(2 * one.walls.getAttribute("position").count);
  expect(roofs.getAttribute("position").count).toBe(2 * one.roofs.getAttribute("position").count);
});

// --- windows you can see through: holes in the walls, and something inside ---

const areaOf = (g: import("three").BufferGeometry) => {
  const p = g.getAttribute("position");
  let a = 0;
  for (let i = 0; i < p.count; i += 3) {
    const ux = p.getX(i + 1) - p.getX(i), uy = p.getY(i + 1) - p.getY(i), uz = p.getZ(i + 1) - p.getZ(i);
    const vx = p.getX(i + 2) - p.getX(i), vy = p.getY(i + 2) - p.getY(i), vz = p.getZ(i + 2) - p.getZ(i);
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
};

test("walls have holes where their windows are, so you can see in", () => {
  const solid = areaOf(buildBuildingGeometries([house(RECT)], 0.5).walls);
  const holes = [
    { wall: 0, along: 3, w: 1, y0: 1, y1: 2.2 },
    { wall: 2, along: 5, w: 1, y0: 1, y1: 2.2 },
  ];
  const holed = areaOf(buildBuildingGeometries([house(RECT)], 0.5, () => holes).walls);
  // (less the two windows, and more by the sides, head and sill of each, turned in to the glass)
  expect(holed).toBeCloseTo(solid - 2 * 1.2 + 2 * RECESS * 2 * (1 + 1.2), 1);
});

test("a hole is where the window is along its wall", () => {
  const holes = [{ wall: 0, along: 3, w: 1, y0: 1, y1: 2.2 }]; // wall 0 runs x 0 to 10 at z 0
  const { walls } = buildBuildingGeometries([house(RECT)], 0.5, () => holes);
  const p = walls.getAttribute("position");
  // no triangle of wall 0 covers the middle of the window
  for (let i = 0; i < p.count; i += 3) {
    const zs = [p.getZ(i), p.getZ(i + 1), p.getZ(i + 2)];
    if (zs.some((z) => Math.abs(z) > 1e-6)) continue;
    const xs = [p.getX(i), p.getX(i + 1), p.getX(i + 2)];
    const ys = [p.getY(i), p.getY(i + 1), p.getY(i + 2)];
    const inside = Math.min(...xs) < 3 && Math.max(...xs) > 3 && Math.min(...ys) < 1.6 && Math.max(...ys) > 1.6;
    expect(inside).toBe(false);
  }
});


test("a shop's name is kept and read as a shop's; a house's name isn't", async () => {
  const { isShopName, parseBuildings } = await import("./buildings");
  const [b] = parseBuildings({ buildings: [{ id: 1, base: 0, top: 5, points: [0, 0, 5, 0, 5, 5], name: "Siop Nwyddau Gyfleus Morfa" }] });
  expect(b.name).toBe("Siop Nwyddau Gyfleus Morfa");
  expect(isShopName(b.name)).toBe(true);
  expect(isShopName("Harlech Stores")).toBe(true);
  expect(isShopName("Bron Y Garth")).toBe(false);
  expect(isShopName(undefined)).toBe(false);
});

test("houses side by side don't read as one block: each its own colour, walls and roof, and its chimney", async () => {
  const { WALL_COLOUR } = await import("../shared/look");
  const left = { id: 11, base: 0, top: 8, points: [0, 0, 6, 0, 6, 8, 0, 8], kind: "house", ridge: [1, 0] as [number, number] };
  const right = { ...left, id: 12, points: [6, 0, 12, 0, 12, 8, 6, 8] };
  const { walls, roofs, stacks } = buildBuildingGeometries([left, right], 0);
  const colour = walls.getAttribute("color");
  let pos = walls.getAttribute("position");
  expect(colour, "walls coloured by vertex").toBeDefined();
  expect(roofs.getAttribute("color"), "roofs too").toBeDefined();
  expect(colour.count).toBe(pos.count);
  const tintAt = (x: number) => {
    for (let k = 0; k < pos.count; k++) if (Math.abs(pos.getX(k) - x) < 0.01 && pos.getY(k) < 1) return [colour.getX(k), colour.getY(k), colour.getZ(k)].map((c) => c.toFixed(3)).join();
    return "";
  };
  expect(tintAt(0), "the left house's").not.toBe(tintAt(12));
  for (let k = 0; k < colour.count; k++) for (const c of [colour.getX(k), colour.getY(k), colour.getZ(k)]) expect(c).toBeLessThanOrEqual(1);
  // a chimney stack above each house's ridge
  pos = stacks.getAttribute("position");
  expect(stacks.getAttribute("color").count).toBe(pos.count);
  let stackCount = 0;
  for (const [x0, x1] of [[0, 6], [6, 12]]) {
    let above = false;
    for (let k = 0; k < pos.count; k++) if (pos.getX(k) > x0 && pos.getX(k) < x1 && pos.getY(k) > 8.3) above = true;
    if (above) stackCount++;
  }
  expect(stackCount).toBe(2);
  expect(WALL_COLOUR).toBeGreaterThan(0);
});

// a filling station's canopy (OpenStreetMap building=roof): a roof on posts, no walls
const canopy = { id: 9, base: 10, top: 15, kind: "roof", points: [0, 0, 20, 0, 20, 12, 0, 12] };

test("a canopy is drawn as a roof on posts: nothing between the posts below its underside", () => {
  const { walls } = buildBuildingGeometries([canopy], 0.5);
  const [{ bottom: under }] = canopySolids(canopy);
  const p = walls.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const atAPost = (Math.min(x, 20 - x) < 0.6 && Math.min(z, 12 - z) < 0.6);
    if (!atAPost) expect(p.getY(i)).toBeGreaterThanOrEqual(under - 1e-6);
  }
});

test("a car drives under a canopy but not through its posts; a house is still in its way", () => {
  const feet = canopy.base;
  const blocks = inTheWay(new Map(canopySolids(canopy).map((s) => [s.points, s])), feet);
  const [slab, ...posts] = canopySolids(canopy);
  expect(slab.bottom).toBeGreaterThanOrEqual(feet + HEADROOM);
  expect(slab.top).toBe(canopy.top);
  expect(blocks(slab.points)).toBe(false);
  expect(posts.length).toBe(4);
  for (const post of posts) expect(blocks(post.points)).toBe(true);
  expect(canopySolids({ ...canopy, kind: "house" })).toEqual([]);
});

test("a canopy measured too low for a car is raised to clear one", () => {
  const [slab] = canopySolids({ ...canopy, top: 11.5 });
  expect(slab.bottom).toBeGreaterThanOrEqual(canopy.base + HEADROOM);
  expect(slab.top).toBeGreaterThan(slab.bottom);
});

test("a canopy has no windows or door", () => {
  expect(facadeLayout({ ...canopy, door: [10, 0] }, () => canopy.base)).toEqual({ windows: [] });
});

test("shop outlines tagged building=no do not create conflicting roofs", () => {
  expect(parseBuildings({buildings:[sq(CCW),{...sq(CW),id:2,kind:"no"}]})).toEqual([sq(CCW)]);
});

test("every vertex of a building says what it's faced with and how high it stands", async () => {
  const { SKIN_NAMES } = await import("./skins");
  const { styleOf } = await import("./houseStyle");
  const b = { ...house(RECT), base: 40, top: 48 };
  const { walls, roofs } = buildBuildingGeometries([b], 0.5);
  const style = styleOf(b);
  for (const [g, skin] of [[walls, style.wall], [roofs, style.roof]] as const) {
    const s = g.getAttribute("skin"), p = g.getAttribute("position");
    expect(s.count).toBe(p.count);
    for (let i = 0; i < s.count; i++) expect(s.getY(i)).toBeCloseTo(p.getY(i) - 40, 4);
    expect(SKIN_NAMES[s.getX(0)]).toBe(skin);
  }
});
