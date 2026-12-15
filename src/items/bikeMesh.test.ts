import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildHumanFigure, FIGURE_SCALE } from "../npc/human";
import { BIKE_SEAT, CRANK, buildBikeMesh, crankAfter, riderTargets, turnBike } from "./bikeMesh";

/** A ridden bike and its rider, as the games put them in the car's place. */
function riding() {
  const holder = new THREE.Group();
  const bike = buildBikeMesh(0x2a6fb0, true);
  const rider = buildHumanFigure(4242);
  rider.group.position.set(0, BIKE_SEAT.y, BIKE_SEAT.z);
  holder.add(bike, rider.group);
  return { holder, bike, rider };
}

const at = (o: THREE.Object3D, local = new THREE.Vector3()) => {
  o.updateWorldMatrix(true, false);
  return o.localToWorld(local.clone());
};

describe("cycling: the rider's feet on the pedals, the cranks turning", () => {
  it("is drawn at the people's own scale (a bike for them, not one twice their size)", () => {
    expect(buildBikeMesh().scale.x).toBeCloseTo(FIGURE_SCALE, 6);
  });
  it("keeps each foot on its pedal all the way round, the two pedals a half turn apart", () => {
    const { holder, bike, rider } = riding();
    for (let k = 0; k < 16; k++) {
      const crank = (k / 16) * Math.PI * 2;
      turnBike(bike, crank, 0);
      rider.ride(riderTargets(crank));
      holder.updateMatrixWorld(true);
      for (const side of ["left", "right"]) {
        const pedal = at(bike.getObjectByName(`pedal:${side}`)!);
        const shin = holder.getObjectByName(`${side}Shin`)!;
        const foot = at(shin.parent!, new THREE.Vector3(0, -0.45, 0));
        expect(foot.distanceTo(pedal), `${side} foot at crank ${crank.toFixed(2)}`).toBeLessThan(0.03);
      }
      const l = at(bike.getObjectByName("pedal:left")!), r = at(bike.getObjectByName("pedal:right")!);
      expect(Math.hypot(l.y - r.y, l.z - r.z)).toBeCloseTo(2 * CRANK * FIGURE_SCALE, 3);
    }
  });
  it("leans the rider forward with their hands on the bars", () => {
    const { holder, bike, rider } = riding();
    rider.ride(riderTargets(0));
    holder.updateMatrixWorld(true);
    const bars = at(bike.getObjectByName("bars")!);
    for (const side of ["left", "right"]) {
      const arm = holder.getObjectByName(`${side}Arm`)!;
      const hand = at(arm.parent!, new THREE.Vector3(0, -0.64, 0));
      expect(Math.abs(hand.y - bars.y), `${side} hand at the bars' height`).toBeLessThan(0.05);
      expect(Math.abs(hand.z - bars.z), `${side} hand at the bars`).toBeLessThan(0.05);
    }
  });
  it("gets back on its feet walking: knees straight, upright", () => {
    const { rider, holder } = riding();
    rider.ride(riderTargets(1));
    rider.animate(0);
    holder.updateMatrixWorld(true);
    expect(holder.getObjectByName("leftShin")!.parent!.rotation.x).toBe(0);
    expect(holder.getObjectByName("head")!.parent!.position.y).toBeCloseTo(1.52, 6);
  });
  it("turns the cranks with the distance ridden: a wheel's turn is 1/2.6 of the cranks'", () => {
    const wheel = 0.34 * FIGURE_SCALE;
    expect(crankAfter(0, 2 * Math.PI * wheel)).toBeCloseTo((2 * Math.PI) / 2.6, 6);
  });
});
