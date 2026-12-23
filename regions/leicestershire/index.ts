import infill from "./west-knighton.json";
import { REGION_API, type Region } from "../../src/region/api";

/** Leicestershire: made by the starter kit, from national data alone (no content of its own yet). */
export const leicestershire: Region = {
  api: REGION_API,
  // The southern half of this row is already present in the LiDAR bake.
  infill: [...infill, ...Array.from({length:5},(_,i)=>{
    const a=i*6.6, b=a+6.56;
    const corner=(d:number,u:number)=>[-723.4-d*0.044+u,9538+d];
    return {id:-910000001-i,kind:"house",base:76.45+i*0.08,top:84.2+i*0.08,
      points:[...corner(a,0),...corner(b,0),...corner(b,-11),...corner(a,-11)]};
  })],
  gardens: [
    {northFacing:true,x:-702.15,z:9630.55,slope:-1.2/11.4,divisions:[0,5.7,11.4],depth:6,rear:5,houseDepth:7.6},
    {northFacing:true,x:-690.75,z:9631.75,slope:7.63/33.84,divisions:[0,6.768,13.536,20.304,27.072],depth:6,rear:5,houseDepth:9},
    {x:-723.4,z:9538,slope:-0.044,divisions:[0,6.6,13.2,19.8,26.4,33],depth:5,rear:7,houseDepth:11}],
  railCuttings: [{x:-760,z:9722,halfWidth:46,halfLength:21,height:73.92}],
  id: "leicestershire",
  names: { en: "Leicestershire" },
  languages: ["en"],
  worldPath: "regions/leicestershire/",
  seaLevel: 0,
  bridgeDatum: 0,
  start: { x: -1226, z: 5384, y: 80, yaw: 0, pitch: -0.1 }, // (Leicester's Clock Tower, Haymarket)
  // west past the map's edge (E 430000: x -30000), a kilometre on: Gogledd Cymru, on approach to Llanbedr
  // Pale rendered walls and brown tile roofs.
  look: { wall: 0xf1eee6, roof: 0x75432f, paints: [0xfffdf8, 0xece9df, 0xe4e2dc] },
  // the Clock Tower, where Haymarket and the Gates meet: drawn from the engine's model, not the map's block
  landmarks: [{ model: "clockTower", x: -1234, z: 5373, replaces: [233818601] }],
  neighbours: [{ region: "gogledd-cymru", leave: { edge: "west", at: -31000 }, arrive: { out: 6000, height: 450 }, scene: { en: "Flying west, to Llanbedr" } }],
};
