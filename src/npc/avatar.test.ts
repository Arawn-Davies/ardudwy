import { expect, test } from "vitest";
import * as T from "three";
import { appearanceFrom, characterMenu, choices, defaults, fabric, outfits } from "./appearance";
import { dressFigures, driverDetail } from "./avatar";
import { buildHumanFigure } from "./human";
import { BONE_COUNT, HIP } from "./body";
import { bodyPoints, inColour, most } from "./testPoints";
import { portraitMesh } from "./portraitMesh";
import { createMenuModel } from "../ui/menuModel";
import { parseSave, serialiseSave } from "../save";

test("every wardrobe choice builds finite indexed geometry and keeps joints and attachments", () => {
  const figure = buildHumanFigure(4242, true, true);
  const driver = buildHumanFigure(4242, true, true);
  const weapon = new T.Group();
  weapon.name = "weapon:test";
  figure.hold(weapon,true);
  driver.seat();
  const knee = driver.group.getObjectByName("leftShin")!.parent!;
  const rows = Object.values(choices);
  for (let i = 0; i < Math.max(...rows.map(r => r.length)); i++) {
    const look = appearanceFrom(Object.fromEntries(Object.entries(choices).map(([k,r]) => [k,r[i % r.length]])));
    dressFigures(look,figure.group,driver.group);
    expect(weapon.parent).toBe(figure.group.getObjectByName("rightElbow"));
    expect(driver.group.getObjectByName("leftShin")!.parent).toBe(knee);
    expect(knee.rotation.x).toBeCloseTo(-Math.PI/2);
    let tris = 0;
    figure.group.traverse(obj => {
      if (!(obj instanceof T.Mesh)) return;
      const g = obj.geometry;
      expect(g.index).toBeTruthy();
      expect(g.attributes.color.count).toBe(g.attributes.position.count);
      expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
      expect(g.attributes.normal.array.every(Number.isFinite)).toBe(true);
      if (obj instanceof T.SkinnedMesh) {
        const { skinIndex, skinWeight } = g.attributes;
        for (let k=0;k<skinIndex.count;k+=7) {
          let sum = 0;
          for (let c=0;c<4;c++) { sum += skinWeight.getComponent(k,c); expect(skinIndex.getComponent(k,c)).toBeLessThan(BONE_COUNT); }
          expect(sum).toBeCloseTo(1,4);
        }
      }
      tris += g.index!.count / 3;
    });
    for (const name of ["head","bodySkin","leftShoe","rightShoe"]) expect(figure.group.getObjectByName(name),name).toBeInstanceOf(T.Mesh);
    expect(!!figure.group.getObjectByName("skirt"),`${look.top}, ${look.legs}, ${look.outerwear}`).toBe(look.legs.endsWith("skirt") || ["Raincoat","Wool coat"].includes(["Automatic","None"].includes(look.outerwear) ? look.top : look.outerwear));
    // One figure's worth, drawn close up. The driver's cheaper head has its own ceiling below.
    expect(tris).toBeGreaterThan(80000);
    expect(tris).toBeLessThan(160000);
  }
}, 60000);
test("editor rotates, previews changes, supports undo, and saves a validated appearance", () => {
  const menu = createMenuModel();
  let a = { ...defaults };
  const preview = characterMenu(menu, () => a, next => { a = next; });
  menu.open(); menu.show("character");
  menu.adjust(1);
  expect(preview()?.view).toBe(1);
  expect(preview(0,0,1)?.headYaw).toBe(-0.92);
  expect(preview()?.angle).toBe(0);
  expect(preview(0,0,-1)?.headYaw).toBe(0.92);
  expect(preview(0,-1)?.zoom).toBe(2.3);
  expect(preview(0,1)?.zoom).toBeCloseTo(0.75);
  expect(preview()?.zoom).toBeCloseTo(0.75);
  expect(preview(0,1)?.zoom).toBe(0);
  menu.move(1); menu.adjust(-1);
  expect(preview()?.angle).toBe(Math.PI / 2);
  for (let i=0; i<30; i++) preview(0.5/30);
  expect(preview()?.angle).toBeCloseTo(Math.PI * 0.1);
  for (let i=0; i<60; i++) preview(-0.5/60);
  expect(preview()?.angle).toBeCloseTo(Math.PI / 2);
  expect(preview()?.view).toBe(1);
  menu.move(1); menu.choose();
  expect(a.sex).toBe("Female");
  expect(a.hair).toBe("Long");
  expect(a.top).toBe("Ribbed crop");
  menu.focusAt(7); menu.adjust(1);
  menu.focusAt(2); menu.choose();
  expect(a).toEqual(defaults);
  menu.choose();
  expect(a.hair).toBe("Bun");
  menu.focusAt(4+Object.keys(choices).length); menu.choose();
  expect(a.sex).toBe("Female");
  expect(a.hair).toBe("Long");
  const pos = {x:0,y:0,z:0};
  const text = serialiseSave({version:1,mode:"walk",walker:pos,camera:pos,yaw:0,pitch:0,weapon:1,health:100,wanted:0,appearance:a});
  expect(parseSave(text)?.appearance).toEqual(a);
  expect(appearanceFrom({top:"not present",skin:"Umber"})).toEqual({...defaults,skin:"Umber"});
  menu.focusAt(10); menu.adjust(1);
  expect(a.legs).toBe("Skinny jeans");
  expect(a.sex).toBe("Female");
  menu.adjust(1);
  expect(a.legs).toBe("Denim shorts");
  menu.focusAt(3+Object.keys(choices).length); menu.choose();
  expect(a).toEqual(defaults);
  menu.back();
  expect(preview()).toBeUndefined();
});

test("regular figure keeps metre scale beside the hatchback and gripping hand follows the arm", async () => {
  const {buildCarMesh} = await import("../player/carMesh");
  const car = buildCarMesh();
  const figure = buildHumanFigure(4242,true,true);
  dressFigures(defaults,figure.group);
  const box = new T.Box3().setFromObject(figure.group,true);
  const body = new T.Box3().setFromObject(car.getObjectByName("body")!,true);
  const height = box.max.y-box.min.y;
  expect(box.min.y).toBeCloseTo(0,2);
  expect(height).toBeGreaterThan(1.75);
  expect(height).toBeLessThan(1.85);
  expect(box.max.x-box.min.x).toBeLessThan(0.58);
  expect((body.max.z-body.min.z)/height).toBeCloseTo(2.1,1);
  const weapon = new T.Group();
  weapon.name = "weapon:test";
  figure.hold(weapon,true);
  for (const build of choices.build) {
    dressFigures({...defaults,build},figure.group);
    figure.animate(0.5);
    figure.group.updateMatrixWorld();
    // (in among the fingers and the palm)
    const grip = figure.group.worldToLocal(weapon.getWorldPosition(new T.Vector3()));
    const palm = new T.Box3().setFromPoints(bodyPoints(figure.group,["bodySkin"]).filter(p => p.bone === "rightForearm" && Math.hypot(p.x-grip.x,p.y-grip.y,p.z-grip.z)<0.09).map(p => new T.Vector3(p.x,p.y,p.z)));
    expect(palm.containsPoint(grip),build).toBe(true);
  }
});

test("enclosed drivers use a lighter head, riders keep the full face and aim follows pitch",()=>{
  const f = buildHumanFigure(4242,true,true);
  dressFigures(defaults,f.group);
  const detail = driverDetail(f.group,defaults);
  const full = f.group.getObjectByName("head") as T.Mesh;
  detail(true);
  const cabin = f.group.getObjectByName("cabinHead") as T.Mesh;
  expect(cabin.geometry.index!.count / 3).toBeLessThan(8000);
  expect(full.geometry.index!.count / 3).toBeGreaterThan(35000);
  expect(cabin.visible && !full.visible).toBe(true);
  detail(false);
  expect(!cabin.visible && full.visible).toBe(true);
  f.hold(new T.Group(),true);
  f.animate(0,0.35);
  expect(f.group.getObjectByName("rightArm")!.parent!.rotation.x).toBeCloseTo(Math.PI/2+0.35);
  dressFigures({...defaults, eyes:"Blue"},f.group);
  expect(f.group.getObjectByName("cabinHead")).toBeUndefined();
});

test("outfit changes reuse the fitted head and cabin until a facial feature changes", () => {
  const f = buildHumanFigure(4242, true, true).group;
  dressFigures(defaults, f);
  driverDetail(f, defaults)(true);
  const head = f.getObjectByName("head")!;
  const cabin = f.getObjectByName("cabinHead")!;
  dressFigures({ ...defaults, top: "Shirt" }, f);
  expect(f.getObjectByName("head")).toBe(head);
  expect(f.getObjectByName("cabinHead")).toBe(cabin);
  driverDetail(f, defaults)(false);
  expect(head.visible && !cabin.visible).toBe(true);
  dressFigures({ ...defaults, hair: "Bald" }, f);
  expect(f.getObjectByName("head")).not.toBe(head);
  expect(f.getObjectByName("cabinHead")).toBeUndefined();
});

test("editing the portrait keeps body geometry until clothing or skin changes", () => {
  const f = buildHumanFigure(4242, true, true).group;
  dressFigures(defaults, f);
  const body = f.getObjectByName("bodySkin");
  dressFigures({...defaults,hair:"Bald"}, f);
  expect(f.getObjectByName("bodySkin") === body).toBe(true);
  dressFigures({...defaults,hair:"Bald",skin:"Umber"}, f);
  expect(f.getObjectByName("bodySkin") === body).toBe(false);
  expect(f.children.filter(c => c.name === "bodySkin").length).toBe(1);
});

test("between a short top and what's below it there's skin all the way round, and no gap", () => {
  const {group} = buildHumanFigure(4242,true,true);
  for (const build of choices.build) for (const legs of ["Bike shorts","Denim shorts","Leggings","Mini skirt"] as const) {
    dressFigures({...defaults,sex:"Female",build,top:"Baby tee",legs,accessory:"None"},group);
    const points = bodyPoints(group).filter(p => p.on !== "arm" && p.y>HIP+0.06 && p.y<HIP+0.2);
    // (something at every height, every way round)
    const seen = new Set<string>();
    for (const p of points) seen.add(`${Math.floor((p.y-HIP)/0.02)} ${Math.floor((Math.atan2(p.x,p.z)/Math.PI+1)*8)}`);
    for (let up=3;up<10;up++) for (let turn=0;turn<16;turn++) expect(seen.has(`${up} ${turn}`),`${build}, ${legs}: ${up*2} cm up, ${turn}`).toBe(true);
  }
});

test("summer presets survive save and reload with their matching pieces", () => {
  const menu = createMenuModel();
  let a = {...defaults};
  characterMenu(menu, () => a, next => { a = next; });
  menu.open(); menu.show("character"); menu.focusAt(10);
  const pos = {x:0,y:0,z:0};
  const found = new Set<string>();
  for (let i=0; i<=Object.keys(outfits).length; i++) {
    menu.adjust(1);
    const text = serialiseSave({version:1,mode:"walk",walker:pos,camera:pos,yaw:0,pitch:0,weapon:1,health:100,wanted:0,appearance:a});
    expect(parseSave(text)?.appearance).toEqual(a);
    found.add(a.top+"/"+a.legs);
  }
  for (const pair of ["Linen blazer/Linen trousers","Mini dress/Mini skirt","Ribbed crop/Tennis skirt","Bikini top/Bikini bottoms","Vest/Beach shorts","Bandeau/Sarong skirt","Slip dress/Fluted skirt","Skater dress/Skater skirt"])
    expect(found.has(pair),pair).toBe(true);
});

test("V-neck binding follows a lower centre front and higher shoulders", () => {
  const figure = buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",top:"V-neck tee",accent:"White",topColour:"Sage",accessory:"None"},figure.group);
  const binding = bodyPoints(figure.group,["bodyCloth","bodyWoven"]).filter(inColour(fabric.White)).filter(p => p.z<0 && p.y>1.2);
  const low = -most(binding.filter(p => Math.abs(p.x)<0.01),p => -p.y), high = most(binding.filter(p => Math.abs(p.x)>0.05),p => p.y);
  expect(low-HIP).toBeCloseTo(0.44,1);
  expect(high-low).toBeGreaterThan(0.09);
});

test("striped tee has continuous accent colour around each fabric row", () => {
  const figure = buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",top:"Striped tee",accent:"White",topColour:"Sage",accessory:"None"},figure.group);
  const body = bodyPoints(figure.group,["bodyCloth","bodyWoven"]).filter(p => p.on === "trunk" && p.y<HIP+0.35), white = inColour(fabric.White), sage = inColour(fabric.Sage);
  const phase = (p: {y:number}) => (p.y-HIP-0.033)/0.068, from = (p: {y:number}) => Math.abs(phase(p)-Math.round(phase(p)));
  // (inside a stripe nothing's the shirt's own colour, all the way round it, and between them nothing's the stripe's)
  const inside = body.filter(p => p.y>HIP+0.02 && from(p)<0.12), between = body.filter(p => from(p)>0.17);
  expect(inside.length).toBeGreaterThan(200);
  expect(inside.filter(sage).length).toBe(0);
  expect(between.filter(white).length).toBe(0);
  for (let turn=0;turn<12;turn++) expect(inside.some(p => white(p) && Math.floor((Math.atan2(p.x,p.z)/Math.PI+1)*6)===turn),`${turn}`).toBe(true);
});

test("mini skirt and bodycon dress taper to a narrower hem", () => {
  const figure=buildHumanFigure(4242,true,true);
  for (const [top,hem] of [["Ribbed crop",-0.235],["Mini dress",-0.25]] as const) {
    dressFigures({...defaults,sex:"Female",top,legs:"Mini skirt"},figure.group);
    const p = (figure.group.getObjectByName("skirt") as T.Mesh).geometry.attributes.position;
    const width = (y:number) => {
      let max=0;
      for(let i=0;i<p.count;i++) if(Math.abs(p.getY(i)-y)<0.014) max=Math.max(max,p.getX(i));
      return max;
    };
    let lowest=0;
    for(let i=0;i<p.count;i++) lowest=Math.min(lowest,p.getY(i));
    expect(lowest).toBeCloseTo(hem,2);
    expect(width(hem)).toBeGreaterThan(0.15);
    expect(width(hem)).toBeLessThan(width(-0.04));
    expect(width(-0.04)).toBeLessThan(0.2);
  }
});

test("a woman's figure goes in at the waist and out at the hips and bust, and what's worn on the chest goes with it", () => {
  const figure = buildHumanFigure(4242,true,true);
  const shape = (sex: "Male"|"Female", top: typeof defaults.top) => {
    dressFigures({...defaults,sex,build:"Regular",top,legs:"Leggings",accessory:"None",outerwear:"None"},figure.group);
    const body = bodyPoints(figure.group).filter(p => p.on !== "arm"), at = (low: number, high: number) => body.filter(p => p.y-HIP>low && p.y-HIP<high);
    const chest = at(0.34,0.42);
    return { ratio: most(at(0.14,0.24),p => p.x)/most(at(-0.12,0.02),p => p.x), deep: most(chest,p => -p.z)+most(chest,p => p.z), front: most(chest.filter(p => Math.abs(p.x)<0.006),p => -p.z) };
  };
  const woman = shape("Female","Baby tee"), man = shape("Male","Baby tee");
  expect(woman.ratio).toBeLessThan(0.86);
  expect(woman.ratio).toBeGreaterThan(0.65);
  expect(woman.ratio).toBeLessThan(man.ratio);
  expect(shape("Female","Track jacket").front).toBeGreaterThan(woman.front+0.001); // (the zip lies on the cloth, not in it)
});

test("trousers stay inside the top worn over them, all the way up", () => {
  const figure = buildHumanFigure(4242,true,true), top = inColour(fabric.Ivory), legs = inColour(fabric.Navy);
  for (const worn of ["T-shirt","Vest","Track jacket","Boxy tee"] as const) for (const build of ["Regular","Slim","Full"] as const) for (const pair of ["Jeans","Wide trousers"] as const) {
    dressFigures({...defaults,sex:"Female",build,top:worn,topColour:"Ivory",legs:pair,legColour:"Navy",accessory:"None",outerwear:"None"},figure.group);
    const all = bodyPoints(figure.group,["bodyCloth","bodyWoven"]).filter(p => p.on !== "arm" && p.y>HIP), over = all.filter(top);
    for (const p of all.filter(legs)) {
      const round = over.filter(q => Math.abs(q.y-p.y)<0.014);
      expect(Math.abs(p.x),`${worn}, ${build}, ${pair}: ${(p.y-HIP).toFixed(3)} up`).toBeLessThanOrEqual(most(round,q => Math.abs(q.x)));
      expect(-p.z,`${worn}, ${build}, ${pair}: ${(p.y-HIP).toFixed(3)} up, in front`).toBeLessThanOrEqual(most(round,q => -q.z));
    }
  }
});

test("track stripes follow both sides from hip to ankle", () => {
  const figure=buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",top:"Track jacket",legs:"Track pants",accent:"White",legColour:"Navy"},figure.group);
  const stripe = bodyPoints(figure.group,["bodyCloth","bodyWoven"]).filter(inColour(fabric.White)).filter(p => p.y<HIP-0.02);
  for(const side of [-1,1]) for (let y=0.12;y<0.86;y+=0.03) {
    const here = stripe.filter(p => p.x*side>0 && Math.abs(p.y-y)<0.016);
    expect(here.length,`${side} at ${y.toFixed(2)}`).toBeGreaterThan(0);
    // (down the outside of the leg)
    for (const p of here) expect(p.x*side,`${side} at ${y.toFixed(2)}`).toBeGreaterThan(0.1);
  }
});

test("changing shoe trim recolours the sole independently of the upper and clothing",()=>{
  const figure = buildHumanFigure(4242,true,true);
  const colours = (name:string) => Array.from((figure.group.getObjectByName(name) as T.Mesh).geometry.attributes.color.array);
  dressFigures({...defaults,shoeTrim:"Lemon"},figure.group);
  const original = colours("rightShoe"), shirt = colours("bodyWoven");
  dressFigures({...defaults,shoeTrim:"Cobalt"},figure.group);
  const changed = colours("rightShoe");
  const same = changed.filter((v,i) => v === original[i]).length;
  expect(same).toBeGreaterThan(changed.length*0.1);
  expect(same).toBeLessThan(changed.length*0.9);
  expect(colours("bodyWoven")).toEqual(shirt);
  expect(appearanceFrom({shoeTrim:"Cobalt"}).shoeTrim).toBe("Cobalt");
  expect(appearanceFrom({}).shoeTrim).toBe("Original");
});

test("a bent elbow or knee keeps its thickness, and nothing's drawn out thin over it", () => {
  for (const sex of ["Female","Male"] as const) {
    const {group} = buildHumanFigure(4242,true,true);
    dressFigures({...defaults,sex,top:"Vest",legs:"Bike shorts",accessory:"None"},group);
    const mesh = group.getObjectByName("bodySkin") as T.SkinnedMesh, index = mesh.geometry.index!.array;
    const longest = () => {
      const p = bodyPoints(group,["bodySkin"]);
      let long = 0;
      for (let i=0;i<index.length;i+=3) { const [a,b] = [p[index[i]],p[index[i+1]]]; if (/Arm|Forearm|Thigh|Shin/.test(a.bone)) long = Math.max(long,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)); }
      return long;
    };
    const straight = longest();
    group.getObjectByName("rightElbow")!.rotation.x = 1.5;
    group.getObjectByName("rightShin")!.parent!.rotation.x = -1.5;
    expect(longest(),sex).toBeLessThan(straight*2.2);
  }
});

test("a bare forearm narrows to the hand's own wrist", () => {
  for (const sex of ["Female","Male"] as const) {
    const {group} = buildHumanFigure(4242,true,true);
    dressFigures({...defaults,sex,top:"T-shirt",accessory:"None"},group);
    const wrist = group.getObjectByName("rightElbow")!.userData.grip as T.Vector3, arm = bodyPoints(group,["bodySkin"]).filter(p => p.bone === "rightForearm");
    const joint = group.getObjectByName("rightElbow")!, y = joint.position.y+joint.parent!.position.y+wrist.y+0.085;
    const across = (at: number) => { const here = arm.filter(p => Math.abs(p.y-at)<0.012); return most(here,p => p.z)+most(here,p => -p.z); };
    expect(across(y),sex).toBeLessThan(0.066);
    expect(across(y),sex).toBeGreaterThan(0.036);
    expect(across(y+0.17),sex).toBeGreaterThan(across(y)+0.005);
  }
});

test("heads and both hands are right side out", () => {
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (const female of [true,false]) for (const [part,side] of [["head",1],["hand",1],["hand",-1]] as const) {
    const g = portraitMesh(female,part,0xffffff,side), p = g.attributes.position, idx = g.index!;
    g.computeBoundingBox();
    const middle = g.boundingBox!.getCenter(new T.Vector3());
    let volume = 0; // (inside out, it comes to less than nothing)
    for (let i=0;i<idx.count;i+=3) {
      a.fromBufferAttribute(p,idx.getX(i)).sub(middle); b.fromBufferAttribute(p,idx.getX(i+1)).sub(middle); c.fromBufferAttribute(p,idx.getX(i+2)).sub(middle);
      volume += a.dot(b.cross(c))/6;
    }
    expect(volume,part+side).toBeGreaterThan(1e-5);
  }
});

test("seen from the side, a woman's skirt or dress falls flat in front from the stomach, and is fuller only behind", () => {
  for (const build of ["Regular","Slim","Athletic","Broad","Full"] as const)
    for (const [top,legs] of [["Mini dress","Mini skirt"],["Baby tee","Mini skirt"],["Evening dress","Pencil skirt"]] as const) {
      const f = buildHumanFigure(1,true,true);
      dressFigures({...defaults,sex:"Female",build,top,legs},f.group);
      f.animate(0);
      const skirt = f.group.getObjectByName("skirt") as T.Mesh;
      (skirt.userData.drape as () => boolean)();
      const p = skirt.geometry.attributes.position, ahead: number[] = [], behind: number[] = [];
      for (let i=0;i<p.count;i++) {
        const k = Math.round((0.05-p.getY(i))/0.025);
        if (k<0 || k>10) continue;
        ahead[k] = Math.min(ahead[k]??0,p.getZ(i));
        behind[k] = Math.max(behind[k]??0,p.getZ(i));
      }
      // (never out past the stomach, and further in the lower it goes)
      for (let k=1;k<ahead.length;k++) expect(ahead[k],`${build} ${top}, front, ${k}`).toBeGreaterThan(ahead[k-1]-0.0015);
      expect(Math.max(...behind)-behind[0],`${build} ${top}, behind`).toBeLessThan(0.026);
      expect(Math.max(...behind),`${build} ${top}, behind`).toBeGreaterThan(0.09);
    }
});
