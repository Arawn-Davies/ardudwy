import { BUTTONS, type Settings } from "../input/gamepad";
import { t as tr } from "./lang";
import { type MenuItem, type MenuPage, addOptions, createMenuModel } from "./menuModel";

/**
 * The pause menu, drawn as HTML: a card over the blurred game holding a short main menu
 * (Back to Game, Options, Controls, God Mode, About & Credits), each leading
 * to its own page of settings in two columns, every page ending in Done. The game stays visible behind,
 * darkened and blurred. What's on the pages and moving about them is menuModel.ts, shared with the
 * native ports; this only draws it and takes the mouse.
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
  ["H", "the horn"],
  ["B", "jetpack on or off (Space: rise)"],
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
.amenu .page { display:none; flex-direction:column; align-items:stretch; width:min(720px,94%); max-height:90%;
  background:rgba(14,18,22,.78); border:1px solid rgba(255,255,255,.08); border-radius:14px;
  box-shadow:0 24px 60px rgba(0,0,0,.55); padding:26px 28px 22px; box-sizing:border-box; }
.amenu.character { background:none; backdrop-filter:none; -webkit-backdrop-filter:none; justify-content:flex-end; }
.amenu.character .page { width:min(46%,455px); margin-right:3%; }
.amenu.character .btn { font-size:clamp(11px,1.6vw,15px); }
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
.amenu .done, .amenu h1, .amenu h2 { flex-shrink:0; } /* (squashed to 27 px on a phone on its side) */
@media (max-width: 520px) { .amenu .grid { grid-template-columns:1fr; } .amenu .page { padding:18px 16px 14px; } }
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

  const model = createMenuModel();
  const changed = () => opts.onChange({ ...s });
  // switching the language reloads, to redraw everything in it
  const options = addOptions(model, s, changed, () => location.reload());
  const ui = model.uiFor(options);
  ui.toggle("Controller", () => s.controller, (v) => ((s.controller = v), changed()));
  ui.note(() => {
    if (!window.isSecureContext)
      return "Controllers only work over a secure connection: open the game at its https:// address (see docs/building.md), or on this computer at localhost.";
    const name = opts.controllerName();
    return name ? `Controller connected: ${name}` : "No controller connected. Wired or Bluetooth: pair it with the computer, then press a button on it.";
  });
  // the pages that are more than buttons, drawn here
  model.makePage("controls", "Controls");
  model.makePage("about", "About & Credits");
  model.linkLast("Controls…", "controls");
  model.linkLast("About & Credits…", "about");
  const extra: Record<string, () => HTMLElement> = {
    controls: () => {
      const keys = document.createElement("div");
      keys.className = "keys wide";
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
      return keys;
    },
    about: () => {
      const a = document.createElement("div");
      a.className = "about";
      a.textContent = opts.about;
      return a;
    },
  };

  // --- drawing the page showing ---
  let shownId = "";
  const draw = () => {
    const page: MenuPage | undefined = model.current();
    root.classList.toggle("character", page?.id === "character");
    root.style.display = page ? "flex" : "none";
    if (!page) {
      shownId = "";
      return;
    }
    const focused = model.focused();
    const el = document.createElement("div");
    el.className = "page on";
    const h = document.createElement(page.h1 ? "h1" : "h2");
    h.textContent = tr(page.title);
    const scroll = document.createElement("div");
    scroll.className = "scroll";
    const body = document.createElement("div");
    body.className = page.grid ? "grid" : "col";
    if (!page.grid) body.style.margin = "0 auto";
    if (extra[page.id]) {
      body.style.width = "100%";
      body.appendChild(extra[page.id]());
    }
    let focusEl: HTMLElement | undefined;
    const done: HTMLElement[] = [];
    for (const item of page.items) {
      const node = drawItem(item);
      if (item === focused) {
        node.classList.add("focus");
        focusEl = node;
      }
      if (item.done) done.push(node);
      else body.appendChild(node);
    }
    scroll.appendChild(body);
    el.append(h, scroll, ...done);
    const keep = shownId === page.id ? root.querySelector(".scroll")?.scrollTop : 0;
    root.replaceChildren(el);
    scroll.scrollTop = keep ?? 0;
    shownId = page.id;
    focusEl?.scrollIntoView({ block: "nearest" });
  };
  const drawItem = (item: MenuItem): HTMLElement => {
    if (item.kind === "note") {
      const n = document.createElement("div");
      n.className = "note wide";
      n.textContent = item.text();
      return n;
    }
    if (item.kind === "slider" && item.slider) {
      const r = item.slider;
      const wrap = document.createElement("div");
      wrap.className = "slider";
      const fill = document.createElement("div");
      fill.className = "fill";
      const knob = document.createElement("div");
      knob.className = "knob";
      const text = document.createElement("span");
      text.textContent = item.text();
      const input = document.createElement("input");
      input.type = "range";
      input.min = String(r.min);
      input.max = String(r.max);
      input.step = String(r.step);
      input.value = String(r.get());
      const t = (r.get() - r.min) / (r.max - r.min);
      fill.style.width = `calc((100% - 28px) * ${t})`; // the track runs 14 px in from each side
      knob.style.left = `calc(14px + (100% - 28px) * ${t})`;
      // dragging: the value and the slider's look change where they are (redrawing the page would take the
      // slider out from under the pointer, and the drag would stop after one step); let go, and the menu redraws
      input.addEventListener("input", () => {
        r.set(Number(input.value));
        const k = (r.get() - r.min) / (r.max - r.min);
        fill.style.width = `calc((100% - 28px) * ${k})`;
        knob.style.left = `calc(14px + (100% - 28px) * ${k})`;
        text.textContent = item.text();
      });
      input.addEventListener("change", () => model.setSlider(item, Number(input.value)));
      wrap.append(fill, knob, text, input);
      return wrap;
    }
    const b = document.createElement("div");
    b.className = `btn${item.wide ? " wide" : ""}${item.done ? " done" : ""}`;
    b.textContent = item.text();
    b.addEventListener("click", () => model.press(item));
    return b;
  };
  model.onChange(draw);

  return {
    model,
    isOpen: model.isOpen,
    scrollPage(travel: number) {
      const page = root.querySelector<HTMLElement>(".scroll");
      if (page) page.scrollTop += travel * page.clientHeight;
    },
    open: () => model.open(),
    close: () => model.close(),
    /** Escape or B: back a page, or out of the menu from the main page. */
    back: () => model.back(),
    move: (dir: number) => model.move(dir),
    adjust: (dir: number) => model.adjust(dir),
    choose: () => model.choose(),
    onClose: (fn: () => void) => model.onClose(fn),
    addSection: (title: string, build: Parameters<typeof model.addSection>[1], where: Parameters<typeof model.addSection>[2] = {}) =>
      model.addSection(title, build, where),
  };
}
