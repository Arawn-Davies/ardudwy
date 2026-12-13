import { BUTTONS, type Settings } from "../input/gamepad";

/**
 * The pause menu, laid out like Minecraft's: a short main menu of big centred
 * buttons (Back to Game, Options, Controls, God Mode, About & Credits), each
 * leading to its own page of settings in two columns, every page ending in
 * Done. The game stays visible behind, darkened and blurred. Escape (or B on
 * a controller) goes back a page, and from the main menu back to the game;
 * the D-pad moves between buttons, left and right change a slider, A presses.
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
  ["Esc", "this menu / back"],
];

const CSS = `
.amenu { position:fixed; inset:0; display:none; z-index:40; align-items:center; justify-content:center;
  background:rgba(8,10,12,.55); backdrop-filter:blur(6px) brightness(.7); -webkit-backdrop-filter:blur(6px) brightness(.7);
  font:600 15px/1.2 "Trebuchet MS", "Segoe UI", system-ui, sans-serif; color:#fff; }
.amenu .page { display:none; flex-direction:column; align-items:center; width:min(760px,94vw); max-height:92vh; }
.amenu .page.on { display:flex; }
.amenu h1 { margin:0 0 22px; font-size:30px; letter-spacing:.04em; text-shadow:3px 3px 0 #2a2a2a; }
.amenu h2 { margin:0 0 16px; font-size:20px; text-shadow:2px 2px 0 #2a2a2a; }
.amenu .scroll { overflow-y:auto; width:100%; padding:2px 6px 10px; box-sizing:border-box; }
.amenu .grid { display:grid; grid-template-columns:1fr 1fr; gap:8px 10px; width:100%; }
.amenu .col { display:flex; flex-direction:column; gap:8px; width:min(400px,90vw); }
.amenu .btn, .amenu .slider { position:relative; height:40px; display:flex; align-items:center; justify-content:center;
  background:linear-gradient(#8b8b8b,#6f6f6f); border:2px solid #1e1e1e; box-shadow:inset 2px 2px 0 #b5b5b5, inset -2px -3px 0 #4a4a4a;
  color:#fff; text-shadow:2px 2px 0 #3a3a3a; font:inherit; cursor:pointer; user-select:none; padding:0 10px; box-sizing:border-box; }
.amenu .btn:hover, .amenu .btn.focus, .amenu .slider:hover, .amenu .slider.focus {
  background:linear-gradient(#8f9ed8,#6c7dbd); box-shadow:inset 2px 2px 0 #c3cdf2, inset -2px -3px 0 #3f4b85; outline:2px solid #fff; }
.amenu .wide { grid-column:1 / -1; }
.amenu .done { width:min(400px,90vw); margin-top:16px; }
.amenu .slider { cursor:ew-resize; background:linear-gradient(#3a3a3a,#2b2b2b); box-shadow:inset 2px 2px 0 #555, inset -2px -2px 0 #1b1b1b; }
.amenu .slider .fill { position:absolute; left:0; top:0; bottom:0; background:rgba(255,255,255,.16); pointer-events:none; }
.amenu .slider .knob { position:absolute; top:-2px; bottom:-2px; width:10px; margin-left:-5px; background:linear-gradient(#c6c6c6,#8a8a8a);
  border:2px solid #1e1e1e; pointer-events:none; }
.amenu .slider span { position:relative; pointer-events:none; }
.amenu .slider input { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:ew-resize; margin:0; }
.amenu .note { color:#d6d6d6; font-weight:400; font-size:13px; text-shadow:1px 1px 0 #222; text-align:center; padding:2px 6px; }
.amenu .keys { display:grid; grid-template-columns:1fr 1fr; gap:4px 28px; width:100%; font-weight:400; font-size:14px; text-shadow:1px 1px 0 #222; }
.amenu .keys b { display:block; margin:0 0 6px; font-size:15px; }
.amenu .keys div.row { display:grid; grid-template-columns:110px 1fr; gap:8px; padding:2px 0; border-bottom:1px solid rgba(255,255,255,.08); }
.amenu .about { white-space:pre-wrap; font-weight:400; font-size:14px; line-height:1.5; text-shadow:1px 1px 0 #222; background:rgba(0,0,0,.35); padding:14px 16px; }
`;

type UI = {
  toggle: (label: string, get: () => boolean, set: (v: boolean) => void) => void;
  slider: (label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, show?: (v: number) => string) => void;
  cycle: <T extends string | number>(label: string, options: T[], show: (v: T) => string, get: () => T, set: (v: T) => void) => void;
  action: (label: string, act: () => void) => void;
  note: (text: string | (() => string)) => void;
};

export function createMenu(opts: { settings: Settings; onChange: (s: Settings) => void; controllerName: () => string | undefined; about: string }) {
  const s = opts.settings;
  if (!document.getElementById("amenu-css")) {
    const style = document.createElement("style");
    style.id = "amenu-css";
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const root = document.createElement("div");
  root.className = "amenu";
  document.body.appendChild(root);

  type Page = { el: HTMLElement; body: HTMLElement; focusable: HTMLElement[]; repaint: (() => void)[]; onShow?: () => void };
  const pages = new Map<string, Page>();
  const stack: string[] = [];
  let focus = 0;

  const makePage = (id: string, title: string, opts2: { grid?: boolean; done?: boolean; h1?: boolean } = {}): Page => {
    const el = document.createElement("div");
    el.className = "page";
    const h = document.createElement(opts2.h1 ? "h1" : "h2");
    h.textContent = title;
    const scroll = document.createElement("div");
    scroll.className = "scroll";
    const body = document.createElement("div");
    body.className = opts2.grid ? "grid" : "col";
    if (!opts2.grid) body.style.margin = "0 auto";
    scroll.appendChild(body);
    el.append(h, scroll);
    root.appendChild(el);
    const page: Page = { el, body, focusable: [], repaint: [] };
    pages.set(id, page);
    if (opts2.done !== false) {
      const done = document.createElement("div");
      done.className = "btn done";
      done.textContent = "Done";
      done.addEventListener("click", () => back());
      el.appendChild(done);
      page.focusable.push(done);
    }
    return page;
  };

  const addButton = (page: Page, text: () => string, act: () => void, wide = false) => {
    const b = document.createElement("div");
    b.className = `btn${wide ? " wide" : ""}`;
    const paint = () => (b.textContent = text());
    paint();
    b.addEventListener("click", () => {
      act();
      for (const r of page.repaint) r();
    });
    // keep Done last among the focusable
    page.body.appendChild(b);
    page.focusable.splice(Math.max(0, page.focusable.length - (page.el.querySelector(".done") ? 1 : 0)), 0, b);
    page.repaint.push(paint);
    return b;
  };

  const addSlider = (page: Page, label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, show = (v: number) => v.toFixed(2)) => {
    const wrap = document.createElement("div");
    wrap.className = "slider";
    const fill = document.createElement("div");
    fill.className = "fill";
    const knob = document.createElement("div");
    knob.className = "knob";
    const text = document.createElement("span");
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    const paint = () => {
      const v = get();
      input.value = String(v);
      const t = (v - min) / (max - min);
      fill.style.width = `${t * 100}%`;
      knob.style.left = `${t * 100}%`;
      text.textContent = `${label}: ${show(v)}`;
    };
    input.addEventListener("input", () => {
      set(Number(input.value));
      for (const r of page.repaint) r();
    });
    wrap.append(fill, knob, text, input);
    page.body.appendChild(wrap);
    page.focusable.splice(Math.max(0, page.focusable.length - (page.el.querySelector(".done") ? 1 : 0)), 0, wrap);
    page.repaint.push(paint);
    paint();
  };

  const addNote = (page: Page, text: string | (() => string)) => {
    const n = document.createElement("div");
    n.className = "note wide";
    const paint = () => (n.textContent = typeof text === "string" ? text : text());
    paint();
    page.body.appendChild(n);
    page.repaint.push(paint);
  };

  const uiFor = (page: Page): UI => ({
    toggle: (label, get, set) => void addButton(page, () => `${label}: ${get() ? "On" : "Off"}`, () => set(!get())),
    slider: (label, min, max, step, get, set, show) => addSlider(page, label, min, max, step, get, set, show),
    cycle: (label, options, show, get, set) =>
      void addButton(page, () => `${label}: ${show(get())}`, () => set(options[(options.indexOf(get()) + 1) % options.length])),
    action: (label, act) => void addButton(page, () => label, act),
    note: (text) => addNote(page, text),
  });

  // --- the pages ---
  const main = makePage("main", "Game Menu", { done: false, h1: true });
  const mainButton = (label: string, act: () => void) => addButton(main, () => label, act);
  mainButton("Back to Game", () => close());

  const options = makePage("options", "Options", { grid: true });
  const changed = () => opts.onChange({ ...s });
  const ui = uiFor(options);
  ui.toggle("Controller", () => s.controller, (v) => ((s.controller = v), changed()));
  ui.toggle("Invert look up/down", () => s.invertY, (v) => ((s.invertY = v), changed()));
  ui.slider("Look sensitivity", 0.25, 3, 0.05, () => s.sensitivity, (v) => ((s.sensitivity = v), changed()), (v) => `${Math.round(v * 100)}%`);
  ui.slider("Stick deadzone", 0, 0.5, 0.01, () => s.deadzone, (v) => ((s.deadzone = v), changed()), (v) => `${Math.round(v * 100)}%`);
  ui.note(() => {
    if (!window.isSecureContext)
      return "Controllers only work over a secure connection: open the game at its https:// address (see docs/building.md), or on this computer at localhost.";
    const name = opts.controllerName();
    return name ? `Controller connected: ${name}` : "No controller connected. Wired or Bluetooth: pair it with the computer, then press a button on it.";
  });

  const controls = makePage("controls", "Controls");
  {
    const keys = document.createElement("div");
    keys.className = "keys";
    const column = (title: string, rows: [string, string][]) => {
      const c = document.createElement("div");
      const t = document.createElement("b");
      t.textContent = title;
      c.appendChild(t);
      for (const [k, v] of rows) {
        const r = document.createElement("div");
        r.className = "row";
        const kk = document.createElement("span");
        kk.textContent = k;
        const vv = document.createElement("span");
        vv.textContent = v;
        r.append(kk, vv);
        c.appendChild(r);
      }
      keys.appendChild(c);
    };
    column("Keyboard and mouse", KEYBOARD);
    column("Controller", [
      ["Left stick", "move / steer"],
      ["Right stick", "look"],
      ["RT", "shoot / accelerate"],
      ["LT", "brake / reverse"],
      ...Object.values(BUTTONS).map((b) => [b.label, b.does] as [string, string]),
    ]);
    controls.body.style.width = "100%";
    controls.body.appendChild(keys);
  }

  const about = makePage("about", "About & Credits");
  {
    const a = document.createElement("div");
    a.className = "about";
    a.textContent = opts.about;
    about.body.style.width = "100%";
    about.body.appendChild(a);
  }

  // main menu order: Back to Game, Options, [added pages], Controls, About
  const mainLinks: [string, string][] = [["Options…", "options"]];
  const tailLinks: [string, string][] = [["Controls…", "controls"], ["About & Credits…", "about"]];
  let linkButtons: HTMLElement[] = [];
  const relink = () => {
    for (const b of linkButtons) {
      b.remove();
      main.focusable.splice(main.focusable.indexOf(b), 1);
    }
    linkButtons = [...mainLinks, ...tailLinks].map(([label, id]) => mainButton(label, () => show(id)));
  };
  relink();

  // --- moving about ---
  const current = () => pages.get(stack[stack.length - 1] ?? "main")!;
  const highlight = () => {
    for (const p of pages.values()) for (const f of p.focusable) f.classList.remove("focus");
    const page = current();
    const el = page.focusable[focus];
    el?.classList.add("focus");
    el?.scrollIntoView({ block: "nearest" });
  };
  const show = (id: string) => {
    stack.push(id);
    for (const [pid, p] of pages) p.el.classList.toggle("on", pid === id);
    const page = pages.get(id)!;
    page.onShow?.();
    for (const r of page.repaint) r();
    focus = 0;
    highlight();
  };
  const back = () => {
    stack.pop();
    if (!stack.length) return close();
    const id = stack.pop()!;
    show(id);
  };
  let onClose = () => {};
  const close = () => {
    root.style.display = "none";
    stack.length = 0;
    onClose();
  };

  return {
    isOpen: () => root.style.display === "flex", // hidden by the stylesheet until opened
    open() {
      root.style.display = "flex";
      stack.length = 0;
      show("main");
    },
    close,
    /** Escape or B: back a page, or out of the menu from the main page. */
    back,
    /** Up (-1) or down (1), or across the columns with left and right on a grid page. */
    move(dir: number) {
      const n = current().focusable.length;
      focus = (focus + dir + n) % n;
      highlight();
    },
    /** Left (-1) or right (1): change a slider, or move across. */
    adjust(dir: number) {
      const el = current().focusable[focus];
      const input = el?.querySelector("input");
      if (input) {
        input.value = String(Number(input.value) + dir * Number(input.step) * 5);
        input.dispatchEvent(new Event("input"));
      } else this.move(dir);
    },
    /** A: press the highlighted button. */
    choose() {
      current().focusable[focus]?.click();
    },
    onClose(fn: () => void) {
      onClose = fn;
    },
    /**
     * A page of settings reached from the main menu (or from Options, `under: "options"`),
     * built from switches, sliders, choices, one-press actions and notes.
     */
    addSection(title: string, build: (ui: UI) => void, where: { under?: "main" | "options"; label?: string } = {}) {
      const id = `page:${title}`;
      const page = makePage(id, title, { grid: true });
      build(uiFor(page));
      const label = where.label ?? `${title}…`;
      if (where.under === "options") addButton(options, () => label, () => show(id), true);
      else {
        mainLinks.push([label, id]);
        relink();
      }
    },
  };
}
