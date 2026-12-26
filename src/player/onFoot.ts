/**
 * You, out of any vehicle: walking, and all that happens off your feet. Thrown out of a car or an aircraft you keep
 * its speed, tumble along the ground and get up; from high up you fall, open a parachute, or fly on a jetpack. The
 * same in both games: each steps this where it used to step the walker, and poses the figure from it.
 */
import { burnNitrous } from "./car";
import { fuelRules, powered } from "../game/fuel";
import { type GodState, keepNitrous } from "../game/god";
import { type BodyPose, KNEELING, LYING, POSE, STANDING, between, collapse, crouch, flail, hipsOver, hop, jetting, spread, tuck } from "./poses";
import { CHUTE_FALL, HOP_CLEAR, type WalkInput, type Walker, fallDamage, stepWalker } from "./walker";

/** m/s: getting out no faster than this, you just step out. */
export const STEP_OUT = 3;
/** Metres over the ground a packed parachute opens itself by. */
export const OPEN_BY = 130;
const HIGH = 25; // metres up: an aircraft left higher than this, you've a parachute on
const TERMINAL = 58; // m/s: as fast as you fall
const SLIDE = 7.5; // m/s² you slow by, tumbling along the ground
const ROLL_OUT = 10; // m/s: landing on your feet harder than this, you roll out of it
const TRIP = 4.5; // m/s along the ground: landing any faster, you go over
const ROLL_SIZE = 0.45; // metres: how small you roll up (so how fast you turn)

/** The harm (0 to 100) of hitting the ground at `speed` m/s along it. */
export const skidDamage = (speed: number): number => (speed <= 7 ? 0 : Math.min(100, ((speed - 7) / 40) * 100));

/** The velocity you leave something at, going `speed` m/s along `heading`: that, and a push off to its right (or left, -1). */
export const thrownFrom = (heading: number, speed: number, side = 1): { x: number; y: number; z: number } => {
  const s = Math.sin(heading), c = Math.cos(heading);
  return { x: -s * speed + c * side * 2.5, y: 0, z: -c * speed - s * side * 2.5 };
};

// the jetpack: m/s up and along (walking, running), and how hard it pushes, m/s²
const RISE = 11, SINK = 3.2, CRUISE = 14, FAST = 32, PUSH_UP = 34, PUSH_ALONG = 15;

export type OnFootInput = Omit<WalkInput, "parachute"> & { indoors?: boolean };
type V3 = { x: number; y: number; z: number };
type Solid = (x: number, z: number, hopping: boolean) => { x: number; z: number };
/** What this needs of the figure (npc/human.ts buildHumanFigure). */
export type Posable = { group: { rotation: { y: number } }; body(pose: BodyPose, much: number): void };

export function createOnFoot() {
  let vx = 0, vz = 0; // m/s you're carried at, whatever your legs do
  let state: "feet" | "tumble" | "rise" = "feet";
  let chute: "none" | "packed" | "open" = "none";
  let flying = false; // on the jetpack
  let thrown = false; // flung out, not jumped: arms and legs everywhere
  let hurtBy = 0;
  let air = 0, clock = 0; // seconds off the ground; of this state
  let turned = 0, finish: number | undefined; // radians rolled, and where the roll ends (up on your feet, or face down)
  let heading: number | undefined; // the way you're thrown
  let ahead = 0, side = 0; // how you're leaning, falling or flying
  let bent = 0; // how deep your knees took the last landing
  let grounded = true, vy = 0; // as it was left by the last step
  let jumpWas = false;
  let shown = 0; // how much of the pose is this one's, not walking's
  let held: BodyPose = [...STANDING];
  let fall: { from: BodyPose; yaw: number; elapsed: number } | undefined;
  let seconds = 0;
  const pack = { kind: "jetpack", worn: false, lit: 0, speed: 0, grounded: true, fuel: 1, unlimitedFuel: false, nitrous: 1, boosting: false };
  let power = 1, lift = 1, endlessBoost = false;

  let ejecting = false, snagged = false, shortDrop = false;
  const reset = () => {
    snagged = shortDrop = false;
    ejecting = false;
    self.limp = false;
    fall = undefined;
    held = [...STANDING];
    vx = vz = air = clock = turned = ahead = side = bent = shown = pack.lit = 0;
    state = "feet";
    chute = "none";
    flying = thrown = false;
    finish = undefined;
  };
  let quickRoll = false;
  const tumble = () => {
    quickRoll = self.fastLanding && !self.limp;
    if (state !== "tumble") turned = Math.max(0, -held[POSE.lean]);
    state = "tumble";
    clock = 0;
    finish = undefined;
    const v = Math.hypot(vx, vz);
    if (v > 0.5) heading = Math.atan2(-vx, -vz);
  };
  /** Carried along by your speed, a little at a time, stopped by what's solid. */
  const carry = (w: Walker, dt: number, solid: Solid, floorAt: (x: number, z: number) => number) => {
    const v = Math.hypot(vx, vz);
    if (v < 0.05) return void (vx = vz = 0);
    const n = Math.min(80, Math.ceil((v * dt) / 0.35));
    for (let k = 0; k < n; k++) {
      const x = w.pos.x + (vx * dt) / n, z = w.pos.z + (vz * dt) / n;
      const c = solid(x, z, !w.grounded && w.pos.y - floorAt(x, z) > HOP_CLEAR);
      const px = c.x - x, pz = c.z - z, d = Math.hypot(px, pz);
      w.pos.x = c.x;
      w.pos.z = c.z;
      if (d < 1e-3) continue;
      // into a wall: what was going into it is the blow, the rest slides on along it
      const into = -(vx * px + vz * pz) / d;
      if (into <= 0) continue;
      if (into > 5) hurtBy += fallDamage(into + 5);
      vx += (px / d) * into * 1.15;
      vz += (pz / d) * into * 1.15;
    }
  };

  const self = {
    pack,
    vehicleRules(god: GodState) {
      fuelRules(pack, god);
      // Match the selected travel speed while keeping altitude adjustments controllable.
      power = god.on ? god.carPower : 1;
      lift = Math.sqrt(power);
      endlessBoost = god.on && god.infiniteNitrous;
      keepNitrous(god, pack);
    },
    /** Done for: down, and staying down. */
    limp: false,
    fastLanding: false,
    reset,
    chute: () => chute,
    /** On the jetpack, off the ground. */
    flying: () => flying,
    /** Tumbling, or getting up from it: you can't walk, or do anything else. */
    busy: () => state !== "feet",
    /** Falling freely, some way up. */
    falling: () => !flying && chute !== "open" && air > 0.9,
    /** The harm (0 to 100) you've come to since last asked. */
    harm(): number {
      const h = hurtBy;
      hurtBy = 0;
      return h;
    },
    /** Out at `at`, thrown at `v` m/s; `aircraft`: with a parachute on, if there's height enough to want one. */
    throwOut(w: Walker, at: V3, v: V3, aircraft = false, up = at.y) {
      reset();
      w.pos.x = at.x;
      w.pos.y = at.y + 0.4;
      w.pos.z = at.z;
      w.vy = v.y + 2;
      w.grounded = false;
      w.landed = 0;
      vx = v.x;
      vz = v.z;
      thrown = true;
      heading = Math.hypot(vx, vz) > 0.5 ? Math.atan2(-vx, -vz) : undefined;
      chute = aircraft && up > HIGH ? "packed" : "none";
    },
    /** The seat clears the canopy before the automatic chute opens at the apex. */
    ejecting: () => ejecting,
    eject() {
      pack.worn = false;
      chute = "packed";
      ejecting = true;
    },
    /** The jetpack on, or off again (and you fall); whether it's on. */
    wear(): boolean {
      pack.boosting = false;
      if (pack.worn && flying) chute = "packed";
      flying = false;
      return (pack.worn = !pack.worn);
    },
    snag() {
      if (chute !== "open" || snagged) return false;
      snagged = true;
      vx = vz = 0;
      return true;
    },
    /** Cut the parachute away: you fall. */
    ditch() {
      shortDrop = snagged;
      snagged = false;
      chute = "none";
      air = 1;
    },
    step(w: Walker, input: OnFootInput, yaw: number, dt: number, floorAt: (x: number, z: number) => number, solid: Solid) {
      if (!(dt > 0)) return;
      if (snagged) { w.vy = 0; return; }
      seconds += dt;
      clock += dt;
      const down = state !== "feet";
      const jump = !down && input.jump, pressed = jump && !jumpWas;
      jumpWas = input.jump;
      const f = down ? 0 : input.forward, r = down ? 0 : input.right;
      const high = w.pos.y - floorAt(w.pos.x, w.pos.z);
      const canFly = pack.worn && !input.indoors && !input.swimming && !down && chute !== "open";
      const thrust = canFly && (flying || jump);
      const load = jump || input.run ? 1 : 0.4 + 0.3 * Math.min(1, Math.hypot(f, r));
      const running = thrust && powered(pack, load, dt, 8);
      if (flying && thrust && !running) chute = "packed";
      flying = running;
      const boost = burnNitrous(pack, flying && input.run && (jump || !!f || !!r), dt);
      if (endlessBoost) pack.nitrous = 1;
      const fast = boost > 1;
      const wasUp = !w.grounded;
      const lean = 1 - Math.exp(-5 * dt);

      if (flying) {
        // pushed the way you ask, drifting on when you let go; jump lifts, or you sink
        const c = Math.cos(yaw), s = Math.sin(yaw), top = (fast ? FAST : CRUISE) * power * Math.min(1, Math.hypot(f, r));
        const l = Math.hypot(f, r) || 1;
        const tx = ((-s * f + c * r) / l) * top, tz = ((-c * f - s * r) / l) * top;
        const dx = tx - vx, dz = tz - vz, d = Math.hypot(dx, dz);
        // Bleed off excess speed promptly when releasing boost or turning down vehicle power.
        const braking = vx * vx + vz * vz > top * top;
        const acceleration = PUSH_ALONG * power * (fast ? 1.5 : 1);
        const a = Math.min(d, (braking ? Math.max(acceleration, d * 4) : acceleration) * dt);
        if (d > 1e-6) (vx += (dx / d) * a), (vz += (dz / d) * a);
        const want = jump ? RISE * lift * (fast ? 1.4 : 1) : -SINK;
        w.vy += Math.max(-9 * lift * dt, Math.min(PUSH_UP * lift * dt, want - w.vy));
        pack.lit += ((jump ? 1 : 0.45 + 0.3 * Math.min(1, Math.hypot(f, r))) - pack.lit) * Math.min(1, 10 * dt);
        thrown = false;
        chute = chute === "packed" ? "packed" : "none";
        w.grounded = false;
        w.landed = 0;
        carry(w, dt, solid, floorAt);
        const speed = Math.hypot(vx, vz);
        ahead += ((-s * vx - c * vz) / (FAST * power) - ahead) * lean;
        side += ((c * vx - s * vz) / (FAST * power) - side) * lean;
        w.pos.y += w.vy * dt;
        const floor = floorAt(w.pos.x, w.pos.z);
        if (w.pos.y <= floor) {
          w.pos.y = floor;
          w.landed = Math.max(0, -w.vy);
          w.vy = 0;
          w.grounded = true;
          flying = false;
          if (speed > 9) (hurtBy += skidDamage(speed)), tumble();
          else vx = vz = 0;
        }
      } else {
        pack.lit = Math.max(0, pack.lit - 4 * dt);
        if (ejecting && w.vy <= 0) {
          ejecting = false;
          if (chute === "packed") chute = "open";
        }
        if (!ejecting && chute === "packed" && (!pack.worn || (!pack.unlimitedFuel && pack.fuel <= 0)) && wasUp && (pressed || (w.vy < -12 && high < OPEN_BY))) chute = "open";
        const open = chute === "open", free = wasUp && !open && air > 1.2;
        carry(w, dt, solid, floorAt);
        stepWalker(w, { ...input, forward: f, right: r, jump: jump && !free, parachute: open, pace: (input.pace ?? 1) * (free ? 2.6 : 1) }, yaw, dt, floorAt);
        // (the air holds you to so many metres a second, down and along)
        w.vy = Math.max(w.vy, open ? -CHUTE_FALL : -TERMINAL);
        const keep = Math.exp(-(open ? 1.1 : w.grounded ? 0 : 0.12) * dt);
        vx *= keep;
        vz *= keep;
        // (falling, you come round to face the way you look)
        heading ??= yaw;
        if (free) heading += Math.atan2(Math.sin(yaw - heading), Math.cos(yaw - heading)) * (1 - Math.exp(-2.5 * dt));
        ahead += ((free ? f : 0) - ahead) * lean;
        side += ((free ? r : 0) - side) * lean;
      }

      // down on the ground, from however high
      const hard = w.landed ?? 0;
      const v = Math.hypot(vx, vz);
      if (wasUp && w.grounded && !flying) {
        if (input.swimming) vx = vz = 0;
        else if (chute === "open") (vx = vz = 0), (bent = 0.5);
        else if (state === "feet") {
          hurtBy += shortDrop && hard < 17 ? 2 : fallDamage(hard) + skidDamage(v);
          if (v > TRIP || hard > ROLL_OUT) {
            // (down hard and not going anywhere: rolled forwards out of it)
            if (v < 4) (vx = -Math.sin(yaw) * 4), (vz = -Math.cos(yaw) * 4);
            tumble();
          } else bent = Math.min(1, hard / 11);
        }
        shortDrop = false;
        chute = "none";
        thrown = false;
      }
      air = w.grounded ? 0 : air + dt;
      bent = w.grounded ? Math.max(0, bent - 2.6 * dt) : bent;

      if (state === "tumble") {
        const slow = w.grounded ? Math.min(v, (input.swimming ? 30 : SLIDE) * dt) : 0;
        if (v > 1e-6) (vx -= (vx / v) * slow), (vz -= (vz / v) * slow);
        // rolling as fast as the ground goes by, until you're slow enough to end it: a quick roll up onto your feet,
        // a long one flat on your face
        // God mode rolls through the landing in 0.4 s. Pick the end early so
        // crossing one turn just before slowing down doesn't add a second roll.
        const fast = quickRoll && !self.limp;
        const rate = fast ? (2 * Math.PI) / 0.4 : Math.min(13, Math.max(7, v / ROLL_SIZE)) * (finish !== undefined ? 0.8 : 1);
        turned += rate * dt;
        if (finish === undefined && v < (fast ? 4.5 : 2.5)) {
          const flat = (!fast && clock > 0.9) || self.limp ? Math.PI / 2 : 0;
          finish = Math.ceil((turned - flat) / (2 * Math.PI)) * 2 * Math.PI + flat;
        }
        if (finish !== undefined && turned >= finish) {
          const flat = Math.sin(finish) > 0.5;
          vx = vz = 0;
          state = flat ? "rise" : "feet";
          held[POSE.lean] = flat ? -Math.PI / 2 : 0;
          bent = flat ? 0 : 1;
          clock = 0;
        }
      } else if (state === "rise") {
        if (self.limp) clock = Math.min(clock, 0.5);
        if (clock > 1.9) state = "feet";
      }
      if (state === "feet" && w.grounded && !flying) vx = vz = 0;
      pack.grounded = w.grounded;
      pack.speed = Math.hypot(vx, vz, w.vy);
      if (!flying) pack.boosting = false;
      grounded = w.grounded;
      vy = w.vy;
    },
    /** Pose the figure for it, over the walking it has just been given; true if you're off your feet. */
    pose(figure: Posable, yaw: number, dt: number): boolean {
      if (self.limp && grounded) {
        fall ??= { from: between(STANDING, held, shown), yaw: state === "feet" ? yaw : heading ?? yaw, elapsed: 0 };
        figure.group.rotation.y = fall.yaw;
        if (fall.elapsed < 1.1) {
          fall.elapsed += dt;
          held = collapse(fall.from, fall.elapsed);
        }
        shown = 1;
        figure.body(held, 1);
        return true;
      }
      fall = undefined;
      let target: BodyPose | undefined, quick = 9;
      if (state === "tumble") {
        const v = Math.hypot(vx, vz);
        target = tuck(turned, Math.min(1, Math.max(0, (v - 6) / 12)), seconds);
        quick = 16;
      } else if (state === "rise") {
        target = clock < 0.55 ? LYING : clock < 1.05 ? KNEELING : clock < 1.4 ? crouch(0.9) : crouch(0.25);
        quick = clock < 0.55 ? 14 : 8;
      } else if (flying) target = jetting(seconds, ahead, side);
      else if (chute !== "open" && !grounded && air > 0.05) {
        target = air > (thrown ? 0.9 : 1.6) && vy < -14 ? spread(seconds, ahead, side) : thrown || air > 0.75 ? flail(seconds) : hop(vy);
        quick = air > 0.75 && !thrown ? 5 : 8;
      } else if (bent > 0.02) {
        target = crouch(bent);
        quick = 18;
      }
      const much = target ? 1 : 0;
      if (!target && shown < 0.01) {
        shown = 0;
        held = [...STANDING];
        return false;
      }
      if (shown === 0 && target) held = [...STANDING];
      shown += (much - shown) * (1 - Math.exp(-14 * dt));
      if (much && shown > 0.985) shown = 1;
      held = between(held, target ?? STANDING, 1 - Math.exp(-quick * dt));
      if (state === "tumble") held[POSE.lean] = target![POSE.lean]; // (the roll itself isn't eased)
      // (on the ground, whatever's lowest of you just touching it)
      if (state !== "feet") held[POSE.hips] = hipsOver(held);
      if (state !== "feet" || thrown) figure.group.rotation.y = heading ?? yaw;
      figure.body(held, shown);
      return state !== "feet" || !grounded;
    },
  };
  return self;
}
export type OnFoot = ReturnType<typeof createOnFoot>;
