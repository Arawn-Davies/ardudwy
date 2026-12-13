import { BUTTONS, FIRE, BRAKE, type Settings } from "../input/gamepad";

/**
 * The pause menu: Resume, Settings (controller, look speed, invert look,
 * stick deadzone), the controls for keyboard and controller, and About.
 * Escape or the controller's Menu button opens and closes it; the D-pad
 * moves between items, left and right change a setting, A chooses.
 */

const KEYBOARD: [string, string][] = [
  ["W A S D", "move / drive"],
  ["Mouse", "look"],
  ["Click", "punch or shoot"],
  ["Shift", "run / fly fast"],
  ["Space", "jump / handbrake / fly up"],
  ["E", "use: doors, car, dealer, train"],
  ["C", "talk / order at the bar / fly down"],
  ["F", "walk or fly"],
  ["V", "bring the car"],
  ["Q (hold)", "weapon wheel"],
  ["1-5", "weapon slots"],
  ["T / G", "choose / take what you're holding"],
  ["R", "reload"],
  ["M / N", "large map / corner map"],
  ["Esc", "this menu"],
];

export function createMenu(opts: {
  settings: Settings;
  onChange: (s: Settings) => void;
  controllerName: () => string | undefined;
  about: string;
}) {
  const s = opts.settings;
  const root = document.createElement("div");
  root.style.cssText =
    "position:fixed;inset:0;display:none;align-items:center;justify-content:center;z-index:40;" +
    "background:rgba(6,10,8,.72);font:14px ui-monospace,Menlo,monospace;color:#f2f2f2;";
  const panel = document.createElement("div");
  panel.style.cssText = "background:#141a16;border:1px solid #3d4a40;border-radius:8px;padding:20px 24px;width:min(680px,92vw);max-height:88vh;overflow:auto;box-shadow:0 0 30px #000;";
  root.appendChild(panel);
  document.body.appendChild(root);

  const focusable: HTMLElement[] = [];
  let focus = 0;
  const heading = (text: string) => {
    const h = document.createElement("div");
    h.textContent = text;
    h.style.cssText = "font-weight:bold;margin:16px 0 8px;color:#e8c66a;";
    panel.appendChild(h);
  };
  const button = (text: () => string, act: () => void) => {
    const b = document.createElement("button");
    b.style.cssText = "display:block;width:100%;text-align:left;margin:4px 0;padding:8px 10px;background:#222b25;color:#f2f2f2;border:1px solid #3d4a40;border-radius:4px;font:inherit;cursor:pointer;";
    const paint = () => (b.textContent = text());
    paint();
    b.addEventListener("click", () => {
      act();
      paint();
    });
    panel.appendChild(b);
    focusable.push(b);
    return paint;
  };
  const slider = (label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void) => {
    const row = document.createElement("label");
    row.style.cssText = "display:flex;align-items:center;gap:12px;margin:6px 0;padding:6px 10px;border:1px solid transparent;border-radius:4px;";
    const name = document.createElement("span");
    name.style.cssText = "width:190px;";
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(get());
    input.style.cssText = "flex:1;";
    const paint = () => (name.textContent = `${label}: ${get().toFixed(2)}`);
    paint();
    input.addEventListener("input", () => {
      set(Number(input.value));
      paint();
    });
    row.append(name, input);
    panel.appendChild(row);
    focusable.push(input);
  };
  const changed = () => opts.onChange({ ...s });

  const title = document.createElement("div");
  title.textContent = "Ardudwy · Paused";
  title.style.cssText = "font-size:20px;font-weight:bold;";
  panel.appendChild(title);
  let close = () => {};
  button(() => "Resume", () => close());

  heading("Settings");
  button(() => `Controller: ${s.controller ? "on" : "off"}`, () => {
    s.controller = !s.controller;
    changed();
  });
  const status = document.createElement("div");
  status.style.cssText = "margin:2px 10px 8px;color:#a9b4ad;";
  panel.appendChild(status);
  slider("Look sensitivity", 0.25, 3, 0.05, () => s.sensitivity, (v) => {
    s.sensitivity = v;
    changed();
  });
  button(() => `Invert look up/down: ${s.invertY ? "on" : "off"}`, () => {
    s.invertY = !s.invertY;
    changed();
  });
  slider("Stick deadzone", 0, 0.5, 0.01, () => s.deadzone, (v) => {
    s.deadzone = v;
    changed();
  });

  button(() => `Graphics: ${s.graphics} (${s.graphics === "high" ? "surface detail, glow, sky light" : "plain, for slower machines"}; after a reload)`, () => {
    s.graphics = s.graphics === "high" ? "low" : "high";
    changed();
  });

  heading("Controls");
  const table = document.createElement("div");
  table.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px 24px;color:#cfd6d1;";
  const col = (title: string, rows: [string, string][]) => {
    const c = document.createElement("div");
    c.innerHTML = "";
    const t = document.createElement("div");
    t.textContent = title;
    t.style.cssText = "font-weight:bold;margin-bottom:4px;";
    c.appendChild(t);
    for (const [k, v] of rows) {
      const r = document.createElement("div");
      r.style.cssText = "display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px;";
      const kk = document.createElement("span");
      kk.textContent = k;
      const vv = document.createElement("span");
      vv.textContent = v;
      r.append(kk, vv);
      c.appendChild(r);
    }
    table.appendChild(c);
  };
  col("Keyboard and mouse", KEYBOARD);
  col("Controller", [
    ["Left stick", "move / steer"],
    ["Right stick", "look"],
    [`RT`, "shoot / accelerate"],
    [`LT`, "brake / reverse"],
    ...Object.values(BUTTONS).map((b) => [b.label, b.does] as [string, string]),
  ]);
  void FIRE;
  void BRAKE;
  panel.appendChild(table);
  const note = document.createElement("div");
  note.textContent = "Wired or Bluetooth: pair the controller with your computer first, then press any button on it.";
  note.style.cssText = "margin-top:8px;color:#a9b4ad;";
  panel.appendChild(note);

  const aboutAt = panel.childElementCount; // extra sections go in before About
  heading("About");
  const about = document.createElement("div");
  about.textContent = opts.about;
  about.style.cssText = "white-space:pre-wrap;color:#cfd6d1;line-height:1.45;";
  panel.appendChild(about);

  const highlight = () => {
    focusable.forEach((el, i) => {
      const box = el.tagName === "INPUT" ? (el.parentElement as HTMLElement) : el;
      box.style.borderColor = i === focus ? "#e8c66a" : el.tagName === "INPUT" ? "transparent" : "#3d4a40";
    });
    focusable[focus]?.scrollIntoView({ block: "nearest" });
  };

  const api = {
    isOpen: () => root.style.display !== "none",
    open() {
      const name = opts.controllerName();
      status.textContent = name ? `Connected: ${name}` : "No controller connected";
      root.style.display = "flex";
      focus = 0;
      highlight();
    },
    close() {
      root.style.display = "none";
      onClose();
    },
    /** Move the highlight up (-1) or down (1). */
    move(dir: number) {
      focus = (focus + dir + focusable.length) % focusable.length;
      highlight();
    },
    /** Left (-1) or right (1) on a slider changes it. */
    adjust(dir: number) {
      const el = focusable[focus];
      if (el instanceof HTMLInputElement) {
        el.value = String(Number(el.value) + dir * Number(el.step) * 5);
        el.dispatchEvent(new Event("input"));
      }
    },
    /** A: press the highlighted button. */
    choose() {
      const el = focusable[focus];
      if (el instanceof HTMLButtonElement) el.click();
    },
  };
  let onClose = () => {};
  close = () => api.close();
  /** Add a section of settings (before About): switches, sliders, choices and one-press actions. */
  const addSection = (title: string, build: (ui: {
    toggle: (label: string, get: () => boolean, set: (v: boolean) => void) => void;
    slider: (label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void) => void;
    cycle: <T extends string | number>(label: string, options: T[], show: (v: T) => string, get: () => T, set: (v: T) => void) => void;
    action: (label: string, act: () => void) => void;
    note: (text: string) => void;
  }) => void) => {
    const before = panel.children[aboutAt] ?? null;
    const start = panel.childElementCount;
    heading(title);
    build({
      toggle: (label, get, set) => {
        button(() => `${label}: ${get() ? "on" : "off"}`, () => set(!get()));
      },
      slider,
      cycle: (label, options, show, get, set) => {
        button(() => `${label}: ${show(get())}`, () => set(options[(options.indexOf(get()) + 1) % options.length]));
      },
      action: (label, act) => {
        button(() => label, act);
      },
      note: (text) => {
        const n = document.createElement("div");
        n.textContent = text;
        n.style.cssText = "margin:2px 10px 8px;color:#a9b4ad;";
        panel.appendChild(n);
      },
    });
    // move what was just added to sit before About
    const added = Array.from(panel.children).slice(start);
    for (const el of added) panel.insertBefore(el, before);
  };
  return Object.assign(api, {
    onClose(fn: () => void) {
      onClose = fn;
    },
    addSection,
  });
}
