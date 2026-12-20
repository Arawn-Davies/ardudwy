import * as THREE from "three";
import { expect, test } from "vitest";
import { createLoot } from "./loot";

// long paths side by side, a point every 5 m: loot along them, near the start and far down them
const paths = Array.from({ length: 200 }, (_, j) => ({ id: `${j}:0`, kind: "footway", width: 1, points: Array.from({ length: 401 }, (_, k) => [j * 0.5, -5 * k]).flat() }));

test("only what's near you is drawn; what's far off is hidden, and shown again as you come near", () => {
  const loot = createLoot(() => 0);
  loot.hold(paths, [], () => 0);
  const [packets] = loot.meshes as THREE.InstancedMesh[];
  const m = new THREE.Matrix4();
  const drawnAt = () => Array.from({ length: packets.count }, (_, i) => (packets.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m).z));
  const nearOnes = loot.pickups.filter((p) => Math.abs(p.x) + Math.abs(p.z) <= 200).length;
  const farOnes = loot.pickups.filter((p) => Math.abs(p.x) + Math.abs(p.z + 1800) <= 200).length;
  expect(nearOnes).toBeGreaterThan(0);
  expect(farOnes).toBeGreaterThan(0);
  loot.draw(0, { x: 0, z: 0 });
  expect(packets.count).toBe(nearOnes);
  expect(drawnAt().every((z) => z > -200.5)).toBe(true);
  loot.draw(16, { x: 0, z: -1800 });
  expect(packets.count).toBe(farOnes);
  expect(drawnAt().every((z) => z < -1599.5)).toBe(true);
});

test("loot held by the roads and buildings held: a sector's comes and goes with it, what was taken stays taken", async () => {
  const { createLoot } = await import("./loot");
  const street = (id: string, x: number) => ({ id, kind: "residential", width: 6, points: Array.from({ length: 200 }, (_, k) => [x, k * 5]).flat() });
  const a = Array.from({ length: 40 }, (_, k) => street(`a${k}:0`, k * 20));
  const b = Array.from({ length: 40 }, (_, k) => street(`b${k}:0`, 5000 + k * 20));
  const loot = createLoot(() => 0);
  const pickups = loot.pickups; // (the game keeps these lists: they're changed in place)
  loot.hold(a, [], () => 0);
  const fromA = pickups.length;
  expect(fromA).toBeGreaterThan(3);
  // take one, then hold b as well, then only b, then a again
  const taken = pickups[0];
  loot.collect(taken.x, taken.z, false, { cash: 0 }, () => true, () => {}, () => {});
  expect(taken.taken).toBe(true);
  loot.hold([...a, ...b], [], () => 0);
  expect(pickups.length).toBeGreaterThan(fromA);
  loot.hold(b, [], () => 0);
  expect(pickups.some((p) => Math.abs(p.x - taken.x) < 0.01 && Math.abs(p.z - taken.z) < 0.01)).toBe(false);
  loot.hold(a, [], () => 0);
  expect(pickups.length).toBe(fromA);
  const back = pickups.find((p) => Math.abs(p.x - taken.x) < 0.01 && Math.abs(p.z - taken.z) < 0.01)!;
  expect(back.taken).toBe(true);
  // cash someone dropped (no key) is never let go
  loot.cashDrops.push({ x: 1, z: 1, amount: 5, taken: false });
  loot.hold(b, [], () => 0);
  expect(loot.cashDrops.some((d) => d.x === 1 && d.amount === 5)).toBe(true);
  // only what's near drawn
  loot.draw(0, { x: 5000, z: 0 });
  const [packets] = loot.meshes;
  expect(packets.count).toBeGreaterThan(0);
  expect(packets.count).toBeLessThanOrEqual(pickups.filter((p) => !p.taken && Math.abs(p.x - 5000) + Math.abs(p.z) <= 200).length);
});
