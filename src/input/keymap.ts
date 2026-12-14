/**
 * The keyboard and mouse on the native desktop builds, as the web game has them (docs/controls.md). One
 * table: each controller button's key (gamepad.ts's BUTTONS) presses that button, so the keyboard is the
 * controller's keys, as it is on the web; the keys no button has are the desktop's own actions, which
 * applyKeys turns into the controller's input for what you're doing (W walks on foot, accelerates in a
 * car, opens the throttle in an aircraft). The native shell reads the table from the logic bundle and
 * reports which keys are down; it knows nothing of what they do.
 */
import type { PadInput } from "../shared/port";
import { BUTTONS } from "./gamepad";

export type DesktopAction =
  | "forward" | "back" | "left" | "right"
  | "lookUp" | "lookDown" | "lookLeft" | "lookRight"
  | "fire" | "aim"
  | "reload" | "timetable" | "cornerMap"
  | "rudderLeft" | "rudderRight"
  | "slot1" | "slot2" | "slot3" | "slot4" | "slot5"
  | "zoomIn" | "zoomOut";

/** A key, by KeyboardEvent.code: a controller button it presses, or a desktop action. */
export type KeyBinding = { code: string; button: number } | { code: string; does: DesktopAction };

const OWN: [string, DesktopAction][] = [
  ["KeyW", "forward"], ["KeyS", "back"], ["KeyA", "left"], ["KeyD", "right"],
  ["ArrowUp", "lookUp"], ["ArrowDown", "lookDown"], ["ArrowLeft", "lookLeft"], ["ArrowRight", "lookRight"],
  ["KeyR", "reload"], ["KeyJ", "timetable"], ["KeyN", "cornerMap"],
  ["KeyZ", "rudderLeft"], ["KeyX", "rudderRight"],
  ["Digit1", "slot1"], ["Digit2", "slot2"], ["Digit3", "slot3"], ["Digit4", "slot4"], ["Digit5", "slot5"],
  ["Equal", "zoomIn"], ["Minus", "zoomOut"],
];

export const KEYMAP: KeyBinding[] = [
  // (D-pad down's N is left to the desktop's own corner-map key: on the ports D-pad down is the timetable)
  ...Object.entries(BUTTONS)
    .filter(([i, b]) => b.key && Number(i) !== 13)
    .map(([i, b]) => ({ code: b.key!, button: Number(i) })),
  ...OWN.map(([code, does]) => ({ code, does })),
];

/** The mouse's buttons, as desktop actions: the left fires, the right aims (on foot). */
export const MOUSE: Record<"left" | "right", DesktopAction> = { left: "fire", right: "aim" };

/** The keymap as JSON, for the native shell (it maps its keys' names to these codes). */
export const keymapJson = () => JSON.stringify(KEYMAP);

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * The controller's input with the desktop's keys added, for what you're doing (`mode`): `held` the actions
 * held down now, `pressed` those that went down this frame.
 */
export function applyKeys(pad: PadInput, held: Set<string>, pressed: Set<string>, mode: "walk" | "fly" | "drive" | "pilot"): PadInput {
  const on = (a: DesktopAction) => (held.has(a) ? 1 : 0);
  const out: PadInput = { ...pad };
  const ahead = on("forward") - on("back"), side = on("right") - on("left");
  const lookX = on("lookRight") - on("lookLeft"), lookY = on("lookDown") - on("lookUp");
  if (mode === "drive") {
    out.throttle = Math.max(pad.throttle ?? 0, on("forward"));
    out.brake = Math.max(pad.brake ?? 0, on("back"));
    out.moveX = clamp(pad.moveX + side);
    out.lookX = clamp(pad.lookX + lookX);
    out.lookY = clamp(pad.lookY + lookY);
  } else if (mode === "pilot") {
    out.throttle = Math.max(pad.throttle ?? 0, on("forward"));
    out.brake = Math.max(pad.brake ?? 0, on("back"));
    out.moveX = clamp(pad.moveX + side); // roll, and steering on the ground
    out.moveY = clamp(pad.moveY + lookY); // pitch: the down arrow lifts the nose (the stick pulled back)
    out.rudder = clamp((pad.rudder ?? 0) + on("rudderRight") - on("rudderLeft"));
  } else {
    out.moveX = clamp(pad.moveX + side);
    out.moveY = clamp(pad.moveY - ahead);
    out.lookX = clamp(pad.lookX + lookX);
    out.lookY = clamp(pad.lookY + lookY);
    if (mode === "walk") {
      out.throttle = Math.max(pad.throttle ?? 0, on("fire"));
      out.brake = Math.max(pad.brake ?? 0, on("aim"));
    }
  }
  if (pressed.has("timetable")) out.down = true;
  if (pressed.has("reload")) out.reload = true;
  for (let n = 1; n <= 5; n++) if (pressed.has(`slot${n}`)) out.slot = n;
  return out;
}
