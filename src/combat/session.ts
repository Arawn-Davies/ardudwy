import * as THREE from "three";
import { type Actor, type CombatEvent, alarm, damage, newPlayer, spawnPolice, stepBehaviour } from "../npc/behaviour";
import { type WalkGraph, knockDown, pedestrianPose } from "../npc/pedestrians";
import type { Car } from "../player/car";
import type { SoundName } from "../audio/catalogue";
import { type ObstacleIndex, resolve } from "../world/obstacles";
import { response } from "./response";
import { firstHit, lineOfSight } from "./rays";
import { CRIME, crime, newHavoc, newWanted, stepHavoc, stepWanted, wreak } from "./wanted";
import { type Arsenal, type Slot, type Weapon, WEAPONS, canFire, cycle, equip, fireRound, give, newArsenal, pull, reload, select, slotsOf, stepReload } from "./weapons";

const WEAPON_NUMBER = (id: string) => WEAPONS.findIndex((w) => w.id === id) + 1;

const POLICE_BY_LEVEL = [0, 1, 2, 4, 7, 10];
export const MAX_POLICE = 14; // ten responders plus four base personnel
const ADS_SPREAD = 0.35; // a gun's spread, aimed down the sights
const POLICE_SIGHT = 60; // metres
const POLICE_REHOME = 350; // metres: an officer further off than this is no use to the chase
const WITNESS = 30; // metres within which a pedestrian sees a quiet crime
const HEARD = 60; // metres within which a gunshot is heard
const FIST_ALARM = 12;
const GUN_ALARM = 45;
const BESIDE = 2; // metres from the middle of a car to what it has just hit
const REGEN = 2; // health per second once you have been left alone
const REGEN_AFTER = 6; // seconds
const TRACER_TIME = 0.08;
const CAR_DAMAGE = 3; // health per metre per second of impact speed
const BODY_RADIUS = 0.5;
/** What each weapon sounds like. */
const soundOf = (w: Weapon): SoundName => (w.slot === "melee" ? "swing" : w.loud ? w.slot : "airgun");

type Controls = {
  mode(): "fly" | "walk" | "drive" | "pilot";
  player(): { x: number; y: number; z: number };
  heading(): number;
  car(): Car | undefined;
  respawn(x: number, z: number): void;
};

export type CombatView = {
  health: number;
  wanted: number;
  weapon: string;
  aiming: boolean;
};

/**
 * The fighting side of the game: weapons, the wanted level, police, and
 * pedestrians who run or fight back. Owns no rendering beyond shot tracers.
 */
export function createCombat(opts: {
  scene: THREE.Scene;
  camera: THREE.Camera;
  actors: Actor[];
  graph: WalkGraph;
  /** The figures: how many there is room for, and how to put one in uniform. */
  crowd: { capacity: number; dress(i: number, police: boolean, dealer?:boolean, seed?:number, hairy?:boolean, service?:Actor["service"]): void };
  bases?: () => {x:number; z:number; name:string; kind:string}[];
  aircraft?: () => {x:number;y:number;z:number;grounded:boolean} | undefined;
  groundHeight: (x: number, z: number) => number;
  obstacles: () => ObstacleIndex | undefined;
  blood?: (x: number, y: number, z: number) => void;
  wallImpact?: (at: THREE.Vector3) => void;
  controls: Controls;
  /** Where you come round after being knocked out, and what that place is called. */
  respawnAt: () => { x: number; z: number; name: string };
  message: (text: string) => void;
  /** Going down: show it (`cause`: what did it), then call `comeRound` to put you back on your feet. */
  wasted?: (cause: string, comeRound: () => void) => void;
  /** Told whenever someone is knocked out, where they fell. */
  onKnockOut?: (x: number, z: number) => void;
  /** A sound made: at a place, or (without one) by you. */
  sound?: (name: SoundName, at?: { x: number; y: number; z: number }) => void;
}) {
  const { scene, camera, actors, graph, crowd, groundHeight, controls } = opts;
  const support = response(scene,groundHeight);
  const dress = (a:Actor,i:number) => crowd.dress(i,true,false,i,false,a.service);
  let baseList: ReturnType<NonNullable<typeof opts.bases>> | undefined;
  let bases: typeof baseList = undefined;
  let stationed: {x:number;z:number} | undefined;
  const arsenal: Arsenal = newArsenal();
  const wanted = newWanted();
  const havoc = newHavoc();
  const start = controls.player();
  const player = newPlayer(start.x, start.z);
  let infiniteAmmo = false; // God mode
  let invincible = false; // God mode
  let rapid = false; // God mode
  let lastCause = "Hurt"; // what last hurt you, for when you go down
  let dying = false; // gone down: the screen is up, and you come round when it says
  let lastHurt = -Infinity;
  /** What you have taken does to you: damage taken, healing and aim. */
  let mods = { resist: 1, regen: 1, spread: 1 };
  let aimingDown = false;
  let policeSeed = 7;
  const tracers: { line: THREE.Line; until: number }[] = [];
  const tracerMaterial = new THREE.LineBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.9 });

  const clear = (x: number, z: number) => {
    const o = opts.obstacles();
    return o ? resolve(x, z, BODY_RADIUS, o) : { x, z };
  };
  const canSee = (x0: number, z0: number, x1: number, z1: number) => lineOfSight(x0, z0, x1, z1, opts.obstacles());

  const tracer = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, now: number) => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)]);
    const line = new THREE.Line(g, tracerMaterial);
    scene.add(line);
    tracers.push({ line, until: now + TRACER_TIME });
  };

  /** Whether a crime at (x, z) is seen or heard by anyone who would report it. */
  const witnessed = (x: number, z: number, loud: boolean) =>
    actors.some((a) => {
      if (a.down) return false;
      const at = pedestrianPose(a, graph);
      const d = Math.hypot(at.x - x, at.z - z);
      if (a.police) return d <= POLICE_SIGHT && canSee(at.x, at.z, x, z);
      return d <= (loud ? HEARD : WITNESS);
    });

  // one pull of the trigger is one crime: a shotgun's pellets are gathered here and reported once, the worst
  // of them (each pellet a crime made one blast into the air worth four stars)
  let volley: { seriousness: number; loud: boolean } | undefined;
  const offend = (seriousness: number, loud: boolean) => {
    if (volley) {
      volley.seriousness = Math.max(volley.seriousness, seriousness);
      volley.loud ||= loud;
    } else crime(wanted, seriousness, witnessed(player.x, player.z, loud));
  };
  const hurt = (a: Actor, amount: number, now: number) => {
    const from = { x: player.x, z: player.z };
    const before = a.health;
    const at = pedestrianPose(a, graph);
    const out = damage(a, amount, from, graph);
    if (a.health < before) opts.blood?.(at.x, groundHeight(at.x, at.z) + 1.1, at.z);
    if (out && a.down) opts.onKnockOut?.(a.down.x, a.down.z);
    const loud = arsenal.current.loud;
    let seriousness: number = a.police ? CRIME.policeAssault : out ? CRIME.killing : CRIME.assault;
    if (loud) seriousness = Math.max(seriousness, CRIME.shooting);
    offend(seriousness, loud);
    void now;
  };

  const fire = (w: Weapon, me: { x: number; y: number; z: number }, now: number, rand: () => number) => {
    const origin = camera.getWorldPosition(new THREE.Vector3());
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const steady = aimingDown ? ADS_SPREAD : 1; // down the sights, the shots go truer
    dir.x += (rand() - 0.5) * 2 * w.spread * mods.spread * steady;
    dir.y += (rand() - 0.5) * 2 * w.spread * mods.spread * steady;
    dir.normalize();
    const standing: number[] = [];
    const people = actors.flatMap((a, i) => {
      if (a.down) return [];
      const at = pedestrianPose(a, graph);
      standing.push(i);
      return [{ x: at.x, z: at.z, y: groundHeight(at.x, at.z) }];
    });
    const hit = firstHit(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z },
      w.range,
      people,
      groundHeight,
      opts.obstacles(),
    );
    const end = origin.clone().addScaledVector(dir, hit.distance);
    if (hit.kind === "wall") opts.wallImpact?.(end);
    tracer(me.x, me.y + 1.3, me.z, end.x, end.y, end.z, now);
    if (hit.kind === "person" && hit.index !== undefined) {
      hurt(actors[standing[hit.index]], w.damage, now);
    } else if (w.loud) {
      offend(CRIME.shooting, true);
    }
  };

  return {
    /** Down (the Wasted screen up): a game saved now comes back at a health centre. */
    isDown: () => dying,
    radar: support.markers,
    view(): CombatView {
      return {
        health: Math.round(player.health),
        wanted: wanted.level,
        weapon: (() => {
          const w = arsenal.current;
          const am = arsenal.ammo[w.id];
          if (!w.magazine || !am) return w.name;
          if (infiniteAmmo) return `${w.name} ∞`;
          return arsenal.reloadingUntil ? `${w.name} reloading` : `${w.name} ${am.mag}/${am.spare}`;
        })(),
        aiming: controls.mode() === "walk",
      };
    },

    /** Aiming down the sights (steadier shots), or from the hip. */
    setAiming(on: boolean) {
      aimingDown = on;
    },
    /** God mode: set health outright. */
    setHealth(h: number) {
      player.health = Math.max(0, Math.min(100, h));
    },
    /** A crime of `seriousness` at (x, z): it counts towards the wanted level if anyone sees (or hears) it. */
    report(seriousness: number, x: number, z: number, loud = false) {
      crime(wanted, seriousness, witnessed(x, z, loud));
    },
    /** `cost` of damage (car.ts crashDamage) done with your car at (x, z), to someone's car (`driven`: they saw it
     * all) or else to whatever solid's there. A lot of it, and the police are called. */
    smash(cost: number, x: number, z: number, driven: boolean) {
      if (!driven) {
        const o = opts.obstacles();
        const at = o && resolve(x, z, BESIDE, o);
        if (!at || (at.x === x && at.z === z)) return; // (nothing of anyone's: the water's edge)
      }
      if (!wreak(havoc, cost, driven || witnessed(x, z, true))) return;
      if (wanted.level === 0) opts.message("Police called");
      crime(wanted, CRIME.damage, true);
    },
    /** God mode: set the wanted level outright. */
    setWanted(level: number) {
      wanted.level = Math.max(0, Math.min(5, Math.round(level)));
      wanted.unseen = 0;
    },
    /** God mode: the magazine never runs down. */
    setInfiniteAmmo(on: boolean) {
      infiniteAmmo = on;
    },
    /** God Mode's infinite health: nothing hurts you at all (topping up each frame let one big hit, a long
     * fall or a train, kill you first). */
    setInvincible(on: boolean) {
      invincible = on;
    },
    /** R: reload the gun in hand. */
    /** Reload now: `now` is the same clock as update's and attack's (game time, not the page's). */
    reload(now: number) {
      if (!reload(arsenal, now)) return;
      opts.message("Reloading");
      opts.sound?.("reload");
    },
    /** God mode: no wait between shots or swings. */
    setRapidFire(on: boolean) {
      rapid = on;
    },
    select(n: number) {
      select(arsenal, n);
    },
    /** Pick up a weapon; false if you already had one. */
    give(id: string) {
      return give(arsenal, id);
    },
    equip(id: string) {
      return equip(arsenal, id);
    },
    cycle(slot: Slot, dir: number) {
      cycle(arsenal, slot, dir);
    },
    slots: () => slotsOf(arsenal),
    current: () => arsenal.current,

    setModifiers(m: { resist: number; regen: number; spread: number }) {
      mods = { resist: m.resist, regen: m.regen, spread: m.spread };
    },

    /** Lose health directly, from overdoing it. */
    hurt(amount: number, now: number, cause = "Hurt") {
      if (invincible) return;
      player.health = Math.max(0, player.health - amount);
      if (amount > 0) lastCause = cause;
      lastHurt = now;
    },

    /** A crime of `seriousness` that someone saw. */
    offend(seriousness: number) {
      crime(wanted, seriousness, true);
    },

    /** Taking something where the police can see is a crime. */
    reportUse() {
      const me = controls.player();
      const seenByPolice = actors.some((a) => {
        if (!a.police || a.down) return false;
        const at = pedestrianPose(a, graph);
        return Math.hypot(at.x - me.x, at.z - me.z) <= 40 && canSee(at.x, at.z, me.x, me.z);
      });
      crime(wanted, CRIME.possession, seenByPolice);
    },

    snapshot() {
      // saved while the Wasted screen's up: as you'll come round (well, and no longer wanted), not half dead
      // and still chased
      return { health: dying ? 100 : player.health, wanted: dying ? 0 : wanted.level, weapon: WEAPON_NUMBER(arsenal.current.id), owned: [...arsenal.owned], ammo: JSON.parse(JSON.stringify(arsenal.ammo)) as Record<string, { mag: number; spare: number }> };
    },

    restore(s: { health: number; wanted: number; weapon: number; owned?: string[]; ammo?: Record<string, { mag: number; spare: number }> }) {
      player.health = s.health;
      wanted.level = s.wanted;
      wanted.unseen = 0;
      for (const id of s.owned ?? []) if (WEAPONS.some((w) => w.id === id)) give(arsenal, id);
      // (a magazine never more than full)
      for (const [id, am] of Object.entries(s.ammo ?? {}))
        if (arsenal.owned.has(id)) arsenal.ammo[id] = { mag: Math.min(am.mag, WEAPONS.find((w) => w.id === id)?.magazine ?? am.mag), spare: am.spare };
      const w = WEAPONS[s.weapon - 1];
      if (w) equip(arsenal, w.id);
    },

    /** Use the current weapon, on foot only. */
    attack(now: number) {
      if (dying || controls.mode() !== "walk" || !canFire(arsenal, now)) return; // (no fighting on from the Wasted screen)
      const shot = fireRound(arsenal, now, infiniteAmmo);
      if (shot === "reloading") return;
      if (shot === "empty") {
        opts.message("Reloading");
        opts.sound?.("reload");
        return;
      }
      if (shot === "dry") {
        pull(arsenal, now);
        opts.message("Out of ammo");
        opts.sound?.("click");
        return;
      }
      pull(arsenal, now);
      if (rapid) arsenal.readyAt = now + 0.06;
      const me = controls.player();
      const w = arsenal.current;
      const rand = Math.random;

      opts.sound?.(soundOf(w));
      if (w.slot === "melee") {
        const yaw = controls.heading();
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        let target: Actor | undefined;
        let best = Infinity;
        for (const a of actors) {
          if (a.down) continue;
          const at = pedestrianPose(a, graph);
          const dx = at.x - me.x;
          const dz = at.z - me.z;
          const d = Math.hypot(dx, dz);
          if (d > w.range || d < 1e-6 || (dx * fx + dz * fz) / d < 0.5) continue;
          if (d < best) {
            best = d;
            target = a;
          }
        }
        if (target) {
          hurt(target, w.damage, now);
          opts.sound?.("punch");
          if (w.hitLine) opts.message(w.hitLine);
          alarm(actors, graph, me.x, me.z, FIST_ALARM, rand);
        }
        return;
      }

      // a gun: fire along the camera's line, through the crosshair; a shotgun fires a spread of pellets
      const v = (volley = { seriousness: 0, loud: false });
      try {
        for (let shot = 0; shot < (w.pellets ?? 1); shot++) fire(w, me, now, rand);
      } finally {
        volley = undefined; // (cleared whatever happens, or later crimes would go unreported)
      }
      const { seriousness, loud } = v;
      if (seriousness > 0) crime(wanted, seriousness, witnessed(me.x, me.z, loud));
      alarm(actors, graph, me.x, me.z, w.loud ? GUN_ALARM : FIST_ALARM, rand);
    },

    update(dt: number, now: number) {
      stepReload(arsenal, now);
      const aircraft = opts.aircraft?.();
      const me = aircraft ?? controls.player();
      const airborne = !!aircraft && !aircraft.grounded && me.y - groundHeight(me.x,me.z)>15;
      player.x = me.x;
      player.z = me.z;
      player.wantedLevel = controls.mode() === "fly" ? 0 : wanted.level;

      // running people down
      const car = controls.car();
      if (car && Math.abs(car.speed) > 0.5) {
        // driven or abandoned and still rolling, it knocks people down
        const speed = Math.abs(car.speed);
        knockDown(actors, graph, car, clear, (p) => {
          const a = p as Actor;
          if (speed >= 5 && a.health > 0 && a.down) opts.blood?.(a.down.x, car.y + 1, a.down.z);
          a.health = Math.max(0, a.health - speed * CAR_DAMAGE);
          opts.sound?.("bump", { x: car.x, y: car.y, z: car.z });
          if (a.health === 0 && a.down) {
            a.down.lasts = Infinity;
            opts.onKnockOut?.(a.down.x, a.down.z);
          }
          const seriousness = a.police ? CRIME.policeAssault : a.health === 0 ? CRIME.killing : CRIME.assault;
          crime(wanted, seriousness, witnessed(car.x, car.z, false));
          alarm(actors, graph, car.x, car.z, 20, Math.random);
        });
      }

      const places = opts.bases?.();
      if (places !== baseList) {
        baseList = places;
        bases = places?.filter(p=>p.kind==="aerodrome" && /^RAF\b/i.test(p.name));
      }
      const base = bases?.find(b=>Math.hypot(me.x-b.x,me.z-b.z)<550);
      if (base !== stationed) {
        for (let i=actors.length-1;i>=0;i--) if (actors[i].post) actors.splice(i,1);
        stationed = base;
        if (base) for (let i=0;i<4 && actors.length<crowd.capacity;i++) {
          const post=clear(base.x+(i-1.5)*13,base.z+(i%2?18:-18));
          actors.push({from:0,to:0,t:0,speed:1.3,seed:701+i,health:100,police:true,service:i%2?"army":"raf",post,
            free:{...post,heading:0}});
        }
        actors.forEach((a,i)=>a.police && dress(a,i));
      }
      // officers left far behind (you drove off, they turned out miles away) stand down, and fresh ones
      // turn out near you instead
      if (wanted.level > 0) {
        let retired = false;
        for (let i = actors.length - 1; i >= 0; i--) {
          const a = actors[i];
          if (!a.police || a.post) continue;
          const at = pedestrianPose(a, graph);
          if (Math.hypot(at.x - player.x, at.z - player.z) > POLICE_REHOME) {
            actors.splice(i, 1);
            retired = true;
          }
        }
        if (retired) actors.forEach((a, i) => a.police && dress(a, i));
      }
      // the police turn out in proportion to the wanted level
      const police = actors.filter((a) => a.police && !a.post && !a.down); // (one knocked out is no use to the chase)
      const wantedPolice = airborne ? 0 : POLICE_BY_LEVEL[wanted.level];
      if (police.length < wantedPolice) {
        const fresh = spawnPolice(graph, player.x, player.z, wantedPolice - police.length, policeSeed++);
        for (const p of fresh) {
          if (actors.length >= crowd.capacity) break;
          actors.push(p);
          dress(p,actors.length-1);
        }
      }
      // more standing than the level asks for (fresh ones came while others were knocked out, and they've got
      // up): the furthest stand down once they're out of sight, so a chase stays a chase, not a siege
      if (wanted.level > 0 && police.length > wantedPolice) {
        const far = police
          .map((a) => ({ a, d: Math.hypot(pedestrianPose(a, graph).x - player.x, pedestrianPose(a, graph).z - player.z) }))
          .sort((p, q) => q.d - p.d)
          .slice(0, police.length - wantedPolice)
          .filter((e) => e.d > POLICE_SIGHT)
          .map((e) => e.a);
        if (far.length) {
          for (let i = actors.length - 1; i >= 0; i--) if (far.includes(actors[i])) actors.splice(i, 1);
          actors.forEach((a, i) => a.police && dress(a, i));
        }
      }
      let rank = 0;
      for (let i=0;i<actors.length;i++) {
        const a=actors[i];
        if (!a.police || a.post || a.down) continue;
        const service = ++rank > 4 && wanted.level >= 4 ? "army" : undefined;
        if (a.service!==service) {
          a.service=service;
          dress(a,i);
        }
      }
      const allPolice = actors.filter((a) => a.police && !a.post);
      if (wanted.level === 0 && allPolice.length > 0) {
        const stillNear = allPolice.some((a) => {
          const at = pedestrianPose(a, graph);
          return Math.hypot(at.x - player.x, at.z - player.z) < 100;
        });
        if (!stillNear) {
          for (let i = actors.length - 1; i >= 0; i--) if (actors[i].police && !actors[i].post) actors.splice(i, 1);
        }
      }

      const before = player.health;
      let shotAt = false;
      stepBehaviour(actors, graph, player, dt, now, clear, airborne ? () => false : canSee, (e: CombatEvent) => {
        if (e.kind === "shot") {
          if (e.hit) shotAt = true;
          const y0 = groundHeight(e.x, e.z) + 1.4;
          const y1 = groundHeight(e.toX, e.toZ) + 1.2;
          opts.sound?.("pistol", { x: e.x, y: y0, z: e.z });
          tracer(e.x, y0, e.z, e.toX + (e.hit ? 0 : 1.5), y1, e.toZ, now);
        }
      });
      if (player.health < before) {
        player.health = Math.max(0, before - (before - player.health) * mods.resist);
        lastHurt = now;
        lastCause = shotAt ? "Shot by the police" : "Beaten up";
      }

      const seen = !airborne && actors.some((a) => {
        if (!a.police || a.down) return false;
        const at = pedestrianPose(a, graph);
        return Math.hypot(at.x - player.x, at.z - player.z) <= POLICE_SIGHT && canSee(at.x, at.z, player.x, player.z);
      });
      const tracked = support.update(player.wantedLevel, me, airborne, seen, now, dt, clear, canSee, (from, amount) => {
        tracer(from.x,from.y,from.z,me.x,me.y+1,me.z,now);
        opts.sound?.("pistol",from);
        if (!invincible) {
          player.health=Math.max(0,player.health-amount*mods.resist);
          lastHurt=now;
          lastCause="Military response";
        }
      });
      if (!invincible && player.health < before) opts.blood?.(me.x, me.y + 1, me.z);
      stepWanted(wanted, dt, seen || !!tracked);
      stepHavoc(havoc, dt);

      if (now - lastHurt > REGEN_AFTER) player.health = Math.min(100, player.health + REGEN * mods.regen * dt);

      if (invincible) player.health = 100; // (shots and blows in the step above don't go through hurt)
      if (player.health <= 0 && !dying) {
        const cause = lastCause;
        const comeRound = () => {
          dying = false;
          player.health = 100;
          wanted.level = 0;
          havoc.done = 0;
          wanted.unseen = 0;
          for (let i = actors.length - 1; i >= 0; i--) if (actors[i].police && !actors[i].post) actors.splice(i, 1);
          const wake = opts.respawnAt();
          controls.respawn(wake.x, wake.z);
          opts.message(opts.wasted ? `Woke up at ${wake.name}` : `WASTED: ${cause} · woke up at ${wake.name}`);
          lastCause = "Hurt";
        };
        if (opts.wasted) {
          dying = true;
          player.health = 0;
          opts.wasted(cause, comeRound);
        } else comeRound();
      }
      if (dying) player.health = 0;

      for (let i = tracers.length - 1; i >= 0; i--) {
        if (now >= tracers[i].until) {
          scene.remove(tracers[i].line);
          tracers[i].line.geometry.dispose();
          tracers.splice(i, 1);
        }
      }
    },
  };
}
