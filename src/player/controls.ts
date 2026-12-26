import { KEY_ORBIT, KEY_ORBIT_TILT, KEY_TILT, KEY_TURN, MOUSE_LOOK } from "../input/gamepad";
import * as THREE from "three";
import type { FlightInput } from "../air/flight";
import { EYE_CLEARANCE, flyInput, keepAboveGround, stepFly } from "../camera/flyCamera";
import { CAR_RADIUS, CHASE_DISTANCE, type Car, type Surface, newCar, stepCar } from "./car";
import { type Wall, clearToWalls } from "../world/fitout";
import { keepInRoom } from "../world/interiors";
import { type Probe, holdClear } from "../camera/clearView";
import { type OnFoot, STEP_OUT, createOnFoot, thrownFrom } from "./onFoot";
import { coast, driveStep } from "./drive";
import { SHOULDER_REST, createDriveView, createFlightView, createWalkView, driveTilt, driveTrail, walkTrail } from "../camera/followView";
import { createWalkZoom, vehicleZoom } from "../camera/zoom";
import { CHASE_LIFT, CAMERA_CLEARANCE, FOLLOW_DISTANCE, INDOOR_DISTANCE, INDOOR_HEIGHT, REACH, RIDE_DISTANCE, RIDE_LIFT, SHOULDER, type Walker, chaseCamera, followCamera, HOP_CLEAR, SWIM_PACE, WALKER_RADIUS } from "./walker";

export type Mode = "fly" | "walk" | "drive" | "pilot";
export type ControlState = {
  mode: Exclude<Mode, "pilot">;
  camera: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  walker: { x: number; y: number; z: number };
  car?: { x: number; z: number; heading: number; speed: number; damage?: number; fuel?: number };
};

const LOOK_SENSITIVITY = MOUSE_LOOK; // radians per pixel (shared with the native desktops)
const MAX_PITCH = Math.PI / 2 - 0.01;
// KEY_TURN and KEY_TILT (the arrow keys' turning and looking up and down) are shared: src/input/gamepad.ts
const MPH = 2.23694; // metres per second to miles per hour

/**
 * Keyboard and mouse control of the view.
 *
 * Click captures the pointer and the mouse looks around. In fly mode W/S/A/D
 * move (only while held), Space goes up, Shift down and C is fast. In walk mode W/S/A/D walk,
 * Shift runs and Space jumps, and the camera follows behind the figure. F
 * switches mode: walking starts on the ground beneath the camera, flying
 * starts from where the follow camera is. V brings the car to you, and E gets
 * in when you are beside it and out again; driving, W/S accelerate and
 * brake/reverse, A/D steer and Space is the handbrake.
 */
/** The `key` of the keyboard events the web game's pad sends for its buttons (main.ts): told from real keys. */
export const PAD_KEY = "pad";

export function attachControls(
  camera: THREE.PerspectiveCamera,
  dom: HTMLElement,
  figure: THREE.Object3D,
  carMesh: THREE.Object3D,
  start: { yaw: number; pitch: number },
  /** The floor at (x, z); for someone at height `y`, a bridge's deck over a way passing under it if they're up on it. */
  floorAt: (x: number, z: number, y?: number) => number,
  /** Where a body of `radius` asked to be at (x, z) can actually be, given what is solid. */
  /** Where a body of `radius` may stand near (x, z); `probe` only asks (walls and traffic: a parking spot,
   * a place to put you), moving nothing on and judging no boundary. */
  solidAt: (x: number, z: number, radius: number, probe?: boolean | "buildings" | "hop", feet?: number) => { x: number; z: number },
  /** What the car's wheels are on at (x, z). */
  surfaceAt: (x: number, z: number) => Surface,
  /** The top of a wall or building you stand on at (x, z) with your feet at `feet` (else -Infinity). */
  topAt: (x: number, z: number, feet: number) => number = () => -Infinity,
): {
  update(dt: number): void;
  mode(): Mode;
  releaseKeys(): void;
  mph(): number;
  car(): Car | undefined;
  driving(): { throttle: number; handbrake: boolean };
  /** Where you are on the ground: the walker, the car, or under the flying camera. */
  player(): { x: number; y: number; z: number };
  /** Which way you face (0 north, positive turns left). */
  heading(): number;
  /** Put you on foot at (x, z), out of the car. */
  /** Put you on foot at (x, z), out of whatever you were in; `exact`, just there (carried on a train). */
  respawn(x: number, z: number, exact?: boolean): void;
  /** Riding a bus or coach (or not): the camera behind and over it, not over your shoulder. */
  setRideView(on: boolean): void;
  /**
   * Sat in a seat (riding a train): put at `at` each frame (its heading the way you face), carried, not walking
   * (the movement keys and jump do nothing; the look keys and the mouse still look round), the camera where
   * `camera` puts it from your feet, the yaw and the pitch. `undefined`: up again, on your feet.
   */
  seatAt(
    at: { x: number; y: number; z: number; heading: number } | undefined,
    camera?: (feet: THREE.Vector3, yaw: number, pitch: number) => { x: number; y: number; z: number },
  ): void;
  /** Turn to look along `yaw` and `pitch`. */
  look(yaw: number, pitch: number): void;
  /** Everything needed to put you back where you were. */
  snapshot(): ControlState;
  /** Multiply walking and running speed. */
  setPace(p: number, superJump: boolean, moonGravity: boolean): void;
  /** The free camera's speed, times (God Mode's fly speed). */
  setFlyPace(p: number): void;
  /** Where the water is, for walking (walker.ts swimFloor): the floor you stand on (or swim at), and whether you swim. */
  setSwim(fn: (x: number, z: number) => { floor: number; swimming: boolean }): void;
  /** Swimming now (out of your depth, on foot). */
  swimming(): boolean;
  /** Called first when E is pressed; returning true means it was used (a door). */
  setUse(fn: () => boolean): void;
  /** The footprint you are inside, which the camera stays within, or undefined outdoors. */
  setIndoors(points: number[] | undefined, walls?: Wall[]): void;
  /** What can be in the camera's way about here (the world's solids and the vehicles near you), for it to stop short of. */
  setCameraProbe(probe: () => Probe): void;
  /** While true the mouse does not turn the view (something else, such as the weapon wheel, has it). */
  holdLook(held: boolean): void;
  /** Analogue input from a controller: stick movement (-1 to 1) and triggers (0 to 1), added to the keys. */
  setPad(p: { x: number; y: number; throttle: number; brake: number }): void;
  /** Turn the view by (dx, dy), in the same units as mouse movement. */
  lookBy(dx: number, dy: number): void;
  /** The mouse wheel: +1 a click in, -1 out. Driving, the chase camera nearer or farther (and, nearest, into your
   * seat); flying, the view narrower or wider. */
  zoomBy(steps: number): void;
  /** Flying, how much narrower than usual the view is (1: as usual). */
  fovScale(): number;
  /** Driving, from your seat. */
  firstPerson(): boolean;
  /** Your eyes at the wheel, in the car's own frame, for the first-person view; none (a bike) for none. */
  setSeatEye(eye: THREE.Vector3 | undefined): void;
  /** Look speed and whether up is down, for mouse and controller alike. */
  setAiming(on: boolean, blend: number): void;
  setLook(sensitivity: number, invertY: boolean): void;
  restore(state: ControlState): void;
  /** Where to tell the player things (the car arriving, say). */
  setTell(fn: (text: string) => void): void;
  /** Asked first when V is pressed; returning true means something else took it (a write-off, say). */
  setSummonGuard(fn: () => boolean): void;
  /** Where a called-for car may park near (x, z): spots on the nearest road, best first. */
  setParking(fn: (x: number, z: number, reach?: number) => { x: number; z: number; heading: number }[]): void;
  /** Where there's water over the ground (the sea, a lake, the reservoir): no car is parked in it. */
  setWet(fn: (x: number, z: number) => boolean): void;
  /** Out of something moving: at `at`, thrown at `v` m/s; out of an `aircraft` high up, with a parachute on. */
  throwOut(at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, aircraft?: boolean): void;
  /** You off your feet: falling, tumbling, on the jetpack (onFoot.ts). */
  onFoot: OnFoot;
  /** Whether you're coming down under a parachute. */
  parachuting(): boolean;
  /** On your feet on the ground (not mid-jump or falling). */
  grounded(): boolean;
  /** Cut the parachute away (you fall). */
  ditchParachute(): void;
  /** Take the controls of an aircraft (no argument), or climb out at (x, z). */
  setPiloting(outAt?: { x: number; z: number }): void;
  /** The flight controls from the keys and the controller: throttle change, pitch, roll and rudder, each -1 to 1. */
  /** What you've taken does to your hands and feet (items/impairment.ts): walking and steering pass through it. */
  setImpairment(imp: { move(x: number, y: number, dt: number): [number, number]; steer(v: number, dt: number): number; reset(): void }): void;
  /** Something right by the camera (a wall it's sliding along): draw from CLOSE_NEAR. */
  tight(): boolean;
  /** Flying, which way the camera looks: along its nose, or wherever you've turned the view (followView.ts). */
  flightLook(nose: THREE.Vector3, roof: THREE.Vector3, dt: number, still: boolean): THREE.Vector3;
  flightInput(dt?: number): FlightInput & { nitro: boolean };
  /** Get behind the wheel of your car, if it's within reach (as E does). */
  enterCar(): void;
  /** Bring the car to you, as V does. */
  bringCar(): void;
  /** Leave a fresh car at (x, z), getting you out of any you're in. */
  parkCarAt(x: number, z: number, heading: number): void;
} {
  let yaw = start.yaw;
  const walkView = createWalkView(), driveView = createDriveView(), flightView = createFlightView(); // how the camera follows you (followView.ts)
  const walkBehind = walkTrail(), driveBehind = driveTrail();
  let driveWide = 1, tilt = 0; // driving: the view's widening with speed, and a hill's tilt
  let aiming = false, shoulderBlend = 0;
  let pitch = start.pitch;
  let mode: Mode = "fly";
  const onFoot = createOnFoot();
  const canopyUp = () => onFoot.chute() === "open";
  const walker: Walker = { pos: new THREE.Vector3(), vy: 0, grounded: false };
  const held = new Set<string>();
  let use: () => boolean = () => false;
  let pace = 1, superJump = false, moonGravity = false;
  let flyPace = 1;
  let indoors: number[] | undefined;
  let innerWalls: Wall[] | undefined;
  let cameraProbe: () => Probe = () => ({});
  /** The camera out from `pivot` towards where it is (`p`), as far as the first thing in the way allows, eased. */
  const clearOut = (pivot: { x: number; y: number; z: number }, p: THREE.Vector3, dt: number) => {
    const held = holdClear(pivot, p, camReach, { ...cameraProbe(), ground: floorAt }, dt);
    camReach = held.reach;
    tight = held.close;
    p.set(held.x, held.y, held.z);
  };
  let tight = false; // something right by the camera (main.ts draws from closer to)
  let lookHeld = false;
  let tell: (text: string) => void = () => {};
  let summonGuard: () => boolean = () => false;
  const flyVelocity = new THREE.Vector3();
  let swimAt: ((x: number, z: number) => { floor: number; swimming: boolean }) | undefined;
  let swimNow = false; // the free camera eases up to speed and drifts to a stop
  let pad = { x: 0, y: 0, throttle: 0, brake: 0 };
  let sensitivity = 1;
  let invert = 1;
  let car: Car | undefined;
  // the mouse wheel's zoom: driving, on the chase camera's distance (and into your seat); flying, on the view's width
  const walkZoom = createWalkZoom();
  const {car:driveZoom,free:flyZoom,bus:busZoom} = vehicleZoom();
  let seatEye: THREE.Vector3 | undefined = new THREE.Vector3(0.36, 1.2, 0.1);
  camera.rotation.order = "YXZ";
  figure.visible = false;
  carMesh.visible = false;

  const placeCar = (x: number, z: number, heading: number) => {
    // never inside a building; and where the probe says no at all (the water), the world's own answer (the
    // bank), never "nowhere" (a car at Infinity hung the game)
    let clear = solidAt(x, z, CAR_RADIUS, true);
    // nowhere there (the water): the nearest place that will do, outwards in rings, else the nearest road
    // (the movement path's answer was its last dry spot, which could be the far side of the map)
    if (!Number.isFinite(clear.x) || !Number.isFinite(clear.z)) {
      search: for (let r = 4; r <= 60; r += 4)
        for (let k = 0; k < 16; k++) {
          const a = (k * Math.PI) / 8;
          const c = solidAt(x + Math.cos(a) * r, z + Math.sin(a) * r, CAR_RADIUS, true);
          if (Number.isFinite(c.x) && Number.isFinite(c.z)) {
            clear = c;
            break search;
          }
        }
      if (!Number.isFinite(clear.x) || !Number.isFinite(clear.z)) {
        const road = parking(x, z, 2000)[0];
        clear = road ? { x: road.x, z: road.z } : { x, z };
      }
    }
    car = newCar(clear.x, clear.z, heading);
    stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, floorAt);
    carMesh.visible = true;
  };
  const beside = (x: number, z: number, heading: number, right: number) => ({
    x: x + Math.cos(heading) * right,
    z: z - Math.sin(heading) * right,
  });
  /**
   * Bring the car to you: the first of several spots round (x, z) (either side,
   * ahead, behind, a little further out) that the world lets a car stand on
   * where it was put, rather than shoving it somewhere else (into a wall, out
   * of water). Falls back to the nearest if none is quite clear.
   */
  /** Bring the car to you (getting you out first if you're in one), and say where it is. */
  const bringCar = () => {
    let fresh = false;
    if (mode === "drive" && car) {
      // in a car (perhaps a wreck): out you get, and the car is brought to you
      const door = beside(car.x, car.z, car.heading, -2);
      yaw = car.heading;
      startWalking(door.x, floorAt(door.x, door.z), door.z);
      fresh = true;
    }
    const at = mode === "walk" ? walker.pos : camera.position;
    const fuel = car?.fuel;
    const where = summonCar(at.x, at.z, yaw);
    if (car && !fresh) car.fuel = fuel;
    tell(fresh ? "Out" : `Your car's ${where}.`);
  };
  let parking: (x: number, z: number, reach?: number) => { x: number; z: number; heading: number }[] = () => [];
  let wet: (x: number, z: number) => boolean = () => false;
  /**
   * Whether a car fits at (x, z) facing `heading`: its nose and tail clear of walls too (a circle at its middle
   * let the car's ends into a house front), not steeper than a bank along its length (it sat nose up against
   * a wall, or nose down in a kerb), and not on top of you (at (px, pz)).
   */
  const fits = (x: number, z: number, heading: number, px: number, pz: number) => {
    if (Math.hypot(x - px, z - pz) < 3) return false;
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    // on dry ground: its middle, nose, tail and sides (not parked half in the reservoir)
    const across = { x: Math.cos(heading) * 0.9, z: -Math.sin(heading) * 0.9 };
    if ([[0, 0], [fx * 1.9, fz * 1.9], [-fx * 1.9, -fz * 1.9], [across.x, across.z], [-across.x, -across.z]].some(([dx, dz]) => wet(x + dx, z + dz))) return false;
    const ends = [1.9, -1.9].map((d) => ({ x: x + fx * d, z: z + fz * d }));
    for (const e of ends) {
      const c = solidAt(e.x, e.z, 0.9, true);
      if (Math.hypot(c.x - e.x, c.z - e.z) > 0.25) return false;
    }
    // and level enough across it (on a bank or a kerb it sat on its side against a wall)
    const sx = Math.cos(heading) * 0.9, sz = -Math.sin(heading) * 0.9;
    return (
      Math.abs(floorAt(ends[0].x, ends[0].z) - floorAt(ends[1].x, ends[1].z)) < 1.1 &&
      Math.abs(floorAt(x + sx, z + sz) - floorAt(x - sx, z - sz)) < 0.45
    );
  };
  const summonCar = (x: number, z: number, heading: number): string => {
    // on a road: beside you on it, then further along it, facing along it
    for (const spot of parking(x, z)) {
      const clear = solidAt(spot.x, spot.z, CAR_RADIUS, true);
      if (Math.hypot(clear.x - spot.x, clear.z - spot.z) < 1.5 && fits(clear.x, clear.z, spot.heading, x, z)) {
        placeCar(clear.x, clear.z, spot.heading);
        return `${Math.round(Math.hypot(clear.x - x, clear.z - z))} m away`;
      }
    }
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    const spots = [
      beside(x, z, heading, 4), beside(x, z, heading, -4),
      { x: x + fx * 6, z: z + fz * 6 }, { x: x - fx * 6, z: z - fz * 6 },
      beside(x, z, heading, 8), beside(x, z, heading, -8),
      { x: x + fx * 10, z: z + fz * 10 }, { x: x - fx * 10, z: z - fz * 10 },
    ];
    for (const spot of spots) {
      const clear = solidAt(spot.x, spot.z, CAR_RADIUS, true);
      if (Math.hypot(clear.x - spot.x, clear.z - spot.z) < 1.5 && fits(clear.x, clear.z, heading, x, z)) {
        placeCar(clear.x, clear.z, heading);
        return `${Math.round(Math.hypot(clear.x - x, clear.z - z))} m away`;
      }
    }
    // nothing clear close by: the nearest clear ground, searching outwards in rings
    for (let r = 4; r <= 40; r += 2) {
      for (let k = 0; k < 16; k++) {
        const a = heading + (k * Math.PI) / 8;
        const sx = x - Math.sin(a) * r, sz = z - Math.cos(a) * r;
        const clear = solidAt(sx, sz, CAR_RADIUS, true);
        if (Math.hypot(clear.x - sx, clear.z - sz) < 0.5 && fits(clear.x, clear.z, heading, x, z)) {
          placeCar(clear.x, clear.z, heading);
          return `${Math.round(Math.hypot(clear.x - x, clear.z - z))} m away`;
        }
      }
    }
    // as GTA does: the nearest road, wherever it is
    const far = parking(x, z, 2000)[0];
    if (far) {
      placeCar(far.x, far.z, far.heading);
      return `on the road, ${Math.round(Math.hypot(far.x - x, far.z - z))} m away`;
    }
    placeCar(spots[0].x, spots[0].z, heading);
    return "right beside you";
  };
  let rideView = false; // (riding a bus or coach: the chase camera)
  // (riding a train: sat in your seat, carried)
  /** Sat: you, your figure and the camera where the seat is now. */
  const sitNow = () => {
    if (!seated) return;
    mode = "walk"; // (sat on the train: not flying (F) or driving off (E by your car) from your seat)
    figure.visible = true;
    walker.pos.set(seated.at.x, seated.at.y, seated.at.z);
    walker.vy = 0;
    walker.grounded = true;
    swimNow = false;
    figure.position.copy(walker.pos);
    figure.rotation.y = seated.at.heading;
    const c = seated.camera(walker.pos, yaw, pitch);
    camera.position.set(c.x, c.y, c.z);
    camera.rotation.set(pitch, yaw, 0);
  };
  let seated: { at: { x: number; y: number; z: number; heading: number }; camera: (feet: THREE.Vector3, yaw: number, pitch: number) => { x: number; y: number; z: number } } | undefined;
  let camReach = 1; // how far out the walking camera is, of its full distance (drawn in by a building behind you)
  let startView = true; // still on the view the game starts on (no save, not yet walked)
  const startWalking = (x: number, y: number, z: number, exact = false) => {
    // exactly where you're put, even in mid-air (out of flying: where the camera was; you fall from there),
    // but never inside a building (dropped into its footprint, you stood in its glimpse of a room, outdoors);
    // over one (out of flying, above its top), you come down onto it
    let out = exact ? { x, z } : solidAt(x, z, WALKER_RADIUS, true, y);
    // a terrace pushes you from one house into the next: if that didn't settle, the nearest clear ground
    const settled = (p: { x: number; z: number }) => {
      const again = solidAt(p.x, p.z, WALKER_RADIUS, true, y);
      return Math.hypot(again.x - p.x, again.z - p.z) < 0.05;
    };
    if (!exact && !settled(out))
      search: for (let r = 1; r <= 40; r += 1)
        for (let k = 0; k < 16; k++) {
          const a = (k * Math.PI) / 8;
          const p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
          if (settled(p)) {
            out = p;
            break search;
          }
        }
    x = out.x;
    z = out.z;
    walker.pos.set(x, Math.max(floorAt(x, z), y), z);
    walker.vy = 0;
    walker.grounded = false;
    onFoot.reset();
    startView = false; // walking now, however you got here: no longer on the view the game starts on
    camReach = 1; // (the camera at its full distance, not pulled in from where you last stood)
    mode = "walk";
    if (!car) {
      summonCar(x, z, yaw); // the first time you walk, the car is parked beside you
    }
  };
  const throwOut = (at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, aircraft = false) => {
    onFoot.throwOut(walker, at, v, aircraft, at.y - floorAt(at.x, at.z));
    startView = false;
    camReach = 1;
    mode = "walk";
    figure.visible = true;
  };

  const turn = (dx: number, dy: number, flip = invert) => {
    const k = LOOK_SENSITIVITY * sensitivity;
    walkView.look();
    if (mode === "drive") driveView.look(-dx * k);
    else if (mode === "pilot") flightView.look(-dx * k, -dy * k * flip);
    else yaw -= dx * k;
    pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch - dy * k * flip));
  };
  dom.addEventListener("click", () => {
    if (document.pointerLockElement !== dom) void dom.requestPointerLock();
  });
  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement !== dom || lookHeld) return;
    turn(e.movementX, e.movementY);
  });
  window.addEventListener("keydown", (e) => {
    if (mode === "pilot") {
      // at the controls of an aircraft: only E (climbing out, handled by the game) and V (the tug) go through
      if (e.code === "KeyE" && !e.repeat) use();
      if (e.code === "KeyV" && !e.repeat) summonGuard();
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      held.add(e.code);
      return;
    }
    if (e.code === "KeyF" && !e.repeat) {
      // out of flying: where the camera is, even in mid-air; but out of the view the game starts on (high over
      // the castle), down on the ground below it, not dropped from a height to your death
      if (mode === "fly") startWalking(camera.position.x, startView ? floorAt(camera.position.x, camera.position.z) : camera.position.y, camera.position.z);
      else mode = "fly";
      startView = false;
    }
    if (e.code === "KeyV" && !e.repeat && !summonGuard()) bringCar();
    if (e.code === "KeyE" && !e.repeat && use()) {
      // a door took it
    } else if (e.code === "KeyE" && !e.repeat) {
      if (mode === "walk" && car && Math.hypot(car.x - walker.pos.x, car.z - walker.pos.z) <= REACH) {
        mode = "drive";
        driveView.reset();
        pitch = -0.15;
      } else if (mode === "drive" && car) {
        const door = beside(car.x, car.z, car.heading, -2);
        yaw = car.heading;
        const v = car.speed;
        if (Math.abs(v) <= STEP_OUT) startWalking(door.x, floorAt(door.x, door.z), door.z);
        else {
          // out of it as it goes: thrown clear of the door, at its speed (it rolls on without you)
          const out = solidAt(door.x, door.z, WALKER_RADIUS, true);
          throwOut({ x: out.x, y: Math.max(car.y, floorAt(out.x, out.z, car.y)), z: out.z }, { ...thrownFrom(car.heading, v, -1), y: car.vy });
        }
      }
    }
    figure.visible = mode === "walk";
    if (e.code === "Space") e.preventDefault();
    held.add(e.code);
    if (e.key === PAD_KEY) fromPad.add(e.code);
    else fromPad.delete(e.code);
  });
  window.addEventListener("keyup", (e) => (held.delete(e.code), fromPad.delete(e.code)));
  window.addEventListener("blur", () => held.clear());

  const fromPad = new Set<string>(); // the keys held that the pad sent (its buttons, as keys: PAD_KEY)
  const keyAxis = (plus: string, minus: string) => (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);
  const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
  // keys and the controller's left stick together
  const axis = (plus: string, minus: string) =>
    clamp1(keyAxis(plus, minus) + (plus === "KeyW" ? pad.y : plus === "KeyD" ? pad.x : 0));
  const shift = () => held.has("ShiftLeft") || held.has("ShiftRight");
  // sober, the controls are your own
  let impairment: { move(x: number, y: number, dt: number): [number, number]; steer(v: number, dt: number): number; reset(): void } = {
    move: (x, y) => [x, y],
    steer: (v) => v,
    reset: () => {},
  };
  let lastMode = "";

  const driving = { throttle: 0, handbrake: false };
  return {
    mode: () => mode,
    releaseKeys() { held.clear(); fromPad.clear(); },
    player: () => {
      if (mode === "walk") return { x: walker.pos.x, y: walker.pos.y, z: walker.pos.z };
      if (mode === "drive" && car) return { x: car.x, y: car.y, z: car.z };
      const p = camera.position;
      return { x: p.x, y: floorAt(p.x, p.z), z: p.z };
    },
    heading: () => yaw,
    setFlyPace: (p: number) => {
      flyPace = p;
    },
    setPace: (p, boost, moon) => {
      superJump = boost;
      moonGravity = moon;
      pace = p;
    },
    setSwim: (fn) => {
      swimAt = fn;
    },
    swimming: () => mode === "walk" && swimNow,
    setUse: (fn: () => boolean) => {
      use = fn;
    },
    setPad: (p) => {
      pad = p;
    },
    setImpairment: (imp) => {
      impairment = imp;
    },
    lookBy: (dx, dy) => {
      if (!lookHeld) turn(dx, dy, 1); // a controller's reading has already had invert applied
    },
    zoomBy: (steps: number) => {
      if (mode === "walk" && !seated && !rideView) walkZoom.by(steps);
      else if (mode === "walk" && rideView) busZoom.by(steps);
      else if (mode === "drive") driveZoom.by(steps);
      else if (mode === "fly") flyZoom.by(steps);
    },
    fovScale: () => (mode === "fly" ? flyZoom.now() : driveWide),
    firstPerson: () => mode === "drive" && driveZoom.firstPerson(),
    setSeatEye: (eye: THREE.Vector3 | undefined) => {
      seatEye = eye;
      driveZoom.allowFirstPerson(!!eye);
    },
    setAiming: (on, blend) => { aiming = on; shoulderBlend = blend; },
    setLook: (s, inv) => {
      sensitivity = s;
      invert = inv ? -1 : 1;
    },
    setTell: (fn: (text: string) => void) => {
      tell = fn;
    },
    setParking: (fn: (x: number, z: number, reach?: number) => { x: number; z: number; heading: number }[]) => {
      parking = fn;
    },
    setWet: (fn: (x: number, z: number) => boolean) => {
      wet = fn;
    },
    setSummonGuard: (fn: () => boolean) => {
      summonGuard = fn;
    },
    bringCar: () => bringCar(),
    parkCarAt: (x: number, z: number, heading: number) => {
      if (mode === "drive" && car) {
        const door = beside(car.x, car.z, car.heading, -2);
        yaw = car.heading;
        startWalking(door.x, floorAt(door.x, door.z), door.z);
      }
      placeCar(x, z, heading);
    },
    holdLook: (h: boolean) => {
      lookHeld = h;
    },
    setCameraProbe: (probe: () => Probe) => {
      cameraProbe = probe;
    },
    setIndoors: (points: number[] | undefined, walls?: Wall[]) => {
      indoors = points;
      innerWalls = walls;
    },
    snapshot: (): ControlState => ({
      mode: mode === "pilot" ? "walk" : mode, // saved in the air, you come back on foot
      camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      yaw,
      pitch,
      walker: { x: walker.pos.x, y: walker.pos.y, z: walker.pos.z },
      ...(car ? { car: { x: car.x, z: car.z, heading: car.heading, speed: car.speed, damage: car.damage, fuel: car.fuel } } : {}),
    }),
    restore: (state: ControlState) => {
      startView = false;
      yaw = state.yaw;
      pitch = state.pitch;
      camera.position.set(state.camera.x, state.camera.y, state.camera.z);
      walker.pos.set(state.walker.x, state.walker.y, state.walker.z);
      walker.vy = 0;
      walker.grounded = false;
      if (state.car) {
        placeCar(state.car.x, state.car.z, state.car.heading);
        car!.speed = state.car.speed;
        car!.damage = state.car.damage ?? 0;
        car!.fuel = state.car.fuel;
      }
      mode = state.mode === "drive" && !car ? "walk" : state.mode;
      figure.visible = mode === "walk";
    },
    look: (y: number, p: number) => {
      yaw = y;
      pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, p));
    },
    setRideView: (on: boolean) => {
      rideView = on;
    },
    seatAt: (at, cam) => {
      seated = at ? { at, camera: cam ?? ((feet, y, pt) => followCamera(feet, y, pt, INDOOR_DISTANCE, 0)) } : undefined;
      walker.vy = 0;
      if (seated) sitNow(); // (now, not next frame: the train has moved on since this frame's update)
    },
    respawn: (x: number, z: number, exact = false) => {
      if (car) car.speed = 0;
      startWalking(x, floorAt(x, z), z, exact);
      figure.visible = true;
    },
    mph: () => (car ? Math.abs(car.speed) * MPH : 0),
    enterCar: () => {
      if (mode === "walk" && car && Math.hypot(car.x - walker.pos.x, car.z - walker.pos.z) <= REACH + 2) {
        mode = "drive";
        driveView.reset();
        pitch = -0.15;
        figure.visible = false;
      }
    },
    throwOut,
    onFoot,
    parachuting: canopyUp,
    grounded: () => walker.grounded,
    ditchParachute: () => onFoot.ditch(),
    setPiloting: (outAt?: { x: number; z: number }) => {
      if (outAt) {
        startWalking(outAt.x, floorAt(outAt.x, outAt.z), outAt.z);
        figure.visible = true;
      } else {
        mode = "pilot";
        figure.visible = false;
      }
    },
    tight: () => tight,
    flightLook: (nose, roof, dt, still) => flightView.step(nose, roof, dt, still),
    flightInput: (dt = 1 / 60) => ({
      throttle: clamp1(keyAxis("KeyW", "KeyS") + pad.throttle - pad.brake),
      pitch: clamp1(-pad.y), // back on the stick lifts the nose
      turn: keyAxis("ArrowRight", "ArrowLeft"), // the arrow keys: turning, as on foot, and the nose (down lifts it)
      tilt: keyAxis("ArrowDown", "ArrowUp"),
      roll: impairment.steer(clamp1(keyAxis("KeyD", "KeyA") + pad.x), dt),
      yaw: keyAxis("KeyZ", "KeyX"),
      nitro: shift(), // (Shift held, or L3: nitrous)
    }),
    car: () => car,
    /** How you're driving it, as of the last step (for its sound). */
    driving: () => driving,
    update(dt: number) {
      const p = camera.position;
      if (mode !== lastMode) {
        impairment.reset(); // walking, driving or flying: each starts afresh
        lastMode = mode;
      }
      if (car) {
        // (the floor under the car at its own height: on a bridge's deck it stays on it, over a lane passing under)
        const c = car;
        const carFloor = (x: number, z: number) => floorAt(x, z, c.y);
        if (mode === "drive") {
          driveStep(
            car,
            { throttle: (driving.throttle = clamp1(keyAxis("KeyW", "KeyS") + pad.throttle - pad.brake)), steer: impairment.steer(axis("KeyD", "KeyA"), dt), handbrake: (driving.handbrake = held.has("Space")), nitro: shift() },
            dt,
            carFloor,
            solidAt,
            CAR_RADIUS,
            surfaceAt,
          );
        } else {
          coast(car, dt, carFloor, solidAt, CAR_RADIUS, surfaceAt); // nobody at the wheel: it rolls on
        }
        carMesh.position.set(car.x, car.y, car.z);
        carMesh.rotation.set(car.pitch + car.dive, car.heading, -(car.roll + car.lean)); // the body on its springs
      }
      tilt = 0;
      tight = false;
      driveWide = 1;
      if (mode === "pilot") return; // the game flies the aircraft and its camera
      const inside = mode === "drive" && !!car && driveZoom.firstPerson() && !!seatEye; // (the near plane in: main.ts)
      const zoomed = driveZoom.step(dt);
      flyZoom.step(dt);
      if (mode === "drive" && car) {
        // the arrow keys swing the camera round the car and tilt it (as the mouse does; they don't steer)
        const turnX = axis("ArrowRight", "ArrowLeft"), tiltY = axis("ArrowUp", "ArrowDown");
        if (turnX || tiltY) {
          driveView.look(-turnX * KEY_ORBIT * dt);
          pitch += tiltY * KEY_ORBIT_TILT * dt;
        }
        // the camera swings after the car as it turns, and settles behind it when you leave it alone (followView.ts)
        const view = driveView.step({ heading: car.heading, speed: car.speed, slope: car.pitch }, inside ? pitch : driveTilt(pitch), dt, inside);
        pitch = view.pitch;
        yaw = view.yaw;
        tilt = view.tilt;
        driveWide = view.wide;
        const behind = driveBehind.step(car, dt); // (over the bumps)
        if (inside) {
          // from your seat: your eyes, where the car's carried them
          pitch = Math.min(0.6, Math.max(-0.9, pitch));
          carMesh.updateMatrixWorld();
          p.copy(carMesh.localToWorld(seatEye!.clone()));
        } else {
          p.copy(chaseCamera(behind, yaw, pitch + tilt, CHASE_DISTANCE * zoomed * view.back, CHASE_LIFT));
          keepAboveGround(p, floorAt(p.x, p.z), CAMERA_CLEARANCE);
          clearOut({ x: car.x, y: behind.y + 1.2, z: car.z }, p, dt); // (not through a wall, a bank or a bus behind)
        }
      } else if (mode === "fly") {
        // the arrow keys turn and tilt the view, as on foot
        const turnX = axis("ArrowRight", "ArrowLeft"), tiltY = axis("ArrowUp", "ArrowDown");
        if (turnX || tiltY) {
          yaw -= turnX * KEY_TURN * dt;
          pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch + tiltY * KEY_TILT * dt));
        }
        stepFly(
          p,
          yaw,
          pitch,
          { ...flyInput(held, pad, fromPad), pace: flyPace }, // (the stick too; the pad's buttons as they were)
          dt,
          flyVelocity,
        );
        keepAboveGround(p, floorAt(p.x, p.z), EYE_CLEARANCE);
      } else {
        // on foot, the arrow keys turn and tilt the view too (for when the mouse can't: a mouse shared
        // from another computer stops at the screen's edge)
        const turnX = axis("ArrowRight", "ArrowLeft"), tiltY = axis("ArrowUp", "ArrowDown");
        if (turnX || tiltY) {
          yaw -= turnX * KEY_TURN * dt;
          walkView.look();
          pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch + tiltY * KEY_TILT * dt));
        }
        if (seated) {
          sitNow(); // (sat in your seat: carried there, the camera from it; nothing you press moves you)
          return;
        }
        swimNow = swimAt ? swimAt(walker.pos.x, walker.pos.z).swimming : false;
        // you go where the camera looks; it only comes round behind you when you leave it alone
        const mx = axis("KeyD","KeyA"), mz = axis("KeyW","KeyS");
        if (!aiming && !rideView && !lookHeld && shift()) yaw += walkView.step(mx, mz, dt); // (running only: walking, you may be on a wall's top, going straight along it)
        const [right, forward] = impairment.move(mx, mz, dt);
        const chute = onFoot.chute();
        onFoot.step(
          walker,
          { forward, right, run: shift(), jump: held.has("Space"), swimming: swimNow, superJump, moonGravity, indoors: !!indoors, pace: pace * (swimNow ? SWIM_PACE : 1) },
          yaw,
          dt,
          // (up on a wall: the castle's wall-walk; in the water, wading or swimming)
          (x, z) => Math.max(swimAt ? swimAt(x, z).floor : floorAt(x, z, walker.pos.y), topAt(x, z, walker.pos.y)),
          (x, z, over) => solidAt(x, z, WALKER_RADIUS, over ? "hop" : undefined, walker.pos.y),
        );
        if (chute === "packed" && canopyUp()) tell("Parachute open");
        // (in the air from a jump, over a fence: fences aren't in your way)
        const hopping = !walker.grounded && walker.pos.y - floorAt(walker.pos.x, walker.pos.z) > HOP_CLEAR;
        const clear = solidAt(walker.pos.x, walker.pos.z, WALKER_RADIUS, hopping ? "hop" : undefined, walker.pos.y);
        walker.pos.x = clear.x;
        walker.pos.z = clear.z;
        figure.position.copy(walker.pos);
        figure.rotation.y = yaw;
        const walkScale = walkZoom.step(dt, !!indoors);
        // (what the camera follows: you a moment ago, over your shoulder; aiming, right with you)
        const trail = walkBehind.step(walker.pos, dt);
        const follow = new THREE.Vector3(trail.x, trail.y, trail.z).lerp(walker.pos, shoulderBlend);
        const shoulder = SHOULDER * (SHOULDER_REST + (1 - SHOULDER_REST) * shoulderBlend);
        if (indoors) {
          // close in over the shoulder, and never through the walls
          p.copy(followCamera(walker.pos, yaw, Math.max(pitch, -0.6), INDOOR_DISTANCE * walkScale, shoulderBlend * SHOULDER * 0.4));
          p.lerp(new THREE.Vector3(walker.pos.x, p.y, walker.pos.z), 1 - clearToWalls(walker.pos, p, innerWalls)); // (never in the next room)
          const held = keepInRoom(p.x, p.z, 0.15, indoors, innerWalls);
          p.x = held.x;
          p.z = held.z;
          p.y = Math.min(p.y, walker.pos.y + INDOOR_HEIGHT);
        } else {
          // (riding a bus or coach: behind and over it, as the chase camera; on foot over your shoulder)
          p.copy(rideView ? chaseCamera(walker.pos, yaw, pitch, RIDE_DISTANCE * busZoom.step(dt), RIDE_LIFT) : followCamera(follow, yaw, pitch, FOLLOW_DISTANCE * walkScale, shoulder));
          // not through what's behind you (a building, a wall or a fence higher than the line, the ground, a car):
          // out from your head as far as the first of them, 0.3 m short; in at once, eased back out; not under a
          // parachute (whatever's far below isn't behind you)
          const head = { x: walker.pos.x, y: walker.pos.y + 1.6, z: walker.pos.z };
          keepAboveGround(p, floorAt(p.x, p.z), CAMERA_CLEARANCE); // (where it wants to be: never under the ground)
          if (!canopyUp()) clearOut(head, p, dt);
          else camReach = 1;
          keepAboveGround(p, floorAt(p.x, p.z), CAMERA_CLEARANCE);
        }
      }
      camera.rotation.set(pitch + tilt, yaw, 0);
    },
  };
}
