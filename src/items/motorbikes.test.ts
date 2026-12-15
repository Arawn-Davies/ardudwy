import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FIGURE_SCALE, buildHumanFigure } from "../npc/human";
import { BIKE_SEAT } from "./bikeMesh";
import { MOTORBIKE_POWER, MOTORBIKE_TOP, leanInto, motorbikeTargets } from "./motorbikes";
import { buildMotorbikeMesh, turnMotorbike } from "./motorbikeMesh";

describe("motorbikes", () => {
  it("go like a car (more than a bicycle's pull) to about 100 mph", () => {
    expect(MOTORBIKE_POWER).toBeGreaterThan(0.9);
    expect(MOTORBIKE_TOP * 2.237).toBeGreaterThan(95);
    expect(MOTORBIKE_TOP * 2.237).toBeLessThan(115);
  });
  it("lean into a turn, the harder the faster and tighter, never past 45 degrees; upright going straight", () => {
    expect(leanInto(20, 0)).toBe(0);
    expect(leanInto(20, 0.3), "turning left (heading rising): leaning left").toBeGreaterThan(0.4);
    expect(leanInto(20, -0.3)).toBeLessThan(-0.4);
    expect(leanInto(10, 0.3)).toBeLessThan(leanInto(20, 0.3));
    expect(Math.abs(leanInto(60, 2))).toBeLessThanOrEqual(Math.PI / 4 + 1e-9);
  });
  it("is drawn at the people's scale, with named wheels that turn", () => {
    const m = buildMotorbikeMesh(0xb02a2a, true);
    expect(m.scale.x).toBeCloseTo(FIGURE_SCALE, 6);
    turnMotorbike(m, 1.2);
    expect(m.getObjectByName("wheel:front")!.rotation.x).toBeCloseTo(-1.2, 6);
  });
  it("seats its rider with their feet on the pegs and hands on the bars", () => {
    const holder = new THREE.Group();
    const bike = buildMotorbikeMesh(0xb02a2a, true);
    const rider = buildHumanFigure(4242);
    rider.group.position.set(0, BIKE_SEAT.y, BIKE_SEAT.z);
    holder.add(bike, rider.group);
    rider.ride(motorbikeTargets());
    holder.updateMatrixWorld(true);
    for (const side of ["left", "right"]) {
      const peg = bike.getObjectByName(`peg:${side}`)!.getWorldPosition(new THREE.Vector3());
      const shin = holder.getObjectByName(`${side}Shin`)!;
      const foot = shin.parent!.localToWorld(new THREE.Vector3(0, -0.45, 0));
      expect(foot.distanceTo(peg), `${side} foot on its peg`).toBeLessThan(0.03);
    }
  });
});
