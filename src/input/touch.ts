/**
 * Touch controls for phones and tablets (Safari on iOS, Chrome on Android): a controller drawn on the
 * screen. A stick bottom left moves (pushed right out, you run); dragging anywhere on the right half looks
 * about; buttons on the right are the controller's (A jump, B talk, X take, Y use, the triggers fire and
 * aim, or drive), and a row along the top has the menu, the map, walk or fly, and your car. It presents
 * itself as a controller in the standard layout, so everything a controller does, it does: the game reads
 * it through the same path.
 */

/**
 * A phone or tablet: a touch screen that's the main pointer, or a phone's own browser; or asked for with
 * ?touch=1. (Not "no fine pointer anywhere": Chrome on many Android phones reports one, and its controls never
 * showed. A touchscreen laptop's main pointer is its trackpad: fine, so it's left out.)
 */
export function wantsTouch(): boolean {
  if (typeof window === "undefined") return false;
  if (/[?&]touch=1/.test(window.location.search)) return true;
  if ((navigator.maxTouchPoints ?? 0) === 0) return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  // (Chrome's desktop-site mode on a phone hides it as Linux, but still says Android)
  return coarse || /Android|iPhone|iPad|iPod|Mobile/.test(navigator.userAgent ?? "");
}

type Button = { pressed: boolean; value: number };

/** The buttons, by the standard layout's numbers. */
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

export function createTouchPad() {
  const buttons: Button[] = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  const axes = [0, 0, 0, 0];
  let lookX = 0, lookY = 0; // pixels dragged since last read
  // a phone's screen is small: the corner map and the clock go top left (smaller), the readout goes, and
  // the right is left to the buttons and the bottom left to the stick
  const style = document.createElement("style");
  style.textContent = `
    body.touch #hud-stats { display: none !important; }
    body.touch #minimap { top: 8px !important; left: 8px !important; right: auto !important; width: 112px !important; height: 112px !important; }
    body.touch #hud-clock { top: 124px !important; left: 8px !important; right: auto !important; width: 112px !important; font-size: 10px !important; }
    body.touch #hud-combat { font-size: 10px !important; padding: 3px 6px !important; max-width: calc(100vw - 16px); box-sizing: border-box; white-space: nowrap; overflow: hidden; }
    @media (orientation: portrait) {
      body.touch #minimap { top: 84px !important; }
      body.touch #hud-clock { top: 200px !important; }
    }
  `;
  document.head.appendChild(style);
  document.body.classList.add("touch");
  const root = document.createElement("div");
  root.id = "touch";
  root.style.cssText = "position:fixed;inset:0;z-index:12;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;";
  document.body.appendChild(root);

  // the look area: the right half of the screen, under the buttons
  const look = document.createElement("div");
  look.style.cssText = "position:absolute;left:40%;top:0;right:0;bottom:0;pointer-events:auto;touch-action:none;";
  root.appendChild(look);
  const lookTouches = new Map<number, { x: number; y: number }>();
  look.addEventListener("touchstart", (e) => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
  }, { passive: false });
  look.addEventListener("touchmove", (e) => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      const was = lookTouches.get(t.identifier);
      if (!was) continue;
      lookX += t.clientX - was.x;
      lookY += t.clientY - was.y;
      lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
  }, { passive: false });
  const endLook = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) lookTouches.delete(t.identifier);
  };
  look.addEventListener("touchend", endLook);
  look.addEventListener("touchcancel", endLook);

  // the stick: wherever your thumb lands in the bottom-left, it centres there
  const stickZone = document.createElement("div");
  stickZone.style.cssText = "position:absolute;left:0;bottom:0;width:40%;height:60%;pointer-events:auto;touch-action:none;";
  root.appendChild(stickZone);
  const R = 60; // px: full deflection
  const base = document.createElement("div");
  base.style.cssText = `position:absolute;width:${2 * R}px;height:${2 * R}px;margin:-${R}px 0 0 -${R}px;border-radius:50%;border:2px solid rgba(255,255,255,.45);background:rgba(0,0,0,.18);left:90px;top:calc(100% - 110px);`;
  const knob = document.createElement("div");
  knob.style.cssText = "position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(255,255,255,.55);left:50%;top:50%;";
  base.appendChild(knob);
  stickZone.appendChild(base);
  let stickId: number | undefined;
  let cx = 0, cy = 0, stickZoom = 1;
  const setStick = (dx: number, dy: number) => {
    const d = Math.hypot(dx, dy);
    const k = d > R ? R / d : 1;
    axes[0] = (dx * k) / R;
    axes[1] = (dy * k) / R;
    knob.style.left = `${50 + (dx * k * 50) / R}%`;
    knob.style.top = `${50 + (dy * k * 50) / R}%`;
    // pushed right out: you run (L3 held)
    buttons[B.L3].pressed = d > R * 1.15;
  };
  stickZone.addEventListener("touchstart", (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    if (stickId !== undefined || !t) return;
    stickId = t.identifier;
    const box = stickZone.getBoundingClientRect();
    stickZoom = box.width / stickZone.offsetWidth || 1;
    cx = t.clientX;
    cy = t.clientY;
    base.style.left = `${(cx - box.left) / stickZoom}px`;
    base.style.top = `${(cy - box.top) / stickZoom}px`;
    setStick(0, 0);
  }, { passive: false });
  stickZone.addEventListener("touchmove", (e) => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) if (t.identifier === stickId) setStick((t.clientX - cx) / stickZoom, (t.clientY - cy) / stickZoom);
  }, { passive: false });
  const endStick = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches))
      if (t.identifier === stickId) {
        stickId = undefined;
        setStick(0, 0);
      }
  };
  stickZone.addEventListener("touchend", endStick);
  stickZone.addEventListener("touchcancel", endStick);

  // a button: held while touched
  const button = (label: string, index: number, css: string, parent: HTMLElement = root) => {
    const el = document.createElement("div");
    el.textContent = label;
    el.style.cssText =
      "position:absolute;display:flex;align-items:center;justify-content:center;border-radius:50%;pointer-events:auto;touch-action:none;" +
      "background:rgba(0,0,0,.35);border:2px solid rgba(255,255,255,.5);color:#fff;font:bold 14px ui-monospace,Menlo,monospace;" +
      css;
    const idle = el.style.background; // (its own colour: Fire's red came back grey after the first press)
    const set = (on: boolean) => {
      buttons[index].pressed = on;
      buttons[index].value = on ? 1 : 0;
      el.style.background = on ? "rgba(255,255,255,.4)" : idle;
    };
    el.addEventListener("touchstart", (e) => {
      e.preventDefault();
      set(true);
    }, { passive: false });
    el.addEventListener("touchend", (e) => {
      e.preventDefault();
      set(false);
    }, { passive: false });
    el.addEventListener("touchcancel", () => set(false));
    parent.appendChild(el);
    return el;
  };
  // the face buttons and triggers, bottom right, where your right thumb is
  const big = "width:62px;height:62px;";
  const small = "width:48px;height:48px;font-size:12px;";
  button("A", B.A, `${big}right:96px;bottom:24px;`);
  button("B", B.B, `${big}right:24px;bottom:96px;`);
  const gearBtn = button("X", B.X, `${big}right:168px;bottom:96px;`);
  button("Y", B.Y, `${big}right:96px;bottom:168px;`);
  const fireBtn = button("Fire", B.RT, "width:74px;height:74px;right:24px;bottom:200px;background:rgba(160,30,30,.45);");
  const aimBtn = button("Aim", B.LT, `${small}right:110px;bottom:252px;`);
  button("RB", B.RB, `${small}right:24px;bottom:290px;`);
  button("Wheel", B.LB, `${small}right:190px;bottom:200px;`);
  button("◀", B.LEFT, `${small}right:190px;bottom:24px;`);
  button("▶", B.RIGHT, `${small}right:24px;bottom:24px;`);
  // along the top, under the health bar: the menu, the map, walk or fly, your car; above the large map (so
  // Map closes it again), under the menu
  const topRow = document.createElement("div");
  topRow.style.cssText = "position:fixed;inset:0;z-index:25;pointer-events:none;";
  document.body.appendChild(topRow);
  const top = "width:46px;height:44px;font-size:11px;border-radius:10px;top:34px;";
  const menuBtn = button("☰", B.MENU, `${top}left:50%;margin-left:-112px;`, topRow);
  button("Map", B.UP, `${top}left:50%;margin-left:-54px;`, topRow);
  const flyBtn = button("Fly", B.VIEW, `${top}left:50%;margin-left:4px;`, topRow);
  const carBtn = button("Car", B.R3, `${top}left:50%;margin-left:62px;`, topRow);

  let mapUp = false;
  let shownFor = "";
  return {
    /**
     * What the triggers do now, on their labels: fire and aim on foot, the accelerator and the brake in a
     * car or on a bike, the throttle up and down in an aircraft (nothing said so: in a car you couldn't
     * find how to go).
     */
    setMode(mode: "walk" | "fly" | "drive" | "pilot") {
      if (mode === shownFor) return;
      shownFor = mode;
      const [fire, aim] = mode === "drive" ? ["Gas", "Brake"] : mode === "pilot" ? ["Thr +", "Thr −"] : ["Fire", "Aim"];
      gearBtn.textContent = mode === "pilot" ? "Gear" : "X";
      fireBtn.textContent = fire;
      aimBtn.textContent = aim;
    },
    /** The screen controller, as navigator.getGamepads() would give one. */
    pad: () => ({ id: "touch", connected: true, axes, buttons, mapping: "standard" as const }),
    /** Pixels dragged to look since last asked (x right, y down). */
    takeLook(): [number, number] {
      const out: [number, number] = [lookX, lookY];
      lookX = lookY = 0;
      return out;
    },
    show(on: boolean) {
      root.style.display = on ? "block" : "none";
      topRow.style.display = on ? "block" : "none";
    },
    /** The large map's up: only Map (to close it) stays; the rest sat over the map and its key, and the
     * face buttons beside it still took touches (A recentred the map). */
    mapMode(on: boolean) {
      if (on === mapUp) return; // (only as it opens or closes: the press on Map that closes it must stand)
      mapUp = on;
      root.style.visibility = on ? "hidden" : "";
      for (const el of [menuBtn, flyBtn, carBtn]) el.style.visibility = on ? "hidden" : "";
      if (on) for (const [i, b] of buttons.entries()) if (i !== B.UP) (b.pressed = false), (b.value = 0);
      axes.fill(0);
    },
  };
}
