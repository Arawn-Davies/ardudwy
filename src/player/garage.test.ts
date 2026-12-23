import { expect, test } from "vitest";
import { newHabit, SUBSTANCE_IDS } from "../items/substances";
import { createMenuModel } from "../ui/menuModel";
import { garageMenu, readGarage } from "./garage";
import { defaults, weatherLayer } from "../npc/appearance";

test("boot transfers conserve stock, require parking and respect capacity",()=>{
  const g=readGarage({kind:"gt"}), h=newHabit(), id=SUBSTANCE_IDS[0], m=createMenuModel();
  let parked=false;
  h.stash[id]=6;
  garageMenu(m,g,h,()=>parked,()=>{});
  m.open(); m.show("garage");
  const press=(name:string)=>m.current()!.items.find(i=>i.text()===name)!.press!();
  press("Put one in boot");
  expect(h.stash[id]).toBe(6);
  parked=true;
  for(let i=0;i<6;i++) press("Put one in boot");
  expect(h.stash[id]).toBe(2);
  expect(readGarage(JSON.parse(JSON.stringify(g))).boots.gt[id]).toBe(4);
  press("Take one out");
  expect(h.stash[id]).toBe(3);
  expect(g.boots.gt[id]).toBe(3);
  expect(g.boots.suv[id]).toBeUndefined();
});

test("weather layers leave the chosen outfit intact",()=>{
  expect(weatherLayer(defaults,"rain")).toBe("Raincoat");
  for(const w of ["snow","thunderstorm"]) expect(weatherLayer(defaults,w)).toBe("Wool coat");
  expect(weatherLayer({...defaults,outerwear:"None"},"snow")).toBe("None");
  expect(weatherLayer(defaults,"clear")).toBe("None");
});
