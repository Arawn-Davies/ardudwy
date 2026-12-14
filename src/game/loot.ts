import * as THREE from "three";
import { type CashDrop, pickUpCash, scatterCash } from "../items/cash";
import { type Pickup, collect, scatter, scatterPickups } from "../items/pickups";
import { type SubstanceId, substance } from "../items/substances";
import { WEAPONS } from "../combat/weapons";
import type { WalkGraph } from "../npc/pedestrians";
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

export function createLoot(graph: WalkGraph, ground: (x: number, z: number) => number, indoors: Pickup[] = []) {
  const pickups = scatterPickups(graph, 450, 99).concat(indoors);
  const packets = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.14, 0.22), new THREE.MeshStandardMaterial({ emissive: 0x222222, roughness: 0.6 }), pickups.length);
  packets.name = "packets";
  pickups.forEach((p, i) => packets.setColorAt(i, new THREE.Color(PACKET_COLOURS[p.id])));
  // cash lying about (stray notes on the streets), and where people fell
  const cashDrops: CashDrop[] = scatterCash(graph, 160, 777);
  const notes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.03, 0.16), new THREE.MeshStandardMaterial({ color: 0x5ea55a, emissive: 0x1a3a18, roughness: 0.7 }), 256);
  notes.name = "cash";
  notes.count = 0;
  const weaponPickups = scatter(graph, 90, 4242, WEAPON_PICKUPS);
  const crate = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.28),
    new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0x801010, roughness: 0.4, metalness: 0.3 }),
    weaponPickups.length,
  );
  crate.name = "weaponPickups";
  // only what's near is placed (draw), so the meshes' bounds (worked out once, by three.js and the Switch's
  // culling alike) would be stuck round where you started: never culled whole, each instance is
  for (const m of [packets, notes, crate]) {
    m.frustumCulled = false;
    m.userData.cullRadius = Infinity;
  }
  const spin = new THREE.Matrix4();
  // what's been hidden (taken, or far off): set to nothing once, not again every frame
  const hiddenCrate = new Uint8Array(weaponPickups.length);
  const hiddenPacket = new Uint8Array(pickups.length);
  const at = (x: number, z: number) => Math.max(ground(x, z), SEA_LEVEL);
  return {
    pickups,
    cashDrops,
    weaponPickups,
    meshes: [packets, notes, crate],
    /**
     * Spin and bob what's lying about (`now` in milliseconds), and hide what's been taken. Given where you are,
     * only what's within DRAW_NEAR of you is moved (and drawn): the rest, a packet in every third house as well,
     * is hidden once and left alone (moving thousands a frame cost the Switch milliseconds it hasn't got).
     */
    draw(now: number, near?: { x: number; z: number }) {
      const far = (x: number, z: number) => !!near && Math.abs(x - near.x) + Math.abs(z - near.z) > DRAW_NEAR;
      for (let i = 0; i < weaponPickups.length; i++) {
        const p = weaponPickups[i];
        if (p.taken || far(p.x, p.z)) {
          if (!hiddenCrate[i]) crate.setMatrixAt(i, spin.makeScale(0, 0, 0));
          hiddenCrate[i] = 1;
          continue;
        }
        hiddenCrate[i] = 0;
        crate.setMatrixAt(i, spin.makeRotationY(now / 500 + i).setPosition(p.x, at(p.x, p.z) + 0.5 + Math.sin(now / 300 + i) * 0.1, p.z));
      }
      crate.instanceMatrix.needsUpdate = true;
      pickups.forEach((p, i) => {
        if (p.taken || far(p.x, p.z)) {
          if (!hiddenPacket[i]) packets.setMatrixAt(i, spin.makeScale(0, 0, 0));
          hiddenPacket[i] = 1;
          return;
        }
        hiddenPacket[i] = 0;
        const y = (p.y !== undefined ? p.y - 0.2 : at(p.x, p.z)) + 0.35 + Math.sin(now / 400 + i) * 0.08;
        packets.setMatrixAt(i, spin.makeRotationY(now / 700 + i).setPosition(p.x, y, p.z));
      });
      packets.instanceMatrix.needsUpdate = true;
      let n = 0;
      for (const d of cashDrops) {
        if (d.taken || n >= 256 || far(d.x, d.z)) continue;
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
      for (const p of weaponPickups) {
        if (p.taken || Math.hypot(p.x - x, p.z - z) > 1.0) continue;
        p.taken = true;
        const w = WEAPONS.find((k) => k.id === p.id)!;
        say(give(p.id) ? `Picked up: ${w.name}. Hold Q for the weapon wheel.` : w.magazine ? `${w.name}: you take its ammo.` : `${w.name}: you've already got one.`);
      }
      const found = pickUpCash(cashDrops, wallet, x, z, 1.0);
      if (found > 0) say(`Picked up £${found}.`);
      for (const id of collect(pickups.filter((p) => !!p.indoors === inside), x, z, 0.9)) {
        stash(id);
        say(`Picked up: ${substance(id).name}`);
      }
    },
  };
}
