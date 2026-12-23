import { SUBSTANCES, SUBSTANCE_IDS, type Habit } from "../items/substances";
import type { MenuModel } from "../ui/menuModel";
import { CAR_KINDS, type CarKind } from "./carKinds";

const kinds = Object.keys(CAR_KINDS) as CarKind[];
export type Garage = { kind: CarKind; boots: Record<CarKind, Record<string, number>> };

export function readGarage(data?: Partial<Garage>): Garage {
  const boots = {} as Garage["boots"];
  for (const k of kinds) {
    let free = CAR_KINDS[k].slots;
    const bag: Record<string, number> = {};
    for (const id of SUBSTANCE_IDS) {
      const n = data?.boots?.[k]?.[id];
      if (n && Number.isSafeInteger(n) && n>0) {
        bag[id] = Math.min(free,n);
        free -= bag[id];
      }
    }
    boots[k] = bag;
  }
  return {kind: data?.kind && kinds.includes(data.kind) ? data.kind : "hatchback", boots};
}

export function garageMenu(model: MenuModel, garage: Garage, habit: Habit,
  parked: () => boolean, select: (kind: CarKind) => void) {
  const page = model.makePage("garage","Garage & boot");
  const ui = model.uiFor(page);
  let id = SUBSTANCE_IDS[0];
  const bag = () => garage.boots[garage.kind];
  const count = () => Object.values(bag()).reduce((n,v)=>n+v,0);
  const capacity = () => CAR_KINDS[garage.kind].slots;
  ui.note(()=>parked() ? "Each vehicle model keeps its own boot." : "Stop in your car or stand beside it to use the garage.");
  ui.cycle("Vehicle",kinds,k=>CAR_KINDS[k].name,()=>garage.kind,k=>{
    if (parked()) { garage.kind=k; select(k); }
  });
  ui.note(()=>`Boot ${count()} / ${capacity()}   ·   Carrying ${habit.stash[id]}   ·   Stored ${bag()[id]??0}`);
  ui.cycle("Item",SUBSTANCE_IDS,k=>SUBSTANCES.find(s=>s.id===k)!.name,()=>id,k=>{id=k;});
  ui.action("Put one in boot",()=>{
    if (!parked() || count()>=capacity() || !habit.stash[id]) return;
    habit.stash[id]--;
    bag()[id]=(bag()[id]??0)+1;
  });
  ui.action("Take one out",()=>{
    if (!parked() || !bag()[id]) return;
    habit.stash[id]++;
    bag()[id]--;
  });
  model.link("Garage & boot…","garage");
}
