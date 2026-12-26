import { expect, it } from "vitest";
import type { InstancedMesh } from "three";
import { finish } from "../shared/slices";
import { buildRoadIndex } from "./roadIndex";
import { roadside, roadSites } from "./roadside";

const road = { id: "test", kind: "secondary", width: 6, points: [0,0, 50,0, 50,50] };

it("warns both approaches on the left, with opposite bends and no bridge posts", () => {
  const sites: { x: number; z: number; kind: number; yaw: number }[] = [];
  roadSites(road, false, s => sites.push(s));
  roadSites({ ...road, bridge: true }, true, s => sites.push(s));
  expect(sites).toHaveLength(2);
  expect(sites[0]).toMatchObject({ x: 18, z: -4.1, kind: 1 });
  expect(Math.sin(sites[0].yaw)).toBeCloseTo(-1);
  expect(sites[1]).toMatchObject({ x: 45.9, z: 32, kind: 0 });
  expect(Math.cos(sites[1].yaw)).toBeCloseTo(1);
});

it("keeps signs in Classic, skips junctions and clears streamed instances", () => {
  const meshes: InstancedMesh[] = [];
  let lush = false;
  const detail = roadside(m => meshes.push(m), () => 0, () => false, () => lush);
  const crossing = { ...road, id: "other", points: [18,-10, 18,10] };
  finish(detail.setRoads([road], buildRoadIndex([road, crossing], 32)));
  detail.update(0,0);
  expect(meshes.map(m => m.count)).toEqual([1,0,0]);
  lush = true;
  detail.update(0,0);
  expect(meshes[2].count).toBeGreaterThan(0);
  finish(detail.setRoads([], buildRoadIndex([], 32)));
  detail.update(0,0);
  expect(meshes.every(m => !m.count)).toBe(true);
});

it("changes sign range without moving the player",()=>{
  const meshes: InstancedMesh[]=[];
  const detail=roadside(m=>meshes.push(m),()=>0,()=>false,()=>true);
  finish(detail.setRoads([road],buildRoadIndex([road],32)));
  detail.update(-180,0,1);
  expect(meshes[1].count).toBe(0);
  detail.update(-180,0,1.5);
  expect(meshes[1].count).toBe(1);
  detail.update(-180,0,0.5);
  expect(meshes[1].count).toBe(0);
});
