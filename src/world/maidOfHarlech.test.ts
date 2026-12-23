import * as THREE from "three";
import { expect, test } from "vitest";
import { buildMaidOfHarlech } from "./maidOfHarlech";
import { LANDMARK_MODELS } from "./landmarks";
import { gogleddCymru } from "../../regions/gogledd-cymru";

test("the Maid of Harlech: a P-38's twin booms and nacelle, 11.53 m long and 15.85 m across, half sunk in the sand", () => {
  const p = buildMaidOfHarlech();
  const box = new THREE.Box3().setFromObject(p);
  // nose to tail along z, wingtip to wingtip along x (Cadw ME269)
  expect(box.max.z - box.min.z).toBeGreaterThan(11.0);
  expect(box.max.z - box.min.z).toBeLessThan(12.0);
  expect(box.max.x - box.min.x).toBeGreaterThan(15.5);
  expect(box.max.x - box.min.x).toBeLessThan(16.2);
  // buried: part of it below the sand (y 0), and only a low shape showing above
  expect(box.min.y).toBeLessThan(0);
  expect(box.max.y).toBeGreaterThan(0.3);
  expect(box.max.y).toBeLessThan(1.6);
  for (const n of ["nacelle", "boom:left", "boom:right", "engine:left", "engine:right", "wing", "tailplane"]) {
    expect(p.getObjectByName(`maidOfHarlech:${n}`), n).toBeDefined();
  }
});

test("the Maid of Harlech lies in Gogledd Cymru where Cadw schedules her (NGR SH 55998 32744)", () => {
  expect(LANDMARK_MODELS.maidOfHarlech).toBe(buildMaidOfHarlech);
  const l = gogleddCymru.landmarks?.find((m) => m.model === "maidOfHarlech");
  // (the region's origin is E 258100 N 331250: x east, z south)
  expect(l).toMatchObject({ x: 255998 - 258100, z: 331250 - 332744 });
});
