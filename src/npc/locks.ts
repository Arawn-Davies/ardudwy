import * as T from "three";
import type { Form } from "./body";
import type { Appearance } from "./appearance";

type Style = Appearance["hair"];
// Cut length, part displacement and strand movement are in head space.
const cuts: Partial<Record<Style, { tip:number; part:number; wave:number; volume:number; layers:number }>> = {
  Long: {tip:-0.207,part:-0.018,wave:1,volume:0.016,layers:1},
  Bob: {tip:-0.029,part:-0.018,wave:0.65,volume:0.016,layers:0.6},
  "Beach waves": {tip:-0.225,part:-0.008,wave:1.65,volume:0.021,layers:0.88},
  "Sleek centre part": {tip:-0.245,part:0,wave:0.13,volume:0.012,layers:0.22},
  "French bob": {tip:0.012,part:0.006,wave:0.4,volume:0.019,layers:0.12},
  "Angled bob": {tip:-0.04,part:0.026,wave:0.34,volume:0.014,layers:0.16},
  "Butterfly layers": {tip:-0.19,part:0,wave:1.17,volume:0.023,layers:1.25},
  "Deep side part": {tip:-0.153,part:-0.044,wave:0.78,volume:0.02,layers:0.55},
};
export const looseStyle = (style:Style) => cuts[style];
export const tiedStyle = (style:Style) => ["Ponytail","Low ponytail","Plait","Twin braids"].includes(style);

/** Comb the hair from the crown over the temples. The longer styles continue
 * down the back with a tapered return surface, so the ends have thickness. */
export function locks(style: Appearance["hair"], dye: number, female: boolean, form?: Form, heightScale = 1) {
  const cut = cuts[style], long = !!cut;
  const pixie=style==="Textured pixie", crop=style==="French crop", slick=style==="Slick back";
  const quiff=style==="Quiff", bangs=style==="French bob" || crop;
  const short = style === "Crop" || style === "Fade";
  const n = 120, rings = 20;
  const start=n/8, end=n-start, splitAt=27;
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
      - 0.004*Math.cos(angle*6)*fringe
      - (bangs ? (0.027+0.004*Math.sin(angle*21))*fringe : 0)
      - (pixie ? 0.023*fringe*(1+Math.sin(angle)) : 0)
      + (quiff || slick ? 0.02*temple : 0);
    // Start the falling strands near the widest section of the skull.
    const root = long ? Math.max(edge,0.146+0.006*Math.sin(3*angle)) : edge;
    const phi = Math.acos((root-0.15)/0.122)*t;
    const flow = angle + (long ? 0.32*Math.sin(angle*2)-cut.part*8 : pixie ? 0.98 : slick ? 0.06 : 0.27)*(1-t)
      + 0.033*Math.sin(5*t+angle*3);
    const lock = Math.cos(17*angle+1.3*Math.sin(angle*4)+t);
    const strands = Math.sin(57*angle+3*Math.cos(6*angle));
    const ridge = (short?0.001:0.0026)*lock + 0.0006*strands;
    const volume = cut?.volume ?? (short ? 0.002 : pixie ? 0.013 : crop ? 0.009 : 0.005);
    const taper = 1 - 0.07*T.MathUtils.smoothstep(t,0.85,1)*fringe;
    const r = Math.sin(phi)*taper;
    const crest = quiff ? 0.044 : slick ? 0.022 : pixie ? 0.019 : style==="Swept" ? 0.012 : 0;
    const lift = crest*fringe*Math.sin(Math.PI*t)*(1+Math.sin(angle)*0.55);
    const x = (0.086+volume+ridge)*Math.sin(flow)*r;
    const part = long ? Math.exp(-(((x-cut.part)/0.006)**2))*T.MathUtils.smoothstep(front*r,-0.55,0.1) : 0;
    const bounce = long ? (0.012+0.006*Math.sin(flow))*Math.sin(phi*2)-0.009*part : 0;
    const y = bounce+0.15+(0.118+volume+ridge*t)*Math.cos(phi)+lift;
    const depth = female ? 0.108 : 0.124;
    const z = (female?0.004:0.012)-(depth+volume+ridge)*Math.cos(flow)*r
      + (slick ? 0.031*(1-t) : quiff ? -0.012*fringe*Math.sin(Math.PI*t) : 0);
    const shade = 0.84-0.19*part+0.10*lock+0.11*strands+0.09*Math.sin(angle*32)+0.13*Math.sin(phi*5);
    return {x,y,z,shade};
  };
  for (let j=0;j<=rings;j++) for (let i=0;i<=n;i++) {
    const {x,y,z,shade}=profile(i*tau/n,1-j/rings);
    const k=points.length/3;
    vertex(x,y,z,shade);
    if (j && i<n) stitch(k-n-1,k);
  }
  if (long) {
    const count=end-start+1;
    const rows=20;
    // The swinging tips also move vertically. Bound their swept path
    // using the adjacent torso sections, sampled once per hairstyle.
    const sections = form && Array.from({length:90},(_,i)=>form.girth(0.27+i*0.005));
    for (let j=1;j<=rows*2;j++) for (let i=start;i<=end;i++) {
      const angle=i*tau/n;
      const t=Math.min(j,2*rows-j)/rows;
      const {x,y,z,shade}=profile(angle,1);
      const wave=cut.wave*(Math.sin(angle*7+t*6)+0.45*Math.sin(angle*13-t*8));
      const curl=cut.wave*Math.sin(t*(style==="Beach waves"?15:9)+Math.sin(angle*3)*1.4);
      const wisp=0.018*Math.cos(angle*12)+0.013*Math.sin(angle*27);
      const sweep=style==="Angled bob" ? -0.067*Math.cos(angle) :
        style==="Butterfly layers" ? 0.07*Math.cos(angle)+0.027*Math.sin(angle*6) :
        style==="French bob" ? -0.008*Math.cos(angle) : 0.065*Math.cos(angle);
      const tip=cut.tip+cut.layers*wisp+sweep;
      const atY=y+(tip-y)*t;
      // Route the curtain over the back before it reaches the shoulders.
      // A narrower pair of locks falls over the collarbones.
      const front=i<splitAt || i>n-splitAt;
      // Keep the roots snug against the temples. Only let the locks
      // separate and gain volume below the ear, regardless of their length.
      const release=1-T.MathUtils.smoothstep(atY,0.015,0.112);
      const spread=1+release*((0.03+0.12*cut.wave)*Math.sin(Math.PI*t)+0.07*t+0.045*wave*t);
      const inlet=j>rows ? 0.025*(1-t**5) : 0;
      // Hang close to the nape until the shoulders push the strands out.
      // Blend the side strands around the neck instead of flattening them.
      const side=Math.abs(Math.sin(angle));
      const shoulder=1-T.MathUtils.smoothstep(atY,-0.115,0.038);
      const fall=1-T.MathUtils.smoothstep(atY,-0.04,0.026);
      const backZ=0.119-0.077*side**3+shoulder*(0.05+0.04*side);
      const frontZ=-0.056-0.063*shoulder;
      const drape=T.MathUtils.smoothstep(y-atY,0,0.105);
      const target=(front?frontZ:backZ)+wave*0.007+curl*0.009;
      const fringe = Math.min(i,n-i);
      const taper = T.MathUtils.smoothstep(t,0.68,1);
      const inner = 1-T.MathUtils.smoothstep(fringe,start,start+7);
      const width = front ? 1 - 0.24*taper + inner*release*0.18 : 1;
      const wrap = front ? 0.009*Math.sin((fringe-18)*Math.PI/9) : 0;
      const k=points.length/3;
      const level = atY + fall*(front ? 0.022 : -0.006);
      let depth = T.MathUtils.lerp(z,target,drape)+Math.cos(angle)*inlet-wrap*t;
      // Route the two sets of locks around opposite sides of the torso.
      // Fit once to the build, leaving room for breathing and stride motion.
      if (sections && level < 0.075) {
        const centre = Math.round((0.35 + level*heightScale)/0.005);
        let chest=0, back=0;
        for (let row=centre-4;row<=centre+4;row++) {
          const section=sections[row];
          if (!section) continue;
          chest=Math.min(chest,section[1]);
          back=Math.max(back,section[2]);
        }
        const clearance = 0.016 + (j<=rows ? 0.014*(1-t**5) : 0);
        const safe = front ? Math.min(depth,chest-clearance) : Math.max(depth,back+clearance);
        depth = T.MathUtils.lerp(depth,safe,1-T.MathUtils.smoothstep(level,0,0.075));
      }
      vertex(x*spread*width+0.013*release*t*curl*Math.sin(angle)-Math.sin(angle)*inlet,
        level, depth,
        shade*(j>rows?0.56:0.91+t*(0.16+0.09*wave)+0.055*Math.sin(angle*47+t*3)));
      // Share crown vertices so normals flow uninterrupted into the lengths.
      const split = i===splitAt-1 || i===n-splitAt;
      if (i<end && (!split || Math.min(j,2*rows-j+1)<=3)) stitch(k,j===1 ? i : k-count);
      if (j>rows && (i===start || i===end || i===splitAt-1 || i===splitAt || i===n-splitAt || i===n-splitAt+1)) {
        const edge=j===2*rows ? i : k-2*(j-rows)*count;
        const wall=[k,k-count,edge,edge, k-count,j===2*rows ? (rings+1)*(n+1)+i-start : edge+count];
        // The inside edge faces the cheek. Its winding must be visible
        // from the front with single-sided materials.
        triangles.push(...(i===start || i===splitAt || i===n-splitAt+1 ? wall.reverse() : wall));
      }
    }
  }
  // Roll the exposed hairline inward until it intersects the forehead.
  // The crown alone is an open shell when seen from the opposite temple.
  const span = long ? start : n/2;
  for (let row=1;row<=5;row++) for (let i=-span;i<=span;i++) {
    const u=row/5, k=points.length/3, root=i<0?n+i:i;
    const {x,y,z,shade}=profile(root*tau/n,1);
    const inset=1-0.44*u;
    vertex(x*inset,y+0.017*u*u-0.003*Math.sin(Math.PI*u),z*inset,shade*(1-0.48*u));
    if (i>-span) {
      const prev=k-(2*span+1);
      const a=row===1 ? (i===0 ? n-1 : root-1) : prev-1;
      const b=row===1 ? root : prev;
      triangles.push(k-1,a,k,k,a,b);
    }
  }
  // Fine tapered ribbons follow adjacent surface samples, including the
  // parting and waves. Skip the part between the front and rear locks.
  if (!short) {
    const first=(rings+1)*(n+1), columns=end-start+1;
    for (let strand=0;strand<160;strand++) {
      const i=Math.floor(strand*n/160);
      if (i===splitAt-1 || i===n-splitAt) continue;
      const phase=strand*2.39996, falls=long && i>=start && i<end;
      const lastRow=falls ? 18-2*Math.floor(1+Math.sin(phase)) : 0;
      const tone=0.98+0.32*Math.sin(phase*5);
      let previous=-1;
      for (let j=-18;j<=lastRow;j+=j<0 ? 3 : 2) {
        const at=j<=0 ? -j*(n+1)+i : first+(j-1)*columns+i-start;
        const t=(j+18)/(lastRow+18);
        const width=0.00034*Math.sin(Math.PI*t)**0.5;
        const mix=0.5+0.29*Math.sin(phase+t*3);
        const sample=(axis:number)=>T.MathUtils.lerp(points[at*3+axis],points[at*3+axis+3],mix);
        const angle=i*tau/n;
        const lift=(0.001+0.00065*Math.sin(phase+6*t))*Math.sin(Math.PI*t);
        const x=sample(0)+lift*Math.sin(angle), y=sample(1), z=sample(2)-lift*Math.cos(angle);
        const k=points.length/3;
        for (const sign of [-1,1]) vertex(x+sign*width*Math.cos(angle),y,z+sign*width*Math.sin(angle),tone+sign*0.1);
        if (previous>=0) stitch(k,previous);
        previous=k;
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

// Four guide chains carry the two front locks and both halves of the back.
// Each has three free particles and a fixed root. The shared rest mesh
// already includes the collision envelope fitted to the player's torso.
const links=3, guides=4, count=1+links*guides, length=0.105;
export function drapedHair(g: T.BufferGeometry, material: T.Material) {
  if (!g.hasAttribute("skinIndex")) {
    const p = g.attributes.position;
    const ids = new T.Uint8BufferAttribute(new Uint8Array(p.count*4),4);
    const weights = new T.Float32BufferAttribute(new Float32Array(p.count*4),4);
    for (let i=0;i<p.count;i++) {
      const y=p.getY(i), x=p.getX(i);
      const depth=T.MathUtils.clamp(1-y/length,0,links);
      const row=Math.min(links-1,Math.floor(depth)), blend=depth-row;
      const front=p.getZ(i)<0, base=front ? 0 : 2*links;
      const right=T.MathUtils.smoothstep(x,-0.065,0.065);
      const root=row===0 ? 0 : base+row;
      ids.setXYZW(i,root,base+row+1,row===0 ? 0 : root+links,base+row+links+1);
      weights.setXYZW(i,(1-blend)*(1-right),blend*(1-right),(1-blend)*right,blend*right);
    }
    g.setAttribute("skinIndex",ids);
    g.setAttribute("skinWeight",weights);
  }
  const mesh = new T.SkinnedMesh(g,material);
  const bones = Array.from({length:count},()=>{
    const bone = new T.Bone();
    bone.matrixWorldAutoUpdate = bone.matrixAutoUpdate = false;
    return bone;
  });
  mesh.bindMode = T.DetachedBindMode;
  mesh.bind(new T.Skeleton(bones,bones.map(()=>new T.Matrix4())),new T.Matrix4());
  const bent = { matrices:new Float32Array(count*16), version:1 };
  mesh.userData.bent = bent;
  bones.forEach((bone,i)=>bone.matrixWorld.toArray(bent.matrices,i*16));
  // Below the neck the hair must stay in torso space even when the
  // preview head turns independently or the player leans into a run.
  const relative = new T.Matrix4(), last = new T.Matrix4();
  const offset = new T.Matrix4().makeTranslation(0,0.62,0);
  const local = bones.map(()=>new T.Matrix4());
  const apply = () => {
    for (let i=1;i<count;i++) {
      bones[i].matrixWorld.multiplyMatrices(relative,local[i]).toArray(bent.matrices,i*16);
    }
    bent.version++;
  };
  mesh.userData.follow = (torso:T.Object3D, head:T.Object3D) => {
    head.updateMatrix();
    torso.updateMatrix();
    relative.copy(head.matrix).invert().multiply(torso.matrix).multiply(offset);
    if (last.equals(relative)) return;
    last.copy(relative);
    // Transform the attachment points into shoulder space. Moving the
    // roots pulls the chains along while their tips retain momentum.
    const fromHead=inverse.copy(relative).invert();
    for (let i=0;i<guides;i++) {
      const x=i%2 ? 0.085 : -0.085, z=i<2 ? -0.06 : 0.10;
      const root=chains[i][0].point;
      root.set(x,0.095,z).applyMatrix4(fromHead);
      root.set(T.MathUtils.clamp(root.x-x,-0.075,0.075),0,
        T.MathUtils.clamp(root.z-z,-0.045,0.045));
    }
    gravity.set(0,-1,0).transformDirection(inverse.copy(torso.matrix).invert()).multiplyScalar(9.81);
    awake=true;
    apply();
  };
  const chains=Array.from({length:guides},()=>Array.from({length:links+1},(_,j)=>{
    const point=new T.Vector3(0,-length*j,0);
    return { point, previous:point.clone() };
  }));
  const inverse=new T.Matrix4(), delta=new T.Vector3(), gravity=new T.Vector3(0,-9.81,0);
  let accumulator=0, awake=false;
  const step=1/120;
  let lastYaw:number | undefined;
  mesh.userData.advance = (dt:number, side:number, back:number, yaw=0) => {
    const turn=yaw-(lastYaw??yaw);
    lastYaw=yaw;
    if (!(dt>0)) return;
    if (dt>=0.12) {
      for (const chain of chains) chain.forEach(({point,previous},j)=>{
        point.set(0,-length*j,0);
        previous.copy(point);
      });
      for (const matrix of local) matrix.identity();
      accumulator=0;
      awake=false;
      apply();
      return;
    }
    if (turn) {
      // Retain tangential momentum when the whole figure rotates.
      const omega=T.MathUtils.clamp(Math.atan2(Math.sin(turn),Math.cos(turn))/dt,-5,5);
      for (let i=0;i<guides;i++) for (let j=1;j<=links;j++) {
        chains[i][j].previous.x+=(i<2?-1:1)*omega*step*0.012;
      }
      awake=true;
    }
    if (!awake && !side && !back) return;
    accumulator+=dt;
    if (accumulator<step) return;
    // Fixed-step Verlet integration. In the moving shoulder frame the
    // apparent acceleration opposes lateral acceleration and forward travel.
    while (accumulator>=step) {
      accumulator-=step;
      for (let i=0;i<guides;i++) {
        const chain=chains[i], normal=i<2 ? -1 : 1;
        const drag=0.92+0.006*i;
        for (let j=1;j<=links;j++) {
          const {point,previous}=chain[j];
          delta.subVectors(point,previous).multiplyScalar(drag);
          previous.copy(point);
          point.add(delta).addScaledVector(gravity,step*step);
          point.x+=(side*42-point.x*36)*step*step;
          point.z+=(back*30-point.z*36)*step*step;
        }
        // Project each segment back to its rest length. The inner boundary
        // retains 8 mm of the fitted clearance on either side of the body.
        for (let pass=0;pass<4;pass++) for (let j=1;j<=links;j++) {
          const a=chain[j-1].point, b=chain[j].point;
          delta.subVectors(b,a);
          delta.multiplyScalar((1-length/Math.max(1e-6,delta.length()))*(j===1 ? 1 : 0.5));
          if (j>1) {
            a.add(delta);
            a.z=normal*Math.max(-0.008,normal*a.z);
          }
          b.sub(delta);
          b.z=normal*Math.max(-0.008,normal*b.z);
        }
      }
    }
    awake=false;
    let moved=false;
    chains.forEach((chain,i)=>{
      for (let j=1;j<=links;j++) {
        const {point,previous}=chain[j];
        const x=point.x, y=point.y+j*length, z=point.z;
        if (point.distanceToSquared(previous)>1e-11) awake=true;
        const m=local[1+i*links+j-1], e=m.elements;
        if (Math.abs(x-e[12])+Math.abs(y-e[13])+Math.abs(z-e[14])>0.000005) {
          m.makeTranslation(x,y,z);
          moved=true;
        }
      }
    });
    if (moved) apply();
  };
  return mesh;
}
