import { expect, test } from "vitest";
import { createPlayer } from "./port";

const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
const flat = () => 10;
const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };

test("on-foot scrolling eases in and back out without moving the player", () => {
  const player = createPlayer(0, 0, flat, places);
  const frame = (key?: string, lb = false) => player.step({ ...still, lb, keysPressed: key ? [key] : [] }, 1/60);
  const start = frame();
  expect(frame("wheelUp", true).camera.z).toBeCloseTo(start.camera.z);
  const first = frame("wheelUp").camera.z;
  expect(first).toBeLessThan(start.camera.z);
  for (let i=0; i<60; i++) frame();
  expect(frame().camera.z).toBeLessThan(first);
  frame("wheelDown");
  for (let i=0; i<60; i++) frame();
  const end = frame();
  expect(end.camera.z).toBeCloseTo(start.camera.z);
  expect(end.z).toBe(start.z);
});

test("D goes to the camera's right without turning it at first; the mouse turns it; aiming keeps the strafe",()=>{
  const player=createPlayer(0,0,flat,places);
  const frame=(keysHeld:string[],mouseX=0,mouseY=0)=>player.step({...still,keysHeld,mouseX,mouseY},1/60);
  const start=frame([]);
  let v=start;
  for(let i=0;i<30;i++) v=frame(["right"]);
  expect(v.yaw).toBeCloseTo(start.yaw);
  expect(v.x).toBeGreaterThan(start.x+0.5);
  expect(v.z).toBeCloseTo(start.z);
  for(let i=0;i<120;i++) v=frame(["right"]);
  expect(v.yaw).toBeCloseTo(start.yaw); // (walking, along a wall's top say, never)
  for(let i=0;i<120;i++) v=player.step({...still,moveX:1,run:true},1/60);
  expect(v.yaw).toBeLessThan(start.yaw); // (left alone, it comes round behind)
  expect(frame([]).yaw).toBeCloseTo(v.yaw);
  const aim=frame(["aim","left"],12,8);
  expect(aim.yaw).toBeLessThan(v.yaw);
  expect(aim.pitch).toBeLessThan(v.pitch);
  expect(frame(["aim","left"]).yaw).toBeCloseTo(aim.yaw);
  expect(frame(["lookLeft"]).yaw).toBeGreaterThan(aim.yaw); // (the arrows turn the same view)
});

test("a look round with the mouse, driving, holds when the mouse stops",()=>{
  const player=createPlayer(0,0,flat,places);
  const start=player.step({...still,use:true},1/60);
  expect(start.mode).toBe("drive");
  const turned=player.step({...still,mouseX:300},1/60);
  let end=turned;
  for(let i=0;i<60;i++) end=player.step(still,1/60);
  expect(Math.abs(turned.yaw-start.yaw)).toBeGreaterThan(0.4);
  expect(end.yaw).toBeCloseTo(turned.yaw);
});

test.each([["the arrows",{keysHeld:["lookLeft"]}],["the mouse",{mouseX:-25}],["the stick",{lookX:-0.8}]])("looked round with %s, W goes where the camera points from its first frame",(_,look)=>{
  const player=createPlayer(0,0,flat,places);
  let from=player.step(still,1/60);
  for(let i=0;i<45;i++) from=player.step({...still,...look},1/60);
  for(let i=0;i<30;i++) from=player.step(still,1/60);
  const cx=from.target.x-from.camera.x, cz=from.target.z-from.camera.z, c=Math.hypot(cx,cz);
  expect(cx/c).toBeLessThan(-0.3); // (turned well round to the left)
  const to=player.step({...still,keysHeld:["forward"]},1/60);
  const mx=to.x-from.x, mz=to.z-from.z, m=Math.hypot(mx,mz);
  expect(m).toBeGreaterThan(0.03); // (at a walk at once)
  expect((mx*cx+mz*cz)/(m*c)).toBeGreaterThan(0.9999);
  expect(to.yaw).toBeCloseTo(from.yaw);
});

test("releasing the arrows keeps a car camera offset after the stick settles",()=>{
  const player=createPlayer(0,0,flat,places);
  const start=player.step({...still,use:true},1/60);
  expect(start.mode).toBe("drive");
  let turned=start;
  for(let i=0;i<30;i++) turned=player.step({...still,keyLookX:1},1/60);
  expect(Math.abs(turned.yaw-start.yaw)).toBeGreaterThan(0.9);
  let end=turned;
  for(let i=0;i<120;i++) end=player.step(still,1/60);
  expect(end.yaw).toBeCloseTo(turned.yaw);
});
