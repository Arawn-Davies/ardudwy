/** The landmarks the engine can draw (a region's `landmarks` name them), by model. */
import type * as THREE from "three";
import { buildClockTower } from "./clockTower";
import { buildMaidOfHarlech } from "./maidOfHarlech";

export const LANDMARK_MODELS: Record<string, () => THREE.Object3D> = {
  clockTower: buildClockTower,
  maidOfHarlech: buildMaidOfHarlech,
};
