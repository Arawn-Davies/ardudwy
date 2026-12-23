import { expect, test } from "vitest";
import { DWELL, LINE_SPEED, newTrain, parseRailway, roadAt, roadOf, stationSpot, stepTrain, trackAt, trimRailway } from "./railway";

// a straight line 3 km long, north to south, stations at 500 m and 2000 m
const rail = parseRailway({
  line: [0, 0, 0, 1000, 0, 3000],
  stations: [
    { name: "Gogledd", x: 5, z: 500 },
    { name: "De", x: -4, z: 2000 },
  ],
  platforms: [], platformWidths: [],
  crossings: [],
});

test("a point along the line, and the way it runs", () => {
  expect(rail.length).toBeCloseTo(3000);
  const p = trackAt(rail, 1500);
  expect(p.x).toBeCloseTo(0);
  expect(p.z).toBeCloseTo(1500);
  expect(Math.cos(p.heading)).toBeCloseTo(-1); // facing south (+z): heading ±π
});

test("stations sit at their distance along the line", () => {
  expect(rail.stations.map((s) => Math.round(s.along))).toEqual([500, 2000]);
});

test("a train gets up to line speed, then slows and stops at the next station's platform", () => {
  const t = newTrain(0, 1);
  let top = 0;
  let stoppedAt: number | undefined;
  for (let i = 0; i < 2000 && stoppedAt === undefined; i++) {
    const ev = stepTrain(t, rail, 0.1);
    top = Math.max(top, t.speed);
    if (ev?.arrived) stoppedAt = t.along;
  }
  expect(top).toBeLessThanOrEqual(LINE_SPEED + 1e-6);
  expect(top).toBeGreaterThan(LINE_SPEED * 0.6);
  expect(Math.abs(stoppedAt! - 500)).toBeLessThan(3);
  expect(t.speed).toBe(0);
});

test("it waits at the station, then goes on to the next", () => {
  const t = newTrain(0, 1);
  let arrivals: string[] = [];
  for (let i = 0; i < 6000; i++) {
    const ev = stepTrain(t, rail, 0.1);
    if (ev?.arrived) arrivals.push(ev.arrived);
    if (arrivals.length === 1 && ev?.departed) expect(t.waited).toBeGreaterThanOrEqual(DWELL - 0.11);
  }
  expect(arrivals.slice(0, 2)).toEqual(["Gogledd", "De"]);
});

test("at the end of the line it turns back", () => {
  const t = newTrain(2900, 1);
  let turned = false;
  for (let i = 0; i < 3000; i++) {
    stepTrain(t, rail, 0.1);
    if (t.dir === -1) turned = true;
    expect(t.along).toBeGreaterThanOrEqual(0);
    expect(t.along).toBeLessThanOrEqual(3000);
  }
  expect(turned).toBe(true);
});


test("the line is trimmed to the stations in the world, and a little beyond the end ones", () => {
  const r = parseRailway({
    line: [0, 0, 1000, 0, 2000, 0, 3000, 0],
    stations: [
      { name: "Off the map", x: 100, z: 0 },
      { name: "A", x: 1200, z: 0 },
      { name: "B", x: 2500, z: 0 },
    ],
  });
  const t = trimRailway(r, (x) => x > 900, 200);
  expect(t.stations.map((s) => s.name)).toEqual(["A", "B"]);
  expect(t.points[0]).toBeCloseTo(1000, 3);
  expect(t.points[t.points.length - 2]).toBeCloseTo(2700, 3);
  expect(t.stations[0].along).toBeCloseTo(200, 3);
  expect(t.length).toBeCloseTo(1700, 3);
});

test("a platform mapped over the near rail is moved off the track, clear of the train's side", async () => {
  const { clearOfTrack, PLATFORM_WIDTH } = await import("./railway");
  const line = [0, 0, 0, -200]; // the track, north along z
  const over = clearOfTrack([1, -50, 1, -150], line); // its centre 1 m off: its edge was over the rail
  for (let i = 0; i < over.length; i += 2) expect(over[i] - PLATFORM_WIDTH / 2).toBeGreaterThanOrEqual(1.4); // (half the 2.8 m train)
  expect(over[1]).toBe(-50);
  const clear = [4, -50, 4, -150];
  expect(clearOfTrack(clear, line)).toEqual(clear); // already clear: untouched
  const west = clearOfTrack([-0.5, -50, -0.5, -150], line); // on the other side: moved that way
  expect(west[0]).toBeLessThan(-2.6);
});

test("a platform has a slope up at each end: on the ground at its foot, full height on the platform", async () => {
  const { platformEnds, platformRise, PLATFORM_RAMP } = await import("./railway");
  const ends = platformEnds([0, 0, 0, -100]);
  expect(platformRise(ends, 0, PLATFORM_RAMP - 0.01)).toBeLessThan(0.01); // the foot, 4 m beyond the south end
  expect(platformRise(ends, 0, PLATFORM_RAMP / 2)).toBeCloseTo(0.5, 1);
  expect(platformRise(ends, 0, -50)).toBe(1);
  expect(platformRise(ends, 0, -100 - PLATFORM_RAMP / 2)).toBeCloseTo(0.5, 1);
});

test("a platform mapped as an outline becomes a line down its middle, as wide as it is; and stays so when the railway is trimmed", async () => {
  const { parseRailway, trimRailway } = await import("./railway");
  // a 4 m by 60 m outline, its near side 3 m from the track (x = 0)
  const outline = [3, -20, 7, -20, 7, -80, 3, -80, 3, -20];
  const r = parseRailway({ line: [0, 0, 0, -200], stations: [{ name: "A", x: 6, z: -50 }, { name: "B", x: 6, z: -150 }], platforms: [outline] });
  expect(r.platformWidths[0]).toBeCloseTo(4, 1);
  for (let i = 0; i < r.platforms[0].length; i += 2) expect(r.platforms[0][i]).toBeCloseTo(5, 1); // its middle
  const t = trimRailway(r, () => true);
  expect(t.platformWidths[0]).toBeCloseTo(4, 1);
  expect(t.platforms[0]).toEqual(r.platforms[0]);
});

// a straight line running north (z falling) with a loop 3.4 m to its east between along 100 and 300, and a siding
const looped = {
  line: [0, 0, 0, -400],
  stations: [{ name: "A", x: -5, z: -200 }, { name: "B", x: -5, z: -380 }],
  loops: [{ points: [0, -100, 3.4, -120, 3.4, -280, 0, -300], ref: "Down Loop" }],
  sidings: [[0, -350, 10, -390]],
};

test("a loop is read with its junctions along the line, its length and its ref", () => {
  const r = parseRailway(looped);
  expect(r.loops).toHaveLength(1);
  expect(r.loops[0].from).toBeCloseTo(100, 0);
  expect(r.loops[0].to).toBeCloseTo(300, 0);
  expect(r.loops[0].ref).toBe("Down Loop");
  expect(r.loops[0].length).toBeGreaterThan(200);
  expect(r.sidings).toHaveLength(1);
});

test("a loop drawn the other way round is read the same", () => {
  const back = { ...looped, loops: [{ points: [0, -300, 3.4, -280, 3.4, -120, 0, -100], ref: "" }] };
  const r = parseRailway(back);
  expect(r.loops[0].from).toBeCloseTo(100, 0);
  expect(roadAt(r, 101, 0).z).toBeCloseTo(-101, 0);
});

test("trains keep left: each direction takes its own road through a loop", () => {
  const r = parseRailway(looped);
  // running north (dir 1 here), east is on the right: the loop is the other direction's
  expect(r.loops[0].left).toBe(-1);
  expect(roadOf(r, 200, -1)).toBe(0);
  expect(roadOf(r, 200, 1)).toBe(-1);
  expect([roadOf(r, 50, 1), roadOf(r, 50, -1)]).toEqual([-1, -1]);
});

test("a train switches onto a loop road and back without a jump", () => {
  const r = parseRailway(looped);
  const road = (a: number) => (a > 100 && a < 300 ? 0 : -1); // (on the loop road between the junctions)
  for (const a of [99, 99.5, 100, 100.5, 101, 299, 299.5, 300, 300.5, 301]) {
    const p = roadAt(r, a, road(a)), q = roadAt(r, a + 0.5, road(a + 0.5));
    expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(1);
  }
  expect(roadAt(r, 200, 0).x).toBeCloseTo(3.4, 1);
  expect(roadAt(r, 200, -1).x).toBeCloseTo(0, 5);
});

test("a platform beside the loop road is cleared from that road, not from the main line", () => {
  const r = parseRailway({ ...looped, platforms: [[5.5, -150, 5.5, -250]] });
  for (let i = 0; i < r.platforms[0].length; i += 2) expect(r.platforms[0][i] - 3.4).toBeGreaterThanOrEqual(1.45 + 1.2 - 0.01);
});

test("stationSpot stands on the station's platform, its side away from the track", () => {
  const r = parseRailway({ ...looped, platforms: [[-4, -150, -4, -250]] });
  const s = stationSpot(r, r.stations[0]);
  expect(s.x).toBeLessThan(-2.5);
  expect(s.side).toBe(-1);
});

test("trimRailway keeps a loop whole", () => {
  const r = parseRailway(looped);
  const t = trimRailway(r, (_x, z) => z < -190, 20); // (A at along 200 and B at 380: from 180, inside the loop)
  expect(t.loops).toHaveLength(1);
  expect(t.loops[0].length).toBeCloseTo(r.loops[0].length, 0);
  expect(t.sidings).toHaveLength(1);
});

// the built world's railway (public/world is built by the pipeline, not kept in git: checked where it's there)
const realRailway = Object.values(import.meta.glob("../../public/regions/gogledd-cymru/railway.json", { eager: true, import: "default" }))[0];
test.skipIf(!realRailway)("the real railway: Porthmadog's, Harlech's and Barmouth's loops, about 3.4 m apart, down trains on the Down Loop", () => {
  const r = parseRailway(realRailway);
  expect(r.loops).toHaveLength(3);
  expect(r.sidings.length).toBeGreaterThanOrEqual(1);
  for (const [k, l] of r.loops.entries()) {
    expect(l.length).toBeGreaterThan(330);
    expect(l.length).toBeLessThan(k === 2 ? 560 : 420); // (Barmouth's is the long one, ≈540 m)
    const mid = roadAt(r, (l.from + l.to) / 2, k), main = trackAt(r, (l.from + l.to) / 2);
    expect(Math.hypot(mid.x - main.x, mid.z - main.z)).toBeGreaterThan(2.5);
    expect(Math.hypot(mid.x - main.x, mid.z - main.z)).toBeLessThan(5);
    // the loop road is used by the direction it's on the left of; down trains (towards Pwllheli: dir -1) on the Down Loop
    expect(l.ref === "Down Loop" ? l.left : -l.left).toBe(-1);
  }
});

test("a train brakes to a stand at its limit, and goes on when the limit moves", () => {
  const r = parseRailway({ line: [0, 0, 0, -5000], stations: [{ name: "A", x: 0, z: 0 }, { name: "B", x: 0, z: -5000 }] });
  const t = newTrain(10, 1);
  for (let i = 0; i < 4000; i++) stepTrain(t, r, 0.1, 1000);
  expect(t.along).toBeLessThanOrEqual(1000);
  expect(t.along).toBeGreaterThan(990);
  expect(t.speed).toBe(0);
  expect(t.at).toBeUndefined();
  expect(t.waiting).toBe(0);
  for (let i = 0; i < 600; i++) stepTrain(t, r, 0.1, 4000);
  expect(t.along).toBeGreaterThan(1050);
});

test("a limit beyond the next station changes nothing; one at the train's own place holds it there", () => {
  const r = parseRailway({ line: [0, 0, 0, -5000], stations: [{ name: "A", x: 0, z: 0 }, { name: "B", x: 0, z: -5000 }] });
  const a = newTrain(10, 1), b = newTrain(10, 1), held = newTrain(10, 1);
  for (let i = 0; i < 600; i++) (stepTrain(a, r, 0.1), stepTrain(b, r, 0.1, 6000), stepTrain(held, r, 0.1, 10));
  expect(b.along).toBeCloseTo(a.along, 5);
  expect(held.along).toBe(10);
  expect(held.speed).toBe(0);
});

test("a region with no railway (its file's line empty, as the pipeline writes it) has none: not a broken file", async () => {
  const { hasRailway } = await import("./railway");
  expect(hasRailway({ line: [], stations: [], platforms: [] })).toBe(false);
  expect(hasRailway({})).toBe(false);
  expect(hasRailway(null)).toBe(false);
  expect(hasRailway({ line: [0, 0, 100, 0], stations: [] })).toBe(true);
});

test("nearest track matches a full scan across block boundaries, bends and duplicate points",async()=>{
  const {trackOf,nearestAlong}=await import("./railway");
  const pts:number[]=[];
  for(let k=0;k<260;k++){
    const i=k===128?127:k;
    pts.push(130*Math.sin(i/11),100*Math.cos(i/13));
  }
  const r=trackOf(pts);
  for(let k=0;k<300;k++){
    const x=170*Math.cos(k*3),z=160*Math.sin(k*5);
    let best=Infinity, along=0;
    for(let j=0;j<r.at.length-1;j++){
      const i=2*j, dx=x-pts[i], dz=z-pts[i+1], a=pts[i+2]-pts[i], b=pts[i+3]-pts[i+1];
      const t=Math.min(1,Math.max(0,(dx*a+dz*b)/(a*a+b*b||1)));
      const d=Math.hypot(dx-a*t,dz-b*t);
      if(d<best){best=d;along=r.at[j]+t*Math.hypot(a,b);}
    }
    expect(nearestAlong(r,x,z)).toBeCloseTo(along,7);
  }
  expect(trackAt(trackOf([0,0,1,0,1,1]),1).heading).toBeCloseTo(-Math.PI/2);
});
