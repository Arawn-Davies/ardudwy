import * as T from "three";
import { expect, test } from "vitest";
import { leicestershire } from "../../regions/leicestershire";
import { infillBlocks } from "./infill";
import { parseBuildings } from "../world/buildings";

test("West Knighton blocks have finite geometry, load once and stay clear of spawn", () => {
  const list = parseBuildings({buildings:leicestershire.infill});
  expect(new Set(list.map(b=>b.id)).size).toBe(list.length);
  const parent = new T.Group();
  const load = infillBlocks(parent,list);
  load(leicestershire.start.x,leicestershire.start.z);
  expect(parent.children.length).toBe(0);
  for (const b of list) load(b.points[0],b.points[1]);
  const count = parent.children.length;
  expect(count).toBeGreaterThan(0);
  for (const b of list) load(b.points[0],b.points[1]);
  expect(parent.children.length).toBe(count);
  parent.traverse(o=>{
    if (o instanceof T.Mesh) expect(o.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
  });
});
