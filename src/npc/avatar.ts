import { locks } from "./locks";
import { portraitMesh } from "./portraitMesh";
import { COLUMNS, bodice, collar, overShoulder, panel as piece, round, shapeOf, skinOver, soften, strap, type Row } from "./shoulders";
import { closeDetail } from "../render/closeDetail";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weatherLayer, type Appearance, tones, fabric, hairDyes } from "./appearance";
import { hair } from "./wardrobe";
import { buildSkirt, type SkirtCut } from "./skirt";

type G = T.BufferGeometry;
type Ring = [y: number, width: number, depth: number, z?: number];
const oval = (x: number, y: number, z: number, w: number, h: number, d: number, n = 14) =>
  new T.SphereGeometry(1, n, Math.max(4, n / 2)).scale(w, h, d).translate(x, y, z);
const box = (x: number, y: number, z: number, w: number, h: number, d: number) =>
  new T.BoxGeometry(w, h, d).translate(x, y, z);
const cord = (r: number, ...path: [number, number, number][]) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(path.map(v => new T.Vector3(...v))), path.length === 2 ? 1 : path.length * 4, r, 8);

// Horizontal sections, measured up from the animated joint. The front is -Z.
function loft(rows: Ring[], n = 28, stripe = false): G {
  if (stripe) n = 48;
  const xyz: number[] = [], indices: number[] = [];
  rows.forEach(([y, w, d, z = 0], j) => {
    for (let i = 0; i < n; i++) {
      let a = i * Math.PI * 2 / n;
      if (stripe) {
        const offset = i%24-12;
        if (Math.abs(offset)===2) a -= Math.sign(offset)*0.106;
      }
      xyz.push(Math.sin(a) * w, y, z - Math.cos(a) * d);
      if (j) {
        const l = j * n + i, r = j * n + (i + 1) % n;
        indices.push(l - n, l, r, l - n, r, r - n);
      }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** A limb's rows with more between them, on a curve through them: rounded along its length, not a run of cones. */
function rounded(rows: Ring[], step = 0.018): Ring[] {
  const out: Ring[] = [];
  const slope = (k: number, i: 1|2|3) => {
    const a = rows[k-1], b = rows[k], c = rows[k+1];
    if (!a || !c || !a[1] || !c[1] || b[0]-a[0] < 1e-4 || c[0]-b[0] < 1e-4) return undefined;
    const before = ((b[i]??0)-(a[i]??0))/(b[0]-a[0]), after = ((c[i]??0)-(b[i]??0))/(c[0]-b[0]);
    // (level at a peak or a waist, so nothing goes past the rows given)
    return before*after <= 0 ? 0 : 2*before*after/(before+after);
  };
  rows.forEach((b,k) => {
    out.push(b);
    const c = rows[k+1], span = c ? c[0]-b[0] : 0, n = Math.ceil(span/step);
    if (n < 2 || !b[1] || !c[1]) return;
    for (let j=1;j<n;j++) {
      const u = j/n;
      const at = (i: 1|2|3) => {
        const p = b[i]??0, q = c[i]??0, line = (q-p)/span, from = (slope(k,i)??line)*span, to = (slope(k+1,i)??line)*span;
        return p*(2*u**3-3*u*u+1)+from*(u**3-2*u*u+u)+q*(3*u*u-2*u**3)+to*(u**3-u*u);
      };
      out.push([b[0]+span*u,at(1),at(2),at(3)]);
    }
  });
  return out;
}

function tint(g: G, hex: number, variation = 0) {
  const p = g.getAttribute("position"), c = new T.Color(hex);
  const rgb = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const shade = 1 + variation * Math.sin(p.getX(i) * 62 + p.getY(i) * 85 + p.getZ(i) * 54);
    rgb.set([c.r * shade, c.g * shade, c.b * shade], i * 3);
  }
  g.setAttribute("color", new T.BufferAttribute(rgb, 3));
  g.deleteAttribute("uv");
  return g;
}

function portrait(a: Appearance, cabin = false) {
  const skin = tones[a.skin], dye = hairDyes[a.dye], female = a.sex === "Female";
  const jaw = (female ? 0.88 : 1) * (a.face === "Angular" ? 1.13 : a.face === "Oval" ? 0.94 : 1);
  const lip = new T.Color(skin).lerp(new T.Color(0x923e40),female?0.58:0.42).getHex();
  const parts: G[] = [];
  if (!cabin) {
    const face = portraitMesh(female,"head",skin);
    const p = face.attributes.position;
    for (let i=0;i<p.count;i++) {
      const y=p.getY(i);
      const taper = 1-T.MathUtils.smoothstep(y,0.042,0.112);
      p.setX(i,p.getX(i)*(1+(jaw/(female?0.88:1)-1)*taper));
      // Trim the hidden skull to fit beneath the close-cut scalp.
      if (a.hair !== "Bald" && y>0.108) {
        const back = T.MathUtils.smoothstep(p.getZ(i),-0.027,0.032);
        const fit = back*T.MathUtils.smoothstep(y,0.108,0.18);
        p.setX(i,p.getX(i)*(1-fit*0.08));
        p.setZ(i,p.getZ(i)*(1-fit*0.11));
      }
      if (y<0.006) {
        const fit = 1-T.MathUtils.smoothstep(y,-0.05,0.006);
        p.setX(i,T.MathUtils.lerp(p.getX(i),T.MathUtils.clamp(p.getX(i),-0.057,0.057),fit));
        p.setZ(i,T.MathUtils.lerp(p.getZ(i),T.MathUtils.clamp(p.getZ(i),-0.033,0.084),fit));
      }
    }
    face.computeVertexNormals();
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
  if (a.hair !== "Bald") {
    if (!cabin) parts.push(locks(a.hair,dye,female));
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
    if (a.hair === "Ponytail" || a.hair === "Plait") {
      const tie = a.hat === "None" ? 0.154 : 0.113;
      add(oval(0,tie,0.132,0.038,0.018,0.036),fabric[a.accent]);
      for (let i=0;i<10;i++) {
        const r = 0.034-i*0.0018;
        const x = a.hair === "Plait" ? (i%2?1:-1)*r*0.48 : 0.012*Math.sin(i*0.5);
        parts.push(tint(oval(x,tie-0.015-i*0.029,0.144+0.006*i,r,r*1.7,r),dye,0.25));
      }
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
    if (cabin && (a.hair === "Bob" || a.hair === "Long")) {
      const h = a.hair === "Bob" ? 0.09 : 0.18;
      parts.push(tint(oval(0,0.18-h,0.076,0.113,h+0.038,0.072,14),dye,0.26));
      for (const side of [-1,1]) parts.push(tint(oval(side*0.089,0.177-h*0.8,0,0.028,h,0.077,10),dye,0.22));
    }
  }
  if (a.hat !== "None") {
    add(loft([[0.171,0.115,0.13],[0.194,0.117,0.133],[0.266,0.101,0.108],[0.292,0.058,0.062],[0.296,0,0]],20),fabric[a.accent]);
    if (a.hat === "Beanie") add(loft([[0.166,0.114,0.132],[0.17,0.122,0.14],[0.206,0.122,0.14],[0.21,0.114,0.131]],20),fabric[a.accent]);
    else if (a.hat === "Baseball cap") add(oval(0,0.179,-0.121,0.094,0.008,0.089,16),fabric[a.accent]);
    else add(oval(0,0.184,0,0.181,0.009,0.197,20),fabric[a.accent]);
  }
  return mergeGeometries(parts).scale(a.face === "Round" ? 1.085 : a.face === "Long" ? 0.94 : 1,
    a.face === "Long" ? 1.06 : a.face === "Round" ? 0.97 : 1, 1).translate(0,0.026,-0.031);
}

/**
 * Shade the hips and a thigh as the one piece of cloth they are, so where they cross doesn't show: round the hips as a
 * whole, easing into the thigh's own shape below them. `atX` is the mesh's middle across the body.
 */
function runTogether(g: G, atX: number, width: number, depth: number) {
  const p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(), was = new T.Vector3();
  for (let i=0;i<p.count;i++) {
    const y = p.getY(i), w = T.MathUtils.smoothstep(y,-0.21,-0.09)*(1-T.MathUtils.smoothstep(y,0.05,0.09));
    if (!w) continue;
    v.set((p.getX(i)+atX)/width**2,0,p.getZ(i)/depth**2);
    if (v.lengthSq()<1e-6) continue;
    v.lerpVectors(was.fromBufferAttribute(n,i),v.normalize(),w).normalize();
    n.setXYZ(i,v.x,v.y,v.z);
  }
}

/**
 * Shade a limb straight across a joint at `y`: outward from its middle there, not turned in toward its closed end.
 * All of it within `full` of the joint, easing off by `gone`; `own` is the limb before it was bent.
 */
function acrossJoint(g: G, y: number, width: number, depth: number, full = 0.02, gone = 0.06, own = g.attributes.position) {
  const n = g.attributes.normal, v = new T.Vector3(), was = new T.Vector3();
  for (let i=0;i<n.count;i++) {
    const w = 1-T.MathUtils.smoothstep(Math.abs(own.getY(i)-y),full,gone);
    if (!w) continue;
    v.set(own.getX(i)/width**2,0,own.getZ(i)/depth**2);
    if (v.lengthSq()<1e-6) continue; // (the middle of a closed end)
    v.lerpVectors(was.fromBufferAttribute(n,i),v.normalize(),w).normalize();
    n.setXYZ(i,v.x,v.y,v.z);
  }
}

/** A loft's half width and depth at `y`, and how far back its middle is, its rows from the lowest up. */
function across(rows: Ring[], y: number): [number, number, number] {
  const k = rows.findIndex(row => row[0] >= y);
  if (k < 0) return [rows[rows.length-1][1],rows[rows.length-1][2],rows[rows.length-1][3]??0];
  if (!k) return [rows[0][1],rows[0][2],rows[0][3]??0];
  const lo = rows[k-1], hi = rows[k], u = (y-lo[0])/(hi[0]-lo[0]);
  return [T.MathUtils.lerp(lo[1],hi[1],u),T.MathUtils.lerp(lo[2],hi[2],u),T.MathUtils.lerp(lo[3]??0,hi[3]??0,u)];
}

// A bare thigh, up from the knee, and how much it's slimmed under a skirt.
const THIGH: Ring[] = rounded([[-0.477,0.045,0.048],[-0.45,0.059,0.068],[-0.418,0.062,0.071],[-0.38,0.069,0.079],[-0.26,0.085,0.096],
  [-0.19,0.095,0.105],[-0.13,0.1,0.109],[-0.06,0.105,0.115],[0,0.108,0.12],[0.058,0.069,0.105]]);
const underSkirt = (y: number, mini: boolean) => mini ? 1-0.2*T.MathUtils.smoothstep(y,-0.36,-0.19) : 1-0.22*T.MathUtils.smoothstep(y,-0.19,0);

/** How a skirt, or a dress below the waist, is cut (skirt.ts). `hips` are the body's own rows there. */
function skirtCut(style: string, dress: boolean, hips: Ring[], limb: number, size: number, covered: number): SkirtCut {
  const mini = style === "Mini skirt", tennis = style === "Tennis skirt", pleats = tennis || style === "Pleated skirt";
  const fitted = mini || style === "Pencil skirt";
  const clear = fitted ? 0.006 : 0.013;
  const top = dress ? 0.075 : 0.055;
  // (over the body, closing on it at the top of a dress, where the one cloth goes on up)
  const body = (y: number): [number, number, number] => {
    const [w,d,o] = across(hips,Math.max(y,0.012)), out = dress ? 1-T.MathUtils.smoothstep(y,0,top) : 1;
    const over = (r: number) => r*(1+0.02*out)+0.001+0.003*out;
    return [over(w),over(d+o),over(d-o)];
  };
  // in front it's flat from the stomach down to the thighs, coming in a little all the way
  const STOMACH = 0.055, stomach = body(STOMACH)[2];
  const flat = (y: number, deep: number) => T.MathUtils.lerp(stomach,Math.min(stomach-0.004,deep),T.MathUtils.smoothstep(-y,-STOMACH,0.2));
  const hip = across(THIGH,-0.2)[1]*underSkirt(-0.2,mini)*limb+clear;
  const front = (y: number): [number, number, number] => { const [w,back,ahead] = body(y); return [w,back,y<STOMACH ? flat(y,hip) : ahead]; };
  return {
    length: mini ? (dress ? 0.25 : 0.235) : tennis ? 0.25 : style === "Midi skirt" ? 0.56 : fitted ? 0.45 : 0.37,
    top, body: front,
    thigh: r => {
      const [w,d] = across(THIGH,Math.min(-r,-0.06)), slim = underSkirt(-r,mini)*limb, deep = d*slim+clear;
      // (as full behind as the hips are, easing into the thighs below them)
      const [,back] = body(0);
      return [w*slim+clear,T.MathUtils.lerp(Math.max(deep,back),deep,T.MathUtils.smoothstep(r,0.02,0.2)),r<0.2 ? flat(-r,hip) : deep];
    },
    loose: fitted ? 0 : (style === "Denim skirt" ? 0.03 : 0.075)*size,
    covered,
    pleats: pleats ? 28 : style === "Denim skirt" || fitted ? 0 : 7,
    fold: pleats ? 0.016 : 0.013,
    wrapped: style === "Wrap skirt",
  };
}

function outfit(base: Appearance, weather: string) {
  const layer = weatherLayer(base,weather);
  const a = {...base, top: layer === "None" ? base.top : layer};
  const wool = layer === "Wool coat";
  const female = a.sex === "Female", skin = tones[a.skin], accent = fabric[a.accent];
  const coat = fabric[a.topColour], trousers = fabric[a.legColour], shoe = fabric[a.shoeColour];
  const [waist, shoulder, depth, limb] = {
    Regular:[1,1,1,1], Slim:[0.87,0.9,0.88,0.86], Athletic:[0.93,1.1,1.02,1.08],
    Broad:[1.14,1.12,1.13,1.11], Full:[1.31,1.08,1.26,1.14],
  }[a.build];
  const w = waist*(female?0.85:1), shoulders = shoulder*(female?0.89:1);
  const skirt = a.legs.endsWith("skirt"), mini = a.legs === "Mini skirt";
  const shirt = a.top !== "T-shirt" && a.top.endsWith("shirt") || a.top === "Shirt";
  const sport = a.top === "Track jacket" || a.top === "Sports jersey";
  const vneck = a.top === "V-neck tee";
  const linen = a.top === "Linen blazer", swim = a.top === "Bikini top", miniDress = a.top === "Mini dress";
  const bikini = a.legs === "Bikini bottoms", beach = a.legs === "Beach shorts";
  const crop = swim || a.top === "Ribbed crop" || a.top === "Baby tee";
  const fittedShorts = crop && !skirt && (female || a.legs === "Bike shorts" || a.legs === "Denim shorts" || bikini);
  // (sleeveless: the shoulders and what's over them are shoulders.ts's)
  const bare = miniDress || swim || a.top === "Ribbed crop" || a.top === "Vest" || a.top === "Evening dress";
  const shoulderX = 0.24*shoulders-0.055*limb;
  const moto = a.top === "Moto jacket", varsity = a.top === "Varsity jacket";
  const boxy = a.top === "Boxy tee";
  const padded = a.top === "Puffer", short = miniDress || crop || boxy || ["Polo","T-shirt","Vest","Sports jersey","Day dress","Evening dress","V-neck tee","Striped tee","Oversized tee","Short sleeve shirt"].includes(a.top);
  const flank = female ? 0.095 : 0.085; // (how far past the hip joint the hips go)
  const hips = mini || female ? 0.1 + flank*limb : 0.201*limb;
  const dress = a.top.endsWith("dress");
  const outer = layer !== "None" || a.top === "Field jacket" || a.top === "Raincoat" || a.top === "Blazer";
  const hem = linen ? -0.083 : wool ? -0.23 : a.top === "Raincoat" ? -0.139 : outer ? -0.045 : -0.018;
  const chest = 0.124 * depth + (female?0.012:0);
  const sections: Ring[] = [
    [hem,0.001,0.001],[hem+0.004,hips,0.134*depth],[hem+0.026,hips*1.02,0.138*depth],
    [0.105,hips*0.94,0.129*depth],[0.176,0.172*w,0.115*depth],[0.21,0.17*w,0.114*depth],
    [0.222,0.168*w,0.112*depth],[0.33,0.177*w,0.115*depth,0.005],
  ];
  // The chest, and the shoulders sloping up from the arms to the neck, with whatever's worn lying `ease` off them.
  const ease = bare ? 0 : padded ? 0.02 : wool ? 0.018 : outer || moto || varsity || linen ? 0.013 : boxy || a.top === "Oversized tee" ? 0.011 : 0.008;
  const chestX = (female?0.178:0.192)*shoulders, deep = (chest-0.124*depth)*0.5;
  const upperBody: Ring[] = [
    [0.395,chestX*0.985,0.119*depth+(bare?0:deep),0.002],[0.43,chestX,0.121*depth+(bare?0:deep),-0.001],[0.47,chestX*0.985,0.119*depth+(bare?0:deep),0.002],
    [0.505,chestX*0.945,0.112*depth,0.004],[0.535,chestX*0.94,0.102*depth,0.006],[0.556,shoulderX*0.97,0.09*depth,0.007],
    [0.572,shoulderX*0.9,0.08*depth,0.008],[0.585,shoulderX*0.76,0.071,0.008],[0.597,shoulderX*0.6,0.066,0.007],
    [0.61,shoulderX*0.47,0.066,0.005],[0.622,0.063,0.06,-0.001],[0.634,0.052,0.05,-0.009],[0.645,0.04,0.04,-0.01], // (in under the head's own neck)
  ];
  for (const [y,x,z,o] of upperBody) {
    const off = ease*(1-T.MathUtils.smoothstep(y,0.605,0.63));
    sections.push([y+0.6*off*T.MathUtils.smoothstep(y,0.5,0.56),x+off,z+off,o]);
  }
  // Under a short top the hips show: they close between the thighs, which come out of them (runTogether).
  const hipped = crop && !skirt;
  if (crop) {
    // Match the outer thigh at the pivot, then taper into the natural waist.
    const seat = 0.1 + (fittedShorts || mini || (female && skirt) ? flank : 0.105)*limb;
    const waistRadius = 0.172*w;
    sections.splice(0,4,
      ...(hipped ? [[-0.124,0.001,0.001],[-0.12,seat*0.3,0.082*depth],[-0.092,seat*0.5,0.096*depth],[-0.066,seat*0.7,0.106*depth],
        [-0.04,seat*0.86,0.112*depth],[-0.014,seat*0.95,0.116*depth],[0.012,seat*0.99,0.119*depth],[0.039,seat*0.994,0.121*depth]] as Ring[]
        : [[-0.046,0.001,0.001],[-0.022,seat*0.966,0.113*depth],
      [0.006,seat,0.123*depth],[0.039,seat*0.994,0.127*depth]] as Ring[]),
      [0.084,waistRadius+(seat-waistRadius)*0.72,0.125*depth],
      [0.122,waistRadius+(seat-waistRadius)*0.32,0.119*depth],
      [0.136,waistRadius+(seat-waistRadius)*0.19,0.117*depth],
      [0.139,waistRadius+(seat-waistRadius)*0.16,0.116*depth]);
  }
  if ((mini || female) && !crop) {
    // The hem should follow the thigh instead of widening below the waist.
    sections[2][1] = hips;
    sections[3][1] = T.MathUtils.lerp(hips,0.172*w,0.48);
    sections[1][2] *= 0.91;
    sections[2][2] *= 0.91;
  }
  // (a woman's hips are fuller behind than in front)
  if (female && !hipped) for (const row of sections) row[3] = (row[3]??0)+0.01*(1-T.MathUtils.smoothstep(row[0],0.05,0.15));
  // (a skirt goes on from here: the body above ends inside its top)
  const hipRows = sections.slice(1).map(row => [...row] as Ring); // (the hips themselves, before a loose top hangs over them)
  // a top's tucked in; a coat hangs over it, and clear of it
  const over = skirt && !dress && (outer || linen);
  if (skirt && !over) {
    // on the body's own curve to just under the skirt's top edge, then in
    const y = dress ? 0.053 : 0.033, [x,z,o] = across(hipRows,y);
    const above = sections.filter(row => row[0]>y+0.004), foot = across(hipRows,0.02);
    sections.splice(0,sections.length,[0.02,0.001,0.001,foot[2]],[0.021,foot[0]*0.92,foot[1]*0.92,foot[2]],[y,x*0.985,z*0.985,o],...above);
  }
  if (over) for (const row of sections) { const out = 1-T.MathUtils.smoothstep(row[0],0.08,0.2); row[1] *= 1+0.32*out; row[2] *= 1+(wool?0.13:0.3)*out; }
  const loose = (y: number) => 1-T.MathUtils.smoothstep(y,0.34,0.47); // (a loose top hangs from the shoulders, which it fits)
  if (boxy && !skirt) sections[0][0] -= 0.075;
  if (boxy || varsity || moto || linen) {
    for (const row of sections.slice(1)) {
      row[1] *= 1+(boxy?0.12:0.08)*loose(row[0]);
      row[2] *= 1+0.08*loose(row[0]);
      if (boxy && !skirt) row[0] -= 0.075*(1-T.MathUtils.smoothstep(row[0],0.02,0.42));
    }
  }
  if (wool) for (const row of sections) { row[1]*=1+0.12*loose(row[0]); row[2]*=1+0.15*loose(row[0]); }
  if (a.top === "Oversized tee") for (const row of sections) row[1] *= 1+0.12*loose(row[0]);
  // Extra rings in the bodice let the cloth turn gradually over the ribcage.
  const fit = sections.flatMap((r,i): Ring[] => {
    const next = sections[i+1];
    if (!next || next[0]-r[0]<0.038) return [r];
    const interpolate = (u: number): Ring => [r[0]+u*(next[0]-r[0]),r[1]+u*(next[1]-r[1]),
      r[2]+u*(next[2]-r[2]),T.MathUtils.lerp(r[3]??0,next[3]??0,u)];
    return [r,interpolate(1/3),interpolate(2/3)];
  });
  // Closely spaced rows keep the swim trim crisp without an extra floating band.
  if (swim) fit.splice(fit.findIndex(row=>row[0]>0.348),1,
    [0.348,0.177*w,0.119*depth,0.004],
    [0.351,0.177*w,0.12*depth,0.004],
    [0.362,0.178*w,0.121*depth,0.003],
    [0.365,0.179*w,0.122*depth,0.003]);

  // Follow the neck opening around the body with shared contour rows.
  // The narrow binding and exposed neck then bend with the shirt.
  const striped = a.top === "Striped tee" || a.top === "Flannel shirt";
  if (striped) {
    // Interpolate the shirt at both edges of each stripe. The colour and
    // the cloth now share vertices even where the fabric folds.
    for (let band=0;band<9;band++) {
      for (const offset of [-0.011,-0.009,0.009,0.011]) {
        const y = 0.033+0.068*band+offset;
        const j = fit.findIndex(row=>row[0]>=y);
        const lo=fit[j-1], hi=fit[j];
        if (y-lo[0]<0.0001 || hi[0]-y<0.0001) continue;
        const u=(y-lo[0])/(hi[0]-lo[0]);
        const value = (k:number) => T.MathUtils.lerp(lo[k]??0,hi[k]??0,u);
        fit.splice(j,0,[y,value(1),value(2),value(3)]);
      }
    }
  }
  const profile = fit.slice();
  if (vneck) {
    const at = fit.findIndex(row=>row[0]>0.546);
    fit.splice(at,fit.findIndex(row=>row[0]>0.562)-at,[0.549,0,0],[0.551,0,0],[0.559,0,0],[0.561,0,0]);
  }
  // a woman's bust: the cloth over it, and whatever's worn on that, out by as much
  const bust = (x: number, y: number, z: number) => female && z<0 ? 0.012*Math.exp(-(((Math.abs(x)-0.078)/0.074)**2+((y-0.434)/0.077)**2)) : 0;
  const chestShape = (x: number, y: number) => Math.exp(-(((Math.abs(x)-0.078)/0.074)**2+((y-0.434)/0.077)**2));
  // bare shoulders: the skin, and the top from the ribs up to its neckline and its straps, cut to lie on it
  const shape = shapeOf(profile.map(([y,x,z,o=0]): Row => [y,x,z,o]),(x,y,z) => (z<0 ? chestShape(x,y)*(female?0.019:0.008) : 0)+bust(x,y,z));
  const RIBS = 0.34;
  // the neckline: its height in the middle of the front, at the sides under the arms, and behind
  const halter = a.top === "Ribbed crop";
  const [front,under,behind] = swim ? [0.487,0.43,0.41] : miniDress ? [0.512,0.476,0.47] : a.top === "Vest" ? [0.512,0.474,0.54] : a.top === "Evening dress" ? [0.506,0.474,0.49] : [0.603,0.472,0.603];
  const neckline = (at: number) => {
    const c = Math.cos(at), up = halter ? T.MathUtils.smoothstep(Math.abs(c),0.3,0.86) : Math.abs(c)**1.5;
    // (a vest's rises to its straps in a curve, inside and out)
    const scoop = halter || swim || miniDress ? 0 : 0.034*Math.exp(-(((Math.abs(Math.sin(at))*chestX-0.09*shoulders)/(0.034*shoulders))**2));
    return under+((c>0?front:behind)-under)*up+scoop;
  };
  const upper = bare ? bodice(shape,RIBS+(swim?0.027:0),neckline) : [];
  if (bare) {
    fit.splice(fit.findIndex(row => row[0]>RIBS+(swim?0.026:0)),fit.length);
    for (const row of fit) { const near = 0.004*T.MathUtils.smoothstep(row[0],0.22,RIBS); row[1] += near; row[2] += near; }
  }
  const ribs = fit.length*COLUMNS; // (the points of it below the bodice)
  const shell = loft([...fit,...upper.map((_,j): Ring => [1+j,0,0])],COLUMNS);
  upper.flat().forEach((p,i) => shell.attributes.position.setXYZ(ribs+i,p.x,p.y,p.z));
  const cloth = shell.attributes.position;
  for (let i=0;i<ribs;i++) {
    if (vneck) {
      const h = cloth.getY(i);
      if (h>0.425 && h<0.627) {
        const angle = i%52 * Math.PI/26;
        const edge = Math.cos(angle)>0 ? 0.498+0.115*Math.min(1,Math.abs(Math.sin(angle))*1.7) : 0.613;
        const y = h<0.549 ? T.MathUtils.lerp(0.424,edge-0.012,(h-0.424)/0.125)
          : h<0.562 ? edge+h-0.561 : T.MathUtils.lerp(edge,0.628,(h-0.561)/0.067);
        const j = profile.findIndex(row=>row[0]>=y);
        const lo=profile[j-1], hi=profile[j], u=(y-lo[0])/(hi[0]-lo[0]);
        const value = (k:number) => T.MathUtils.lerp(lo[k]??0,hi[k]??0,u);
        cloth.setXYZ(i,Math.sin(angle)*value(1),y,value(3)-Math.cos(angle)*value(2));
      }
    }
    const x=cloth.getX(i), y=cloth.getY(i), z=cloth.getZ(i);
    const waistFold = Math.exp(-(((y-0.194)/0.092)**2));
    const fold = 0.004*(Math.sin(y*66+x*19)*Math.sin(x*28)+waistFold*Math.cos(y*146+x*32))*(bare?1-T.MathUtils.smoothstep(y,0.25,RIBS-0.01):1)
      *(miniDress ? 0.12 : skirt && !over ? T.MathUtils.smoothstep(y,0.075,0.13) : 1); // (flat where it goes into a skirt, and taut all over in a bodycon dress)
    if (dress) {
      // Turn the cloth in at the waist and slope it toward the neck.
      cloth.setX(i,x*(1-0.06*waistFold));
      if (!bare) cloth.setY(i,y-0.02*T.MathUtils.smoothstep(y,0.50,0.61)*Math.min(1,Math.abs(x)/0.2));
    }
    cloth.setZ(i,z+fold-(z<0 ? chestShape(x,y)*(female?0.019:0.008) : 0)-bust(x,y,z));
  }
  shell.computeVertexNormals();
  const torso = [tint(shell,coat,0.036)];
  const panel = shell.attributes.color;
  const hemY = swim ? 0.35 : a.top === "Baby tee" ? 0.221 : 0.278;
  const trimColour = new T.Color(accent);
  const flesh = new T.Color(skin), waistbandColour = new T.Color(trousers);
  // Keep the lower torso and top on one continuous surface. The top of
  // the trousers follows the same waist, including during a hip turn.
  for (let i=0;i<cloth.count;i++) {
    const x=cloth.getX(i), y=cloth.getY(i), z=cloth.getZ(i);
    if (striped && y>0 && y<0.61 && Math.abs(y-0.033-0.068*Math.round((y-0.033)/0.068))<0.01)
      panel.setXYZ(i,trimColour.r,trimColour.g,trimColour.b);
    if (vneck) {
      const row = fit[Math.floor(i/52)][0];
      if (row>=0.561) panel.setXYZ(i,flesh.r,flesh.g,flesh.b);
      else if (row>=0.551) panel.setXYZ(i,trimColour.r,trimColour.g,trimColour.b);
    }
    if (crop && y<hemY) {
      const waistband = y<0.138;
      const c = waistband ? waistbandColour : flesh;
      const ao = waistband ? (y>0.121 ? 0.82 : 1) : 0.88 + 0.12*Math.sin((y-0.138)*23);
      panel.setXYZ(i,c.r*ao,c.g*ao,c.b*ao);
    }
    // Colour the open jacket and lapels on the fitted shell so they follow the chest.
    if (linen && z<0) {
      const edge = w*(0.031+0.068*T.MathUtils.smoothstep(y,0.25,0.6)+0.04*(1-T.MathUtils.smoothstep(y,-0.08,0.15)));
      if (Math.abs(x)<edge) {
        const c = y<0.112 ? waistbandColour : y>0.55+Math.abs(x)*0.6 ? flesh : trimColour;
        panel.setXYZ(i,c.r,c.g,c.b);
      } else if (y>0.31 && y<0.6 && Math.abs(x)<edge+(y>0.51?0.045:0.027)) {
        panel.setXYZ(i,panel.getX(i)*0.77,panel.getY(i)*0.77,panel.getZ(i)*0.77);
      }
    }
    if (swim && y>0.35 && y<0.364) panel.setXYZ(i,trimColour.r,trimColour.g,trimColour.b);
    if (moto && z<0 && Math.abs(x) < 0.056*w + 0.06*T.MathUtils.smoothstep(y,0.36,0.59))
      panel.setXYZ(i,trimColour.r,trimColour.g,trimColour.b);
  }
  const add = (g: G, colour: number) => {
    const p = g.attributes.position;
    for (let i=0;i<p.count;i++) p.setZ(i,p.getZ(i)-bust(p.getX(i),p.getY(i),p.getZ(i)));
    torso.push(tint(g,colour));
  };
  let skinned = 0; // (how many of the torso's first points are its bare shoulders)
  if (bare) {
    const own = skinOver(shape,Math.min(under,behind)-0.02);
    skinned = own.attributes.position.count;
    torso.unshift(tint(own,skin));
    const [inner,outer] = swim ? [0.086,0.098] : miniDress ? [0.088,0.106] : [0.064,0.116];
    if (halter) torso.push(tint(loft([[0.594,shape.width(0.594)+0.003,0.071,0.007],[0.612,0.078,0.071,0.002],[0.632,0.069,0.068,-0.004],[0.634,0.065,0.065,-0.004],[0.626,0.055,0.055,-0.004]],48),coat));
    else for (const side of [-1,1]) torso.push(tint(strap(shape,side,inner*shoulders,outer*shoulders,neckline),coat));
  }
  if (crop) {
    if (!swim) add(loft([[hemY-0.006,0.178*w,0.12*depth],[hemY+0.008,0.179*w,0.121*depth]],48),coat);
  }
  if (moto || varsity) {
    const metal = 0xbeb9aa;
    const rib = new T.Color(coat).multiplyScalar(0.57).getHex();
    add(loft([[-0.02,hips*1.08,0.15*depth],[0.018,hips*1.113,0.154*depth]],36),rib);
    for (const side of [-1,1]) {
      const path = sections.filter((row,i) => i>0 && row[0]<0.605).map(([y,r,d,o]) => {
        const x = moto ? 0.056*w+0.06*T.MathUtils.smoothstep(y,0.36,0.59) : 0.006;
        const z = (o??0)-d*Math.sqrt(Math.max(0,1-(x/r)**2))-0.006;
        return [side*x,y,z-(female && moto ? 0.019*Math.exp(-(((y-0.43)/0.09)**2)) : 0)] as [number,number,number];
      });
      add(cord(moto?0.003:0.005,...path),moto?metal:rib);
      if (moto) {
        const edge = (y: number) => 0.056*w+0.06*T.MathUtils.smoothstep(y,0.36,0.59)-0.004, wide = (y: number) => edge(y)+0.012+0.04*T.MathUtils.smoothstep(y,0.4,0.5);
        torso.push(tint(piece(shape,y => side<0 ? -wide(y) : edge(y),y => side<0 ? -edge(y) : wide(y),0.4,0.565,0.009),rib));
        const stud = shape.point(Math.asin((wide(0.54)-0.014)/shape.width(0.54)),0.54,0.01);
        torso.push(tint(oval(side*stud.x,stud.y,stud.z,0.006,0.006,0.004),metal));
        add(cord(0.004,[side*0.097*w,0.12,-0.137*depth],[side*0.155*w,0.216,-0.082*depth]),metal);
      } else {
        for (const [x,y,z] of path.filter((_,i)=>i%2===0)) if (side===1) add(oval(x,y,z-0.004,0.007,0.007,0.004),metal);
      }
    }
  }
  if (wool) {
    add(loft([[0.566,0.146,0.122],[0.6,0.146,0.126],[0.64,0.122,0.11],[0.672,0.094,0.092],[0.67,0.066,0.066]],32),0xc7b69a);
    for (const side of [-1,1]) for (const y of [0.09,0.2,0.31,0.42]) {
      const at = shape.point(Math.asin(0.053/shape.width(y)),y,0.004);
      torso.push(tint(oval(side*at.x,at.y,at.z,0.013,0.013,0.009),0x38291c));
    }
  }
  if (layer === "Denim jacket" || layer === "Leather jacket") for (const side of [-1,1])
    add(box(side*0.101,0.438,-chest*0.91,0.097,layer==="Denim jacket"?0.103:0.014,0.027),layer==="Denim jacket"?coat:0xaba69b);
  if (dress && !miniDress) {
    const trim = new T.Color(coat).multiplyScalar(0.67).getHex();
    if (!bare) add(loft([[0.62,0.088,0.082],[0.627,0.087,0.081],[0.637,0.082,0.076],[0.636,0.062,0.058]],40),trim);
    add(loft([[0.171,0.169*w,0.119*depth],[0.178,0.17*w,0.119*depth],[0.193,0.167*w,0.118*depth],
      [0.197,0.167*w,0.119*depth]],44),trim);
  }
  if (striped) {
    if (a.top === "Flannel shirt") for (let i=0;i<16;i++) {
      const r=i*Math.PI/8;
      add(cord(0.004,...sections.filter((row,i) => i>1 && row[0]<0.6).map(([y,x,z,o])=>[x*Math.sin(r),y,(o??0)-z*Math.cos(r)] as [number,number,number])),accent);
    }
  }
  /** Something sewn on down the front, its middle on the cloth at a height. */
  const button = (y: number, r: number, colour: number) => { const at = shape.point(0,y,0.004); torso.push(tint(oval(at.x,at.y,at.z,r,r,0.004),colour)); };
  if (a.top === "Henley" || a.top === "Polo") for (const y of [0.5,0.535,0.57]) button(y,0.007,0xe5ded0);
  if (padded) for (let y=0.065;y<0.5;y+=0.078) { // (quilted in even rolls)
    const [x,z,o] = across(profile,y), [x0,z0,o0] = across(profile,y-0.039), [x1,z1,o1] = across(profile,y+0.039);
    add(loft([[y-0.039,x0-0.002,z0-0.002,o0],[y-0.024,(x+x0)/2+0.013,(z+z0)/2+0.017,(o+o0)/2],[y,x+0.018,z+0.024,o],[y+0.024,(x+x1)/2+0.013,(z+z1)/2+0.017,(o+o1)/2],[y+0.039,x1-0.002,z1-0.002,o1]],40),coat);
  }
  if (a.top === "Hoodie" || a.top === "Raincoat") {
    add(oval(0,0.56,0.1*depth,0.128,0.105,0.07,24),coat);
    for (const side of [-1,1]) torso.push(tint(cord(0.0035,...[0.6,0.57,0.53,0.49,0.455].map((y,i) => {
      const at = shape.point(Math.asin((0.05-0.002*i)/shape.width(y)),y,0.006);
      return [side*at.x,at.y,at.z] as [number,number,number];
    })),0xccc3ac));
  }
  if (a.top === "Hoodie") add(oval(0,0.145,-0.1*depth,0.142,0.083,0.043*depth),coat);
  if (a.top === "Blazer" || shirt || a.top === "Polo") {
    if (a.top === "Blazer") {
      // the shirt in the opening, and a lapel each side of it, rolled back to a notch
      const open = (y: number) => 0.004+0.062*T.MathUtils.smoothstep(y,0.27,0.575);
      torso.push(tint(piece(shape,y => -open(y),open,0.27,0.585,0.003),0xeae3cf));
      const lapel = new T.Color(coat).multiplyScalar(1.3).getHex();
      for (const side of [-1,1]) {
        const wide = (y: number) => open(y)+0.004+(y<0.5 ? 0.05*T.MathUtils.smoothstep(y,0.27,0.5) : y<0.512 ? 0.024 : 0.034);
        torso.push(tint(piece(shape,y => side<0 ? -wide(y) : open(y)-0.003,y => side<0 ? 0.003-open(y) : wide(y),0.272,0.58,0.008),lapel));
      }
    }
    torso.push(tint(collar(shape),a.top === "Blazer" ? 0xeae3cf : coat));
  }
  if (outer || padded || shirt || a.top === "Track jacket") {
    if (shirt || a.top === "Blazer") {
      for (const y of a.top === "Blazer" ? [0.13,0.24] : [0.02,0.12,0.22,0.32,0.42,0.51,0.58]) button(y,0.007,0xc6b9a6);
    } else torso.push(tint(cord(0.005,...sections.filter((row,i) => i>0 && row[0]<0.605).map(([y]): [number,number,number] => {
      const at = shape.point(0,y,padded?0.024*(1-T.MathUtils.smoothstep(y,0.45,0.52)):0.003);
      return [0,at.y,at.z];
    })),0x292925));
    if (outer) for (const side of [-1,1]) {
      add(box(0,0,0,0.103*w,0.111,0.015).rotateY(-side*0.37).translate(side*0.112*w,0.115,-0.109*depth),coat);
      add(box(side*0.112*w,0.172,-0.113*depth,0.109*w,0.03,0.012),coat);
      add(oval(side*0.112*w,0.171,-0.12*depth,0.008,0.008,0.004),0x544b40);
    }
  }
  const neck = a.top === "Jumper" || outer ? 0.646 : 0.633;
  if (!vneck && !bare && !linen) {
    // (the neckband, up out of the shoulders)
    const [x,z,o] = across(profile,0.6);
    add(loft([[0.6,x+0.001,z+0.001,o],[0.613,x*0.84+0.004,z*0.95+0.005,o*0.7],[(0.615+neck)/2,0.087,0.082,0.001],[neck-0.003,0.083,0.079,-0.002],[neck,0.08,0.076,-0.002],[neck-0.004,0.061,0.055]],40),coat);
  }
  if (a.top === "Field jacket") {
    const seam = new T.Color(coat).multiplyScalar(0.67).getHex();
    for (const side of [-1,1]) {
      const x=side*0.118*shoulders;
      torso.push(tint(cord(0.0025,...overShoulder(shape,x,0.4,0.5,0.004)),seam));
      add(cord(0.004,[side*0.045,0.463,-chest-0.005],[x,0.462,-0.11*depth],
        [side*0.153*shoulders,0.46,-0.086*depth]),seam);
    }
  }
  if (a.accessory === "Chain" && !outer) {
    const gold = 0xe0b264;
    // (on the skin, or over the cloth, clear of its folds)
    const off = halter ? 0.0095 : bare ? 0.0025 : 0.0065;
    const low = bare ? Math.min(0.545,neckline(0)+0.03) : vneck ? 0.535 : 0.5, at = shape.point(0,low-0.012,off+0.003);
    torso.push(tint(cord(0.0022,...round(shape,low,() => off)),gold),tint(oval(at.x,at.y,at.z,0.011,0.015,0.003,12),gold));
  } else if (a.accessory === "Scarf") {
    add(loft([[0.572,0.135,0.112],[0.6,0.137,0.12],[0.64,0.112,0.108],[0.672,0.092,0.092],[0.676,0.065,0.06]],32),accent);
    torso.push(tint(piece(shape,() => 0.02,() => 0.092,0.28,0.585,0.016),accent),tint(piece(shape,() => -0.03,() => 0.04,0.36,0.585,0.012),accent));
  } else if (a.accessory === "Backpack") {
    add(oval(0,0.36,0.174*depth,0.192,0.27,0.116,14),accent);
    add(oval(0,0.295,0.258*depth,0.144,0.143,0.054),accent);
    for (const side of [-1,1]) {
      const x = side*0.157*shoulders;
      const strapped = overShoulder(shape,side*0.112*shoulders,0.4,0.47,0.012);
      torso.push(tint(cord(0.016,[x*1.12,0.24,0.06*depth],[x*1.12,0.3,-0.05*depth],...strapped),0x25272a));
    }
  } else if (a.accessory === "Tie") {
    const down = (y: number, x: number, d: number): Ring => [y,x,d,shape.point(0,y,0.012).z];
    torso.push(tint(loft([down(0.22,0.002,0.002),down(0.25,0.031,0.006),down(0.34,0.028,0.006),down(0.44,0.024,0.005),down(0.52,0.019,0.005),down(0.585,0.014,0.005)]),accent));
    torso.push(tint(oval(0,0.594,shape.point(0,0.594,0.014).z,0.02,0.02,0.012),accent));
  }
  const cuff = bare ? -0.044 : boxy ? -0.316 : a.top === "Baby tee" ? -0.135 : short ? -0.266 : -0.593;
  // Overlap the two sleeve sections at a rounded elbow. The forearm
  // shares the hand draw, so articulated sleeves cost no extra draws.
  const track = a.legs === "Track pants";
  // Use the garment vertices for piping so it follows the wrists and ankles.
  function stripe(g:G, side:number) {
    const copy = g.clone();
    const c = copy.attributes.color;
    for (let i=0;i<c.count;i++) {
      if (Math.abs(i%48-(side>0?12:36))<=1) c.setXYZ(i,trimColour.r,trimColour.g,trimColour.b);
    }
    return copy;
  }
  const arm: G[] = [];
  if (short) {
    const skinRows: Ring[] = [[-0.384,0,0],[-0.374,0.044,0.045],[-0.355,0.049,0.05],[-0.327,0.0505,0.0515],[-0.29,0.053,0.055]];
    if (bare) skinRows.push([-0.25,0.053,0.057],[-0.2,0.054,0.06],[-0.15,0.057,0.064],[-0.11,0.061,0.069],[-0.075,0.064,0.072],[-0.045,0.0635,0.072],
      [-0.02,0.059,0.067],[0,0.05,0.057],[0.014,0.037,0.043],[0.024,0.021,0.025],[0.028,0.009,0.011],[0.029,0,0]);
    else skinRows.push([cuff+0.012,0.056,0.059],[cuff+0.035,0,0]);
    arm.push(tint(loft(rounded(skinRows),40),skin));
  }
  if (!bare) {
    // set into the shoulder: the arm's own shape, `off` it all the way up (a wool coat's are widened below)
    const off = wool ? 0.01 : ease, high = cuff > -0.2 ? 0.006 : 0;
    const cap = ([[-0.167,0.061,0.069],[-0.11,0.062,0.07],[-0.075,0.0645,0.0725],[-0.045,0.0635,0.072],[-0.02,0.059,0.067],[0,0.05,0.057],
      [0.014,0.037,0.043],[0.024,0.021,0.025],[0.028,0.009,0.011]] as Ring[]).map(([y,x,z]): Ring => [y+0.6*off*T.MathUtils.smoothstep(y,-0.045,0.02),x+off,z+off]);
    arm.push(tint(loft(rounded([[short?cuff:-0.384,0,0],[short?cuff:-0.368,short?0.059+high:0.047,short?0.066+high:0.05],
      [short?cuff+0.027:-0.327,short?0.062+high:0.064,short?0.069+high:0.066],...cap.filter(row => !short || row[0]>cuff+0.04),[0.029+0.6*off,0.006,0.008],[0.03+0.6*off,0,0]]),40,sport),coat,0.045));
  }
  const forearm = tint(loft(rounded(short ? [
    [-0.592,0,0],[-0.588,0.017,0.018],[-0.574,0.0235,0.0245],[-0.55,0.0275,0.029],[-0.5,0.037,0.039],[-0.45,0.047,0.049],
    [-0.408,0.053,0.055],[-0.365,0.053,0.055],[-0.327,0.0505,0.0515],[-0.299,0.049,0.05],[-0.281,0.044,0.045],[-0.27,0,0],
  ] : [
    [cuff,0,0],[cuff,0.047,0.05],[cuff+0.027,0.048,0.05],[-0.554,0.056,0.061],
    [-0.39,0.067,0.069],[-0.327,0.063,0.065],[-0.294,0.054,0.055],[-0.268,0,0],
  ]),40,sport && !short),short?skin:coat,short?0:0.045);
  const cycle = a.legs === "Bike shorts", denim = a.legs === "Denim shorts";
  const exposed = bikini || beach || cycle || denim || a.legs === "Shorts" || a.legs === "Running shorts" || skirt;
  const dark = 0x191820;
  const stocking = a.hosiery === "Black tights" ? dark : a.hosiery === "Coloured tights" ? accent :
    a.hosiery === "Sheer tights" ? new T.Color(skin).lerp(new T.Color(dark),0.72).getHex() : skin;
  const narrow = ["Leggings","Skinny jeans","Slim trousers"].includes(a.legs), cargo = a.legs === "Cargo trousers" || a.legs === "Parachute cargos";
  const wide = ["Parachute cargos","Wide trousers","Baggy jeans"].includes(a.legs);
  const width = beach ? 1.065 : narrow?0.9:wide?1.13:cargo?1.05:1;
  // (into the hips, a rounded top that stays in them through a stride)
  const intoHips: Ring[] = [[-0.03,0.108,0.121],[0.006,0.1,0.111],[0.034,0.08,0.09],[0.052,0.05,0.056],[0.06,0,0]];
  const thighs = [tint(loft(rounded([[-0.489,0,0],[-0.477,0.045,0.048],[-0.45,0.059,0.068],[-0.418,0.062,0.071],[-0.38,0.069,0.079],[-0.26,0.085,0.096],
    [-0.19,0.095,0.105],[-0.13,0.1,0.109],[-0.06,0.105,0.115],
    ...(hipped ? intoHips : [[0,0.108,0.12],[0.058,skirt?0.069:0.097,0.105],[0.064,0,0]] as Ring[])]),48,track),exposed?stocking:trousers,0.04)];
  const end = bikini ? -0.075 : beach ? -0.269 : cycle ? -0.255 : denim ? -0.202 : skirt ? -0.165 : a.legs === "Running shorts" ? -0.23 : -0.354;
  // Tuck the hidden part of the leg inside the shorts, including during a stride.
  if (exposed && !skirt) {
    const p = thighs[0].attributes.position;
    for (let i=0;i<p.count;i++) {
      const inset = 1 - 0.2*T.MathUtils.smoothstep(p.getY(i),end-0.015,end+0.04);
      p.setXYZ(i,p.getX(i)*inset,p.getY(i),p.getZ(i)*inset);
    }
    thighs[0].computeVertexNormals();
  }
  if (exposed && !skirt) thighs.push(tint(loft([[end,bikini?0.108:0.098,bikini?0.119:0.104],[end+0.014,bikini?0.109:0.099,bikini?0.12:0.105],
    ...(hipped ? [...(bikini?[]:[[-0.088,0.109,0.124]] as Ring[]),...intoHips] : [[bikini?-0.04:-0.088,0.109,0.124],[0.064,0.102,0.108],[0.065,0,0]] as Ring[])],hipped?36:28),trousers));
  if (beach) {
    for (const offset of [0.014,0.046])
      thighs.push(tint(loft([[end+offset,0.104,0.113],[end+offset+0.018,0.105,0.115]],32),accent));
  }
  if (cycle || denim) {
    const seam = new T.Color(trousers).multiplyScalar(denim?1.5:0.7).getHex();
    thighs.push(tint(loft([[end-0.004,0.1,0.108],[end+(denim?0.031:0.012),0.101,0.109]],24),seam));
  }
  const highBootWidth = exposed ? 0.04 : 0.05;
  const shin = tint(loft(rounded([[-0.386,0,0],[-0.373,highBootWidth,0.052],[-0.343,highBootWidth,0.053],[-0.319,0.044,0.051],
    [-0.19,0.064,0.074,0.012],[-0.128,0.071,0.079,0.013],[-0.053,0.061,0.066,0.004],[0,0.06,0.069],[0.024,0.058,0.065],[0.042,0,0]]),44,track),
    exposed?stocking:trousers,0.045);
  const lower = [shin];
  if (wide || a.legs === "Bootcut jeans" || a.legs === "Suit trousers" || a.legs === "Linen trousers")
    lower.push(tint(loft([[-0.38,wide?0.095:0.083,0.098],[-0.36,wide?0.096:0.084,0.099],[-0.14,0.078,0.086],[0,0.074,0.081]]),trousers));
  if (a.legs === "Cropped trousers") {
    shin.scale(1,0.68,1);
    lower.push(tint(loft([[-0.38,0.05,0.051],[-0.2,0.061,0.062]]),stocking));
  }
  if (exposed && a.hosiery === "Knee socks") lower.push(tint(loft([[-0.38,0.064,0.072],[-0.14,0.08,0.098],[-0.06,0.078,0.084]]),accent));
  const high = a.shoes.endsWith("boots") || a.shoes === "Boots" || a.shoes === "High tops";
  const casual = ["Court trainers","Trainers","High tops","Running shoes","Canvas shoes"].includes(a.shoes);
  const heel = ["Heels","Court shoes"].includes(a.shoes);
  const lip = a.shoes === "Tall boots"?-0.118:a.shoes === "Ankle boots"?-0.29:high?-0.249:-0.33;
  const trim = a.shoeTrim === "Original" ? undefined : fabric[a.shoeTrim];
  const footwear = [tint(loft([[-0.45,0,0,-0.05],[-0.449,0.075,0.145,-0.05],[-0.421,0.078,0.147,-0.05]],16),trim ?? (casual?0xd6d4cb:0x24221e)),
    tint(loft([[-0.422,0.078,0.147,-0.05],[-0.386,0.076,0.139,-0.05],[-0.367,0.071,0.116,-0.032],
    [-0.345,0.071,0.079],[lip,0.075,0.081],[lip+0.001,0,0]],16),shoe)];
  if (heel) {
    footwear[0].scale(0.91,1,0.54).translate(0,0,-0.082);
    footwear[1].rotateX(-0.25).translate(0,0.026,-0.104);
    footwear.push(tint(box(0,-0.409,0.043,a.shoes==="Court shoes"?0.056:0.025,0.082,0.035),shoe));
  }
  if (a.shoes === "Court trainers") {
    footwear.push(tint(loft([[-0.449,0.075,0.147,-0.05],[-0.431,0.082,0.153,-0.05],
      [-0.414,0.081,0.151,-0.05]],32),trim ?? 0xe1dfd5));
    for (const side of [-1,1]) footwear.push(tint(cord(0.008,[side*0.075,-0.401,-0.095],
      [side*0.079,-0.383,-0.049],[side*0.061,-0.368,0.025]),trim ?? accent));
  }
  if (a.shoes === "Platform shoes") footwear.push(tint(oval(0,-0.41,-0.05,0.081,0.04,0.154,16),trim ?? accent));
  if (a.shoes === "Flats") {
    footwear[1] = tint(loft([[-0.424,0.077,0.146,-0.05],[-0.395,0.074,0.142,-0.05],
      [-0.378,0.069,0.133,-0.047],[-0.373,0.056,0.09,-0.014]],28),shoe);
    footwear.push(tint(loft([[-0.388,0.055,0.09,-0.013],[-0.366,0.054,0.083,-0.008],
      [-0.34,0.05,0.061],[-0.323,0.044,0.05]],24),stocking));
  }
  if (a.shoes === "Sandals") {
    footwear[1] = tint(oval(0,-0.386,-0.048,0.069,0.056,0.137,16),stocking);
    footwear.push(tint(oval(0,-0.401,-0.132,0.074,0.041,0.022,12),shoe));
  }
  if (a.shoes === "Running shoes" || a.shoes === "Canvas shoes" || a.shoes === "Loafers")
    footwear.push(tint(oval(0,-0.374,a.shoes==="Running shoes"?-0.05:-0.111,0.078,0.014,a.shoes==="Canvas shoes"?0.061:0.021),trim ?? accent));
  if (a.shoes === "Brogues") for(let i=-3;i<=3;i++) footwear.push(tint(oval(i*0.014,-0.375,-0.155+Math.abs(i)*0.01,0.005,0.005,0.005),trim ?? accent));
  if (casual || high || a.shoes === "Dress shoes") for (let i=0;i<4;i++) footwear.push(tint(box(0,-0.37+i*0.008,-0.12+i*0.014,0.073,0.006,0.007),trim ?? (casual?0xdedbd4:0x42352c)));
  const map: Record<string,G> = {torso:mergeGeometries(torso)};
  for (const side of [-1,1]) {
    const k = side<0?"left":"right";
    // Arms rotate about X. Offset the shoulder inwards, then ease the
    // elbow and wrist out past the ribcage and hips as the arm descends.
    const wristX = Math.max(hips+(skirt && !mini?0.055:0.041),0.23*shoulders);
    const dx = side*(wristX-0.27);
    const hand = portraitMesh(female,"hand",skin,side);
    // The scanned wrist bends inward and is a shade off the arm: straighten it into the forearm's end, and fade its colour in.
    const palm = hand.attributes.position, tone = hand.attributes.color;
    for (let i=0;i<palm.count;i++) {
      const y = palm.getY(i), into = T.MathUtils.smoothstep(y,-0.6,-0.555), inside = 1-0.4*T.MathUtils.smoothstep(y,-0.576,-0.558);
      palm.setX(i,(palm.getX(i)+side*0.011*into)*inside);
      palm.setZ(i,palm.getZ(i)*inside);
      const plain = T.MathUtils.smoothstep(y,-0.635,-0.585);
      tone.setXYZ(i,T.MathUtils.lerp(tone.getX(i),flesh.r,plain),T.MathUtils.lerp(tone.getY(i),flesh.g,plain),T.MathUtils.lerp(tone.getZ(i),flesh.b,plain));
    }
    hand.computeVertexNormals();
    acrossJoint(hand,-0.58,0.02,0.023,0.012,0.03);
    hand.translate(dx,0,0);
    if (varsity) {
      for (const g of [...arm,forearm]) {
        const rgb = g.attributes.color;
        for (let i=0;i<rgb.count;i++) rgb.setXYZ(i,trimColour.r,trimColour.g,trimColour.b);
      }
    }
    const lowerArm = [wool?forearm.clone().scale(1.17,1,1.17):forearm];
    const sleeve = wool ? arm.map(g=>g.clone().scale(1.17,1,1.17)) : [...arm];
    if (varsity) lowerArm.push(tint(loft([[-0.596,0.052,0.055],[-0.559,0.061,0.064]],22),coat));
    if (sport) sleeve[sleeve.length-1] = stripe(sleeve[sleeve.length-1],side);
    if (sport && !short) lowerArm[0] = stripe(lowerArm[0],side);
    const shapeSleeve = (pieces:G[]) => {
      const armMesh = mergeGeometries(pieces);
      const vertices = armMesh.attributes.position;
      const straight = vertices.clone();
      for (let i=0;i<vertices.count;i++) {
        const y = vertices.getY(i);
        const cap = T.MathUtils.smoothstep(y,-0.067,0.064);
        const elbow = T.MathUtils.smoothstep(-y,0.015,0.325);
        const wrist = T.MathUtils.smoothstep(-y,0.33,0.59);
        const x = shoulderX + (wristX-shoulderX)*(0.66*elbow+0.34*wrist) - 0.032*cap;
        const lateral = vertices.getX(i)*limb*0.86;
        vertices.setXYZ(i,side*(x-0.27)+lateral,
          y-0.018*cap-side*lateral*cap*0.31,
          vertices.getZ(i)*limb*0.94+0.021*(elbow-wrist));
      }
      armMesh.computeVertexNormals();
      // (the elbow, where the two sleeve sections overlap, and a bare wrist, where the hand comes out of the forearm)
      acrossJoint(armMesh,-0.327,1,1,0.03,0.065,straight);
      if (short) acrossJoint(armMesh,-0.58,1,1,0.012,0.03,straight);
      return armMesh;
    };
    map[k+"Arm"] = shapeSleeve(sleeve);
    map[k+"Hand"] = mergeGeometries([shapeSleeve(lowerArm),hand]).translate(0,0.327,-0.021);
    map[k+"Hand"].userData.gripX = dx;
    const leg = [...thighs];
    if (cargo) leg.push(tint(box(side*0.094,-0.24,0,0.036,0.14,0.14),trousers),tint(box(side*0.113,-0.19,0,0.013,0.034,0.15),trousers));
    const below = [...lower];
    if (track) {
      leg[0] = stripe(leg[0],side);
      below[0] = stripe(below[0],side);
    }
    if (a.legs === "Running shorts") {
      leg.push(tint(cord(0.009,[side*0.109,0,0],[side*0.102,-0.18,0],[side*(exposed?0.098:0.073),exposed?end:-0.45,0]),accent));
    }
    const thigh = mergeGeometries(leg).scale(width*limb,1,limb);
    if (skirt) {
      const p = thigh.attributes.position;
      for (let i=0;i<p.count;i++) {
        const taper = underSkirt(p.getY(i),mini);
        p.setX(i,p.getX(i)*taper);
        p.setZ(i,p.getZ(i)*taper);
      }
      thigh.computeVertexNormals();
    }
    // Taper the upper trouser fabric under the hem. Leave the actual
    // hip pivot in place for walking, pedalling and the seated pose.
    if (!skirt) {
      const points = thigh.attributes.position;
      const seam = sections[1][0];
      const inset = crop ? 0.99 : female ? 0.97 : 0.90;
      for (let i=0;i<points.count;i++) {
        // Fit the fabric against the torso ellipse in body space. Shrinking
        // around each thigh separately leaves a gap along the inside seam.
        if (female || fittedShorts) {
          // Slim the outside seam through the hem and fade into the knee.
          // Preserve the inside seam and the leg rig’s pivot.
          const y = points.getY(i), x = points.getX(i);
          const fit = T.MathUtils.smoothstep(y,-0.44,-0.24);
          if (side*x>0) points.setX(i,x*(1-(female?0.13:0.2)*fit));
          points.setZ(i,points.getZ(i)*(1-0.12*fit));
        }
        const tuck = hipped ? 0 : T.MathUtils.smoothstep(points.getY(i),seam-.085,seam);
        if (!tuck) continue;
        // (the body where this point is: it goes in above the hips)
        const [halfWidth,halfDepth,back]=across(sections,Math.max(seam,points.getY(i)));
        const x=points.getX(i)+side*.1, z=points.getZ(i)-back;
        const radius=Math.hypot(x/halfWidth,z/halfDepth)/inset;
        const scale=1-tuck*(1-1/Math.max(1,radius));
        points.setX(i,x*scale-side*.1);
        points.setZ(i,z*scale+back);
      }
      thigh.computeVertexNormals();
    }
    acrossJoint(thigh,-0.45,0.06*limb,0.069*limb);
    map[k+"Leg"] = thigh;
    map[k+"Shin"] = mergeGeometries(below).scale((exposed?1:width)*limb,1,limb);
    acrossJoint(map[k+"Shin"],0,0.06*limb,0.069*limb);
    map[k+"Shoe"] = mergeGeometries(footwear).scale(female?0.78:0.86,1,female?0.9:0.97);
  }
  // (the arm and the shoulder it's in, shaded as one)
  for (const side of [-1,1]) soften(map.torso,map[(side<0?"left":"right")+"Arm"],new T.Vector3(side*0.27,0.57,0),0.045,bare?skinned:cloth.count);
  if (hipped || (crop && mini)) {
    const seat = 0.1+(fittedShorts || mini?flank:0.105)*limb;
    runTogether(map.torso,0,seat,0.12*depth);
    runTogether(map.leftLeg,-0.1,seat,0.12*depth);
    runTogether(map.rightLeg,0.1,seat,0.12*depth);
  }
  if (skirt) map.torso.userData.skirt = { cut: skirtCut(a.legs,dress,hipRows,limb,Math.max(depth,limb),over?-hem:0), colour: dress ? coat : trousers,
    woven: a.legs === "Denim skirt" || (dress && !crop && !bare) };
  map.torso.userData.woven = !crop && !bare && !moto && a.top !== "Raincoat" && layer !== "Leather jacket";
  for (const side of ["left", "right"]) {
    map[side+"Arm"].userData.woven = !short && map.torso.userData.woven;
    map[side+"Leg"].userData.woven = map[side+"Shin"].userData.woven = !exposed;
  }
  return map;
}

/**
 * Put a figure in its skirt (or out of the last one). It's on the figure, not on a leg: `userData.drape` shapes it to
 * how the legs and body stand now, and says whether they'd moved. Call it before drawing.
 */
function hang(group: T.Group, made: { cut: SkirtCut; colour: number; woven: boolean } | undefined, cloth: T.Material, woven: T.Material,
  oldGeometry: Set<G>, oldMaterials: Set<T.Material>) {
  const old = group.getObjectByName("skirt") as T.Mesh | undefined;
  if (old) { oldGeometry.add(old.geometry); oldMaterials.add(old.material as T.Material); old.removeFromParent(); }
  delete group.userData.drape;
  if (!made) return;
  const skirt = buildSkirt(made.cut);
  const joints = ["leftLeg","rightLeg","torso"].map(name => group.getObjectByName(name)!.parent!);
  const from = [[-0.1,0.9,0],[0.1,0.9,0],[0,0.9,0]].map(v => new T.Vector3(...v));
  const limbs = joints.map(joint => ({ position: new T.Vector3(), rotation: joint.rotation }));
  const drape = () => {
    joints.forEach((joint,i) => limbs[i].position.subVectors(joint.position,from[i]));
    return skirt.drape(limbs[0],limbs[1],limbs[2]);
  };
  // (its weave coloured as it hangs standing, whatever it's doing when it's put on)
  const still = { position: new T.Vector3(), rotation: new T.Euler() };
  skirt.drape(still,still,still);
  tint(skirt.geometry,made.colour,0.04);
  skirt.geometry.boundingSphere = new T.Sphere(new T.Vector3(),1);
  const mesh = new T.Mesh(skirt.geometry,made.woven ? woven : cloth);
  mesh.name = "skirt";
  mesh.position.y = 0.9;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.drape = group.userData.drape = drape;
  drape();
  group.add(mesh);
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
  const keepBody = groups.every(group => group.getObjectByName("torso")?.userData.bodyKey === bodyKey);
  const parts: Record<string,G> = keepBody ? {} : outfit(a,weather);
  const headKey = [a.sex,a.skin,a.face,a.eyes,a.hair,a.dye,a.hat,a.beard,a.glasses,a.accent].join("/");
  const keepHead = groups.every(group => group.getObjectByName("head")?.userData.headKey === headKey);
  if (keepBody && keepHead) return;
  if (!keepHead) parts.head = portrait(a);
  const cloth = new T.MeshStandardMaterial({vertexColors:true, roughness:0.82});
  const woven = closeDetail(cloth.clone(), "twill");
  const oldGeometry = new Set<G>(), oldMaterials = new Set<T.Material>();
  for (const group of groups) {
    for (const name of ["hair","facialFeatures","jacketTrim","cabinHead"]) {
      if (keepHead && name === "cabinHead") continue;
      const old = group.getObjectByName(name) as T.Mesh | undefined;
      if (old) { oldGeometry.add(old.geometry); oldMaterials.add(old.material as T.Material); old.removeFromParent(); }
    }
    for (const [name,g] of Object.entries(parts)) {
      const old = group.getObjectByName(name) as T.Mesh;
      const mesh = new T.Mesh(g,name === "head"
        ? new T.MeshStandardMaterial({vertexColors:true, roughness:0.61})
        : g.userData.woven ? woven : cloth);
      if (name === "head") mesh.userData.headKey = headKey;
      if (name === "torso") mesh.userData.bodyKey = bodyKey;
      mesh.name = name;
      if (old.parent!.name.endsWith("Ankle")) mesh.position.y = -old.parent!.position.y;
      mesh.castShadow = mesh.receiveShadow = true;
      oldGeometry.add(old.geometry);
      oldMaterials.add(old.material as T.Material);
      if (name === "rightHand") {
        old.parent!.userData.gripX = g.userData.gripX;
        for (const item of old.parent!.children) if (item.name.startsWith("weapon:")) item.position.x = g.userData.gripX;
      }
      old.parent!.add(mesh);
      old.removeFromParent();
    }
    if (parts.torso) hang(group,parts.torso.userData.skirt,cloth,woven,oldGeometry,oldMaterials);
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
