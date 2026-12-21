import * as THREE from "three";
import { expect, test } from "vitest";
import { gogleddCymru } from "../../regions/gogledd-cymru";
import { buildReservoirGate, swingGate } from "./reservoirGate";

test("the reservoir gate: a five-bar leaf on its hinge in the gateway, and a post either side, on the ground", () => {
  const zone = gogleddCymru.privateZones![0];
  const RESERVOIR_GATE = zone.gate;
  const g = buildReservoirGate(() => 40, zone);
  const posts = g.group.children.filter((c) => (c as THREE.Mesh).geometry instanceof THREE.CylinderGeometry);
  expect(posts).toHaveLength(2);
  for (const p of posts) expect(p.position.y).toBeCloseTo(40.8, 5);
  const bars = g.leaf.children.filter((c) => ((c as THREE.Mesh).geometry as THREE.BoxGeometry).parameters.height === 0.06);
  expect(bars).toHaveLength(5);
  // the gateway's middle, between the posts
  const mid = posts[0].position.clone().add(posts[1].position).multiplyScalar(0.5);
  expect(Math.hypot(mid.x - RESERVOIR_GATE.x, mid.z - RESERVOIR_GATE.z)).toBeLessThan(0.2);
});

test("the gate swings open towards its set angle, and shut again", () => {
  const g = buildReservoirGate(() => 0, gogleddCymru.privateZones![0]);
  for (let i = 0; i < 120; i++) swingGate(g, true, 1 / 30);
  expect(g.leaf.rotation.y).toBeCloseTo(-1.75, 2);
  for (let i = 0; i < 120; i++) swingGate(g, false, 1 / 30);
  expect(g.leaf.rotation.y).toBeCloseTo(0, 2);
});
