import { expect, test } from "vitest";
import { choose, treeFor } from "./dialogue";

const kinds = [
  ["local", {}],
  ["dealer", { offer: "Cocaine", price: 50 }],
  ["police", {}],
  ["resident", {}],
  ["worker", {}],
  ["regular", {}],
] as const;

test.each(kinds)("a %s's conversation hangs together: it starts, every reply goes somewhere", (kind, ctx) => {
  for (let seed = 0; seed < 20; seed++) {
    const tree = treeFor(kind, seed, ctx);
    expect(tree.start).toBeDefined();
    for (const node of Object.values(tree)) {
      expect(node.say.length).toBeGreaterThan(0);
      expect(node.choices.length).toBeGreaterThan(0);
      expect(node.choices.length).toBeLessThanOrEqual(4);
      for (const c of node.choices) {
        expect(c.next !== undefined || c.action !== undefined).toBe(true);
        if (c.next) expect(tree[c.next]).toBeDefined();
      }
    }
  }
});

test("every conversation can be ended from where it starts", () =>
  expect(treeFor("local", 1, {}).start.choices.some((c) => c.action === "end")).toBe(true));

test("locals greet people differently", () => {
  const greetings = new Set(Array.from({ length: 30 }, (_, i) => treeFor("local", i, {}).start.say));
  expect(greetings.size).toBeGreaterThan(3);
});

test("choosing a reply moves the conversation on or asks the game to act", () => {
  const tree = treeFor("local", 2, {});
  const asking = tree.start.choices.findIndex((c) => c.next);
  expect(choose(tree, "start", asking).node).toBe(tree.start.choices[asking].next);
  const begging = tree.start.choices.findIndex((c) => c.action === "beg");
  expect(choose(tree, "start", begging)).toEqual({ action: "beg" });
  expect(choose(tree, "start", 99)).toEqual({});
});

test("a dealer says what they sell and lets you buy it", () => {
  const tree = treeFor("dealer", 3, { offer: "LSD", price: 20 });
  const ask = tree.start.choices.find((c) => c.next)!;
  expect(tree[ask.next!].say).toMatch(/LSD/);
  expect(tree[ask.next!].say).toMatch(/£20/);
  expect(tree[ask.next!].choices.some((c) => c.action === "buy")).toBe(true);
});

test("police will tell you if you are in trouble, and being rude to them is noted", () => {
  const tree = treeFor("police", 4, {});
  expect(tree.start.choices.some((c) => c.action === "wanted")).toBe(true);
  expect(tree.start.choices.some((c) => c.action === "insult")).toBe(true);
});

// --- drunk or high: what you say, and what they make of it, depends on what you've had ---
import { SUBSTANCE_IDS } from "../items/substances";

const texts = (t: ReturnType<typeof treeFor>) => Object.values(t).flatMap((n) => [n.say, ...n.choices.map((c) => c.text)]);

test("sober, nothing changes", () =>
  expect(treeFor("local", 5, { mind: { drunk: 0, on: [] } })).toEqual(treeFor("local", 5, {})));

test("drunk, you slur your words and they notice", () => {
  const sober = treeFor("local", 5, {});
  const drunk = treeFor("local", 5, { mind: { drunk: 0.8, on: [] } });
  expect(drunk.start.choices.map((c) => c.text)).not.toEqual(sober.start.choices.map((c) => c.text));
  expect(drunk.start.choices.map((c) => c.text).join(" ")).toMatch(/sh|\*hic\*/i);
  expect(drunk.start.say).not.toBe(sober.start.say);
});

test.each(SUBSTANCE_IDS)("on %s you talk and are answered in a way all its own", (id) => {
  const sober = texts(treeFor("local", 5, {}));
  const high = texts(treeFor("local", 5, { mind: { drunk: 0, on: [id] } }));
  expect(high).not.toEqual(sober);
  for (const other of SUBSTANCE_IDS) {
    if (other !== id) expect(texts(treeFor("local", 5, { mind: { drunk: 0, on: [other] } }))).not.toEqual(high);
  }
});

test.each(["local", "dealer", "police"] as const)("a %s's conversation still works whatever you're on: same replies, same outcomes", (kind) => {
  const ctx = { offer: "LSD", price: 20 };
  const sober = treeFor(kind, 2, ctx);
  for (const id of SUBSTANCE_IDS) {
    const high = treeFor(kind, 2, { ...ctx, mind: { drunk: 0.9, on: [id] } });
    expect(Object.keys(high)).toEqual(Object.keys(sober));
    for (const k of Object.keys(sober)) {
      expect(high[k].choices.map((c) => [c.next, c.action])).toEqual(sober[k].choices.map((c) => [c.next, c.action]));
    }
  }
});

test("the police can tell when you've taken something", () => {
  const t = treeFor("police", 1, { mind: { drunk: 0, on: ["cocaine"] } });
  expect(t.start.say).toMatch(/taken|pupils|eyes|sniff|state/i);
});

test("people at home are startled to see you, and you can always leave", () => {
  for (let seed = 0; seed < 6; seed++) {
    const t = treeFor("resident", seed, {});
    expect(t.start.choices.some((c) => c.action === "end")).toBe(true);
  }
});

test("pub regulars have stories and jokes, and you can stand them a round", () => {
  const t = treeFor("regular", 2, {});
  const words = Object.values(t).map((n) => n.say).join(" ");
  expect(t.story).toBeDefined();
  expect(t.joke).toBeDefined();
  expect(Object.values(t).some((n) => n.choices.some((c) => c.action === "round"))).toBe(true);
  expect(words.length).toBeGreaterThan(200);
});
