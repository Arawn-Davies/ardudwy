import type { Settings } from "../input/gamepad";
import { lang, setLang, t as tr, type Lang } from "./lang";

/**
 * The pause menu's pages and what's on them, and moving about them, with no drawing: the web game
 * draws it as HTML (menu.ts), the native ports with their own text and panels. Every page but the
 * main one ends in Done; Escape or B goes back a page, and from the main page back to the game; up and
 * down move between buttons, left and right change a slider, A presses.
 */

/** What a page is built from (sections add their pages through this). */
export type UI = {
  toggle: (label: string, get: () => boolean, set: (v: boolean) => void) => void;
  slider: (label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, show?: (v: number) => string) => void;
  cycle: <T extends string | number>(label: string, options: T[], show: (v: T) => string, get: () => T, set: (v: T) => void) => void;
  action: (label: string, act: () => void) => void;
  note: (text: string | (() => string)) => void;
};

export type MenuItem = {
  kind: "button" | "slider" | "note";
  /** The text shown, in the chosen language. */
  text: () => string;
  wide?: boolean;
  /** The Done button that ends a page. */
  done?: boolean;
  press?: () => void;
  slider?: { min: number; max: number; step: number; get: () => number; set: (v: number) => void };
  /** A choice of values (Weather, Wanted level...): left and right step through them, as on a slider. */
  step?: (dir: number) => void;
};

export type MenuPage = {
  id: string;
  title: string;
  h1?: boolean;
  grid?: boolean;
  items: MenuItem[];
  onShow?: () => void;
};

export function createMenuModel() {
  const pages = new Map<string, MenuPage>();
  const stack: string[] = [];
  let focus = 0;
  let open = false;
  const listeners: (() => void)[] = [];
  let sound: (name: "tick" | "choose" | "back") => void = () => {};
  const changed = () => {
    for (const l of listeners) l();
  };

  const focusable = (p: MenuPage) => p.items.filter((i) => i.kind !== "note");
  const current = () => pages.get(stack[stack.length - 1] ?? "main");
  /** A clicked item takes the focus, so the page, kept scrolled to its focused item, stays where it is. */
  const focusOn = (item: MenuItem) => {
    const page = current();
    const k = page ? focusable(page).indexOf(item) : -1;
    if (k >= 0) focus = k;
  };

  const show = (id: string) => {
    stack.push(id);
    pages.get(id)?.onShow?.();
    focus = 0;
    changed();
  };
  let onClose = () => {};
  const close = () => {
    open = false;
    stack.length = 0;
    changed();
    onClose();
  };
  const back = () => {
    stack.pop();
    if (!stack.length) return close();
    const id = stack.pop()!;
    show(id);
  };

  const makePage = (id: string, title: string, o: { grid?: boolean; done?: boolean; h1?: boolean } = {}): MenuPage => {
    const page: MenuPage = { id, title, h1: o.h1, grid: o.grid, items: [] };
    if (o.done !== false) page.items.push({ kind: "button", text: () => tr("Done"), done: true, press: () => back() });
    pages.set(id, page);
    return page;
  };
  /** Add before the page's Done (which stays last). */
  const add = (page: MenuPage, item: MenuItem) => {
    const done = page.items.findIndex((i) => i.done);
    page.items.splice(done < 0 ? page.items.length : done, 0, item);
    changed();
    return item;
  };
  const addButton = (page: MenuPage, text: () => string, act: () => void, wide = false) =>
    add(page, { kind: "button", text: () => tr(text()), press: act, wide });
  const uiFor = (page: MenuPage): UI => ({
    toggle: (label, get, set) => void addButton(page, () => `${tr(label)}: ${tr(get() ? "On" : "Off")}`, () => set(!get())),
    slider: (label, min, max, step, get, set, showValue = (v: number) => v.toFixed(2)) =>
      void add(page, { kind: "slider", text: () => `${tr(label)}: ${showValue(get())}`, slider: { min, max, step, get, set } }),
    cycle: (label, options, showValue, get, set) => {
      const item = addButton(page, () => `${tr(label)}: ${tr(showValue(get()))}`, () => set(options[(options.indexOf(get()) + 1) % options.length]));
      item.step = (dir) => set(options[(options.indexOf(get()) + dir + options.length) % options.length]);
    },
    action: (label, act) => void addButton(page, () => label, act),
    note: (text) => void add(page, { kind: "note", text: () => tr(typeof text === "string" ? text : text()), wide: true }),
  });

  // the main page: Back to Game, Options, [added pages], Controls, About
  const main = makePage("main", "Game Menu", { done: false, h1: true });
  const back2game = addButton(main, () => "Back to Game", () => close());
  const mainLinks: [string, string][] = [["Options…", "options"]];
  const tailLinks: [string, string][] = [];
  const mainActions: MenuItem[] = [];
  const relink = () => {
    main.items = [
      back2game,
      ...[...mainLinks, ...tailLinks].map(([label, id]) => ({ kind: "button" as const, text: () => tr(label), press: () => show(id) })),
      ...mainActions,
    ];
    changed();
  };
  relink();

  return {
    pages,
    show,
    makePage,
    uiFor,
    /** The page showing, and which of its buttons is highlighted. */
    current: () => (open ? current() : undefined),
    focused: () => {
      const p = current();
      return open && p ? focusable(p)[focus] : undefined;
    },
    isOpen: () => open,
    open() {
      sound("choose");
      open = true;
      stack.length = 0;
      show("main");
    },
    close() {
      sound("back");
      close();
    },
    back() {
      sound("back");
      back();
    },
    /** Told of each sound the menu makes: moving, choosing, going back. */
    onSound(fn: (name: "tick" | "choose" | "back") => void) {
      sound = fn;
    },
    /** Up (-1) or down (1). */
    move(dir: number) {
      const p = current();
      if (!p) return;
      const n = focusable(p).length;
      focus = (focus + dir + n) % n;
      sound("tick");
      changed();
    },
    /** Highlight the button at place `n` among the page's buttons (a mouse over it); else leave it. */
    focusAt(n: number) {
      const p = current();
      if (!p || n < 0 || n >= focusable(p).length || n === focus) return;
      focus = n;
      sound("tick");
      changed();
    },
    /** Left (-1) or right (1): change a slider, else move across. */
    adjust(dir: number) {
      const item = this.focused();
      if (item?.slider) {
        const s = item.slider;
        s.set(Math.max(s.min, Math.min(s.max, s.get() + dir * s.step * 5)));
        sound("tick"); // (after it's set: the volume's heard as it now is)
        changed();
      } else if (item?.step) {
        item.step(dir);
        sound("tick");
        changed();
      } else this.move(dir);
    },
    /** A: press the highlighted button. */
    choose() {
      const item = this.focused();
      if (item?.press) sound(item.done ? "back" : "choose");
      item?.press?.();
      changed();
    },
    /** Set a slider directly (the web game's mouse drags). */
    setSlider(item: MenuItem, v: number) {
      focusOn(item);
      item.slider?.set(v);
      changed();
    },
    /** Press a given button (the web game's clicks). */
    press(item: MenuItem) {
      focusOn(item); // (before it acts: a button that opens a page starts that page at its top)
      if (item.press) sound(item.done ? "back" : "choose");
      item.press?.();
      changed();
    },
    onClose(fn: () => void) {
      onClose = fn;
    },
    /** Called whenever anything shown may have changed. */
    onChange(fn: () => void) {
      listeners.push(fn);
    },
    /** A page reached from the main page, before Controls and About. */
    link(label: string, id: string) {
      mainLinks.push([label, id]);
      relink();
    },
    /** A page reached from the main page, after the others (Controls, About). */
    linkLast(label: string, id: string) {
      tailLinks.push([label, id]);
      relink();
    },
    /** A button at the foot of the main page that does something (a port's Quit Game). */
    linkAction(label: string, act: () => void) {
      mainActions.push({ kind: "button", text: () => tr(label), press: act });
      relink();
    },
    /** A page of settings reached from the main menu (or from Options), built from the UI's pieces. */
    addSection(title: string, build: (ui: UI) => void, where: { under?: "main" | "options"; label?: string } = {}) {
      const id = `page:${title}`;
      const page = makePage(id, title, { grid: true });
      build(uiFor(page));
      const label = where.label ?? `${title}…`;
      if (where.under === "options") addButton(pages.get("options")!, () => label, () => show(id), true);
      else this.link(label, id);
    },
  };
}

export type MenuModel = ReturnType<typeof createMenuModel>;

/**
 * The options every version shares: the language and how looking about feels. `relang` is told when
 * the language changes (the web game reloads; a port redraws). Returns the Options page.
 */
export function addOptions(model: MenuModel, s: Settings, changed: () => void, relang: (l: Lang) => void): MenuPage {
  const options = model.makePage("options", "Options", { grid: true });
  const ui = model.uiFor(options);
  // the language: named in both, so either reader can find it
  ui.cycle("Language · Iaith", ["en", "cy"] as const, (v) => (v === "en" ? "English" : "Cymraeg"), lang, (v) => {
    setLang(v);
    relang(v);
  });
  ui.toggle("Invert look up/down", () => s.invertY, (v) => ((s.invertY = v), changed()));
  ui.slider("Look sensitivity", 0.25, 3, 0.05, () => s.sensitivity, (v) => ((s.sensitivity = v), changed()), (v) => `${Math.round(v * 100)}%`);
  ui.slider("Stick deadzone", 0, 0.5, 0.01, () => s.deadzone, (v) => ((s.deadzone = v), changed()), (v) => `${Math.round(v * 100)}%`);
  ui.note("Sound");
  ui.slider("Volume", 0, 1, 0.01, () => s.volume, (v) => ((s.volume = v), changed()), (v) => (v > 0 ? `${Math.round(v * 100)}%` : "off"));
  ui.slider("Vehicle engines", 0, 1, 0.01, () => s.engines, v => ((s.engines = v), changed()), v => Math.round(v * 100) + "%");
  ui.slider("Sound effects", 0, 1, 0.01, () => s.effects, v => ((s.effects = v), changed()), v => Math.round(v * 100) + "%");
  ui.slider("Weather and wildlife", 0, 1, 0.01, () => s.ambience, (v) => ((s.ambience = v), changed()), (v) => (v > 0 ? `${Math.round(v * 100)}%` : "off"));
  ui.toggle("Sound in the background", () => s.soundAway, (v) => ((s.soundAway = v), changed()));
  ui.note("Display");
  ui.cycle("Blood effects", ["off", "low", "full"] as const, v => v, () => s.blood, v => ((s.blood = v), changed()));
  ui.slider("HUD scale", 0.5, 1.5, 0.05, () => s.hudScale, v => ((s.hudScale = v), changed()), v => Math.round(v*100)+"%");
  return options;
}
