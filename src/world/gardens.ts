import * as T from "three";
import { buildPostAndRail } from "./barriers";
import { lineSolids } from "./solids";

export type GardenRow = { northFacing?:boolean; x:number; z:number; slope:number; divisions:number[]; depth:number; rear:number; houseDepth:number };
export function gardenPlots(row:GardenRow) {
  const {x,z,slope,divisions,depth,rear} = row;
  const at = (d:number,u:number) => row.northFacing ? [x+d,z-slope*d-u] : [x+slope*d+u,z+d];
  const fences:number[][] = [], lawns:number[][] = [];
  for (const [start,end] of [[0,depth],[-row.houseDepth-rear,-row.houseDepth]]) {
    for (const d of divisions) fences.push([...at(d,start),...at(d,end)]);
    for (let i=1;i<divisions.length;i++) {
      const a=divisions[i-1], b=divisions[i];
      if (start===0) {
        // Leave a pedestrian gate and a paved strip beside it.
        fences.push([...at(a,end),...at(b-1.45,end)]);
      } else fences.push([...at(a,start),...at(b,start)]);
      lawns.push([a,start,b-(start===0?1.45:0),end]);
    }
  }
  return {fences,lawns,at};
}
export function gardenSolids(rows:GardenRow[]) {
  return rows.flatMap(row=>gardenPlots(row).fences.flatMap(p=>lineSolids(p,0.12)));
}

export function gardens(parent:T.Object3D, rows:GardenRow[], ground:(x:number,z:number)=>number) {
  const active = new Map<GardenRow,T.Group>();
  return (x:number,z:number) => {
    for (const row of rows) {
      const old = active.get(row);
      const distance = Math.hypot(x-row.x,z-row.z);
      if (old) {
        if (distance>350) {
          parent.remove(old);
          for (const m of old.children as T.Mesh<T.BufferGeometry,T.Material>[]) {
            m.geometry.dispose();
            m.material.dispose();
          }
          active.delete(row);
        }
        continue;
      }
      if (!(distance<260)) continue;
      const {fences,lawns,at} = gardenPlots(row);
      const group = new T.Group();
      group.position.set(row.x,0,row.z);
      const fence = buildPostAndRail(fences.map((points,i)=>({id:String(i),kind:"fence",points})),ground);
      group.add(new T.Mesh(fence.translate(-row.x,0,-row.z),new T.MeshStandardMaterial({color:0x896646})));
      const vertices:number[] = [];
      function point(d:number,u:number) {
        const [px,pz]=at(d,u);
        vertices.push(px-row.x,ground(px,pz)+0.055,pz-row.z);
      }
      for (const [a,start,b,end] of lawns)
        for (let d=a;d<b;d++) for (let u=start;u<end;u++) {
          const e=Math.min(b,d+1),v=Math.min(end,u+1);
          point(d,u); point(e,u); point(d,v);
          point(e,u); point(e,v); point(d,v);
        }
      const turf=new T.BufferGeometry();
      turf.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
      turf.computeVertexNormals();
      group.add(new T.Mesh(turf,new T.MeshStandardMaterial({color:0x729445,roughness:1})));
      active.set(row,group);
      parent.add(group);
    }
  };
}
