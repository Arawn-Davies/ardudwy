import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchAgain } from "./fetchAgain";

const answer = (status: number, headers: Record<string, string> = {}) => new Response(status === 200 ? "scan" : "", { status, headers });

/** The server's answers in turn (an Error: the connection dropped), and when each was asked for, in ms from the first. */
function server(...answers: (Response | Error)[]) {
  const from = Date.now(), asked: number[] = [];
  vi.stubGlobal("fetch", vi.fn(async () => {
    asked.push(Date.now() - from);
    const a = answers.shift()!;
    if (a instanceof Error) throw a;
    return a;
  }));
  return asked;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a file refused while the server's busy is asked for again, later each time, until it comes", async () => {
  const asked = server(answer(503), answer(503), answer(200));
  const got = fetchAgain("a.jpg");
  await vi.runAllTimersAsync();
  expect(await (await got).text()).toBe("scan");
  expect(asked).toHaveLength(3);
  expect(asked[1]).toBeGreaterThanOrEqual(500);
  expect(asked[2] - asked[1]).toBeGreaterThan(asked[1]);
});

test("a dropped connection is tried again too", async () => {
  const asked = server(new TypeError("Failed to fetch"), answer(200));
  const got = fetchAgain("a.jpg");
  await vi.runAllTimersAsync();
  expect((await got).status).toBe(200);
  expect(asked).toHaveLength(2);
});

test("a file that isn't there is asked for once", async () => {
  const asked = server(answer(404), answer(200));
  const got = fetchAgain("a.jpg").catch((e: Error) => e.message);
  await vi.runAllTimersAsync();
  expect(await got).toBe("HTTP 404");
  expect(asked).toHaveLength(1);
});

test("it gives up in the end, and says why", async () => {
  const asked = server(...Array.from({ length: 20 }, () => answer(503)));
  const got = fetchAgain("a.jpg").catch((e: Error) => e.message);
  await vi.runAllTimersAsync();
  expect(await got).toBe("HTTP 503");
  expect(asked).toHaveLength(5);
  expect(asked[4]).toBeLessThan(30_000);
});

test("many refused together don't all come back at the same moment", async () => {
  const asked = server(...Array.from({ length: 8 }, () => answer(503)), ...Array.from({ length: 8 }, () => answer(200)));
  const got = Promise.all(Array.from({ length: 8 }, () => fetchAgain("a.jpg")));
  await vi.runAllTimersAsync();
  await got;
  expect(new Set(asked.slice(8)).size).toBeGreaterThan(4);
});
