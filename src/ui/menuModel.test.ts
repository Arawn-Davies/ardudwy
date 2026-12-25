import { describe, expect, it } from "vitest";
import { addOptions, createMenuModel } from "./menuModel";
import { setLang } from "./lang";

const settings = () => ({ controller: true, invertY: false, sensitivity: 1, deadzone: 0.15 }) as never;

describe("the menu model", () => {
  it("opens on the main page, Back to Game first, Options next", () => {
    setLang("en");
    const m = createMenuModel();
    addOptions(m, settings(), () => {}, () => {});
    m.open();
    expect(m.current()?.id).toBe("main");
    expect(m.current()?.items.map((i) => i.text())).toEqual(["Back to Game", "Options…"]);
    expect(m.focused()?.text()).toBe("Back to Game");
  });

  it("moves round, goes into a page, and Done (always last) comes back", () => {
    const m = createMenuModel();
    addOptions(m, settings(), () => {}, () => {});
    m.open();
    m.move(1);
    m.choose();
    expect(m.current()?.id).toBe("options");
    const items = m.current()!.items;
    expect(items[items.length - 1].done).toBe(true);
    m.move(-1); // wraps to Done
    expect(m.focused()?.done).toBe(true);
    m.choose();
    expect(m.current()?.id).toBe("main");
  });

  it("left and right change a slider within its range, by five steps", () => {
    const s = settings() as { sensitivity: number };
    const m = createMenuModel();
    addOptions(m, s as never, () => {}, () => {});
    m.open();
    m.move(1);
    m.choose();
    while (!m.focused()?.text().startsWith("Look sensitivity")) m.move(1);
    m.adjust(1);
    expect(s.sensitivity).toBeCloseTo(1.25);
    for (let k = 0; k < 20; k++) m.adjust(1);
    expect(s.sensitivity).toBe(3);
  });

  it("sections join the main page before the tail links; back from the main page closes", () => {
    const m = createMenuModel();
    addOptions(m, settings(), () => {}, () => {});
    m.makePage("about", "About");
    m.linkLast("About…", "about");
    m.addSection("God Mode", (ui) => ui.toggle("Fly", () => false, () => {}));
    let closed = 0;
    m.onClose(() => closed++);
    m.open();
    expect(m.current()?.items.map((i) => i.text())).toEqual(["Back to Game", "Options…", "God Mode…", "About…"]);
    m.back();
    expect(m.isOpen()).toBe(false);
    expect(closed).toBe(1);
  });

  it("a toggle flips and says so", () => {
    let on = false;
    const m = createMenuModel();
    addOptions(m, settings(), () => {}, () => {});
    m.addSection("Test", (ui) => ui.toggle("Thing", () => on, (v) => (on = v)));
    m.open();
    m.move(2);
    m.choose();
    expect(m.focused()?.text()).toBe("Thing: Off");
    m.choose();
    expect(on).toBe(true);
    expect(m.focused()?.text()).toBe("Thing: On");
  });

  it("left and right step a choice's value (Weather, Wanted level), not move to the next item", () => {
    let w = "any";
    const m = createMenuModel();
    addOptions(m, settings(), () => {}, () => {});
    m.addSection("Test", (ui) => ui.cycle("Weather", ["any", "clear", "rain"], (v) => v, () => w, (v) => (w = v)));
    m.open();
    m.move(2);
    m.choose();
    expect(m.focused()?.text()).toBe("Weather: any");
    m.adjust(1);
    expect(w).toBe("clear");
    expect(m.focused()?.text()).toBe("Weather: clear");
    m.adjust(-1);
    m.adjust(-1);
    expect(w).toBe("rain");
  });

  it("a mouse focuses a given button (by its place among the buttons) and leaves the rest be", () => {
    const m = createMenuModel();
    addOptions(m, settings(), () => {}, () => {});
    m.open();
    m.focusAt(1);
    expect(m.focused()?.text()).toBe("Options…");
    m.focusAt(7); // (no such button: it stays)
    expect(m.focused()?.text()).toBe("Options…");
  });

  it("a clicked button or slider takes the focus: the page stays where it was scrolled to, not back at the first item", () => {
    // (the menu scrolls its focused item into view after each change: a click left the focus on the first, and
    // every option clicked in God Mode's long page threw it back to the top)
    const s = settings() as { sensitivity: number };
    const m = createMenuModel();
    addOptions(m, s as never, () => {}, () => {});
    m.open();
    m.move(1);
    m.choose();
    const items = m.current()!.items.filter((i) => i.kind !== "note");
    const button = items.filter((i) => i.kind === "button" && !i.done).at(-1)!;
    m.press(button);
    expect(m.focused()).toBe(button);
    const slider = items.find((i) => i.kind === "slider")!;
    m.setSlider(slider, slider.slider!.max);
    expect(m.focused()).toBe(slider);
  });

  it("ticks as you move, and says when you've chosen or gone back: nothing for a slider's drag, or a button already lit", () => {
    const m = createMenuModel(), heard: string[] = [];
    addOptions(m, settings(), () => {}, () => {});
    m.onSound((s) => heard.push(s));
    m.open();
    m.move(1);
    m.choose();
    m.back();
    m.focusAt(0);
    m.focusAt(1);
    m.close();
    expect(heard).toEqual(["choose", "tick", "choose", "back", "tick", "back"]);
  });

  it("has the volume, the ambience and whether it's heard from behind another window", () => {
    const s = { ...(settings() as object), volume: 0.8, ambience: 1, soundAway: false } as unknown as { volume: number; ambience: number; soundAway: boolean };
    const m = createMenuModel();
    addOptions(m, s as never, () => {}, () => {});
    m.open();
    m.move(1);
    m.choose();
    const item = (label: string) => m.current()!.items.find((i) => i.text().startsWith(label))!;
    m.setSlider(item("Volume"), 0.25);
    m.setSlider(item("Weather and wildlife"), 0.5);
    m.press(item("Sound in the background"));
    expect(s).toMatchObject({ volume: 0.25, ambience: 0.5, soundAway: true });
  });
});
