import * as T from "three";
import { closeDetail } from "../render/closeDetail";
import { lineSolids } from "./solids";

/** Origin and unit tangent along a house wall. Depth runs out into the plot. */
export type GardenRow = { front?:boolean; x:number; z:number; dx:number; dz:number; width:number; depth:number };
type Point = [number,number];
const PATH = 1.3;
export function gardenPlots({x,z,dx,dz,width,depth,front}:GardenRow) {
  const at = (s:number,t:number):Point => [x+dx*s+dz*t,z+dz*s-dx*t];
  const drive = front ? Math.min(2.8,width*.48) : 1.2;
  const gate = (width-drive)/2;
  // (behind the houses, a path along the backs from one plot to the next: many
  // a rear gate opens on another garden, and neither had a way out)
  const path = front ? 0 : Math.min(PATH,depth/2);
  const fences = [
    [...at(0,path),...at(0,depth)], [...at(width,path),...at(width,depth)],
    [...at(0,depth),...at(gate,depth)], [...at(width-gate,depth),...at(width,depth)]
  ];
  return {at,gate,fences};
}

export function gardenSolids(rows:GardenRow[]) {
  return rows.flatMap(row=>gardenPlots(row).fences.flatMap(p=>lineSolids(p,0.12)));
}

type Block = {x:number; z:number; plots:GardenRow[]; mesh?:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>};
type Ground = (x:number,z:number)=>number;
type Vertex = [number,number,number];

function buildBlock(block:Block,ground:Ground) {
  const positions:number[]=[], colours:number[]=[], indices:number[]=[];
  const colour = new T.Color();
  function quad(a:Vertex,b:Vertex,c:Vertex,d:Vertex,rgb:number,start=1,end=1) {
    const i=positions.length/3;
    positions.push(...a,...b,...c,...d);
    colour.setHex(rgb);
    for(const light of [start,start,end,end]) colours.push(colour.r*light,colour.g*light,colour.b*light);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function point([x,z]:Point,h:number):Vertex {
    return [x-block.x,ground(x,z)+h,z-block.z];
  }
  for(const row of block.plots) {
    const {at,gate,fences}=gardenPlots(row);
    const variant=Math.abs(Math.floor(row.x*17+row.z*31));
    // Keep the terrain's textured grass. Only pave plots with a road at the gate.
    const paving=[0x9c9588,0x95887a,0x817e76,0x938d85][variant%4];
    const inset=row.front ? gate : .35;
    const end=row.front ? row.depth : Math.min(2,row.depth/3);
    for(let t=0;t<end;t++) {
      const next=Math.min(t+1,end);
      for(let a=inset;a<row.width-inset;a++) {
        const b=Math.min(a+1,row.width-inset);
        quad(point(at(a,t),.07),point(at(b,t),.07),point(at(b,next),.07),point(at(a,next),.07),paving);
      }
    }
    // A capped strip per boundary instead of individual boxes for every post and rail.
    const hedge=variant%3!==0;
    const height=row.front ? .72 : hedge ? 1.55 : 1.45;
    for(const [x,z,u,v] of fences) {
      const len=Math.hypot(u-x,v-z), n=Math.ceil(len/(hedge ? 1.3 : 2));
      const ox=(v-z)/len, oz=(x-u)/len;
      // Rounded, uneven crowns with dark lower foliage. Sample the ground
      // once per section so steep banks cannot pull the two sides apart.
      const section=(i:number):Vertex[]=>{
        const px=x+(u-x)*i/n,pz=z+(v-z)*i/n;
        const y=ground(px,pz);
        const vertex=(off:number,h:number):Vertex=>[px-block.x+ox*off,y+h,pz-block.z+oz*off];
        if(!hedge) return [vertex(-.045,-.2),vertex(-.045,height),vertex(.045,height),vertex(.045,-.2)];
        const radius=.245+.045*Math.sin(px*3.8+pz*5.2);
        const top=height+.11*Math.sin(px*2.3+pz*1.7);
        return [vertex(-radius,-.24),vertex(-radius,top-.21),vertex(-radius*.56,top),
          vertex(radius*.56,top),vertex(radius,top-.21),vertex(radius,-.24)];
      };
      let a=section(0);
      const side=hedge ? [0x39572b,0x354e29,0x405a2c,0x415f31][variant%4] : 0x775942;
      const light=hedge ? [.28,.93,1.52,1.52,.93,.28] : [.49,1,1,.49];
      const cap=(points:Vertex[])=>{
        const last=points.length-1;
        quad(points[0],points[1],points[last-1],points[last],side);
        if(hedge) quad(points[1],points[2],points[3],points[4],side);
      };
      cap(a);
      for(let i=1;i<=n;i++) {
        const b=section(i);
        for(let j=0;j<a.length-1;j++)
          quad(a[j],b[j],b[j+1],a[j+1],side,light[j],light[j+1]);
        a=b;
      }
      cap(a.reverse());
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colours,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}));
  closeDetail(mesh.material,"garden");
  mesh.receiveShadow=true;
  mesh.position.set(block.x,0,block.z);
  return mesh;
}

/** `ready`: whether the ground's own heights are in there yet (a block waits for them: it's built once, on what's there). */
export function gardens(parent:T.Object3D, rows:GardenRow[], ground:Ground, ready:(x:number,z:number)=>boolean=()=>true) {
  const blocks=new Map<string,Block>();
  for(const row of rows) {
    const x=Math.floor(row.x/80)*80+40,z=Math.floor(row.z/80)*80+40;
    const key=x+","+z;
    if(!blocks.has(key)) blocks.set(key,{x,z,plots:[]});
    blocks.get(key)!.plots.push(row);
  }
  return (x:number,z:number,distance=1)=>{
    let next:Block|undefined, nearest=(270*distance)**2;
    for(const block of blocks.values()) {
      const d=(block.x-x)**2+(block.z-z)**2;
      if(block.mesh) {
        if(d>(270*distance+80)**2) {
          parent.remove(block.mesh);
          block.mesh.geometry.dispose();
          block.mesh.material.dispose();
          block.mesh=undefined;
        }
      } else if(d<nearest && [-40,40].every(i=>[-40,40].every(j=>ready(block.x+i,block.z+j)))) {
        next=block;
        nearest=d;
      }
    }
    if(next) parent.add(next.mesh=buildBlock(next,ground));
  };
}
