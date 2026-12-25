import { expect, test, vi } from "vitest";
import { runSteps, spreadJob, spreadSteps } from "./layoutRun";

const trace: string[] = [];
const steps = () => [
  () => void trace.push("a"),
  function* () {
    trace.push("b1");
    yield;
    trace.push("b2");
    yield;
    trace.push("b3");
  },
  () => void trace.push("c"),
];

test("all at once (the start, before any frame): every step and every part of one, in order", () => {
  trace.length = 0;
  runSteps(steps());
  expect(trace).toEqual(["a", "b1", "b2", "b3", "c"]);
});

test("spread (a sector come as you go): a frame between steps, and between the parts of a step that yields", async () => {
  trace.length = 0;
  await spreadSteps(steps(), async () => void trace.push("|"));
  expect(trace).toEqual(["a", "|", "b1", "|", "b2", "|", "b3", "|", "c", "|"]);
});

test("spread with a budget, a frame is drawn when that much time's gone, not at every part", async () => {
  let clock = 0;
  const now = vi.spyOn(performance, "now").mockImplementation(() => clock);
  const trace: string[] = [];
  const work = (name: string, ms: number, parts: number) =>
    function* () {
      for (let i = 0; i < parts; i++) {
        clock += ms;
        trace.push(name);
        yield;
      }
    };
  await spreadSteps([work("a", 2, 5), work("b", 9, 2), () => void ((clock += 1), trace.push("c"))], async () => void trace.push("|"), undefined, 6);
  now.mockRestore();
  expect(trace.join("")).toBe("aaa|aab|b|c|"); // (and one at the end: what was laid out is drawn)
});

test("one job spread: a frame each time the budget's spent, and what it returns at the end", async () => {
  let clock = 0, frames = 0;
  const now = vi.spyOn(performance, "now").mockImplementation(() => clock);
  const job = function* () {
    for (let i = 0; i < 10; i++) {
      clock += 2;
      yield;
    }
    return "laid";
  };
  const got = await spreadJob(job(), async () => void frames++, 6);
  now.mockRestore();
  expect([got, frames]).toEqual(["laid", 3]);
});
