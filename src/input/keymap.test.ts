import CONTROLS from "../../docs/controls.md?raw";
import { expect, test } from "vitest";
import { BUTTONS } from "./gamepad";
import { KEYMAP, applyKeys } from "./keymap";

/** Every key the controls doc's keyboard columns name, as KeyboardEvent codes. */
function docKeys(): Set<string> {
  const doc = CONTROLS.split("\n");
  const out = new Set<string>();
  let keyCol = -1;
  for (const line of doc) {
    if (!line.startsWith("|")) {
      keyCol = -1;
      continue;
    }
    const cells = line.split("|").map((c: string) => c.trim());
    const k = cells.findIndex((c: string) => /^Keyboard/.test(c));
    if (k >= 0) {
      keyCol = k;
      continue;
    }
    if (keyCol < 0 || /^-+$/.test(cells[1] ?? "")) continue;
    const cell = cells[keyCol] ?? "";
    for (const m of cell.matchAll(/\b([A-Z])\b/g)) out.add(`Key${m[1]}`);
    if (/1 to 5/.test(cell)) for (let n = 1; n <= 5; n++) out.add(`Digit${n}`);
    if (/Space/.test(cell)) out.add("Space");
    if (/Shift/.test(cell)) out.add("ShiftLeft");
    if (/Esc/.test(cell)) out.add("Escape");
    if (/↑|arrow/.test(cell)) out.add("ArrowUp");
    if (/↓|arrow/.test(cell)) out.add("ArrowDown");
    if (/arrow/.test(cell)) out.add("ArrowLeft").add("ArrowRight");
    if (/\+ \/ -/.test(cell)) out.add("Equal").add("Minus");
  }
  return out;
}

test("every key docs/controls.md names is in the keymap", () => {
  const mapped = new Set(KEYMAP.map((k) => k.code));
  const missing = [...docKeys()].filter((c) => !mapped.has(c));
  expect(missing).toEqual([]);
  expect(docKeys().size).toBeGreaterThan(20);
});

test("no key does two things", () => {
  expect(new Set(KEYMAP.map((k) => k.code)).size).toBe(KEYMAP.length);
});

test("each button's key presses that button (the keyboard is the controller's keys, as on the web)", () => {
  for (const [i, b] of Object.entries(BUTTONS)) {
    if (!b.key || Number(i) === 13) continue; // (N: the corner map on the web; the ports' D-pad down is the timetable)
    expect(KEYMAP.find((k) => k.code === b.key)).toEqual({ code: b.key, button: Number(i) });
  }
});

const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };
const held = (...a: string[]) => new Set(a);

test("on foot: W A S D walk, the arrows look, the mouse buttons fire and aim", () => {
  const p = applyKeys(still, held("forward", "right", "lookLeft", "fire", "aim"), held(), "walk");
  expect(p.moveY).toBe(-1); // (the stick's up)
  expect(p.moveX).toBe(1);
  expect(p.keyLookX).toBe(-1);
  expect(p.throttle).toBe(1);
  expect(p.brake).toBe(1);
});

test("driving: W and S are the accelerator and the brake, A and D steer; the mouse buttons do nothing", () => {
  const p = applyKeys(still, held("forward", "left", "fire"), held(), "drive");
  expect(p.throttle).toBe(1);
  expect(p.moveY).toBe(0);
  expect(p.moveX).toBe(-1);
  expect(applyKeys(still, held("back"), held(), "drive").brake).toBe(1);
  expect(applyKeys(still, held("aim"), held(), "drive").brake ?? 0).toBe(0);
});

test("flying an aircraft: W and S the throttle, A and D roll, the arrows lift the nose (down) and turn it, Z and X the rudder", () => {
  const p = applyKeys(still, held("forward", "right", "lookDown", "lookLeft", "rudderLeft"), held(), "pilot");
  expect(p.throttle).toBe(1);
  expect(p.moveX).toBe(1);
  expect([p.keyLookX, p.keyLookY]).toEqual([-1, 1]); // (at the arrows' own rates, quicker than the stick's: air/flight.ts)
  expect(p.moveY).toBe(0);
  expect(p.rudder).toBe(-1);
  expect(applyKeys(still, held("back"), held(), "pilot").brake).toBe(1);
});

test("pressed this frame: J the timetable, R reload, a number key", () => {
  const p = applyKeys(still, held(), held("timetable", "reload", "digit3"), "walk");
  expect(p.down).toBe(true);
  expect(p.reload).toBe(true);
  expect(p.digit).toBe(3);
});

test("a controller's input stands: the keys add to it", () => {
  const pad = { ...still, moveX: 0.5, throttle: 0.4 };
  const p = applyKeys(pad, held(), held(), "drive");
  expect(p.moveX).toBe(0.5);
  expect(p.throttle).toBe(0.4);
  expect(applyKeys({ ...still, moveX: 0.6 }, held("right"), held(), "walk").moveX).toBe(1); // (clamped)
});

test("the number keys 1 to 9 and 0 are digits (0 the tenth), for choices, or a weapon slot", async () => {
  const { KEYMAP: km } = await import("./keymap");
  for (const d of ["Digit6", "Digit9", "Digit0"]) expect(km.some((k) => k.code === d)).toBe(true);
  expect(applyKeys(still, held(), held("digit7"), "walk").digit).toBe(7);
  expect(applyKeys(still, held(), held("digit0"), "walk").digit).toBe(10);
});

test("a digit picks a choice when one's on screen (1 the first), else nothing", async () => {
  const { digitChoice } = await import("./keymap");
  expect(digitChoice(2, 4)).toBe(1);
  expect(digitChoice(5, 4)).toBeUndefined(); // (only four replies)
  expect(digitChoice(10, 11)).toBe(9); // (0: the tenth drink)
  expect(digitChoice(undefined, 4)).toBeUndefined();
});

test("the mouse wheel scrolls (for the weapon wheel's slot)", () => {
  expect(applyKeys(still, held(), held("wheelUp"), "walk").scroll).toBe(1);
  expect(applyKeys(still, held(), held("wheelDown"), "walk").scroll).toBe(-1);
});

test("the backquote and / keys open the command console, as on the web", () => {
  for (const code of ["Backquote", "Slash"]) expect(KEYMAP.find((k) => k.code === code)).toEqual({ code, does: "console" });
  expect(applyKeys(still, held(), held("console"), "walk").console).toBe(true);
});

test("on foot and driving, the arrows look at the web game's own rates (not the stick's), as keyLook", () => {
  const p = applyKeys(still, held("lookLeft", "lookUp"), held(), "walk");
  expect(p.lookX).toBe(0);
  expect(p.keyLookX).toBe(-1);
  expect(p.keyLookY).toBe(-1);
  expect(applyKeys(still, held("lookRight"), held(), "drive").keyLookX).toBe(1);
});

/** Each key docs/controls.md lists, with what it does on the desktop: a controller button, or the pad it makes. */
const DOCUMENTED: [string, string, (p: ReturnType<typeof applyKeys>) => unknown, unknown][] = [
  ["walk", "forward", (p) => p.moveY, -1],
  ["walk", "back", (p) => p.moveY, 1],
  ["walk", "left", (p) => p.moveX, -1],
  ["walk", "right", (p) => p.moveX, 1],
  ["walk", "fire", (p) => p.throttle, 1],
  ["walk", "aim", (p) => p.brake, 1],
  ["drive", "forward", (p) => p.throttle, 1],
  ["drive", "back", (p) => p.brake, 1],
  ["drive", "left", (p) => p.moveX, -1],
  ["pilot", "forward", (p) => p.throttle, 1],
  ["pilot", "back", (p) => p.brake, 1],
  ["pilot", "lookDown", (p) => p.keyLookY, 1],
  ["pilot", "lookUp", (p) => p.keyLookY, -1],
  ["pilot", "lookLeft", (p) => p.keyLookX, -1],
  ["pilot", "lookRight", (p) => p.keyLookX, 1],
  ["pilot", "right", (p) => p.moveX, 1],
  ["pilot", "rudderLeft", (p) => p.rudder, -1],
  ["pilot", "rudderRight", (p) => p.rudder, 1],
];

test("every documented held key does what the controls doc says, in each mode", () => {
  for (const [mode, action, read, want] of DOCUMENTED) expect([mode, action, read(applyKeys(still, held(action), held(), mode as "walk"))]).toEqual([mode, action, want]);
});

test("the documented button keys press their controller buttons (Space A, C B, G X, E Y, Q LB, T RB, Shift L3, V R3, Esc Menu, M map)", () => {
  const want: Record<string, number> = { Space: 0, KeyC: 1, KeyG: 2, KeyE: 3, KeyQ: 4, KeyT: 5, ShiftLeft: 10, KeyV: 11, Escape: 9, KeyM: 12, KeyF: 8 };
  for (const [code, button] of Object.entries(want)) expect(KEYMAP.find((k) => k.code === code)).toEqual({ code, button });
});

test("flying free on the keyboard: Space up, Shift down, C faster (a controller's A, B and L3 as they were)", () => {
  const pad = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };
  const none = new Set<string>();
  const shift = applyKeys({ ...pad, run: true, keyboard: true }, none, none, "fly");
  expect([shift.sink, shift.run]).toEqual([true, false]);
  const c = applyKeys({ ...pad, sink: true, keyboard: true }, none, none, "fly");
  expect([c.sink, c.run]).toEqual([false, true]);
  const both = applyKeys({ ...pad, sink: true, run: true, keyboard: true }, none, none, "fly");
  expect([both.sink, both.run]).toEqual([true, true]);
  const stick = applyKeys({ ...pad, run: true, keyboard: false }, none, none, "fly");
  expect([stick.sink ?? false, stick.run], "(on a controller, L3 is still faster)").toEqual([false, true]);
  const walking = applyKeys({ ...pad, run: true, keyboard: true }, none, none, "walk");
  expect(walking.run, "(on foot Shift still runs)").toBe(true);
});

test("H sounds the horn", () => {
  const idle = { moveX: 0, moveY: 0, lookX: 0, lookY: 0 } as Parameters<typeof applyKeys>[0];
  expect(KEYMAP).toContainEqual({ code: "KeyH", does: "horn" });
  expect(applyKeys(idle, new Set(), new Set(["horn"]), "drive").horn).toBe(true);
  expect(applyKeys(idle, new Set(["horn"]), new Set(), "drive").horn).toBeFalsy();
});
