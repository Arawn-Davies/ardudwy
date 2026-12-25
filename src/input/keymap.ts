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
  | "reload" | "timetable" | "cornerMap" | "jetpack" | "horn"
  | "rudderLeft" | "rudderRight"
  | "digit1" | "digit2" | "digit3" | "digit4" | "digit5" | "digit6" | "digit7" | "digit8" | "digit9" | "digit0"
  | "zoomIn" | "zoomOut" | "wheelUp" | "wheelDown" | "console";

/** A key, by KeyboardEvent.code: a controller button it presses, or a desktop action. */
export type KeyBinding = { code: string; button: number } | { code: string; does: DesktopAction };

const OWN: [string, DesktopAction][] = [
  ["KeyW", "forward"], ["KeyS", "back"], ["KeyA", "left"], ["KeyD", "right"],
  ["ArrowUp", "lookUp"], ["ArrowDown", "lookDown"], ["ArrowLeft", "lookLeft"], ["ArrowRight", "lookRight"],
  ["KeyR", "reload"], ["KeyJ", "timetable"], ["KeyN", "cornerMap"], ["KeyB", "jetpack"], ["KeyH", "horn"],
  ["KeyZ", "rudderLeft"], ["KeyX", "rudderRight"],
  ["Digit1", "digit1"], ["Digit2", "digit2"], ["Digit3", "digit3"], ["Digit4", "digit4"], ["Digit5", "digit5"],
  ["Digit6", "digit6"], ["Digit7", "digit7"], ["Digit8", "digit8"], ["Digit9", "digit9"], ["Digit0", "digit0"],
  ["Equal", "zoomIn"], ["Minus", "zoomOut"],
  ["Backquote", "console"], ["Slash", "console"],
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
    out.keyLookX = lookX; // (the arrows look at their own rates: KEY_TURN, KEY_TILT, as the web game's)
    out.keyLookY = lookY;
  } else if (mode === "pilot") {
    out.throttle = Math.max(pad.throttle ?? 0, on("forward"));
    out.brake = Math.max(pad.brake ?? 0, on("back"));
    out.moveX = clamp(pad.moveX + side); // roll, and steering on the ground
    out.keyLookX = lookX; // (the arrows turn it, and the down arrow lifts the nose, at their own rates: air/types.ts)
    out.keyLookY = lookY;
    out.rudder = clamp((pad.rudder ?? 0) + on("rudderRight") - on("rudderLeft"));
  } else {
    out.moveX = clamp(pad.moveX + side);
    out.moveY = clamp(pad.moveY - ahead);
    out.keyLookX = lookX;
    out.keyLookY = lookY;
    if (mode === "walk") {
      out.throttle = Math.max(pad.throttle ?? 0, on("fire"));
      out.brake = Math.max(pad.brake ?? 0, on("aim"));
    }
  }
  // flying free on the keyboard: Space up, Shift down, C faster (Shift is L3's key, C is B's; on a controller
  // B sinks and L3 is faster, as they were)
  if (mode === "fly" && pad.keyboard) {
    out.sink = pad.run;
    out.run = pad.sink ?? false;
  }
  if (pressed.has("timetable")) out.down = true;
  if (pressed.has("reload")) out.reload = true;
  if (pressed.has("jetpack")) out.jetpack = true;
  if (pressed.has("horn")) out.horn = true;
  for (let n = 1; n <= 9; n++) if (pressed.has(`digit${n}`)) out.digit = n;
  if (pressed.has("digit0")) out.digit = 10;
  if (pressed.has("console")) out.console = true;
  if (pressed.has("wheelUp")) out.scroll = 1;
  if (pressed.has("wheelDown")) out.scroll = -1;
  return out;
}

/**
 * A number key as a choice on screen (a conversation's replies, the bar's drinks, the garage's offer): 1
 * the first, 0 the tenth; undefined if it isn't one of the `count` there. As the web game's number keys.
 */
export function digitChoice(digit: number | undefined, count: number): number | undefined {
  return digit !== undefined && digit >= 1 && digit <= count ? digit - 1 : undefined;
}
