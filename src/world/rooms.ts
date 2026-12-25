import type * as THREE from "three";
import { PUBS, planVisit } from "../items/pubs";
import { buildHumanFigure } from "../npc/human";
import { type Building, isCanopy } from "./buildings";
import { type Spots, buildInterior } from "./interiors";
import type { Plan } from "./storeys";
import { calledOf, speakerIn, useOf } from "./usage";

/** Someone inside a building you can talk to. */
export type Occupant = { figure: ReturnType<typeof buildHumanFigure>; speaker: "resident" | "worker" | "regular"; seed: number };
/** A visit to a pub: when its glass gets dropped, the crowd, the bar. */
export type PubVisit = { name: string; dropAt?: number; since: number; dropped: boolean; crowd: ReturnType<typeof buildHumanFigure>[]; bar?: Spots["bar"] };

const GLIMPSE_RANGE = 40; // metres: ready before the glass turns clear (GLASS_OPAQUE), whatever corner of the building is nearest

/** The buildings whose rooms are seen from outside: the `max` nearest `at`, but the one you're in (`inside`) and any
 * canopy (a roof on posts has no walls: its five floors of shelves stood in the open by Leicester's Clock Tower). */
export function glimpsed(buildings: Building[], at: { x: number; z: number }, max: number, inside?: number): Building[] {
  const away = (b: Building) => Math.hypot(b.points[0] - at.x, b.points[1] - at.z);
  return buildings
    .filter((b) => away(b) < GLIMPSE_RANGE && b.id !== inside && !isCanopy(b))
    .sort((a, b) => away(a) - away(b))
    .slice(0, max);
}

/** The pubs' names by building (and those buildings marked as pubs). */
export function pubNamesOf(buildings: Building[]): Map<number, string> {
  const names = new Map<number, string>();
  for (const pub of PUBS) {
    const b = buildings.find((x) => x.id === pub.building);
    if (!b) continue;
    b.kind = "pub";
    b.name = pub.name; // (the game's name for it everywhere: inside, on its sign, on the map)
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
    const speaker = speakerIn(useOf(b));
    const places = (room.userData.people as { x: number; z: number }[] | undefined) ?? [];
    const n = speaker === "resident" ? b.id % 3 : speaker ? 3 : 0; // some houses are empty; at work, whoever there's a place for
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
    ? `${pubName} · C to order · E to leave`
    : `${calledOf(b)}${plan.storeys > 1 ? ` · ${plan.storeys} floors` : ""} · E to leave`;
  return { room, plan, people, pub, arrival };
}

/** Pounds for a round for the whole pub. */
export const ROUND_COST = 12;

/**
 * What a choice does talking to someone indoors: beg, insult them (residents throw you out, a worker
 * presses the alarm: a crime at the door), or get a round in at the pub. `later` runs something after a
 * while (the cheering stops).
 */
export function indoorAct(
  action: string,
  who: Occupant,
  d: {
    wallet: { cash: number };
    say: (text: string) => void;
    report: (x: number, z: number) => void;
    door?: [number, number];
    pub?: PubVisit;
    later: (fn: () => void, ms: number) => void;
  },
): void {
  if (action === "beg") d.say(Math.random() < 0.3 ? ((d.wallet.cash += 2), `"Here's two quid. Don't spend it all at once."`) : `"In my house, asking for money? The cheek."`);
  else if (action === "insult") {
    if (who.speaker === "resident") d.say(`"Right, out. OUT. Before I call the police."`);
    else if (who.speaker === "worker") {
      d.report(d.door?.[0] ?? 0, d.door?.[1] ?? 0);
      d.say(`"I'm pressing the alarm. Get out of my shop."`);
    } else d.say(`"Oi! Outside, you. Now."`);
  } else if (action === "round") {
    if (d.wallet.cash >= ROUND_COST) {
      d.wallet.cash -= ROUND_COST;
      d.pub?.crowd.forEach((f) => f.cheer(true));
      d.later(() => d.pub?.crowd.forEach((f) => f.cheer(false)), 3000);
      d.say(`Round bought · £${ROUND_COST} · "Iechyd da!"`);
    } else d.say(`"That's £${ROUND_COST} for a round, butt. You're short."`);
  }
}
