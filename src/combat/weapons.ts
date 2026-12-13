/**
 * Weapons, in slots as on a weapon wheel: melee (the real and the
 * ridiculous), pistols, shotguns, submachine guns and rifles. You start with
 * fists and a pistol and pick the rest up off the streets.
 */

export const SLOTS = ["melee", "pistol", "shotgun", "smg", "rifle"] as const;
export type Slot = (typeof SLOTS)[number];

export type Weapon = {
  id: string;
  name: string;
  slot: Slot;
  /** Health taken from whoever is hit (per pellet for a shotgun). */
  damage: number;
  /** Metres. */
  range: number;
  /** Seconds before it can be used again. */
  cooldown: number;
  /** Radians of random aim error. */
  spread: number;
  /** Whether using it is heard across the street. */
  loud: boolean;
  /** Shots fired at once (a shotgun's pellets). */
  pellets?: number;
  /** Not something you would find in a real armoury. */
  silly?: boolean;
  /** What happens when it lands, for the silly ones. */
  hitLine?: string;
  /** Rounds a gun holds (shells for a shotgun); none for melee. */
  magazine?: number;
  /** Seconds to reload. */
  reload?: number;
};

export const WEAPONS: Weapon[] = [
  { id: "fists", name: "Fists", slot: "melee", damage: 15, range: 1.6, cooldown: 0.45, spread: 0, loud: false },
  { id: "cricket_bat", name: "Cricket bat", slot: "melee", damage: 30, range: 2.0, cooldown: 0.7, spread: 0, loud: false },
  { id: "crowbar", name: "Crowbar", slot: "melee", damage: 34, range: 1.9, cooldown: 0.65, spread: 0, loud: false },
  { id: "golf_club", name: "Golf club", slot: "melee", damage: 28, range: 2.2, cooldown: 0.75, spread: 0, loud: false },
  { id: "hammer", name: "Claw hammer", slot: "melee", damage: 32, range: 1.7, cooldown: 0.55, spread: 0, loud: false },
  { id: "machete", name: "Machete", slot: "melee", damage: 45, range: 1.9, cooldown: 0.6, spread: 0, loud: false },
  { id: "leek", name: "Frozen leek", slot: "melee", damage: 26, range: 1.9, cooldown: 0.5, spread: 0, loud: false, silly: true, hitLine: "Thwack. Frozen solid, that leek." },
  { id: "love_spoon", name: "Giant love spoon", slot: "melee", damage: 38, range: 2.4, cooldown: 0.9, spread: 0, loud: false, silly: true, hitLine: "Carved with love. Swung with less." },
  { id: "daffodil", name: "Inflatable daffodil", slot: "melee", damage: 4, range: 2.3, cooldown: 0.3, spread: 0, loud: false, silly: true, hitLine: "Boing." },
  { id: "wet_fish", name: "Wet fish", slot: "melee", damage: 12, range: 1.8, cooldown: 0.4, spread: 0, loud: false, silly: true, hitLine: "A wet slap of mackerel." },
  { id: "slate", name: "Slab of Blaenau slate", slot: "melee", damage: 55, range: 1.6, cooldown: 1.3, spread: 0, loud: false, silly: true, hitLine: "Two hundred years of quarrying, right in the face." },
  { id: "pistol", name: "Pistol", slot: "pistol", damage: 34, range: 60, cooldown: 0.35, spread: 0.012, loud: true , magazine: 12, reload: 1.4 },
  { id: "revolver", name: "Revolver", slot: "pistol", damage: 55, range: 70, cooldown: 0.8, spread: 0.008, loud: true , magazine: 6, reload: 2.2 },
  { id: "flare_gun", name: "Flare gun", slot: "pistol", damage: 40, range: 45, cooldown: 1.5, spread: 0.03, loud: true, silly: true , magazine: 1, reload: 2.0 },
  { id: "shotgun", name: "Pump shotgun", slot: "shotgun", damage: 14, range: 30, cooldown: 0.9, spread: 0.07, loud: true, pellets: 8 , magazine: 6, reload: 2.6 },
  { id: "sawn_off", name: "Sawn-off shotgun", slot: "shotgun", damage: 16, range: 18, cooldown: 0.6, spread: 0.12, loud: true, pellets: 10 , magazine: 2, reload: 1.8 },
  { id: "smg", name: "Submachine gun", slot: "smg", damage: 16, range: 55, cooldown: 0.09, spread: 0.03, loud: true , magazine: 30, reload: 2.0 },
  { id: "rifle", name: "Hunting rifle", slot: "rifle", damage: 90, range: 220, cooldown: 1.3, spread: 0.002, loud: true , magazine: 5, reload: 2.5 },
  { id: "air_rifle", name: "Air rifle", slot: "rifle", damage: 8, range: 80, cooldown: 0.5, spread: 0.004, loud: false , magazine: 10, reload: 1.5 },
];

export function weapon(id: string): Weapon {
  const w = WEAPONS.find((x) => x.id === id);
  if (!w) throw new Error(`no weapon ${id}`);
  return w;
}

export type Ammo = { mag: number; spare: number };
export type Arsenal = {
  current: Weapon;
  readyAt: number;
  owned: Set<string>;
  picked: Partial<Record<Slot, string>>;
  /** Rounds in each gun's magazine and spare, by weapon id. */
  ammo: Record<string, Ammo>;
  /** When the reload under way finishes; 0 when not reloading. */
  reloadingUntil: number;
};

const SPARE_MAGS = 3; // you start with the pistol's magazine and three more
const PICKUP_MAGS = 2; // a gun picked up comes with two magazines' worth

export function newArsenal(): Arsenal {
  const pistol = weapon("pistol").magazine!;
  return {
    current: WEAPONS[0],
    readyAt: 0,
    owned: new Set(["fists", "pistol"]),
    picked: { melee: "fists", pistol: "pistol" },
    ammo: { pistol: { mag: pistol, spare: pistol * SPARE_MAGS } },
    reloadingUntil: 0,
  };
}

/** The ammunition for gun `id`, or undefined for melee weapons and guns you haven't got. */
export function ammoOf(a: Arsenal, id: string): Ammo | undefined {
  return a.ammo[id] ? { ...a.ammo[id] } : undefined;
}

/**
 * Pull the trigger at `now`: "fired" (or swung), "reloading" (still at it),
 * "empty" (magazine out: a reload starts) or "dry" (nothing left at all).
 * With `infinite` the magazine never goes down.
 */
export function fireRound(a: Arsenal, now: number, infinite: boolean): "fired" | "reloading" | "empty" | "dry" {
  const w = a.current;
  if (!w.magazine) return "fired";
  if (a.reloadingUntil > now) return "reloading";
  if (infinite) return "fired";
  const am = (a.ammo[w.id] ??= { mag: 0, spare: 0 });
  if (am.mag > 0) {
    am.mag -= 1;
    return "fired";
  }
  if (am.spare > 0) {
    reload(a, now);
    return "empty";
  }
  return "dry";
}

/** Start reloading the current gun, if it needs it and there are spares. */
export function reload(a: Arsenal, now: number): boolean {
  const w = a.current;
  const am = a.ammo[w.id];
  if (!w.magazine || !am || am.mag >= w.magazine || am.spare <= 0 || a.reloadingUntil > now) return false;
  a.reloadingUntil = now + (w.reload ?? 2);
  return true;
}

/** Finish a reload once its time is up: the magazine filled from the spares. */
export function stepReload(a: Arsenal, now: number): void {
  if (!a.reloadingUntil || now < a.reloadingUntil) return;
  a.reloadingUntil = 0;
  const w = a.current;
  const am = a.ammo[w.id];
  if (!w.magazine || !am) return;
  const take = Math.min(am.spare, w.magazine - am.mag);
  am.mag += take;
  am.spare -= take;
}

/** Add a weapon; false if you already had it (a gun then gives you its ammunition instead). */
export function give(a: Arsenal, id: string): boolean {
  const w = weapon(id);
  if (a.owned.has(id)) {
    if (w.magazine) (a.ammo[id] ??= { mag: 0, spare: 0 }).spare += w.magazine * PICKUP_MAGS;
    return false;
  }
  a.owned.add(id);
  if (w.magazine) a.ammo[id] = { mag: w.magazine, spare: w.magazine * PICKUP_MAGS };
  a.picked[w.slot] ??= id;
  return true;
}

/** Take up a weapon you own; false if you don't own it. */
export function equip(a: Arsenal, id: string): boolean {
  if (!a.owned.has(id)) return false;
  const w = weapon(id);
  if (w !== a.current) a.reloadingUntil = 0; // changing weapon abandons a reload
  a.current = w;
  a.picked[w.slot] = id;
  return true;
}

/** Switch to slot `n` (1 is melee), to the weapon last used in it; empty or unknown slots change nothing. */
export function select(a: Arsenal, n: number): void {
  const slot = SLOTS[n - 1];
  const id = slot && a.picked[slot];
  if (id) equip(a, id);
}

/** Every slot, with the weapons you own in it and the one it would give you. */
export function slotsOf(a: Arsenal): { slot: Slot; weapons: string[]; chosen?: string }[] {
  return SLOTS.map((slot) => ({
    slot,
    weapons: WEAPONS.filter((w) => w.slot === slot && a.owned.has(w.id)).map((w) => w.id),
    chosen: a.picked[slot],
  }));
}

/** Move the slot's choice to the next (dir 1) or previous (dir -1) weapon you own in it. */
export function cycle(a: Arsenal, slot: Slot, dir: number): void {
  const list = WEAPONS.filter((w) => w.slot === slot && a.owned.has(w.id)).map((w) => w.id);
  if (list.length === 0) return;
  const at = Math.max(0, list.indexOf(a.picked[slot] ?? list[0]));
  a.picked[slot] = list[(at + dir + list.length) % list.length];
}

/** Which of `n` wheel segments the pointer offset (dx, dy) points at, clockwise from the top; undefined near the centre. */
export function wheelPick(dx: number, dy: number, n: number): number | undefined {
  if (Math.hypot(dx, dy) < 20) return undefined;
  const angle = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
  return Math.floor(((angle + Math.PI / n) % (Math.PI * 2)) / ((Math.PI * 2) / n)) % n;
}

export function canFire(a: Arsenal, now: number): boolean {
  return now >= a.readyAt;
}

/** Use the current weapon at time `now` (seconds); it is then unready for its cooldown. */
export function pull(a: Arsenal, now: number): void {
  a.readyAt = now + a.current.cooldown;
}
