import { closeDetail } from "../render/closeDetail";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { weatherLayer, type Appearance, tones, fabric, hairDyes } from "./appearance";
import { hair } from "./wardrobe";

type G = T.BufferGeometry;
type Ring = [y: number, width: number, depth: number, z?: number];
const oval = (x: number, y: number, z: number, w: number, h: number, d: number, n = 8) =>
  new T.SphereGeometry(1, n, Math.max(4, n / 2)).scale(w, h, d).translate(x, y, z);
const box = (x: number, y: number, z: number, w: number, h: number, d: number) =>
  new T.BoxGeometry(w, h, d).translate(x, y, z);
const cord = (r: number, ...path: [number, number, number][]) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(path.map(v => new T.Vector3(...v))), path.length === 2 ? 1 : path.length * 2, r, 5);

// Horizontal sections, measured up from the animated joint. The front is -Z.
function loft(rows: Ring[], n = 14): G {
  const xyz: number[] = [], indices: number[] = [];
  rows.forEach(([y, w, d, z = 0], j) => {
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n;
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
  if (cabin) for (let i=rows.length-2;i>0;i-=2) rows.splice(i,1);
  const segments = cabin ? 28 : 64;
  const head = tint(loft(rows,segments),skin);
  const p = head.attributes.position, rgb = head.attributes.color;
  const lip = new T.Color(skin).lerp(new T.Color(0x923e40),female?0.58:0.42).getHex();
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
  for (let pass=0;pass<(cabin?1:5);pass++) {
    for (let i=segments;i<p.count-segments;i++) {
      const a=i-segments, b=i+segments;
      const u=(p.getY(i)-p.getY(a))/(p.getY(b)-p.getY(a));
      const strength=0.52*T.MathUtils.smoothstep(Math.abs(p.getX(i)),0.018,0.049);
      p.setX(i,T.MathUtils.lerp(p.getX(i),T.MathUtils.lerp(p.getX(a),p.getX(b),u),strength));
      p.setZ(i,T.MathUtils.lerp(p.getZ(i),T.MathUtils.lerp(p.getZ(a),p.getZ(b),u),strength));
    }
  }
  head.computeVertexNormals();
  const parts = [head,tint(loft([[-0.086,0.084,0.074,0.032],[-0.041,0.065,0.062,0.029],
    [0.012,0.054,0.055,0.02],[0.07,0.059,0.061,0.014],[0.118,0.066,0.073,0.013]],20),skin)];
  const add = (g: G, colour = skin) => parts.push(tint(g,colour));
  const iris = { Brown:0x483125, Blue:0x486c80, Green:0x4e664f, Grey:0x72787d }[a.eyes];
  for (const side of [-1,1]) {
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
    if (a.glasses !== "None") {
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
    if (a.hair === "Bun") add(oval(0,a.hat === "None" ? 0.19 : 0.1,0.11,0.061,0.059,0.058,12),dye);
    if (a.hair === "Bob" || a.hair === "Long") {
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

// Each overlapping panel follows its own thigh, including the seated pose.
function skirtPanel(style: string, side: number, hips: number, depth: number) {
  const pleats = style === "Pleated skirt", fitted = style === "Pencil skirt";
  const length = style === "Mini skirt" ? 0.245 : style === "Midi skirt" ? 0.56 : fitted ? 0.45 : 0.37;
  const flare = fitted ? 1.03 : style === "Denim skirt" ? 1.1 : 1.32;
  const n = pleats ? 32 : 18;
  const xyz: number[] = [], index: number[] = [];
  [[-length,flare,0.162],[-length+0.014,flare,0.164],[-0.11,1.07,0.151],[0.04,1,0.135]].forEach(([y,w,d],j)=>{
    for(let i=0;i<=n;i++){
      const t = -0.21+(Math.PI+0.42)*i/n;
      const fold = pleats && i%2 ? 1+0.09*j/3-0.09 : 1;
      const overlap = style === "Wrap skirt" && side>0 ? Math.max(0,1-i/6) : 0;
      xyz.push(side*(Math.sin(t)*w*hips*fold-0.1)-overlap*0.08,y+overlap*0.05,
        -Math.cos(t)*d*depth*fold-overlap*0.012+side*0.001);
      const b = xyz.length/3-1, l = b-n-1;
      if(i && j) index.push(l-1,b-1,b,l-1,b,l);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  g.setIndex(side>0?index:index.reverse());
  g.computeVertexNormals();
  return g;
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
  const w = waist*(female?0.91:1), shoulders = shoulder*(female?0.89:1);
  const skirt = a.legs.endsWith("skirt");
  const shirt = a.top.endsWith("shirt") || a.top === "Shirt";
  const sport = a.top === "Track jacket" || a.top === "Sports jersey";
  const padded = a.top === "Puffer", short = ["Polo","T-shirt","Vest","Sports jersey","Day dress","Evening dress","V-neck tee","Striped tee","Oversized tee","Short sleeve shirt"].includes(a.top);
  const hips = (female?0.223:0.201) * limb;
  const outer = layer !== "None" || a.top === "Field jacket" || a.top === "Raincoat" || a.top === "Blazer";
  const hem = wool ? -0.23 : a.top === "Raincoat" ? -0.139 : outer ? -0.045 : -0.018;
  const chest = 0.124 * depth + (female?0.012:0);
  const sections: Ring[] = [
    [hem,0.001,0.001],[hem+0.004,hips,0.134*depth],[hem+0.026,hips*1.02,0.138*depth],
    [0.105,hips*0.94,0.129*depth],[0.176,0.172*w,0.115*depth],[0.21,0.17*w,0.114*depth],
    [0.222,0.168*w,0.112*depth],[0.33,0.177*w,0.115*depth,0.005],
    [0.424,0.196*shoulders,chest,-0.003],[0.49,0.205*shoulders,chest*0.99,0.002],
    [0.546,0.212*shoulders,0.115*depth,0.005],[0.586,0.205*shoulders,0.103*depth,0.006],
    [0.607,0.16*shoulders,0.092*depth],[0.628,0.093,0.076],[0.632,0.065,0.058],[0.626,0,0],
  ];
  if (wool) for (const row of sections.slice(0,12)) { row[1]*=1.12; row[2]*=1.15; }
  if (a.top === "Oversized tee") for (const row of sections) row[1] *= 1.12;
  const shell = loft(sections,32);
  const cloth = shell.attributes.position;
  for (let i=0;i<cloth.count;i++) {
    const x=cloth.getX(i), y=cloth.getY(i), z=cloth.getZ(i);
    const fold = Math.sin(y*61+x*19)*Math.sin(x*28)*0.004;
    const chestShape = Math.exp(-(((Math.abs(x)-0.078)/0.074)**2+((y-0.434)/0.077)**2));
    cloth.setZ(i,z+fold-(z<0 ? chestShape*(female?0.027:0.008) : 0));
  }
  shell.computeVertexNormals();
  const torso = [tint(shell,coat,0.065)];
  const add = (g: G, colour: number) => torso.push(tint(g,colour));
  if (wool) {
    add(loft([[0.535,0.17,0.156],[0.621,0.18,0.153],[0.694,0.127,0.112],[0.693,0.068,0.069]],20),0xc7b69a);
    for (const side of [-1,1]) for (const [y,,z,offset] of sections.slice(3,10).filter((_,i)=>i%2===0))
      add(oval(side*0.053,y,-z+(offset??0),0.013,0.013,0.011),0x38291c);
  }
  if (layer === "Denim jacket" || layer === "Leather jacket") for (const side of [-1,1])
    add(box(side*0.101,0.438,-chest*0.91,0.097,layer==="Denim jacket"?0.103:0.014,0.027),layer==="Denim jacket"?coat:0xaba69b);
  if (skirt) add(loft([[-0.014,Math.max(hips*1.07,0.1+0.115*limb),0.148*Math.max(depth,limb)],[0.049,Math.max(hips*1.04,0.1+0.109*limb),0.143*Math.max(depth,limb)]],20),a.top.endsWith("dress")?accent:trousers);
  if (a.top === "Striped tee" || a.top === "Flannel shirt") {
    for (const [y,x,z,off] of sections.slice(2,12))
      add(loft([[y-0.009,x*1.025,z+0.005,off],[y+0.009,x*1.025,z+0.005,off]],20),accent);
    if (a.top === "Flannel shirt") for (let i=0;i<16;i++) {
      const r=i*Math.PI/8;
      add(cord(0.004,...sections.slice(2,13).map(([y,x,z,o])=>[x*Math.sin(r),y,(o??0)-z*Math.cos(r)] as [number,number,number])),accent);
    }
  }
  if (a.top === "Blazer" || a.top === "V-neck tee") for(const side of [-1,1]){
    const suit = a.top === "Blazer";
    add(box(0,0,0,suit?0.052:0.018,0.218,0.014).rotateZ(-side*0.46)
      .translate(side*0.049,0.507,-chest-0.012),suit?new T.Color(coat).multiplyScalar(1.45).getHex():accent);
  }
  if (a.top === "Henley" || a.top === "Oxford shirt") for(let i=0;i<3;i++)
    add(oval(0,0.48+i*0.035,-chest-0.012,0.009,0.009,0.007),0xe5ded0);
  if (padded) for (const [y,x,z] of sections.slice(3,11)) {
    add(loft([[y-0.04,x,z],[y,x+0.016,z+0.024],[y+0.038,x,z]],18),coat);
  }
  if (a.top === "Hoodie" || a.top === "Raincoat") {
    add(oval(0,0.548,0.121,0.19,0.14,0.092,14),coat);
    for (const side of [-1,1]) add(cord(0.004,[side*0.067,0.63,-0.095],[side*0.062,0.56,-0.136*depth],[side*0.048,0.46,-chest-0.022]),0xccc3ac);
  }
  if (a.top === "Hoodie") add(oval(0,0.145,-0.1*depth,0.142,0.083,0.043*depth),coat);
  if (a.top === "Blazer" || shirt || a.top === "Polo") {
    if (a.top === "Blazer") add(oval(0,0.529,-0.122*depth,0.077,0.102,0.057*depth),0xeae3cf);
    for (const side of [-1,1]) add(box(0,0,0,0.05,0.11,0.013).rotateX(0.46).rotateZ(-side*0.37)
      .translate(side*0.067,0.592,-0.124*depth),a.top === "Blazer" ? 0xeae3cf : coat);
  }
  if (outer || padded || shirt || a.top === "Track jacket") {
    const zip = sections.slice(1,13).map(([y,,z,offset]) => [0,y,(offset??0)-z-(padded?0.027:0.004)] as [number,number,number]);
    if (shirt || a.top === "Blazer") {
      for (const [x,y,z] of zip.filter((_,i)=>[1,3,6,7,9].includes(i))) add(oval(x,y,z,0.008,0.008,0.004),0xc6b9a6);
    } else add(cord(0.005,...zip),0x292925);
    if (outer) for (const side of [-1,1]) {
      add(box(0,0,0,0.103*w,0.111,0.015).rotateY(-side*0.37).translate(side*0.112*w,0.115,-0.109*depth),coat);
      add(box(side*0.112*w,0.172,-0.113*depth,0.109*w,0.03,0.012),coat);
      add(oval(side*0.112*w,0.171,-0.12*depth,0.008,0.008,0.004),0x544b40);
    }
  }
  const neck = a.top === "Jumper" || outer ? 0.646 : 0.633;
  add(loft([[0.598,0.114,0.095],[neck,0.083,0.076],[neck,0.061,0.055]],18),coat);
  if (a.top === "Field jacket") {
    const seam = new T.Color(coat).multiplyScalar(0.67).getHex();
    for (const side of [-1,1]) {
      const x=side*0.118*shoulders;
      add(cord(0.0025,[x,0.375,-0.094*depth],[x,0.44,-0.11*depth],
        [x,0.51,-0.095*depth],[x,0.578,-0.081*depth],[x,0.61,0],[x,0.57,0.093*depth]),seam);
      add(cord(0.004,[side*0.045,0.463,-chest-0.005],[x,0.462,-0.11*depth],
        [side*0.153*shoulders,0.46,-0.086*depth]),seam);
    }
  }
  if (a.accessory === "Scarf") {
    add(loft([[0.56,0.135,0.128],[0.597,0.158,0.134],[0.67,0.112,0.108],[0.68,0.065,0.06]],16),accent);
    add(box(0.074,0.46,-chest-0.017,0.078,0.31,0.018),accent);
  } else if (a.accessory === "Backpack") {
    add(oval(0,0.36,0.174*depth,0.192,0.27,0.116,14),accent);
    add(oval(0,0.295,0.258*depth,0.144,0.143,0.054),accent);
    for (const side of [-1,1]) {
      const x = side*0.157*shoulders;
      add(cord(0.022,[x,0.46,0.19],[x,0.635,0.02],[x,0.55,-0.108*depth],
        [x,0.4,-0.125*depth],[x,0.22,0.099*depth]),0x25272a);
    }
  } else if (a.accessory === "Tie") {
    add(loft([[0.26,0.002,0.002,-0.16*depth],[0.29,0.031,0.006,-0.16*depth],
      [0.46,0.023,0.005,-chest-0.032],[0.595,0.016,0.005,-0.152*depth]]),accent);
    add(oval(0,0.593,-0.157*depth,0.025,0.028,0.02),accent);
  }
  const bare = a.top === "Vest" || a.top === "Evening dress", cuff = bare ? -0.044 : short ? -0.266 : -0.593;
  // Overlap the two sleeve sections at a rounded elbow. The forearm
  // shares the hand draw, so articulated sleeves cost no extra draws.
  const arm: G[] = [];
  if (short) arm.push(tint(loft([[-0.374,0,0],[-0.358,0.038,0.039],[-0.327,0.05,0.051],
    [-0.22,0.059,0.062],[-0.12,0.063,0.068],[0.005,0.066,0.068],[0.035,0.047,0.051],[0.051,0,0]],12),skin));
  if (!bare) arm.push(tint(loft([[short?cuff:-0.384,0,0],[short?cuff:-0.368,short?0.069:0.047,short?0.073:0.05],
    [short?cuff+0.027:-0.327,short?0.071:0.064,short?0.074:0.066],[-0.167,0.071,0.078],
    [-0.055,0.078,0.083],[0,0.077,0.082],[0.038,0.059,0.069],[0.062,0.026,0.034],[0.065,0,0]],14),coat,0.045));
  const forearm = tint(loft(short ? [
    [-0.63,0.032,0.036],[-0.55,0.039,0.041],[-0.408,0.054,0.056],
    [-0.327,0.049,0.05],[-0.299,0.037,0.038],[-0.281,0,0],
  ] : [
    [cuff,0,0],[cuff,0.047,0.05],[cuff+0.027,0.048,0.05],[-0.554,0.056,0.061],
    [-0.39,0.067,0.069],[-0.327,0.063,0.065],[-0.294,0.054,0.055],[-0.268,0,0],
  ]),short?skin:coat,0.045);
  const exposed = a.legs === "Shorts" || a.legs === "Running shorts" || skirt;
  const dark = 0x191820;
  const stocking = a.hosiery === "Black tights" ? dark : a.hosiery === "Coloured tights" ? accent :
    a.hosiery === "Sheer tights" ? new T.Color(skin).lerp(new T.Color(dark),0.72).getHex() : skin;
  const narrow = ["Leggings","Skinny jeans","Slim trousers"].includes(a.legs), cargo = a.legs === "Cargo trousers";
  const wide = ["Wide trousers","Baggy jeans"].includes(a.legs);
  const width = narrow?0.9:wide?1.13:cargo?1.05:1;
  const thighs = [tint(loft([[-0.47,0,0],[-0.448,0.065,0.073],[-0.38,0.069,0.079],[-0.26,0.085,0.096],
    [-0.13,0.1,0.109],[0,0.108,0.12],[0.058,skirt?0.076:0.097,0.105],[0.064,0,0]]),exposed?stocking:trousers,0.04)];
  const end = skirt ? -0.165 : a.legs === "Running shorts" ? -0.23 : -0.354;
  if (exposed) thighs.push(tint(loft([[end,0.098,0.104],[end+0.014,0.099,0.105],[-0.088,0.109,0.124],[0.064,skirt?0.076:0.102,0.108],[0.065,0,0]]),trousers));
  const shin = tint(loft([[-0.386,0,0],[-0.373,0.061,0.069],[-0.343,0.063,0.07],[-0.319,0.05,0.054],
    [-0.19,0.064,0.074,0.012],[-0.128,0.071,0.079,0.013],[-0.053,0.061,0.066,0.004],[0,0.065,0.072],[0.042,0,0]]),
    exposed?stocking:trousers,0.045);
  const lower = [shin];
  if (wide || a.legs === "Bootcut jeans" || a.legs === "Suit trousers")
    lower.push(tint(loft([[-0.38,wide?0.095:0.083,0.098],[-0.36,wide?0.096:0.084,0.099],[-0.14,0.078,0.086],[0,0.074,0.081]]),trousers));
  if (a.legs === "Cropped trousers") {
    shin.scale(1,0.68,1);
    lower.push(tint(loft([[-0.38,0.05,0.051],[-0.2,0.061,0.062]]),stocking));
  }
  if (exposed && a.hosiery === "Knee socks") lower.push(tint(loft([[-0.38,0.064,0.072],[-0.14,0.08,0.098],[-0.06,0.078,0.084]]),accent));
  const high = a.shoes.endsWith("boots") || a.shoes === "Boots" || a.shoes === "High tops";
  const casual = ["Trainers","High tops","Running shoes","Canvas shoes"].includes(a.shoes);
  const heel = ["Heels","Court shoes"].includes(a.shoes);
  const lip = a.shoes === "Tall boots"?-0.118:a.shoes === "Ankle boots"?-0.29:high?-0.249:-0.33;
  const footwear = [tint(loft([[-0.45,0,0,-0.05],[-0.449,0.075,0.145,-0.05],[-0.421,0.078,0.147,-0.05]],16),casual?0xd6d4cb:0x24221e),
    tint(loft([[-0.422,0.078,0.147,-0.05],[-0.386,0.076,0.139,-0.05],[-0.367,0.071,0.116,-0.032],
    [-0.345,0.071,0.079],[lip,0.075,0.081],[lip+0.001,0,0]],16),shoe)];
  if (heel) {
    footwear[0].scale(0.91,1,0.54).translate(0,0,-0.082);
    footwear[1].rotateX(-0.25).translate(0,0.026,-0.104);
    footwear.push(tint(box(0,-0.409,0.043,a.shoes==="Court shoes"?0.056:0.025,0.082,0.035),shoe));
  }
  if (a.shoes === "Platform shoes") footwear.push(tint(oval(0,-0.41,-0.05,0.081,0.04,0.154,16),accent));
  if (a.shoes === "Flats" || a.shoes === "Sandals") {
    footwear[1] = tint(oval(0,-0.386,-0.048,0.069,0.056,0.137,16),stocking);
    footwear.push(tint(oval(0,-0.401,-0.132,0.074,0.041,a.shoes==="Flats"?0.064:0.022,12),shoe));
  }
  if (a.shoes === "Running shoes" || a.shoes === "Canvas shoes" || a.shoes === "Loafers")
    footwear.push(tint(oval(0,-0.374,a.shoes==="Running shoes"?-0.05:-0.111,0.078,0.014,a.shoes==="Canvas shoes"?0.061:0.021),accent));
  if (a.shoes === "Brogues") for(let i=-3;i<=3;i++) footwear.push(tint(oval(i*0.014,-0.375,-0.155+Math.abs(i)*0.01,0.005,0.005,0.005),accent));
  if (casual || high || a.shoes === "Dress shoes") for (let i=0;i<4;i++) footwear.push(tint(box(0,-0.37+i*0.008,-0.12+i*0.014,0.073,0.006,0.007),casual?0xdedbd4:0x42352c));
  const map: Record<string,G> = {head:portrait(base), torso:mergeGeometries(torso)};
  for (const side of [-1,1]) {
    const k = side<0?"left":"right";
    // Arms rotate about X. Offset the shoulder inwards, then ease the
    // elbow and wrist out past the ribcage and hips as the arm descends.
    const shoulderX = 0.192*shoulders;
    const wristX = Math.max(hips+0.041,0.23*shoulders);
    const dx = side*(wristX-0.27);
    const palm = [oval(0,-0.641,0,0.034,0.063,0.048),oval(-side*0.021,-0.661,-0.037,0.019,0.044,0.022)];
    for (let i=0;i<4;i++) palm.push(oval(0,-0.683+Math.abs(i-1)*0.006,-0.026+i*0.018,0.018,0.038,0.011,6));
    const hand = tint(mergeGeometries(palm).scale(0.93,1,0.94).translate(dx,0,0),skin);
    const lowerArm = [wool?forearm.clone().scale(1.17,1,1.17):forearm];
    const sleeve = wool ? arm.map(g=>g.clone().scale(1.17,1,1.17)) : [...arm];
    if (sport) sleeve.push(tint(cord(0.009,[side*0.076,0,0],[side*0.071,-0.17,0],[side*0.063,short?cuff:-0.327,0]),accent));
    if (sport && !short) lowerArm.push(tint(cord(0.009,[side*0.063,-0.327,0],[side*0.05,cuff,0]),accent));
    const shapeSleeve = (pieces:G[]) => {
      const armMesh = mergeGeometries(pieces);
      const vertices = armMesh.attributes.position;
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
      return armMesh;
    };
    map[k+"Arm"] = shapeSleeve(sleeve);
    map[k+"Hand"] = mergeGeometries([shapeSleeve(lowerArm),hand]).translate(0,0.327,-0.021);
    map[k+"Hand"].userData.gripX = dx;
    const leg = [...thighs];
    if (cargo) leg.push(tint(box(side*0.094,-0.24,0,0.036,0.14,0.14),trousers),tint(box(side*0.113,-0.19,0,0.013,0.034,0.15),trousers));
    const below = [...lower];
    if (a.legs === "Track pants" || a.legs === "Running shorts") {
      leg.push(tint(cord(0.009,[side*0.109,0,0],[side*0.102,-0.18,0],[side*(exposed?0.098:0.073),exposed?end:-0.45,0]),accent));
      if (!exposed) below.push(tint(cord(0.009,[side*0.075,0,0],[side*0.078,-0.14,0],[side*0.061,-0.36,0]),accent));
    }
    const thigh = mergeGeometries(leg).scale(width*limb,1,limb);
    // Taper the upper trouser fabric under the hem. Leave the actual
    // hip pivot in place for walking, pedalling and the seated pose.
    if (outer && !skirt) {
      const points = thigh.attributes.position;
      for (let i=0;i<points.count;i++) {
        const tuck = T.MathUtils.smoothstep(points.getY(i),-0.145,-0.018);
        points.setX(i,points.getX(i)*(1-0.21*tuck));
        points.setZ(i,points.getZ(i)*(1-0.31*tuck));
      }
      thigh.computeVertexNormals();
    }
    map[k+"Leg"] = skirt ? mergeGeometries([thigh,tint(skirtPanel(a.legs,side,Math.max(hips,0.21*limb),Math.max(depth,limb)),trousers,0.04)]) : thigh;
    map[k+"Shin"] = mergeGeometries(below).scale((exposed?0.84:width)*limb,1,limb);
    map[k+"Shoe"] = mergeGeometries(footwear).scale(female?0.78:0.86,1,female?0.9:0.97);
  }
  map.torso.userData.woven = a.top !== "Raincoat" && layer !== "Leather jacket";
  for (const side of ["left", "right"]) {
    map[side+"Arm"].userData.woven = !short && map.torso.userData.woven;
    map[side+"Leg"].userData.woven = map[side+"Shin"].userData.woven = !exposed;
  }
  return map;
}

// Replace only renderable parts. The skeleton keeps its pose, attachments,
// held weapon and pedal targets. Mesh identities also key the native GPU cache.
export function dressFigures(a: Appearance, ...groups: T.Group[]) {
  dressForWeather(a,"clear",...groups);
}
export function dressForWeather(a: Appearance, weather: string, ...groups: T.Group[]) {
  const parts = outfit(a,weather);
  const cloth = new T.MeshStandardMaterial({vertexColors:true, roughness:0.82});
  const woven = closeDetail(cloth.clone(), "twill");
  const oldGeometry = new Set<G>(), oldMaterials = new Set<T.Material>();
  for (const group of groups) {
    for (const name of ["hair","facialFeatures","jacketTrim","cabinHead"]) {
      const old = group.getObjectByName(name) as T.Mesh | undefined;
      if (old) { oldGeometry.add(old.geometry); oldMaterials.add(old.material as T.Material); old.removeFromParent(); }
    }
    for (const [name,g] of Object.entries(parts)) {
      const old = group.getObjectByName(name) as T.Mesh;
      const mesh = new T.Mesh(g,g.userData.woven ? woven : cloth);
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
    delete group.userData.cullRadius;
  }
  oldGeometry.forEach(g => g.dispose());
  oldMaterials.forEach(m => m.dispose());
}

// Keep the full face for open riders. Build the simpler enclosed version
// only on entering a car and reuse it until the next appearance change.
export function driverDetail(group: T.Group, a: Appearance) {
  const head = group.getObjectByName("head") as T.Mesh;
  let cabin: T.Mesh | undefined;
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
