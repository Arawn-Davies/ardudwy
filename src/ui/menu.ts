import { BUTTONS, type Settings } from "../input/gamepad";
import { lang, setLang, t as tr } from "./lang";

/**
 * The pause menu: a card over the blurred game holding a short main menu
 * (Back to Game, Options, Controls, God Mode, About & Credits), each leading
 * to its own page of settings in two columns, every page ending in Done. The game stays visible behind, darkened and blurred. Escape (or B on
 * a controller) goes back a page, and from the main menu back to the game;
 * the D-pad moves between buttons, left and right change a slider, A presses.
 */

const KEYBOARD: [string, string][] = [
  ["W A S D", "move / drive"],
  ["Mouse", "look"],
  ["← → ↑ ↓", "look (on foot)"],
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
  ["` or /", "the command console (help lists the commands)"],
];

const CSS = `
.amenu { position:fixed; inset:0; display:none; z-index:40; align-items:center; justify-content:center;
  background:radial-gradient(ellipse at 30% 20%, rgba(18,28,38,.55), rgba(4,6,8,.82));
  backdrop-filter:blur(10px) saturate(.8); -webkit-backdrop-filter:blur(10px) saturate(.8);
  font:500 15px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color:#eef2f5; }
.amenu .page { display:none; flex-direction:column; align-items:stretch; width:min(720px,94vw); max-height:90vh;
  background:rgba(14,18,22,.78); border:1px solid rgba(255,255,255,.08); border-radius:14px;
  box-shadow:0 24px 60px rgba(0,0,0,.55); padding:26px 28px 22px; box-sizing:border-box; }
.amenu .page.on { display:flex; }
.amenu h1 { margin:0 0 4px; font-size:30px; font-weight:800; letter-spacing:.02em; }
.amenu h1::after, .amenu h2::after { content:""; display:block; width:56px; height:3px; margin-top:10px; border-radius:2px; background:#c8102e; }
.amenu h2 { margin:0 0 14px; font-size:21px; font-weight:700; }
.amenu .scroll { overflow-y:auto; width:100%; padding:10px 2px 6px; box-sizing:border-box; }
.amenu .grid { display:grid; grid-template-columns:1fr 1fr; gap:6px 12px; width:100%; }
.amenu .col { display:flex; flex-direction:column; gap:6px; width:100%; }
.amenu .btn, .amenu .slider { position:relative; height:44px; display:flex; align-items:center; justify-content:flex-start;
  background:rgba(255,255,255,.045); border:1px solid rgba(255,255,255,.07); border-radius:8px;
  color:#eef2f5; font:inherit; cursor:pointer; user-select:none; padding:0 16px; box-sizing:border-box;
  transition:background .12s, border-color .12s, transform .12s; }
.amenu .btn::before { content:""; position:absolute; left:0; top:8px; bottom:8px; width:3px; border-radius:2px; background:transparent; transition:background .12s; }
.amenu .btn:hover, .amenu .btn.focus, .amenu .slider:hover, .amenu .slider.focus {
  background:rgba(255,255,255,.11); border-color:rgba(255,255,255,.18); transform:translateX(3px); }
.amenu .btn:hover::before, .amenu .btn.focus::before { background:#c8102e; }
.amenu .wide { grid-column:1 / -1; }
.amenu .done { width:100%; margin-top:14px; justify-content:center; background:rgba(200,16,46,.22); border-color:rgba(200,16,46,.45); }
.amenu .done:hover, .amenu .done.focus { background:rgba(200,16,46,.38); }
.amenu .slider { cursor:ew-resize; justify-content:space-between; }
.amenu .slider .fill { position:absolute; left:14px; bottom:9px; height:3px; border-radius:2px; background:#c8102e; pointer-events:none; max-width:calc(100% - 28px); }
.amenu .slider .knob { position:absolute; bottom:5px; width:11px; height:11px; margin-left:-5px; border-radius:50%; background:#fff;
  box-shadow:0 1px 4px rgba(0,0,0,.5); pointer-events:none; }
.amenu .slider span { position:relative; pointer-events:none; padding-bottom:8px; }
.amenu .slider input { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:ew-resize; margin:0; }
.amenu .note { color:#9fb0bd; font-weight:400; font-size:13px; padding:4px 2px; }
.amenu .keys { display:grid; grid-template-columns:1fr 1fr; gap:4px 28px; width:100%; font-weight:400; font-size:14px; }
.amenu .keys b { display:block; margin:6px 0 6px; font-size:13px; text-transform:uppercase; letter-spacing:.08em; color:#9fb0bd; }
.amenu .keys div.row { display:grid; grid-template-columns:110px 1fr; gap:8px; padding:4px 0; border-bottom:1px solid rgba(255,255,255,.06); }
.amenu .about { white-space:pre-wrap; font-weight:400; font-size:14px; line-height:1.55; background:rgba(255,255,255,.04); border-radius:8px; padding:14px 16px; }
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
    h.textContent = tr(title);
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
      done.textContent = tr("Done");
      done.addEventListener("click", () => back());
      el.appendChild(done);
      page.focusable.push(done);
    }
    return page;
  };

  const addButton = (page: Page, text: () => string, act: () => void, wide = false) => {
    const b = document.createElement("div");
    b.className = `btn${wide ? " wide" : ""}`;
    const paint = () => (b.textContent = tr(text()));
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
      fill.style.width = `calc((100% - 28px) * ${t})`; // the track runs 14 px in from each side
      knob.style.left = `calc(14px + (100% - 28px) * ${t})`;
      text.textContent = `${tr(label)}: ${show(v)}`;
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
    const paint = () => (n.textContent = tr(typeof text === "string" ? text : text()));
    paint();
    page.body.appendChild(n);
    page.repaint.push(paint);
  };

  const uiFor = (page: Page): UI => ({
    toggle: (label, get, set) => void addButton(page, () => `${tr(label)}: ${tr(get() ? "On" : "Off")}`, () => set(!get())),
    slider: (label, min, max, step, get, set, show) => addSlider(page, label, min, max, step, get, set, show),
    cycle: (label, options, show, get, set) =>
      void addButton(page, () => `${tr(label)}: ${tr(show(get()))}`, () => set(options[(options.indexOf(get()) + 1) % options.length])),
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
  // the language: named in both, so either reader can find it; switching reloads to redraw everything
  ui.cycle("Language · Iaith", ["en", "cy"] as const, (v) => (v === "en" ? "English" : "Cymraeg"), lang, (v) => {
    setLang(v);
    location.reload();
  });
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
      t.textContent = tr(title);
      c.appendChild(t);
      for (const [k, v] of rows) {
        const r = document.createElement("div");
        r.className = "row";
        const kk = document.createElement("span");
        kk.textContent = tr(k);
        const vv = document.createElement("span");
        vv.textContent = tr(v);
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
