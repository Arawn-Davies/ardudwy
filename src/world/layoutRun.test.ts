import { expect, test } from "vitest";
import { runSteps, spreadSteps } from "./layoutRun";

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
