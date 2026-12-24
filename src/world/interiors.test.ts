import * as THREE from "three";
import { expect, test } from "vitest";
import { roofOf } from "./buildings";
import { buildInterior, doorNear, interiorFloor, keepInside, stepOutside, stepInside } from "./interiors";

const RECT = [0, 0, 10, 0, 10, 6, 0, 6];
const L = [0, 0, 20, 0, 20, 10, 10, 10, 10, 20, 0, 20];
const house = { id: 1, base: 5, top: 13, points: RECT, kind: "house", door: [5, 6] as [number, number] };

test("standing well inside, you are not moved", () =>
  expect(keepInside(5, 3, 0.25, RECT)).toEqual({ x: 5, z: 3 }));

test("you are held your own width off an inside wall", () => {
  const p = keepInside(9.9, 3, 0.25, RECT);
  expect(p.x).toBeCloseTo(9.75);
  expect(p.z).toBeCloseTo(3);
});

test("stepping out through a wall puts you back inside", () => {
  const p = keepInside(11, 3, 0.25, RECT);
  expect(p.x).toBeCloseTo(9.75);
});

test("in an L-shaped room the inside corner holds you too", () => {
  const p = keepInside(12, 12, 0.25, L); // outside, in the notch
  const inside = (q: { x: number; z: number }) => (q.x < 20 && q.z < 10 && q.x > 0 && q.z > 0) || (q.x < 10 && q.z < 20 && q.x > 0 && q.z > 0);
  expect(inside(p)).toBe(true);
});

test("a door is found within reach and not beyond", () => {
  expect(doorNear(5, 7, [house])).toBe(house);
  expect(doorNear(5, 9, [house])).toBeUndefined();
  expect(doorNear(5, 7, [{ ...house, door: undefined }])).toBeUndefined();
});

test("going in puts you just inside the door, coming out just outside it", () => {
  const inside = stepInside(house);
  expect(inside.z).toBeLessThan(6);
  expect(inside.z).toBeGreaterThan(4);
  expect(inside.x).toBeCloseTo(5);
  const out = stepOutside(house);
  expect(out.z).toBeGreaterThan(6.5);
  expect(out.x).toBeCloseTo(5);
});

const meshes = (g: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  g.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
  return out;
};

test("an interior has a floor the shape of the building and a ceiling under the eaves", () => {
  const room = buildInterior(house);
  room.updateMatrixWorld(true);
  const floor = room.getObjectByName("floor") as THREE.Mesh;
  floor.geometry.computeBoundingBox();
  const fb = floor.geometry.boundingBox!;
  expect([fb.min.x, fb.max.x, fb.min.z, fb.max.z]).toEqual([0, 10, 0, 6]);
  expect(fb.max.y).toBeCloseTo(5.03);
  const ceiling = room.getObjectByName("ceiling") as THREE.Mesh;
  ceiling.geometry.computeBoundingBox();
  expect(ceiling.geometry.boundingBox!.max.y).toBeLessThanOrEqual(house.top);
});

test("its walls face into the room", () => {
  const walls = buildInterior(house).getObjectByName("walls") as THREE.Mesh;
  const p = walls.geometry.getAttribute("position");
  const n = walls.geometry.getAttribute("normal");
  for (let i = 0; i < p.count; i++) {
    expect((5 - p.getX(i)) * n.getX(i) + (3 - p.getZ(i)) * n.getZ(i)).toBeGreaterThan(0);
  }
});

test.each([
  ["house", "table"],
  ["pub", "bar"],
  ["retail", "fitout"],
  ["chapel", "fitout"],
])("a %s is furnished with a %s, all of it inside the walls", (kind, piece) => {
  const room = buildInterior({ ...house, kind, points: [0, 0, 16, 0, 16, 10, 0, 10], door: [8, 10] });
  room.updateMatrixWorld(true);
  expect(room.getObjectByName(piece)).toBeDefined();
  for (const m of meshes(room)) {
    if (!["floor", "ceiling", "walls"].includes(m.name)) {
      const b = new THREE.Box3().setFromObject(m);
      expect(b.min.x).toBeGreaterThanOrEqual(0);
      expect(b.max.x).toBeLessThanOrEqual(16);
      expect(b.min.z).toBeGreaterThanOrEqual(0);
      expect(b.max.z).toBeLessThanOrEqual(10);
    }
  }
});

test("there is a light inside: its own if asked, otherwise where the game should put one", () => {
  let lights = 0;
  buildInterior(house, undefined, { lights: true }).traverse((o) => ((o as THREE.Light).isLight ? lights++ : 0));
  expect(lights).toBeGreaterThan(0);
  // by default no light of its own (adding lights makes every shader rebuild), just the places for them
  let none = 0;
  const room = buildInterior(house);
  room.traverse((o) => ((o as THREE.Light).isLight ? none++ : 0));
  expect(none).toBe(0);
  expect((room.userData.lightSpots as unknown[]).length).toBeGreaterThan(0);
});

test("on sloping ground the floor is level with the highest ground under the building", () => {
  const slope = (x: number) => 5 + x * 0.2; // rises 2 m across the 10 m house
  expect(interiorFloor(house, slope)).toBeCloseTo(7.03);
  expect(interiorFloor(house, () => 1)).toBeCloseTo(5.03); // never below the base
});

test("a room can be built on a raised floor, with the ceiling above it", () => {
  const room = buildInterior(house, (x) => 5 + x * 0.2);
  const floor = room.getObjectByName("floor") as THREE.Mesh;
  floor.geometry.computeBoundingBox();
  expect(floor.geometry.boundingBox!.max.y).toBeCloseTo(7.03);
  const ceiling = room.getObjectByName("ceiling") as THREE.Mesh;
  ceiling.geometry.computeBoundingBox();
  expect(ceiling.geometry.boundingBox!.max.y).toBeGreaterThan(7.03 + 2.1);
});

test("the inner walls stand a little in from the outer ones, so the two never flicker", () => {
  const walls = buildInterior(house).getObjectByName("walls") as THREE.Mesh;
  walls.geometry.computeBoundingBox();
  const b = walls.geometry.boundingBox!;
  expect(b.min.x).toBeCloseTo(0.15);
  expect(b.max.x).toBeCloseTo(9.85);
  expect(b.min.z).toBeCloseTo(0.15);
  expect(b.max.z).toBeCloseTo(5.85);
});

// --- windows and the door, matching the outside ---
import { buildFacadeGeometries, facadeLayout } from "./facades";

const wallArea = (room: THREE.Object3D) => {
  const g = (room.getObjectByName("walls") as THREE.Mesh).geometry;
  const p = g.getAttribute("position");
  const idx = g.getIndex();
  let area = 0;
  const tri = (a: number, b: number, c: number) => {
    const u = new THREE.Vector3().subVectors(new THREE.Vector3().fromBufferAttribute(p, b), new THREE.Vector3().fromBufferAttribute(p, a));
    const v = new THREE.Vector3().subVectors(new THREE.Vector3().fromBufferAttribute(p, c), new THREE.Vector3().fromBufferAttribute(p, a));
    area += u.cross(v).length() / 2;
  };
  if (idx) for (let t = 0; t < idx.count; t += 3) tri(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2));
  else for (let t = 0; t < p.count; t += 3) tri(t, t + 1, t + 2);
  return area;
};

test("the inside walls have openings where the outside has windows, on every storey, and the door", () => {
  const layout = facadeLayout(house, () => 0);
  expect(new Set(layout.windows.map((w) => w.y0.toFixed(2))).size).toBe(2); // two rows: two storeys
  const holes = layout.windows.reduce((s, w) => s + w.w * (w.y1 - w.y0), 0) + layout.door!.w * (layout.door!.y1 - layout.door!.y0);
  // the lining runs 0.15 m inside a 10 x 6 m footprint, from 0.1 m below the base to the top ceiling
  const room = buildInterior(house);
  const walls = room.getObjectByName("walls") as THREE.Mesh;
  walls.geometry.computeBoundingBox();
  const h = walls.geometry.boundingBox!.max.y - walls.geometry.boundingBox!.min.y;
  expect(wallArea(room)).toBeCloseTo(2 * (9.7 + 5.7) * h - holes, 1);
});

test("each storey's windows sit at the same height inside as outside", () => {
  const room = buildInterior(house);
  const plan = room.userData.plan;
  const rows = [...new Set(facadeLayout(house, () => 0).windows.map((w) => +w.y0.toFixed(3)))].sort();
  expect(rows).toHaveLength(plan.storeys);
  rows.forEach((y, k) => expect(y).toBeCloseTo(plan.floor0 + k * 2.7 + 0.9));
});

test("a two-storey house has stairs up to an upper floor with a stairwell cut in it", () => {
  const room = buildInterior(house);
  expect(room.userData.plan.storeys).toBe(2);
  const stairs = room.getObjectByName("stairs") as THREE.Mesh;
  expect(stairs).toBeDefined();
  stairs.geometry.computeBoundingBox();
  expect(stairs.geometry.boundingBox!.max.y).toBeCloseTo(5.03 + 2.7, 1);
  const upper = room.getObjectByName("floor:1") as THREE.Mesh;
  upper.geometry.computeBoundingBox();
  expect(upper.geometry.boundingBox!.max.y).toBeCloseTo(5.03 + 2.7);
  const area = (m: THREE.Mesh) => wallArea(Object.assign(new THREE.Group(), { children: [] }).add(Object.assign(m.clone(), { name: "walls" })));
  expect(area(upper)).toBeLessThan(area(room.getObjectByName("floor") as THREE.Mesh) - 3); // minus the stairwell
});

test("a bungalow has no stairs", () => {
  const room = buildInterior({ ...house, top: 8.6 });
  expect(room.userData.plan.storeys).toBe(1);
  expect(room.getObjectByName("stairs")).toBeUndefined();
});

test("a pub has a bar with somewhere for the barman to stand behind it", () => {
  const room = buildInterior({ ...house, kind: "pub", points: [0, 0, 16, 0, 16, 10, 0, 10], door: [8, 10] });
  const spots = room.userData.spots;
  expect(spots.bar).toBeDefined();
  expect(spots.tables.length).toBeGreaterThan(0);
});

test("each window has a pane of see-through glass inside, where the outside glass is", () => {
  const room = buildInterior(house);
  const panes = room.getObjectByName("panes") as THREE.Mesh;
  expect((panes.material as THREE.Material).transparent).toBe(true);
  expect((panes.material as THREE.MeshStandardMaterial).opacity).toBeLessThan(0.5);
  const inside = new THREE.Box3().setFromBufferAttribute(panes.geometry.getAttribute("position") as THREE.BufferAttribute);
  const outside = buildFacadeGeometries([house], () => 0).glass;
  outside.computeBoundingBox();
  // the panes sit within the outer glass's extent, on the same walls
  expect(inside.min.x).toBeGreaterThanOrEqual(outside.boundingBox!.min.x - 0.1);
  expect(inside.max.x).toBeLessThanOrEqual(outside.boundingBox!.max.x + 0.1);
  const count = panes.geometry.getAttribute("position").count / 4;
  expect(count).toBe(facadeLayout(house, () => 0).windows.length);
});

test("the front door stands in the doorway of the front wall", () => {
  const room = buildInterior(house);
  const door = room.getObjectByName("door") as THREE.Mesh;
  door.geometry.computeBoundingBox();
  const b = door.geometry.boundingBox!;
  expect((b.min.x + b.max.x) / 2).toBeCloseTo(5);
  expect(b.max.z).toBeCloseTo(5.9, 1); // (set back in the wall, as it is outside)
});

test("nothing inside a building rises above its eaves, however low the building", () => {
  for (const top of [3.2, 4.5, 6, 8, 11]) {
    for (const pts of [[0, 0, 10, 0, 10, 6, 0, 6], [0, 0, 20, 0, 20, 10, 10, 10, 10, 20, 0, 20]]) {
      const b = { id: 1, base: 0, top, points: pts, kind: "house", door: [5, pts[5]] as [number, number] };
      const { eaves } = roofOf(b);
      const room = buildInterior(b, () => 0);
      room.updateMatrixWorld(true);
      room.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const box = new THREE.Box3().setFromObject(m);
        expect(box.max.y, `${m.name} in a ${top} m building`).toBeLessThanOrEqual(eaves + 1e-6);
      });
    }
  }
});

import { speakerIn, useOf } from "./usage";

test("homes have residents; shops, offices and the like have someone working; sheds have nobody", () => {
  expect(speakerIn(useOf({ kind: "house", points: RECT }))).toBe("resident");
  expect(speakerIn(useOf({ kind: "terrace", points: RECT }))).toBe("resident");
  expect(speakerIn(useOf({ kind: "retail", points: RECT }))).toBe("worker");
  expect(speakerIn(useOf({ kind: "office", points: RECT }))).toBe("worker");
  expect(speakerIn(useOf({ kind: "shed", points: RECT }))).toBeUndefined();
  expect(speakerIn(useOf({ kind: "garage", points: RECT }))).toBeUndefined();
});

test("the front door is a solid panelled door, and each floor has a closed door on another wall", () => {
  const room = buildInterior(house);
  const front = room.getObjectByName("door") as THREE.Mesh;
  expect((front.material as THREE.MeshStandardMaterial).transparent).toBe(false);
  const inner: THREE.Object3D[] = [];
  room.traverse((o) => o.name === "door:inner" && inner.push(o));
  expect(inner.length).toBe((room.userData.plan as { storeys: number }).storeys);
});

test("there are places for people to stand inside, clear of the walls", () => {
  const room = buildInterior(house);
  const spots = room.userData.people as { x: number; z: number }[];
  expect(spots.length).toBeGreaterThan(0);
  for (const s of spots) expect(keepInside(s.x, s.z, 0.5, house.points)).toEqual({ x: s.x, z: s.z });
});

test("the inner doors stand inside the room on a footprint that isn't convex (a round tower with a tail)", () => {
  const pts = [28.25, 748.32, 33.6, 749.91, 33.72, 749.28, 33.56, 747.86, 32.95, 746.59, 31.93, 745.59, 30.63, 745, 29.33, 744.88, 28.05, 745.16, 26.93, 745.83, 26.07, 746.81, 25.56, 748.02, 25.45, 749.32, 25.75, 750.58, 26.29, 751.49, 24.83, 756.34, 25.77, 756.63];
  const tower = { id: 968283034, base: 0, top: 7, kind: "house", door: [0.93, -0.89] as [number, number], points: pts.map((v, i) => v - (i % 2 ? 750 : 30)) };
  const room = buildInterior(tower);
  room.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  room.traverse((o) => {
    if (o.name !== "door:inner") return;
    const p = (o as THREE.Mesh).geometry.getAttribute("position");
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld);
      expect(keepInside(v.x, v.z, 0, tower.points), "a corner of an inner door").toEqual({ x: v.x, z: v.z });
    }
  });
});

test("older packs cannot offer a sliver as an entrance or place the walker across a gap", () => {
  const thin = { ...house, points: [0,6, 10,6, 10,5.7, 0,5.7] };
  expect(doorNear(5, 6, [thin])).toBeUndefined();
  const wing = { ...house, points: [0,6, 10,6, 10,5.3, 2,5.3, 2,5.1, 10,5.1, 10,0, 0,0] };
  for (const points of [wing.points, [0,0,10,0,10,5.1,2,5.1,2,5.3,10,5.3,10,6,0,6]]) {
    const b = { ...wing, points };
    expect(doorNear(5, 6, [b])).toBe(b);
    const at = stepInside(b);
    expect(at.z).toBeCloseTo(5.6);
    expect(keepInside(at.x, at.z, 0.25, points)).toEqual(at);
  }
});

test("garden access works on either side of a spatial cell boundary", () => {
  const home = {...house, points:[0,59,8,59,8,69,0,69], door:[4,69] as [number,number]};
  const street = [home,...Array.from({length:70},(_,id)=>({...house,id:id+10}))];
  expect(doorNear(4,58,street)).toBe(home);
  expect(doorNear(4,70,street)).toBe(home);
  expect(stepInside(home,{x:4,z:58})).toEqual({x:4,z:60});
  expect(stepOutside(home,{x:4,z:60}).z).toBeCloseTo(57.8);
  expect(stepOutside(home,{x:4,z:68}).z).toBeCloseTo(70.2);
  expect(doorNear(4,58,[{...home,kind:"retail"}])).toBeUndefined();
});
