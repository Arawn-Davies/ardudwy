import { expect, test } from "vitest";
import { SEA_LEVEL } from "../shared/look";
import { REGION_API } from "./api";
import { region } from "./active";

test("the default region is Gogledd Cymru, served from its own path", () => {
  const r = region();
  expect(r.api).toBe(REGION_API);
  expect(r.id).toBe("gogledd-cymru");
  expect(r.names).toEqual({ en: "North Wales", cy: "Gogledd Cymru" });
  expect(r.worldPath).toBe("regions/gogledd-cymru/");
  expect(r.seaLevel).toBe(0.4);
  expect(SEA_LEVEL).toBe(r.seaLevel);
  // south-west of the castle, level with its towers, looking north-east at it
  expect(r.start).toEqual({ x: -250, z: 250, y: 75, yaw: -Math.PI / 4, pitch: -0.05 });
});

test("the address picks the region by its id; an unknown one falls back to the default, with a warning", async () => {
  const { regionFrom, PACKS } = await import("./active");
  expect(Object.keys(PACKS)).toContain("gogledd-cymru");
  expect(regionFrom("").id).toBe("gogledd-cymru");
  expect(regionFrom("?region=gogledd-cymru&at=1,2").id).toBe("gogledd-cymru");
  const warned: string[] = [];
  expect(regionFrom("?region=nowhere-land", (m) => warned.push(m)).id).toBe("gogledd-cymru");
  expect(warned.join()).toMatch(/nowhere-land/);
  // (names every object has: never taken for a pack, or the page loads nothing)
  for (const id of ["__proto__", "constructor", "toString"]) expect(regionFrom(`?region=${id}`, () => {}).id).toBe("gogledd-cymru");
});

test("the region is read from the address without URLSearchParams (QuickJS, the native ports' engine, has none)", async () => {
  const { regionFrom } = await import("./active");
  const kept = globalThis.URLSearchParams;
  // @ts-expect-error: as QuickJS has it
  delete globalThis.URLSearchParams;
  try {
    expect(regionFrom("").id).toBe("gogledd-cymru");
    expect(regionFrom("?a=1&region=gogledd-cymru").id).toBe("gogledd-cymru");
    expect(regionFrom("?region=nowhere", () => {}).id).toBe("gogledd-cymru");
  } finally {
    globalThis.URLSearchParams = kept;
  }
});

test("a page plays the whole map the region it names is on, beginning in that region", async () => {
  const { opened, PACKS } = await import("./active");
  const whole = opened("", null);
  expect(whole.region.id).toBe("gogledd-cymru");
  expect(whole.region.joins?.map((j) => j.region)).toEqual(["y-gororau", "leicestershire"]);
  expect(whole.region.landmarks).toHaveLength(2);
  expect(whole.region.neighbours).toEqual([]);
  expect(whole.start).toEqual(PACKS["gogledd-cymru"].start);
  const east = opened("?region=leicestershire", null);
  expect(east.region).toEqual(whole.region);
  expect(east.from).toBe("leicestershire");
  // (Leicester's Clock Tower, 32 squares east and 2 south of where its own map has it)
  expect(east.start).toEqual({ ...PACKS.leicestershire.start, x: 131072 - 1226, z: 8192 + 5384 });
  // (and so for a game last left there, when it was a map of its own)
  expect(opened("", "leicestershire").from).toBe("leicestershire");
  expect(opened("?region=gogledd-cymru", "leicestershire").from).toBe("gogledd-cymru");
});

test("a region on its own, as the bake bakes it", async () => {
  const { opened, PACKS } = await import("./active");
  const r = opened("?region=leicestershire&alone", null);
  expect(r.region).toBe(PACKS.leicestershire);
  expect(r.start).toEqual(PACKS.leicestershire.start);
});

test("where you're put down in each region of the map", async () => {
  const { walkingStart, PACKS } = await import("./active");
  expect(walkingStart("gogledd-cymru")).toEqual(PACKS["gogledd-cymru"].walkStart);
  expect(walkingStart("leicestershire")).toMatchObject({ x: 129846, z: 13576 });
});

test("the region others are joined on to, by itself, has none joined", async () => {
  const { opened, PACKS } = await import("./active");
  const r = opened("?region=gogledd-cymru&alone", null);
  expect(r.region.id).toBe("gogledd-cymru");
  expect(r.region.joins ?? []).toEqual([]);
  expect(opened("?alone", null).region.joins ?? []).toEqual([]);
  expect(PACKS["gogledd-cymru"].joins?.length).toBeGreaterThan(0); // (the pack itself still says what's joined)
});
