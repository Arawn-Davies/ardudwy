import * as T from "three";
import type { Appearance } from "./appearance";

/** Comb the hair from the crown over the temples. The longer styles continue
 * down the back with a tapered return surface, so the ends have thickness. */
export function locks(style: Appearance["hair"], dye: number, female: boolean) {
  const long = style === "Long" || style === "Bob";
  const short = style === "Crop" || style === "Fade";
  const n = 160, rings = 24;
  const points: number[] = [], colours: number[] = [], triangles: number[] = [];
  const tint = new T.Color(dye);
  function vertex(x: number, y: number, z: number, shade: number) {
    points.push(x,y,z);
    colours.push(tint.r*shade,tint.g*shade,tint.b*shade);
  }
  function stitch(a: number, b: number) {
    triangles.push(a,b,a+1, a+1,b,b+1);
  }
  const tau = Math.PI*2;
  const profile = (angle: number, t:number) => {
    const front = Math.cos(angle);
    const fringe = T.MathUtils.smoothstep(front,0.34,1);
    const temple = Math.exp(-((front - 0.06)**2) / 0.11);
    const edge = 0.069+0.078*(front+1)/2+0.05*fringe + (long?0:0.032*temple)
      - 0.004*Math.cos(angle*6)*fringe;
    const phi = Math.acos((edge-0.15)/0.122)*t;
    const flow = angle + (long ? 0.32*Math.sin(angle*2) : 0.27)*(1-t)
      + 0.033*Math.sin(5*t+angle*3);
    const lock = Math.cos(17*angle+1.3*Math.sin(angle*4)+t);
    const strands = Math.sin(57*angle+3*Math.cos(6*angle));
    const ridge = (short?0.001:0.0026)*lock + 0.0006*strands;
    const volume = short ? 0.002 : long ? 0.009 : 0.005;
    const taper = 1 - 0.07*T.MathUtils.smoothstep(t,0.85,1)*fringe;
    const r = Math.sin(phi)*taper;
    const lift = style==="Swept" ? 0.012*fringe*Math.sin(Math.PI*t)*(1+Math.sin(angle)*0.55) : 0;
    const x = (0.086+volume+ridge)*Math.sin(flow)*r;
    const y = 0.15+(0.118+volume+ridge*t)*Math.cos(phi)+lift;
    const depth = female ? 0.108 : 0.124;
    const z = (female?0.004:0.012)-(depth+volume+ridge)*Math.cos(flow)*r;
    const shade = 0.84+0.10*lock+0.11*strands+0.09*Math.sin(angle*32)+0.13*Math.sin(phi*5);
    return {x,y,z,shade};
  };
  for (let j=0;j<=rings;j++) for (let i=0;i<=n;i++) {
    const {x,y,z,shade}=profile(i*tau/n,1-j/rings);
    const k=points.length/3;
    vertex(x,y,z,shade);
    if (j && i<n) stitch(k-n-1,k);
  }
  if (long) {
    const start=26, end=n-start, count=end-start+1;
    const rows=20;
    for (let j=0;j<=rows*2;j++) for (let i=start;i<=end;i++) {
      const angle=i*tau/n;
      const t=Math.min(j,2*rows-j)/rows;
      const {x,y,z,shade}=profile(angle,1);
      const wave=Math.sin(angle*9+t*5);
      const wisp=0.009*Math.cos(angle*12)+0.008*Math.sin(angle*27);
      const tip=(style==="Long"?-0.182:-0.029)+wisp+0.065*Math.cos(angle);
      const atY=y+(tip-y)*t;
      // Route the curtain over the back before it reaches the shoulders.
      // A narrower pair of locks falls over the collarbones.
      const front=i<36 || i>n-36;
      const spread=1+0.19*t+0.05*wave*t;
      const inlet=j>rows ? 0.025*(1-t**5) : 0;
      const backZ=0.198-0.029*Math.abs(Math.sin(angle))+wave*0.006;
      const frontZ=-0.111+0.006*wave;
      const drape=1-T.MathUtils.smoothstep(atY,front ? -0.135 : -0.035,front ? 0.07 : 0.098);
      const fall = 1-T.MathUtils.smoothstep(atY,-0.04,0.026);
      const target=front?frontZ:backZ;
      const fringe = Math.min(i,n-i);
      const taper = T.MathUtils.smoothstep(t,0.68,1);
      const width = front ? (1 - 0.3*taper) : 1;
      const wrap = front ? 0.009*Math.sin((fringe-24)*Math.PI/12) : 0;
      const k=points.length/3;
      vertex(x*spread*width+0.009*t*Math.sin(8*t+3*angle)-Math.sin(angle)*inlet,
        atY + fall*(front ? 0.022 : -0.006),
        T.MathUtils.lerp(z,target,drape)+Math.cos(angle)*inlet-wrap*t,
        shade*(j>rows?0.56:1-0.18*t+0.08*wave));
      if (j && i<end && (atY>0.065 || (i!==35 && i!==n-36))) stitch(k,k-count);
      if (j>rows && (i===start || i===end || i===35 || i===36 || i===n-36 || i===n-35)) {
        const edge=k-2*(j-rows)*count;
        const wall=[k,k-count,edge,edge, k-count,edge+count];
        triangles.push(...(i===start || i===36 || i===n-35 ? wall : wall.reverse()));
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(points,3));
  g.setAttribute("color",new T.Float32BufferAttribute(colours,3));
  g.setIndex(triangles);
  g.computeVertexNormals();
  return g;
}
