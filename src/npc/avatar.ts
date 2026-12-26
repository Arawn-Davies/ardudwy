import { locks, drapedHair, looseStyle, tiedStyle } from "./locks";
import { portraitMesh } from "./portraitMesh";
import { closeDetail } from "../render/closeDetail";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weatherLayer, type Appearance, tones, fabric, hairDyes } from "./appearance";
import { BONE_COUNT, HIP, bodyForm, boneMatrices, rim, type Form } from "./body";
import { box, cord, loft, oval, tint, wear, type Worn } from "./clothes";
import { hair } from "./wardrobe";
import { buildSkirt } from "./skirt";

type G = T.BufferGeometry;
type Ring = [y: number, width: number, depth: number, z?: number];

function ties(a:Appearance) {
  if (a.hair==="Twin braids") return [-1,1].map(side=>({x:side*0.064,y:0.102,z:0.091}));
  return [{x:0,y:a.hair==="Low ponytail"?0.073:a.hat==="None"?0.154:0.113,z:0.126}];
}

function tiedLengths(a:Appearance, cabin=false) {
  const braided=a.hair==="Plait" || a.hair==="Twin braids", twin=a.hair==="Twin braids";
  const parts:G[]=[];
  for (const tie of ties(a)) {
    const bundles=cabin ? 1 : braided ? 3 : 9;
    for (let k=0;k<bundles;k++) {
      const phase=2*Math.PI*k/bundles;
      const path=Array.from({length:37},(_,i)=>{
        const t=i/36, theta=phase+t*(braided?Math.PI*8:2.1);
        const spread=(twin?0.011:0.019)*(1-0.54*t);
        const arc=1-Math.exp(-6*t);
        return new T.Vector3(
          tie.x*(1+0.57*arc)+spread*Math.sin(theta)+0.009*Math.sin(t*7),
          tie.y-t*(a.hair==="Low ponytail"?0.264:0.316)+(braided?0:0.019*t*Math.sin(phase)),
          tie.z+(0.194-tie.z)*arc+spread*(braided?0.52*Math.sin(theta*2):Math.cos(theta)));
      });
      const steps=cabin?12:braided?54:26, sides=cabin?6:8;
      const tube=new T.TubeGeometry(new T.CatmullRomCurve3(path),steps,
        cabin?0.026:twin?0.013:braided?0.021:0.014,sides,false);
      const p=tube.attributes.position;
      for (let row=0;row<=steps;row++) {
        const t=row/steps, centre=tube.parameters.path.getPointAt(t);
        const taper=(1-0.45*t)*(1-T.MathUtils.smoothstep(t,0.88,1));
        for (let col=0;col<=sides;col++) {
          const i=row*(sides+1)+col;
          p.setXYZ(i,centre.x+(p.getX(i)-centre.x)*taper,centre.y+(p.getY(i)-centre.y)*taper,
            centre.z+(p.getZ(i)-centre.z)*taper);
        }
      }
      tube.computeVertexNormals();
      parts.push(tint(tube,hairDyes[a.dye],0.14));
    }
  }
  return mergeGeometries(parts);
}

function portrait(a: Appearance, cabin = false, crown?: G[]) {
  const skin = tones[a.skin], dye = hairDyes[a.dye], female = a.sex === "Female";
  const jaw = (female ? 0.88 : 1) * (a.face === "Angular" ? 1.13 : a.face === "Oval" ? 0.94 : 1);
  const lip = new T.Color(skin).lerp(new T.Color(0x923e40),female?0.58:0.42).getHex();
  const parts: G[] = [];
  if (!cabin) {
    const face = portraitMesh(female,"head",skin);
    const p = face.attributes.position;
    for (let i=0;i<p.count;i++) {
      const y=p.getY(i);
      const taper = (1-T.MathUtils.smoothstep(y,0.042,0.112))*T.MathUtils.smoothstep(overNeck(y,p.getZ(i)),0.015,0.045);
      p.setX(i,p.getX(i)*(1+(jaw/(female?0.88:1)-1)*taper));
      // Lift the corners with the surrounding cheek, keeping the lip seam closed.
      const x = Math.abs(p.getX(i)), z = p.getZ(i);
      if (z < -0.04 && y < 0.14) {
        const corner = Math.exp(-(((x-0.022)/0.014)**2 + ((y-(female?0.064:0.057))/0.016)**2));
        const cheek = Math.exp(-(((x-0.038)/0.021)**2 + ((y-0.092)/0.023)**2));
        const front = T.MathUtils.smoothstep(-z,0.04,0.072);
        p.setY(i,y+front*(0.0036*corner+0.0014*cheek));
        p.setX(i,p.getX(i)*(1+0.042*corner*front));
      }
      // Trim the hidden skull to fit beneath the close-cut scalp.
      if (a.hair !== "Bald" && y>0.108) {
        const back = T.MathUtils.smoothstep(p.getZ(i),-0.027,0.032);
        const fit = back*T.MathUtils.smoothstep(y,0.108,0.18);
        p.setX(i,p.getX(i)*(1-fit*0.08));
        p.setZ(i,p.getZ(i)*(1-fit*0.11));
      }
    }
    parts.push(face);
  } else {
    // More samples across the front of the face. The nose, lips and chin
    // are part of the same skin surface, including their side silhouettes.
    const rows: Ring[] = [
      [0.017,0.004,0.004,-0.079],[0.02,0.027,0.027,-0.072],
      [0.026,0.046*jaw,0.046,-0.059],[0.034,0.059*jaw,0.061,-0.047],
      [0.043,0.071*jaw,0.076,-0.031],[0.052,0.076*jaw,0.084,-0.019],
      [0.058,0.078*jaw,0.087,-0.016],[0.063,0.079*jaw,0.088,-0.016],
      [0.067,0.08*jaw,0.089,-0.015],[0.071,0.081*jaw,0.09,-0.014],
      [0.075,0.082*jaw,0.091,-0.013],[0.079,0.083*jaw,0.092,-0.012],
      [0.086,0.082,0.093,-0.009],[0.092,0.084,0.094,-0.007],
      [0.096,0.085,0.095,-0.005],[0.1,0.087,0.096,-0.004],
      [0.105,0.089,0.097,-0.003],[0.11,0.091,0.099,-0.002],
      [0.119,0.094,0.102],[0.127,0.094,0.101],[0.135,0.093,0.1],
      [0.143,0.093,0.102],[0.153,0.093,0.106],[0.164,0.094,0.106],
      [0.179,0.095,0.106,0.002],[0.207,0.088,0.097,0.007],
      [0.236,0.067,0.075,0.009],[0.255,0.035,0.042,0.01],[0.262,0,0,0.01],
    ];
    // Ease out of the jaw shape over the cheek instead of a step at mouth height.
    for (const row of rows) if (row[0]>=0.043 && row[0]<=0.079) {
      row[1] *= T.MathUtils.lerp(1,1/jaw,T.MathUtils.smoothstep(row[0],0.043,0.082));
    }
    for (let i=rows.length-2;i>0;i-=2) rows.splice(i,1);
    const segments = 28;
    const head = tint(loft(rows,segments),skin);
    const p = head.attributes.position, rgb = head.attributes.color;

    const mouth = new T.Color(lip);
    for (let i=0;i<p.count;i++) {
      const [y,w,d,offset=0] = rows[Math.floor(i/segments)];
      const t = (i%segments)*2*Math.PI/segments;
      const theta = t-0.62*Math.sin(t);
      const lateral = w*Math.sin(theta), x = Math.abs(lateral), front = Math.cos(theta);
      const z = offset-d*front;
      const jawRise = (1-front)*0.013*(1-T.MathUtils.smoothstep(y,0.034,0.11));
      p.setXYZ(i,lateral,y+jawRise,z);
      if (front<=0) continue;
      const spot = (cx:number,cy:number,rx:number,ry:number) =>
        Math.exp(-(((x-cx)/rx)**2+((y-cy)/ry)**2));
      const socket = spot(0.035,0.134,0.023,0.013);
      const cheek = spot(0.049,0.113,0.028,0.018);
      const nose = 0.017*spot(0,0.118,0.011,0.026)+0.016*spot(0,0.104,0.011,0.009)
        +0.011*spot(0.012,0.099,0.007,0.006);
      const seam = 0.071+0.0015*Math.sin(x*210);
      const lips = spot(0,seam-0.005,0.018,0.004)+spot(0.006,seam+0.004,0.014,0.003);
      const crease = spot(0,seam,0.022,0.0025);
      const shade = 1-0.32*socket-0.17*spot(0,0.055,0.022,0.005)-0.5*crease
        -0.56*spot(0.009,0.096,0.004,0.0028)-0.23*spot(0,0.092,0.017,0.004);
      p.setZ(i,z+0.005*socket-0.006*cheek-nose*(female?0.87:1)-0.006*lips
        -0.004*spot(0,0.072,0.028,0.017)-0.004*spot(0.036,0.152,0.024,0.008));
      const blend = Math.min(1,1.45*lips+crease);
      rgb.setXYZ(i,T.MathUtils.lerp(rgb.getX(i),mouth.r,blend)*shade,
        T.MathUtils.lerp(rgb.getY(i),mouth.g,blend)*(shade-0.09*cheek),
        T.MathUtils.lerp(rgb.getZ(i),mouth.b,blend)*(shade-0.055*cheek));
    }
    // Smooth the sides along the vertical contours while retaining the
    // central lip, nose and eyelid relief. Account for unequal ring spacing.
    for (let pass=0;pass<1;pass++) {
      for (let i=segments;i<p.count-segments;i++) {
        const a=i-segments, b=i+segments;
        const u=(p.getY(i)-p.getY(a))/(p.getY(b)-p.getY(a));
        const strength=0.52*T.MathUtils.smoothstep(Math.abs(p.getX(i)),0.018,0.049);
        p.setX(i,T.MathUtils.lerp(p.getX(i),T.MathUtils.lerp(p.getX(a),p.getX(b),u),strength));
        p.setZ(i,T.MathUtils.lerp(p.getZ(i),T.MathUtils.lerp(p.getZ(a),p.getZ(b),u),strength));
      }
    }
    head.computeVertexNormals();
    parts.push(head,tint(loft([[-0.086,0.084,0.074,0.032],[-0.041,0.065,0.062,0.029],
      [0.012,0.054,0.055,0.02],[0.07,0.059,0.061,0.014],[0.118,0.066,0.073,0.013]],20),skin));
  }
  const add = (g: G, colour = skin) => parts.push(tint(g,colour));
  const iris = { Brown:0x483125, Blue:0x486c80, Green:0x4e664f, Grey:0x72787d }[a.eyes];
  for (const side of [-1,1]) {
    if (!cabin) {
      const x=side*(female?0.0324:0.0335);
      const eye = (g:G) => g.rotateY(-side*0.10).translate(x,0.134,-0.073);
      add(eye(oval(0,0,0,0.0182,0.017,0.0181,24)),0xb5a69b);
      add(eye(oval(0,0,-0.017,0.0066,0.0066,0.0018,20)),0x302a28);
      add(eye(oval(0,0,-0.0176,0.0057,0.0057,0.0016,20)),iris);
      add(eye(oval(0,0,-0.0187,0.0029,0.0029,0.0008,14)),0x110f11);
      add(eye(oval(-0.0019,0.002,-0.0193,0.0009,0.0009,0.0004)),0xfff8ea);
      add(cord(0.0027,[side*0.014,0.149,-0.099],[side*0.032,0.153,-0.099],[side*0.048,0.155,-0.093],[side*0.061,0.149,-0.08]),dye);
    } else {
      const x = side * 0.036;
      add(oval(side*0.092,0.117,0.001,0.015,0.031,0.018));
      add(oval(side*0.103,0.118,-0.005,0.005,0.017,0.011),lip);
      const eye = (g: G) => g.rotateY(-side*0.36).translate(x,0.134,-0.092);
      add(eye(oval(0,0,0,0.015,0.0055,0.005,14)),0xd0c4b8);
      add(eye(oval(0,0,-0.004,0.0056,0.0056,0.002)),iris);
      add(eye(oval(0,0,-0.006,0.003,0.0035,0.001)),0x161416);
      add(eye(oval(-0.0015,0.0018,-0.007,0.001,0.001,0.0006)),0xfff8ed);
      add(eye(cord(0.0016,[-0.015,0,0],[0,0.005,-0.004],[0.015,0,0])),0x412923);
      add(eye(cord(female?0.002:0.0031,[-side*0.019,0.016,-0.013],[side*0.005,0.021,-0.009],[side*0.021,0.016,0])),dye);
    }
    if (a.glasses !== "None") {
      const x = side * 0.036;
      add(new T.TorusGeometry(0.025,0.002,5,20).scale(1.11,0.78,1).translate(x,0.133,-0.124),0x202020);
      add(cord(0.002,[side*0.063,0.136,-0.124],[side*0.099,0.139,0]),0x252528);
      if (a.glasses === "Sunglasses") add(oval(x,0.133,-0.124,0.028,0.02,0.002,16),0x1a2329);
    }
    if (a.beard === "Beard" || a.beard === "Moustache")
      add(oval(0,0,0,0.018,0.006,0.005).rotateZ(-side*0.22).translate(side*0.014,0.082,-0.107),dye);
  }
  if (a.glasses !== "None") add(box(0,0.137,-0.124,0.021,0.003,0.004),0x242426);
  if (a.beard === "Beard" || a.beard === "Stubble") {
    const beard = loft([[a.beard === "Beard" ? 0.003 : 0.022,0.012,0.021,-0.072],
      [0.033,0.055*jaw,0.05,-0.054],[0.057,0.079*jaw,0.084,-0.018],[0.066,0.08*jaw,0.085,-0.016]],20);
    const v = beard.getAttribute("position");
    for (let i=0; i<v.count; i++) v.setY(i,v.getY(i)+0.04*(Math.abs(v.getX(i))/0.085)**3);
    beard.computeVertexNormals();
    add(beard,a.beard === "Beard" ? dye : new T.Color(skin).lerp(new T.Color(dye),0.44).getHex());
  }
  const hairStart = parts.length;
  if (a.hair !== "Bald") {
    if (!cabin) {
      if (!looseStyle(a.hair)) parts.push(locks(a.hair,dye,female));
    }
    else {
      const scalp = hair();
      // Tuck the lower edge of the hair into the temples and nape.
      const line = scalp.attributes.position;
      for (let i=0;i<line.count;i++) {
        const edge = Math.max(0,1-(line.getY(i)-0.138+(line.getZ(i)-0.008)*0.58)/0.052);
        // The nape starts lower than the fringe. Round out the back of
        // the cap so its upper rings stay outside the skull as they rise.
        const back = Math.max(0,(line.getZ(i)-0.008)/0.119);
        const crown = T.MathUtils.smoothstep(line.getY(i),0.12,0.22);
        line.setX(i,(line.getX(i)-0.006*crown)*(1-0.19*edge+0.06*crown));
        line.setZ(i,line.getZ(i)*(1-0.21*edge)+0.036*back*crown);
      }
      if (a.hair === "Swept" && a.hat === "None") {
        for (let i=0;i<line.count;i++) {
          const x=line.getX(i), y=line.getY(i), z=line.getZ(i);
          const lift=T.MathUtils.smoothstep(y,0.191,0.25)*T.MathUtils.smoothstep(-z,0.01,0.095);
          line.setY(i,y+lift*(0.018+x*0.11));
          line.setZ(i,z-lift*0.014);
        }
      }
      scalp.computeVertexNormals();
      if (a.hair === "Crop") scalp.scale(0.98,0.985,0.99);
      parts.push(tint(scalp,dye,0.22));
    }
    if (a.hair === "Fade") {
      add(oval(0,0.233,0.002,0.095,0.054,0.103,16),dye);
    }
    if (tiedStyle(a.hair)) {
      for (const {x,y,z} of ties(a)) add(oval(x,y,z,x?0.026:0.037,0.014,x?0.024:0.035),fabric[a.accent]);
      if (cabin) parts.push(tiedLengths(a,true));
    }
    if (a.hat === "None" && a.hair === "Centre part") {
      for (const side of [-1,1]) for (let i=0;i<6;i++)
        parts.push(tint(oval(0,0,0,0.037,0.083,0.03).rotateZ(side*0.63)
          .translate(side*0.061,0.214,-0.075+0.029*i),dye,0.24));
    }
    if (a.hat === "None" && (a.hair === "Curls" || a.hair === "Afro")) {
      const big = a.hair === "Afro";
      for (let i=0;i<48;i++) {
        const theta = i*2.4, y = i/48, r = Math.sqrt(1-y*y);
        const z = Math.cos(theta)*r, size = big?0.046:0.027;
        parts.push(tint(oval(Math.sin(theta)*r*(big?0.121:0.098),0.15+0.123*y-0.049*z,
          z*0.109,size,size,size,6),dye,0.31));
      }
    }
    if (a.hair === "Bun") {
      const high = a.hat === "None";
      const y = high ? 0.265 : 0.1, z = high ? 0.064 : 0.11;
      const bun = oval(0,y,z,0.053,0.058,0.058,cabin ? 10 : 32);
      const p = bun.attributes.position;
      for (let i=0;i<p.count;i++) {
        const theta = Math.atan2(p.getZ(i)-z,p.getX(i));
        const r = 1+0.073*Math.cos(13*theta+(p.getY(i)-y)*117);
        p.setX(i,p.getX(i)*r);
        p.setZ(i,z+(p.getZ(i)-z)*r);
      }
      bun.computeVertexNormals();
      parts.push(tint(bun,dye,0.24));
    }
    if (cabin && looseStyle(a.hair)) {
      const h = a.hair.includes("ob") ? 0.09 : 0.18;
      parts.push(tint(oval(0,0.18-h,0.076,0.113,h+0.038,0.072,14),dye,0.26));
      for (const side of [-1,1]) parts.push(tint(oval(side*0.089,0.177-h*0.8,0,0.028,h,0.077,10),dye,0.22));
    }
  }
  if (crown) crown.push(...parts.splice(hairStart));
  if (a.hat !== "None") {
    add(loft([[0.171,0.115,0.13],[0.194,0.117,0.133],[0.266,0.101,0.108],[0.292,0.058,0.062],[0.296,0,0]],20),fabric[a.accent]);
    if (a.hat === "Beanie") add(loft([[0.166,0.114,0.132],[0.17,0.122,0.14],[0.206,0.122,0.14],[0.21,0.114,0.131]],20),fabric[a.accent]);
    else if (a.hat === "Baseball cap") add(oval(0,0.179,-0.121,0.094,0.008,0.089,16),fabric[a.accent]);
    else add(oval(0,0.184,0,0.181,0.009,0.197,20),fabric[a.accent]);
  }
  const wide = a.face === "Round" ? 1.085 : a.face === "Long" ? 0.94 : 1, tall = a.face === "Long" ? 1.06 : a.face === "Round" ? 0.97 : 1;
  if (cabin) return mergeGeometries(parts).scale(wide,tall,1);
  // the face's own shape fades out down the neck, which runs on into the body's: the same points, shaded as one
  const face = parts[0], p = face.attributes.position, rgb = face.attributes.color, plain = new T.Color(skin);
  for (let i=0;i<p.count;i++) {
    const up = overNeck(p.getY(i),p.getZ(i)), t = T.MathUtils.smoothstep(up,0.015,0.05), own = T.MathUtils.smoothstep(up,0.002,0.04);
    p.setXY(i,p.getX(i)*T.MathUtils.lerp(1,wide,t),p.getY(i)*T.MathUtils.lerp(1,tall,t));
    rgb.setXYZ(i,T.MathUtils.lerp(plain.r,rgb.getX(i),own),T.MathUtils.lerp(plain.g,rgb.getY(i),own),T.MathUtils.lerp(plain.b,rgb.getZ(i),own));
  }
  for (const g of parts.slice(1)) g.scale(wide,tall,1);
  face.computeVertexNormals();
  weld(face,bodyForm(a.sex,a.build));
  return mergeGeometries(parts);
}

/** How far a point of the head is above where it's joined on: a slant up from the throat to the nape. */
const overNeck = (y: number, z: number) => y-0.018-0.57*(z+0.059);

/**
 * Join the head to the body where the body stops: the points they share are the body's, facing as they do there, and the
 * rest of the head's own neck, inside the body, goes (it would come out through a high collar).
 */
function weld(face: G, form: Form) {
  let ring = rims.get(form);
  if (!ring) {
    ring = [...new Set(rim(form.index))].filter(k => form.skin[3*k+1]>1.45);
    rims.set(form,ring);
  }
  const p = face.attributes.position, n = face.attributes.normal, { skin, normal } = form;
  // how high the join is, all round it
  const middle = ring.reduce((s,k) => s+skin[3*k+2],0)/ring.length, turn = (x: number, z: number) => Math.atan2(x,z-middle);
  const round = ring.map(k => [turn(skin[3*k],skin[3*k+2]),skin[3*k+1]-NECK]).sort((a,b) => a[0]-b[0]);
  // Pair each body vertex with a distinct face vertex. Independent
  // nearest-neighbour lookups used to collapse adjacent edges on turns.
  const matched = new Map<number,number>();
  for (const k of ring) {
    let best=Infinity, id=-1;
    for (let i=0;i<p.count;i++) {
      if (p.getY(i)>0.14 || matched.has(i)) continue;
      const d=(p.getX(i)-skin[3*k])**2+(p.getY(i)+NECK-skin[3*k+1])**2+(p.getZ(i)-skin[3*k+2])**2;
      if (d<best) { best=d; id=i; }
    }
    if (id>=0 && best<0.009**2) matched.set(id,k);
  }
  const under = new Uint8Array(p.count);
  for (let i=0;i<p.count;i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const on = matched.get(i);
    if (on === undefined && overNeck(y,z)>0.04) continue;
    if (on !== undefined) {
      p.setXYZ(i,skin[3*on],skin[3*on+1]-NECK,skin[3*on+2]);
      n.setXYZ(i,normal[3*on],normal[3*on+1],normal[3*on+2]);
      continue;
    }
    const a = turn(x,z), j = round.findIndex(r => r[0]>=a), before = round[j<=0 ? round.length-1 : j-1], after = round[j<0 ? 0 : j];
    if (y<Math.min(before[1],after[1])-0.001) under[i] = 1;
  }
  const index = face.index!.array, kept: number[] = [];
  for (let i=0;i<index.length;i+=3) if (!under[index[i]] && !under[index[i+1]] && !under[index[i+2]]) kept.push(index[i],index[i+1],index[i+2]);
  // Close mismatched edge subdivisions with a short inward return.
  const extra:number[] = [], inset=new Map<number,number>();
  const inner = (i:number) => {
    if (!inset.has(i)) inset.set(i,p.count+inset.size);
    return inset.get(i)!;
  };
  const edges=rim(Uint32Array.from(kept));
  for (let i=0;i<edges.length;i+=2) {
    const a=edges[i], b=edges[i+1];
    if (overNeck(p.getY(a),p.getZ(a))>0.025 || overNeck(p.getY(b),p.getZ(b))>0.025) continue;
    extra.push(b,a,inner(a),b,inner(a),inner(b));
  }
  for (const key of ["position","normal","color"]) {
    const attr=face.getAttribute(key), array=new Float32Array(3*(p.count+inset.size));
    array.set(attr.array);
    inset.forEach((j,i)=>{
      const pos=key==="position";
      array[3*j]=attr.getX(i)*(pos?0.88:1);
      array[3*j+1]=attr.getY(i)-(pos?0.009:0);
      array[3*j+2]=pos?middle+(attr.getZ(i)-middle)*0.88:attr.getZ(i);
    });
    face.setAttribute(key,new T.BufferAttribute(array,3));
  }
  face.setIndex(kept.concat(extra));
}
const rims = new WeakMap<Form, number[]>();
const NECK = 1.52; // (the head's joint, human.ts)

/** What a joint had hung on it, that the one-piece body does without: its name's kept, for what's found by it. */
const LIMBS = ["torso","leftArm","rightArm","leftHand","rightHand","leftLeg","rightLeg","leftShin","rightShin"];
const BY_KIND = { skin: "bodySkin", cloth: "bodyCloth", woven: "bodyWoven" } as const;

/**
 * Put a figure in what it wears (or out of the last of it): the body and what's cut from it, bent by the figure's joints,
 * and skirts, which hang. `userData.drape` shapes it all to how it stands now: call it before drawing.
 */
function put(group: T.Group, worn: Worn, materials: Record<keyof typeof BY_KIND, T.Material>, oldGeometry: Set<G>, oldMaterials: Set<T.Material>) {
  for (const old of [...group.children]) if (old.userData.worn) {
    oldGeometry.add((old as T.Mesh).geometry);
    oldMaterials.add((old as T.Mesh).material as T.Material);
    old.removeFromParent();
  }
  (group.userData.fit as (at: Form["at"]) => void)(worn.form.at);
  const add = (mesh: T.Mesh) => { mesh.castShadow = mesh.receiveShadow = true; mesh.userData.worn = true; group.add(mesh); };

  const bones = Array.from({length:BONE_COUNT},() => { const b = new T.Bone(); b.matrixWorldAutoUpdate = b.matrixAutoUpdate = false; return b; });
  const skeleton = new T.Skeleton(bones,bones.map(() => new T.Matrix4()));
  const joints = group.userData.joints as T.Object3D[], last = new Float32Array(joints.length*6).fill(NaN);
  let lastLift = 0;
  const bent = { matrices: new Float32Array(16*BONE_COUNT), version: 0, pose: () => {
    let moved = false;
    joints.forEach(({position:p,rotation:q},k) => {
      const now = [p.x,p.y,p.z,q.x,q.y,q.z];
      for (let i=0;i<6;i++) if (!(Math.abs(last[6*k+i]-now[i])<1e-5)) { last[6*k+i] = now[i]; moved = true; }
    });
    const lift = group.userData.chestLift ?? 0;
    if (!moved && lift === lastLift) return;
    lastLift = lift;
    boneMatrices(group,bent.matrices);
    bones.forEach((b,k) => b.matrixWorld.fromArray(bent.matrices,16*k));
    bent.version++;
  } };
  for (const kind of Object.keys(BY_KIND) as (keyof typeof BY_KIND)[]) {
    const g = worn.sheets[kind];
    if (!g) continue;
    const mesh = new T.SkinnedMesh(g,materials[kind]);
    mesh.name = BY_KIND[kind];
    // (the bones are in the figure's own space, not the world's)
    mesh.bindMode = T.DetachedBindMode;
    mesh.bind(skeleton,new T.Matrix4());
    mesh.boundingBox = new T.Box3(new T.Vector3(-1,-0.2,-1),new T.Vector3(1,2.2,1));
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0,1,0),1.7);
    mesh.userData.bent = bent;
    add(mesh);
  }

  const hung = worn.hanging.map(({cut,colour,woven,weave}) => {
    const skirt = buildSkirt(cut);
    const from = [[-0.1,HIP,0],[0.1,HIP,0],[0,HIP,0]].map(v => new T.Vector3(...v));
    const legs = ["leftLeg","rightLeg","torso"].map(name => group.getObjectByName(name)!.parent!);
    const limbs = legs.map(joint => ({ position: new T.Vector3(), rotation: joint.rotation }));
    const drape = () => {
      legs.forEach((joint,i) => limbs[i].position.subVectors(joint.position,from[i]));
      return skirt.drape(limbs[0],limbs[1],limbs[2],group.userData.hemSwing);
    };
    // (its weave coloured as it hangs standing, whatever it's doing when it's put on)
    const still = { position: new T.Vector3(), rotation: new T.Euler() };
    skirt.drape(still,still,still);
    tint(skirt.geometry.translate(0,HIP,0),colour,weave).translate(0,-HIP,0);
    skirt.geometry.boundingSphere = new T.Sphere(new T.Vector3(),1);
    const mesh = new T.Mesh(skirt.geometry,woven ? materials.woven : materials.cloth);
    mesh.name = "skirt";
    mesh.position.y = HIP;
    mesh.userData.drape = drape;
    drape();
    add(mesh);
    return drape;
  });
  const pose = () => {
    bent.pose();
    group.userData.followHair?.(joints[0],joints[1]);
  };
  group.userData.bend = pose; // (the bones alone: natively each skirt's asked for itself, port.ts)
  group.userData.drape = () => { pose(); for (const drape of hung) drape(); };
  group.userData.drape();
}

// Replace only renderable parts. The skeleton keeps its pose, attachments,
// held weapon and pedal targets. Mesh identities also key the native GPU cache.
export function dressFigures(a: Appearance, ...groups: T.Group[]) {
  dressForWeather(a,"clear",...groups);
}
export function dressForWeather(a: Appearance, weather: string, ...groups: T.Group[]) {
  // Keep the existing body and its GPU buffers when editing only the portrait.
  const bodyKey = [a.sex,a.build,a.skin,a.top,a.topColour,a.legs,a.legColour,a.hosiery,
    a.shoes,a.shoeColour,a.shoeTrim,a.accessory,a.accent,weatherLayer(a,weather)].join("/");
  const keepBody = groups.every(group => group.userData.bodyKey === bodyKey);
  const headKey = [a.sex,a.build,a.skin,a.face,a.eyes,a.hair,a.dye,a.hat,a.beard,a.glasses,a.accent].join("/");
  const keepHead = groups.every(group => group.getObjectByName("head")?.userData.headKey === headKey);
  if (keepBody && keepHead) return;
  const worn = keepBody ? undefined : wear(a,weather);
  const tied = tiedStyle(a.hair);
  const lengths = !keepHead && tied ? tiedLengths(a) : !keepHead && looseStyle(a.hair)
    ? locks(a.hair,hairDyes[a.dye],a.sex === "Female",bodyForm(a.sex,a.build),
        a.face === "Long" ? 1.06 : a.face === "Round" ? 0.97 : 1)
      .scale(a.face === "Round" ? 1.085 : a.face === "Long" ? 0.94 : 1,
        a.face === "Long" ? 1.06 : a.face === "Round" ? 0.97 : 1,1)
    : undefined;
  const crown:G[]=[];
  const parts: Record<string,G> = keepHead ? {} : { head: portrait(a,false,lengths ? undefined : crown) };
  const short = crown.length ? mergeGeometries(crown).scale(
    a.face==="Round" ? 1.085 : a.face==="Long" ? 0.94 : 1,
    a.face==="Long" ? 1.06 : a.face==="Round" ? 0.97 : 1,1).translate(0,-0.15,0) : undefined;
  if (worn) Object.assign(parts,{ leftShoe: worn.leftShoe, rightShoe: worn.rightShoe });
  const cloth = new T.MeshStandardMaterial({vertexColors:true, roughness:0.82});
  const skin = new T.MeshStandardMaterial({vertexColors:true, roughness:0.61});
  const woven = closeDetail(cloth.clone(), "twill");
  const oldGeometry = new Set<G>(), oldMaterials = new Set<T.Material>();
  for (const group of groups) {
    for (const name of ["hair","facialFeatures","jacketTrim","cabinHead"]) {
      if (keepHead && name === "cabinHead") continue;
      const old = group.getObjectByName(name) as T.Mesh | undefined;
      if (old) { oldGeometry.add(old.geometry); oldMaterials.add(old.material as T.Material); old.removeFromParent(); }
    }
    if (worn) for (const name of LIMBS) {
      const old = group.getObjectByName(name) as T.Mesh | undefined;
      if (!old?.isMesh) continue;
      const place = new T.Object3D();
      place.name = name;
      oldGeometry.add(old.geometry);
      oldMaterials.add(old.material as T.Material);
      old.parent!.add(place);
      old.removeFromParent();
    }
    for (const [name,g] of Object.entries(parts)) {
      const old = group.getObjectByName(name) as T.Mesh;
      const mesh = new T.Mesh(g,name === "head" ? skin : cloth);
      if (name === "head") {
        mesh.userData.headKey = headKey;
        const oldCrown=old.getObjectByName("crown") as T.Mesh | undefined;
        if (oldCrown) oldGeometry.add(oldCrown.geometry);
        const previous = old.getObjectByName("lengths") as T.Mesh | undefined;
        if (previous) { oldGeometry.add(previous.geometry); (previous as T.SkinnedMesh).skeleton.dispose(); }
        delete group.userData.followHair;
        delete group.userData.advanceHair;
        if (lengths) {
          const strands = drapedHair(lengths,skin);
          strands.name = "lengths";
          strands.castShadow = strands.receiveShadow = true;
          mesh.add(strands);
          group.userData.followHair = strands.userData.follow;
          group.userData.advanceHair = (dt:number,side:number,back:number) =>
            strands.userData.advance(dt,side,back,group.rotation.y);
        } else if (short) {
          const cap=new T.Mesh(short,skin);
          cap.name="crown";
          cap.position.y=0.15;
          cap.castShadow=cap.receiveShadow=true;
          mesh.add(cap);
          const compliance = a.hair==="Fade" || a.hair==="Crop" ? 0.002 :
            a.hair==="Afro" || a.hair==="Curls" ? 0.024 : 0.013;
          let prior=group.rotation.y+old.parent!.rotation.y, angle=0, velocity=0;
          group.userData.advanceHair=(dt:number,side:number,back:number)=>{
            const yaw=group.rotation.y+mesh.parent!.rotation.y;
            const turn=Math.atan2(Math.sin(yaw-prior),Math.cos(yaw-prior));
            prior=yaw;
            if (dt>=0.12) angle=velocity=0;
            else if (dt>0) {
              const h=dt/Math.ceil(dt*120);
              const target=compliance*T.MathUtils.clamp(side*12-turn/dt*0.4,-1,1);
              for (let i=0;i<Math.ceil(dt*120);i++) {
                velocity+=((target-angle)*430-velocity*26)*h;
                angle+=velocity*h;
              }
            }
            cap.rotation.set(-compliance*T.MathUtils.clamp(back*6,-1,1),0,angle);
          };
        }
      }
      mesh.name = name;
      if (old.parent!.name.endsWith("Ankle")) mesh.position.y = -old.parent!.position.y;
      mesh.castShadow = mesh.receiveShadow = true;
      oldGeometry.add(old.geometry);
      oldMaterials.add(old.material as T.Material);
      old.parent!.add(mesh);
      old.removeFromParent();
    }
    if (worn) {
      put(group,worn,{skin,cloth,woven},oldGeometry,oldMaterials);
      group.userData.bodyKey = bodyKey;
    }
    delete group.userData.cullRadius;
  }
  oldGeometry.forEach(g => g.dispose());
  oldMaterials.forEach(m => m.dispose());
}

// Keep the full face for open riders. Build the simpler enclosed version
// only on entering a car and reuse it until the next appearance change.
export function driverDetail(group: T.Group, a: Appearance) {
  const head = group.getObjectByName("head") as T.Mesh;
  let cabin = group.getObjectByName("cabinHead") as T.Mesh | undefined;
  return (enclosed: boolean) => {
    if (enclosed && !cabin) {
      cabin = new T.Mesh(portrait(a,true).translate(0,-0.026,0.015),head.material);
      cabin.name = "cabinHead";
      head.parent!.add(cabin);
    }
    if (cabin) cabin.visible = enclosed;
    head.visible = !enclosed;
  };
}
