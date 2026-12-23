import { expect, test } from "vitest";
import { bedAt, cutRailBed } from "./railBed";
import { leicestershire } from "../../regions/leicestershire";
import { trackGeometry } from "./trackMesh";
import { trackOf } from "./railway";

test("both full ballast widths clear the bank through the bridge approaches",()=>{
  const profile=leicestershire.railProfile!;
  for(const [x,z] of [[-773.58,9672],[-769.71,9672],[-760.57,9760],[-756.2,9760]]) {
    const grade=bedAt(profile,x,z,80,true);
    expect(grade).toBeLessThan(75);
    for(const edge of [-1.6,1.6]) expect(bedAt(profile,x+edge,z,78)).toBeCloseTo(grade);
    expect(bedAt(profile,x+20,z,78)).toBe(78);
  }
});

test("the cutting agrees across the terrain tile seam",()=>{
  const profile=leicestershire.railProfile!;
  const left=new Float32Array(129*129).fill(79),right=left.slice();
  cutRailBed(profile,-1024,9472,129,2,left);
  cutRailBed(profile,-768,9472,129,2,right);
  expect(left[125*129+128]).toBeCloseTo(73.92);
  for(let j=0;j<129;j++) expect(left[j*129+128]).toBe(right[j*129]);
});

test("rails and ballast reach the end of a short streamed run",()=>{
  const g=trackGeometry([trackOf([0,0,0,2])],()=>5);
  for(const a of [g.ballast,g.rails]) expect(Math.max(...a.filter((_,i)=>i%3===2))).toBe(2);
});
