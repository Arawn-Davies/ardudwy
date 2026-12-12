import * as THREE from "three";
import { keepAboveGround, stepFly } from "../camera/flyCamera";
import { type Walker, followCamera, stepWalker } from "./walker";

export type Mode = "fly" | "walk";

const LOOK_SENSITIVITY = 0.002; // radians per pixel
const MAX_PITCH = Math.PI / 2 - 0.01;
const EYE_CLEARANCE = 1.7; // metres the flying camera stays above the floor
const FOLLOW_DISTANCE = 5; // metres the camera trails the walker
const CAMERA_CLEARANCE = 0.4; // metres the follow camera stays above the floor

/**
 * Keyboard and mouse control of the view.
 *
 * Click captures the pointer and the mouse looks around. In fly mode W/S/A/D
 * move, Space/C go up and down and Shift is fast. In walk mode W/S/A/D walk,
 * Shift runs and Space jumps, and the camera follows behind the figure. F
 * switches mode: walking starts on the ground beneath the camera, flying
 * starts from where the follow camera is.
 */
export function attachControls(
  camera: THREE.PerspectiveCamera,
  dom: HTMLElement,
  figure: THREE.Object3D,
  start: { yaw: number; pitch: number },
  floorAt: (x: number, z: number) => number,
): { update(dt: number): void; mode(): Mode } {
  let yaw = start.yaw;
  let pitch = start.pitch;
  let mode: Mode = "fly";
  const walker: Walker = { pos: new THREE.Vector3(), vy: 0, grounded: false };
  const held = new Set<string>();
  camera.rotation.order = "YXZ";
  figure.visible = false;

  dom.addEventListener("click", () => {
    if (document.pointerLockElement !== dom) void dom.requestPointerLock();
  });
  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement !== dom) return;
    yaw -= e.movementX * LOOK_SENSITIVITY;
    pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch - e.movementY * LOOK_SENSITIVITY));
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyF" && !e.repeat) {
      mode = mode === "fly" ? "walk" : "fly";
      if (mode === "walk") {
        const p = camera.position;
        walker.pos.set(p.x, Math.max(floorAt(p.x, p.z), Math.min(p.y, floorAt(p.x, p.z) + 3)), p.z);
        walker.vy = 0;
        walker.grounded = false;
      }
      figure.visible = mode === "walk";
    }
    if (e.code === "Space") e.preventDefault();
    held.add(e.code);
  });
  window.addEventListener("keyup", (e) => held.delete(e.code));
  window.addEventListener("blur", () => held.clear());

  const axis = (plus: string, minus: string) => (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);
  const shift = () => held.has("ShiftLeft") || held.has("ShiftRight");

  return {
    mode: () => mode,
    update(dt: number) {
      const p = camera.position;
      if (mode === "fly") {
        stepFly(
          p,
          yaw,
          pitch,
          { forward: axis("KeyW", "KeyS"), right: axis("KeyD", "KeyA"), up: axis("Space", "KeyC"), boost: shift() },
          dt,
        );
        keepAboveGround(p, floorAt(p.x, p.z), EYE_CLEARANCE);
      } else {
        stepWalker(
          walker,
          { forward: axis("KeyW", "KeyS"), right: axis("KeyD", "KeyA"), run: shift(), jump: held.has("Space") },
          yaw,
          dt,
          floorAt,
        );
        figure.position.copy(walker.pos);
        figure.rotation.y = yaw;
        p.copy(followCamera(walker.pos, yaw, pitch, FOLLOW_DISTANCE));
        keepAboveGround(p, floorAt(p.x, p.z), CAMERA_CLEARANCE);
      }
      camera.rotation.set(pitch, yaw, 0);
    },
  };
}
