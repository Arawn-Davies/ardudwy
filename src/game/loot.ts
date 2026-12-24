import { batches, finish, type Job } from "../shared/slices";
import { around, spatialCells } from "../world/spatialCells";
import * as THREE from "three";
import { type CashDrop, pickUpCash } from "../items/cash";
import { type Pickup, collect, indoorsByBuilding, lootByRoad } from "../items/pickups";
import { type SubstanceId, substance } from "../items/substances";
import { WEAPONS } from "../combat/weapons";
import { SEA_LEVEL } from "../shared/look";

/** Each substance's packet, by colour. */
export const PACKET_COLOURS: Record<SubstanceId, number> = {
  cannabis: 0x4e8a3a, cocaine: 0xf4f4f4, speed: 0xe8d6a0, mdma: 0xd070c8,
  ketamine: 0xb8d8f0, heroin: 0x7a5a3a, lsd: 0xf0e040, mushrooms: 0xa07850,
};
/** Weapon crates scattered about, the kinds there are: everything but fists and the pistol (you start with those). */
export const WEAPON_PICKUPS = WEAPONS.filter((w) => w.id !== "fists" && w.id !== "pistol").map((w) => w.id);

/**
 * What lies about to be picked up: packets of drugs (outdoors, and any `indoors` given), cash where people
 * fell, and weapon crates; drawn as three instanced meshes (spinning and bobbing as the web game's), and
 * taken by walking over them. The web game and the native ports both use it.
 */
/** How far off (metres, along x plus along z) what's lying about is still moved and drawn: well past seeing it. */
const DRAW_NEAR = 200;

export function createLoot(ground: (x: number, z: number) => number) {
  // what lies about: changed in place as the sectors held change (hold), so whoever keeps these lists sees it
  type Keyed = { key?: string };
  const pickups: (Pickup & Keyed)[] = [];
  const cashDrops: (CashDrop & Keyed)[] = []; // (cash on the streets, and where people fell: those have no key)
  const weaponPickups: ({ id: string; x: number; z: number; taken: boolean } & Keyed)[] = [];
  // what's been taken, by key: still taken when its sector comes again
  const takenKeys = new Set<string>();
  // drawn: only what's within DRAW_NEAR of you, the meshes filled with those each frame (CAP at most)
  const CAP = 512;
  const packets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.14, 0.22), new THREE.MeshStandardMaterial({ emissive: 0x222222, roughness: 0.6 }), CAP);
  packets.name = "packets";
  packets.count = 0;
  const notes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.03, 0.16), new THREE.MeshStandardMaterial({ color: 0x5ea55a, emissive: 0x1a3a18, roughness: 0.7 }), CAP);
  notes.name = "cash";
  notes.count = 0;
  const crate = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.28),
    new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0x801010, roughness: 0.4, metalness: 0.3 }),
    CAP,
  );
  crate.name = "weaponPickups";
  crate.count = 0;
  // only what's near is placed (draw), so the meshes' bounds (worked out once, by three.js and the Switch's
  // culling alike) would be stuck round where you started: never culled whole, each instance is
  for (const m of [packets, notes, crate]) {
    m.frustumCulled = false;
    m.userData.cullRadius = Infinity;
  }
  const spin = new THREE.Matrix4();
  const colour = new THREE.Color();
  const at = (x: number, z: number) => Math.max(ground(x, z), SEA_LEVEL);
  /** `list` made `want` (by key): those gone let go, those come added (taken if they were), those with no key kept. */
  // The public arrays retain their identity when sectors change. Recreate
  // their indexes on hold, even when the new count happens to match.
  const local = <T extends { x: number; z: number }>(list: T[]) => {
    const query = spatialCells<T>(128, (p) => around(p.x, p.z, 0));
    let x = Infinity, z = Infinity, n = -1, nearby: T[] = [];
    return (px: number, pz: number) => {
      if (n !== list.length || Math.abs(px - x) + Math.abs(pz - z) > 40) {
        x = px;
        z = pz;
        n = list.length;
        nearby = query(list, x, z, DRAW_NEAR + 40);
      }
      return nearby;
    };
  };
  let packetsNear = local(pickups), notesNear = local(cashDrops), cratesNear = local(weaponPickups);
  const keep = <T extends Keyed & { taken: boolean }>(list: T[], want: T[]) => {
    const wanted = new Map(want.map((w) => [w.key!, w]));
    let count = 0;
    for (const item of list) {
      if (item.key === undefined || wanted.delete(item.key)) list[count++] = item;
    }
    list.length = count;
    for (const w of wanted.values()) {
      if (takenKeys.has(w.key!)) w.taken = true;
      list.push(w);
    }
  };
  return {
    pickups,
    cashDrops,
    weaponPickups,
    meshes: [packets, notes, crate],
    /**
     * What lies about on the roads held and in the buildings held (packets in a third of the houses with a door,
     * on their floors: `floorOf`), each road's and building's own (pickups.ts lootByRoad, indoorsByBuilding):
     * a sector's comes with it and goes with it; what's been taken stays taken.
     */
    hold(roads: { id?: string; kind: string; points: number[] }[], buildings: { id: number; points: number[]; door?: [number, number] }[], floorOf: (b: { id: number; points: number[] }) => number) {
      finish(this.holdJob(roads, buildings, floorOf));
    },
    /** hold a few roads and buildings at a time (slices.ts): what lay about stays until it's all worked out. */
    *holdJob(roads: Parameters<typeof lootByRoad>[0], buildings: Parameters<typeof indoorsByBuilding>[0], floorOf: Parameters<typeof indoorsByBuilding>[1]): Job {
      const packets: (Pickup & Keyed)[] = [], cash: (CashDrop & Keyed)[] = [], weapons: typeof weaponPickups = [];
      yield* batches(roads, 60, (some) => {
        const got = lootByRoad(some, 99, WEAPON_PICKUPS);
        packets.push(...got.pickups);
        cash.push(...got.cash);
        weapons.push(...got.weapons);
      });
      yield* batches(buildings, 100, (some) => packets.push(...indoorsByBuilding(some, floorOf, 0.33, 4321)));
      keep(pickups, packets);
      yield;
      keep(cashDrops, cash);
      keep(weaponPickups, weapons);
      packetsNear = local(pickups);
      notesNear = local(cashDrops);
      cratesNear = local(weaponPickups);
    },
    /**
     * Spin and bob what's lying about (`now` in milliseconds): only what's within DRAW_NEAR of you, the rest not
     * drawn (moving thousands a frame cost the Switch milliseconds it hasn't got).
     */
    draw(now: number, near?: { x: number; z: number }) {
      const close = (x: number, z: number) => !near || Math.abs(x - near.x) + Math.abs(z - near.z) <= DRAW_NEAR;
      let n = 0;
      (near ? cratesNear(near.x, near.z) : weaponPickups).forEach((p, i) => {
        if (p.taken || n >= CAP || !close(p.x, p.z)) return;
        crate.setMatrixAt(n++, spin.makeRotationY(now / 500 + i).setPosition(p.x, at(p.x, p.z) + 0.5 + Math.sin(now / 300 + i) * 0.1, p.z));
      });
      crate.count = n;
      crate.instanceMatrix.needsUpdate = true;
      n = 0;
      (near ? packetsNear(near.x, near.z) : pickups).forEach((p, i) => {
        if (p.taken || n >= CAP || !close(p.x, p.z)) return;
        const y = (p.y !== undefined ? p.y - 0.2 : at(p.x, p.z)) + 0.35 + Math.sin(now / 400 + i) * 0.08;
        packets.setMatrixAt(n, spin.makeRotationY(now / 700 + i).setPosition(p.x, y, p.z));
        packets.setColorAt(n++, colour.setHex(PACKET_COLOURS[p.id]));
      });
      packets.count = n;
      packets.instanceMatrix.needsUpdate = true;
      if (packets.instanceColor) packets.instanceColor.needsUpdate = true;
      n = 0;
      for (const d of near ? notesNear(near.x, near.z) : cashDrops) {
        if (d.taken || n >= CAP || !close(d.x, d.z)) continue;
        notes.setMatrixAt(n++, spin.makeRotationY(d.amount).setPosition(d.x, at(d.x, d.z) + 0.05, d.z));
      }
      notes.count = n;
      notes.instanceMatrix.needsUpdate = true;
    },
    /**
     * Walking at (x, z) (inside, or not): take the crates, cash and packets you're over. `give` adds a
     * weapon (true if it was new), `stash` a packet, `say` tells you.
     */
    collect(
      x: number,
      z: number,
      inside: boolean,
      wallet: { cash: number },
      give: (id: string) => boolean,
      stash: (id: SubstanceId) => void,
      say: (text: string) => void,
    ) {
      for (const p of cratesNear(x, z)) {
        if (p.taken || Math.hypot(p.x - x, p.z - z) > 1.0) continue;
        p.taken = true;
        if (p.key) takenKeys.add(p.key);
        const w = WEAPONS.find((k) => k.id === p.id)!;
        say(give(p.id) ? `Picked up: ${w.name}. Hold Q for the weapon wheel.` : w.magazine ? `${w.name}: you take its ammo.` : `${w.name}: you've already got one.`);
      }
      const cash = notesNear(x, z);
      const found = pickUpCash(cash, wallet, x, z, 1.0);
      for (const d of cash) if (d.taken && d.key) takenKeys.add(d.key);
      if (found > 0) say(`Picked up £${found}.`);
      const here = packetsNear(x, z).filter((p) => !!p.indoors === inside);
      const got = collect(here, x, z, 0.9);
      for (const p of here) if (p.taken && p.key) takenKeys.add(p.key);
      for (const id of got) {
        stash(id);
        say(`Picked up: ${substance(id).name}`);
      }
    },
  };
}
