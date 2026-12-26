import { bedAt } from "./railBed";
import { region } from "../region/active";
import * as T from "three";
import { closeDetail } from "../render/closeDetail";
import { trackOf } from "./railway";
import { trackGeometry } from "./trackMesh";

// Keep only source coordinates county-wide. Build one nearby mesh per
// frame, evicting behind the camera with a one-cell margin. `ready`: whether
// the ground's own heights are in there yet (a cell waits for them).
export function branchTracks(parent: T.Object3D, data: unknown, ground: (x:number,z:number)=>number, ready: (x:number,z:number)=>boolean = () => true) {
  const profile = region().railProfile;
  const bed = (x:number,z:number) => profile ? bedAt(profile,x,z,ground(x,z),true) : ground(x,z);
  const cells = new Map<string,number[][]>();
  const active = new Map<string,T.Group>();
  const size = 128;
  for (const path of (data as {branches?:number[][]}).branches ?? []) {
    let last = "", run:number[] = [];
    for (let i=2;i<path.length;i+=2) {
      const x = path[i-2], z = path[i-1], dx = path[i]-x, dz = path[i+1]-z;
      const n = Math.ceil(Math.hypot(dx,dz)/size);
      for (let j=0;j<n;j++) {
        const k = Math.floor((x+dx*(j+0.5)/n)/size)+"_"+Math.floor((z+dz*(j+0.5)/n)/size);
        if (k !== last) {
          last = k;
          run = [x+dx*j/n,z+dz*j/n];
          if (!cells.has(k)) cells.set(k,[]);
          cells.get(k)!.push(run);
        }
        run.push(x+dx*(j+1)/n,z+dz*(j+1)/n);
      }
    }
  }
  const sleeper = new T.BoxGeometry(2.6,0.14,0.26);
  const wood = new T.MeshStandardMaterial({color:0x4a3a2c});
  const rock = new T.MeshStandardMaterial({color:0x6f6a62,side:T.DoubleSide});
  const steel = new T.MeshStandardMaterial({color:0x8c8f93,side:T.DoubleSide,metalness:0.8,roughness:0.3});
  closeDetail(rock,"ballast");
  closeDetail(wood,"sleeper");
  let prevX = Infinity, prevZ = Infinity, scale = 1;
  return (x:number,z:number,distance=1) => {
    if (distance!==scale) { scale=distance; prevX=Infinity; }
    if (!cells.size || !Number.isFinite(x+z) || Math.hypot(x-prevX,z-prevZ)<12) return;
    for (const [key,g] of active) if (Math.hypot(g.position.x-x,g.position.z-z)>350*scale+130) {
      parent.remove(g);
      active.delete(key);
      for (const m of g.children as T.Mesh[]) {
        if (m instanceof T.InstancedMesh) m.dispose();
        else m.geometry.dispose();
      }
    }
    const span=Math.ceil(350*scale/size);
    let best = 350*scale, key = "", cx = 0, cz = 0, waiting = false;
    for (let i=Math.floor(x/size)-span;i<=Math.floor(x/size)+span;i++)
      for (let j=Math.floor(z/size)-span;j<=Math.floor(z/size)+span;j++) {
        const px=(i+0.5)*size, pz=(j+0.5)*size, d=Math.hypot(x-px,z-pz);
        const k=i+"_"+j;
        if (d>=best || !cells.has(k) || active.has(k)) continue;
        if (![-size/2,size/2].every(a => [-size/2,size/2].every(b => ready(px+a,pz+b)))) { waiting=true; continue; }
        best=d; key=k; cx=px; cz=pz;
      }
    if (!key) { if (!waiting) { prevX=x; prevZ=z; } return; }
    const tracks = trackGeometry(cells.get(key)!.map(trackOf),bed);
    const g = new T.Group();
    g.position.set(cx,0,cz);
    g.name = "branchTracks";
    function strip(points:Float32Array, material:T.Material) {
      if (!points.length) return;
      const geo = new T.BufferGeometry();
      geo.setAttribute("position",new T.BufferAttribute(points,3));
      geo.translate(-cx,0,-cz);
      geo.computeVertexNormals();
      g.add(new T.Mesh(geo,material));
    }
    strip(tracks.ballast,rock);
    strip(tracks.rails,steel);
    if (tracks.sleepers.length) {
      const ties = new T.InstancedMesh(sleeper,wood,tracks.sleepers.length);
      const m = new T.Matrix4();
      const tint = new T.Color();
      tracks.sleepers.forEach((s,i)=>{
        ties.setMatrixAt(i,m.makeRotationY(s.heading).setPosition(s.x-cx,s.y,s.z-cz));
        ties.setColorAt(i,tint.setScalar(.94+.16*Math.sin(s.x*23+s.z*7)));
      });
      ties.userData.still = true;
      g.add(ties);
    }
    active.set(key,g);
    parent.add(g);
  };
}
