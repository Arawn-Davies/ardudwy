import { expect, test } from "vitest";
import { choose, treeFor } from "./dialogue";

const kinds = [
  ["local", {}],
  ["dealer", { offer: "Cocaine", price: 50 }],
  ["police", {}],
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
