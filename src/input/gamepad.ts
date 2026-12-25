/**
 * Controllers, wired or Bluetooth: anything the browser's Gamepad API sees
 * (an Xbox, PlayStation or Switch Pro pad paired with the computer) in the
 * standard layout. The sticks move and look, the triggers are throttle and
 * brake, and each button stands in for a key, so everything the keyboard
 * does a controller does too.
 */

export type Settings = {
  /** Use a controller when one is connected. */
  controller: boolean;
  /** Look speed, mouse and stick alike: 0.25 to 3. */
  sensitivity: number;
  /** Push up to look down. */
  invertY: boolean;
  /** How far a stick must move before it counts, 0 to 0.5. */
  deadzone: number;
  /** How loud everything is, 0 to 1; and the weather, the sea and the wildlife besides. */
  volume: number;
  ambience: number;
  /** Heard while the game's window isn't in front. */
  soundAway: boolean;
};

export const DEFAULT_SETTINGS: Settings = { controller: true, sensitivity: 1, invertY: false, deadzone: 0.15, volume: 0.8, ambience: 1, soundAway: false };

/** Where the settings are kept (the browser's storage; the Switch's card). */
export const SETTINGS_KEY = "ardudwy-settings";

const share = (v: unknown, or: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : or);

export function parseSettings(text: string | null): Settings {
  try {
    const o = JSON.parse(text ?? "") as Partial<Settings>;
    return {
      controller: typeof o.controller === "boolean" ? o.controller : DEFAULT_SETTINGS.controller,
      sensitivity: typeof o.sensitivity === "number" && o.sensitivity >= 0.25 && o.sensitivity <= 3 ? o.sensitivity : DEFAULT_SETTINGS.sensitivity,
      invertY: typeof o.invertY === "boolean" ? o.invertY : DEFAULT_SETTINGS.invertY,
      deadzone: typeof o.deadzone === "number" && o.deadzone >= 0 && o.deadzone <= 0.5 ? o.deadzone : DEFAULT_SETTINGS.deadzone,
      volume: share(o.volume, DEFAULT_SETTINGS.volume),
      ambience: share(o.ambience, DEFAULT_SETTINGS.ambience),
      soundAway: typeof o.soundAway === "boolean" ? o.soundAway : DEFAULT_SETTINGS.soundAway,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** What each button of the standard layout does: a key it stands in for, or an action of its own. */
export const BUTTONS: Record<number, { does: string; key?: string; label: string }> = {
  0: { does: "jump / handbrake / fly up", key: "Space", label: "A" },
  1: { does: "talk / fly down", key: "KeyC", label: "B" },
  2: { does: "take what RB chose / reload (gun in hand)", key: "KeyG", label: "X" },
  3: { does: "use: doors, car, dealer, train", key: "KeyE", label: "Y" },
  4: { does: "weapon wheel (hold)", key: "KeyQ", label: "LB" },
  5: { does: "choose what to take", key: "KeyT", label: "RB" },
  8: { does: "walk or fly", key: "KeyF", label: "View" },
  9: { does: "menu", key: "Escape", label: "Menu" },
  10: { does: "run", key: "ShiftLeft", label: "L3" },
  11: { does: "bring the car", key: "KeyV", label: "R3" },
  12: { does: "large map", key: "KeyM", label: "D-pad up" },
  13: { does: "corner map", key: "KeyN", label: "D-pad down" },
  14: { does: "previous weapon slot", label: "D-pad left" },
  15: { does: "next weapon slot", label: "D-pad right" },
};
/** Seconds after RB chooses something to take that X takes it, even with a gun in hand. */
export const TAKE_WINDOW = 5;
/**
 * What the pad's X does: takes what RB has just chosen (within TAKE_WINDOW seconds), else reloads a gun in
 * hand, else takes what you're holding. Shared by the web game's pad and the Switch.
 */
export function padX(sinceChosen: number, gunInHand: boolean, carrying: boolean): "take" | "reload" | "none" {
  if (carrying && sinceChosen < TAKE_WINDOW) return "take";
  if (gunInHand) return "reload";
  return carrying ? "take" : "none";
}

/** Radians of turn for each pixel the mouse moves (times the look sensitivity): the web game's and the
 * native desktops'. */
export const MOUSE_LOOK = 0.002;
/** Radians a second turning, and looking up and down, with the arrow keys (the web game's and the desktops'). */
export const KEY_TURN = 2.2;
export const KEY_TILT = 1.3;
/** And round a car, bike or boat: quicker, there being further to go. */
export const KEY_ORBIT = 3.2;
export const KEY_ORBIT_TILT = 1.8;

/** The right trigger fires on foot (and accelerates when driving). */
export const FIRE = 7;
export const BRAKE = 6;

const dead = (v: number, dz: number) => {
  const a = Math.abs(v);
  if (a <= dz) return 0;
  return (Math.sign(v) * (a - dz)) / (1 - dz);
};

export type PadState = {
  move: { x: number; y: number };
  look: { x: number; y: number };
  throttle: number;
  brake: number;
  pressed: Set<number>;
};

/** Read a pad in the standard layout: sticks with the deadzone taken off, triggers, and the buttons held. */
export function readPad(gp: { axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }, s: Settings): PadState {
  const a = (i: number) => dead(gp.axes[i] ?? 0, s.deadzone);
  const pressed = new Set<number>();
  gp.buttons.forEach((b, i) => b.pressed && pressed.add(i));
  return {
    move: { x: a(0), y: -a(1) + 0 },
    look: { x: a(2), y: (s.invertY ? -1 : 1) * a(3) },
    throttle: gp.buttons[FIRE]?.value ?? 0,
    brake: gp.buttons[BRAKE]?.value ?? 0,
    pressed,
  };
}

/** Buttons that went down and came up between two reads. */
export function buttonEdges(before: Set<number>, now: Set<number>): { down: number[]; up: number[] } {
  return { down: [...now].filter((b) => !before.has(b)), up: [...before].filter((b) => !now.has(b)) };
}
