import { expect, test } from "vitest";
import * as T from "three";
import { appearanceFrom, characterMenu, choices, defaults } from "./appearance";
import { dressFigures, driverDetail } from "./avatar";
import { buildHumanFigure } from "./human";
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
    let tris = 0, meshes = 0;
    figure.group.traverse(obj => {
      if (!(obj instanceof T.Mesh)) return;
      const g = obj.geometry;
      expect(g.index).toBeTruthy();
      expect(g.attributes.color.count).toBe(g.attributes.position.count);
      expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
      expect(g.attributes.normal.array.every(Number.isFinite)).toBe(true);
      tris += g.index!.count / 3;
      meshes++;
    });
    expect(meshes).toBe(12);
    // The close player has a subdivided head and two detailed hand meshes.
    // Keep a separate ceiling for the cheaper driver portrait below.
    expect(tris).toBeGreaterThan(40000);
    expect(tris).toBeLessThan(80000);
  }
});
test("editor rotates, previews changes, supports undo, and saves a validated appearance", () => {
  const menu = createMenuModel();
  let a = { ...defaults };
  const preview = characterMenu(menu, () => a, next => { a = next; });
  menu.open(); menu.show("character");
  menu.adjust(1);
  expect(preview()?.view).toBe(1);
  menu.move(1); menu.adjust(-1);
  expect(preview()?.angle).toBe(Math.PI / 2);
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
    const palm = new T.Box3().setFromObject(figure.group.getObjectByName("rightHand")!,true);
    expect(palm.containsPoint(weapon.getWorldPosition(new T.Vector3()))).toBe(true);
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
  const torso = f.getObjectByName("torso");
  const hand = f.getObjectByName("rightHand");
  dressFigures({...defaults,hair:"Bald"}, f);
  expect(f.getObjectByName("torso") === torso).toBe(true);
  expect(f.getObjectByName("rightHand") === hand).toBe(true);
  dressFigures({...defaults,hair:"Bald",skin:"Umber"}, f);
  expect(f.getObjectByName("rightHand") === hand).toBe(false);
});

test("wide trousers stay inside the default shirt at the hip pivots",()=>{
  const figure=buildHumanFigure(4242,true,true);
  dressFigures(defaults,figure.group);
  for(const side of [-1,1]) {
    const leg=figure.group.getObjectByName(side<0?"leftLeg":"rightLeg") as T.Mesh;
    const points=leg.geometry.attributes.position;
    let max=0;
    for(let i=0;i<points.count;i++) {
      if(points.getY(i)<-.085) continue;
      max=Math.max(max,Math.hypot((points.getX(i)+side*.1)/(.201*1.12),points.getZ(i)/(.134*1.08)));
    }
    expect(max).toBeGreaterThan(.65);
    expect(max).toBeLessThan(.92);
  }
});

test("cropped outfits taper from the thigh into a fitted waistband", () => {
  const figure = buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",build:"Regular",top:"Ribbed crop",legs:"Denim shorts"},figure.group);
  const torso = figure.group.getObjectByName("torso") as T.Mesh;
  const p = torso.geometry.attributes.position;
  const radius = (low:number, high:number) => {
    let r = 0;
    for (let i=0;i<p.count;i++) {
      if (p.getY(i)>=low && p.getY(i)<high) r=Math.max(r,Math.abs(p.getX(i)));
    }
    return r;
  };
  expect(radius(0,0.05)).toBeCloseTo(0.185,2);
  expect(radius(0.12,0.15)).toBeGreaterThan(0.155);
  expect(radius(0.12,0.15)).toBeLessThan(0.18);
});

test("summer presets survive save and reload with their matching pieces", () => {
  const menu = createMenuModel();
  let a = {...defaults};
  characterMenu(menu, () => a, next => { a = next; });
  menu.open(); menu.show("character"); menu.focusAt(10);
  const pos = {x:0,y:0,z:0};
  const found = new Set<string>();
  for (let i=0; i<17; i++) {
    menu.adjust(1);
    const text = serialiseSave({version:1,mode:"walk",walker:pos,camera:pos,yaw:0,pitch:0,weapon:1,health:100,wanted:0,appearance:a});
    expect(parseSave(text)?.appearance).toEqual(a);
    found.add(a.top+"/"+a.legs);
  }
  for (const pair of ["Linen blazer/Linen trousers","Mini dress/Mini skirt","Ribbed crop/Tennis skirt","Bikini top/Bikini bottoms","Vest/Beach shorts"])
    expect(found.has(pair),pair).toBe(true);
});

test("regular fitted tops meet the thighs without a flared hem", () => {
  const figure = buildHumanFigure(4242,true,true);
  for (const top of ["Vest","T-shirt","Ribbed crop"] as const) {
    dressFigures({...defaults,sex:"Female",build:"Regular",top,legs:"Bike shorts",accessory:"None"},figure.group);
    const radius = (name:string, low:number, high:number, offset:number) => {
      const p = (figure.group.getObjectByName(name) as T.Mesh).geometry.attributes.position;
      let width = 0;
      for (let i=0;i<p.count;i++)
        if (p.getY(i)>=low && p.getY(i)<high) width=Math.max(width,offset+p.getX(i));
      return width;
    };
    const hem = radius("torso",-0.025,0.05,0);
    const thigh = radius("rightLeg",-0.15,-0.05,0.1);
    expect(hem).toBeLessThan(0.19);
    expect(Math.abs(hem-thigh)).toBeLessThan(0.012);
  }
});

test("V-neck binding follows a lower centre front and higher shoulders", () => {
  const figure = buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",top:"V-neck tee",accent:"White",topColour:"Sage",accessory:"None"},figure.group);
  const {position:p,color:c} = (figure.group.getObjectByName("torso") as T.Mesh).geometry.attributes;
  let low=Infinity, high=-Infinity;
  for(let i=0;i<p.count;i++) {
    if (p.getZ(i)>=0 || c.getX(i)<0.8 || c.getZ(i)<0.8) continue;
    if (Math.abs(p.getX(i))<0.01) low=Math.min(low,p.getY(i));
    if (Math.abs(p.getX(i))>0.08) high=Math.max(high,p.getY(i));
  }
  expect(low).toBeCloseTo(0.488,2);
  expect(high).toBeGreaterThan(0.59);
});

test("striped tee has continuous accent colour around each fabric row", () => {
  const figure = buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",top:"Striped tee",accent:"White",topColour:"Sage",accessory:"None"},figure.group);
  const {position:p,color:c} = (figure.group.getObjectByName("torso") as T.Mesh).geometry.attributes;
  for(let band=0;band<9;band++) {
    let count=0;
    for(let i=0;i<p.count;i++) {
      if (Math.abs(p.getY(i)-(0.024+band*0.068))>0.0001) continue;
      if (c.getX(i)>0.8 && c.getZ(i)>0.8) count++;
    }
    expect(count).toBe(52);
  }
});

test("mini skirt and bodycon dress taper to a narrower hem", () => {
  const figure=buildHumanFigure(4242,true,true);
  for (const top of ["Ribbed crop","Mini dress"] as const) {
    dressFigures({...defaults,sex:"Female",top,legs:"Mini skirt"},figure.group);
    const leg = figure.group.getObjectByName("rightLeg") as T.Mesh;
    const p = leg.geometry.attributes.position;
    const width = (y:number) => {
      let max=0;
      for(let i=0;i<p.count;i++) if(Math.abs(p.getY(i)-y)<0.001) max=Math.max(max,p.getX(i)+0.1);
      return max;
    };
    expect(width(-0.205)).toBeGreaterThan(0.17);
    expect(width(-0.205)).toBeLessThan(width(-0.065));
    expect(width(-0.065)).toBeLessThan(0.19);
  }
});

test("track stripes follow both sides from knee to ankle", () => {
  const figure=buildHumanFigure(4242,true,true);
  dressFigures({...defaults,sex:"Female",top:"Track jacket",legs:"Track pants",accent:"White",legColour:"Navy"},figure.group);
  for(const side of [-1,1]){
    const shin=figure.group.getObjectByName(side<0?"leftShin":"rightShin") as T.Mesh;
    const {position:p,color:c}=shin.geometry.attributes;
    let rows=0;
    for(let i=0;i<p.count;i++){
      if (c.getX(i)<0.8 || p.getY(i)<-0.38 || p.getY(i)>0) continue;
      expect(side*p.getX(i)).toBeGreaterThan(0.035);
      rows++;
    }
    expect(rows).toBeGreaterThanOrEqual(21);
  }
});

test("changing shoe trim recolours the sole independently of the upper and clothing",()=>{
  const figure = buildHumanFigure(4242,true,true);
  const colours = (name:string) => Array.from((figure.group.getObjectByName(name) as T.Mesh).geometry.attributes.color.array);
  dressFigures({...defaults,shoeTrim:"Lemon"},figure.group);
  const original = colours("rightShoe"), shirt = colours("torso");
  dressFigures({...defaults,shoeTrim:"Cobalt"},figure.group);
  const changed = colours("rightShoe");
  expect(changed.slice(0,3)).not.toEqual(original.slice(0,3));
  expect(changed.slice(144,192)).toEqual(original.slice(144,192));
  expect(colours("torso")).toEqual(shirt);
  expect(appearanceFrom({shoeTrim:"Cobalt"}).shoeTrim).toBe("Cobalt");
  expect(appearanceFrom({}).shoeTrim).toBe("Original");
});
