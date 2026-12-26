import { gardens, gardenSolids } from "../world/gardens";
import { infillBlocks } from "./infill";
import { contactShade } from "../render/contactShade";
import { branchTracks } from "../world/branchTracks";
import { SHOULDER_REST, createDriveView, createFlightView, driveTilt, createWalkView, driveTrail, walkTrail } from "../camera/followView";
import { createWalkZoom, vehicleZoom } from "../camera/zoom";
import { createLocomotion } from "../npc/locomotion";
import { garageMenu, readGarage } from "../player/garage";
import { weatherLayer, appearanceFrom, characterMenu, type Appearance } from "../npc/appearance";
import { driverDetail, dressForWeather } from "../npc/avatar";
/**
 * The game's rules for the Switch port, which runs this bundle in QuickJS and does only the drawing,
 * the input and the file loading in C++. Everything here is the web game's own code (the walker, the
 * follow camera, the place names, the language, the look), so the two versions can't drift apart.
 * Plain numbers and objects in and out: nothing here touches the DOM or draws.
 */
import { type HearState, createHearing, packVoices } from "../audio/hear";
import { boatControl, triggersFight } from "../boats/boatInput";
import { CHASE_LIFT, CAMERA_CLEARANCE, FOLLOW_DISTANCE, INDOOR_DISTANCE, INDOOR_HEIGHT, REACH, RIDE_DISTANCE, RIDE_LIFT, SHOULDER, HOP_CLEAR, WALKER_RADIUS, chaseCamera, followCamera, lookDirection, SWIM_PACE, swimFloor, type Walker } from "../player/walker";
import { cutBox } from "../world/groundCut";
import { type Carried, approach, carried as carriedFor, carry, leaving } from "../region/travel";
import { type ObstacleIndex, type Spans, type TopIndex, buildObstacleIndex, addToIndex, addTops, buildTopIndex, insideAny, removeFromIndex, removeTops, moveBody, resolve, airContact, topUnder } from "../world/obstacles";
import { batches, finish, type Job } from "./slices";
import { type Decks, deckFloor, decksFromJson, decksJob } from "../world/bridges";
import { districtAt, parsePlaces, type Places } from "../world/districts";
import { LANG_KEY, lang, t, useLang, type Lang } from "../ui/lang";
import { labelRoads } from "../ui/roadLabels";
import { CROSSING, cloudsAt, crossingAt } from "../region/crossing";
import { fuelRules, fuelText, refuel } from "../game/fuel";
import { streetCrowd } from "../npc/streetCrowd";
import { meadow } from "../world/meadow";
import { woodlandWildlife } from "../world/wildlife";
import { instruments } from "../air/instruments";
import { roadside } from "../world/roadside";
import { streetDamage, fragile } from "../world/breakables";
import { placeClutter, type Placed } from "../world/clutter";
import { LAMPLIGHT_GLSL, createLampPools } from "../world/lampPools";
import { createFloodlights } from "../world/floodlights";
import { arrived, distanceText, routePoints, strayed, toggleWaypoint, wayDue } from "../ui/waypoint";
import { routeJob } from "../npc/busroute";
import { BOATS, stepAshore } from "../boats/boat";
import { createBoats, type Boats } from "../boats/boatSystem";
import { wastedWord } from "../ui/wasted";
import * as look from "./look";
import { clockText, holdWeather, lightingAt, newWeather, stepClock, stepWeather, sunAt, type Clock } from "../world/sky";
import { dateText, moonPhase, today } from "../world/calendar";
import { DEFAULT_SETTINGS, KEY_ORBIT, KEY_ORBIT_TILT, KEY_TILT, KEY_TURN, MOUSE_LOOK, SETTINGS_KEY, padX, parseSettings, type Settings } from "../input/gamepad";
import { addOptions, createMenuModel } from "../ui/menuModel";
import { adaptiveScale } from "../ui/adaptiveScale";
import { DEFAULT_NATIVE_VIDEO, NATIVE_VIDEO_KEY, type NativeEngine, type NativeVideo, nativeVideoFailed, parseNativeVideo } from "../ui/nativeVideo";
import { alignSpans } from "../world/spanGrade";
import { suspensionBridge } from "../world/suspensionBridge";
import * as THREE from "three";
import type { Road } from "../world/roads";
import { PEDESTRIANS, PEDESTRIAN_RANGE, type Pedestrian, type PedestrianPose, createWalkNetwork, pedestrianPose, pedestrianPoseInto, rehomeJob, spawnPedestrians, stepPedestrians } from "../npc/pedestrians";
import { createCrowd } from "../npc/human";
import { chooseDealers, dealerCorners } from "../items/dealers";
import { CHARACTERS, makeCharacter, steerCharacter } from "../region/characters";
import { type Join, joinedSave } from "../region/joins";
import { type Sector, SectorSet, sectorKey } from "../world/sectors";
import { type Squares, squaresOf, type At, joinedWorld, moveFootprints, moveSector } from "../world/joined";
import type { Character } from "../region/api";
import { STEAL_REACH, TRAFFIC_RADIUS, createTraffic } from "../npc/trafficSystem";
import { ramTraffic } from "../npc/traffic";
import { CAR_LENGTH, besideCar, carBeside, createTrainService } from "../world/trainService";
import { createDryKeeper } from "../world/keepDry";
import { type Box, type Probe, CAMERA_NEAR, CAR_BOX, COACH_BOX, TRAIN_BOX, CLOSE_NEAR, holdClear, insideYou } from "../camera/clearView";
import { PLAYER_SEAT, RIDING_NEAR, carPose, ridingCamera, seatInWorld, seatsIn } from "../world/carriage";
import { createPassengers } from "../world/passengers";
import { avoidPedestrians } from "../npc/pedestrians";
import { zoneTest } from "../world/reservoir";
import { type ReservoirGate, swingGate } from "../world/reservoirGate";
import { regionZone } from "../region/zones";
import { type Water, type WaterIndex, indexWater, parseWater, waterSurface } from "../world/water";
import { PUBLIC_WAYS, RESERVOIR_WATER } from "../world/publicLand";
import { floorLevel } from "../world/storeys";
import { windowDamage } from "../world/impacts";
import { MAX_POLICE, createCombat } from "../combat/session";
import { MAX_LEVEL as MAX_WANTED } from "../combat/wanted";
import type { Actor } from "../npc/behaviour";
import { STARTING_CASH } from "../items/cash";
import { nearbyStreet, nearestOf, wakeHospitals } from "../game/wakeUp";
import { PACKET_COLOURS, createLoot } from "../game/loot";
import { SLOTS, WEAPONS, wheelPick } from "../combat/weapons";
import { mapMarkers } from "../ui/mapMarkers";
import { EYE_CLEARANCE, keepAboveGround, stepFly } from "../camera/flyCamera";
import { besidePlane, buildCanopy, buildEjectionSeat, createAirport, planeInReach, spawnPlane, stepUnpiloted, velocityOf } from "../air/airport";
import { homeField } from "../air/homeField";
import { type Aircraft, GEAR_SAID, VTOL_SAID, chaseUp, meetObstacles, stepAircraft, toggleGear, toggleVtol } from "../air/flight";
import { type Tow, buildTugMesh, callTug, stepTow, tugAt } from "../air/tug";
import { AIRFIELD } from "../air/planes";
import { AIRCRAFT } from "../air/types";
import { alarm, damage } from "../npc/behaviour";
import { createDisasterRun } from "../world/disasters";
import { createExplosions } from "../world/explosions";
import { setWrecked } from "../world/wreck";
import { createImpairment } from "../items/impairment";
import { CAR_POUND, recover, recoveryLines } from "../game/recovery";
import { roadSpots } from "../player/parking";
import { fogModel } from "../world/fog";
import type { Airfield } from "../world/world";
import { usableAirfield } from "../world/usableAirfield";
import { DRINKS, buyDrink, drunkWobble, newDrunk, stepDrunk } from "../items/pubs";
import { CRIME } from "../combat/wanted";
import { type Mind, treeFor } from "../npc/dialogue";
import { type Building, parseBuildings, parseBuildingsJob } from "../world/buildings";
import { clearToWalls } from "../world/fitout";
import { doorDistance, doorNear, keepInRoom, stepInside, stepOutside } from "../world/interiors";
import { type Plan, floorUnder } from "../world/storeys";
import { type Occupant, type PubVisit, furnishRoom, indoorAct, pubNamesOf } from "../world/rooms";
import { type StreetTalk, buyFromDealer, endStreetTalk, nearestDealer, startStreetTalk, streetAct } from "../game/talk";
import { PRICES, dealerOffer } from "../items/dealers";
import { type Tree, choose as chooseLine } from "../npc/dialogue";
import { gameWallet, saveGames, gameMenu } from "../game/saveGames";
import { GOD_DEFAULTS, keepIntact, keepNitrous, type GodState } from "../game/god";
import { savedIn, serialiseSave, type SaveState } from "../save";
import { buildGodMode } from "../game/godMenu";
export { complete as completeCommand } from "../game/commands";
import { type SpawnKind, runCommand } from "../game/runCommand";
import { STEP_OUT, createOnFoot, thrownFrom } from "../player/onFoot";
import { buildJetpack, showJetpack } from "../items/jetpack";
import { dropCash } from "../items/cash";
import { type Effects, SUBSTANCES, type SubstanceId, effects, newHabit, step as stepHabit, substance, take } from "../items/substances";
import { type ColourFilter, cssFilter } from "./cssFilter";
import { buildWeaponMesh } from "../combat/weaponMesh";
import { parseRailway, type Railway } from "../world/railway";
import { applyKeys, digitChoice, keymapJson } from "../input/keymap";
import { BUS_FARE, SKIP_FARE, TRAIN_FARE, pay } from "../world/fares";
import { type BusStop, COACH_SPEED, boardLines, boardSpots, busesDue, createCoaches, nearestStop, placeBusStops, stopEncounter, stopsInOrder, timetableText } from "../world/busService";
import { SEATED_DROP, SWIM_LIFT, buildHumanFigure } from "../npc/human";
import { BIKE_COLOURS, BIKES_PER_KM, BIKE_POWER, BIKE_REACH, BIKE_TOP, type LeftBike, bikeColourFor, bikesByRoad, slideBike } from "../items/bikes";
import { MOTORBIKES, MOTORBIKE_COLOURS, MOTORBIKE_POWER, MOTORBIKE_SEED, MOTORBIKE_TOP, STAND_LEAN, leanInto, motorbikeColourFor, motorbikeTargets } from "../items/motorbikes";
import { buildMotorbikeMesh, turnMotorbike } from "../items/motorbikeMesh";
import { BIKE_SEAT, buildBikeMesh, crankAfter, riderTargets, turnBike, wheelAfter } from "../items/bikeMesh";
import { CAR_RADIUS, CHASE_DISTANCE, type Car, GROUND_SURFACE, ROAD_SURFACE, crashDamage, newCar, nitrousText, stepCar } from "../player/car";
import { coast, driveStep } from "../player/drive";
import { buildCarMesh, driverPlace, turnCarWheels, setCarPaint, setCarShape } from "../player/carMesh";
import { nitroFov, showNitro } from "../player/nitroFx";
import { CAR_KINDS, type CarKind, carKindFor } from "../player/carKinds";
import { type RoadIndex, buildRoadIndex, onRoad, roadIndexJob } from "../world/roadIndex";
import { PACKS, region, walkingStart } from "../region/active";

export { look };
/** The fog's GLSL (world/fog.ts): the native shader uses the very same function. */
export const RAIL_PROFILE = JSON.stringify(region().railProfile ?? []);
export const RAIL_CUTTINGS = JSON.stringify(region().railCuttings ?? []);
export { GRASS_LIGHT_GLSL } from "../render/grassLight";
import { SKIN_GLSL, skinTable, vertexCodes } from "../world/skins";
import { GLASS_GLSL, damagedPanes } from "../world/glass";
import { CLOSE_DETAIL_GLSL as patterns } from "../render/closeDetail";
import { CONTACT_GLSL } from "../render/contactShade";
/** The buildings' and streets' scans and the rooms behind their windows, for the native renderer (skins.ts, glass.ts). */
export const SURFACE_GLSL = SKIN_GLSL + GLASS_GLSL;
export const SKIN_TABLE = JSON.stringify(skinTable());
export const CLOSE_DETAIL_GLSL = patterns + CONTACT_GLSL + LAMPLIGHT_GLSL;
export { FOG_GLSL } from "../world/fog";
export { WATER_GLSL } from "../world/waterLook";
export { loadingLine } from "../ui/loading";

/** The ground under (x, z), from the C++ side (the same heights the web game uses). */
/** The floor at (x, z); for someone at height `y`, a bridge's deck over a way passing under it if they're up on it. */
export type FloorAt = (x: number, z: number, y?: number) => number;

/** Every deck stood on (the bake's decks.json: the bridges, the platforms), exactly. */
let decks: Decks | undefined;
/** Read the bake's decks.json. */
export function setDecks(json: unknown): void {
  decks = json && typeof json === "object" ? decksFromJson(json as Record<string, number[]>) : undefined;
  alignSpans(decks?.road, region().suspensionSpans);
}
/** The host's floor (a 2 m grid: too coarse for a footbridge 1.5 m wide, whose edges it let you sink through),
 * with every deck exactly where there is one. */
const onDecks = (floor: FloorAt): FloorAt => (x, z, y) => {
  const f = floor(x, z);
  const d = decks ? deckFloor(decks, x, z, y) : undefined;
  return d !== undefined && d > f ? d : f;
};

/** What the controller says this frame: the left stick to move, the right to look. */
export type PadInput = {
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  run: boolean;
  jump: boolean;
  /** The triggers, 0 to 1: ZR to go, ZL to brake or reverse. */
  throttle?: number;
  brake?: number;
  /** Y pressed this frame: get in or out of a car (or take one from the traffic). */
  use?: boolean;
  /** A, B, and the D-pad's up and down, pressed this frame (B talks; in a conversation they choose). */
  a?: boolean;
  b?: boolean;
  up?: boolean;
  down?: boolean;
  /** RB: choose what to take; X: take it (or reload, with a gun in hand). Pressed this frame. */
  rb?: boolean;
  x?: boolean;
  /** R3, pressed this frame: your car brought to the nearest road (a write-off: the garage's offer). */
  summon?: boolean;
  /** LB held: the weapon wheel is open (the right stick points; let go to take it up). */
  lb?: boolean;
  /** −, pressed this frame: fly the camera freely, or (flying) walk again from right where it is. */
  fly?: boolean;
  /** B held (A held is `jump`): flying, sink (A rises), as the web pad's. */
  sink?: boolean;
  /** The D-pad, pressed this frame: left and right go to the previous and next weapon slot. */
  left?: boolean;
  right?: boolean;
  /** The desktops' keyboard and mouse (src/input/keymap.ts): the rudder (Z, X), reload (R) and a weapon
   * slot (1 to 5) pressed this frame, and the mouse moved, in pixels since the last frame. */
  rudder?: number;
  reload?: boolean;
  /** B on a keyboard, pressed this frame: the jetpack on, or off. */
  jetpack?: boolean;
  /** H on a keyboard, pressed this frame: the horn. */
  horn?: boolean;
  /** A number key pressed this frame (1 to 9, 0 as 10): a choice on screen, else a weapon slot (1 to 5). */
  digit?: number;
  /** The mouse wheel scrolled this frame (1 up, -1 down): on-foot zoom or weapon selection. */
  scroll?: number;
  /** The arrow keys held, -1 to 1 (x right, y down): looking round at the web game's arrow-key rates. */
  keyLookX?: number;
  keyLookY?: number;
  /** The command console's key (` or /) pressed this frame: the host asks for a line, as from the menu. */
  console?: boolean;
  mouseX?: number;
  mouseY?: number;
  /** The keys and mouse buttons held and pressed this frame, as desktop actions (the native shell's). */
  keysHeld?: string[];
  keysPressed?: string[];
  /** No controller connected, on a desktop (the keyboard and mouse): the hints name the keys (E, not Y). */
  keyboard?: boolean;
};

/** A hint's controller buttons as the keys that do the same on a keyboard (gamepad.ts: Y is E, X is G...). */
const KEY_FOR: Record<string, string> = { Y: "E", X: "G", A: "Space", B: "C", RB: "T", LB: "Q" };
export const keyedHint = (hint: string, keyboard: boolean) =>
  keyboard ? hint.replace(/^(RB|LB|[XYAB])(?=[:\s])/, (b) => KEY_FOR[b] ?? b).replace(/ (RB|LB|[XYAB]) to /g, (_, b: string) => ` ${KEY_FOR[b] ?? b} to `) : hint;

export type View = {
  /** Where your feet are. */
  x: number;
  y: number;
  z: number;
  /** Which way you face (0 north, positive left) and look (positive up). */
  yaw: number;
  pitch: number;
  /** The camera: where it is and what it looks at. */
  camera: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  treeFalls?: Float32Array;
  paneHits?: Float32Array;
  beamYaw?: number;
  beamPitch?: number;
  /** The name of where you are, in the chosen language. */
  place: string;
  /** On foot, at the wheel, flying an aircraft or the free camera; how fast (mph) when driving. */
  mode: "walk" | "drive" | "pilot" | "fly";
  mph: number;
  /** In a vehicle, its nitrous tank (0 to 1; -1 on foot), and whether it's burning: the bar over the speed. */
  nitroTank: number;
  nitroOn: boolean;
  /** A panel of text over the game (the timetable), or "". */
  panel: string;
  /** Aiming with a rifle: how far the scope's dark ring has come in (0 to 1). */
  scope: number;
  /** The weapon wheel, while LB's held: each slot (its name, the weapon in it), which is pointed at, what's in hand. */
  wheel?: { slots: { label: string; weapon: string; more: string; empty: boolean }[]; hover: number; current: string };
  /** What you've taken does to the view: a roll (radians), the field of view's scale, and a colour filter. */
  roll: number;
  /** The camera's up, when it isn't the sky's (flying: the chase camera through a loop, flight.ts chaseUp). */
  up?: { x: number; y: number; z: number };
  fovScale: number;
  sceneScale?: number;
  /** The camera's near plane (m): in close while riding in a carriage, so the wall beside you is drawn. */
  near: number;
  filter: ColourFilter;
  /** How much you've had to drink, when it's anything. */
  drink: string;
  /** Someone talking to you: what they say, your choices, and which is highlighted. */
  talk?: { say: string; choices: string[]; pick: number };
  /** Under the place name while driving: the year, the car (or bicycle) and its damage, as the web game shows. */
  vehicle: string;
  /** A line for the screen: what you can do here (get in, take a car), or what just happened. */
  hint: string;
};

const LOOK_SPEED = 2.4; // radians a second at full stick
const MPH = 2.23694; // metres per second to miles per hour

// ---- Flying between regions (src/region/travel.ts), as the web game's ----
/** Past this region's edge towards a neighbour, in the air: what you carry, for the host to take (and go); "". */
let travelOut = "";
let installedRegions: Set<string> | undefined;
/** The counties joined on to this map (the world's joined.json): flown and driven into, never crossed to. */
let joins: Join[] = [];
export function setJoins(json: string): number {
  joins = JSON.parse(json) as Join[];
  return joins.length;
}
/** Whether you've left already (the edge isn't crossed again while the host goes). */
let leftForAnother = false;
/** Which way you left (1 east, -1 west): the flight between's clouds pass the other way (crossingFrame). */
let travelDir = 1;
/** What's said as you go ("Flying east to Leicestershire"): named over the flight between. */
let travelText = "";
/** Set off for region `to`: the game kept whole (it's read there), then how you arrive left for the host. False, and
 * you stay, if that region's world isn't here or the game couldn't be kept. */
function setOff(to: string, how: Omit<Carried, "from" | "to">, text: string): boolean {
  if (leftForAnother || (installedRegions && !installedRegions.has(to)) || !saveGame(true)) return false;
  leftForAnother = true; // (not saved again: you'd come back in the air past the edge)
  travelOut = carry({ from: region().id, to, ...how }, Date.now());
  travelDir = region().neighbours?.find((n) => n.region === to)?.leave.edge === "west" ? -1 : 1;
  travelText = text;
  return true;
}
/** When you were last told you can't leave (not every frame past the edge). */
let refusedAt = -Infinity;
/** Taken once by the host: how you arrive, going to another region (carry: "to" names it); "" if you're not going. */
export function travelPending(): string {
  const out = travelOut;
  travelOut = "";
  return out;
}
/** Put you on approach in the air (set by createPlayer). */
let parkAtStart = () => {};
let arriveFlying: (c: Carried) => boolean = () => false;
/** Arriving from another region (the game loaded already): what the host handed over, taken up if it's for here and
 * fresh: you at its start with your car, or in the air on approach to its airfield.
 * False if there was nothing to take up, or nowhere to arrive (you're left where you'd have been). */
export function arrive(text: string): boolean {
  const c = carriedFor(text, region().id, Date.now());
  if (!c) return false;
  if (c.kind === "walk") {
    if (!you) return false;
    you.controls.respawn(walkingStart().x,walkingStart().z);
    parkAtStart();
    delete elsewhere[c.from]; // (your car's come with you)
  } else if (!arriveFlying(c)) return false;
  return true;
}

/** A new game's car, put beside you before there were roads: parked on the road near you once the town's made
 * (as the web game's new game brings it), unless it's been moved or restored from a save. Set by createPlayer. */
let settleCar: () => void = () => {};

/** You, as the combat sees you: the controls it asks (where you are, on foot or driving, which way you
 * face, your car, putting you somewhere) and the camera it aims along. Set by createPlayer. */
let you:
  | {
      controls: { player: () => { x: number; y: number; z: number }; mode: () => string; heading: () => number; car: () => Car | undefined; respawn: (x: number, z: number) => void };
      camera: THREE.PerspectiveCamera;
      places: Places;
      say: (text: string) => void;
      attack: boolean;
      slot: number; // -1, 0 or 1: the previous or next weapon slot wanted
      pick: number; // 1 to 5: that weapon slot wanted (a keyboard's number keys), else 0
      /** Put a weapon in your hand (its id; raised to aim if a gun). */
      hold: (id: string, aim: boolean) => void;
      /** Your car, when you're not in it (for the maps). */
      car: () => { x: number; z: number } | undefined;
      /** The aircraft you're flying, if you are. */
      refuel: () => string;
      flying: () => Aircraft | undefined;
      /** God Mode: a car or bicycle beside you (aircraft not yet), and mending your car. */
      spawn: (kind: SpawnKind) => string;
      /** Wearing the jetpack. */
      jetpack: () => boolean;
      repairCar: () => void;
      /** Where you are and what you're in, as the web game saves it (indoors: on the doorstep). */
      snapshot: () => Pick<SaveState, "mode" | "camera" | "yaw" | "pitch" | "walker" | "car" | "boat" | "jetFuel" | "jetNitrous">;
      restore: (s: SaveState) => void;
      /** Into the free camera, from where the camera is. */
      fly: () => void;
      /** Turn to face `heading` (radians, 0 north, positive turning left). */
      face: (heading: number) => void;
      /** Off your feet: under a parachute, or falling. */
      airborne: () => boolean;
      /** How things stand with you, for the sounds (audio/hear.ts). */
      heard: () => Pick<HearState, "camera" | "look" | "you" | "mode" | "grounded" | "swimming" | "canopy" | "jetpack" | "carried" | "car" | "carKind" | "cycling" | "drive" | "plane" | "boat" | "boatThrottle" | "ground" | "road" | "water">;
    }
  | undefined;
/** The bicycles parked about the place (the web game's 90, in its colours), once the town's made. */
let bikes: { x: number; z: number; heading: number; mesh: THREE.Group; motor?: boolean; key?: string; home?: { x: number; z: number }; slide?: LeftBike["slide"] }[] = [];
/** The bicycles and motorbikes parked on the roads held (each road's own, by its id, as the web game's): those of
 * roads come added, those of roads gone taken away unless ridden or moved from where they were parked. */
function* placeBikes(roads: Road[], ground: (x: number, z: number) => number): Job {
  const want = new Map<string, { b: { x: number; z: number; heading: number }; motor: boolean }>();
  yield* batches(roads, 20, (some) => {
    for (const b of bikesByRoad(some, BIKES_PER_KM, 11)) want.set(b.key, { b, motor: false });
    for (const b of bikesByRoad(some, MOTORBIKES / 525, MOTORBIKE_SEED)) want.set(`m:${b.key}`, { b, motor: true });
  });
  for (let i = bikes.length - 1; i >= 0; i--) {
    const k = bikes[i];
    const parked = k.key && k.home && k.mesh.visible && k.x === k.home.x && k.z === k.home.z;
    if (parked && !want.has(k.key!)) {
      movers.remove(k.mesh);
      bikes.splice(i, 1);
    } else if (k.key) want.delete(k.key);
  }
  for (const [key, { b, motor }] of want) {
    const mesh = motor ? buildMotorbikeMesh(motorbikeColourFor(b)) : buildBikeMesh(bikeColourFor(b));
    mesh.position.set(b.x, ground(b.x, b.z), b.z);
    mesh.rotation.set(0, b.heading, motor ? STAND_LEAN : 0.25); // leaning on its stand
    movers.add(mesh);
    bikes.push({ x: b.x, z: b.z, heading: b.heading, mesh, ...(motor ? { motor: true } : {}), key, home: { x: b.x, z: b.z } });
    yield;
  }
}

/** The fighting, the police, your health: the web game's own (combat/session.ts), once the town's made. */
let combat: ReturnType<typeof createCombat> | undefined;
/** What's to be heard (audio/hear.ts, as the web game's): the host's mixer plays it (soundFrame). */
const hearing = createHearing({ max: 48 });
/** Where the police are about, for their sirens, once there's a town; and whether there's lightning this moment. */
let officers: () => { x: number; y: number; z: number }[] = () => [];
let flashing = false;
const wallet = gameWallet(STARTING_CASH, () => god);
/** What you've taken and carry, and your sanity: the web game's own (items/substances.ts). */
const habit = newHabit();
/** The buildings (for their doors and rooms) and which are pubs, once read (setBuildings). */
let buildings: Building[] = [];
let pubNames = new Map<number, string>();
/** Inside a building: which, its rooms (drawn with the movers), its floors, who's there. */
let indoors: { building: Building; room: THREE.Object3D; plan: Plan; people: Occupant[]; pub?: PubVisit } | undefined;

/** Read the buildings (the bake's buildings.json), as the web game's loader does; returns how many. */
export function setBuildings(json: unknown): number {
  buildings = parseBuildings(json);
  pubNames = pubNamesOf(buildings);
  return buildings.length;
}

/** Talking to someone in the street (the web game's own, game/talk.ts), once the town's made. */
let street: StreetTalk | undefined;
let talking: { who: number; tree: Tree; node: string; pick: number; indoor?: Occupant } | undefined;
const endTalking = () => {
  if (talking && street && !talking.indoor) endStreetTalk(street, talking.who);
  talking = undefined;
};
/** Llanbedr airfield (the bake's airfield.json) and its aircraft, once the town's made. */
let airfieldData: Airfield | undefined;
let airport: ReturnType<typeof createAirport> | undefined;
/** Named in the console's lines: the keys (no controller connected, on a desktop) or the controller's buttons. */
let consoleKeys = false;
/** Planes you've bailed out of, flying on till they come down. */
const unpiloted = new Set<Aircraft>();
/** The lakes and the reservoir (water.json), and the reservoir's private land and gate (world/reservoir.ts). */
let waterBodies: Water[] = [];
// the region's private land and its gate (the reservoir: you hold the key), as the web game runs it (region/zones.ts)
const zone = regionZone();
const inReservoir = (x: number, z: number) => zone.inside(x, z);
let gateMesh: ReservoirGate | undefined;
export function setWater(json: unknown): number {
  try {
    waterBodies = parseWater(json);
  } catch {
    waterBodies = [];
  }
  waterBoxes = indexWater(waterBodies);
  buildReservoirZone();
  return waterBodies.length;
}
/** The reservoir's private land: built once both the water and the public roads are in (either may come first). */
function buildReservoirZone() {
  const lake = waterBodies.find((w) => w.id === RESERVOIR_WATER);
  zone.setInside(lake ? zoneTest(lake.points, townRoads.filter((r) => PUBLIC_WAYS.includes(r.kind)), 6) : () => false);
}
/** Water a car can't drive into: the sea (or a surge's flood) where the ground's below it, a lake, the reservoir. */
// (water.ts waterSurface, as the web game's; a bridge's deck stands above the water, so it isn't wet)
let waterBoxes: WaterIndex = [];
const surfaceOver = (floorAt: FloorAt, x: number, z: number) => waterSurface(x, z, floorAt(x, z), look.SEA_LEVEL + floodRise, waterBoxes);
const wetAt = (floorAt: FloorAt, x: number, z: number) => surfaceOver(floorAt, x, z) !== undefined;

export function setAirfield(json: unknown): number {
  airfieldData = usableAirfield(json); // (none without a runway: the web game's rule)
  return airfieldData?.runways.length ?? 0;
}

/** Riding a train: which, and you're carried in its back car till the next stop. */
let riding: { train: number; car: number } | undefined;
/** Riding: where your car is drawn this frame, and your seat in it (set each step). */
let ridingCar: { x: number; y: number; z: number; heading: number } | undefined;
let ridingSeat: { x: number; y: number; z: number; heading: number } | undefined;
/** The passengers sat in the trains near you (made with the trains). */
let passengers: ReturnType<typeof createPassengers> | undefined;
/** The coach or bus you're riding (its index), as the web game's. */
let onBus: number | undefined;
/** The bus stops in the order the coast road passes them; minutes into the day the buses are sent out up to. */
let busRoute: BusStop[] = [];
let busesSentTo = -1;

/** How much you've had to drink (the web game's, items/pubs.ts), and ordering at a bar. */
const drunk = newDrunk();
/** Time's pace: a quarter while the weapon wheel is open (as the web game's), else 1. */
let slowTime = 1;
/** What you've taken and drunk does to your hands and feet (items/impairment.ts, the web game's). */
const impairment = createImpairment();
let impairedAt = { x: 0, z: 0 };
let ordering: { pick: number } | undefined;
/** Things to do after a while (QuickJS has no setTimeout): run from the town's step. */
const pending: { at: number; fn: () => void }[] = [];
const later = (fn: () => void, ms: number) => pending.push({ at: clockNow + ms / 1000, fn });
const mindNow = (): Mind => ({ drunk: drunkWobble(drunk), on: habit.active.filter((h) => !h.down).map((h) => h.id) });

/** God Mode: the web game's switches (game/god.ts), set from the pause menu. */
let god: GodState = { ...GOD_DEFAULTS };
const setGod = <K extends keyof GodState>(k: K) => (v: GodState[K]) => {
  god = { ...god, [k]: v };
  games.keepGod(god);
};

// Keeping things between goes: the web game's own keys and formats, in the host's storage (on the Switch,
// files on the card; the web game's is the browser's local storage)
const store = (): Storage | undefined => (globalThis as { localStorage?: Storage }).localStorage;
const keep = (key: string, value: string) => {
  try {
    store()?.setItem(key, value);
  } catch {
    /* not kept: the game goes on */
  }
};
const kept = (key: string): string | null => {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
const games = saveGames(region().id, { getItem: kept, setItem: keep });
/** Your car where you left it in the other regions (src/save.ts). */
let elsewhere: NonNullable<SaveState["elsewhere"]> = {};
const garage = readGarage();
let parked = () => false;
let selectCar: (k:CarKind)=>void = () => {};
let layer = "None";
let appearance = appearanceFrom(undefined);
let mannequin: THREE.Group | undefined;
let dressPlayer: (a: Appearance) => void = () => {};
let skyWeather: ReturnType<typeof newWeather> | undefined;
/** The natural disasters (world/disasters.ts, the web game's), and how far a surge has the sea up. */
const disasters = createDisasterRun({
  say: (text) => you?.say(t(text)),
  quakeStarts: (magnitude) => {
    const me = you?.controls.player();
    if (me && streetProps) {
      streetProps.quake(me.x, me.z, magnitude);
      hitPane.blast({ ...me, y: streetProps.ground(me.x, me.z) }, buildings, streetProps.ground, magnitude);
    }
    if (me && townPeople) alarm(townPeople.peds, townPeople.graph, me.x, me.z, 120, Math.random); // everyone runs
  },
});
let floodRise = 0;
/** A fireball, and its bang. */
const explode = (x: number, y: number, z: number, at: number) => {
  explosions.explode(x, y, z, at);
  if (streetProps) {
    streetProps.blast(x, y, z);
    hitPane.blast({ x, y, z }, buildings, streetProps.ground);
  }
  hearing.play("boom", { x, y, z });
};
const startDisaster = (kind: "surge" | "earthquake" | "gale", magnitude?: number) => disasters.start({ kind, magnitude, start: ((skyClock?.day ?? 0) * 1440 + (skyClock?.minutes ?? 0)), length: 0 });

/** Your settings and God Mode, as you left them (before the menu's made). */
export function loadSettings() {
  Object.assign(settings, parseSettings(kept(SETTINGS_KEY)));
  video = parseNativeVideo(kept(NATIVE_VIDEO_KEY));
  god = games.rules;
  return kept(LANG_KEY) === "cy" ? "cy" : "en";
}

/** Save the game, as the web game does every two seconds and on leaving. */
export function saveGame(verify = false) {
  if (leftForAnother) return; // (on your way to another region: this one's last save stands, as the web game's)
  if (!you || !combat) return;
  const weather = skyWeather ? (skyWeather.blend >= 1 ? skyWeather.kind : skyWeather.next) : undefined;
  const state = serialiseSave({ version: 1, region: region().id, elsewhere, garage, appearance, ...you.snapshot(), ...(you.jetpack() ? { jetpack: true } : {}), ...combat.snapshot(), ...(combat.isDown() ? { down: true } : {}), stash: { ...habit.stash }, sanity: habit.sanity, cash: wallet.balance(), minutes: skyClock?.minutes, day: skyClock?.day, weather });
  games.keep(state);
  if (verify) games.keepGod(god);
  return !verify || kept(games.key) === state;
}

/** Carry on where you left off, if there's a game saved (once you, the town and the sky are made): where you are, if so. */
export function loadGame(): [number, number] | null {
  hearing.reset(); // (what's changed by loading isn't something that happened)
  const game = games.current();
  if (!game || !you) return null;
  const { state: saved, here } = savedIn(joinedSave(game, region().id, joins), region().id);
  elsewhere = { ...saved.elsewhere };
  if (saved.garage) { Object.assign(garage,saved.garage); selectCar(garage.kind); }
  if (saved.appearance) dressPlayer(saved.appearance);
  // (saved in the other region: you stay where this one starts you, your car where you last left it here)
  if (here) you.restore(saved);
  else if (saved.car) {
    const { car: _car, boat: _boat, ...now } = you.snapshot();
    you.restore({ ...saved, ...now, car: saved.car });
  }
  combat?.restore(saved);
  for (const [id, n] of Object.entries(saved.stash ?? {})) habit.stash[id as SubstanceId] = n;
  if (saved.sanity !== undefined) habit.sanity = saved.sanity;
  if (saved.cash !== undefined) wallet.restore(saved.cash);
  if (skyClock && saved.minutes !== undefined) skyClock.minutes = saved.minutes;
  if (skyClock && saved.day !== undefined) skyClock.day = saved.day;
  if (skyWeather && saved.weather) skyWeather.kind = skyWeather.next = saved.weather;
  // saved while you were down: come round at a health centre, clean, as the web game's
  if (saved.down && wakePoint) {
    const w = wakePoint();
    you.controls.respawn(w.x, w.z);
    you.say(t(`Woke up at ${w.name}`));
    return [w.x, w.z];
  }
  if (!here) return null;
  // you start on your feet, on the ground (saved in the free camera, it came up flying), as the web game's
  if (saved.mode === "fly") {
    you.controls.respawn(saved.camera.x, saved.camera.z);
    return [saved.camera.x, saved.camera.z];
  }
  const at = saved.mode === "drive" && saved.car ? saved.car : saved.walker;
  return [at.x, at.z];
}
/** Where you come round (the nearest health centre, else a street nearby): set once the town's made. */
let wakePoint: (() => { x: number; z: number; name: string }) | undefined;

/** What you've taken is doing to you (pace, sway, the view's colours; the combat's modifiers). */
let high: Effects = effects(habit);
let chosenSubstance = 0; // which of what you carry RB has chosen

/** What lies about to be picked up, once the town's made. */
let loot: ReturnType<typeof createLoot> | undefined;
/** Gone down: the word and what did it, until you come round. */
let downed: { word: string; cause: string; until: number; comeRound: () => void } | undefined;
let clockNow = 0; // seconds since the start, for the combat's timings
const WASTED_FOR = 4.5; // seconds the screen stays up (the web game's slow, dark and back)

/** Indoors, the box the ground isn't drawn in (the room: a hill behind a house on a steep plot was drawn up through
 * it): "cx,cz,ux,uz,hu,hv,floor" (groundCut.ts, as the web game's); outdoors, "". */
export function groundCut(): string {
  if (!indoors) return "";
  const c = cutBox(indoors.building.points, indoors.plan.floor0);
  return [c.cx, c.cz, c.ux, c.uz, c.hu, c.hv, c.floor].join(",");
}

/** What the HUD shows: health, sanity, police, cash and what's in your hand; and the screen when you go down. */
export function hud() {
  const flight = you?.flying();
  const v = combat?.view();
  return JSON.stringify({
    hudScale: settings.hudScale,
    flight: flight ? instruments(flight) : undefined,
    health: v?.health ?? 100,
    sanity: Math.round(habit.sanity),
    wanted: v?.wanted ?? 0,
    maxWanted: MAX_WANTED,
    cash: wallet.cash,
    weapon: v ? t(v.weapon) : t("Fists"),
    word: downed?.word ?? "",
    waypoint: waypoint ? `${t("Waypoint")} ` + distanceText(Math.hypot(waypoint.x - wayYou.x, waypoint.z - wayYou.z)) : "",
    cause: downed?.cause ?? "",
  });
}

/** The people, once the town's made (for the maps). */
let streetProps: ReturnType<typeof streetDamage> | undefined;
let hitPane = windowDamage();
let townPeople: ReturnType<typeof createPeople> | undefined;
/** The people near you (the ones walked and drawn): what you walk round (all 1,400 cost 2 ms a frame). */
let nearPeople: Pedestrian[] = [];
/** The public roads (the town's), for bringing your car to the nearest one. */
let townRoads: Road[] = [];

/** The waypoint set on the big map (src/ui/waypoint.ts, as the web game's main.ts holds it), the way there by road
 * (worked out again a second apart at most, when you stray or the roads change), and where you were last. */
let waypoint: { x: number; z: number } | undefined;
let wayRoute: number[] = [];
let wayGraph: unknown;
let wayClock = 0;
let wayAt = -Infinity;
let wayYou = { x: 0, z: 0 };

/** The large map's right-click, or its Enter / G / pad X at its middle: a waypoint there, or cleared if it's there. */
/** A castle's walls, first drawn: within that box of the map (they're in the world's pack, which the host reads). */
export function castleAt(x0: number, z0: number, x1: number, z1: number) {
  castles.push({ x0, z0, x1, z1 });
  floodlights?.round({ x0, z0, x1, z1 });
}
const castles: { x0: number; z0: number; x1: number; z1: number }[] = [];
let floodlights: ReturnType<typeof createFloodlights> | undefined;
export function waypointAt(x: number, z: number, near: number) {
  waypoint = toggleWaypoint(waypoint, { x, z }, near);
  wayRoute = [];
  wayGraph = undefined;
  wayAt = -Infinity;
}

/** The flight between regions `t` seconds in (src/region/crossing.ts, as the web game's): the black over the game,
 * the scene over the black, whether it's time to go, the clouds (x, y 0 to 1, r, shade; flat) on a view `width`
 * pixels across, which way (`dir`: 1 east, -1 west; the way you left), what's said, and the scene's own time. */
export function crossingFrame(t: number, width: number, dir = travelDir): string {
  const st = crossingAt(t);
  const clouds = cloudsAt(Math.max(0, t - CROSSING.fade), dir, width).flatMap((c) => [Math.round(c.x * 10) / 10, Math.round(c.y * 1000) / 1000, Math.round(c.r), Math.round(c.shade * 100) / 100]);
  return JSON.stringify({ black: st.black, scene: st.scene, go: st.go, clouds, dir, text: travelText, since: Math.max(0, t - CROSSING.fade) });
}

/** The waypoint, for the maps: where it is (null: none) and the way there (x, z pairs). */
export function mapWay(): string {
  return JSON.stringify({ at: waypoint ? [Math.round(waypoint.x), Math.round(waypoint.z)] : null, route: wayRoute.map((v) => Math.round(v)) });
}

/** The large map's road names and numbers (src/ui/roadLabels.ts): [text, x, y, angle, shield ("", green, white)]
 * in the map's pixels (`size` across, `range` metres), each letter `letter` pixels wide. */
let labelCache: { roads: Road[]; key: string; json: string } | undefined;
export function mapRoadLabels(cx: number, cz: number, range: number, size: number, letter: number): string {
  const key = [cx, cz, range, size, letter, lang()].join("/");
  if (labelCache?.roads === townRoads && labelCache.key === key) return labelCache.json;
  const labels = labelRoads(townRoads, { centre: { x: cx, z: cz }, range, size }, lang(), (s) => [...s].length * letter);
  const json = JSON.stringify(labels.map((l) => [l.text, Math.round(l.px * 10) / 10, Math.round(l.py * 10) / 10, Math.round(l.angle * 1000) / 1000, l.shield ?? ""]));
  labelCache = { roads: townRoads, key, json };
  return json;
}

/** Each frame: cleared when you're there; the way there worked out again when it wants it. */
let wayFlown = false; // the way drawn is the straight one, flying
let waySearch: { to: { x: number; z: number }; job: ReturnType<typeof routeJob> } | undefined;
function followWaypoint(you: { x: number; z: number }, dt: number, say: (text: string) => void, flying = false) {
  wayYou = { x: you.x, z: you.z };
  wayClock += dt;
  if (!waypoint) return;
  if (arrived(waypoint, you)) {
    waypoint = undefined;
    wayRoute = [];
    say(t("Waypoint reached"));
    return;
  }
  const graph = town?.traffic.driveGraph;
  // flying: straight there, every frame (no roads in the air); on the ground by road, and at once on landing (wayDue)
  const due = wayDue({ flying, flown: wayFlown, since: wayClock - wayAt, strayed: wayClock - wayAt > 1 && strayed(wayRoute, you), roadsChanged: graph !== wayGraph });
  if (due === "straight") wayRoute = routePoints(undefined, you, waypoint);
  else if (due === "road") {
    wayAt = wayClock;
    wayGraph = graph;
    if (!graph) wayRoute = routePoints(undefined, you, waypoint);
    else if (waySearch?.to !== waypoint) waySearch = { to: waypoint, job: routeJob(graph, wayYou, waypoint) };
  }
  wayFlown = due === "straight";
  // (the way worked out a millisecond or two a frame, the last one drawn meanwhile: all at once, across a county's
  // roads, it held the game up every time you strayed from it)
  const until = Date.now() + 2;
  while (waySearch && Date.now() < until) {
    const step = waySearch.job.next();
    if (!step.done) continue;
    if (waySearch.to === waypoint && !wayFlown) wayRoute = routePoints(step.value, you, waypoint);
    waySearch = undefined;
  }
}

/** The traffic and the roads, once the town's made (for taking cars, and the car's grip on the road). */
let town: { traffic: ReturnType<typeof createTraffic>; roadIndex: RoadIndex } | undefined;
/** The town's roads given again (a sector come or gone): set once the town's made. */
let townSetRoads: (roads: Road[]) => Job = function* () {};
/** The squares held having changed: everything that uses them brought up to date, a little a frame (sectorWork). */
let refresh: Job | undefined;
/** The buses and coaches due out, their ways still being worked out. */
const outings: Job[] = [];
let ramming = false; // driving an indestructible car (God Mode): it rams the traffic (ramTraffic), the traffic isn't solid to it

/** Things that move, drawn by the port: built from the web game's own models (your figure, your car). */
const movers = new THREE.Group();
let showGardens: ReturnType<typeof gardens> | undefined;
let nearbyHouses: ReturnType<typeof infillBlocks> | undefined;
let nearbyTracks: ReturnType<typeof branchTracks> | undefined;
/** The fireballs and the smoke off the fires (world/explosions.ts, the web game's), drawn with the movers. */
const explosions = createExplosions((o) => movers.add(o), (o) => movers.remove(o));
/** The boats at their moorings (boats/boatSystem.ts, the web game's), drawn with the movers; made the first time asked. */
let boats: Boats | undefined;
const theBoats = () => (boats ??= createBoats((o) => movers.add(o)));
/** The boat you're in (its index), or -1; where you sit in it this frame. */
let boating = -1;
let jumpWas = false; // (A, or Space, held last step: the yacht's sail goes down once a press)
let boatSeat: { x: number; y: number; z: number; heading: number } | undefined;
const moverIds = new Map<THREE.Mesh, number>();
let moverNext = 0;
let moverPrune = 0; // frames since the forgotten meshes were last cleared out
/** For something still, built where it stands on the map with its own place left at the map's middle: how far off it
 * is, is from its shape's middle (measured from its place, it was left out anywhere but near the map's middle). */
function placedWhereItStands(o: THREE.Object3D) {
  const at = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  o.userData.cullAt = { x: at.x, z: at.z };
}
let cullX = NaN, cullZ = NaN; // the camera, this frame (for leaving out what's too far off)
const moverBent = new WeakMap<THREE.Mesh, number>(); // how each body's bones stood when they were last sent
const moverBaked = new Map<number, THREE.Color>(); // each mover's colour when it was first sent
/**
 * The movers this frame: shapes not seen before (sent once), then which shapes to draw where (each
 * mesh's world matrix), grouped by shape; and, for the bodies that have moved, where their bones are now.
 */
export function moversFrame(camX = NaN, camZ = NaN) {
  if (!mannequin?.visible) nearbyTracks?.(camX,camZ,video.distance);
  if (!mannequin?.visible) showGardens?.(camX,camZ,video.distance);
  if (!mannequin?.visible) nearbyHouses?.(camX,camZ);
  cullX = camX;
  cullZ = camZ;
  movers.updateMatrix();
  movers.matrixWorld.copy(movers.matrix);
  const added: (Shape & { id: number })[] = [];
  const skins: { id: number; matrices: Float32Array }[] = [];
  const by = new Map<number, number[]>();
  const tints = new Map<number, number[]>();
  const looks = new Map<number, { alpha: number; unlit: boolean }>();
  const still = new Map<number, { matrices: Float32Array<ArrayBuffer>; colours: Float32Array<ArrayBuffer> }>();
  const one = new THREE.Matrix4(), each = new THREE.Matrix4(), c = new THREE.Color();
  // (a loop, not a closure calling itself: in QuickJS such a closure holds itself, and with it this frame's
  // maps and matrices, past the call; only the full collector frees that cycle, a 160 ms stop each time)
  const stack: THREE.Object3D[] = [];
  const walk = (root: THREE.Object3D) => {
    stack.push(root);
    while (stack.length) {
      const o = stack.pop()!;
      if (!o.visible) continue;
      (o.userData.bend as (() => void) | undefined)?.(); // (a figure's bones, to how it stands)
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry?.getAttribute("position")) {
        const reshaped = (m.userData.drape as (() => boolean) | undefined)?.(); // (a skirt, shaped to how its wearer stands)
        let id = moverIds.get(m);
        if (id === undefined) {
          id = moverNext++;
          moverIds.set(m, id);
          added.push({ ...meshShape(m), id });
          const mat0 = m.material as THREE.MeshStandardMaterial;
          if (mat0?.color) moverBaked.set(id, mat0.color.clone());
        } else if (reshaped) added.push({ ...meshShape(m), id }); // (the same shape's new form)
        const bent = m.userData.bent as { matrices: Float32Array; version: number } | undefined;
        if (bent && moverBent.get(m) !== bent.version) {
          moverBent.set(m, bent.version);
          skins.push({ id, matrices: bent.matrices });
        }
        // see-through (flames, smoke): its opacity, unlit, and its colour now against the one first sent
        const mat = m.material as THREE.MeshBasicMaterial;
        looks.set(id, { alpha: mat?.transparent ? mat.opacity : 1, unlit: !!(mat as { isMeshBasicMaterial?: boolean })?.isMeshBasicMaterial });
        const list = by.get(id) ?? [];
        const cols = tints.get(id) ?? [];
        const inst = m as THREE.InstancedMesh;
        if (inst.isInstancedMesh && inst.userData.still) {
          // copies that don't move (the lamps): worked out again only when they're placed again
          const held = inst.userData.held as { version: number; count: number; matrices: Float32Array<ArrayBuffer>; colours: Float32Array<ArrayBuffer> } | undefined;
          if (!held || held.version !== inst.instanceMatrix.version || held.count !== inst.count) {
            const ms = new Float32Array(inst.count * 16);
            for (let k = 0; k < inst.count; k++) {
              inst.getMatrixAt(k, one);
              each.multiplyMatrices(m.matrixWorld, one);
              ms.set(each.elements, k * 16);
            }
            inst.userData.held = { version: inst.instanceMatrix.version, count: inst.count, matrices: ms, colours: inst.instanceColor ? new Float32Array(inst.instanceColor.array.subarray(0, inst.count * 3)) : new Float32Array(inst.count * 3).fill(1) };
          }
          still.set(id, inst.userData.held);
        } else if (inst.isInstancedMesh) {
          // each copy: the mesh's place times the copy's own, in its own colour
          for (let k = 0; k < inst.count; k++) {
            inst.getMatrixAt(k, one);
            if (one.elements[0] === 0 && one.elements[5] === 0 && one.elements[10] === 0) continue; // hidden (scaled to nothing)
            each.multiplyMatrices(m.matrixWorld, one);
            // too far off to see (the pickups are all over the map): left out
            if (Number.isFinite(cullX) && Math.hypot(each.elements[12] - cullX, each.elements[14] - cullZ) > 600) continue;
            list.push(...each.elements);
            if (inst.instanceColor) {
              inst.getColorAt(k, c);
              cols.push(c.r, c.g, c.b);
            } else cols.push(1, 1, 1);
          }
        } else {
          list.push(...m.matrixWorld.elements);
          const base = moverBaked.get(id);
          const now = mat?.color;
          if (base && now && !base.equals(now)) cols.push(base.r ? now.r / base.r : 1, base.g ? now.g / base.g : 1, base.b ? now.b / base.b : 1);
          else cols.push(1, 1, 1);
        }
        if (!still.has(id)) {
          by.set(id, list);
          tints.set(id, cols);
        }
      }
      for (let k = o.children.length - 1; k >= 0; k--) stack.push(o.children[k]); // (in the order the tree has them)
    }
  };
  // each thing on its own: left out when it's too far off to see (how far grows with its size: a bike
  // goes at 600 m, an airliner or a train at a few km), and only what's drawn has its matrices worked out
  for (const c of movers.children) {
    if (!c.visible || (mannequin?.visible && c !== mannequin)) continue;
    if (c !== mannequin && Number.isFinite(camX)) {
      let r = c.userData.cullRadius as number | undefined;
      if (r === undefined) {
        const box = new THREE.Box3().setFromObject(c, false);
        r = box.isEmpty() ? 0 : box.getSize(new THREE.Vector3()).length() / 2;
        c.userData.cullRadius = r;
      }
      const at = (c.userData.cullAt as { x: number; z: number } | undefined) ?? c.position; // (where it is, if not at its own place)
      if (Math.hypot(at.x - camX, at.z - camZ) > 600 + r * 60) continue;
    }
    c.updateMatrixWorld(true);
    walk(c);
  }
  // every few seconds, forget the meshes taken out of the scene for good (explosions, rooms left, aircraft
  // cleared away), and tell the host which shapes to free, or both sides would keep every one ever seen
  const removed: number[] = [];
  if (++moverPrune >= 300) {
    moverPrune = 0;
    for (const [mesh, id] of moverIds) {
      let o: THREE.Object3D | null = mesh;
      while (o && o !== movers) o = o.parent;
      if (o) continue;
      moverIds.delete(mesh);
      moverBaked.delete(id);
      removed.push(id);
    }
  }
  const draws = [...by].map(([id, list]) => ({ id, matrices: new Float32Array(list), colours: new Float32Array(tints.get(id) ?? []), ...looks.get(id) }));
  for (const [id, h] of still) draws.push({ id, matrices: h.matrices, colours: h.colours, ...looks.get(id) });
  return { added, removed, draws, skins };
}

/** Everything solid (the bake's solids.bin), once it's read: the walls you and everyone walk round. */
let obstacles: ObstacleIndex | undefined;
/** The buildings and the castle alone: no footpath through them. */
let buildingObstacles: ObstacleIndex | undefined;
/** Everything but the fences: what you meet in a jump, over a fence. */
let hopObstacles: ObstacleIndex | undefined;
/** The buildings and the castle with their tops: what an aircraft flies into, and what you stand on up there
 * (an older bake has none). */
let airTops: TopIndex | undefined;
/** The buildings' and the castle's blocks: each one's bottom and top (obstacles.ts: what's drawn is solid). */
let spans: Spans = new Map();
let inYou = false; // on foot, the camera drawn in to where you are: you're not drawn (camera/clearView.ts)
let camReach = 1; // how far out the third-person camera is, of its full distance (drawn in by what's behind you)
let boatReach = 1; // the same, behind your boat
let planeReach = 1; // and the plane's chase camera
let birdContact: ReturnType<typeof woodlandWildlife>["strike"] | undefined;
const clearOf = (x: number, z: number, radius: number) => (obstacles ? resolve(x, z, radius, obstacles) : { x, z });

/** Read the bake's solids.bin: a u32 count, then each footprint as a u32 length and that many f32s. */
export function setSolids(buffer: ArrayBuffer, tileSize: number): number {
  const d = decodeSolids(buffer);
  applySolids(d, tileSize);
  return d.footprints.length;
}

/** solids.bin's footprints (the bake's encodeSolids): the buildings and the castle first (`built`, with their tops
 * and bottoms), then the fences (`fenced`), then the rest. */
type Solids = { footprints: number[][]; built: number; fenced: number; tops?: number[]; bottoms: number[] };
function decodeSolids(buffer: ArrayBuffer): Solids {
  const decoder = solidSlices(buffer);
  for (;;) {
    const result = decoder.next();
    if (result.done) return result.value;
  }
}

function* solidSlices(buffer: ArrayBuffer): Generator<void, Solids> {
  const view = new DataView(buffer);
  const n = view.getUint32(0, true);
  const footprints: number[][] = [];
  let at = 4;
  for (let k = 0; k < n; k++) {
    const len = view.getUint32(at, true);
    at += 4;
    // (a view into the bytes read, not a copy: a sector's tens of thousands of footprints decoded in no time)
    const f = new Float32Array(buffer, at, len) as unknown as number[];
    at += len * 4;
    footprints.push(f);
    if ((k & 1023) === 1023) yield;
  }
  // the buildings and the castle, the first so many (a newer bake says how many, after the footprints)
  const built = at + 4 <= buffer.byteLength ? view.getUint32(at, true) : 0;
  // and the fences after them, left out while you're in the air (hopped over)
  const fenced = at + 8 <= buffer.byteLength ? view.getUint32(at + 4, true) : 0;
  // and the tops of the buildings and the castle, after that; then where the few that don't start at the
  // ground do (the castle's passages: a count, then an index and a bottom each)
  const tops = at + 8 + built * 4 <= buffer.byteLength ? Array.from({ length: built }, (_, k) => view.getFloat32(at + 8 + k * 4, true)) : undefined;
  const bottoms = new Array<number>(built).fill(-Infinity);
  let b = at + 8 + built * 4;
  if (tops && b + 4 <= buffer.byteLength) {
    const m = view.getUint32(b, true);
    b += 4;
    for (let k = 0; k < m && b + 8 <= buffer.byteLength; k++, b += 8) {
      const i = view.getUint32(b, true);
      if (i < built) bottoms[i] = view.getFloat32(b + 4, true);
    }
  }
  return { footprints, built: Math.min(built, n), fenced, tops, bottoms };
}

/** The solids indexed for walking, driving, flying and the walk network (as setSolids always made them). */
function applySolids({ footprints, built, fenced, tops, bottoms }: Solids, tileSize: number): void {
  const n = footprints.length;
  obstacles = buildObstacleIndex(footprints, tileSize);
  // (a jump's: the same cells, the fences passed over)
  hopObstacles = fenced > 0 && built + fenced <= n ? { ...obstacles, except: new Set(footprints.slice(built, built + fenced)) } : undefined;
  airTops = tops && built > 0 ? buildTopIndex(footprints.slice(0, built), tops, tileSize) : undefined;
  spans = new Map(tops ? footprints.slice(0, built).map((f, k) => [f, { bottom: bottoms[k], top: tops[k] }]) : []);
  // the walk network's: the buildings and the castle down to the ground (not its passages: paths go through)
  const grounded = footprints.slice(0, Math.min(built, n)).filter((_, k) => bottoms[k] === -Infinity);
  buildingObstacles = built > 0 && built <= n ? buildObstacleIndex(grounded, tileSize) : undefined;
}

// ---- The world held by sector (the bake's sectors/: what's near you only, as the web game holds it) ----
type HeldSector = Solids & { decks: Record<string, number[]>; roads: Road[]; buildings: unknown[] };
/** The held sectors' indices, each sector's footprints filed in them as it comes and taken out as it goes. */
type HeldIndices = { all: ObstacleIndex; fences: Set<number[]>; tops: TopIndex; grounded: ObstacleIndex; spans: Spans };
const SECTOR_BUCKET = 32; // (finer buckets than the web game's 256 m: a collision test then looks at far fewer footprints)
const heldSectors = new Map<string, HeldSector>();
let sectorSet: SectorSet | undefined;
// The host holds height grids out to the horizon. Street activity only
// needs nearby sectors. Keep distant data packed until the player approaches.
const stagedSectors = new Map<string, Generator<void, HeldSector>>();
let sectorCentre: { x: number; z: number } | undefined;
function nearSector(key: string): boolean {
  if (!sectorSet || !sectorCentre) return true;
  const [i, j] = key.split("_").map(Number);
  const { x, z } = sectorCentre, size = sectorSet.size;
  const dx = Math.max(i * size - x, 0, x - (i + 1) * size);
  const dz = Math.max(j * size - z, 0, z - (j + 1) * size);
  return dx * dx + dz * dz <= 1400 ** 2;
}
/** Whether the ground at (x, z) is in: its sector's been read (or the world has none there). */
export function groundIn(x: number, z: number): boolean {
  if (!sectorSet) return true;
  return sectorSet
    .keysAt(Math.floor(x / sectorSet.size), Math.floor(z / sectorSet.size))
    .every((key) => heldSectors.has(key) || pendingSectors.has(key) || decoding.has(key) || stagedSectors.has(key));
}
let joinedSquares: Squares | undefined;
/** A whole-map file with the joined worlds' own added (src/world/joined.ts): `others` is JSON [{x, z, text}]. */
export function joined(kind: string, text: string, others: string): string {
  const rest = JSON.parse(others) as Parameters<typeof squaresOf>[1];
  if (kind === "sectors") joinedSquares = squaresOf(text, rest); // (read first: what's asked for after goes by them)
  return joinedWorld(kind as Parameters<typeof joinedWorld>[0], text, rest, joinedSquares);
}
/** The bake's sectors.json, and how far round you to hold them (metres). */
export function setSectors(json: string, radius: number): number {
  const j = JSON.parse(json) as { size: number; list: Sector[] };
  sectorCentre = undefined;
  stagedSectors.clear();
  refresh = undefined;
  letGo.length = 0;
  sectorSet = new SectorSet(j.size, j.list, radius);
  // the held sectors' indices, empty till the first comes
  obstacles = buildObstacleIndex([], SECTOR_BUCKET);
  hopObstacles = { ...obstacles, except: new Set() }; // (a jump's: the same cells, the fences passed over)
  airTops = buildTopIndex([], [], SECTOR_BUCKET);
  buildingObstacles = buildObstacleIndex([], SECTOR_BUCKET);
  spans = new Map();
  const gardenFences = gardenSolids(region().gardens ?? []);
  addToIndex(obstacles,gardenFences);
  for (const f of gardenFences) hopObstacles.except!.add(f);
  const houses = region().infill ?? [];
  const footprints = houses.map(b=>b.points);
  addToIndex(obstacles,footprints);
  addToIndex(buildingObstacles,footprints);
  addTops(airTops,footprints,houses.map(b=>b.top));
  for (const b of houses) spans.set(b.points,{bottom:-Infinity,top:b.top});
  nearbyHouses = houses.length ? infillBlocks(movers,houses) : undefined;
  return j.list.length;
}
/** Moving to (x, z): the sectors for the host to read now, and those to let go, as JSON {fetch, drop} of keys. */
export function sectorUpdate(x: number, z: number): string {
  if (!sectorSet) return '{"fetch":[],"drop":[]}';
  const { fetch, drop } = sectorSet.update(x, z);
  sectorCentre = { x, z };
  for (const [key, decoder] of stagedSectors) {
    if (!nearSector(key)) continue;
    stagedSectors.delete(key);
    decoding.set(key, decoder);
  }
  return JSON.stringify({ fetch: fetch.map(sectorKey), drop: drop.map(sectorKey) });
}
/**
 * A sector's footprints filed in the held indices a slice at a time (step: how many; true once all are): a big
 * sector's 160,000 footprints take a second, too long for one frame. undoStep takes out those filed, as slowly.
 */
export function sectorIndexer(h: HeldSector, held: HeldIndices) {
  const { footprints: f, built, fenced, tops = [], bottoms } = h;
  let k = 0;
  // the fences (built .. built + fenced) are hopped over in a jump; the tops, the grounded and the spans are the
  // buildings' and the castle's (the first `built`)
  const parts = (a: number, b: number) => {
    const part = f.slice(a, b);
    const mine = part.slice(0, Math.max(0, Math.min(b, built) - a));
    return { part, fences: part.filter((_, i) => a + i >= built && a + i < built + fenced), mine, grounded: mine.filter((_, i) => bottoms[a + i] === -Infinity) };
  };
  return {
    step(count: number): boolean {
      const a = k, b = Math.min(f.length, k + count);
      const p = parts(a, b);
      addToIndex(held.all, p.part);
      for (const fp of p.fences) held.fences.add(fp);
      addTops(held.tops, p.mine, tops.slice(a, a + p.mine.length));
      addToIndex(held.grounded, p.grounded);
      p.mine.forEach((fp, i) => held.spans.set(fp, { bottom: bottoms[a + i], top: tops[a + i] }));
      k = b;
      return k >= f.length;
    },
    /** The last `count` of those filed taken out again; true once none are left. */
    undoStep(count: number): boolean {
      const from = Math.max(0, k - count);
      const p = parts(from, k);
      removeFromIndex(held.all, p.part);
      for (const fp of p.fences) held.fences.delete(fp);
      removeTops(held.tops, p.mine);
      removeFromIndex(held.grounded, p.grounded);
      for (const fp of p.mine) held.spans.delete(fp);
      k = from;
      return k === 0;
    },
  };
}

/** Each sector read, and how far its footprints are filed (sectorWork files them, a slice at a time). */
const sectorJobs = new Map<string, ReturnType<typeof sectorIndexer>>();
const pendingSectors = new Map<string, HeldSector>();
/** The sectors gone, their footprints still being taken out of the indices. */
const letGo: ReturnType<typeof sectorIndexer>[] = [];
const decoding = new Map<string, Generator<void, HeldSector>>();
function* sectorSlices(solids: ArrayBuffer, decksJson: string, roadsJson: string, buildingsJson: string, at?: At): Generator<void, HeldSector> {
  const geometry = yield* solidSlices(solids);
  yield;
  const decks = JSON.parse(decksJson || "{}");
  yield;
  const roads = JSON.parse(roadsJson || "[]");
  yield;
  let buildings = (JSON.parse(buildingsJson || "{}") as { buildings?: unknown[] }).buildings ?? [];
  if (at) {
    moveFootprints(geometry.footprints, at);
    yield;
    moveSector({ decks, roads, buildings }, at);
    yield;
  }
  buildings = yield* parseBuildingsJob({ buildings });
  return { ...geometry, decks, roads, buildings };
}
let sectorsReady = false;
const heldIndices = (): HeldIndices => ({ all: obstacles!, fences: hopObstacles!.except!, tops: airTops!, grounded: buildingObstacles!, spans });

/** A sector the host has read: its solids, decks, public roads and buildings (filed by sectorWork, then held). */
export function addSector(key: string, solids: ArrayBuffer, decksJson: string, roadsJson: string, buildingsJson: string, x = 0, z = 0): void {
  if (heldSectors.has(key) || pendingSectors.has(key)) dropSector(key);
  const queue = nearSector(key) ? decoding : stagedSectors;
  queue.set(key, sectorSlices(solids, decksJson, roadsJson, buildingsJson, x || z ? { x, z } : undefined));
}

/**
 * The sectors read, filed for up to `ms` milliseconds (0: all of them, now), each held once done. True when the
 * held sectors have changed and there are none left to do: time to relayerSectors.
 */
export function sectorWork(ms: number): boolean {
  const until = Date.now() + (ms > 0 ? ms : Infinity);
  // Finish one snapshot before publishing the next. Each subsystem swaps
  // its complete index, without rebuilding every system in the same frame.
  while (refresh) {
    if (refresh.next().done) refresh = undefined;
    if (ms > 0 && Date.now() >= until) return false;
  }
  while (letGo.length) {
    if (letGo[0].undoStep(ms > 0 ? 64 : 2048)) letGo.shift();
    if (ms > 0 && Date.now() >= until) return false;
  }
  for (const [key, decoder] of decoding) {
    for (;;) {
      if (Date.now() >= until) return false;
      const result = decoder.next();
      if (!result.done) continue;
      decoding.delete(key);
      pendingSectors.set(key, result.value);
      sectorJobs.set(key, sectorIndexer(result.value, heldIndices()));
      break;
    }
  }
  for (const [key, h] of pendingSectors) {
    const job = sectorJobs.get(key)!;
    let done = false;
    while (!done && Date.now() < until) done = job.step(ms > 0 ? 64 : 2048);
    if (!done) return false;
    pendingSectors.delete(key);
    heldSectors.set(key, h);
    sectorsReady = true;
  }
  const ready = sectorsReady;
  sectorsReady = false;
  return ready;
}
export function dropSector(key: string): void {
  stagedSectors.delete(key);
  decoding.delete(key);
  const filed = sectorJobs.get(key);
  if (filed) letGo.push(filed);
  sectorJobs.delete(key);
  pendingSectors.delete(key);
  if (heldSectors.delete(key)) sectorsReady = true;
}
export function mergeSectors(held: HeldSector[]): { solids: Solids; decks: Record<string, number[]>; buildings: unknown[]; roads: Road[] } {
  const built = held.flatMap((h) => h.footprints.slice(0, h.built));
  const fences = held.flatMap((h) => h.footprints.slice(h.built, h.built + h.fenced));
  const rest = held.flatMap((h) => h.footprints.slice(h.built + h.fenced));
  return {
    solids: { footprints: [...built, ...fences, ...rest], built: built.length, fenced: fences.length, tops: held.flatMap((h) => (h.tops ?? []).slice(0, h.built)), bottoms: held.flatMap((h) => h.bottoms.slice(0, h.built)) },
    ...finish(mergeScenery(held)),
  };
}

// The running game already maintains spatial indices incrementally. Avoid
// copying every footprint and roof height on each sector boundary.
function* mergeScenery(held: HeldSector[]): Job<{ decks: Record<string, number[]>; buildings: unknown[]; roads: Road[] }> {
  const decks: Record<string, number[]> = {};
  // (a loop, not push(...v): QuickJS takes at most 65,535 arguments in a call)
  for (const h of held)
    for (const [k, v] of Object.entries(h.decks)) {
      const into = (decks[k] ??= []);
      yield* batches(v, 4000, (some) => {
        for (const x of some) into.push(x);
      });
    }
  const roads = new Map<string, Road>();
  for (const h of held)
    yield* batches(h.roads, 1000, (some) => {
      for (const r of some) if (!roads.has(r.id)) roads.set(r.id, r);
    });
  return {
    decks,
    buildings: held.flatMap((h) => h.buildings),
    roads: [...roads.values()],
  };
}

/** The held sectors, merged and handed to everything that uses them (after any added or dropped). */
export function relayerSectors(tileSize: number): void {
  void tileSize; // (the solids' indices are merged a sector at a time, as they come and go: sectorWork, dropSector)
  refresh = bringUpToDate([...heldSectors.values()]);
  if (townPeople) return; // (a little a frame, by sectorWork)
  finish(refresh); // (before the first frame: there's nothing to hold up yet)
  refresh = undefined;
}
/** Each part swapped for its new whole once that's made: at no pause is one half old and half new. */
function* bringUpToDate(held: HeldSector[]): Job {
  const m = yield* mergeScenery(held);
  const next = yield* decksJob(m.decks);
  alignSpans(next.road, region().suspensionSpans);
  decks = next;
  yield;
  buildings = m.buildings as Building[]; // (read as each sector came: sectorSlices)
  pubNames = pubNamesOf(buildings);
  yield;
  if (townPeople) yield* townSetRoads(m.roads);
  else townRoads = m.roads;
}

/** How looking about feels: the pause menu's Options, the same settings as the web game's. */
export const settings: Settings = { ...DEFAULT_SETTINGS };
/** The renderer, Classic or ERYRI, and ERYRI's texture quality (nativeVideo.ts): the host reads it (nativeVideo). */
const frameBudget = adaptiveScale();
let video: NativeVideo = { ...DEFAULT_NATIVE_VIDEO };
/** The renderer the host should draw with now, as JSON: {"engine":"classic"|"eryri","textures":1|2|4}. */
export function nativeVideo(): string {
  return JSON.stringify(video);
}
/** ERYRI couldn't start (the host's reason): back on Classic, kept, and the player told. */
export function nativeEryriFailed(reason: string): void {
  const back = nativeVideoFailed(video, reason);
  video = back.video;
  keep(NATIVE_VIDEO_KEY, JSON.stringify(video));
  you?.say(t("ERYRI won't run here · using Classic"));
}
const deadzone = (v: number) => (Math.abs(v) < settings.deadzone ? 0 : (v - Math.sign(v) * settings.deadzone) / (1 - settings.deadzone));

/**
 * You: on foot (the web game's walker and follow camera) or at the wheel (its car, handling and chase
 * camera), drawn as its own figure and car through the movers. Y gets you into your car, or hauls the
 * driver out of a car in the traffic near you and takes theirs.
 */
export function createPlayer(x: number, z: number, hostFloor: FloorAt, placesJson: unknown, language: Lang = "en") {
  indoors = undefined; // (a new player starts outdoors, wherever the last was left)
  const floorAt = onDecks(hostFloor);
  showGardens = gardens(movers,region().gardens ?? [],floorAt,groundIn);
  useLang(language);
  const places: Places = parsePlaces(placesJson);
  const walker: Walker = { pos: { x, y: floorAt(x, z), z } as Walker["pos"], vy: 0, grounded: true };
  let yaw = 0;
  let pitch = -0.15;
  let mode: "walk" | "drive" | "pilot" | "fly" = "walk";
  const flyAt = new THREE.Vector3(); // the free camera, flying
  const flyVelocity = new THREE.Vector3(); // it eases up to speed and drifts to a stop
  let ownPlane: Aircraft | undefined; // the one you're in, or last climbed into
  // the airfield's tug (R3, V, in an aircraft stopped on the ground): towing you out to the end of the runway
  let tow: Tow | undefined;
  const tug = buildTugMesh();
  tug.visible = false;
  movers.add(tug);
  const onFoot = createOnFoot();
  // for the sounds: which way you're looking, how you're driving, the boat's throttle, as of the last step
  const looking = new THREE.Vector3();
  const driving = { throttle: 0, handbrake: false };
  let boatPull = 0;
  const canopyUp = () => onFoot.chute() === "open";
  const canopy = buildCanopy(), ejectionSeat = buildEjectionSeat();
  const jetpack = buildJetpack();
  let hint = "";
  let keyboardLast = false; // (no controller connected, on a desktop: the hints name the keys, not the buttons)
  let hintFor = 0;
  const prof = { move: 0, place: 0, coast: 0, walk: 0, n: 0 };
  const say = (text: string) => {
    hint = text;
    hintFor = 4;
  };
  // the figure: the web game's own, walking
  const figure = buildHumanFigure(4242, true, true);
  movers.add(figure.group);
  figure.group.add(canopy, ejectionSeat);
  figure.group.getObjectByName("torso")!.parent!.add(jetpack);
  const locomotion = createLocomotion(figure);
  let swimming = false; // out of your depth (swimFloor): the figure swims
  let glideTime = 0;
  let stroke = 0; // where its arms are in the stroke
  let heldId = "";
  let timetable: string | undefined; // the timetable, while it's up
  let rbChoseAt = -Infinity; // when RB last chose something to take
  let lastMode = "";
  const walkView = createWalkView(), driveView = createDriveView(), flightView = createFlightView(); // how the camera follows you (followView.ts)
  const walkBehind = walkTrail(), driveBehind = driveTrail();
  let driveWide = 1; // the view's widening with a car's speed
  const walkZoom = createWalkZoom();
  const zoom = vehicleZoom();
  const seatEye = new THREE.Vector3();
  let aimZoom = 1; // the field of view's scale, aiming
  let scope = 0;
  let planeRoll = 0; // the chase camera banks with the aircraft
  let planeUp: { x: number; y: number; z: number } | undefined; // its up, flying (flight.ts chaseUp)
  // the weapon wheel (LB) and aiming down the sights (LT on foot), as the web game's
  let wheelOpen = false;
  let wheelX = 0, wheelY = 0;
  let ads = 0;
  let lastCam = { x, y: walker.pos.y + 3, z }; // where the camera was last frame (flying starts there)
  let lastX = x, lastZ = z;
  // your car: parked beside you at the start, as the web game's own car
  const carMesh = buildCarMesh();
  const carBody = carMesh.getObjectByName("shell")!; // (its nitrous flames are on it)
  let nitroZoom = 1; // the view's widening, burning nitrous
  movers.add(carMesh);
  const carShade = contactShade(movers,true);
  const footShade = contactShade(movers,false);
  const driver = buildHumanFigure(4242, true, true);
  let showCabin: (enclosed:boolean)=>void;
  const preview = buildHumanFigure(4242, true, true).group;
  preview.visible = false;
  movers.add(preview);
  mannequin = preview;
  mannequin.userData.previewHead = preview.getObjectByName("head")!.parent!;
  dressPlayer = a => {
    appearance = a;
    const weather = skyWeather?.kind ?? "clear";
    layer = weatherLayer(a,weather);
    dressForWeather(a,weather,figure.group,driver.group,preview);
    showCabin = driverDetail(driver.group,appearance);
    moverPrune = 300; // release the old outfit on the next draw
  };
  dressPlayer(appearance);
  driver.sit();
  driver.group.visible = false;
  carMesh.add(driver.group);
  // the web game's own car: a kind at random, red; a car you take keeps its kind and paint
  let kind: CarKind = garage.kind = carKindFor(Math.random());
  let carYear = 1996 + Math.floor(Math.random() * 29);
  setCarShape(carMesh, CAR_KINDS[kind].scale);
  const seat = () => driver.group.position.set(...driverPlace(CAR_KINDS[kind].scale));
  seat();
  const ground = (px: number, pz: number, py?: number) => Math.max(floorAt(px, pz, py), look.SEA_LEVEL);
  // (the floor under the car at its own height: on a bridge's deck it stays on it, over a lane passing under)
  const carGround = (px: number, pz: number) => ground(px, pz, car.y);
  // wading through a storm surge's floodwater is slow going
  const wading = () => mode === "walk" && !indoors && floodRise > 0.2 && floorAt(walker.pos.x, walker.pos.z) < look.SEA_LEVEL + floodRise - 0.3;
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 30000);
  you = {
    controls: {
      player: () => walker.pos,
      mode: () => mode,
      heading: () => yaw,
      car: () => car,
      respawn: (px: number, pz: number) => {
        // out of everything, as the web game's leaveEverything: rooms, talk, the timetable, the train, the bike,
        // and an aircraft left in the air is lost (cleared away straight off; the apron is restocked as usual)
        leaveIndoors();
        endTalking();
        recovering = undefined; // (the garage's offer too: it was still payable from the Wasted screen)
        ordering = undefined;
        timetable = undefined;
        riding = undefined;
        boating = -1; // (out of the boat, which stays where it is: as the web game's)
        boatSeat = undefined;
        if (cycling) getOffBike();
        if (mode === "pilot" && ownPlane && !ownPlane.grounded) {
          const e = airport?.fleet.find((f) => f.craft === ownPlane);
          if (e) e.wreckedAt = -Infinity;
          ownPlane.wrecked = true;
        }
        onFoot.reset();
        mode = "walk";
        walker.pos.x = px;
        walker.pos.z = pz;
        walker.pos.y = floorAt(px, pz);
        walker.vy = 0;
      },
    },
    camera,
    places,
    say: (text: string) => say(text),
    attack: false,
    slot: 0,
    pick: 0,
    hold: (id: string, aim: boolean) => {
      if (id === heldId) return;
      heldId = id;
      figure.hold(buildWeaponMesh(id), aim);
    },
    refuel: () => refuel(boating>=0 ? theBoats().list[boating].boat : mode==="drive" ? car : mode==="pilot" ? ownPlane : mode === "walk" && onFoot.pack.worn ? onFoot.pack : undefined,wallet,god),
    flying: () => (mode === "pilot" ? ownPlane : undefined),
    car: () => (mode === "drive" || cycling ? undefined : car),
    spawn: (what) => {
      if (what === "jetpack") return wearJetpack();
      const me = walker.pos;
      const ax = me.x - Math.sin(yaw) * 2, az = me.z - Math.cos(yaw) * 2; // ahead of you
      if (what === "motorbike") {
        const mesh = buildMotorbikeMesh(motorbikeColourFor({ x: ax, z: az })); // (the paint it'll be ridden in)
        mesh.position.set(ax, ground(ax, az), az);
        mesh.rotation.set(0, yaw, STAND_LEAN);
        movers.add(mesh);
        bikes.push({ x: ax, z: az, heading: yaw, mesh, motor: true });
        return "Motorbike ready";
      }
      if (what === "bike") {
        const mesh = buildBikeMesh(bikeColourFor({ x: ax, z: az })); // (the paint it'll be ridden in)
        mesh.position.set(ax, ground(ax, az), az);
        mesh.rotation.set(0, yaw, 0.25);
        movers.add(mesh);
        bikes.push({ x: ax, z: az, heading: yaw, mesh });
        return "Bike ready";
      }
      if (what === "car") {
        if (cycling) getOffBike();
        const at = carSpot(me.x + Math.cos(yaw) * 3, me.z - Math.sin(yaw) * 3, yaw);
        car = newCar(at.x, at.z, yaw);
        stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
        return "Car ready";
      }
      // an aircraft wheeled out ahead of you, as the web game's (the airport's own fleet, so it flies the same)
      if (airport) return spawnPlane(airport.wheelOut, me.x, me.z, yaw, what) ?? "";
      return "No airfield here";
    },
    repairCar: () => {
      car.damage = 0;
      say(t("Repaired"));
    },
    snapshot: () => {
      // as the web game's: on a bike, the car where you left it; flying an aircraft or indoors, on foot
      // where you'd step out; the free camera, where it is
      let w = { x: walker.pos.x, y: walker.pos.y, z: walker.pos.z };
      if (indoors) {
        const out = stepOutside(indoors.building);
        w = { x: out.x, y: ground(out.x, out.z), z: out.z };
      } else if (mode === "pilot" && ownPlane) w = { x: ownPlane.x, y: ground(ownPlane.x, ownPlane.z), z: ownPlane.z };
      const at = cycling ? cycling.carAt : car;
      return {
        mode: mode === "fly" ? "fly" : mode === "drive" && !cycling ? "drive" : "walk",
        camera: { x: lastCam.x, y: lastCam.y, z: lastCam.z },
        yaw,
        pitch,
        walker: w,
        jetFuel: onFoot.pack.fuel, jetNitrous: onFoot.pack.nitrous,
        car: { x: at.x, z: at.z, heading: at.heading, speed: cycling ? 0 : car.speed, damage: at.damage, fuel: at.fuel },
        // in a boat: the boat and where it lies (as the web game's)
        ...(boating >= 0 ? { boat: { mooring: boating, fuel:theBoats().list[boating].boat.fuel, x: theBoats().list[boating].boat.x, z: theBoats().list[boating].boat.z, heading: theBoats().list[boating].boat.heading } } : {}),
      };
    },
    face: (heading: number) => {
      yaw = heading;
    },
    airborne: () => !walker.grounded || onFoot.busy(),
    heard: () => ({
      camera: camera.position,
      look: camera.getWorldDirection(looking),
      you: mode === "drive" ? car : mode === "pilot" && ownPlane ? ownPlane : mode === "fly" ? flyAt : walker.pos,
      mode,
      grounded: walker.grounded,
      swimming,
      canopy: canopyUp(),
      jetpack: onFoot.flying() ? onFoot.pack.lit : 0,
      carried: !!riding || onBus !== undefined || boating >= 0,
      car,
      carKind: kind,
      cycling,
      drive: driving,
      plane: mode === "pilot" ? ownPlane : undefined,
      boat: boating >= 0 ? theBoats().list[boating].boat : undefined,
      boatThrottle: boatPull,
      ground: floorAt,
      road: (px, pz) => (!!town && onRoad(px, pz, town.roadIndex)) || (!!decks && deckFloor(decks, px, pz) !== undefined),
      water: (px, pz) => surfaceOver(floorAt, px, pz),
    }),
    jetpack: () => onFoot.pack.worn,
    fly: () => {
      if (mode !== "walk") return; // as − does: from on foot
      mode = "fly";
      flyAt.set(lastCam.x, lastCam.y, lastCam.z);
      flyVelocity.set(0, 0, 0);
    },
    restore: (sv: SaveState) => {
      leaveIndoors();
      onFoot.reset();
      onFoot.pack.worn = !!sv.jetpack;
    onFoot.pack.fuel = sv.jetFuel ?? 1;
    onFoot.pack.nitrous = sv.jetNitrous ?? 1;
      walker.pos.x = sv.walker.x;
      walker.pos.z = sv.walker.z;
      walker.pos.y = Math.max(sv.walker.y, floorAt(sv.walker.x, sv.walker.z));
      walker.vy = 0;
      yaw = sv.yaw;
      pitch = sv.pitch;
      if (sv.car) {
        settleCar = () => {}; // (where you left it)
        car = newCar(sv.car.x, sv.car.z, sv.car.heading);
        car.damage = sv.car.damage ?? 0;
        car.fuel = sv.car.fuel;
        stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
      }
      mode = sv.mode === "drive" && sv.car ? "drive" : sv.mode === "fly" ? "fly" : "walk";
      if (mode === "fly") flyAt.set(sv.camera.x, sv.camera.y, sv.camera.z);
      lastCam = { ...sv.camera };
      // saved in a boat: back in it, where it was
      boating = -1;
      boatSeat = undefined;
      const saved = sv.boat && theBoats().list[sv.boat.mooring];
      if (saved && sv.boat) {
        saved.boat.x = sv.boat.x;
        saved.boat.z = sv.boat.z;
        saved.boat.heading = sv.boat.heading;
        saved.boat.fuel = sv.boat.fuel;
        boating = sv.boat.mooring;
        mode = "walk";
      }
    },
  };
  const keepDry = createDryKeeper();
  let lastCarAt = { x, z }, lastWalkerAt = { x, z };
  let carRef: Car | undefined; // the car lastCarAt belongs to: a new car (stolen, brought, loaded) starts afresh (its last dry spot too: keepDry)
  /** Where a mover may be: `probe` only asks (a parking spot), and moves nothing on. */
  const solidAt = (px: number, pz: number, radius: number, probe: boolean | "hop" = false) => {
    // only asking (a parking spot): not a move. A jump ("hop") is a move, over the fences
    const asking = probe === true;
    if (radius >= 0.5 && car !== carRef) {
      carRef = car;
      lastCarAt = { x: car.x, z: car.z };
    }
    // your body against the blocks, as drawn (obstacles.ts): over, under or stood on them, else in your way;
    // the move judged as one, from where you were
    const feet = radius < 0.5 ? walker.pos.y : floorAt(px, pz);
    const index = probe === "hop" && hopObstacles ? hopObstacles : obstacles;
    const from = asking ? undefined : radius >= 0.5 ? lastCarAt : lastWalkerAt;
    if (!asking && radius >= .5) streetProps?.strike(px,pz,radius,car,index);
    if (!asking && radius >= .5 && from && index) streetProps?.trees.car(index, from, { x: px, z: pz }, radius, car);
    let clear = index ? moveBody(from, { x: px, z: pz }, radius, index, spans, feet, probe === "hop" ? feet - floorAt(px,pz) : 0) : { x: px, z: pz };
    // the traffic is solid too: you and your car are pushed clear of it (not an indestructible car: it rams them)
    for (const p of ramming && radius >= 0.5 ? [] : (town?.traffic.poses() ?? [])) {
      const dx = clear.x - p.x, dz = clear.z - p.z;
      const d = Math.hypot(dx, dz);
      const need = radius + TRAFFIC_RADIUS;
      if (d < need && d > 1e-6) clear = { x: p.x + (dx / d) * need, z: p.z + (dz / d) * need };
    }
    if (asking) {
      // a parking spot: not in water, and on the same side of the reservoir's fence as whoever asks
      const me = walker.pos;
      if (wetAt(floorAt, clear.x, clear.z) || inReservoir(clear.x, clear.z) !== inReservoir(me.x, me.z)) return { x: Infinity, z: Infinity };
      return clear;
    }
    // the private reservoir's land can only be crossed through its open gate (as the web game's), step by step
    const was = radius >= 0.5 ? lastCarAt : lastWalkerAt;
    if (!zone.canCross(was, clear)) clear = { ...was };
    if (radius >= 0.5) lastCarAt = clear;
    else lastWalkerAt = clear;
    // a car (not you on foot, who wades) stops at the water's edge: the sea, a surge's flood over the low
    // ground, a lake or the reservoir (as the web game's). A car that's somehow in the water already (put
    // there) may drive out of it
    if (radius >= 0.5) {
      // (stranded in water, by a surge or a save: only out, never deeper; no driving off to sea)
      const kept = keepDry(car, clear, (x, z) => wetAt(floorAt, x, z), floorAt); // (keepDry.ts, as the web game's)
      if (kept !== clear) return kept;
    }
    // on foot, the people in the street too: you walk round them, not through them (as the web game's)
    if (radius < 0.5 && townPeople && !indoors) clear = avoidPedestrians(clear.x, clear.z, radius, nearPeople, townPeople.graph);
    return clear;
  };
  const surfaceAt = (px: number, pz: number) => (town && onRoad(px, pz, town.roadIndex) ? ROAD_SURFACE : GROUND_SURFACE);
  /** Whether a car at (cx, cz) facing `heading` stands on dry ground: its middle, nose, tail and both sides (no
   * car parked half in the reservoir). */
  const dryFor = (cx: number, cz: number, heading: number) => {
    const fx = -Math.sin(heading), fz = -Math.cos(heading), sx = Math.cos(heading) * 0.9, sz = -Math.sin(heading) * 0.9;
    return [[0, 0], [fx * 1.9, fz * 1.9], [-fx * 1.9, -fz * 1.9], [sx, sz], [-sx, -sz]].every(([dx, dz]) => !wetAt(floorAt, cx + dx, cz + dz));
  };
  /** Somewhere clear and dry for your car near (px, pz), facing `heading`: there if it is, else the nearest such
   * ground in rings round it (40 m at most; then there, wet or not). */
  /** And level enough for it, as the web game's (controls.ts fits): nose to tail under 1.1 m, side to side under
   * 0.45 m (on a bank or a flight of steps it sat on its side, or in the air over the steps). */
  const levelFor = (cx: number, cz: number, heading: number) => {
    const fx = -Math.sin(heading), fz = -Math.cos(heading), sx = Math.cos(heading) * 0.9, sz = -Math.sin(heading) * 0.9;
    return Math.abs(floorAt(cx + fx * 1.9, cz + fz * 1.9) - floorAt(cx - fx * 1.9, cz - fz * 1.9)) < 1.1 && Math.abs(floorAt(cx + sx, cz + sz) - floorAt(cx - sx, cz - sz)) < 0.45;
  };
  const carSpot = (px: number, pz: number, heading: number) => {
    const at = clearOf(px, pz, CAR_RADIUS);
    const fits = (c: { x: number; z: number }) => dryFor(c.x, c.z, heading) && levelFor(c.x, c.z, heading);
    if (fits(at)) return at;
    for (let r = 2; r <= 40; r += 2)
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        const c = clearOf(px + Math.cos(a) * r, pz + Math.sin(a) * r, CAR_RADIUS);
        if (fits(c) && Math.hypot(c.x - walker.pos.x, c.z - walker.pos.z) >= 2) return c;
      }
    // (nowhere level within 40 m: dry, then, as before)
    for (let r = 2; r <= 40; r += 2)
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        const c = clearOf(px + Math.cos(a) * r, pz + Math.sin(a) * r, CAR_RADIUS);
        if (dryFor(c.x, c.z, heading) && Math.hypot(c.x - walker.pos.x, c.z - walker.pos.z) >= 2) return c;
      }
    return at;
  };
  let car: Car = (() => {
    const at = carSpot(x + 4, z, 0);
    const c = newCar(at.x, at.z, 0);
    stepCar(c, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
    return c;
  })();
  let paint = 0xb4202a;
  // on a bicycle: the car is parked where it was, the bike ridden with the car's handling at a bike's power
  // one ridden bike in each paint a parked bike may have, the one you got on shown (it was always blue)
  const riderBikes = new Map<number, THREE.Group>(BIKE_COLOURS.map((c) => [c, buildBikeMesh(c, true)]));
  // the ridden motorbike, in each paint one may have (keyed apart from the bicycles': the paint, negated)
  for (const c of MOTORBIKE_COLOURS) riderBikes.set(-c - 1, buildMotorbikeMesh(c, true));
  let leanHeading = 0; // the heading a frame ago: how fast it turns, for the motorbike's lean
  let pedals = 0; // the ridden bike's cranks, and its wheels' turn (radians)
  let spokes = 0;
  for (const r of riderBikes.values()) {
    r.visible = false;
    carMesh.add(r);
  }
  const isRider = (c: THREE.Object3D) => [...riderBikes.values()].includes(c as THREE.Group);
  let cycling: { carAt: { x: number; z: number; heading: number; damage: number; fuel?: number }; colour: number; motor?: boolean } | undefined;
  parked = () => !cycling && Math.abs(car.speed)<0.5 && (mode==="drive" ||
    (mode==="walk" && Math.hypot(walker.pos.x-car.x,walker.pos.z-car.z)<5));
  selectCar = k => { kind=k; setCarShape(carMesh,CAR_KINDS[k].scale); seat(); };
  const showBikeBody = (on: boolean) => {
    const paint = riderBikes.get(cycling?.colour ?? BIKE_COLOURS[0]) ?? riderBikes.get(BIKE_COLOURS[0]);
    for (const c of carMesh.children) c.visible = isRider(c) ? on && c === paint : c === driver.group ? c.visible : !on;
    if (on) driver.group.position.set(0, BIKE_SEAT.y, BIKE_SEAT.z);
    else seat();
  };
  const getOffBike = () => {
    if (!cycling) return;
    const spot = bikes.find((b) => !b.mesh.visible) ?? bikes[0];
    if (spot) {
      spot.mesh.userData.fuel = car.fuel;
      Object.assign(spot, { x: car.x, z: car.z, heading: car.heading });
      spot.mesh.position.set(car.x, ground(car.x, car.z), car.z);
      spot.mesh.rotation.set(0, car.heading, spot.motor ? STAND_LEAN : 0.25);
      spot.mesh.visible = true;
    }
    const { carAt } = cycling;
    cycling = undefined;
    car = newCar(carAt.x, carAt.z, carAt.heading);
    car.damage = carAt.damage;
    car.fuel = carAt.fuel;
    stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
    showBikeBody(false);
  };
  setCarPaint(carMesh, paint);

  // indoors the floor is the building's own (its storeys and stairs), and its walls keep you in
  // (outdoors never below the sea's surface, as the web game's: you wade, you don't sink under the beach)
  // coming down hard off a crest, a wall or a cliff hurts whoever's driving, and so does a big crash; a car
  // you hit in the traffic stops. Read and cleared each step, as the web game's (left set, one hard landing
  // went on slowing every landing after it)
  // a wrecked car catches fire, and six seconds later goes up, leaving a burnt-out shell and a fire (as the
  // web game's): get out
  let wreckOf: Car | undefined;
  let burningSince: number | undefined;
  let burnt = false; // gone up: a shell (a flag, not -1: the clock can be 0 when a wreck's loaded)
  let carShell = false;
  const burn = () => {
    keepIntact(god, car); // (indestructible: undone before the fire check, not after it)
    if (carShell && car.damage < 100) {
      setWrecked(carMesh, false); // a fresh car: the shell's gone
      carShell = false;
    }
    if (car !== wreckOf) {
      wreckOf = car;
      burningSince = undefined;
      burnt = false;
      // a car that comes already wrecked (a game loaded, the parked car back after a bike): a shell, as the web's
      if (car.damage >= 100) {
        burningSince = 0;
        burnt = true;
        setWrecked(carMesh, true, { seed: Math.round(car.x + car.z), crumple: 0.14 });
        carShell = true;
      }
    }
    // repaired (God Mode, the console): the fire's out
    if (car.damage < 100) {
      burningSince = undefined;
      burnt = false;
    }
    if (car.damage >= 100 && burningSince === undefined) {
      burningSince = clockNow;
      if (mode === "drive") say(t("Engine fire! Get out!"));
    }
    if (burningSince !== undefined && !burnt && clockNow - burningSince > 6) {
      explode(car.x, car.y, car.z, clockNow);
      if (mode === "drive") combat?.hurt(100, clockNow, "Burned in a wrecked car");
      burnt = true; // done: a burnt-out shell
      setWrecked(carMesh, true, { seed: Math.round(car.x + car.z), crumple: 0.14 });
      carShell = true;
      airport?.fires.push({ x: car.x, y: car.y, z: car.z, until: clockNow + 30 });
    }
  };
  // R3: your car, brought to the nearest road beside you (out you get, if you're in it), as the web game's
  // V; written off, the garage's offer instead (repaired and delivered, or collect it from the beach car
  // park: game/recovery.ts)
  let recovering: { pick: number } | undefined;
  // a car fits where its nose and tail are clear of walls, it's level enough along and across, and it isn't on
  // top of you (as the web game's)
  const endsClear = (x: number, z: number, heading: number) => {
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    return [1.9, -1.9].every((d) => {
      const e = { x: x + fx * d, z: z + fz * d };
      const c = clearOf(e.x, e.z, 0.9);
      return Math.hypot(c.x - e.x, c.z - e.z) <= 0.25;
    });
  };
  const fits = (x: number, z: number, heading: number, px: number, pz: number) => {
    if (Math.hypot(x - px, z - pz) < 3 || !endsClear(x, z, heading) || !dryFor(x, z, heading)) return false;
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    const ends = [1.9, -1.9].map((d) => ({ x: x + fx * d, z: z + fz * d }));
    const sx = Math.cos(heading) * 0.9, sz = -Math.sin(heading) * 0.9;
    return Math.abs(floorAt(ends[0].x, ends[0].z) - floorAt(ends[1].x, ends[1].z)) < 1.1 && Math.abs(floorAt(x + sx, z + sz) - floorAt(x - sx, z - sz)) < 0.45;
  };
  const parkNear = (x0: number, z0: number, fresh: boolean): string => {
    const fuel = fresh ? undefined : car.fuel;
    for (const spot of roadSpots(townRoads, x0, z0)) {
      const clear = solidAt(spot.x, spot.z, CAR_RADIUS, true);
      if (Math.hypot(clear.x - spot.x, clear.z - spot.z) < 1.5 && fits(clear.x, clear.z, spot.heading, x0, z0)) {
        const damage = fresh ? 0 : car.damage;
        car = newCar(clear.x, clear.z, spot.heading);
        car.damage = damage;
        car.fuel = fuel;
        stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
        return `${Math.round(Math.hypot(clear.x - x0, clear.z - z0))} m away`;
      }
    }
    // nowhere that fits (a steep lane): the first road spot clear of walls nose and tail, slope or no, before
    // the kerb beside you
    for (const spot of roadSpots(townRoads, x0, z0)) {
      const clear = solidAt(spot.x, spot.z, CAR_RADIUS, true);
      if (Math.hypot(clear.x - spot.x, clear.z - spot.z) < 1.5 && endsClear(clear.x, clear.z, spot.heading) && dryFor(clear.x, clear.z, spot.heading) && Math.hypot(clear.x - x0, clear.z - z0) >= 3) {
        const damage = fresh ? 0 : car.damage;
        car = newCar(clear.x, clear.z, spot.heading);
        car.damage = damage;
        car.fuel = fuel;
        stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
        return `${Math.round(Math.hypot(clear.x - x0, clear.z - z0))} m away`;
      }
    }
    const at = carSpot(x0 + Math.cos(yaw) * 3, z0 - Math.sin(yaw) * 3, yaw);
    const damage = fresh ? 0 : car.damage;
    car = newCar(at.x, at.z, yaw);
    car.damage = damage;
    car.fuel = fuel;
    stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
    return "beside you";
  };
  arriveFlying = (c: Carried) => {
    if (!airport || !airfieldData) return false;
    const by = c.by ?? region().airfield?.at;
    const home = by ? homeField(airfieldData, by) : airfieldData; // (Llanbedr, not RAF Valley)
    const a = approach(home.runways, c.out, c.height);
    if (!a) return false;
    const kind = (c.kind in AIRCRAFT ? c.kind : "light") as Aircraft["kind"];
    const entry = airport.wheelOut({ x: a.x, z: a.z, heading: a.heading, kind });
    Object.assign(entry.craft, { y: Math.max(floorAt(a.x, a.z), look.SEA_LEVEL) + a.height, grounded: false, speed: AIRCRAFT[kind].stall * 1.5, throttle: 0.7, pitch: 0, roll: 0, climb: 0 });
    ownPlane = entry.craft;
    mode = "pilot";
    say(`${region().names.en}: ${t("on approach")}`);
    return true;
  };
  parkAtStart = () => { parkNear(walkingStart().x, walkingStart().z, false); };
  const carStart = { x: car.x, z: car.z };
  settleCar = () => {
    if (mode !== "drive" && car.x === carStart.x && car.z === carStart.z) parkNear(walker.pos.x, walker.pos.z, true);
    settleCar = () => {};
  };
  const summon = () => {
    // in an aircraft: the airfield's tug, to tow you out to the end of the runway (as the web game's)
    if (mode === "pilot" && ownPlane && !ownPlane.wrecked) {
      const call = callTug(ownPlane, AIRFIELD);
      if (call.tow) tow = call.tow;
      say(t(call.say));
      return;
    }
    if (indoors || mode === "pilot" || mode === "fly" || riding || onBus !== undefined) return;
    // on a bike: off it first (as the web game's), or it's your parked car you'd be put beside
    if (cycling) {
      say(t(cycling?.motor ? "Get off first (E)" : "Get off first (E)").replace(/\(E\)/, "(Y)"));
      return;
    }
    // in the car (a wreck too): out you get first, then it's brought to you, or the garage takes it
    const fresh = mode === "drive";
    if (fresh) {
      const out = clearOf(car.x + Math.cos(car.heading) * -1.6, car.z - Math.sin(car.heading) * -1.6, WALKER_RADIUS);
      walker.pos.x = out.x;
      walker.pos.z = out.z;
      walker.pos.y = floorAt(out.x, out.z);
      walker.vy = 0;
      yaw = car.heading;
      mode = "walk";
    }
    if (car.damage >= 100) {
      recovering = { pick: 0 };
      return;
    }
    say(t(fresh ? "Out" : `Car ${parkNear(walker.pos.x, walker.pos.z, false)}`));
  };
  const knocks = (driving: boolean) => {
    // indestructible (God Mode): the traffic shoved aside slowly, blown up fast, and you drive on (as the web game's)
    ramming = driving && god.on && god.noCarDamage && !!town;
    if (ramming && town) {
      for (const i of ramTraffic(town.traffic.vehicles, town.traffic.driveGraph, car, CAR_RADIUS)) {
        const p = town.traffic.poses()[i] ?? { x: car.x, z: car.z };
        explode(p.x, floorAt(p.x, p.z) + 1, p.z, clockNow);
        town.traffic.remove(i);
        combat?.smash(crashDamage(Math.abs(car.speed)), p.x, p.z, true);
      }
    }
    if (car.impact > 0) {
      if (driving && car.impact > 10) {
        combat?.hurt((car.impact - 10) * 6, clockNow, "A hard landing");
        if (car.impact > 14) say(t(car.impact > 22 ? "Crash landing" : "Hard landing"));
      }
      hearing.knock(car.impact * 0.7, car);
      car.impact = 0;
    }
    if (car.crash > 0) {
      if (driving && car.crash > 14) combat?.hurt((car.crash - 14) * 5, clockNow, "A car crash");
      const poses = town?.traffic.poses() ?? [];
      let driven = false;
      for (let i = 0; i < poses.length; i++) {
        const v = town!.traffic.vehicles[i];
        if (!v || Math.hypot(poses[i].x - car.x, poses[i].z - car.z) >= 4.5) continue;
        v.parked = Math.max(v.parked ?? 0, 8);
        driven = true;
      }
      combat?.smash(crashDamage(car.crash), car.x, car.z, driven);
      if (car.contact && hitPane(car.contact, car.crash, buildings, ground) === "shatter") hearing.play("smash", car.contact);
      if (!streetProps?.trees.wood(car.contact)) hearing.knock(car.crash, car);
      car.contact = undefined;
      car.crash = 0;
    }
  };
  // (outdoors: the ground, or the top of a wall or building you're up on: the castle's wall-walk)
  // (in the water: wading on the bottom in the shallows, swimming out of your depth; walker.ts swimFloor)
  const swimHere = (px: number, pz: number) => swimFloor(floorAt(px, pz, walker.pos.y), surfaceOver(floorAt, px, pz), look.SEA_LEVEL + floodRise);
  const floorHere = (px: number, pz: number) => (indoors ? floorUnder(indoors.plan, px, pz, walker.pos.y) : Math.max(swimHere(px, pz).floor, topUnder(px, pz, walker.pos.y, airTops)));
  const leaveIndoors = () => {
    if (!indoors) return;
    hearing.play("door");
    movers.remove(indoors.room);
    indoors = undefined;
  };
  /** The next station train `k` calls at, the way it's going (none past the end of the line). */
  const nextStation = (k: number) => {
    const tr = trainService!.trains[k].t;
    const ahead = trainService!.stations.filter((st) => (st.along - (tr.along + tr.dir * 2)) * tr.dir > 1);
    return tr.dir === 1 ? ahead[0] : ahead[ahead.length - 1];
  };
  /** Aboard, the next stop's name: the train's station, or the bus's stop. */
  const nextRideStop = (): string | undefined =>
    riding && trainService ? nextStation(riding.train)?.name : onBus !== undefined && coaches ? coaches.nextStop(onBus) : undefined;
  /** The hint aboard: where you are, and that X skips the ride to the next stop. */
  const rideHint = () => {
    const on = riding ? t("On the train") : t(coaches?.coaches[onBus!]?.bus ? "On the bus" : "On the coach");
    const next = nextRideStop();
    return next ? `${on} · ${t(`X: skip to ${next} (£${SKIP_FARE})`)}` : on;
  };
  /** Aboard: pay SKIP_FARE to be at the next stop now, the ride skipped (the train or bus goes on without you). */
  const skipRide = () => {
    const next = nextRideStop();
    const at = riding && trainService ? nextStation(riding.train) : next ? busStops.find((st) => st.name === next) : undefined;
    if (!next || !at) return say(t("No stop ahead"));
    if (!pay(wallet, SKIP_FARE)) return say(t(`Skipping costs £${SKIP_FARE} · you have £${wallet.cash.toFixed(2)}`));
    riding = undefined;
    onBus = undefined;
    you!.controls.respawn(at.x, at.z);
    say(t(`${next} · £${SKIP_FARE}`));
  };
  /** Out of something moving: at `at`, thrown at `v` m/s; out of an `aircraft` high up, with a parachute on. */
  const throwOut = (at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, aircraft = false) => {
    onFoot.throwOut(walker, at, v, aircraft, at.y - floorAt(at.x, at.z));
    mode = "walk";
    camReach = 1;
  };
  /** The jetpack on or off (B, God Mode, the console). */
  const wearJetpack = () => t(onFoot.wear() ? (keyboardLast ? "Jetpack · hold Space" : "Jetpack · hold A") : "Jetpack off");
  const use = () => {
    // under a parachute: cut it away, as in GTA (and fall)
    if (mode === "walk" && onFoot.flying()) {
      onFoot.wear();
      say(t("Jetpack released · parachute ready"));
      return;
    }
    if (canopyUp()) {
      onFoot.ditch();
      say(t("Parachute gone"));
      return;
    }
    if (onFoot.busy()) return; // (tumbling: not till you're up)
    // off a moving train or bus (at a stand it's only a step down)
    if (riding || onBus !== undefined) {
      const bus = onBus !== undefined ? coaches?.coaches[onBus] : undefined, train = riding && trainService?.trains[riding.train];
      const at = riding && train ? carPose(train.cars[riding.car]) : bus ? carPose(bus.mesh) : undefined;
      if (!at) return;
      const v = train ? train.t.speed : bus!.wait > 0 ? 0 : COACH_SPEED;
      const x = at.x + Math.cos(at.heading) * 2.7, z = at.z - Math.sin(at.heading) * 2.7;
      riding = undefined;
      onBus = undefined;
      if (v > STEP_OUT) throwOut({ x, y: floorAt(x, z), z }, thrownFrom(at.heading, v));
      else you!.controls.respawn(x, z);
      return;
    }
    // out of the boat: onto dry land beside it, or over the side into the water (as the web game's)
    if (boating >= 0) {
      const b = theBoats().list[boating].boat;
      const out = stepAshore(b, (x, z) => !wetAt(floorAt, x, z));
      boating = -1;
      boatSeat = undefined;
      if (Math.abs(b.speed) > STEP_OUT) {
        throwOut({ x: out.x, y: b.y, z: out.z }, thrownFrom(b.heading, b.speed)); // (it goes on without you)
        say(t(out.swimming ? "Overboard" : "Ashore"));
        return;
      }
      walker.pos.x = out.x;
      walker.pos.z = out.z;
      walker.pos.y = swimHere(out.x, out.z).swimming ? (surfaceOver(floorAt, out.x, out.z) ?? floorAt(out.x, out.z)) : floorAt(out.x, out.z);
      walker.vy = 0;
      say(t(out.swimming ? "Overboard" : "Ashore"));
      return;
    }
    // a boat within reach, from the bank or swimming: aboard
    if (mode === "walk" && !indoors && !riding && onBus === undefined) {
      const i = theBoats().near(walker.pos.x, walker.pos.z);
      if (i >= 0) {
        boating = i;
        boatReach = 1;
        say(keyboardLast ? t("W/S throttle · A/D steer · E out") : t("Left stick steers · Y out"));
        return;
      }
    }
    // climbing out of an aircraft once it's stopped on the ground; else bailing out as it goes, there or in the air
    if (mode === "pilot" && ownPlane) {
      const out = besidePlane(ownPlane);
      if (ownPlane.grounded && Math.abs(ownPlane.speed) <= STEP_OUT) {
        mode = "walk";
        walker.pos.x = out.x;
        walker.pos.z = out.z;
        walker.pos.y = floorAt(out.x, out.z);
        walker.vy = 0;
        say(t("Out"));
      } else {
        tow = undefined;
        unpiloted.add(ownPlane); // it goes on without you, for a while
        const v = velocityOf(ownPlane), push = thrownFrom(ownPlane.heading, 0);
        if (ownPlane.kind === "fighter" || ownPlane.kind === "jumpjet") {
          throwOut({ x: ownPlane.x, y: ownPlane.y + 1.8, z: ownPlane.z },
            { x: v.x * 0.45, y: 26 + Math.max(0, v.y * 0.25), z: v.z * 0.45 }, true);
          onFoot.eject();
          say(t("Ejected · automatic parachute"));
          return;
        }
        const at = ownPlane.grounded ? { x: out.x, y: floorAt(out.x, out.z), z: out.z } : { x: out.x + (out.x - ownPlane.x), y: ownPlane.y - 2, z: out.z + (out.z - ownPlane.z) };
        throwOut(at, { x: v.x + push.x, y: v.y, z: v.z + push.z }, true);
        say(onFoot.chute() === "packed" && !onFoot.pack.worn ? t(keyboardLast ? "Bailed out · Space: parachute" : "Bailed out · A: parachute") : t("Bailed out"));
      }
      return;
    }
    if (mode === "walk" && !indoors && airport) {
      const p = planeInReach(airport.fleet, walker.pos.x, walker.pos.y, walker.pos.z);
      if (p) {
        ownPlane = p.craft;
        unpiloted.delete(ownPlane);
        mode = "pilot";
        // (the keys you're flying with: the keyboard's, as the web game's, or the controller's)
        const vt = ownPlane && AIRCRAFT[ownPlane.kind].hover;
        say(keyboardLast ? t(`W/S throttle · arrows steer · A/D roll · G gear${vt ? " · T hover/jet" : ""} · E out`) : t(`ZR/ZL throttle · left stick steers · X gear${vt ? " · RB hover/jet" : ""} · Y out`));
        return;
      }
    }
    // the reservoir's gate: unlock it, open it, shut it, lock it (as the web game's)
    if (mode === "walk" && !indoors && zone.nearGate(walker.pos.x, walker.pos.z)) {
      say(t(zone.operate()).replace(/\bE\b/, "Y"));
      return;
    }
    // a door: in, or (inside, at the door) out again
    if (mode === "walk") {
      const me0 = walker.pos;
      if (indoors) {
        if (me0.y > indoors.plan.floor0 + 1 || !doorNear(me0.x, me0.z, [indoors.building])) return;
        const out = stepOutside(indoors.building, me0);
        leaveIndoors();
        walker.pos.x = out.x;
        walker.pos.z = out.z;
        walker.pos.y = floorAt(out.x, out.z);
        walker.vy = 0;
        return;
      }
    }
    if (mode === "drive" && cycling) {
      // off the bike, beside it; it stays where you leave it
      const at = { x: car.x, z: car.z, heading: car.heading }, v = car.speed;
      getOffBike();
      const out = clearOf(at.x + Math.cos(at.heading) * -1.2, at.z - Math.sin(at.heading) * -1.2, WALKER_RADIUS);
      if (Math.abs(v) > STEP_OUT) {
        // off it as it goes: it slides on down the road, and so do you
        const by = thrownFrom(at.heading, v, -1), slid = bikes.find((b) => b.mesh.visible && b.x === at.x && b.z === at.z);
        if (slid) slid.slide = { vx: by.x + Math.cos(at.heading) * 3, vz: by.z - Math.sin(at.heading) * 3, spin: Math.sin(at.x * 7 + at.z) * 5, down: 0 };
        throwOut({ x: out.x, y: floorAt(out.x, out.z), z: out.z }, by);
        yaw = at.heading;
        return;
      }
      walker.pos.x = out.x;
      walker.pos.z = out.z;
      walker.pos.y = floorAt(out.x, out.z);
      walker.vy = 0;
      mode = "walk";
      yaw = at.heading;
      return;
    }
    if (mode === "drive") {
      // out, on the kerb side (or the other, or where the car is, if the reservoir's fence is in the way)
      const side = (k: number) => clearOf(car.x + Math.cos(car.heading) * k, car.z - Math.sin(car.heading) * k, WALKER_RADIUS);
      const ok = (p: { x: number; z: number }) => zone.canCross({ x: car.x, z: car.z }, p);
      const out = [side(-1.6), side(1.6)].find(ok) ?? { x: car.x, z: car.z };
      if (Math.abs(car.speed) > STEP_OUT) {
        // out of it as it goes: thrown clear of the door, at its speed (it rolls on without you)
        const right = (out.x - car.x) * Math.cos(car.heading) - (out.z - car.z) * Math.sin(car.heading) > 0;
        throwOut({ x: out.x, y: Math.max(car.y, floorAt(out.x, out.z)), z: out.z }, { ...thrownFrom(car.heading, car.speed, right ? 1 : -1), y: car.vy });
        yaw = car.heading;
        return;
      }
      walker.pos.x = out.x;
      walker.pos.z = out.z;
      walker.pos.y = floorAt(out.x, out.z);
      walker.vy = 0;
      mode = "walk";
      yaw = car.heading;
      return;
    }
    const me = walker.pos;
    // a train stood at a station, with you within a few metres of either car: aboard (a ticket if you can)
    if (trainService && !riding) {
      const k = trainService.trains.findIndex(({ t }, i) => !!t.at && t.waiting > 0 && [0, 1].some((c) => {
        const p = trainService!.pose(i, c);
        return besideCar(p, me.x, me.z);
      }));
      if (k >= 0) {
        const to = nextStation(k);
        if (pay(wallet, TRAIN_FARE)) say(t(`Ticket £${TRAIN_FARE.toFixed(2)} · next stop: ${to?.name ?? "the end of the line"}`));
        else say(t(`No ticket · next stop: ${to?.name ?? "the end of the line"}`));
        riding = { train: k, car: Math.max(0, carBeside([0, 1].map((c) => trainService!.pose(k, c)), me.x, me.z)) }; // (in the car you were beside)
        return;
      }
    }
    // a bus or coach standing at a stop: on, to the next stop (as the web game's)
    if (coaches && !riding && onBus === undefined) {
      const kb = coaches.standingNear(me.x, me.z, 7);
      if (kb !== undefined) {
        const to = coaches.nextStop(kb) ?? "the end of the route";
        if (pay(wallet, BUS_FARE)) say(t(`Fare £${BUS_FARE.toFixed(2)} · next stop: ${to}`));
        else say(t(`Free ride · next stop: ${to}`));
        onBus = kb;
        return;
      }
    }
    // a dealer within reach: buy from them
    if (street) {
      const dealer = nearestDealer(street, me.x, me.z);
      if (dealer !== undefined) {
        buyFromDealer(street, dealer);
        return;
      }
    }
    // a parked bike within reach: on it (your car stays where it is)
    {
      let best: (typeof bikes)[number] | undefined;
      let bestD = BIKE_REACH;
      for (const b of bikes) {
        const d = Math.hypot(b.x - me.x, b.z - me.z);
        if (d < bestD && b.mesh.visible) {
          bestD = d;
          best = b;
        }
      }
      if (best) {
        const paint = (best.mesh.userData.colour as number | undefined) ?? bikeColourFor(best);
        cycling = { carAt: { x: car.x, z: car.z, heading: car.heading, damage: car.damage, fuel: car.fuel }, colour: best.motor ? -paint - 1 : paint, motor: best.motor };
        best.mesh.visible = false;
        car = newCar(best.x, best.z, best.heading);
        car.pedal = !best.motor;
        car.fuel = best.mesh.userData.fuel;
        car.tune = best.motor ? MOTORBIKE_POWER : BIKE_POWER;
        car.topSpeed = best.motor ? MOTORBIKE_TOP : BIKE_TOP;
        leanHeading = car.heading;
        stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
        showBikeBody(true);
        mode = "drive";
        driveView.reset();
        const off = t(best.motor ? "E to get off" : "E to get off");
        say(keyboardLast ? off : off.replace(/\bE\b/, "Y"));
        return;
      }
    }
    const own = Math.hypot(car.x - me.x, car.z - me.z);
    // a car in the traffic, nearer than your own: haul the driver out and take it (at a front door as the
    // traffic goes by, E is the door: only a car nearer than the door is taken, as the web game's)
    const doorAt = mode === "walk" && !indoors ? doorNear(me.x, me.z, buildings) : undefined;
    const doorD = doorAt?.door ? doorDistance(doorAt, me) : Infinity;
    const poses = town?.traffic.poses() ?? [];
    let best = -1;
    let bestD = STEAL_REACH;
    poses.forEach((p, k) => {
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      if (d < bestD && d < own && d < doorD) {
        bestD = d;
        best = k;
      }
    });
    if (best >= 0 && town) {
      const p = poses[best];
      const v = town.traffic.vehicles[best];
      paint = v.colour;
      kind = garage.kind = v.kind ?? "hatchback";
      carYear = 1996 + Math.floor(Math.random() * 29);
      setCarShape(carMesh, CAR_KINDS[kind].scale);
      seat();
      setCarPaint(carMesh, paint);
      town.traffic.remove(best);
      combat?.report(CRIME.carTheft, p.x, p.z); // a crime, if anyone sees
      car = newCar(p.x, p.z, p.heading);
      stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
      mode = "drive";
      driveView.reset();
      say(t("Car stolen"));
      return;
    }
    // a door: in (last, as the web game's: a train, a dealer, a bike or a car beside a door comes first)
    if (mode === "walk") {
      const me0 = walker.pos;
      const b = doorNear(me0.x, me0.z, buildings);
      if (b) {
        const f = furnishRoom(b, (px, pz) => floorAt(px, pz), pubNames.get(b.id), clockNow);
        placedWhereItStands(f.room);
        // (nothing lights a ceiling from below here, and it was near black: drawn in its own colour, a little down)
        f.room.traverse((o) => {
          if (/^ceiling/.test(o.name)) (o as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: 0xbdb9b0 });
        });
        movers.add(f.room);
        indoors = { building: b, room: f.room, plan: f.plan, people: f.people, pub: f.pub };
        hearing.play("door", { x: me0.x, y: me0.y + 1, z: me0.z });
        const at = stepInside(b, me0);
        walker.pos.x = at.x;
        walker.pos.z = at.z;
        walker.pos.y = f.plan.floor0;
        walker.vy = 0;
        // (in the keys you're using: written for the keyboard, as the web game's; on a controller, its buttons)
        say(keyboardLast ? t(f.arrival) : t(f.arrival).replace(/\bE\b/, "Y").replace(/\bC to/, "B to"));
        return;
      }
    }
    if (own < REACH) {
      mode = "drive";
      driveView.reset();
    }
  };

  return {
    step(pad: PadInput, dt: number): View {
      const sceneScale = video.target ? frameBudget.frame(dt * 1000, video.target) : 0;
      dt *= slowTime; // the weapon wheel open: time slows, as the web game's
      if (pad.keyboard !== undefined) keyboardLast = consoleKeys = pad.keyboard;
      const t0 = Date.now();
      burn(); // (a burning car goes up whatever you're doing: flying the free camera, or a plane, too)
      if (mode !== "pilot" || !ownPlane || ownPlane.wrecked) {
        tow = undefined; // (climbed out: the tug goes)
        tug.visible = false;
      }
      // the desktops' keyboard and mouse (src/input/keymap.ts): the keys held and pressed, as the controller's
      // input for what you're doing (W walks, accelerates or opens the throttle)
      if (pad.keysHeld || pad.keysPressed) pad = applyKeys(pad, new Set(pad.keysHeld ?? []), new Set(pad.keysPressed ?? []), mode);
      if (pad.console) consoleAsked = true; // (` or / on a keyboard: the console, as the menu's item)
      if (downed) pad = { ...pad, moveX: 0, moveY: 0, run: false, jump: false, throttle: 0, brake: 0, use: false }; // gone down: no moving
      if (riding || onBus !== undefined) pad = { ...pad, moveX: 0, moveY: 0, run: false, jump: false, use: false }; // on the train or the bus: carried
      // in a boat: the stick (W/S, A/D) or the triggers drive it, not your feet
      const boatInput = boating >= 0 ? boatControl({ moveX: deadzone(pad.moveX), moveY: deadzone(pad.moveY), throttle: pad.throttle, brake: pad.brake }) : { throttle: 0, steer: 0 };
      // (in the yacht, A, or Space, takes the sail down to motor, and sets it again: as the web game's)
      if (boating >= 0 && pad.jump && !jumpWas) {
        const up = theBoats().toggleSail(boating);
        if (up !== undefined) say(t(up ? "Sail up" : "Sail down · on the motor"));
      }
      jumpWas = !!pad.jump;
      if (boating >= 0) pad = { ...pad, moveX: 0, moveY: 0, run: false, jump: false };
      // aboard: X pays to skip the ride, there at the next stop now
      if ((riding || onBus !== undefined) && pad.x) {
        skipRide();
        pad = { ...pad, x: false };
      }
      // talking: the D-pad picks a choice, A takes it, B walks off (as the web game's number keys and C);
      // B on foot otherwise starts talking to whoever's nearest
      // at the bar: the drinks (D-pad and A to order one, B or "That's all" to stop), as the web game's list
      const atBar = () => {
        const bar = indoors?.pub?.bar;
        return !!bar && mode === "walk" && Math.hypot(walker.pos.x - bar.x, walker.pos.z - bar.z) < 2.6 && walker.pos.y < indoors!.plan.floor0 + 1;
      };
      if (pad.jetpack && mode === "walk" && !talking && !ordering && !downed) say(wearJetpack());
      if (pad.summon && !recovering && !talking && !ordering && !downed) summon(); // (not from the Wasted screen)
      if (recovering) {
        const n = 3;
        const chosen = digitChoice(pad.digit, n); // (a number key: that one, as the web game's 1 to 3)
        if (chosen !== undefined) {
          recovering.pick = chosen;
          pad = { ...pad, a: true };
        }
        if (pad.up) recovering.pick = (recovering.pick + n - 1) % n;
        if (pad.down) recovering.pick = (recovering.pick + 1) % n;
        if (pad.a) {
          const how = recovering.pick === 0 ? "deliver" : recovering.pick === 1 ? "collect" : undefined;
          recovering = undefined;
          if (how) {
            const r = recover(how, wallet);
            if (!r.ok) say(t(`£${r.short.toFixed(2)} short`));
            else if (r.where === "here") say(t(`Car ${parkNear(walker.pos.x, walker.pos.z, true)}`));
            else {
              car = newCar(CAR_POUND.x, CAR_POUND.z, CAR_POUND.heading);
              stepCar(car, { throttle: 0, steer: 0, handbrake: true }, 0, ground);
              say(t("Car repaired · at the beach car park"));
            }
          }
        } else if (pad.b) recovering = undefined;
        pad = { ...pad, b: false, jump: false, up: false, down: false, use: false, summon: false };
      }
      if (ordering && !atBar()) ordering = undefined;
      if (ordering) {
        const n = DRINKS.length + 1;
        const chosen = digitChoice(pad.digit, DRINKS.length); // (a number key: that drink, as the web game's 1 to 9 and 0)
        if (chosen !== undefined) {
          ordering.pick = chosen;
          pad = { ...pad, a: true };
        }
        if (pad.up) ordering.pick = (ordering.pick + n - 1) % n;
        if (pad.down) ordering.pick = (ordering.pick + 1) % n;
        if (pad.a) {
          const d = DRINKS[ordering.pick];
          if (!d) ordering = undefined;
          else if (buyDrink(wallet, drunk, d) === "bought") say(t(`${d.name}, £${d.price.toFixed(2)}. Iechyd da!`));
          else say(t(`"That's £${d.price.toFixed(2)}, and you've not got it."`));
        } else if (pad.b) ordering = undefined;
        pad = { ...pad, b: false, jump: false };
      } else if (talking) {
        const n = talking.tree[talking.node].choices.length;
        const chosen = digitChoice(pad.digit, n); // (a number key: that reply, as the web game's 1 to 4)
        if (chosen !== undefined) {
          talking.pick = chosen;
          pad = { ...pad, a: true };
        }
        if (pad.up) talking.pick = (talking.pick + n - 1) % n;
        if (pad.down) talking.pick = (talking.pick + 1) % n;
        if (pad.a && street) {
          const r = chooseLine(talking.tree, talking.node, talking.pick);
          if (r.node) {
            talking.node = r.node;
            talking.pick = 0;
          } else {
            const who = talking.who;
            const indoor = talking.indoor;
            endTalking();
            if (r.action && indoor)
              indoorAct(r.action, indoor, {
                wallet,
                say: (text) => say(t(text)),
                report: (px, pz) => combat?.report(CRIME.assault, px, pz),
                door: indoors?.building.door,
                pub: indoors?.pub,
                later,
              });
            else if (r.action) streetAct(street, who, r.action);
          }
        } else if (pad.b) endTalking();
        pad = { ...pad, jump: false }; // A was for the talk
      } else if (pad.b && mode === "walk" && indoors) {
        // inside: at the bar B orders, unless a regular's right beside you; else whoever's nearest
        const me = walker.pos;
        const regularBeside = indoors.people.some((o) => o.speaker === "regular" && Math.hypot(o.figure.group.position.x - me.x, o.figure.group.position.z - me.z) < 2);
        if (atBar() && !regularBeside) ordering = { pick: 0 };
        else {
          let near: Occupant | undefined;
          let bestD = 2.6;
          for (const o of indoors.people) {
            const d = Math.hypot(o.figure.group.position.x - me.x, o.figure.group.position.z - me.z);
            if (d < bestD) {
              bestD = d;
              near = o;
            }
          }
          if (!near) say(t("Nobody to talk to"));
          else {
            talking = { who: -1, indoor: near, node: "start", tree: treeFor(near.speaker, near.seed, { mind: mindNow() }), pick: 0 };
            near.figure.group.rotation.y = Math.atan2(-(me.x - near.figure.group.position.x), -(me.z - near.figure.group.position.z)); // they turn to you
          }
        }
      } else if (pad.b && mode === "walk" && timetable) {
        timetable = undefined; // B puts the timetable away
      } else if (pad.b && mode === "walk" && street) {
        const t2 = startStreetTalk(street, walker.pos.x, walker.pos.z);
        if (t2) talking = { ...t2, pick: 0 };
      }
      // the timetable for the nearest station (or the bus stop you're at): D-pad down, as the web game's J
      if (pad.down && !talking && !ordering && !wheelOpen && railway && skyClock) {
        timetable = timetable ? undefined : `${t(timetableText(railway, busStops, walker.pos.x, walker.pos.z, skyClock.minutes, skyClock.day ?? 0))}\n\n${keyboardLast ? t("(J or C to close)") : t("(D-pad down or B to close)")}`;
      }
      // whoever's waiting at the bus stop you've come to may have a word
      if (mode === "walk" && skyClock) {
        const stop = nearestStop(busStops, walker.pos.x, walker.pos.z, 6);
        const said = stop && stopEncounter(stop, skyClock.day ?? 0, skyClock.minutes, wallet, habit);
        if (said) say(`${t(said)} · ${keyboardLast ? t("J: timetable") : t("D-pad down: timetable")}`);
      }
      // walked off, or they went down: the talk's over
      if (talking?.indoor) {
        const f = talking.indoor.figure.group.position;
        if (!indoors || Math.hypot(f.x - walker.pos.x, f.z - walker.pos.z) > 4) endTalking();
      } else if (talking && street) {
        const at = pedestrianPose(street.people[talking.who], street.graph);
        if (mode !== "walk" || street.people[talking.who].down || Math.hypot(at.x - walker.pos.x, at.z - walker.pos.z) > 4) endTalking();
      }
      // −: fly the camera freely; again, walk from exactly where the camera is (mid-air too: you fall)
      if (pad.fly && (mode === "walk" || mode === "fly")) {
        if (mode === "fly") {
          mode = "walk";
          walker.pos.x = flyAt.x;
          walker.pos.z = flyAt.z;
          walker.pos.y = Math.max(floorHere(flyAt.x, flyAt.z), flyAt.y);
          walker.vy = 0;
          walker.grounded = false;
        } else {
          mode = "fly";
          flyAt.set(lastCam.x, lastCam.y, lastCam.z);
          flyVelocity.set(0, 0, 0);
        }
      }
      if (pad.use) use();
      // the boats: the one you're in by your input, the rest at their moorings; you sat in yours
      if (boating>=0) fuelRules(theBoats().list[boating].boat,god);
      boatPull = boating >= 0 ? boatInput.throttle : 0;
      theBoats().step(dt, clockNow, skyClock?.minutes ?? 12 * 60, (x, z) => surfaceOver(floorAt, x, z), boating, boatInput);
      boatSeat = boating >= 0 ? theBoats().seat(boating) : undefined;
      if (boatSeat) {
        walker.pos.x = boatSeat.x;
        walker.pos.y = boatSeat.y - SEATED_DROP;
        walker.pos.z = boatSeat.z;
        walker.vy = 0;
      }
      if (riding && trainService) {
        // sat in your seat in the car you boarded, where it's drawn this frame (the trains move after this, so on by
        // its speed now: from where it stood, you'd sit a frame behind your seat)
        const tr = trainService.trains[riding.train];
        const now = carPose(tr.cars[riding.car]), on = tr.t.speed * dt;
        ridingCar = { ...now, x: now.x - Math.sin(now.heading) * on, z: now.z - Math.cos(now.heading) * on };
        ridingSeat = seatInWorld(ridingCar, seatsIn(riding.car === 0)[PLAYER_SEAT]);
        walker.pos.x = ridingSeat.x; // (the walker's place is a plain point here, not a three.js vector)
        walker.pos.y = ridingSeat.y - SEATED_DROP;
        walker.pos.z = ridingSeat.z;
        walker.vy = 0;
      } else if (onBus !== undefined && coaches) {
        const c = coaches.coaches[onBus];
        if (c && !c.done) {
          walker.pos.x = c.mesh.position.x;
          walker.pos.z = c.mesh.position.z;
          walker.pos.y = floorAt(c.mesh.position.x, c.mesh.position.z) + 1.2;
          walker.vy = 0;
        }
      }
      // the car's pull (a bicycle's pedals), and God Mode's
      car.tune = (cycling ? (cycling.motor ? MOTORBIKE_POWER : BIKE_POWER) : CAR_KINDS[kind].power) * (god.on ? god.carPower : 1);
      keepIntact(god, car);
      fuelRules(car,god);
      keepNitrous(god, car);
      // on foot, ZR fights (as the web game's RT); the D-pad goes through the weapon slots
      you!.attack = triggersFight(mode, boating) && (pad.throttle ?? 0) > 0.5; // (in a boat RT is its throttle)
      you!.slot = pad.left ? -1 : pad.right ? 1 : 0;
      // (a number key on a keyboard: a weapon slot, 1 to 5, when there's no choice on screen to make)
      you!.pick = !talking && !ordering && !recovering && (pad.digit ?? 0) <= 5 ? pad.digit ?? 0 : 0;
      if (pad.reload && mode === "walk") combat?.reload(clockNow); // (R on a keyboard)
      if (mode !== lastMode) {
        impairment.reset(); // walking, driving or flying: what your hands and feet were doing doesn't carry over
        lastMode = mode;
      }
      // the weapon wheel: hold LB, point with the right stick (the look stands still), D-pad left and right
      // change the weapon in the slot pointed at (the web game's scroll), let go to take it up
      if (combat && mode === "walk" && pad.lb) {
        if (!wheelOpen) {
          wheelOpen = true;
          wheelX = wheelY = 0;
        }
        wheelX += pad.lookX * 14 * 60 * dt + (pad.mouseX ?? 0) * 1.5; // (the right stick, or the mouse: it points, not looks)
        wheelY += pad.lookY * 14 * 60 * dt + (pad.mouseY ?? 0) * 1.5;
        const d = Math.hypot(wheelX, wheelY);
        if (d > 150) {
          wheelX = (wheelX / d) * 150;
          wheelY = (wheelY / d) * 150;
        }
        const i = wheelPick(wheelX, wheelY, SLOTS.length);
        if (i !== undefined && (pad.left || pad.right || pad.scroll)) combat.cycle(SLOTS[i], pad.right || (pad.scroll ?? 0) > 0 ? 1 : -1); // (the scroll wheel too)
        pad = { ...pad, lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, left: false, right: false };
      } else if (wheelOpen) {
        wheelOpen = false;
        const i = wheelPick(wheelX, wheelY, SLOTS.length);
        const chosen = i !== undefined ? combat?.slots().find((sl) => sl.slot === SLOTS[i])?.chosen : undefined;
        if (chosen) combat?.equip(chosen);
      }
      if (wheelOpen) you!.slot = 0;
      slowTime = wheelOpen ? 0.25 : 1;
      // aiming down the sights: LT on foot with a gun in hand; the view closes in (a rifle's scope most)
      {
        const gun = combat?.current();
        const want = triggersFight(mode, boating) && (pad.brake ?? 0) > 0.5 && !!gun?.magazine && !wheelOpen;
        ads += ((want ? 1 : 0) - ads) * Math.min(1, dt * 10);
        combat?.setAiming(ads > 0.5);
        aimZoom = 1 - ads * (1 - (gun?.slot === "rifle" ? 0.3 : 0.6));
        scope = gun?.slot === "rifle" ? ads : ads * 0.35;
      }
      // what you carry: RB chooses, X takes it (a gun in hand: X reloads, unless RB has just chosen), as the web game's pad
      const carried = SUBSTANCES.filter((sub) => habit.stash[sub.id] > 0);
      // at the controls: X the gear, RB a jump jet's mode (hover or jet); nothing taken while flying
      if (mode === "pilot" && ownPlane) {
        if (pad.x) say(t(GEAR_SAID[toggleGear(ownPlane)]));
        const m = pad.rb ? toggleVtol(ownPlane) : undefined;
        if (m) say(t(VTOL_SAID[m]));
      } else if (pad.rb && carried.length) {
        chosenSubstance += 1;
        rbChoseAt = clockNow;
        const sub = carried[chosenSubstance % carried.length];
        say(`${t(sub.name)} ×${habit.stash[sub.id]} · ${keyboardLast ? "G" : "X"} to take`);
      }
      if (pad.x && mode !== "fly" && mode !== "pilot") {
        // X: take what RB has just chosen; else reload a gun in hand (on foot); else take what you're holding.
        // Driving or flying too: X has no other job there
        const does = padX(clockNow - rbChoseAt, mode === "walk" && !!combat?.current().magazine, carried.length > 0);
        if (does === "reload") combat?.reload(clockNow);
        else if (does === "take") {
          const sub = carried[chosenSubstance % carried.length];
          if (take(habit, sub.id)) {
            say(t(`${sub.name} taken`));
            if (habit.warning) {
              say(t(habit.warning)); // (close to overdosing, as the web game's)
              habit.warning = undefined;
            }
            combat?.reportUse();
          }
        }
      }
      zoom.car.allowFirstPerson(!cycling);
      if (pad.scroll && !wheelOpen && !pad.lb && !talking && !ordering) {
        const lens = mode==="drive" ? zoom.car : mode==="fly" ? zoom.free : mode==="pilot" ? zoom.flight :
          boatSeat ? zoom.boat : onBus!==undefined ? zoom.bus : riding ? undefined : walkZoom;
        lens?.by(pad.scroll);
      }
      const inside = mode==="drive" && zoom.car.firstPerson();
      const speed = LOOK_SPEED * settings.sensitivity * aimZoom; // slower aiming down the sights
      const lx = deadzone(pad.lookX), ly = deadzone(pad.lookY) * (settings.invertY ? -1 : 1);
      // the arrow keys, as the web game's: at their own rates, not the stick's (and not by the sensitivity)
      const orbiting = (pad.brake ?? 0) < 0.5 && mode === "walk" && !riding && !boatSeat && onBus === undefined && ads < 0.01;
      if (orbiting && (lx || ly || pad.mouseX || pad.mouseY)) walkView.look();
      if (mode !== "pilot" && (pad.keyLookX || pad.keyLookY)) { // (in an aircraft they fly it)
        walkView.look();
        if (mode === "drive") driveView.look(-(pad.keyLookX ?? 0) * KEY_ORBIT * dt);
        else yaw -= (pad.keyLookX ?? 0) * KEY_TURN * dt;
        pitch = Math.max(-1.5, Math.min(1.5, pitch - (pad.keyLookY ?? 0) * (mode === "drive" ? KEY_ORBIT_TILT : KEY_TILT) * dt));
      }
      // the mouse, as the web game's: so far for each pixel, whatever the frame time
      if (pad.mouseX || pad.mouseY) {
        const k = MOUSE_LOOK * settings.sensitivity * aimZoom;
        if (mode === "drive") driveView.look(-(pad.mouseX ?? 0) * k);
        else if (mode === "pilot") flightView.look(-(pad.mouseX ?? 0) * k, -(pad.mouseY ?? 0) * k * (settings.invertY ? -1 : 1));
        else yaw -= (pad.mouseX ?? 0) * k;
        pitch = Math.max(-1.5, Math.min(1.5, pitch - (pad.mouseY ?? 0) * k * (settings.invertY ? -1 : 1)));
      }
      let cam: { x: number; y: number; z: number };
      let target: { x: number; y: number; z: number };
      let tilt = 0; // (a hill's, driving)
      driveWide = 1;
      const me = walker.pos;
      // what the third-person camera stops short of, as the web game's: the solids, and the vehicles near you
      const cameraProbe = (withBoxes: boolean): Probe => {
        const boxes: Box[] = [];
        const near = (x: number, z: number) => Math.abs(x - me.x) < CAMERA_NEAR && Math.abs(z - me.z) < CAMERA_NEAR;
        if (withBoxes) {
          for (const v of town?.traffic.poses() ?? []) if (near(v.x, v.z)) boxes.push({ x: v.x, y: ground(v.x, v.z), z: v.z, heading: v.heading, ...CAR_BOX });
          if (near(car.x, car.z)) boxes.push({ x: car.x, y: car.y, z: car.z, heading: car.heading, ...CAR_BOX });
          for (const c of coaches?.coaches ?? []) if (near(c.mesh.position.x, c.mesh.position.z)) boxes.push({ ...carPose(c.mesh), ...COACH_BOX });
          for (const tr of trainService?.trains ?? []) for (const k of tr.cars) if (near(k.position.x, k.position.z)) boxes.push({ ...carPose(k), ...TRAIN_BOX });
        }
        return { solids: obstacles ? { index: obstacles, spans } : undefined, ground: floorAt, boxes };
      };
      let tight = false; // (something right by the camera: drawn from closer to)
      if (mode === "fly") {
        // the free camera, as the web game's: the left stick moves, A rises and B sinks, L3 is fast
        yaw -= lx * speed * dt;
        pitch = Math.max(-1.5, Math.min(1.5, pitch - ly * speed * dt));
        stepFly(flyAt, yaw, pitch, { forward: -deadzone(pad.moveY), right: deadzone(pad.moveX), up: (pad.jump ? 1 : 0) - (pad.sink ? 1 : 0), boost: pad.run, pace: god.on ? god.flySpeed : 1 }, dt, flyVelocity);
        keepAboveGround(flyAt, floorAt(flyAt.x, flyAt.z), EYE_CLEARANCE);
        cam = { x: flyAt.x, y: flyAt.y, z: flyAt.z };
        const dir = lookDirection(yaw, pitch);
        target = { x: flyAt.x + dir.x, y: flyAt.y + dir.y, z: flyAt.z + dir.z };
        planeRoll = 0; planeUp = undefined;
        if (hintFor <= 0) hint = "";
      } else if (mode === "pilot" && ownPlane && !ownPlane.wrecked) {
        const plane: Aircraft = ownPlane;
        // the web pad's flying: the triggers the throttle, the left stick pitch (back lifts the nose: the
        // stick's raw Y here, down positive, where the web pad's is flipped) and roll
        plane.unbreakable = god.on && god.noCarDamage; // (indestructible: aircraft too)
        plane.power = god.on ? god.carPower : 1; // (vehicle power: aircraft too)
        fuelRules(plane,god);
        keepNitrous(god, plane);
        // on the tug's towbar: where it pulls you, engines idle (as the web game's)
        if (tow) {
          const p = stepTow(tow, dt);
          Object.assign(plane, { x: p.x, z: p.z, heading: p.heading, speed: 0, throttle: 0 });
          if (p.done) {
            tow = undefined;
            say(t("Ready for take-off"));
          }
        }
        // past this region's edge towards a neighbour, in the air: going (the host takes what you carry, and goes)
        if (!leftForAnother && !plane.grounded && !plane.wrecked) {
          const n = leaving((region().neighbours ?? []).filter((o) => !joins.some((j) => j.region === o.region)), plane.x, plane.z, true);
          const text = n && ((language === "cy" && n.scene.cy) || n.scene.en);
          if (n && setOff(n.region, { kind: plane.kind, ...n.arrive }, text!)) say(text!);
          else if (n && clockNow - refusedAt > 10) {
            refusedAt = clockNow;
            say(t("Can't fly on from here"));
          }
        }
        const previousFlight = { x: plane.x, y: plane.y, z: plane.z, stalled: plane.stalled, caught: plane.caught };
        let ev = stepAircraft(plane, tow ? { throttle: 0, pitch: 0, roll: 0, yaw: 0 } : { throttle: Math.max(-1, Math.min(1, (pad.throttle ?? 0) - (pad.brake ?? 0))), pitch: deadzone(pad.moveY), roll: impairment.steer(deadzone(pad.moveX), dt), yaw: -(pad.rudder ?? 0), nitro: pad.run, turn: pad.keyLookX ?? 0, tilt: pad.keyLookY ?? 0 }, dt, (px, pz) => Math.max(floorAt(px, pz), look.SEA_LEVEL));
        tug.visible = !!tow;
        if (tow) {
          const at = tugAt(plane, AIRCRAFT[plane.kind].length);
          tug.position.set(at.x, Math.max(floorAt(at.x, at.z), look.SEA_LEVEL), at.z);
          tug.rotation.set(0, at.heading, 0);
        }
        const strike = birdContact?.(plane, previousFlight);
        if (strike) say(t(strike));
        if (obstacles) streetProps?.trees.aircraft(obstacles, previousFlight, plane);
        if (plane.caught && !previousFlight.caught) say(t("Caught in trees"));
        else if (plane.stalled && !previousFlight.stalled) say(t("Stall · lower nose and level wings"));
        // flying into a building or the castle, below its top, is a crash too; on the ground it stops you (a
        // crash if fast)
        // (touching down on water isn't a landing: it's ditching; flight.ts meetObstacles, as the web game's)
        const into = !plane.caught && !plane.wrecked && obstacles ? airContact(plane, obstacles, spans) : undefined;
        // (the sea at its usual level: a storm surge over the runway doesn't ditch it, it rolls through the flood)
        ev = meetObstacles(plane, ev, into, (ev === "landed" || plane.grounded) && waterSurface(plane.x, plane.z, floorAt(plane.x, plane.z), look.SEA_LEVEL, waterBoxes) !== undefined);
        if (ev === "takeoff") say(t("Airborne"));
        if (ev === "landed") (say(t("Landed")), hearing.knock(3, plane));
        if (ev === "crash") {
          explode(plane.x, plane.y, plane.z, clockNow);
          const out = besidePlane(plane);
          mode = "walk";
          walker.pos.x = out.x;
          walker.pos.z = out.z;
          walker.pos.y = floorAt(out.x, out.z);
          combat?.hurt(100, clockNow, "Crashed the plane");
        }
        // the chase camera, behind and a little above, banking with it
        const h = plane.heading, pt = plane.pitch;
        const fx = -Math.sin(h) * Math.cos(pt), fy = Math.sin(pt), fz = -Math.cos(h) * Math.cos(pt);
        const back = Math.max(16, AIRCRAFT[plane.kind].length * 1.4) * zoom.flight.step(dt), up = Math.max(4.5, AIRCRAFT[plane.kind].length * 0.25);
        // (round it as you look about, with the mouse or the right stick: over it, under it, back past its tail)
        planeUp = chaseUp(plane);
        if (lx || ly) flightView.look(-lx * speed * dt, -ly * speed * dt);
        const d = flightView.step(new THREE.Vector3(fx, fy, fz), planeUp as THREE.Vector3, dt, plane.grounded && Math.abs(plane.speed) < 1.5);
        cam = { x: plane.x - d.x * back, y: plane.y + up - d.y * back, z: plane.z - d.z * back };
        cam.y = Math.max(cam.y, floorAt(cam.x, cam.z) + 1.5);
        // (not through a hangar or a hill behind it, as the web game's)
        const over = { x: plane.x, y: plane.y + 2, z: plane.z };
        const held = holdClear(over, cam, planeReach, cameraProbe(false), dt);
        planeReach = held.reach;
        tight = held.close;
        cam = held;
        target = { x: plane.x + d.x * 30, y: plane.y + d.y * 30 + 1, z: plane.z + d.z * 30 };
        planeRoll = 0; // (the bank is in planeUp: a quarter as far, the roof near the vertical, as the web game's)
        me.x = plane.x;
        me.z = plane.z;
        me.y = plane.y;
        yaw = h;
        if (hintFor <= 0) hint = "";
      } else if (mode === "drive") {
        driving.throttle = Math.max(-1, Math.min(1, (pad.throttle ?? 0) - (pad.brake ?? 0)));
        driving.handbrake = pad.jump;
        if (pad.horn && car.damage < 100 && (!cycling || cycling.motor)) hearing.play("horn", car);
        driveStep(
          car,
          { throttle: driving.throttle, steer: impairment.steer(deadzone(pad.moveX), dt), handbrake: pad.jump, nitro: pad.run }, // (Shift or L3: nitrous)
          dt,
          carGround,
          solidAt,
          CAR_RADIUS,
          surfaceAt,
        );
        knocks(true);
        // look about with the right stick or the mouse; left alone, the camera comes round behind the car again, and
        // swings after it as it turns (followView.ts)
        if (lx || ly) driveView.look(-lx * speed * dt);
        const view = driveView.step({ heading: car.heading, speed: car.speed, slope: car.pitch }, driveTilt(pitch - ly * speed * dt), dt, inside);
        pitch = view.pitch;
        yaw = view.yaw;
        tilt = view.tilt;
        driveWide = view.wide;
        const distance = CHASE_DISTANCE * zoom.car.step(dt) * view.back;
        const behind = driveBehind.step(car, dt); // (over the bumps)
        if (inside) {
          const seat = driver.group.position;
          seatEye.set(seat.x, seat.y+1.69, seat.z-0.12);
          seatEye.applyEuler(carMesh.rotation.set(car.pitch+car.dive,car.heading,-(car.roll+car.lean)));
          cam = {x:car.x+seatEye.x,y:car.y+seatEye.y,z:car.z+seatEye.z};
        } else {
          const c0 = chaseCamera(behind, yaw, pitch + tilt, distance, CHASE_LIFT);
          c0.y = Math.max(c0.y, floorAt(c0.x, c0.z) + CAMERA_CLEARANCE);
          const pivot = { x: car.x, y: behind.y + 1.2, z: car.z };
          const held = holdClear(pivot, c0, camReach, cameraProbe(true), dt);
          camReach = held.reach;
          tight = held.close;
          cam = held;
        }
        const c = cam;
        const dir = lookDirection(yaw, pitch + tilt); // the camera looks where it's turned, as the web game's
        target = { x: c.x + dir.x, y: c.y + dir.y, z: c.z + dir.z };
        me.x = car.x;
        me.z = car.z;
        me.y = car.y;
        if (hintFor <= 0) hint = "";
      } else {
        planeRoll = 0; planeUp = undefined;
        const c0 = Date.now();
        coast(car, dt, carGround, solidAt, CAR_RADIUS, surfaceAt); // nobody at the wheel: it rolls on
        knocks(false);
        prof.coast += Date.now() - c0;
        const w0 = Date.now();
        yaw -= lx * speed * dt;
        pitch = Math.max(-1.2, Math.min(0.6, pitch - ly * speed * dt));
        // put somewhere (respawned, teleported, out of a car, a save loaded): that's where you are now, not a step
        if (Math.hypot(walker.pos.x - lastWalkerAt.x, walker.pos.z - lastWalkerAt.z) > 1.5) lastWalkerAt = { x: walker.pos.x, z: walker.pos.z };
        if ((riding && ridingSeat) || boatSeat) {
          // sat in your seat: carried, not walking, swimming, falling or pushed out of anything (placed above)
          swimming = false;
        } else {
          // you go where the camera looks; it only comes round behind you when you leave it alone
          const mx = deadzone(pad.moveX), mz = -deadzone(pad.moveY);
          if (orbiting && !wheelOpen && !talking && !ordering && !downed && pad.run) yaw += walkView.step(mx, mz, dt); // (running only: walking, you may be on a wall's top, going straight along it)
          const [right, forward] = impairment.move(mx, mz, dt);
          swimming = !indoors && swimHere(walker.pos.x, walker.pos.z).swimming;
          if (canopyUp() && obstacles && streetProps?.trees.snag(obstacles,walker.pos) && onFoot.snag())
            say(t("Parachute caught · cut away to drop"));
          const chute = onFoot.chute();
          onFoot.fastLanding = god.on;
          onFoot.limp = !!downed;
          onFoot.vehicleRules(god);
          onFoot.step(walker, { forward, right, run: pad.run, jump: pad.jump, swimming, superJump: god.on && god.superJump, moonGravity: god.on && god.moonGravity, indoors: !!indoors, pace: high.pace * (god.on ? god.walkPace : 1) * (swimming ? SWIM_PACE : wading() ? 0.45 : 1) }, yaw, dt, floorHere,
            (x, z, over) => (indoors ? keepInRoom(x, z, WALKER_RADIUS, indoors.building.points, indoors.plan.walls) : solidAt(x, z, WALKER_RADIUS, over ? "hop" : false)));
          // coming down too hard on your feet hurts, and from high enough it kills
          const hit = onFoot.harm();
          if (hit > 0) combat?.hurt(hit, clockNow, "Fell");
          if (chute === "packed" && canopyUp()) say(t("Parachute open"));
          // (in the air from a jump, over a fence: fences aren't in your way)
          const hopping = !walker.grounded && walker.pos.y - floorHere(me.x, me.z) > HOP_CLEAR;
          const clear = indoors ? keepInRoom(me.x, me.z, WALKER_RADIUS, indoors.building.points, indoors.plan.walls) : solidAt(me.x, me.z, WALKER_RADIUS, hopping ? "hop" : false);
          me.x = clear.x;
          me.z = clear.z;
        }
        prof.walk += Date.now() - w0;
        // over your right shoulder, looking where you aim, as the web game's follow camera; indoors, close
        // in over the shoulder and never through the walls or the ceiling
        const walkScale = walkZoom.step(dt, !!indoors);
        let c: THREE.Vector3;
        // (what it follows: you a moment ago, over your shoulder; aiming, right with you)
        const trail = walkBehind.step(me, dt);
        const follow = new THREE.Vector3(trail.x, trail.y, trail.z).lerp(me, ads);
        const shoulder = SHOULDER * (SHOULDER_REST + (1 - SHOULDER_REST) * ads);
        if (indoors) {
          c = followCamera(me, yaw, Math.max(pitch, -0.6), INDOOR_DISTANCE * walkScale, SHOULDER * 0.4 * ads);
          c.lerp(new THREE.Vector3(me.x, c.y, me.z), 1 - clearToWalls(me, c, indoors.plan.walls)); // (never in the next room)
          const held = keepInRoom(c.x, c.z, 0.15, indoors.building.points, indoors.plan.walls);
          c.x = held.x;
          c.z = held.z;
          c.y = Math.min(c.y, me.y + INDOOR_HEIGHT);
        } else if (riding && ridingCar && ridingSeat) {
          const rc = ridingCamera(ridingCar, ridingSeat, yaw, pitch); // (in the carriage, never out of it)
          c = new THREE.Vector3(rc.x, rc.y, rc.z);
        } else if (boatSeat && boating >= 0) {
          // in a boat: behind and over it, not through a quay, a wall or a bank behind it (as the web game's)
          const b = theBoats().list[boating].boat;
          c = theBoats().camera(boating, yaw, pitch, zoom.boat.step(dt));
          const over = { x: b.x, y: b.y + 1.5, z: b.z };
          const held = holdClear(over, c, boatReach, cameraProbe(true), dt);
          boatReach = held.reach;
          tight = held.close;
          c.set(held.x, held.y, held.z);
        } else {
          // (riding a bus or coach: behind and over it, as the web game's; on foot over your shoulder)
          c = onBus !== undefined ? chaseCamera(me, yaw, pitch, RIDE_DISTANCE * zoom.bus.step(dt), RIDE_LIFT) : followCamera(follow, yaw, pitch, FOLLOW_DISTANCE * walkScale, shoulder);
          c.y = Math.max(c.y, floorAt(c.x, c.z) + CAMERA_CLEARANCE); // never under the ground
          // not through what's behind you, as the web game's (not under a parachute: what's far below isn't behind you)
          const head = { x: me.x, y: me.y + 1.6, z: me.z };
          const held = holdClear(head, c, canopyUp() ? 1 : camReach, canopyUp() ? {} : cameraProbe(true), dt);
          camReach = held.reach;
          tight = held.close;
          c.set(held.x, held.y, held.z);
        }
        cam = c;
        const dir = lookDirection(yaw, pitch);
        target = { x: c.x + dir.x, y: c.y + dir.y, z: c.z + dir.z };
        // what you could do here
        const near = Math.hypot(car.x - me.x, car.z - me.z) < REACH;
        const dealer = street ? nearestDealer(street, me.x, me.z) : undefined;
        const dealerLine =
          dealer === undefined ? "" : t(`E: buy ${substance(dealerOffer(dealer)).name} · ${wallet.cash === 0 ? "free" : `£${PRICES[dealerOffer(dealer)]}`}`).replace(/^E:/, "Y:");
        const steal = (town?.traffic.poses() ?? []).some((p) => Math.hypot(p.x - me.x, p.z - me.z) < STEAL_REACH);
        const bike = bikes.some((b) => b.mesh.visible && Math.hypot(b.x - me.x, b.z - me.z) < BIKE_REACH);
        const door = !indoors && !!doorNear(me.x, me.z, buildings);
        const plane = !indoors && !!airport && !!planeInReach(airport.fleet, me.x, me.y, me.z);
        // the reservoir's gate; a train stood at a station (its next stop and fare); the bar, indoors (as the web game's)
        const atGate = !indoors && zone.nearGate(me.x, me.z);
        const boardable = trainService && !riding
          ? trainService.trains.findIndex(({ t: tr }, i) => !!tr.at && tr.waiting > 0 && [0, 1].some((c) => {
              const p = trainService!.pose(i, c);
              return besideCar(p, me.x, me.z);
            }))
          : -1;
        const trainLine = (() => {
          if (boardable < 0) return "";
          const tr = trainService!.trains[boardable].t;
          const ahead = trainService!.stations.filter((st) => (st.along - (tr.along + tr.dir * 2)) * tr.dir > 1);
          const to = tr.dir === 1 ? ahead[0] : ahead[ahead.length - 1];
          return t(`E: train to ${to?.name ?? "the end of the line"} · £${TRAIN_FARE.toFixed(2)}`).replace(/^E:/, "Y:");
        })();
        const barLine = indoors?.pub?.bar && !ordering && Math.hypot(me.x - indoors.pub.bar.x, me.z - indoors.pub.bar.z) < 2.6 ? t("C: order").replace(/^C:/, "B:") : "";
        const busLine = (() => {
          if (onBus !== undefined || riding || mode !== "walk" || !coaches) return "";
          const k = coaches.standingNear(me.x, me.z, 7);
          if (k === undefined) return "";
          return t(`E: ${coaches.coaches[k].bus ? "bus" : "coach"} to ${coaches.nextStop(k) ?? "the end of the route"} · £${BUS_FARE.toFixed(2)}`).replace(/^E:/, "Y:");
        })();
        const boatNear = boating < 0 && mode === "walk" && !indoors && !riding && onBus === undefined ? theBoats().near(me.x, me.z) : -1;
        if (hintFor <= 0) hint = downed ? "" : boating >= 0 ? t("Y: get out") : riding || onBus !== undefined ? rideHint() : boatNear >= 0 ? t(`Y: get in the ${BOATS[theBoats().list[boatNear].boat.kind].name}`) : busLine ? busLine : atGate ? t(zone.hint()).replace(/^E:/, "Y:") : trainLine ? trainLine : barLine ? barLine : dealerLine ? dealerLine : indoors ? "" : plane ? t("E: fly").replace(/^E:/, "Y:") : bike ? t("Y: ride") : steal ? t("Y: steal car") : door ? t("Y: go in") : near ? t("Y: get in") : "";
      }
      hintFor -= dt;
      // the figure walks with you, and the car sits on its springs, as the web game draws them
      const dx = me.x-lastX, dz = me.z-lastZ;
      const moved = Math.hypot(dx,dz);
      lastX = me.x;
      lastZ = me.z;
      figure.group.visible = mode === "walk" && onBus === undefined; // (on the train, sat in your seat)
      ejectionSeat.visible = onFoot.ejecting();
      canopy.visible = canopyUp();
      showJetpack(jetpack, onFoot.pack.worn, onFoot.pack.lit, clockNow);
      for (const b of bikes) if (b.slide) slideBike(b, dt, floorAt, (x, z) => (obstacles ? resolve(x, z, 0.4, obstacles) : { x, z }));
      figure.group.rotation.y = yaw;
      if (downed && mode === "walk") {
        onFoot.limp = true;
        figure.group.position.set(me.x, me.y, me.z);
        figure.animate(0);
        onFoot.pose(figure, yaw, dt);
      } else if (riding && ridingSeat) {
        // sat in your seat on the train
        figure.group.position.set(ridingSeat.x, ridingSeat.y - SEATED_DROP, ridingSeat.z);
        figure.group.rotation.y = ridingSeat.heading;
        figure.seat();
      } else if (boatSeat) {
        // sat in your boat
        figure.group.position.set(boatSeat.x, boatSeat.y - SEATED_DROP, boatSeat.z);
        figure.group.rotation.y = boatSeat.heading;
        figure.seat();
      } else if (swimming && mode === "walk") {
        // swimming: lying in the water, its back at the surface, the arms going round (slowly, treading water)
        stroke += dt * (moved > 1e-4 ? 4 : 1.5);
        figure.group.position.set(me.x, me.y + SWIM_LIFT, me.z);
        figure.swim(stroke);
      } else {
        figure.group.position.set(me.x, me.y, me.z);
        if (ejectionSeat.visible) figure.seat();
        else if (canopyUp()) figure.glide(glideTime += dt);
        else {
          locomotion(dx,dz,dt,pitch,!orbiting || you!.attack,yaw);
          onFoot.pose(figure, yaw, dt);
        }
      }
      carMesh.position.set(car.x, car.y, car.z);
      if (!cycling) turnCarWheels(carMesh, car.speed * dt, car.steerAngle);
      carMesh.rotation.set(car.pitch + car.dive, car.heading, -(car.roll + car.lean));
      carShade(carMesh,floorAt,!cycling,town?.roadIndex,carBody.scale);
      footShade(figure.group,floorAt,!swimming && !riding && !boatSeat && !canopyUp(),town?.roadIndex);
      // your back to a wall, the camera's where you are: it looks out as from your own eyes (as the web game's)
      inYou = !downed && figure.group.visible && insideYou(cam, me, inYou);
      if (inYou) figure.group.visible = false;
      // pedalling (as the web game's): the cranks turned by the distance ridden, the rider's feet on them
      if (cycling && mode === "drive") {
        const ridden = Math.abs(car.speed) * dt;
        pedals = crankAfter(pedals, ridden);
        spokes = wheelAfter(spokes, ridden);
        const shown = riderBikes.get(cycling.colour) ?? riderBikes.get(BIKE_COLOURS[0]);
        if (cycling.motor) {
          // on a motorbike: feet on the pegs, the wheels turning, leaning into the turns (items/motorbikes.ts)
          if (shown) turnMotorbike(shown, spokes);
          driver.ride(motorbikeTargets());
          if (dt > 0) {
            const turn = Math.atan2(Math.sin(car.heading - leanHeading), Math.cos(car.heading - leanHeading)) / dt;
            carMesh.rotation.z = leanInto(car.speed, turn);
          }
          leanHeading = car.heading;
        } else {
          if (shown) turnBike(shown, pedals, spokes);
          driver.ride(riderTargets(pedals));
        }
      } else if (mode === "drive") driver.sit();
      // nitrous: flames from the exhaust of whatever you're in, and the view widening as you surge (nitroFx.ts)
      {
        const burning = mode === "drive" ? !!car.boosting : mode === "pilot" ? !!ownPlane?.boosting : mode === "walk" && onFoot.pack.worn && onFoot.pack.boosting;
        showNitro(carBody, mode === "drive" && !cycling && burning, clockNow);
        if (cycling) {
          const shown = riderBikes.get(cycling.colour) ?? riderBikes.get(BIKE_COLOURS[0]);
          if (shown) showNitro(shown, burning, clockNow);
        }
        nitroZoom = nitroFov(nitroZoom, burning, dt);
      }
      if (mode==="drive") showCabin!(!cycling);
      driver.group.visible = mode === "drive" && !inside;
      lastCam = cam;
      // the shakes, and down on the ground for a moment after a trip
      {
        const [sx, sy] = impairment.shake();
        const far = Math.hypot(target.x - cam.x, target.y - cam.y, target.z - cam.z);
        target = { x: target.x + Math.cos(yaw) * sx * far, y: target.y + sy * far, z: target.z - Math.sin(yaw) * sx * far };
        const down = impairment.now().down;
        if (down > 0 && mode === "walk") cam = { ...cam, y: cam.y - Math.min(1, down) * 1.1 };
      }
      camera.position.set(cam.x, cam.y, cam.z);
      camera.lookAt(target.x, target.y, target.z);
      camera.updateMatrixWorld();
      const t1 = Date.now();
      // where you are: flying the free camera, the camera (as the web game's controls.player()): the map, the
      // world streamed in, the town and the place name follow it, not the figure left standing below
      const at = mode === "fly" ? { x: flyAt.x, y: floorAt(flyAt.x, flyAt.z), z: flyAt.z } : me;
      const place = t(districtAt(places, at.x, at.z, at.y));
      followWaypoint(at, dt, say, mode === "pilot"); // (where the place name is of: you, your car, your aircraft, the free camera)
      const t2 = Date.now();
      prof.move += t1 - t0;
      prof.place += t2 - t1;
      if (++prof.n === 1800) {
        console.log(`player: move ${(prof.move / 1800).toFixed(2)} ms (coast ${(prof.coast / 1800).toFixed(2)}, walk ${(prof.walk / 1800).toFixed(2)}), place ${(prof.place / 1800).toFixed(2)} ms a frame`);
        prof.move = prof.place = prof.coast = prof.walk = prof.n = 0;
      }
      // you're where your car is while you drive it (so getting out is a step from there, not from where you got in)
      if (mode === "drive") lastWalkerAt = { x: car.x, z: car.z };
      return {
        x: at.x,
        y: at.y,
        z: at.z,
        yaw,
        pitch,
        camera: { x: cam.x, y: cam.y, z: cam.z },
        target,
        treeFalls: streetProps?.trees.data,
        paneHits: damagedPanes[3] ? damagedPanes : undefined,
        beamYaw: mode === "drive" && !cycling ? car.heading : undefined,
        beamPitch: car.pitch + car.dive,
        place,
        mode,
        mph: mode === "drive" ? Math.abs(car.speed) * MPH : 0,
        nitroTank: mode === "drive" ? (car.nitrous ?? 1) : mode === "pilot" && ownPlane ? (ownPlane.nitrous ?? 1) : mode === "walk" && onFoot.pack.worn ? onFoot.pack.nitrous : -1,
        nitroOn: mode === "drive" ? !!car.boosting : mode === "pilot" ? !!ownPlane?.boosting : mode === "walk" && onFoot.pack.worn && onFoot.pack.boosting,
        // what you've taken: the view sways, and its colours change (the web game's canvas filter)
        up: planeUp,
        roll: planeRoll + Math.sin(clockNow * 1.1) * 0.035 * Math.min(1, high.wobble + drunkWobble(drunk)),
        sceneScale,
        fovScale: (mode==="fly" ? zoom.free.step(dt) : 1) * (aimZoom + (Math.sin(clockNow * 0.6) * 5 * Math.min(1, high.wobble + drunkWobble(drunk))) / 60) * nitroZoom * driveWide,
        near: inside ? 0.05 : riding ? RIDING_NEAR : mode === "walk" && Math.hypot(cam.x-me.x,cam.z-me.z)<1.7 ? 0.12 : tight ? CLOSE_NEAR : 0.5,
        scope,
        wheel: wheelOpen && combat
          ? {
              slots: combat.slots().map((sl) => ({
                label: t({ melee: "Melee", pistol: "Pistols", shotgun: "Shotguns", smg: "SMGs", rifle: "Rifles" }[sl.slot]),
                weapon: sl.weapons.length ? t(WEAPONS.find((w) => w.id === sl.chosen)?.name ?? "") : "—",
                more: sl.weapons.length > 1 ? `${sl.weapons.indexOf(sl.chosen ?? "") + 1} of ${sl.weapons.length} · D-pad` : "",
                empty: sl.weapons.length === 0,
              })),
              hover: wheelPick(wheelX, wheelY, SLOTS.length) ?? -1,
              current: t(WEAPONS.find((w) => w.id === combat!.current().id)?.name ?? ""),
            }
          : undefined,
        drink: drunk.units >= 0.5 ? t(`Drink: ${drunk.units.toFixed(1)} units${drunkWobble(drunk) > 0.5 ? " (steaming)" : drunkWobble(drunk) > 0 ? " (merry)" : ""}`) : "",
        filter: cssFilter(impairment.filter() ? (high.filter === "none" ? impairment.filter() : `${high.filter} ${impairment.filter()}`) : high.filter),
        talk: recovering
          ? (() => {
              const lines = recoveryLines(wallet.cash);
              return { say: t(lines[0]).replace(/^"|"(?= \()/g, ""), choices: lines.slice(1).map((l) => t(l.replace(/^\d\. /, ""))), pick: recovering.pick };
            })()
          : ordering
          ? {
              say: t(`What can I get you? (you have £${wallet.cash.toFixed(2)})`),
              choices: [...DRINKS.map((d) => `${t(d.name)}  £${d.price.toFixed(2)}`), t("That's all")],
              pick: ordering.pick,
            }
          : talking ? { say: t(talking.tree[talking.node].say), choices: talking.tree[talking.node].choices.map((c) => t(c.text)), pick: talking.pick } : undefined,
        vehicle: mode === "pilot" && ownPlane
          ? t(`Your ${AIRCRAFT[ownPlane.kind].name} · ${Math.round(ownPlane.speed * 1.944)} kn · ${Math.round((ownPlane.y - floorAt(ownPlane.x, ownPlane.z)) * 3.281)} ft · throttle ${Math.round(ownPlane.throttle * 100)}%`) + nitrousText(ownPlane, t) + fuelText(ownPlane)
          : mode === "drive" ? `${carYear} ${t(cycling ? (cycling.motor ? "motorbike" : "bicycle") : CAR_KINDS[kind].name)} · ${car.damage >= 100 ? t("wrecked") : `${t("damage")} ${Math.round(car.damage)}%`}${nitrousText(car, t)}${fuelText(car)}` : boating>=0 ? fuelText(theBoats().list[boating].boat) : mode === "walk" && onFoot.pack.worn ? "Jetpack" + nitrousText(onFoot.pack, t) + fuelText(onFoot.pack) : "",
        hint: keyedHint(hint, keyboardLast),
        panel: timetable ?? "",
      };
    },
  };
}

/** A word for going down, in the chosen language. */
export const goneDown = (r: number, language: Lang) => wastedWord(r, language);

/** The clock, the weather and the light: the web game's own. */
/** The clock, once the sky's made (the trains run to it). */
let skyClock: Clock | undefined;
/** The trains, once the railway's read. */
let trainService: ReturnType<typeof createTrainService> | undefined;
/** The railway, its bus stops (the poles and who's waiting are in the captured scenery), the departure
 * boards and the replacement coaches: the web game's own (world/busService.ts). */
let railway: Railway | undefined;
let busStops: BusStop[] = [];
let boardAt: { name: string; x: number; y: number; z: number; facing: number }[] = [];
let coaches: ReturnType<typeof createCoaches> | undefined;

/** The railway (the bake's railway-built.json): the web game's own trains, to its timetable. */
export function createTrains(railJson: unknown, hostFloor: FloorAt) {
  const floorAt = onDecks(hostFloor);
  const rail = parseRailway(railJson);
  // the line's own heights, baked every 2 m (x, z, height): the nearest, by a 10 m grid
  const h = (railJson as { heights?: number[] }).heights ?? [];
  const grid = new Map<string, number[]>();
  for (let i = 0; i + 2 < h.length; i += 3) {
    const key = `${Math.floor(h[i] / 10)}_${Math.floor(h[i + 1] / 10)}`;
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
  }
  const railHeight = (x: number, z: number) => {
    let best = -1, bestD = Infinity;
    const cx = Math.floor(x / 10), cz = Math.floor(z / 10);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++)
        for (const k of grid.get(`${i}_${j}`) ?? []) {
          const d = (h[k] - x) ** 2 + (h[k + 1] - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        }
    return best >= 0 ? h[best + 2] : floorAt(x, z);
  };
  nearbyTracks = branchTracks(movers,railJson,railHeight,groundIn);
  trainService = createTrainService(rail, railHeight, (car) => movers.add(car));
  railway = rail;
  const ground = (x: number, z: number) => Math.max(floorAt(x, z), look.SEA_LEVEL);
  // centred where the web game's board is (1.7 m up its posts), on the floor there: the platform's top, where
  // it stands on one (the posts, from the scenery capture, stand on it too)
  boardAt = boardSpots(rail).map((b) => ({ ...b, y: ground(b.x, b.z) + 1.7 }));
  if (town && you) {
    busStops = placeBusStops(rail.stations, you.places, town.traffic.driveGraph, ground, () => {}).stops;
    busRoute = stopsInOrder(busStops, rail);
    coaches = createCoaches(() => town!.traffic.driveGraph, ground, (o) => movers.add(o));
  }
  return rail.stations.length;
}

export function createSky(minutes = 9 * 60, day = today()) {
  const clock: Clock = { minutes, day };
  skyClock = clock;
  const weather = newWeather();
  skyWeather = weather;
  return {
    /** Advance `dt` seconds, and say how the world is lit and what the clock says. */
    tick(dt: number, rand: () => number = Math.random) {
      dt *= slowTime;
      stepClock(clock, dt * (god.on ? god.timeScale : 1));
      holdWeather(weather, god.on && god.weather !== "any" ? god.weather : undefined, rand);
      stepWeather(weather, dt, rand, clock.day); // (a fresh number for each choice: which weather next, and for how long)
      // natural disasters: a one-in-a-hundred chance each game hour, as the web game's
      if (layer !== weatherLayer(appearance,weather.kind)) dressPlayer(appearance);
      const driving = you && you.controls.mode() === "drive" ? you.controls.car() : undefined;
      const now = disasters.step((clock.day ?? 0) * 1440 + clock.minutes, dt, Date.now(), { weather, car: driving, habit });
      floodRise = now.floodRise;
      flashing = !!now.lightning;
      const light = lightingAt(clock.minutes, weather);
      const fogNow = fogModel(light.fog, light.night);
      const sun = sunAt(clock.minutes);
      const kind = weather.blend >= 1 ? weather.kind : weather.next;
      return {
        minutes: clock.minutes,
        time: clockText(clock.minutes),
        date: t(dateText(clock.day ?? day)),
        weather: t({ clear: "Clear", cloudy: "Cloudy", rain: "Rain", fog: "Fog", snow: "Snow", thunderstorm: "Thunderstorm" }[kind]),
        moon: light.night > 0.5 ? t(moonPhase(clock.day ?? day, clock.minutes).name) : "",
        sun: { x: sun.x, y: sun.y, z: sun.z },
        sunStrength: light.sun,
        ambient: light.ambient,
        fog: light.fog,
        // haze and fog as the air makes them (world/fog.ts, the web game's): the extinction at sea level and
        // how quickly it thins with height
        fogBeta: fogNow.beta,
        fogHeight: fogNow.height,
        rain: light.rain,
        cover: light.cover,
        night: light.night,
        lampsOn: light.lampsOn,
        floodRise: now.floodRise,
        quake: now.quake,
        lightning: now.lightning,
      };
    },
    setTime: (m: number) => (clock.minutes = m),
  };
}

/**
 * What's sounding this frame, for the host's mixer: the shared hearing's voices, packed (audio/hear.ts packVoices).
 * `paused`: the menu's up; `away`: another window's in front of the game's.
 */
export function soundFrame(dt: number, paused: boolean, away: boolean): Float32Array {
  const mine = you?.heard();
  if (!mine) return packVoices([]);
  const light = skyWeather ? lightingAt(skyClock?.minutes ?? 12 * 60, skyWeather) : undefined;
  const v = combat?.view();
  return packVoices(hearing.step({
    ...mine,
    minutes: skyClock?.minutes ?? 12 * 60,
    paused,
    volume: away && !settings.soundAway ? 0 : settings.volume,
    ambience: settings.ambience, engines: settings.engines, effects: settings.effects,
    indoors,
    sea: look.SEA_LEVEL + floodRise,
    traffic: town && { vehicles: town.traffic.vehicles, poses: town.traffic.poses() },
    trains: trainService?.trains.flatMap((tr) => (tr.done ? [] : [{ of: tr, x: tr.cars[0].position.x, y: tr.cars[0].position.y, z: tr.cars[0].position.z, speed: tr.t.speed }])),
    buses: coaches?.coaches.flatMap((c) => (c.done ? [] : [{ of: c, x: c.mesh.position.x, y: c.mesh.position.y, z: c.mesh.position.z, speed: c.wait > 0 ? 0 : COACH_SPEED }])),
    flights: airport?.flights.filter((f) => f.mesh.visible).map((f) => f.plane),
    wanted: v?.wanted ?? 0,
    health: v?.health ?? 100,
    down: !!downed,
    cash: wallet.cash,
    police: v?.wanted ? officers() : [],
    fires: airport?.fires ?? [],
    rain: skyWeather?.kind === "snow" ? 0 : light?.rain ?? 0, // (snow falls without a sound)
    storm: skyWeather?.kind === "thunderstorm",
    lightning: flashing,
  }, dt * slowTime));
}

let consoleAsked = false;
/** True once, after the menu's "Command console" is chosen: the host then asks for a line. */
export function wantsConsole(): boolean {
  const asked = consoleAsked;
  consoleAsked = false;
  return asked;
}

/** Run a console line (the web game's commands, game/runCommand.ts): what it says back, a line each. */
export function command(line: string): string {
  if (!you || !combat) return "";
  const me = you;
  const fight = combat;
  return runCommand(line, {
    travelTo: (to,label) => {
      if (region().id === to) {
        me.controls.respawn(walkingStart().x,walkingStart().z);
        parkAtStart();
        return true;
      }
      const joined = joins.find((j) => j.region === to);
      if (joined) {
        const at = PACKS[to].walkStart ?? PACKS[to].start;
        me.controls.respawn(at.x + joined.x, at.z + joined.z);
        return true;
      }
      return setOff(to, { kind: "walk", out: 0, height: 0 }, label);
    },
    teleport: (x, z) => me.controls.respawn(x, z),
    spots: () => [
      ...me.places.places,
      ...(trainService?.stations ?? []).map((st) => ({ name: `${st.name} station`, x: st.x, z: st.z })),
      ...(airport && airfieldData ? [{ name: region().airfield?.name ?? "Airfield", x: airport.apron.x, z: airport.apron.z }] : []),
    ],
    spawn: (kind) => me.spawn(kind),
    combat: fight,
    habit,
    wallet,
    clock: {
      get minutes() {
        return skyClock?.minutes ?? 0;
      },
      set minutes(m: number) {
        if (skyClock) skyClock.minutes = m;
      },
    },
    weather: skyWeather,
    disaster: startDisaster,
    debug: { god: () => god, set: setGod, drunk, repairCar: me.repairCar },
    god: { on: () => god.on, set: (on) => (on && setGod("infiniteHealth")(true), setGod("on")(on)) }, // (as the web's: nothing hurts you)
    refuel: me.refuel,
    fly: () => me.fly(),
    keys: consoleKeys ? { take: "T to choose it, G to take it", walk: "F to walk again" } : { take: "RB to choose it, X to take it", walk: "− to walk again" },
  })
    .map((l) => t(l))
    .join("\n");
}

/** The Switch's buttons, for the Controls page. */
const SWITCH_CONTROLS: [string, string][] = [
  ["Left stick", "move"],
  ["Right stick", "look"],
  ["L-stick click (hold)", "run"],
  ["A", "jump"],
  ["B", "talk; in a conversation, D-pad and A choose; at the bar, order"],
  ["Y", "use: a door, your car, a bike, an aircraft, a train, the reservoir gate; buy from a dealer; take a car from the traffic"],
  ["ZR (on foot)", "punch or shoot"],
  ["ZL (on foot, a gun in hand)", "aim down the sights"],
  ["L (hold)", "the weapon wheel (time slows): right stick points, D-pad changes the weapon"],
  ["D-pad left / right", "the previous or next weapon"],
  ["R", "choose what to take"],
  ["X", "take it, on foot, driving or flying (on foot with a gun in hand: reload, unless R has just chosen)"],
  ["ZR / ZL (driving)", "accelerate / brake and reverse"],
  ["Left stick (driving)", "steer; A: handbrake"],
  ["ZR / ZL (flying)", "throttle up / down"],
  ["Left stick (flying)", "back lifts the nose; left and right roll"],
  ["Y (moving)", "bail out of anything, at any speed"],
  ["A (falling)", "open the parachute; Y cuts it away"],
  ["A (jetpack on)", "hold to rise; L-stick click: fast"],
  ["R-stick click", "bring your car to the nearest road (written off: the garage)"],
  ["D-pad up", "the large map"],
  ["D-pad down", "the timetable for the nearest station or bus stop"],
  ["−", "fly freely; again, walk from right there"],
  ["A / B (flying freely)", "up / down; L-stick click: fast"],
  ["+", "this menu"],
  ["D-pad, A, B", "move about the menu, choose, back"],
];

/**
 * The pause menu: the web game's own pages and moving about them (src/ui/menuModel.ts), the Options it
 * shares with the web game, and the port's Controls, About and Quit. The port draws `view()` and sends
 * the buttons pressed to `command()`.
 */
/** Where a new game starts in the region, for the native host (world metres): its walking start, else its view's. */
export function regionStart(): [number, number] {
  const s = region().walkStart ?? region().start;
  return [s.x, s.z];
}

/** The menu, its about page saying what the game is (the region's) and what the host adds (the data's licences). */
export function createMenu(hostAbout: string, worlds = "gogledd-cymru leicestershire") {
  installedRegions = new Set(worlds.split(" "));
  const about = `${region().about ?? `An open world: ${region().names.en}.`}\n${hostAbout}`;
  const model = createMenuModel();
  model.onSound((name) => hearing.ui(name));
  let quit = false;
  const options = addOptions(model, settings, () => keep(SETTINGS_KEY, JSON.stringify(settings)), () => keep(LANG_KEY, lang()));
  {
    // the renderer (docs/eryri.md): the host swaps it as soon as it's chosen, nothing reloaded
    const ui = model.uiFor(options);
    const keepVideo = () => keep(NATIVE_VIDEO_KEY, JSON.stringify(video));
    ui.cycle<NativeEngine>("Rendering Engine", ["classic", "eryri"], (v) => (v === "eryri" ? "ERYRI (Default)" : "Classic"), () => video.engine, (v) => ((video = { ...video, engine: v }), keepVideo()));
    ui.slider("Render distance", 0.5, 1.5, 0.05, () => video.distance ?? 1, (distance) => {
      video = { ...video, distance };
      keepVideo();
    }, (v) => Math.round(v * 100) + "%");
    ui.cycle<0 | 30 | 60>("Adaptive resolution", [0, 30, 60], (v) => v ? v + " fps" : "off", () => video.target ?? 0, (target) => {
      frameBudget.reset();
      video = { ...video, target };
      keepVideo();
    });
    ui.cycle<1 | 2 | 4>("Texture quality (ERYRI)", [1, 2, 4], (v) => ({ 1: "full", 2: "half", 4: "quarter" })[v], () => video.textures, (v) => ((video = { ...video, textures: v }), keepVideo()));
  }
  model.addSection("Debug", (ui) =>
    buildGodMode(ui, {
      god: () => god,
      set: setGod,
      clock: {
        get minutes() {
          return skyClock?.minutes ?? 0;
        },
        set minutes(m: number) {
          if (skyClock) skyClock.minutes = m;
        },
      },
      combat: {
        view: () => combat?.view() ?? { health: 100 },
        setHealth: (h: number) => combat?.setHealth(h),
        give: (id: string) => combat?.give(id) ?? false,
      },
      habit,
      wallet,
      drunk,
      say: (text) => you?.say(t(text)),
      close: () => model.close(),
      spawn: (kind) => you?.spawn(kind) ?? "",
      repairCar: () => you?.repairCar(),
      disaster: () => {
        const kinds = ["surge", "earthquake", "gale"] as const;
        startDisaster(kinds[Math.floor(Math.random() * 3)]);
      },
      teleport: {
        targets: () => [
          ...(region().spots ?? []),
          ...(you?.places.places ?? []).filter((p) => p.kind === "town" || p.kind === "village" || p.kind === "hamlet").map((p) => ({ name: p.name, x: p.x, z: p.z })),
          ...(trainService?.stations ?? []).map((st) => ({ name: `${st.name} station`, x: st.x, z: st.z })),
        ],
        go: (target) => {
          you?.controls.respawn(target.x, target.z);
          you?.say(t(`Arrived at ${target.name}`));
        },
      },
    }),
  );
  const controls = model.makePage("controls", "Controls");
  const cui = model.uiFor(controls);
  for (const [k, v] of SWITCH_CONTROLS) cui.note(() => `${t(k)}: ${t(v)}`);
  const aboutPage = model.makePage("about", "About & Credits");
  model.uiFor(aboutPage).note(about);
  let restart = "";
  gameMenu(model, games, () => !!saveGame(true), () => god, r => { restart = r; leftForAnother = true; }, r => worlds.split(" ").includes(r));
  const portrait = characterMenu(model, () => appearance, dressPlayer);
  garageMenu(model,garage,habit,()=>parked(),k=>selectCar(k));
  model.linkLast("Controls…", "controls");
  model.linkLast("About & Credits…", "about");
  model.linkAction("Command console…", () => {
    consoleAsked = true; // the host asks for a line (the Switch's own keyboard) and runs it with command()
    model.close();
  });
  model.linkAction("Quit Game", () => (quit = true));
  return {
    turn(travel: number, x: number, y: number, dt: number) {
      const preview = portrait(travel, deadzone(y)*dt, deadzone(x)*dt);
      if (preview && mannequin) {
        mannequin.rotation.y = preview.angle;
        mannequin.userData.previewHead.rotation.y = preview.headYaw;
        mannequin.userData.bend?.();
        mannequin.userData.advanceHair?.(dt,0,0);
      }
      return preview?.zoom ?? 0;
    },
    /** "toggle" (+), "back" (B), "choose" (A), "up", "down", "left", "right"; and a mouse's: "focus:N" (the
     * button at place N), "slide:F" (the highlighted slider to F of its way, 0 to 1). */
    command(name: string) {
      if (name === "toggle") return model.isOpen() ? model.close() : model.open();
      if (!model.isOpen()) return;
      if (name.startsWith("focus:")) return model.focusAt(Number(name.slice(6)));
      if (name.startsWith("slide:")) {
        const item = model.focused(), s = item?.slider;
        if (item && s) model.setSlider(item, s.min + (s.max - s.min) * Math.max(0, Math.min(1, Number(name.slice(6)))));
        return;
      }
      if (name === "back") model.back();
      else if (name === "choose") model.choose();
      else if (name === "up") model.move(-1);
      else if (name === "down") model.move(1);
      else if (name === "left") model.adjust(-1);
      else if (name === "right") model.adjust(1);
    },
    /** What to draw, as JSON: the page showing (or none), its buttons, which is highlighted, and whether to quit. */
    view(): string {
      const page = model.current();
      const preview = portrait();
      if (mannequin) {
        mannequin.visible = !!preview;
        if (preview) {
          mannequin.rotation.y = preview.angle;
          mannequin.userData.previewHead.rotation.y = preview.headYaw;
        }
      }
      const focused = model.focused();
      return JSON.stringify({
        open: !!page,
        quit, restart, portrait: preview ? preview.view + 1 : 0, zoom: preview?.zoom ?? 0,
        title: page ? t(page.title) : "",
        h1: !!page?.h1,
        grid: !!page?.grid,
        items: (page?.items ?? []).map((i) => ({
          kind: i.kind,
          text: i.text(),
          // Give controls that consume Left/Right their own row, so every
          // value remains reachable with the D-pad.
          wide: !!(i.wide || i.slider || i.step),
          done: !!i.done,
          focused: i === focused,
          at: i.slider ? (i.slider.get() - i.slider.min) / (i.slider.max - i.slider.min) : -1,
        })),
      });
    },
  };
}

/** Figures drawn at once on the Switch: the people nearest you (the web game draws everyone within range). */
const PEOPLE_SLOTS = 80;
/** How often (seconds) who's near is worked out again. */
const PEOPLE_REFRESH = 0.5;

/** Meshes lit after dark by the web game's own clock (trainService), which natively glow by the shader's night. */
const GLOWS_AFTER_DARK = new Set(["ceilingLights", "trainWindows"]);
/** A shape to draw many of: its arrays, colour (sRGB hex) and whether it glows after dark. */
type Shape = { look: string; detailKind: number; roughness: number; metalness: number; name: string; position: Float32Array; normal: Float32Array; index?: Uint32Array; hex: number; glow: number; colour?: Float32Array; twoSided?: number; bone?: Uint8Array; share?: Float32Array };
const shapeOf = (m: THREE.InstancedMesh, glow = 0): Shape => meshShape(m, glow);
export function meshShape(m: THREE.Mesh, glow = 0): Shape {
  const g = m.geometry.index ? m.geometry : m.geometry;
  const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
  return {
    name: m.name,
    look: mat?.userData?.worldLook ?? "",
    detailKind: mat?.userData?.detailKind ?? 0,
    roughness: mat?.roughness ?? 1,
    metalness: mat?.metalness ?? 0,
    position: g.getAttribute("position").array as Float32Array,
    normal: g.getAttribute("normal").array as Float32Array,
    index: g.getIndex() ? new Uint32Array(g.getIndex()!.array) : undefined,
    hex: mat?.color ? mat.color.getHex() : 0xffffff,
    // (a carriage's ceiling lights and its lit window band: glowing after dark, even sent by day, when they weren't lit yet)
    glow: glow || (mat?.emissive && mat.emissive.getHex() !== 0) || GLOWS_AFTER_DARK.has(m.name) ? 1 : 0,
    // seen from either face (three.js's DoubleSide): drawn so natively too, not culled to an open box
    twoSided: mat?.side === THREE.DoubleSide ? 1 : 0,
    // its vertex colours, where the material uses them (a bike's frame and tyres: without them, all white)
    ...(mat?.vertexColors && g.getAttribute("color")?.itemSize === 3 ? { colour: new Float32Array(g.getAttribute("color").array) } : {}),
    ...vertexCodes(g), // (its scan, or its window: skins.ts)
    // the four bones each point goes with, and its share of each (ports/core/src/body.cpp)
    ...((m as THREE.SkinnedMesh).isSkinnedMesh ? { bone: new Uint8Array(g.getAttribute("skinIndex").array), share: g.getAttribute("skinWeight").array as Float32Array } : {}),
  };
}
/** An instanced mesh's matrices and colours this frame, for the port to draw. */
const instancesOf = (m: THREE.InstancedMesh) => ({
  matrices: (m.instanceMatrix.array as Float32Array).subarray(0, m.count * 16),
  colours: m.instanceColor ? (m.instanceColor.array as Float32Array).subarray(0, m.count * 3) : new Float32Array(m.count * 3).fill(1),
});

/**
 * The life of the place: the people walking the streets and the traffic on the roads, both the web
 * game's own (src/npc/pedestrians.ts, human.ts, items/dealers.ts, trafficSystem.ts), on the public roads
 * the bake wrote. Only the people near you are walked and drawn, in a fixed number of slots, each
 * dressed as themselves. `shapes()` once, then `step()` each frame: each shape's instances.
 */
export function createTown(given: Road[] | null, hostFloor: FloorAt, wooded?: (x:number,z:number,bare?:boolean)=>boolean) {
  // (a world in sectors: the held sectors' roads, merged already: relayerSectors)
  const roads = given ?? townRoads;
  const floorAt = onDecks(hostFloor);
  townRoads = roads;
  buildReservoirZone(); // (now the public lanes are known: the zone keeps clear of them, as the web game's)
  const people = createPeople(roads, floorAt);
  townPeople = people;
  const traffic = createTraffic(roads, (x, z, y) => floorAt(x, z, y));
  const ground = (x: number, z: number) => Math.max(floorAt(x, z), look.SEA_LEVEL);
  // Runtime scenery also works with existing packs. Share the mover distance cull.
  for (const span of region().suspensionSpans ?? []) {
    const bridge = suspensionBridge(span, ground);
    placedWhereItStands(bridge);
    movers.add(bridge);
  }
  finish(placeBikes(roads, ground));
  // the lamps' pools of light after dark, and the castles' floodlights (the web game's: lampPools.ts, floodlights.ts)
  hitPane = windowDamage(undefined, (x, y, z) => streetProps?.burst("glass", x, y, z));
  const wildlife = wooded && woodlandWildlife(o => movers.add(o), (x,z) => wooded(x,z)
    && !(town && onRoad(x,z,town.roadIndex)) && !(obstacles && insideAny(x,z,obstacles)), ground);
  birdContact = wildlife?.strike;
  const meadowEye = new THREE.Vector3();
  const groundCover = wooded && meadow(movers, {
    groundHeight: ground,
    coverAt: (x,z) => wooded(x,z,true) ? undefined : "grass",
    layersVersion: () => 0,
  }, (x,z) => !!(town && onRoad(x,z,town.roadIndex)) || !!(obstacles && insideAny(x,z,obstacles)) || wetAt(floorAt,x,z), 0.48, true);
  const roadsideDetail = roadside(o => movers.add(o), ground,
    (x,z) => wetAt(floorAt,x,z) || !!(obstacles && insideAny(x,z,obstacles)), () => video.engine === "eryri");
  const scenery = streetProps = streetDamage(o => movers.add(o), ground, false, () => settings.blood, at => hearing.play("timber", at));
  const pools = createLampPools((o) => movers.add(o), ground, scenery);
  function* furniture(roads: RoadIndex): Job {
    const list: Placed[] = [];
    yield* batches(buildings,100,some => {
      for (const p of placeClutter(some,2026)) {
        if (!fragile.has(p.id) || onRoad(p.x,p.z,roads)) continue;
        const free = buildingObstacles ? resolve(p.x,p.z,.4,buildingObstacles) : p;
        if (Math.hypot(free.x-p.x,free.z-p.z)<.05) list.push(p);
      }
    });
    scenery.setProps(list);
  }
  floodlights = createFloodlights((o) => movers.add(o), ground, (x, z) => !!buildingObstacles && insideAny(x, z, buildingObstacles));
  for (const box of castles) floodlights.round(box);
  pools.setRoads(roads);
  settleCar(); // (a new game's car, on the road near you now there are roads)
  // packets lie indoors too, a third of the houses with a door (the buildings are read before the town)
  loot = createLoot(ground);
  loot.hold(roads, buildings, (b) => floorLevel(b as Building, floorAt));
  airport = createAirport(airfieldData, ground, (o) => movers.add(o), (o) => movers.remove(o), clockNow);
  // the reservoir's gate, drawn (it was only ever its lock and its gap in the wall here), swung below
  gateMesh = zone.buildGate(ground);
  if (gateMesh) movers.add(gateMesh.group);
  for (const m of loot.meshes) movers.add(m);
  let dropSeed = 1;
  let resetHospitals = () => {};
  if (you) {
    const me = you;
    const hospitals = wakeHospitals(me.places, people.graph);
    resetHospitals = hospitals.reset;
    wakePoint = () => nearestOf(hospitals.list(), me.controls.player()) ?? nearbyStreet(people.graph, me.controls.player(), (x, z) => t(districtAt(me.places, x, z, ground(x, z))));
    combat = createCombat({
      scene: movers as unknown as THREE.Scene, // the shot tracers go in with the movers
      camera: me.camera,
      actors: people.peds,
      bases: () => me.places.places,
      aircraft: me.flying,
      graph: people.graph,
      crowd: people.crowdHook,
      groundHeight: ground,
      obstacles: () => obstacles,
      blood: (x, y, z) => scenery.burst("blood", x, y, z),
      wallImpact: at => { if (hitPane(at, 0, buildings, ground, true)) hearing.play("smash", at); },
      controls: me.controls as never,
      respawnAt: () => wakePoint!(),
      message: (text) => me.say(t(text)),
      sound: (name, at) => hearing.play(name, at),
      wasted: (cause, comeRound) => {
        // down: out of the car, the train, the room, the talk, straight away (as the web game's)
        if (you) {
          const here = you.controls.mode() === "drive" ? you.controls.car()! : you.controls.player(); // (where you went down)
          you.controls.respawn(here.x, here.z);
        }
        downed = { word: wastedWord(Math.random(), lang()), cause: t(cause), until: clockNow + WASTED_FOR, comeRound };
      },
      onKnockOut: (x, z) => dropCash(loot!.cashDrops, x, z, dropSeed++),
    });
    street = {
      people: people.peds,
      graph: people.graph,
      dealers: people.dealers,
      corners: people.corners,
      wallet,
      habit,
      combat,
      say: (text) => me.say(t(text)),
      mind: mindNow,
      now: () => clockNow,
      books: new Map(),
      named: people.named,
    };
  }
  town = { traffic, roadIndex: buildRoadIndex(roads, 256) };
  finish(furniture(town.roadIndex));
  finish(roadsideDetail.setRoads(roads, town.roadIndex));
  officers = () => people.peds.flatMap((p) => {
    if (!(p as Actor).police || p.down) return [];
    const at = pedestrianPose(p, people.graph);
    return [{ x: at.x, y: ground(at.x, at.z), z: at.z }];
  });
  townSetRoads = function* (next: Road[]) {
    townRoads = next;
    buildReservoirZone();
    yield;
    yield* people.setRoadsJob(next);
    resetHospitals(); // (the sectors held changed: their hospitals with them)
    yield;
    yield* traffic.setRoadsJob(next);
    yield* placeBikes(next, ground);
    yield* pools.setRoadsJob(next);
    if (loot) yield* loot.holdJob(next, buildings, (b) => floorLevel(b as Building, floorAt)); // (and what lies on them, and in their houses)
    town = { traffic, roadIndex: yield* roadIndexJob(next, 256) };
    yield* furniture(town.roadIndex);
    yield* roadsideDetail.setRoads(next, town.roadIndex);
  };

  let clockSeconds = 0;
  const timing = { people: 0, traffic: 0, combat: 0, all: 0, trains: 0, air: 0, rest: 0, out: 0, frames: 0 };
  return {
    shapes: (): Shape[] => [...people.parts.map((m) => shapeOf(m)), ...traffic.meshes.map((m, k) => shapeOf(m, k === 3 ? 1 : 0))],
    /** Advance `dt` seconds with you at (x, z), the camera at (camX, camZ), at `minutes` past midnight. */
    step(x: number, z: number, dt: number, minutes: number, camX: number, camZ: number, lampsOn: boolean) {
      dt *= slowTime;
      clockSeconds += dt;
      clockNow = clockSeconds;
      const tAll = Date.now();
      // the fight: what you asked for (an attack, another weapon slot), then everyone's reactions and the police
      if (combat && you) {
        if (you.attack && !downed) combat.attack(clockSeconds);
        if (you.pick) combat.select(you.pick);
        else if (you.slot) {
          const slots = combat.slots();
          const at = slots.findIndex((s) => s.slot === combat!.current().slot);
          for (let k = 1; k <= slots.length; k++) {
            const i = (at + (you.slot > 0 ? k : -k) + slots.length * 2) % slots.length;
            if (slots[i].weapons.length) {
              combat.select(i + 1);
              break;
            }
          }
        }
        const tc = Date.now();
        combat.update(dt, clockSeconds);
        timing.combat += Date.now() - tc;
        // what you have in hand, as the web game shows it
        const cur = combat.current();
        you.hold(cur.id, cur.slot !== "melee");
        // walking over what's lying about takes it
        if (loot && you.controls.mode() === "walk") {
          const me = you.controls.player();
          loot.collect(me.x, me.z, !!indoors, wallet, (id) => combat!.give(id), (id) => (habit.stash[id] += 1), (text) => you!.say(t(text)));
        }
        if (gateMesh) swingGate(gateMesh, zone.gate.open, dt); // (to where it's set, as the web game's)
        // walked off and left the reservoir gate open or unlocked: a reminder, once (as the web game's)
        {
          const me = you.controls.player();
          const left = zone.leftBehind(me.x, me.z);
          if (left) you.say(t(left));
        }
        // a dealer scared off their corner goes back to it once they've calmed down and you're not watching
        {
          const me = you.controls.player();
          for (const [i, c] of people.corners) {
            const p = people.peds[i];
            if (!p || p.down || p.mood || p.free || talking?.who === i) continue;
            const at = pedestrianPose(p, people.graph);
            if (Math.hypot(at.x - me.x, at.z - me.z) > 80 && Math.hypot(c.x - me.x, c.z - me.z) > 80) p.free = { ...c };
          }
        }
        if (downed && clockSeconds >= downed.until) {
          const back = downed.comeRound;
          downed = undefined;
          back();
        }
      }
      const t0 = Date.now();
      const walker = you?.controls.player();
      if (groundCover && walker) groundCover(meadowEye.set(walker.x, walker.y, walker.z),
        video.engine === "eryri" && you?.controls.mode() === "walk" && !mannequin?.visible, video.distance);
      scenery.update(x,z,dt,obstacles);
      roadsideDetail.update(x,z,video.distance);
      wildlife?.(x,z,dt);
      pools.update(x, z, lampsOn);
      floodlights?.update(x, z, lampsOn);
      people.step(x, z, dt);
      const t1 = Date.now();
      traffic.step({
        me: { x, z },
        camera: { x: camX, z: camZ },
        minutes,
        scale: god.on ? god.traffic : 1,
        inTheWay: [...people.positions(), { x, z }],
        dt,
        now: clockSeconds,
        lampsOn,
      });
      const t2 = Date.now();
      timing.people += t1 - t0;
      timing.traffic += t2 - t1;
      timing.frames++;
      timing.all += Date.now() - tAll;
      if (timing.frames === 1800) {
        const f = (v: number) => (v / 1800).toFixed(2);
        console.log(`town: people ${f(timing.people)} ms, traffic ${f(timing.traffic)} ms, combat ${f(timing.combat)} ms, all ${f(timing.all)} ms (before the trains); trains ${f(timing.trains)}, air ${f(timing.air)}, rest ${f(timing.rest)}, out ${f(timing.out)} ms a frame`);
        timing.people = timing.traffic = timing.combat = timing.all = timing.trains = timing.air = timing.rest = timing.out = timing.frames = 0;
      }
      // the trains: sent out by the timetable, run on along the line (drawn with the movers)
      const tTrains = Date.now();
      if (trainService && skyClock) {
        // what's due goes out; a coach by road for each one cancelled
        // (the signals work from where you are: the train you're riding, else you; signalling.ts, as the web game's)
        const viewer = riding ? trainService.pose(riding.train, 0) : you?.controls.player();
        for (const { svc, minutesIn } of trainService.dispatch(skyClock.day ?? 0, skyClock.minutes, viewer)) if (minutesIn < 30 && railway) if (coaches) outings.push(coaches.sendViaJob(svc.dir === 1 ? railway.stations : [...railway.stations].reverse(), svc.id, false));
        // the regular bus, both ways every hour (only what's just due, as the web game's)
        if (coaches && busRoute.length > 1) {
          if (busesSentTo < 0 || skyClock.minutes < busesSentTo || skyClock.minutes - busesSentTo > 30) busesSentTo = skyClock.minutes;
          for (const b of busesDue(skyClock.day ?? 0, busesSentTo, skyClock.minutes)) outings.push(coaches.sendViaJob(b.dir === 1 ? busRoute : [...busRoute].reverse(), b.id, true));
          busesSentTo = skyClock.minutes;
        }
        // (their ways worked out a millisecond or two a frame, one after another)
        for (const until = Date.now() + 2; outings.length && Date.now() < until; ) if (outings[0].next().done) outings.shift();
        const arrivedAt = coaches?.step(dt);
        // on the bus: off by the kerb at the next stop
        if (onBus !== undefined && coaches && you) {
          const c = coaches.coaches[onBus];
          const stopName = arrivedAt?.get(onBus);
          if (stopName !== undefined || !c || c.done) {
            const h = c ? c.mesh.rotation.y : 0;
            const me = you.controls.player();
            onBus = undefined;
            you.controls.respawn((c?.mesh.position.x ?? me.x) - Math.cos(h) * 2.6, (c?.mesh.position.z ?? me.z) + Math.sin(h) * 2.6);
            you.say(t(stopName ?? "End of the route"));
          }
        }
        const events = trainService.step(dt, lampsOn, (k) => riding?.train === k, viewer);
        // the passengers sat in the cars near the view (drawn with the movers, as the cars are)
        passengers ??= createPassengers(movers, 32);
        passengers.update(trainService.trains, (k, c) => carPose(trainService!.trains[k].cars[c]), { x: camX, z: camZ });
        // standing on the line in front of a moving train is the end of you (as the web game's)
        if (you && !riding && you.controls.mode() === "walk") {
          const me = you.controls.player();
          trainService.trains.forEach(({ t: tr }, k) => {
            if (tr.speed <= 2) return;
            for (let c = 0; c < 2; c++) {
              const p = trainService!.pose(k, c);
              const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
              const ax = me.x - p.x, az = me.z - p.z;
              if (Math.abs(ax * fx + az * fz) < CAR_LENGTH / 2 && Math.abs(-ax * fz + az * fx) < 1.8) {
                combat?.hurt(100, clockSeconds, "Hit by a train");
                you!.say(t("Hit by a train"));
              }
            }
          });
        }
        // riding: off on the platform side at the next stop
        const ev = riding ? events[riding.train] : undefined;
        if (riding && ev?.arrived && you) {
          const p = trainService.pose(riding.train, 0);
          const st = trainService.stations.find((s2) => s2.name === ev.arrived)!;
          const rx = Math.cos(p.heading), rz = -Math.sin(p.heading);
          const side = Math.sign((st.x - p.x) * rx + (st.z - p.z) * rz) || 1;
          riding = undefined;
          you.controls.respawn(p.x + rx * side * 3.2, p.z + rz * side * 3.2);
          you.say(t(ev.arrived));
        }
      }
      const tAir = Date.now();
      timing.trains += tAir - tTrains;
      // Llanbedr: the fleet, the flights in and out (a crash hurts whoever's under it), the planes you've left
      if (airport && you) {
        const me = you.controls.player();
        airport.stepFleet(clockSeconds, me, you.flying());
        airport.stepFlights(dt, clockSeconds, me, (px, py, pz) => {
          explode(px, py, pz, clockSeconds);
          if (Math.hypot(px - me.x, pz - me.z) < 15) {
            combat?.hurt(100, clockSeconds, "A plane came down on you");
            you!.say(t("Hit by a plane"));
          }
          for (const a of people.peds) {
            const at = pedestrianPose(a, people.graph);
            if (Math.hypot(at.x - px, at.z - pz) < 12) damage(a, 200, { x: px, z: pz }, people.graph);
          }
        });
        airport.stepWrecks(clockSeconds);
        explosions.step(dt, clockSeconds, airport.fires);
        for (const a of unpiloted) {
          if (a.wrecked) {
            unpiloted.delete(a);
            continue;
          }
          const ev = stepUnpiloted(a, dt, ground,
            () => obstacles ? airContact(a, obstacles, spans) : undefined,
            () => a.grounded && waterSurface(a.x, a.z, ground(a.x, a.z), look.SEA_LEVEL, waterBoxes) !== undefined,
            from => { if (obstacles) scenery.trees.aircraft(obstacles,from,a); });
          if (ev === "stopped") unpiloted.delete(a);
          if (ev === "crash") {
            explode(a.x, a.y, a.z, clockSeconds); // the plane you bailed out of, coming down
            unpiloted.delete(a);
            if (Math.hypot(me.x - a.x, me.z - a.z) < 15 && Math.abs(me.y - a.y) < 10) combat?.hurt(100, clockSeconds, "Your own plane came down on you");
          }
        }
      }
      const tRest = Date.now();
      timing.air += tRest - tAir;
      loot?.draw(clockSeconds * 1000, { x, z });
      stepDrunk(drunk, dt);
      for (let i = pending.length - 1; i >= 0; i--)
        if (pending[i].at <= clockSeconds) {
          const job = pending[i];
          pending.splice(i, 1);
          job.fn();
        }
      // a visit to the pub: the barman may drop a glass, and the place roars
      const pub = indoors?.pub;
      if (pub) {
        const inFor = clockSeconds - pub.since;
        if (pub.dropAt !== undefined && !pub.dropped && inFor >= pub.dropAt) {
          pub.dropped = true;
          // the glass from behind the bar, and the roar from the room (as the web game's)
          {
            const me = you!.controls.player(), from = pub.bar ?? me, loudest = pub.crowd[1]?.group.position ?? from;
            hearing.play("smash", { x: from.x, y: me.y + 1, z: from.z });
            hearing.play("cheer", { x: loudest.x, y: me.y + 1.5, z: loudest.z });
          }
          pub.crowd.forEach((f, i) => i > 0 && f.cheer(true));
          you?.say(t(`Glass smashed: "WAHEYYYY!"`));
        }
        if (pub.dropped && pub.dropAt !== undefined && inFor > pub.dropAt + 3) pub.crowd.forEach((f) => f.cheer(false));
      }
      // what you've taken: its effects, the harm an overdose does, and losing your grip
      stepHabit(habit, dt);
      high = effects(habit);
      // what it does to your hands and feet: tripping over, nodding off, left and right swapped, the shakes
      if (you) {
        const me = you.controls.player();
        const moved = Math.hypot(me.x - impairedAt.x, me.z - impairedAt.z) / Math.max(dt, 1e-3);
        impairedAt = { x: me.x, z: me.z };
        const imp = impairment.step(dt, habit, drunk.units, you.controls.mode() === "walk" && !indoors && !you.airborne() && !riding, moved > 0.8, moved > 4);
        if (imp.say) you.say(t(imp.say));
        if (imp.hurt) combat?.hurt(imp.hurt, clockSeconds, "Tripped over");
      }
      if (combat && you) {
        combat.setModifiers(high);
        combat.setRapidFire(god.on && god.rapidFire);
        combat.setInfiniteAmmo(god.on && god.infiniteAmmo); combat.setInvincible(god.on && god.infiniteHealth);
        if (god.on) {
          if (god.infiniteHealth) combat.setHealth(100);
          if (god.infiniteSanity) habit.sanity = 100;
          if (god.wantedLock >= 0) combat.setWanted(god.wantedLock);
        }
        if (habit.harm > 0) {
          combat.hurt(habit.harm, clockSeconds, "Overdosed");
          habit.harm = 0;
        }
        if (habit.sanity <= 0) habit.breakdown = true;
        if (habit.breakdown) {
          // sanity gone: you black out and come round, shaken, somewhere familiar
          habit.breakdown = false;
          habit.active = [];
          habit.sanity = 40;
          const woke = nearbyStreet(people.graph, you.controls.player(), (px, pz) => t(districtAt(you!.places, px, pz, ground(px, pz))));
          you.controls.respawn(woke.x, woke.z);
          you.say(t(`Lost your grip · woke up at ${woke.name}`));
        }
      }
      const tOut = Date.now();
      timing.rest += tOut - tRest;
      const out = [...people.parts, ...traffic.meshes].map(instancesOf);
      timing.out += Date.now() - tOut;
      return out;
    },
  };
}

/**
 * The people walking the streets: the web game's own walk graph, spawning, walking and figures, the
 * nearest PEOPLE_SLOTS of them walked and posed into the crowd's instanced body parts.
 */
/** Each walk path's segments, whether they run through a wall: kept across the walk network made again. */
const walkThrough = new Map<string, boolean>();
function createPeople(roads: Road[], floorAt: FloorAt) {
  // (the network grows and shrinks road by road as sectors come and go: its points keep their numbers)
  const network = createWalkNetwork((x, z) => (buildingObstacles ? insideAny(x, z, buildingObstacles) : false), walkThrough);
  network.setRoads(roads);
  const graph = network.graph;
  const peds: Actor[] = spawnPedestrians(graph, PEDESTRIANS, 2026).map((p) => ({ ...p, health: 100 }));
  // the region's named characters: one more each, after the crowd, as the web game's (same seeds, same paths)
  const named = new Map<number, Character>();
  CHARACTERS.forEach((c, k) => {
    named.set(peds.length, c);
    peds.push(makeCharacter(c, spawnPedestrians(graph, 1, 4242 + k)[0] as Actor | undefined, graph));
  });
  const police = new Set<number>(); // actors the combat has put in uniform
  // (from the crowd: not the named characters; the crowd as spawned, fewer than PEDESTRIANS with few paths, or none)
  const dealers = chooseDealers(peds.length - CHARACTERS.length, 31);
  const bustle = streetCrowd(network,peds,i=>named.has(i)||dealers.has(i));
  const cornerList = dealerCorners(graph, dealers.size, 77);
  const corners = new Map<number, { x: number; z: number; heading: number }>();
  [...dealers].forEach((i, k) => {
    const c = cornerList[k];
    if (!c || !peds[i]) return;
    corners.set(i, { x: c.x, z: c.z, heading: c.heading });
    peds[i].free = { x: c.x, z: c.z, heading: c.heading };
  });
  const crowd = createCrowd(PEOPLE_SLOTS, video.engine === "eryri", group => movers.add(group));
  crowd.group.updateMatrixWorld(true);
  const parts = crowd.group.children as THREE.InstancedMesh[];
  const ground = (x: number, z: number) => Math.max(floorAt(x, z), look.SEA_LEVEL);
  const pose = { x: 0, z: 0, heading: 0, fallen: 0 } as PedestrianPose;
  let near: Pedestrian[] = [];
  const slotPolice: boolean[] = [];
  const slotService: Actor["service"][] = [];
  let nearIdx: number[] = [];
  let since = Infinity;
  let lived = 0; // seconds of the town so far
  return {
    parts,
    peds,
    graph,
    /** The roads given again (a sector come or gone): the walk network changed by them, everyone left where they
     * are (anyone whose own path is gone put on the nearest still there). */
    *setRoadsJob(next: Road[]): Job {
      yield* network.setRoadsJob(next);
      yield* rehomeJob(peds, graph, network.nearest);
    },
    dealers,
    corners,
    named,
    /** For the combat: room for everyone and the police, and putting one in uniform (drawn so when near). */
    crowdHook: {
      capacity: peds.length + MAX_POLICE,
      dress(i: number, uniform: boolean) {
        if (uniform) police.add(i);
        else police.delete(i);
        since = Infinity; // dressed again at the next step
      },
    },
    /** Where the people near you are (for the traffic to stop for). */
    positions: () =>
      near.map((p) => {
        const at = pedestrianPoseInto(p, graph, { x: 0, z: 0, heading: 0, fallen: 0 } as PedestrianPose);
        return { x: at.x, z: at.z };
      }),
    step(x: number, z: number, dt: number) {
      since += dt;
      lived += dt;
      if (you?.controls.mode() !== "fly" && you?.controls.mode() !== "pilot") bustle(x,z,dt);
      for (const [i, c] of named) steerCharacter(c, peds[i], lived); // (each haunt for a while, as the web game's)
      if (since >= PEOPLE_REFRESH) {
        // who's near now, nearest first; each keeps their own clothes whichever slot they're in
        since = 0;
        const by: { i: number; d: number }[] = [];
        for (let i = 0; i < peds.length; i++) {
          pedestrianPoseInto(peds[i], graph, pose);
          const d = Math.hypot(pose.x - x, pose.z - z);
          if (d <= PEDESTRIAN_RANGE + 50) by.push({ i, d });
        }
        by.sort((a, b) => a.d - b.d);
        const next = by.slice(0, PEOPLE_SLOTS).map((b) => b.i);
        next.forEach((i, slot) => {
          const uniform = police.has(i);
          const service = (peds[i] as Actor).service;
          if (nearIdx[slot] !== i || slotPolice[slot] !== uniform || slotService[slot] !== service)
            crowd.dress(slot, uniform, dealers.has(i), i, !!named.get(i)?.hairy, service);
          slotService[slot] = service;
          slotPolice[slot] = uniform;
        });
        nearIdx = next;
        near = next.map((i) => peds[i]);
        nearPeople = near;
      }
      stepPedestrians(near, graph, dt, ground, (px, pz) => clearOf(px, pz, 0.3));
      // anyone knocked down further off still gets up in time (a knocked-out officer otherwise held his place
      // in the chase for ever, and no fresh police came)
      for (const p of peds) if (p.down && near.indexOf(p) < 0) stepPedestrians([p], graph, dt, ground, (px, pz) => clearOf(px, pz, 0.3));
      // the named characters run their haunts wherever you are (they're on the map), not only when they're near
      for (const i of named.keys()) if (!peds[i].down && near.indexOf(peds[i]) < 0) stepPedestrians([peds[i]], graph, dt, ground, (px, pz) => clearOf(px, pz, 0.3));
      crowd.update(near, graph, ground, x, z, PEDESTRIAN_RANGE, dt);
    },
  };
}

/** The desktops' keyboard and mouse map (src/input/keymap.ts), as JSON: [{ code, button } | { code, does }]. */
export function keymap(): string {
  return keymapJson();
}

/**
 * The departure boards within `range` metres of (x, z), as JSON: [x, y, z, name, [[due, to, status, on
 * time], ...]] each (the web game's own words, from the timetable).
 */
export function boards(x: number, z: number, range = 80): string {
  if (!railway || !skyClock) return "[]";
  const near = boardAt.filter((b) => Math.hypot(b.x - x, b.z - z) < range);
  return JSON.stringify(near.map((b) => [b.x, b.y, b.z, b.name, b.facing, boardLines(b.name, skyClock!.minutes, skyClock!.day ?? 0, railway!).map((r) => [r.due, r.to, t(r.status), r.onTime])]));
}

/**
 * The maps' markers (ui/mapMarkers.ts, the web game's), as JSON: [x, z, colour (sRGB hex), size, shape,
 * label?] each, for the corner map and the large map.
 */
export function mapMarks(): string {
  const people = townPeople;
  const marks = mapMarkers({
    radar: combat?.radar(),
    pubs: [...pubNames].map(([id, name]) => ({ name, door: buildings.find((b) => b.id === id)?.door })),
    packets: (loot?.pickups ?? []).filter((p) => !p.indoors).map((p) => ({ x: p.x, z: p.z, taken: p.taken, colour: `#${PACKET_COLOURS[p.id].toString(16).padStart(6, "0")}` })),
    weapons: loot?.weaponPickups,
    cash: loot?.cashDrops,
    bikes: bikes.map((b) => ({ x: b.x, z: b.z, shown: b.mesh.visible })),
    airfield: airport && airfieldData ? { x: airport.apron.x, z: airport.apron.z - 60 } : undefined,
    parkedAircraft: airport?.fleet.filter((f) => !f.craft.wrecked && f.craft.grounded).map((f) => f.craft),
    dealers: people ? [...people.dealers].map((i) => people.peds[i]).filter((p) => p && !p.down).map((p) => pedestrianPose(p, people.graph)) : [],
    police: people ? people.peds.filter((a) => a.police && !a.down).map((a) => pedestrianPose(a, people.graph)) : [],
    named: people ? [...people.named].filter(([i]) => !people.peds[i].down).map(([i, c]) => ({ at: pedestrianPose(people.peds[i], people.graph), name: c.name, colour: c.map.colour })) : [],
    stations: trainService?.stations,
    busStops,
    coaches: coaches?.running(),
    trains: trainService ? trainService.trains.map((tr, k) => (tr.done ? undefined : trainService!.pose(k, 0))).filter((p): p is { x: number; z: number; heading: number } => !!p) : [],
    traffic: town?.traffic.poses(),
    flights: airport?.flights.filter((f) => f.mesh.visible).map((f) => f.plane),
    car: you?.car(),
  });
  return JSON.stringify(marks.map((m) => [Math.round(m.x), Math.round(m.z), parseInt(m.colour.slice(1), 16), m.size, m.shape ?? "dot", m.label ?? ""]));
}

/** The large map's "go there" (X): you, at (x, z). */
/** Face `heading` (the desktop build's shots). */
export function face(heading: number) {
  you?.face(heading);
}

export function teleport(x: number, z: number) {
  you?.controls.respawn(x, z);
}
