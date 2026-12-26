import { GOD_DEFAULTS } from "../game/god";
import { refuel } from "../game/fuel";
import * as THREE from "three";
import { expect, test } from "vitest";
import { buildHumanFigure } from "../npc/human";
import { type OnFoot, OPEN_BY, createOnFoot, skidDamage } from "./onFoot";
import type { Walker } from "./walker";

const idle = { forward: 0, right: 0, run: false, jump: false };
const at = (y: number): Walker => ({ pos: new THREE.Vector3(0, y, 0), vy: 0, grounded: y === 0 });
const flat = () => 0;
const open = (x: number, z: number) => ({ x, z });
const DT = 1 / 60;
const go = (f: OnFoot, w: Walker, seconds: number, input = idle, solid: (x: number, z: number) => { x: number; z: number } = open) => {
  let harm = 0;
  for (let t = 0; t < seconds; t += DT) {
    f.step(w, input, 0, DT, flat, solid);
    harm += f.harm();
  }
  return harm;
};

test("thrown out of a car at 60 mph you keep its speed, tumble along the road, are hurt, and get up", () => {
  const f = createOnFoot(), w = at(0);
  f.throwOut(w, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -27 });
  let harm = go(f, w, 0.5);
  expect(w.pos.z).toBeLessThan(-8);
  expect(f.busy()).toBe(true);
  harm += go(f, w, 12);
  expect(w.pos.z).toBeLessThan(-25);
  expect(w.pos.z).toBeGreaterThan(-90);
  expect(harm).toBeGreaterThan(25);
  expect(harm).toBeLessThan(75);
  expect(f.busy()).toBe(false);
  const z = w.pos.z;
  go(f, w, 1);
  expect(w.pos.z).toBeCloseTo(z);
});

test("at a crawl it does no harm; at 110 mph it's the end of you", () => {
  expect(skidDamage(5)).toBe(0);
  expect(skidDamage(14)).toBeLessThan(25);
  expect(skidDamage(50)).toBe(100);
});

test("while you tumble, and get up, you can't walk", () => {
  const f = createOnFoot(), w = at(0);
  f.throwOut(w, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -12 });
  go(f, w, 0.6, { ...idle, right: 1 });
  expect(Math.abs(w.pos.x)).toBeLessThan(1.6); // (only what it moved in the air)
});

test("into a wall: it stops you, and hurts more", () => {
  const wall = (x: number, z: number) => ({ x, z: Math.max(z, -6) });
  const a = createOnFoot(), wa = at(0);
  a.throwOut(wa, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -20 });
  const hit = go(a, wa, 6, idle, wall);
  const b = createOnFoot(), wb = at(0);
  b.throwOut(wb, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -20 });
  expect(hit).toBeGreaterThan(go(b, wb, 6) + 10);
  expect(wa.pos.z).toBeGreaterThan(-6.01);
});

test("out of an aircraft high up: you fall, faster and faster but never past what the air allows", () => {
  const f = createOnFoot(), w = at(2000);
  f.throwOut(w, { x: 0, y: 2000, z: 0 }, { x: 0, y: 0, z: -60 }, true);
  go(f, w, 2);
  expect(f.chute()).toBe("packed");
  expect(w.pos.z).toBeLessThan(-60); // (carried on by its speed)
  go(f, w, 12);
  expect(w.vy).toBeLessThan(-45);
  expect(w.vy).toBeGreaterThan(-62);
});

test("jump opens the parachute; left alone it opens itself in time, and you land unhurt", () => {
  const f = createOnFoot(), w = at(2000);
  f.throwOut(w, { x: 0, y: 2000, z: 0 }, { x: 0, y: 0, z: -40 }, true);
  go(f, w, 1);
  go(f, w, 0.1, { ...idle, jump: true });
  expect(f.chute()).toBe("open");
  const g = createOnFoot(), v = at(400);
  g.throwOut(v, { x: 0, y: 400, z: 0 }, { x: 0, y: 0, z: 0 }, true);
  let opened = 0;
  for (let t = 0; t < 60 && !v.grounded; t += DT) {
    g.step(v, idle, 0, DT, flat, open);
    if (!opened && g.chute() === "open") opened = v.pos.y;
  }
  expect(opened).toBeGreaterThan(OPEN_BY - 5);
  expect(opened).toBeLessThan(OPEN_BY + 5);
  expect(g.harm()).toBe(0);
  expect(g.chute()).toBe("none");
});

test("cut away, it's gone: you fall, and it kills you", () => {
  const f = createOnFoot(), w = at(300);
  f.throwOut(w, { x: 0, y: 300, z: 0 }, { x: 0, y: 0, z: 0 }, true);
  go(f, w, 0.5, { ...idle, jump: true });
  f.ditch();
  expect(f.chute()).toBe("none");
  expect(go(f, w, 12, { ...idle, jump: true })).toBeGreaterThanOrEqual(100);
});

test("a plain hop is just that: no tumble, no harm", () => {
  const f = createOnFoot(), w = at(0);
  f.step(w, { ...idle, jump: true }, 0, DT, flat, open);
  expect(go(f, w, 1.5)).toBe(0);
  expect(w.pos.y).toBe(0);
  expect(f.busy()).toBe(false);
});

test("a jump down of two storeys: you roll out of it", () => {
  const f = createOnFoot(), w = at(5.5);
  let rolled = false;
  for (let t = 0; t < 3; t += DT) {
    f.step(w, idle, 0, DT, flat, open);
    rolled ||= f.busy();
  }
  expect(rolled).toBe(true);
  expect(f.busy()).toBe(false);
});

test("the jetpack: hold jump and up you go; let go and you sink gently, and land unhurt", () => {
  const f = createOnFoot(), w = at(0);
  f.pack.worn = true;
  go(f, w, 3, { ...idle, jump: true });
  expect(w.pos.y).toBeGreaterThan(15);
  expect(f.flying()).toBe(true);
  expect(f.pack.lit).toBeGreaterThan(0.8);
  const harm = go(f, w, 30);
  expect(harm).toBe(0);
  expect(w.pos.y).toBe(0);
  expect(f.flying()).toBe(false);
  expect(f.busy()).toBe(false);
});

test("the jetpack goes where you push, faster running, and drifts to a stop", () => {
  const far = (run: boolean) => {
    const f = createOnFoot(), w = at(0);
    f.pack.worn = true;
    go(f, w, 4, { forward: 1, right: 0, run, jump: true });
    return -w.pos.z;
  };
  expect(far(false)).toBeGreaterThan(25);
  expect(far(true)).toBeGreaterThan(far(false) * 1.5);
});

test("falling from an aircraft with a jetpack on, jump catches you", () => {
  const f = createOnFoot(), w = at(600);
  f.pack.worn = true;
  f.throwOut(w, { x: 0, y: 600, z: 0 }, { x: 0, y: 0, z: -40 }, true);
  go(f, w, 3);
  go(f, w, 4, { ...idle, jump: true });
  expect(w.vy).toBeGreaterThan(0);
  expect(f.chute()).not.toBe("open");
});

test("no jetpack indoors, or swimming", () => {
  for (const no of [{ indoors: true }, { swimming: true }]) {
    const f = createOnFoot(), w = at(0);
    f.pack.worn = true;
    go(f, w, 2, { ...idle, jump: true, ...no });
    expect(w.pos.y).toBeLessThan(1);
  }
});

/** Where each part of the figure is, in the world. */
const parts = (figure: ReturnType<typeof buildHumanFigure>) => {
  figure.group.updateMatrixWorld(true);
  const p = (name: string) => figure.group.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
  return { head: p("head"), torso: p("torso"), leftArm: p("leftArm"), rightArm: p("rightArm"), leftFoot: p("leftAnkle"), rightFoot: p("rightAnkle") };
};
const shown = (f: OnFoot, w: Walker, figure: ReturnType<typeof buildHumanFigure>) => {
  figure.group.position.copy(w.pos);
  figure.animate(0);
  f.pose(figure, 0, DT);
};

test("falling far, you lie face down on the air, arms and legs out", () => {
  const f = createOnFoot(), w = at(3000), figure = buildHumanFigure(1, true, true);
  f.throwOut(w, { x: 0, y: 3000, z: 0 }, { x: 0, y: 0, z: 0 }, true);
  for (let t = 0; t < 6; t += DT) (f.step(w, idle, 0, DT, flat, open), shown(f, w, figure));
  const p = parts(figure);
  expect(Math.abs(p.head.y - p.leftFoot.y)).toBeLessThan(0.7);
  expect(p.head.z).toBeLessThan(p.leftFoot.z - 0.8); // (head first, the way you face)
  expect(p.rightFoot.x - p.leftFoot.x).toBeGreaterThan(0.4);
});

test("tumbling, no part of you is under the road, and afterwards you're stood on it", () => {
  const f = createOnFoot(), w = at(0), figure = buildHumanFigure(1, true, true);
  f.throwOut(w, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -18 });
  let turned = 0;
  for (let t = 0; t < 14; t += DT) {
    f.step(w, idle, 0, DT, flat, open);
    shown(f, w, figure);
    const p = parts(figure);
    for (const [name, at] of Object.entries(p)) expect(at.y, `${name} at ${t.toFixed(2)} s`).toBeGreaterThan(-0.12);
    if (p.head.y < p.torso.y) turned++;
  }
  expect(turned).toBeGreaterThan(20);
  const p = parts(figure);
  expect(p.head.y).toBeCloseTo(1.52, 1);
  expect(p.leftFoot.y).toBeLessThan(0.15);
});

test("nothing jumps from one frame to the next, from the car to stood up again", () => {
  const f = createOnFoot(), w = at(0), figure = buildHumanFigure(1, true, true);
  f.throwOut(w, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -8 });
  let last: ReturnType<typeof parts> | undefined, was = w.pos.clone();
  for (let t = 0; t < 10; t += DT) {
    f.step(w, idle, 0, DT, flat, open);
    shown(f, w, figure);
    const p = parts(figure), moved = w.pos.distanceTo(was);
    if (last && t > 0.1) for (const k of Object.keys(p) as (keyof typeof p)[]) expect(p[k].distanceTo(last[k]) - moved, `${k} at ${t.toFixed(2)} s`).toBeLessThan(0.34);
    last = p;
    was = w.pos.clone();
  }
});

test.each([30, 60, 120])("god mode finishes a landing roll in 0.4 seconds at %i fps", (fps) => {
  const f = createOnFoot(), w = at(5.5);
  f.fastLanding = true;
  const step = () => f.step(w, idle, 0, 1 / fps, flat, open);
  for (let i = 0; i < fps * 2 && !w.grounded; i++) step();
  expect(f.busy()).toBe(true);
  let frames = 1;
  while (f.busy() && frames < fps) {
    step();
    frames++;
  }
  expect(frames / fps).toBeGreaterThanOrEqual(0.38);
  expect(frames / fps).toBeLessThanOrEqual(0.44);
  expect(f.busy()).toBe(false);
});

test("an ejection seat launches from runway height and deploys at the apex", () => {
  const f = createOnFoot(), w = at(0);
  f.throwOut(w,{x:0,y:3,z:0},{x:0,y:26,z:-35},true);
  f.eject();
  go(f,w,0.5);
  expect(w.pos.y).toBeGreaterThan(10);
  expect(f.chute()).toBe("packed");
  go(f,w,2.6);
  expect(f.chute()).toBe("open");
});

test("releasing a flying jetpack packs a chute, cutting it at height is fatal", () => {
  const f = createOnFoot(), w = at(150);
  f.wear();
  go(f,w,0.1,{...idle,jump:true});
  expect(f.flying()).toBe(true);
  f.wear();
  expect(f.chute()).toBe("packed");
  go(f,w,0.1);
  go(f,w,0.1,{...idle,jump:true});
  expect(f.chute()).toBe("open");
  f.ditch();
  expect(go(f,w,12)).toBeGreaterThanOrEqual(100);
});

test("a snag holds until cut and a short drop only bruises", () => {
  const f = createOnFoot(), w = at(80);
  f.throwOut(w,w.pos,{x:0,y:0,z:0},true);
  go(f,w,0.1,{...idle,jump:true});
  w.pos.y = 6;
  expect(f.snag()).toBe(true);
  go(f,w,2);
  expect(w.pos.y).toBe(6);
  f.ditch();
  expect(go(f,w,3)).toBe(2);
});

test("jetpack fuel, boost and vehicle power use the vehicle rules", () => {
  const fly = (on: boolean, carPower: number, unlimited = false) => {
    const f = createOnFoot(), w = at(0);
    f.wear();
    f.vehicleRules({ ...GOD_DEFAULTS, on, carPower, infiniteFuel: unlimited, infiniteNitrous: unlimited });
    go(f, w, 2, { ...idle, forward: 1, jump: true, run: true });
    return { f, w };
  };
  const normal = fly(false, 6, true);
  expect(normal.f.pack.fuel).toBeLessThan(1);
  expect(normal.f.pack.nitrous).toBeLessThan(1);
  expect(normal.f.pack.boosting).toBe(true);
  expect(refuel(normal.f.pack, { cash: 50 }, GOD_DEFAULTS)).toContain("Stop");
  const fast = fly(true, 6, true);
  expect(fast.w.pos.y).toBeGreaterThan(normal.w.pos.y);
  expect(-fast.w.pos.z).toBeGreaterThan(-normal.w.pos.z);
  expect(fast.f.pack.fuel).toBe(1);
  expect(fast.f.pack.nitrous).toBe(1);
});

test("an empty jetpack loses thrust, offers a parachute and can refuel after landing", () => {
  const f = createOnFoot(), w = at(0);
  f.wear();
  go(f,w,5,{...idle,jump:true});
  f.pack.fuel = 0;
  go(f,w,2,{...idle,jump:true});
  expect(f.flying()).toBe(false);
  expect(f.chute()).toBe("open");
  go(f,w,35);
  expect(w.grounded).toBe(true);
  const wallet = {cash: 50};
  expect(refuel(f.pack,wallet,GOD_DEFAULTS)).toContain("Refuelled");
  expect(f.pack.fuel).toBe(1);
  expect(wallet.cash).toBe(25);
});

test("8x jetpack reaches full cruise and boost speed and checks thin obstacles at 30 fps", () => {
  const f = createOnFoot(), w = at(0);
  f.wear();
  f.vehicleRules({ ...GOD_DEFAULTS, on: true, carPower: 8, infiniteNitrous: true });
  const fly = (run: boolean) => {
    const input = { ...idle, forward: 1, jump: true, run };
    go(f, w, 2, input);
    const before = w.pos.z;
    f.step(w, input, 0, 1 / 30, flat, open);
    return (before - w.pos.z) * 30;
  };
  expect(fly(false)).toBeCloseTo(112);
  expect(fly(true)).toBeCloseTo(256);
  const wall = w.pos.z - 3.5;
  f.step(w, { ...idle, forward: 1, jump: true, run: true }, 0, 1 / 30, flat,
    (x,z) => ({ x, z: z < wall && z > wall - 0.36 ? wall : z }));
  expect(w.pos.z).toBeGreaterThanOrEqual(wall);
  go(f, w, 2, { ...idle, jump: true });
  const stopped = w.pos.z;
  go(f, w, 0.5, { ...idle, jump: true });
  expect(w.pos.z).toBeCloseTo(stopped);
});

test.each([30, 60])("death collapses, stays prone and resets on respawn at %i fps", fps => {
  const f = createOnFoot(), w = at(0), figure = buildHumanFigure(1, true, true);
  const frame = (yaw: number) => {
    f.step(w, idle, yaw, 1 / fps, flat, open);
    figure.group.position.copy(w.pos);
    figure.animate(0);
    f.pose(figure, yaw, 1 / fps);
    return parts(figure).head;
  };
  const upright = frame(0);
  f.limp = true;
  for (let i = 1; i < fps / 2; i++) frame(0);
  const midway = frame(0);
  for (let i = 0; i < fps; i++) frame(1);
  const prone = frame(1);
  expect(midway.y).toBeLessThan(upright.y - 0.25);
  expect(midway.y).toBeGreaterThan(prone.y + 0.1);
  expect(prone.y).toBeLessThan(0.4);
  for (let i = 0; i < 3 * fps; i++) frame(2);
  expect(frame(2).distanceTo(prone)).toBeLessThan(0.001);
  f.reset();
  expect(frame(0).y).toBeCloseTo(upright.y);
});
