import * as T from "three";
import { buildBuildingGeometries, type Building } from "../world/buildings";
import { buildFacadeGeometries, facadeLayout } from "../world/facades";

/** Small, region-supplied additions for existing native world packs.
 * Keep collision live, and build at most one visible block per frame. */
export function infillBlocks(parent:T.Group, buildings:Building[]) {
  const groups = new Map<string,Building[]>();
  for (const b of buildings) {
    const key = Math.floor(b.points[0]/128)+"_"+Math.floor(b.points[1]/128);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key)!.push(b);
  }
  const pending = [...groups.values()];
  const surface = new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
  const wall = surface.clone(), roof = surface.clone();
  wall.userData.worldLook = "wall";
  roof.userData.worldLook = "roof";
  const glass = new T.MeshStandardMaterial({color:0x334656,roughness:0.12,side:T.DoubleSide});
  const trim = new T.MeshStandardMaterial({color:0xe1ded3,side:T.DoubleSide});
  return (x:number,z:number) => {
    const i = pending.findIndex(([b])=>Math.hypot(b.points[0]-x,b.points[1]-z)<550);
    if (i < 0) return;
    const [list] = pending.splice(i,1);
    const group = new T.Group();
    const [cx,cz] = list[0].points;
    group.position.set(cx,0,cz);
    group.userData.cullRadius = 0;
    const ground = () => -Infinity; // floorLevel starts at each measured base.
    const {walls,roofs,stacks} = buildBuildingGeometries(list,2.5,b=>facadeLayout(b,()=>b.base).windows);
    const facade = buildFacadeGeometries(list,ground);
    for (const g of [walls,roofs,stacks,facade.glass,facade.frames,facade.doors]) {
      if (!g.attributes.position.count) continue;
      group.add(new T.Mesh(g.translate(-cx,0,-cz),
        g===walls || g===stacks ? wall : g===roofs ? roof : g===facade.glass ? glass : g===facade.frames ? trim : surface));
    }
    parent.add(group);
  };
}
