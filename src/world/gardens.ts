import * as T from "three";
import { lineSolids } from "./solids";

/** Origin and unit tangent along a house wall. Depth runs out into the plot. */
export type GardenRow = { x:number; z:number; dx:number; dz:number; width:number; depth:number };
type Point = [number,number];
export function gardenPlots({x,z,dx,dz,width,depth}:GardenRow) {
  const at = (s:number,t:number):Point => [x+dx*s+dz*t,z+dz*s-dx*t];
  const drive = depth<=9 ? Math.min(2.8,width*.48) : 1.2;
  const gate = (width-drive)/2;
  const fences = [
    [...at(0,0),...at(0,depth)], [...at(width,0),...at(width,depth)],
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
  function quad(a:Vertex,b:Vertex,c:Vertex,d:Vertex,rgb:number) {
    const i=positions.length/3;
    positions.push(...a,...b,...c,...d);
    colour.setHex(rgb);
    for(let j=0;j<4;j++) colours.push(colour.r,colour.g,colour.b);
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function point([x,z]:Point,h:number):Vertex {
    return [x-block.x,ground(x,z)+h,z-block.z];
  }
  for(const row of block.plots) {
    const {at,gate,fences}=gardenPlots(row);
    const variant=Math.abs(Math.floor(row.x*17+row.z*31));
    const grass=[0x658342,0x597a38,0x729344,0x63883d][variant%4];
    const path=row.depth<=9 ? 0x99968c : 0x95866f;
    const cuts=[0,gate,row.width-gate,row.width];
    for(let i=1;i<cuts.length;i++) {
      const a=cuts[i-1],b=cuts[i];
      for(let t=0;t<row.depth;t+=2) {
        const end=Math.min(t+2,row.depth);
        quad(point(at(a,t),.055),point(at(b,t),.055),point(at(b,end),.055),point(at(a,end),.055),row.depth>9 ? (t<2?path:grass) : (i===2?path:grass));
      }
    }
    // A capped strip per boundary instead of individual boxes for every post and rail.
    const hedge=variant%3!==0;
    const height=row.depth<=9 ? .78 : hedge?1.65:1.5;
    for(const [x,z,u,v] of fences) {
      const len=Math.hypot(u-x,v-z), n=Math.ceil(len/2);
      const half=hedge?.18:.045, ox=(v-z)*half/len, oz=(x-u)*half/len;
      const section=(i:number)=>{
        const px=x+(u-x)*i/n,pz=z+(v-z)*i/n;
        const top=height+(hedge?.055*Math.sin(px+pz):0);
        return [point([px-ox,pz-oz],-.12),point([px-ox,pz-oz],top),
          point([px+ox,pz+oz],top),point([px+ox,pz+oz],-.12)];
      };
      let a=section(0);
      const side=hedge?0x365326:0x775942;
      quad(a[0],a[1],a[2],a[3],side);
      for(let i=1;i<=n;i++) {
        const b=section(i);
        for(let j=0;j<3;j++) quad(a[j],b[j],b[j+1],a[j+1],j===1?(hedge?0x537339:0x987a57):side);
        a=b;
      }
      quad(a[3],a[2],a[1],a[0],side);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colours,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}));
  mesh.position.set(block.x,0,block.z);
  return mesh;
}

export function gardens(parent:T.Object3D, rows:GardenRow[], ground:Ground) {
  const blocks=new Map<string,Block>();
  for(const row of rows) {
    const x=Math.floor(row.x/80)*80+40,z=Math.floor(row.z/80)*80+40;
    const key=x+","+z;
    if(!blocks.has(key)) blocks.set(key,{x,z,plots:[]});
    blocks.get(key)!.plots.push(row);
  }
  return (x:number,z:number)=>{
    let next:Block|undefined, nearest=270**2;
    for(const block of blocks.values()) {
      const d=(block.x-x)**2+(block.z-z)**2;
      if(block.mesh) {
        if(d>350**2) {
          parent.remove(block.mesh);
          block.mesh.geometry.dispose();
          block.mesh.material.dispose();
          block.mesh=undefined;
        }
      } else if(d<nearest) {
        next=block;
        nearest=d;
      }
    }
    if(next) parent.add(next.mesh=buildBlock(next,ground));
  };
}
