import type * as THREE from "three";
import { PUBS, planVisit } from "../items/pubs";
import { buildHumanFigure } from "../npc/human";
import type { Building } from "./buildings";
import { type Spots, buildInterior, occupantKind } from "./interiors";
import type { Plan } from "./storeys";

/** Someone inside a building you can talk to. */
export type Occupant = { figure: ReturnType<typeof buildHumanFigure>; speaker: "resident" | "worker" | "regular"; seed: number };
/** A visit to a pub: when its glass gets dropped, the crowd, the bar. */
export type PubVisit = { name: string; dropAt?: number; since: number; dropped: boolean; crowd: ReturnType<typeof buildHumanFigure>[]; bar?: Spots["bar"] };

/** The pubs' names by building (and those buildings marked as pubs). */
export function pubNamesOf(buildings: Building[]): Map<number, string> {
  const names = new Map<number, string>();
  for (const pub of PUBS) {
    const b = buildings.find((x) => x.id === pub.building);
    if (!b) continue;
    b.kind = "pub";
    names.set(b.id, pub.name);
  }
  return names;
}

/**
 * Inside building `b`: its rooms, and who's there. A pub has its barman behind the bar and the regulars
 * at the tables and the bar; a home one or two people (some are empty) and a workplace one, facing the
 * door as you come in. `now` is in seconds. Shared by the web game and the native ports.
 */
export function furnishRoom(b: Building, ground: (x: number, z: number) => number, pubName: string | undefined, now: number, random = Math.random) {
  const room: THREE.Object3D = buildInterior(b, ground, { lights: false });
  const plan = room.userData.plan as Plan;
  const people: Occupant[] = [];
  let pub: PubVisit | undefined;
  if (pubName) {
    // the barman behind the bar, and the regulars at the tables and the bar
    const spots = room.userData.spots as Spots;
    const crowd: ReturnType<typeof buildHumanFigure>[] = [];
    const put = (seed: number, x: number, z: number, yaw: number) => {
      const f = buildHumanFigure(seed);
      f.group.position.set(x, plan.floor0, z);
      f.group.rotation.y = yaw;
      f.group.traverse((o) => (o.castShadow = true));
      room.add(f.group);
      crowd.push(f);
    };
    if (spots.bar) put(b.id % 997, spots.bar.x, spots.bar.z, spots.bar.yaw);
    spots.tables.forEach((t, i) => {
      put(b.id + i * 31, t.x + 0.7, t.z, Math.PI / 2);
      if (i % 2 === 0) put(b.id + i * 57, t.x - 0.7, t.z, -Math.PI / 2);
    });
    pub = { name: pubName, ...planVisit(random), since: now, dropped: false, crowd, bar: spots.bar };
    // the barman works; everyone else is a regular with a story or two
    crowd.forEach((f, i) => people.push({ figure: f, speaker: i === 0 && spots.bar ? "worker" : "regular", seed: b.id + i * 13 }));
  } else {
    // at home, or at work: one or two people, facing the door as you come in
    const speaker = occupantKind(b.kind);
    const places = (room.userData.people as { x: number; z: number }[] | undefined) ?? [];
    const n = speaker === "resident" ? b.id % 3 : speaker ? 1 : 0; // some houses are empty
    places.slice(0, n).forEach((pl, i) => {
      const f = buildHumanFigure(b.id * 7 + i);
      const door = b.door ?? [pl.x, pl.z];
      f.group.position.set(pl.x, plan.floor0, pl.z);
      f.group.rotation.y = Math.atan2(-(door[0] - pl.x), -(door[1] - pl.z));
      f.group.traverse((o) => (o.castShadow = true));
      room.add(f.group);
      people.push({ figure: f, speaker: speaker!, seed: b.id + i * 13 });
    });
  }
  /** What you're told as you go in. */
  const arrival = pubName
    ? `${pubName}. Go to the bar and press C to order. E at the door to leave.`
    : `Inside: ${(b.kind ?? "building").replace(/_/g, " ")}${plan.storeys > 1 ? `, ${plan.storeys} floors; the stairs are along a side wall` : ""}. E at the door to leave.`;
  return { room, plan, people, pub, arrival };
}
