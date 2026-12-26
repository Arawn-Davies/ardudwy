import { expect, test } from "vitest";
import { createWalkNetwork, pedestrianPose } from "./pedestrians";
import { streetCrowd } from "./streetCrowd";

test("a busy street draws distant idle walkers, skips reserved people and respects streaming", () => {
  const network = createWalkNetwork();
  const far = { id: "a", kind: "residential", width: 4, points: [900, 0, 910, 0] };
  const busy = { id: "b", kind: "pedestrian", width: 3, points: Array.from({ length: 16 }, (_, i) => [50 + i * 3, 0]).flat() };
  network.setRoads([far, busy]);
  const g = network.graph;
  const people = Array.from({ length: 10 }, (_, i) => ({
    from: g.find(900, 0)!,
    to: g.find(910, 0)!,
    t: 0,
    seed: i,
    health: 100,
    speed: 1,
  }));
  const step = streetCrowd(network, people, (i) => i === 0);
  step(0, 0, 1);
  expect(pedestrianPose(people[0], g).x).toBeGreaterThan(800);
  expect(people.some((p) => pedestrianPose(p, g).x < 100)).toBe(true);
  network.setRoads([far]);
  expect(network.townNodes(0, 0)).toEqual([]);
});
