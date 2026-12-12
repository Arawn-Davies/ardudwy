import * as THREE from "three";

export type FlyInput = { forward: number; right: number; up: number; boost: boolean };

const SPEED = 30; // metres per second
const BOOST = 10;
const LOOK_SENSITIVITY = 0.002; // radians per pixel
const MAX_PITCH = Math.PI / 2 - 0.01;

/** Move `pos` for one frame. Yaw 0 looks north (-Z); positive yaw turns left; positive pitch looks up. */
export function stepFly(
  pos: THREE.Vector3,
  yaw: number,
  pitch: number,
  input: FlyInput,
  dt: number,
): void {
  const d = SPEED * (input.boost ? BOOST : 1) * dt;
  const cp = Math.cos(pitch);
  pos.x += (-Math.sin(yaw) * cp * input.forward + Math.cos(yaw) * input.right) * d;
  pos.y += (Math.sin(pitch) * input.forward + input.up) * d;
  pos.z += (-Math.cos(yaw) * cp * input.forward - Math.sin(yaw) * input.right) * d;
}

/** Lift `pos` so it is at least `clearance` metres above `ground`. */
export function keepAboveGround(pos: THREE.Vector3, ground: number, clearance: number): void {
  if (pos.y < ground + clearance) pos.y = ground + clearance;
}

const EYE_CLEARANCE = 1.7; // metres the camera stays above the floor

/** Click to capture the pointer; mouse looks; W/S/A/D move; Space/C up/down; Shift boosts. */
export function attachFlyControls(
  camera: THREE.PerspectiveCamera,
  dom: HTMLElement,
  startYaw = 0,
  startPitch = -0.15,
  floorAt?: (x: number, z: number) => number,
): { update(dt: number): void } {
  let yaw = startYaw;
  let pitch = startPitch;
  const held = new Set<string>();
  camera.rotation.order = "YXZ";

  dom.addEventListener("click", () => {
    if (document.pointerLockElement !== dom) void dom.requestPointerLock();
  });
  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement !== dom) return;
    yaw -= e.movementX * LOOK_SENSITIVITY;
    pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch - e.movementY * LOOK_SENSITIVITY));
  });
  window.addEventListener("keydown", (e) => held.add(e.code));
  window.addEventListener("keyup", (e) => held.delete(e.code));
  window.addEventListener("blur", () => held.clear());

  const axis = (plus: string, minus: string) => (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);

  return {
    update(dt: number) {
      stepFly(
        camera.position,
        yaw,
        pitch,
        {
          forward: axis("KeyW", "KeyS"),
          right: axis("KeyD", "KeyA"),
          up: axis("Space", "KeyC"),
          boost: held.has("ShiftLeft") || held.has("ShiftRight"),
        },
        dt,
      );
      if (floorAt) {
        const p = camera.position;
        keepAboveGround(p, floorAt(p.x, p.z), EYE_CLEARANCE);
      }
      camera.rotation.set(pitch, yaw, 0);
    },
  };
}
