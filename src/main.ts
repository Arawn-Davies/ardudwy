import { gardens, gardenSolids } from "./world/gardens";
import { closeDetail } from "./render/closeDetail";
import { setFurnished } from "./world/glass";
import { contactShade } from "./render/contactShade";
import { branchTracks } from "./world/branchTracks";
import { vehicleZoom } from "./camera/zoom";
import { createLocomotion } from "./npc/locomotion";
import { garageMenu, readGarage } from "./player/garage";
import { weatherLayer, appearanceFrom, characterMenu } from "./npc/appearance";
import { driverDetail, dressForWeather } from "./npc/avatar";
import { boatControl, triggersFight } from "./boats/boatInput";
import { tileExtent } from "./world/tileExtent";
import * as THREE from "three";
import { SEA_LEVEL } from "./shared/look";
import { Sky } from "three/addons/objects/Sky.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { clockText, holdWeather, lightingAt, newWeather, placeStreetLights, streetLightsJob, stepClock, stepWeather, sunAt } from "./world/sky";
import { gameWallet, saveGames, gameMenu } from "./game/saveGames";
import { savedIn, serialiseSave, type SaveState } from "./save";
import { STARTING_CASH, dropCash } from "./items/cash";
import { PRICES, chooseDealers, dealerCorners, dealerOffer } from "./items/dealers";
import { ROUTE_COLOUR, createMinimap, type MapMarker } from "./ui/minimap";
import { endCrossing, playCrossing } from "./ui/crossingScene";
import { suspensionBridge } from "./world/suspensionBridge";
import { LANDMARK_MODELS } from "./world/landmarks";
import { arrived, distanceText, routePoints, strayed, toggleWaypoint, wayDue } from "./ui/waypoint";
import { routeBetween } from "./npc/busroute";
import { besidePlane, buildCanopy, buildEjectionSeat, createAirport, planeInReach as planeInReachOf, spawnPlane, stepUnpiloted, velocityOf } from "./air/airport";
import { homeField } from "./air/homeField";
import { AIRCRAFT } from "./air/types";
import { setWrecked } from "./world/wreck";
import { type Aircraft, GEAR_SAID, VTOL_SAID, chaseUp, meetObstacles, stepAircraft, toggleGear, toggleVtol } from "./air/flight";
import { type Tow, buildTugMesh, callTug, stepTow, tugAt } from "./air/tug";
import { AIRFIELD } from "./air/planes";
import { BIKE_COLOURS, BIKES_PER_KM, BIKE_POWER, BIKE_REACH, BIKE_TOP, type LeftBike, bikeColourFor, bikesByRoad, slideBike } from "./items/bikes";
import { MOTORBIKES, MOTORBIKE_COLOURS, MOTORBIKE_POWER, MOTORBIKE_SEED, MOTORBIKE_TOP, STAND_LEAN, leanInto, motorbikeColourFor, motorbikeTargets } from "./items/motorbikes";
import { buildMotorbikeMesh, turnMotorbike } from "./items/motorbikeMesh";
import { BIKE_SEAT, buildBikeMesh, crankAfter, riderTargets, turnBike, wheelAfter } from "./items/bikeMesh";
import { alarm, damage } from "./npc/behaviour";
import { vehiclePose } from "./npc/traffic";
import { createDryKeeper } from "./world/keepDry";
import { stepAshore } from "./boats/boat";
import { createBoats } from "./boats/boatSystem";
import { type GroundWindow, WATER, addWaterLook, groundWindow, setGroundWindow, windowStale } from "./world/waterLook";
import { type Tree, choose, treeFor } from "./npc/dialogue";
import { SUBSTANCES, type SubstanceId, effects, newHabit, step as stepHabit, substance, take } from "./items/substances";
import { createOverlay, showFatal } from "./debug/overlay";
import { createConsole } from "./ui/console";
import { createWastedScreen, wastedWord } from "./ui/wasted";
import { lang, t, tLines } from "./ui/lang";
import { type SpawnKind, runCommand } from "./game/runCommand";
import { windowDamage } from "./world/impacts";
import { MAX_POLICE, createCombat } from "./combat/session";
import { CRIME } from "./combat/wanted";
import type { Actor } from "./npc/behaviour";
import { SEATED_DROP, SWIM_LIFT, buildHumanFigure, createCrowd } from "./npc/human";
import {
  PEDESTRIANS,
  PEDESTRIAN_RANGE,
  type Pedestrian,
  type WalkGraph,
  avoidPedestrians,
  createWalkNetwork,
  rehomeJob,
  pedestrianPose,
  spawnPedestrians,
  stepPedestrians,
  type PoseGrid,
  avoidInGrid,
  poseGrid,
} from "./npc/pedestrians";
import { CAR_RADIUS, GROUND_SURFACE, ROAD_SURFACE, crashDamage, nitrousText } from "./player/car";
import { ramTraffic } from "./npc/traffic";
import { buildCarMesh, driverPlace, turnCarWheels, setCarPaint, setCarShape } from "./player/carMesh";
import { nitroFov, showNitro } from "./player/nitroFx";
import { CAR_KINDS, type CarKind, carKindFor } from "./player/carKinds";
import { PAD_KEY, attachControls } from "./player/controls";
import { freeze, streamChunks } from "./world/chunks";
import { BUS_FARE, SKIP_FARE, TRAIN_FARE, pay } from "./world/fares";
import { type BusStop, COACH_SPEED, boardLines, boardSpots, busesDue, createCoaches, nearestStop, placeBusStops, stopEncounter, stopsInOrder, timetableText } from "./world/busService";
import { type Disaster, createDisasterRun } from "./world/disasters";
import { createExplosions } from "./world/explosions";
import { fogModel } from "./world/fog";
import { installFog, setFog } from "./world/fogChunks";
import { roadSpots } from "./player/parking";
import { type ObstacleIndex, type Spans, type TopIndex, SOLID_CHUNK, addToIndex, buildObstacleIndex, addTops, buildTopIndex, insideAny, moveBody, resolve, airContact, topUnder } from "./world/obstacles";
import { useOf } from "./world/usage";
import { buildInterior, doorDistance, doorNear, keepInRoom, stepInside, stepOutside } from "./world/interiors";
import { type RoadIndex, buildRoadIndex, onRoad, roadIndexJob } from "./world/roadIndex";
import { type Job, batches, finish } from "./shared/slices";
import { spreadJob } from "./world/layoutRun";
import { type Building, isShopName } from "./world/buildings";
import { type Plan, floorLevel, floorUnder } from "./world/storeys";
import { DRINKS, PUBS, buyDrink, drunkWobble, newDrunk, stepDrunk } from "./items/pubs";
import { createImpairment } from "./items/impairment";
import { createTouchPad, wantsTouch } from "./input/touch";
import { type HearState, createHearing } from "./audio/hear";
import { createSoundPlayer } from "./ui/sound";
import { createWheel } from "./ui/wheel";
import { BUTTONS, FIRE, buttonEdges, padX, parseSettings, SETTINGS_KEY, readPad, uiTriggers } from "./input/gamepad";
import { createMenu } from "./ui/menu";
import { eryri, eryriFailed } from "./render/eryri";
import { ERYRI_SHADOW, cloudsFor, skyLightScale } from "./render/atmosphere";
import { meadow } from "./world/meadow";
import { photoMemory } from "./world/photo";
import { windTime } from "./world/grove";
import { type Engine, GRAPHICS_KEY, type Graphics, takeFallbackNote, PRESET_NAMES, type PresetName, SHADOW_SIZE, type Shadows, type Surfaces, graphicsWanted, lighterThan, presetOf, withPreset } from "./ui/graphics";
import { CAR_POUND, COLLECT_COST, DELIVER_COST, recover, recoveryLines } from "./game/recovery";
import { type GodState, keepIntact, keepNitrous } from "./game/god";
import { dateText, moonAt, moonPhase, scatterStars, today } from "./world/calendar";
import { type Places, districtAt, parsePlaces } from "./world/districts";
import { fuelRules, fuelText, refuel } from "./game/fuel";
import { streetCrowd } from "./npc/streetCrowd";
import { woodlandWildlife } from "./world/wildlife";
import { flightDisplay } from "./air/instruments";
import { fallenTrees } from "./world/fallenTrees";
import { roadside } from "./world/roadside";
import { streetDamage, fragile } from "./world/breakables";
import { CLUTTER, buildClutterGeometry, placeClutter } from "./world/clutter";
import { nearInstances } from "./world/nearInstances";
import { adaptiveScale } from "./ui/adaptiveScale";
import { createFrameCap } from "./ui/frameCap";
import { postSolid } from "./world/solids";
import { swingGate } from "./world/reservoirGate";
import { regionZone } from "./region/zones";
import { type Railway, type Train, hasRailway, parseRailway, trimRailway } from "./world/railway";
import { type AwayRailway, awayRailway, platformMesh, stationThings } from "./world/stations";
import { trackGeometry } from "./world/trackMesh";
import { CAR_LENGTH, type RunningTrain, besideCar, carBeside, createTrainService } from "./world/trainService";
import { type Box, CAMERA_NEAR, CAR_BOX, COACH_BOX, TRAIN_BOX, CLOSE_NEAR, holdClear, insideYou } from "./camera/clearView";
import { PLAYER_SEAT, RIDING_NEAR, carPose, ridingCamera, seatInWorld, seatsIn } from "./world/carriage";
import { createPassengers } from "./world/passengers";
import { signBoard } from "./world/signBoard";
import { CHARACTERS, makeCharacter, steerCharacter } from "./region/characters";
import type { Character } from "./region/api";
import { type Sheep, createFlockMesh, createFlocks, stepSheep } from "./world/sheep";

const SHEEP_RANGE = 260; // metres: sheep further off aren't walked or drawn
const CLUTTER_RANGE = 600; // metres (times the distance setting): the bins, bikes and gnomes by the houses drawn within this of you
const SHEEP_DRAWN = 600;
import { STEAL_REACH, TRAFFIC_NEAR, TRAFFIC_RADIUS, createTraffic } from "./npc/trafficSystem";
import { buildWeaponMesh } from "./combat/weaponMesh";
import { loadManifest } from "./world/manifest";
import { inPoly, publicLand, publicLandJob } from "./world/publicLand";
import { type WaterIndex, indexWater, waterSurface } from "./world/water";
import { worldSolidParts, worldSolidPartsJob } from "./world/worldSolids";
import { createSplashProgress } from "./ui/splash";
import { mapMarkers } from "./ui/mapMarkers";
import { swimFloor } from "./player/walker";
import { STEP_OUT, thrownFrom } from "./player/onFoot";
import { buildJetpack, showJetpack } from "./items/jetpack";
import { type Occupant, type PubVisit, furnishRoom, glimpsed, indoorAct, pubNamesOf } from "./world/rooms";
import { PACKET_COLOURS, createLoot } from "./game/loot";
import { buildGodMode as buildGodModePage } from "./game/godMenu";
import { type StreetTalk, buyFromDealer, endStreetTalk, nearestDealer, startStreetTalk, streetAct } from "./game/talk";
import { type WakePlace, hospitalsOf, nearbyStreet as nearbyStreetOf, nearestOf } from "./game/wakeUp";
import { loadWorld } from "./world/world";
import { PACKS, destinations, opening, region, walkingStart } from "./region/active";
import { joinedSave } from "./region/joins";
import { type OpenMap, openMap } from "./world/openMap";
import { type Carried, type Neighbour, TRAVEL_KEY, approach, carried as carriedHere, carry, leaving } from "./region/travel";

const MAX_RENDER_WIDTH = 1920;
// metres round you whose sectors of the map are held: past where anything's drawn (buildings, 3.5 km), and a
// minute's warning of the next at a jet's speed
// metres round you whose sectors of the map are held: the furthest anything's drawn (buildings, 3.5 km) and a
// margin to fetch ahead in (budget: 1.5 GB of heap at Harlech; 6 km held 1.62 GB)
const SECTOR_RADIUS = 4000;
const MAX_RENDER_HEIGHT = 1080;
const SKY = 0xa9c1d6;
// where a new game starts: the region's (or that of the one joined on to it that the address names)
const DEFAULT_START = opening().start;

// the splash's bar: the manifest, then the world's files as they come in, then setting everything up
const progress = createSplashProgress();
const fetched = { started: 0, done: 0 };
async function fetchBuf(url: string): Promise<ArrayBuffer> {
  fetched.started++;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  fetched.done++;
  progress.set(0.08 + 0.72 * (fetched.done / Math.max(fetched.started, 24)));
  return buf;
}

async function start(): Promise<void> {
  if (!document.createElement("canvas").getContext("webgl2")) {
    const anyWebGL = !!document.createElement("canvas").getContext("webgl");
    const crashed = (() => {
      try {
        return localStorage.getItem("ardudwy-gpu-lost") !== null;
      } catch {
        return false;
      }
    })();
    showFatal(
      crashed || !anyWebGL
        ? "The browser has switched off 3D graphics for this page, usually after the graphics ran out of memory.\n" +
            "Close the browser completely and open it again (on Xbox: press the Xbox button, highlight Edge, Menu, Quit), then reload.\n" +
            "The game will start on lighter graphics settings."
        : "This game needs WebGL 2, which this browser does not provide.",
    );
    return;
  }

  let map: OpenMap;
  try {
    map = await openMap(region(), PACKS, { manifest: loadManifest, fetchBuf });
    progress.set(0.08);
  } catch (e) {
    showFatal(`The world could not be loaded.\n${e instanceof Error ? e.message : String(e)}`);
    return;
  }

  const { manifest, ground: mapGround } = map;
  /** The counties joined on to this one's map. */
  const joins = map.worlds.slice(1).map((w) => ({ region: w.region, ...w.at }));
  // Carry on where you left off, unless the address asks to start somewhere: ?e=&n=&h=&heading=&pitch= start the
  // camera there; ?region= in that region, unless you're in it already.
  const asked = /[?&](e|n)=/.test(window.location.search);
  const games = saveGames(region().id, {
    getItem(key) { try { return localStorage.getItem(key); } catch { return null; } },
    setItem(key, text) { localStorage.setItem(key, text); },
  });
  const game = asked ? undefined : games.current();
  // (saved in another region: all of you, but not where you were: src/save.ts)
  const { state: saved, here } = game ? savedIn(joinedSave(game, region().id, joins), region().id) : {};
  const inRegion = (x: number, z: number) => map.worlds[Math.max(0, mapGround.at(x, z))].region;
  const placed = !!here && !!saved && (!/[?&]region=/.test(window.location.search) || inRegion(saved.camera.x, saved.camera.z) === opening().from);
  const START = placed && saved
    ? { ...DEFAULT_START, ...saved.camera }
    : map.startView(window.location.search, joins.some((j) => j.region === opening().from) || opening().from === region().id ? DEFAULT_START : region().start);
  // (the address keeps no region: a reload carries on where you are)
  if (/[?&]region=/.test(window.location.search) && region().joins) {
    const kept = window.location.search.replace(/^\?/, "").split("&").filter((q) => !q.startsWith("region="));
    window.history.replaceState(null, "", window.location.pathname + (kept.length ? `?${kept.join("&")}` : "") + window.location.hash);
  }
  const canvas = document.getElementById("view") as HTMLCanvasElement;
  let captureFrame = false;
  window.addEventListener("keydown", e => {
    if (e.code !== "F10" || e.repeat) return;
    e.preventDefault();
    captureFrame = true;
  }, {capture:true});
  // anti-aliasing is done after the scene (the effect composer's samples, set by the graphics settings), not on the canvas too.
  // Depth: reversed, into the effects pass's float depth buffer, wherever the browser can (it keeps the
  // precision 80 km off that the view needs); logarithmic only where it can't, or when the scene is drawn
  // straight to the screen (a fixed-point depth buffer, no better reversed). Logarithmic depth is written
  // by each pixel's own shader, which turns off the graphics card's early depth test: every surface behind
  // another was shaded in full anyway, four times over with anti-aliasing (a third of the frame, high preset).
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, logarithmicDepthBuffer: true, reversedDepthBuffer: !graphicsWanted().direct });
  renderer.localClippingEnabled = true; // (the ground cut from the room you're in: world.setGroundCut)
  // Lost the graphics (usually out of memory on a console or a small graphics card): save a lighter preset
  // and restart on it, rather than sitting on a blank screen until the browser switches 3D off for the page
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    // already as light as it goes (ultra low, or custom settings nothing lighter than, direct rendering on
    // or not): restarting would only lose it again, every few seconds, for ever
    const lighter = lighterThan(gfx);
    if ((Object.keys(lighter) as (keyof typeof lighter)[]).every((k) => lighter[k] === gfx[k])) {
      showFatal("The graphics ran out of memory, even on the ultra low preset. Close other tabs and apps, then reload.");
      return;
    }
    try {
      localStorage.setItem(GRAPHICS_KEY, JSON.stringify(lighter));
      localStorage.setItem("ardudwy-gpu-lost", new Date().toISOString());
    } catch {
      /* not kept */
    }
    showFatal(gfx.engine === "eryri" ? "The graphics ran out of memory. Restarting on the Classic renderer…" : `The graphics ran out of memory. Restarting on the "${presetOf(lighter)}" preset…`);
    setTimeout(() => location.reload(), 2500);
  });
  // a minute without losing it: the earlier loss no longer explains anything
  setTimeout(() => {
    try {
      localStorage.removeItem("ardudwy-gpu-lost");
    } catch {
      /* nothing kept */
    }
  }, 60_000);
  let gfx = graphicsWanted();
  const CHUNKS_PER_FRAME = 2;
  let renderChecks = 0;
  // a shader this device can't compile (a custom surface): fall back to plain surfaces after a reload, once
  renderer.debug.onShaderError = (gl, _program, vs, fs) => {
    console.error("shader failed:", gl.getShaderInfoLog(vs) || gl.getShaderInfoLog(fs));
    if (eryri()) return eryriFailed("a shader this device can't compile"); // (Classic first, before plain surfaces)
    if (gfx.surfaces !== "plain" && !sessionStorage.getItem("ardudwy-shader-fallback")) {
      sessionStorage.setItem("ardudwy-shader-fallback", "1");
      gfx = { ...gfx, surfaces: "plain" };
      try {
        localStorage.setItem(GRAPHICS_KEY, JSON.stringify(gfx));
      } catch {
        /* not kept */
      }
      location.reload();
    }
  };
  const scene = new THREE.Scene();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = eryri() ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; // (ERYRI: filtered by radius, below)

  // An afternoon sun from the south-west, 35 degrees up.
  const SUN_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(55), THREE.MathUtils.degToRad(225)); // updated by the clock
  const sky = new Sky();
  sky.scale.setScalar(70000);
  const skyUniforms = sky.material.uniforms;
  skyUniforms.turbidity.value = 4;
  skyUniforms.rayleigh.value = 1.4;
  skyUniforms.mieCoefficient.value = 0.004;
  skyUniforms.mieDirectionalG.value = 0.8;
  skyUniforms.sunPosition.value.copy(SUN_DIR);
  scene.add(sky);
  // The sky also lights the world: rendered into a reflection map, rebuilt as the sun moves
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyForLight = new THREE.Scene();
  const skyMirror = new Sky();
  skyMirror.material = sky.material; // the same sky, sun and haze
  skyMirror.scale.setScalar(900);
  skyForLight.add(skyMirror);
  let envTarget: THREE.WebGLRenderTarget | undefined;
  const litFor = new THREE.Vector3(2, 2, 2);
  let litAt = -1e9;
  const relight = (now: number) => {
    const sunAt = skyUniforms.sunPosition.value as THREE.Vector3;
    if (litFor.distanceTo(sunAt) < 0.03 && now - litAt < 20000) return;
    litFor.copy(sunAt);
    litAt = now;
    const next = pmrem.fromScene(skyForLight, 0, 1, 2000);
    envTarget?.dispose();
    envTarget = next;
    scene.environment = next.texture;
  };
  installFog(); // haze and fog as the air makes them (world/fog.ts), in place of three.js's
  scene.fog = new THREE.Fog(SKY, fogModel(0.000032).beta, fogModel(0.000032).height);
  const skyLight = new THREE.HemisphereLight(0xcfe3f5, 0x4a5236, 0.9);
  scene.add(skyLight);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const SHADOW_REACH = 110; // metres round the viewer that cast and receive shadows
  Object.assign(sun.shadow.camera, {
    left: -SHADOW_REACH,
    right: SHADOW_REACH,
    top: SHADOW_REACH,
    bottom: -SHADOW_REACH,
    near: 1,
    far: 1200,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  if (eryri()) {
    sun.shadow.normalBias = ERYRI_SHADOW.normalBias;
    sun.shadow.radius = ERYRI_SHADOW.radius;
  }
  scene.add(sun, sun.target);
  /** Keep the sun's shadow box centred on whatever the camera is looking at. */
  const followSun = (x: number, y: number, z: number) => {
    sun.target.position.set(x, y, z);
    sun.position.set(x + SUN_DIR.x * 500, y + SUN_DIR.y * 500, z + SUN_DIR.z * 500); // SUN_DIR follows the clock
  };

  // The sea: a square that follows the camera, small enough that its corners stay inside the far plane
  // (one 200 km two-triangle sheet ran past it, and on Direct3D the clipped edge drew a line across the
  // screen at the horizon, over everything), and cut into a grid so no triangle is enormous.
  const SEA_HALF = 50000; // corners at ~71 km, inside the 80 km far plane
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(SEA_HALF * 2, SEA_HALF * 2, 32, 32),
    new THREE.MeshStandardMaterial({ color: 0x4d6f86, roughness: 0.6 }),
  );
  // the boats at their moorings (boats/moorings.json): the reservoir's, Porthmadog harbour's, Harlech beach's
  const boats = createBoats((o) => scene.add(o));
  sea.name = "sea";
  sea.material.name = "water";
  addWaterLook(sea.material, WATER); // (waves, the sky reflected, the sun's glint, deeper darker: waterLook.ts, as natively)
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = SEA_LEVEL;
  scene.add(sea);

  const camera = new THREE.PerspectiveCamera(60, 1, 1, 80000);
  // The floor is solid: the terrain, or the sea where the terrain is under water.
  let floorAt = (_x: number, _z: number, _y?: number) => SEA_LEVEL;
  // The player is a figure like everyone else, in clothes of their own.
  const player = buildHumanFigure(4242, true, true);
  const figure = player.group;
  figure.name = "figure";
  scene.add(figure);
  figure.traverse((o) => (o.castShadow = true));
  const locomotion = createLocomotion(player);
  let glideTime = 0;
  let stroke = 0; // swimming: where its arms are in the stroke
  const lastFigure = new THREE.Vector3(NaN, 0, 0);
  const carMesh = buildCarMesh();
  const carBody = carMesh.getObjectByName("shell")!; // (its nitrous flames are on it)
  let nitroZoom = 1; // the view's widening, burning nitrous
  // the nitrous bar, bottom right, in a vehicle
  const nitroBar = document.createElement("div");
  nitroBar.style.cssText = "position:fixed;right:24px;bottom:64px;width:170px;display:none;pointer-events:none;font:bold 12px system-ui;text-align:right;z-index:5";
  const nitroLabel = document.createElement("div");
  nitroLabel.textContent = "NITROUS";
  nitroLabel.style.cssText = "margin-bottom:3px;letter-spacing:1px;text-shadow:0 1px 2px #000";
  const nitroTrack = document.createElement("div");
  nitroTrack.style.cssText = "height:9px;background:rgba(0,0,0,.6);border:2px solid rgba(0,0,0,.7);border-radius:2px";
  const nitroFill = document.createElement("div");
  nitroFill.style.cssText = "height:100%;width:100%";
  nitroTrack.append(nitroFill);
  nitroBar.append(nitroLabel, nitroTrack);
  document.body.append(nitroBar);
  scene.add(carMesh);
  const carShade = contactShade(scene,true);
  const footShade = contactShade(scene,false);
  // You, at the wheel: right-hand drive, seen through the glass while driving.
  const driver = buildHumanFigure(4242, true, true);
  let showCabin: (enclosed:boolean)=>void;
  driver.sit();
  driver.group.position.set(...driverPlace([1, 1, 1]));
  driver.group.visible = false;
  // your eyes, seated, over where the figure's put (the top of its head, less 10 cm), a little ahead of its face:
  // the first-person view from your seat (controls.ts)
  const EYES_UP = new THREE.Box3().setFromObject(driver.group).max.y - 0.1 - driver.group.position.y;
  const seatEye = new THREE.Vector3();
  const SEAT_NEAR = 0.05; // (the camera's near plane from your seat: the dashboard half a metre off)
  carMesh.add(driver.group);
  carMesh.traverse((o) => (o.castShadow = true));
  let obstacles: ObstacleIndex | undefined;
  let waterWindow: GroundWindow | undefined; // the ground heights round the camera, for the water's depth
  let boating = -1; // the boat you're in (boats/boatSystem.ts), or -1
  let padBoat = { throttle: 0, steer: 0 }; // a controller's (or touch screen's) drive for it, this frame
  const {boat:boatZoom,flight:flightZoom} = vehicleZoom();
  let boatReach = 1; // how far out its camera is (drawn in by what's behind it)
  let planeTight = false; // (something right by it)
  let inYou = false; // on foot, the camera drawn in to where you are: you're not drawn (camera/clearView.ts)
  let planeReach = 1; // how far out the plane's chase camera is, of its full distance (drawn in by a hangar behind it)
  let airTops: TopIndex | undefined;
  let spans: Spans = new Map(); // the buildings' and the castle's blocks: each one's bottom and top
  let hopIndex: ObstacleIndex | undefined; // everything but the fences: what's in your way in a jump
  let buildingIndex: ObstacleIndex | undefined; // the buildings alone (the walking camera keeps out of them)
  let trafficPoses: { x: number; z: number; heading: number }[] = [];
  let ramming = false; // driving an indestructible car (God Mode): it ploughs through the traffic (ramTraffic), the traffic isn't solid to it
  const clutterSolids: number[][] = [];
  const clutterNear: ReturnType<typeof nearInstances>[] = []; // each kind of clutter, drawn near you only
  const shelterSolids: number[][] = [];
  /** The stations' shelters: the map's own railway's, and those near you of the regions joined on. */
  let stationSolids = () => shelterSolids;
  // the region's private land and its gate (the reservoir: you hold the key), as the ports run it too
  const zone = regionZone();
  const inReservoir = (x: number, z: number) => zone.inside(x, z);
  let lastWalkerAt: { x: number; z: number } | undefined;
  let lastCarAt: { x: number; z: number } | undefined;
  let solidRebuild: (() => void) | undefined;
  const keepDry = createDryKeeper();
  let waterIndex: WaterIndex = [];
  /** Water a car can't drive into: a lake or the reservoir, or the sea where the ground is below it. */
  // (water.ts waterSurface, as the ports': the sea, or a storm surge over the low ground; a lake, but not its
  // island or banks)
  const surfaceOver = (x: number, z: number) => (onDeck(x, z) || !groundAt ? undefined : waterSurface(x, z, groundAt(x, z), SEA_LEVEL + floodRise, waterIndex));
  const wet = (x: number, z: number) => surfaceOver(x, z) !== undefined; // (a bridge carries you over)
  // (a boat goes under a bridge, as the ports': the water under the deck, not the deck's "dry")
  const waterUnder = (x: number, z: number) => (groundAt ? waterSurface(x, z, groundAt(x, z), SEA_LEVEL + floodRise, waterIndex) : undefined);
  let groundAt: ((x: number, z: number) => number) | undefined;
  let floodRise = 0; // metres the sea stands above its usual level in a storm surge
  let onDeck: (x: number, z: number) => boolean = () => false;
  let indoors: { building: Building; room: THREE.Object3D; plan: Plan; pub?: PubVisit; people: Occupant[] } | undefined;
  /**
   * Free what a room (or glimpse) held on the graphics card: its shapes. Not its materials: freeing those
   * lets their compiled shaders go too, and the next room would stall compiling them all over again.
   */
  const disposeTree = (o: THREE.Object3D) => o.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
  let leaveIndoors: () => void = () => {};
  let roadIndex: RoadIndex | undefined;
  let crowd: { pedestrians: Pedestrian[]; graph: WalkGraph } | undefined;
  let pedGrid: PoseGrid | undefined;
  const ON_FOOT = 0.5; // metres: bodies narrower than this are people (the car is wider)
  const wildlife = woodlandWildlife(o => scene.add(o), (x,z) => world.coverAt(x,z)==="woodland" && !world.pavedAt(x,z)
    && !(roadIndex && onRoad(x,z,roadIndex)) && !(obstacles && insideAny(x,z,obstacles)), (x,z) => world.groundHeight(x,z));
  const roadsideDetail = roadside(o => scene.add(o), (x,z) => world.groundHeight(x,z),
    (x,z) => wet(x,z) || !!(obstacles && insideAny(x,z,obstacles)), () => eryri() && gfx.eryriGrass !== "off");
  const tiltTrees = fallenTrees();
  const scenery = streetDamage(o => scene.add(o), (x,z) => Math.max(world.groundHeight(x,z), SEA_LEVEL), true, () => settings.blood, at => hearing.play("timber", at));
  let movingCar: ReturnType<typeof controls.car>;
  const controls = attachControls(
    camera,
    canvas,
    figure,
    carMesh,
    START,
    (x, z, y) => floorAt(x, z, y),
    (x, z, radius, probe, feet) => {
      if (probe === "buildings") return buildingIndex ? resolve(x, z, radius, buildingIndex) : { x, z };
      if (indoors && radius < ON_FOOT) return keepInRoom(x, z, radius, indoors.building.points, indoors.plan.walls);
      // your body against the blocks, as drawn (obstacles.ts): over, under or stood on them, else in your way;
      // the move judged as one, from where you were (in a jump: over the fences, nothing else)
      const index = probe === "hop" && hopIndex ? hopIndex : obstacles;
      const prior = probe === true ? undefined : radius >= ON_FOOT ? lastCarAt : lastWalkerAt;
      const from = prior && Math.hypot(x - prior.x, z - prior.z) <= (radius >= ON_FOOT ? 25 : 5) ? prior : undefined; // (put somewhere: no move)
      if (from && radius >= ON_FOOT && movingCar) scenery.strike(x,z,radius,movingCar,index);
      if (from && radius >= ON_FOOT && movingCar && index) scenery.trees.car(index, from, { x,z }, radius, movingCar);
      let clear = index ? moveBody(from, { x, z }, radius, index, spans, feet ?? floorAt(x, z), probe === "hop" && feet !== undefined ? feet-floorAt(x,z) : 0) : { x, z };
      // only asking (a parking spot, a place to put you): walls and the traffic, nothing moved on, no boundary
      // (a jump is a move, not asking)
      if (probe === true) {
        for (const p of trafficPoses) {
          const d = Math.hypot(clear.x - p.x, clear.z - p.z);
          if (d < radius + TRAFFIC_RADIUS && d > 1e-6) clear = { x: p.x + ((clear.x - p.x) / d) * (radius + TRAFFIC_RADIUS), z: p.z + ((clear.z - p.z) / d) * (radius + TRAFFIC_RADIUS) };
        }
        if (radius >= ON_FOOT && wet(clear.x, clear.z)) return { x: Infinity, z: Infinity }; // (no car in the water)
        // nor over the reservoir's fence from you (as the Switch's): a car put there snapped back, or stayed
        const me = lastWalkerAt ?? clear;
        if (radius >= ON_FOOT && inReservoir(clear.x, clear.z) !== inReservoir(me.x, me.z)) return { x: Infinity, z: Infinity };
        return clear;
      }
      // the private reservoir's boundary can only be crossed through its open gate
      const was = radius >= ON_FOOT ? lastCarAt : lastWalkerAt;
      // (a jump isn't a step: a teleport, waking at the hospital, the car brought to you; the last position's from
      // the frame before it, and judged a step across the fence, you or the car snapped back. A walker never moves
      // 5 m in a step, nor a car 25 m in a frame)
      const jumped = was !== undefined && Math.hypot(clear.x - was.x, clear.z - was.z) > (radius >= ON_FOOT ? 25 : 5);
      if (was && !jumped && !zone.canCross(was, clear)) clear = { ...was };
      // no driving into water: the car stops at the bank of a lake, the reservoir or the sea
      if (radius >= ON_FOOT) {
        // (stranded in water by a surge: only out, never deeper, as the Switch's; it was frozen till it went down)
        // (a new, stolen or summoned car starts its last dry spot where it is: keepDry.ts, as the port's)
        const mine = controls.car();
        if (mine) clear = keepDry(mine, clear, wet, (x, z) => world.groundHeight(x, z));
      }
      // the traffic is solid: you and your car are pushed clear of it (not an indestructible car: it rams them)
      for (const p of ramming && radius >= ON_FOOT ? [] : trafficPoses) {
        const dx = clear.x - p.x;
        const dz = clear.z - p.z;
        const d = Math.hypot(dx, dz);
        const need = radius + TRAFFIC_RADIUS;
        if (d < need && d > 1e-6) clear = { x: p.x + (dx / d) * need, z: p.z + (dz / d) * need };
      }
      if (!crowd || radius >= ON_FOOT) return clear;
      return pedGrid ? avoidInGrid(clear.x, clear.z, radius, pedGrid) : avoidPedestrians(clear.x, clear.z, radius, crowd.pedestrians, crowd.graph);
    },
    (x, z) => (roadIndex && onRoad(x, z, roadIndex) ? ROAD_SURFACE : GROUND_SURFACE),
    (x, z, feet) => (indoors ? -Infinity : topUnder(x, z, feet, airTops)), // (the castle's wall-walk, a roof)
  );
  if (region().infill?.length) manifest.attribution.push("Contains Ordnance Survey data © Crown copyright and database right 2026.");
  const overlay = createOverlay(manifest.attribution);
  controls.setTell((text) => overlay.say(text));
  {
    const why = takeFallbackNote(sessionStorage);
    if (why !== undefined) {
      console.warn("ERYRI fell back to Classic:", why);
      overlay.say(t("ERYRI won't run here · using Classic"));
    }
  }
  // A newer build ready? Say so quietly; never reload the page from under you.
  {
    const note = document.createElement("div");
    note.style.cssText =
      "position:fixed;left:8px;bottom:8px;padding:6px 10px;background:rgba(20,24,20,.8);color:#e8c66a;" +
      "font:12px ui-monospace,Menlo,monospace;border-radius:4px;display:none;pointer-events:none;z-index:30;";
    note.textContent = "A newer version is ready: refresh (F5) when it suits you. Your game is saved.";
    document.body.appendChild(note);
    const builtAt = async () => {
      try {
        const r = await fetch(`version.json?${Date.now()}`, { cache: "no-store" });
        return r.ok ? ((await r.json()) as { built?: string }).built : undefined;
      } catch {
        return undefined;
      }
    };
    void builtAt().then((first) => {
      if (!first) return; // the development server has no version.json
      setInterval(() => {
        void builtAt().then((now) => {
          if (now && now !== first) note.style.display = "block";
        });
      }, 60_000);
    });
  }

  // After the scene is drawn: a soft glow round anything bright (lamps, lit windows, the moon, glints), then tone mapping
  // what this device can draw into: high-precision colour only where supported (not on Edge for Xbox, nor some
  // Windows drivers), and no more anti-aliasing samples than it allows
  const floatTargets = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  const maxSamples = renderer.capabilities.maxSamples ?? 0;
  const composer = new EffectComposer(
    renderer,
    // (a float depth buffer: reversed depth needs one)
    new THREE.WebGLRenderTarget(1, 1, { type: floatTargets ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: Math.min(4, maxSamples), depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) }),
  );
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  renderer.info.autoReset = false; // count the whole frame, not just the last pass
  const budget = adaptiveScale();
  let scaleFactor = 1;
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // the graphics' render resolution scales a sensible base (the screen's, capped at 1080p)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_RENDER_WIDTH / w, MAX_RENDER_HEIGHT / h) * Math.max(0.5, gfx.resolution * scaleFactor));
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();

  const world = await loadWorld(manifest, region().worldPath, fetchBuf, { x: START.x, z: START.z }, { files: map.files, batchCoarse: true, sectorRadius: SECTOR_RADIUS });
  progress.set(0.85);
  scene.add(world.group);
  // the scenery never moves: placed once, and skipped by the scene's update each frame (chunks built later
  // are placed as they're built)
  freeze(world.group);
  // everything in range of the start, built before the first frame (shadows are set as each piece is built)
  streamChunks(world.chunks, START.x, START.z, gfx.distance, Infinity);
  /** Go somewhere once its ground's been read (a joined region's, far off, isn't till you near it). */
  const onceThere = (x: number, z: number, go: () => void) => {
    if (world.holds(x, z)) return go();
    overlay.say(t("Loading the map there"));
    void world.near(x, z).then((held) => (held ? go() : overlay.say(t("The map there won't load"))));
  };
  /** Put `make`'s object at a place once the ground there's been read (a joined region's is as you near it). */
  const onGround = (x: number, z: number, make: () => THREE.Object3D | undefined) => {
    const put = () => {
      const o = make();
      if (!o) return;
      scene.add(o);
      freeze(o);
    };
    if (world.holds(x, z)) put();
    else awaited.push({ x, z, put });
  };
  let awaited: { x: number; z: number; put: () => void }[] = [];
  let groundRead = world.groundRead();
  /** Whatever was waiting for the ground read since. */
  const putAwaited = () => {
    if (groundRead === world.groundRead()) return;
    groundRead = world.groundRead();
    const now = awaited.filter((a) => world.holds(a.x, a.z));
    awaited = awaited.filter((a) => !now.includes(a));
    for (const a of now) a.put();
  };
  // the region's landmarks, drawn from the engine's models where they stand (Leicester's Clock Tower)
  for (const span of region().suspensionSpans ?? []) onGround(span.from[0], span.from[1], () => suspensionBridge(span, world.groundHeight));
  for (const l of region().landmarks ?? []) {
    const make = LANDMARK_MODELS[l.model];
    if (!make || !mapGround.has(Math.floor(l.x / manifest.tileSize), Math.floor(l.z / manifest.tileSize))) continue; // (its region isn't here)
    onGround(l.x, l.z, () => {
      const o = make();
      o.position.set(l.x, Math.max(world.groundHeight(l.x, l.z), SEA_LEVEL), l.z);
      o.rotation.y = l.heading ?? 0;
      o.name = `landmark:${l.model}`;
      return o;
    });
  }
  waterIndex = indexWater(world.water);
  // (in the water: wading on the bottom in the shallows, swimming out of your depth; walker.ts swimFloor)
  controls.setSwim((x, z) => (indoors ? { floor: floorAt(x, z), swimming: false } : swimFloor(world.floorHeight(x, z, controls.player().y), surfaceOver(x, z), SEA_LEVEL + floodRise)));
  groundAt = world.groundHeight;
  onDeck = world.onBridge;
  floorAt = (x, z, y) => (indoors ? floorUnder(indoors.plan, x, z, controls.player().y) : Math.max(world.floorHeight(x, z, y), SEA_LEVEL));
  // The pubs and bars, where OpenStreetMap has them, under made-up names, with a sign over the door.
  let pubNames = pubNamesOf(world.buildings); // (and the buildings marked as pubs: again when they're laid out again)
  const signs: THREE.Object3D[] = [];
  // (placed again when a sector of the map comes or goes: the pubs' and shops' that are loaded)
  const placeSigns = () => {
    for (const sg of signs) {
      scene.remove(sg);
      // (each sign's board, edge and posts are its own: geometry, material and the painted name, all let go)
      sg.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.MeshBasicMaterial | undefined;
        mat?.map?.dispose();
        mat?.dispose?.();
      });
    }
    signs.length = 0;
    for (const pub of PUBS) {
      const b = world.buildings.find((x) => x.id === pub.building);
      if (!b?.door) continue;
      const sign = document.createElement("canvas");
      sign.width = 512;
      sign.height = 128;
      const g = sign.getContext("2d")!;
      g.fillStyle = "#1d2a1f";
      g.fillRect(0, 0, 512, 128);
      g.strokeStyle = "#c9a24a";
      g.lineWidth = 8;
      g.strokeRect(6, 6, 500, 116);
      g.fillStyle = "#e8c66a";
      g.font = "bold 64px Georgia, serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(pub.name, 256, 68);
      const out = stepOutside(b); // just outside the door: hang the sign out over the pavement, square to the wall
      const ox = (out.x - b.door[0]) / 1.2;
      const oz = (out.z - b.door[1]) / 1.2;
      const sprite = signBoard(new THREE.CanvasTexture(sign), 2.4, 0.6, { facing: Math.atan2(oz, -ox), bottom: 0, posts: false });
      sprite.position.set(b.door[0] + ox * 0.9, Math.max(world.groundHeight(b.door[0], b.door[1]), b.base) + 2.6, b.door[1] + oz * 0.9);
      sprite.name = `sign:${pub.name}`;
      scene.add(sprite);
      signs.push(sprite);
    }
    // the shops, by their own names, on a sign over the door (white, dark letters: not a pub's)
    for (const b of world.buildings) {
      if (!b.door || !isShopName(b.name)) continue;
      const c = document.createElement("canvas");
      c.width = 1024;
      c.height = 128;
      const g = c.getContext("2d")!;
      g.fillStyle = "#f3f1ea";
      g.fillRect(0, 0, 1024, 128);
      g.fillStyle = "#1b4f8a";
      g.fillRect(0, 108, 1024, 20);
      g.fillStyle = "#1d1d1d";
      let px = 64;
      g.font = `bold ${px}px Helvetica, Arial, sans-serif`;
      while (g.measureText(b.name).width > 980 && px > 28) g.font = `bold ${(px -= 4)}px Helvetica, Arial, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(b.name, 512, 56);
      const out = stepOutside(b);
      const ox = (out.x - b.door[0]) / 1.2, oz = (out.z - b.door[1]) / 1.2;
      // flat on the wall above the door, facing out
      const sign = signBoard(new THREE.CanvasTexture(c), 4, 0.5, { facing: Math.atan2(ox, oz), bottom: 0, posts: false });
      sign.position.set(b.door[0] + ox * 0.08, Math.max(world.groundHeight(b.door[0], b.door[1]), b.base) + 2.5, b.door[1] + oz * 0.08);
      sign.name = `sign:${b.name}`;
      scene.add(sign);
      signs.push(sign);
    }
  };
  placeSigns();
  obstacles = buildObstacleIndex(world.solid, SOLID_CHUNK);
  // what an aircraft flies into: buildings and the castle, to the height of their tops (not every fence,
  // tree and lamppost under 14 m, as a flat footprint: low over a field was a crash)
  airTops = buildTopIndex(world.solid, world.solidTops, SOLID_CHUNK);
  spans = new Map(world.solid.map((f, k) => [f, { bottom: world.solidBottoms[k], top: world.solidTops[k] }]));
  // every top you can stand on: the castle's cells left open below for its paths too (the wall-walk)
  buildingIndex = obstacles;

  // The private reservoir (you hold the key to its gate) and the airfield's airside: no place for walkers or traffic
  const land = publicLand(world);
  zone.setInside(land.inReservoir);
  let publicRoads = land.publicRoads;
  // the gate (a five-bar farm gate on two posts), hung in the gateway in the boundary wall (reservoirGate.ts)
  const gate = zone.buildGate((x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL));
  if (gate) scene.add(gate.group);
  // (no path through a building or the castle's walls: buildings and the castle are what `obstacles` holds now)
  // (the buildings and the castle down to the ground: not its passages, the paths go through those)
  let groundedIndex = buildObstacleIndex(world.solid.filter((_, k) => world.solidBottoms[k] === -Infinity), SOLID_CHUNK);
  // (each path's segments, whether they run through a wall, kept: the network made again asks only new roads')
  const walkThrough = new Map<string, boolean>();
  // (the network grows and shrinks road by road as sectors come and go: its points keep their numbers)
  const walkNetwork = createWalkNetwork((x, z) => insideAny(x, z, groundedIndex), walkThrough);
  walkNetwork.setRoads(publicRoads);
  const walkGraph = walkNetwork.graph;
  const pedestrians: Actor[] = spawnPedestrians(walkGraph, PEDESTRIANS, 2026).map((p) => ({ ...p, health: 100 }));
  // the region's named characters (Dewi, twice the size, running the whole coast): one more each, after the crowd
  // (and before any police)
  const NAMED = new Map<number, Character>();
  CHARACTERS.forEach((c, k) => {
    NAMED.set(pedestrians.length, c);
    pedestrians.push(makeCharacter(c, spawnPedestrians(walkGraph, 1, 4242 + k)[0] as Actor | undefined, walkGraph));
  });
  const figures = createCrowd(pedestrians.length + MAX_POLICE, eryri(), group => scene.add(group));
  for (const [i, c] of NAMED) figures.dress(i, false, false, i, !!c.hairy);
  // Money, and the dealers among the crowd.
  let god = games.rules;
  const wallet = gameWallet(STARTING_CASH, () => god);
  // what lies about to be picked up: packets (outdoors and in), cash, weapon crates
  const loot = createLoot((x, z) => world.groundHeight(x, z));
  // (on the streets held and in their houses: each road's and building's own, held again as sectors come and go)
  const holdLoot = () => loot.hold(publicRoads, world.buildings, (b) => floorLevel(b as Building, world.groundHeight));
  holdLoot();
  for (const m of loot.meshes) scene.add(m);
  const cashDrops = loot.cashDrops; // money lying about, and what people drop when knocked out
  let dropSeed = 1;
  // (from the crowd: not the named characters; the crowd as spawned, fewer than PEDESTRIANS with few paths, or none)
  const dealers = chooseDealers(pedestrians.length - CHARACTERS.length, 31);
  const bustle = streetCrowd(walkNetwork,pedestrians,i=>NAMED.has(i)||dealers.has(i));
  for (const i of dealers) figures.dress(i, false, true);
  // Dealers work street corners: each stands at their own, facing into the junction.
  const corners = new Map<number, { x: number; z: number; heading: number }>();
  const cornerList = dealerCorners(walkGraph, dealers.size, 77);
  [...dealers].forEach((i, k) => {
    const c = cornerList[k];
    if (!c || !pedestrians[i]) return;
    corners.set(i, { x: c.x, z: c.z, heading: c.heading });
    pedestrians[i].free = { x: c.x, z: c.z, heading: c.heading };
  });
  const dealerBooks = new Map<number, { freeAt?: number }>();
  scene.add(figures.group);
  figures.group.traverse((o) => (o.castShadow = true));
  crowd = { pedestrians, graph: walkGraph };
  // anything that puts you somewhere new (waking up after dying, a blackout, a teleport) first takes you
  // out of whatever you were in: a building, a train, off a bicycle, out of the aircraft, a conversation
  let leaveEverything: () => void = () => {};
  /** A street within a mile or so of you, chosen at random (where you come round): the coast is long. */
  const nearbyStreet = () =>
    nearbyStreetOf(walkGraph, controls.player(), (x, z) => districtAt(places, x, z, Math.max(world.groundHeight(x, z), SEA_LEVEL)));
  // Going down, you come round at the nearest hospital or health centre
  let hospitalList: WakePlace[] | undefined; // worked out when first wanted (places load later)
  // (worked out again when the walk network's roads change: the relayer clears it, below)
  const hospitalWake = () => nearestOf((hospitalList ??= hospitalsOf(places, walkGraph)), controls.player());
  const wastedScreen = createWastedScreen();
  // what's to be heard (audio/hear.ts, as the ports'), and what plays it
  const hearing = createHearing({ max: 48 });
  const speakers = createSoundPlayer({ ahead: !wantsTouch() });
  /** The combat's clock, in seconds: game time (it stops while paused and slows with the weapon wheel). */
  let combatClock = 0;
  const hitPane = windowDamage(undefined, (x, y, z) => scenery.burst("glass", x, y, z));
  const combat = createCombat({
    scene,
    camera,
    actors: pedestrians,
    bases: () => places.places,
    aircraft: () => controls.mode() === "pilot" ? ownPlane : undefined,
    graph: walkGraph,
    crowd: figures,
    groundHeight: (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL),
    obstacles: () => obstacles,
    blood: (x, y, z) => scenery.burst("blood", x, y, z),
    wallImpact: at => { if (hitPane(at, 0, world.buildings, world.groundHeight, true)) hearing.play("smash", at); },
    controls: { ...controls, respawn: (x: number, z: number) => (leaveEverything(), controls.respawn(x, z)) },
    respawnAt: () => hospitalWake() ?? nearbyStreet(),
    message: (text) => overlay.say(text),
    wasted: (cause, comeRound) => {
      leaveEverything();
      // out of the car where you went down, as the Switch's (the screen's slow motion isn't for driving on)
      if (controls.mode() === "drive") {
        const c = controls.car()!;
        controls.respawn(c.x, c.z);
      }
      wastedScreen.show(wastedWord(Math.random(), lang()), t(cause), comeRound);
    },
    onKnockOut: (x, z) => dropCash(cashDrops, x, z, dropSeed++),
    sound: (name, at) => hearing.play(name, at),
  });
  // Doors: E within reach of one goes in, and E at it from inside comes out.
  controls.setUse(() => {
    // under a parachute: cut it away, as in GTA (and fall)
    if (controls.mode() === "walk" && controls.onFoot.flying()) {
      controls.onFoot.wear();
      overlay.say("Jetpack released · parachute ready");
      return true;
    }
    if (controls.parachuting()) {
      controls.ditchParachute();
      overlay.say("Parachute gone");
      return true;
    }
    if (controls.onFoot.busy()) return true; // (tumbling: not till you're up)
    // off a moving train or bus (at a stand it's only a step down)
    if (riding || onBus !== undefined) {
      const bus = onBus !== undefined ? coachService.coaches[onBus] : undefined;
      const at = riding ? carPose(trains[riding.train].cars[riding.car]) : bus ? carPose(bus.mesh) : undefined;
      if (!at) return true;
      const v = riding ? trains[riding.train].t.speed : bus!.wait > 0 ? 0 : COACH_SPEED;
      const x = at.x + Math.cos(at.heading) * 2.7, z = at.z - Math.sin(at.heading) * 2.7;
      riding = undefined;
      onBus = undefined;
      figure.visible = true;
      controls.seatAt(undefined);
      controls.setRideView(false);
      if (v > STEP_OUT) controls.throwOut({ x, y: airGround(x, z), z }, thrownFrom(at.heading, v));
      else controls.respawn(x, z);
      return true;
    }
    if (boating >= 0) {
      // out of the boat: onto dry land beside it, or over the side into the water (it goes on without you)
      const b = boats.list[boating].boat;
      const out = stepAshore(b, (x, z) => waterUnder(x, z) === undefined);
      boating = -1;
      controls.seatAt(undefined);
      if (Math.abs(b.speed) > STEP_OUT) controls.throwOut({ x: out.x, y: b.y, z: out.z }, thrownFrom(b.heading, b.speed));
      else controls.respawn(out.x, out.z, true);
      overlay.say(out.swimming ? "Overboard" : "Ashore");
      return true;
    }
    if (controls.mode() === "pilot") {
      // climbing out, once it's stopped on the ground; else bailing out as it goes, on the ground or in the air
      const side = besideOwnPlane();
      if (ownPlane.grounded && Math.abs(ownPlane.speed) <= STEP_OUT) {
        controls.setPiloting(side);
        overlay.say("Out");
      } else {
        tow = undefined;
        unpiloted.add(ownPlane); // it goes on without you, for a while
        const v = velocityOf(ownPlane), push = thrownFrom(ownPlane.heading, 0);
        if (ownPlane.kind === "fighter" || ownPlane.kind === "jumpjet") {
          controls.throwOut({ x: ownPlane.x, y: ownPlane.y + 1.8, z: ownPlane.z },
            { x: v.x * 0.45, y: 26 + Math.max(0, v.y * 0.25), z: v.z * 0.45 }, true);
          controls.onFoot.eject();
          overlay.say("Ejected · automatic parachute");
          return true;
        }
        const at = ownPlane.grounded ? { x: side.x, y: airGround(side.x, side.z), z: side.z } : { x: side.x + (side.x - ownPlane.x), y: ownPlane.y - 2, z: side.z + (side.z - ownPlane.z) };
        controls.throwOut(at, { x: v.x + push.x, y: v.y, z: v.z + push.z }, true);
        overlay.say(controls.onFoot.chute() === "packed" ? `Bailed out${controls.onFoot.pack.worn ? "" : " · Space: parachute"}` : "Bailed out");
      }
      return true;
    }
    if (cycling && controls.mode() === "drive") {
      const v = controls.car()?.speed ?? 0, h = controls.car()?.heading ?? 0;
      getOffBike();
      if (Math.abs(v) > STEP_OUT) {
        // off it as it goes: it slides on down the road, and so do you
        const me = controls.player(), slid = bikes.find((b) => b.mesh.visible && Math.hypot(b.x - me.x, b.z - me.z) < 2);
        const by = thrownFrom(h, v);
        if (slid) slid.slide = { vx: by.x - Math.cos(h) * 3, vz: by.z + Math.sin(h) * 3, spin: Math.sin(me.x * 7 + me.z) * 5, down: 0 };
        controls.throwOut({ x: me.x, y: me.y, z: me.z }, by);
      }
      return true;
    }
    if (controls.mode() !== "walk") return false;
    // a boat within reach (not from indoors, nor riding a train): aboard
    if (!indoors && !riding) {
      const me = controls.player();
      const i = boats.near(me.x, me.z);
      if (i >= 0) {
        boating = i;
        boatReach = 1;
        const kind = boats.list[i].boat.kind;
        overlay.say(`W/S ${kind === "rowing" ? "row" : kind === "yacht" ? "sail" : "throttle"} · A/D steer · E out`);
        return true;
      }
    }
    if (indoors) {
      // indoors, E is only ever the door
      const me = controls.player();
      if (me.y > indoors.plan.floor0 + 1 || !doorNear(me.x, me.z, [indoors.building])) return true;
      const out = stepOutside(indoors.building, me);
      leaveIndoors();
      controls.respawn(out.x, out.z);
      return true;
    }
    {
      const b = nearestBike();
      if (b) {
        const car = controls.car();
        cycling = { carAt: car ? { x: car.x, z: car.z, heading: car.heading, damage: car.damage, fuel: car.fuel } : { x: b.x, z: b.z, heading: b.heading, damage: 0 }, motor: b.motor };
        b.mesh.visible = false;
        const paint = (b.mesh.userData.colour as number | undefined) ?? bikeColourFor(b);
        riderPaint = b.motor ? -paint - 1 : paint;
        controls.parkCarAt(b.x, b.z, b.heading);
        const bike = controls.car();
        if (bike) {
          bike.pedal = !b.motor;
          bike.fuel = b.mesh.userData.fuel;
          bike.tune = b.motor ? MOTORBIKE_POWER : BIKE_POWER;
          bike.topSpeed = b.motor ? MOTORBIKE_TOP : BIKE_TOP;
          leanHeading = bike.heading;
        }
        controls.enterCar();
        showBikeBody(true);
        overlay.say(b.motor ? "E to get off" : "E to get off");
        return true;
      }
    }
    // a car in the traffic, close by: haul the driver out and take it (unless your own car is nearer)
    {
      const me = controls.player();
      const own = controls.car();
      const ownD = own ? Math.hypot(own.x - me.x, own.z - me.z) : Infinity;
      // (at a front door as the traffic goes by, E is the door: only a car nearer than the door is taken)
      const door = doorNear(me.x, me.z, world.buildings);
      const doorD = door?.door ? doorDistance(door, me) : Infinity;
      let best = -1;
      let bestD = STEAL_REACH;
      trafficPoses.forEach((p, k) => {
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        if (d < bestD && d < ownD && d < doorD) {
          bestD = d;
          best = k;
        }
      });
      if (best >= 0) {
        const pose = trafficPoses[best];
        nextCar = { kind: traffic[best].kind ?? "hatchback", colour: traffic[best].colour };
        // your own car, if it's a write-off, is still that (taking someone else's doesn't mend it)
        if ((controls.car()?.damage ?? 0) >= 100) ownCarWrecked = true;
        trafficSystem.remove(best);
        controls.parkCarAt(pose.x, pose.z, pose.heading);
        controls.enterCar();
        combat.report(CRIME.carTheft, pose.x, pose.z);
        overlay.say("Car stolen");
        return true;
      }
    }
    if (nearOwnPlane()) {
      ownPlane = planeInReach()!.craft;
      unpiloted.delete(ownPlane);
      controls.setPiloting();
      overlay.say(`W/S throttle · arrows steer · A/D roll · G gear${AIRCRAFT[ownPlane.kind].hover ? " · T hover/jet" : ""} · E out`);
      return true;
    }
    const me = controls.player();
    if (zone.nearGate(me.x, me.z)) {
      overlay.say(zone.operate());
      return true;
    }
    const k = boardableTrain();
    if (k !== undefined && k >= 0) {
      const t = trains[k].t;
      const to = nextStation({ ...t, along: t.along + t.dir * 2 });
      if (pay(wallet, TRAIN_FARE)) overlay.say(`Ticket £${TRAIN_FARE.toFixed(2)} · next stop: ${to?.name ?? "the end of the line"}`);
      else overlay.say(`No ticket · next stop: ${to?.name ?? "the end of the line"}`);
      // (sat in the car you were beside: placed in your seat each frame, below)
      const me = controls.player();
      riding = { train: k, from: t.at ?? "", car: Math.max(0, carBeside([0, 1].map((c) => trainPose(k, c)), me.x, me.z)) };
      return true;
    }
    // a bus or coach standing at a stop: on, to the next stop
    const kb = onBus === undefined && !riding ? coachService.standingNear(me.x, me.z, 7) : undefined;
    if (kb !== undefined) {
      const to = coachService.nextStop(kb) ?? "the end of the route";
      if (pay(wallet, BUS_FARE)) overlay.say(`Fare £${BUS_FARE.toFixed(2)} · next stop: ${to}`);
      else overlay.say(`Free ride · next stop: ${to}`);
      onBus = kb;
      figure.visible = false;
      return true;
    }
    const dealerAt = nearestDealer(street, me.x, me.z);
    if (dealerAt !== undefined) {
      buyFromDealer(street, dealerAt);
      return true;
    }
    const b = doorNear(me.x, me.z, world.buildings);
    if (!b) return false;
    const glimpse = glimpses.get(b.id);
    if (glimpse) {
      scene.remove(glimpse);
      disposeTree(glimpse);
      glimpses.delete(b.id);
    }
    const furnished = furnishRoom(b, world.groundHeight, pubNames.get(b.id), combatClock);
    hearing.play("door", { x: me.x, y: me.y + 1, z: me.z });
    const room = furnished.room;
    scene.add(room);
    // its shaders compiled in the background (no stall), on a layer the camera doesn't draw till they're
    // ready: a frame or two. (Deferred to the end of this handler, once the people are in it too.)
    void Promise.resolve()
      .then(() => {
        room.traverse((o) => o.layers.set(1));
        return renderer.compileAsync(room, camera, scene);
      })
      .catch(() => undefined)
      .then(() => room.traverse((o) => o.layers.set(0)));
    // the room's lights: the pooled ones, moved in
    const spots = (room.userData.lightSpots as THREE.Vector3[] | undefined) ?? [];
    if (spots.length) {
      // one light for the room, a little brighter and further-reaching than a room's own would be
      roomLights[0].position.copy(spots[0]);
      roomLights[0].color.setHex(0xffe2b8);
      roomLights[0].distance = 24;
      roomLights[0].intensity = 18;
    }
    const plan = furnished.plan;
    indoors = { building: b, room, plan, people: furnished.people, pub: furnished.pub };
    controls.setIndoors(b.points, plan.walls);
    // (the hill a house on a steep plot holds back: not drawn up through its rooms)
    world.setGroundCut({ points: b.points, floor: plan?.floor0 ?? (b as { floor?: number }).floor ?? b.base });
    const at = stepInside(b, me);
    controls.respawn(at.x, at.z);
    overlay.say(furnished.arrival);
    return true;
  });

  // Substances: packets lying about, picked up by walking over them; T chooses, G takes.
  const habit = newHabit();
  const pickups = loot.pickups;
  let chosen = 0;


  const airGround = (x: number, z: number) => Math.max(world.groundHeight(x, z), SEA_LEVEL);
  // Llanbedr and its aircraft (air/airport.ts, shared): flights in and out, the parked fleet, wrecks
  const field = world.airfield;
  const airport = createAirport(field, airGround, (o) => scene.add(o), (o) => scene.remove(o), performance.now() / 1000);
  const flights = airport.flights;
  const fleet = airport.fleet;
  const wheelOut = airport.wheelOut;
  // Your own aircraft, parked on the apron at Llanbedr: E to climb in, fly it, land it, E to climb out
  let ownPlane: Aircraft = fleet[0].craft; // the one you're in, or last climbed into
  // the airfield's tug (V in an aircraft stopped on the ground): towing you out to the end of the runway
  let tow: Tow | undefined;
  const tug = buildTugMesh();
  tug.visible = false;
  scene.add(tug);
  // The airfield drawn over the ground: runways (with their centre lines), taxiways, aprons
  if (field) {
    const tarmac = new THREE.MeshStandardMaterial({ color: 0x34373a, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
    const apronMat = new THREE.MeshStandardMaterial({ color: 0x5d5f61, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
    const paint = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5 });
    const lift = (x: number, z: number, up: number) => airGround(x, z) + up;
    /** A ribbon along a line, `width` wide, laid over the ground in pieces no longer or wider than 10 m. */
    const ribbon = (pts: number[], width: number, up: number, mat: THREE.Material, dash?: [number, number]) => {
      const pos: number[] = [];
      const idx: number[] = [];
      let n = 0;
      let along = 0;
      const across = Math.max(1, Math.ceil(width / 10));
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const ax = pts[i], az = pts[i + 1], bx = pts[i + 2], bz = pts[i + 3];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) continue;
        const ux = (bx - ax) / len, uz = (bz - az) / len, rx = -uz, rz = ux;
        for (let t = 0; t < len; t += 10) {
          const t1 = Math.min(len, t + 10);
          const d = along + t;
          if (dash && d % (dash[0] + dash[1]) >= dash[0]) continue;
          for (let k = 0; k < across; k++) {
            const c0 = -width / 2 + (width * k) / across, c1 = -width / 2 + (width * (k + 1)) / across;
            for (const tt of [t, t1])
              for (const cc of [c0, c1]) {
                const x = ax + ux * tt + rx * cc, z = az + uz * tt + rz * cc;
                pos.push(x, lift(x, z, up), z);
              }
            idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
            n += 4;
          }
        }
        along += len;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      scene.add(m);
    };
    /** An area (an apron) filled with 5 m squares laid over the ground. */
    const area = (poly: number[], up: number, mat: THREE.Material) => {
      const xs = poly.filter((_, i) => i % 2 === 0), zs = poly.filter((_, i) => i % 2 === 1);
      const pos: number[] = [];
      const idx: number[] = [];
      let n = 0;
      for (let x = Math.min(...xs); x < Math.max(...xs); x += 5)
        for (let z = Math.min(...zs); z < Math.max(...zs); z += 5) {
          if (!inPoly(poly, x + 2.5, z + 2.5)) continue;
          for (const [px, pz] of [[x, z], [x + 5, z], [x, z + 5], [x + 5, z + 5]]) pos.push(px, lift(px, pz, up), pz);
          idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
          n += 4;
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      scene.add(m);
    };
    for (const r of field.runways) {
      ribbon(r.points, r.width, 0.12, tarmac);
      ribbon(r.points, 0.9, 0.16, paint, [24, 16]); // the centre line
    }
    for (const t of field.taxiways) ribbon(t.points, t.width, 0.1, tarmac);
    for (const a of field.aprons) area(a, 0.11, apronMat);
  }
  // A few people working there, and the airfield's fire engine and ambulance, by the hangars
  {
    const by = airport.parkingSlots.slice(-2);
    const truck = (colour: number, stripe: number, len: number, x: number, z: number, heading: number) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.8, len), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.5 }));
      body.position.y = 1.6;
      const band = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.4, len + 0.02), new THREE.MeshStandardMaterial({ color: stripe, roughness: 0.5 }));
      band.position.y = 1.2;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.3), new THREE.MeshStandardMaterial({ color: 0x2060ff, emissive: 0x1040ff, emissiveIntensity: 0.8 }));
      lamp.position.set(0, 3.1, -len / 2 + 0.6);
      g.add(body, band, lamp);
      g.traverse((o) => (o.castShadow = true));
      g.position.set(x, airGround(x, z), z);
      g.rotation.y = heading;
      scene.add(g);
    };
    if (by[0]) truck(0xc8102e, 0xf2d21a, 7.5, by[0].x + 18, by[0].z + 6, by[0].heading); // the fire engine
    if (by[1]) truck(0xf4f4f0, 0x2a8a3a, 5.6, by[1].x - 16, by[1].z + 6, by[1].heading); // the ambulance
    airport.parkingSlots.slice(0, 4).forEach((sp, i) => {
      const f = buildHumanFigure(7700 + i);
      f.group.position.set(sp.x + 6, airGround(sp.x + 6, sp.z + 3), sp.z + 3);
      f.group.rotation.y = sp.heading + 1.2;
      f.group.traverse((o) => (o.castShadow = true));
      scene.add(f.group);
    });
  }
  const entryOf = (a: Aircraft) => fleet.find((f) => f.craft === a);
  const unpiloted = new Set<Aircraft>(); // bailed out of: flying on, nose down, until it comes down
  // a parachute over you while you come down
  const canopy = buildCanopy(), ejectionSeat = buildEjectionSeat();
  figure.add(canopy, ejectionSeat);
  const jetpack = buildJetpack();
  figure.getObjectByName("torso")!.parent!.add(jetpack);
  /** The jetpack on or off (B, God Mode, the console). */
  const wearJetpack = () => (controls.onFoot.wear() ? "Jetpack · hold Space" : "Jetpack off");
  const besideOwnPlane = () => besidePlane(ownPlane);
  /** A grounded, sound aircraft within reach on foot, if any. */
  const planeInReach = () => {
    if (controls.mode() !== "walk") return undefined;
    const me = controls.player();
    return planeInReachOf(fleet, me.x, me.y, me.z);
  };
  const nearOwnPlane = () => planeInReach() !== undefined;
  // Bicycles about the towns: E to ride one (it goes where you leave it); your car waits where it was
  // (each road's own, by its id: a sector come or gone moves none of them; one ridden and left, or ordered, is kept
  // wherever it is: `key` and `home` say which were placed, and where)
  const bikes: { x: number; z: number; heading: number; mesh: THREE.Group; motor?: boolean; key?: string; home?: { x: number; z: number }; slide?: LeftBike["slide"] }[] = [];
  /** The bicycles and motorbikes parked on the roads held: those of roads come added, those of roads gone taken
   * away (unless ridden, or moved from where they were parked). */
  const placeBikesNow = () => {
    const want = new Map<string, { b: { x: number; z: number; heading: number }; motor: boolean }>();
    for (const b of bikesByRoad(publicRoads, BIKES_PER_KM, 11)) want.set(b.key, { b, motor: false });
    // and motorbikes, fewer, on their stands (items/motorbikes.ts): E to ride one, as a bicycle
    for (const b of bikesByRoad(publicRoads, MOTORBIKES / 525, MOTORBIKE_SEED)) want.set(`m:${b.key}`, { b, motor: true });
    for (let i = bikes.length - 1; i >= 0; i--) {
      const k = bikes[i];
      const parked = k.key && k.home && k.mesh.visible && k.x === k.home.x && k.z === k.home.z;
      if (parked && !want.has(k.key!)) {
        scene.remove(k.mesh);
        bikes.splice(i, 1);
      } else if (k.key) want.delete(k.key);
    }
    for (const [key, { b, motor }] of want) {
      const mesh = motor ? buildMotorbikeMesh(motorbikeColourFor(b)) : buildBikeMesh(bikeColourFor(b));
      mesh.position.set(b.x, airGround(b.x, b.z), b.z);
      mesh.rotation.set(0, b.heading, motor ? STAND_LEAN : 0.25); // leaning on its stand
      scene.add(mesh);
      bikes.push({ x: b.x, z: b.z, heading: b.heading, mesh, ...(motor ? { motor: true } : {}), key, home: { x: b.x, z: b.z } });
    }
  };
  placeBikesNow();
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
  let riderPaint = BIKE_COLOURS[0];
  let cycling: { carAt: { x: number; z: number; heading: number; damage: number; fuel?: number }; motor?: boolean } | undefined;
  const nearestBike = () => {
    if (controls.mode() !== "walk") return undefined;
    const me = controls.player();
    let best: (typeof bikes)[number] | undefined;
    let bestD = BIKE_REACH;
    for (const b of bikes) {
      const d = Math.hypot(b.x - me.x, b.z - me.z);
      if (d < bestD && b.mesh.visible) {
        bestD = d;
        best = b;
      }
    }
    return best;
  };
  const showBikeBody = (on: boolean) => {
    const paint = riderBikes.get(riderPaint);
    const riders = [...riderBikes.values()] as THREE.Object3D[];
    for (const c of carMesh.children) c.visible = riders.includes(c) ? on && c === paint : !on;
  };
  /** Off the bike: it stays where it is; your car goes back where you left it. */
  const getOffBike = () => {
    if (!cycling) return;
    const bike = controls.car();
    const { carAt } = cycling;
    cycling = undefined;
    if (bike) {
      const spot = bikes.find((b) => !b.mesh.visible) ?? bikes[0];
      spot.mesh.userData.fuel = bike.fuel;
      Object.assign(spot, { x: bike.x, z: bike.z, heading: bike.heading });
      spot.mesh.position.set(bike.x, airGround(bike.x, bike.z), bike.z);
      spot.mesh.rotation.set(0, bike.heading, spot.motor ? STAND_LEAN : 0.25);
      spot.mesh.visible = true;
    }
    controls.parkCarAt(carAt.x, carAt.z, carAt.heading);
    const car = controls.car();
    if (car) {
      car.damage = carAt.damage;
      car.fuel = carAt.fuel;
      car.pedal = false;
      car.tune = undefined;
      car.topSpeed = undefined;
    }
    if (bike) controls.respawn(bike.x + Math.cos(bike.heading) * 1.2, bike.z - Math.sin(bike.heading) * 1.2);
    showBikeBody(false);
  };
  // Lights are never added or removed once the game is going (each change rebuilds every shader, a stall
  // of seconds): a few are always in the scene, at nothing, and are moved and turned up when wanted
  // One small pool of point lights serves everything (each light, lit or not, costs every pixel on the
  // screen): the nearest street lamps after dark, a room's light indoors (slot 0), a blast (slot 3)
  const pointPool = Array.from({ length: 4 }, () => {
    const l = new THREE.PointLight(0xffc98a, 0, 28, 1.6);
    scene.add(l);
    return l;
  });
  const blastLights = [pointPool[3]];
  const roomLights = [pointPool[0]];
  let nextBlastLight = 0;
  // the fireballs and the smoke off the fires (world/explosions.ts, shared), each blast with its light
  const explosions = createExplosions<THREE.PointLight>((o) => scene.add(o), (o) => scene.remove(o));
  const blasts = explosions.blasts;
  const explode = (x: number, y: number, z: number, at: number) => {
    const light = blastLights[nextBlastLight++ % blastLights.length];
    light.position.set(x, y + 1, z);
    light.color.setHex(0xffa040);
    light.distance = 80;
    light.intensity = 60;
    explosions.explode(x, y, z, at, light);
    scenery.blast(x, y, z);
    hitPane.blast({ x, y, z }, world.buildings, world.groundHeight);
    hearing.play("boom", { x, y, z });
  };

  // The waypoint you set on the big map (waypoint.ts), and the way there by road
  let waypoint: { x: number; z: number } | undefined;
  let wayRoute: number[] = [];
  let wayGraph: unknown;
  let wayAt = -Infinity;
  let wayFlown = false; // the line drawn is the straight one, flying
  const setWaypoint = (at: { x: number; z: number } | undefined) => {
    waypoint = at;
    wayRoute = [];
    wayGraph = undefined;
    wayAt = -Infinity;
    wayFlown = false;
  };
  // The mini-map, toggled with M.
  const span = tileExtent(manifest.tiles); // (not Math.min(...): a whole region's tiles overflow the stack)
  const minimap = createMinimap({
    extent: {
      x0: span.tx0 * manifest.tileSize,
      z0: span.tz0 * manifest.tileSize,
      x1: (span.tx1 + 1) * manifest.tileSize,
      z1: (span.tz1 + 1) * manifest.tileSize,
    },
    // (live: the roads and buildings held now, as sectors come and go; world.roads is a getter)
    get roads() {
      return world.roads;
    },
    get buildings() {
      return world.buildings;
    },
    get water() {
      return world.water;
    },
    held: world.laidGround,
    // the sea and the coast from the ground (until the bake's map.png has them): past the tiles nothing's known
    sea: {
      ground: world.tileGround,
      seaLevel: SEA_LEVEL,
      known: world.groundRead,
    },
    airfield: world.airfield,
    pictures: map.pictures(), // (each whole region: the bake's)
    worldAt: mapGround.at,
    key: [
      ...SUBSTANCES.map((sub) => ({ colour: `#${PACKET_COLOURS[sub.id].toString(16).padStart(6, "0")}`, shape: "dot" as const, text: `${sub.name} (packet)` })),
      { colour: "#7ee07a", shape: "square" as const, text: "Cash dropped" },
      { colour: "#c8ff3c", shape: "diamond" as const, text: "Dealer" },
      { colour: "#1c3fb0", shape: "pig" as const, text: "Police officer" },
      ...CHARACTERS.map((c) => ({ colour: c.map.colour, shape: "footprint" as const, text: c.map.key })),
      { colour: "#e0a020", shape: "pint" as const, text: "Pub or bar" },
      { colour: "#ff3b3b", shape: "weapon" as const, text: "Weapon" },
      { colour: "#ffffff", shape: "plane" as const, text: "Aircraft (flying)" },
      { colour: "#9fe3ff", shape: "plane" as const, text: "Aircraft you can take (E)" },
      { colour: "#5ab0ff", shape: "bike" as const, text: "Bicycle" },
      { colour: "#ffd23f", shape: "square" as const, text: "Bus stop (J: timetable)" },
      { colour: "#c8102e", shape: "square" as const, text: "Rail replacement coach" },
      { colour: "#d02a30", shape: "square" as const, text: "Your car" },
      { colour: "#c9ccd0", shape: "dot" as const, text: "Traffic" },
      { colour: "#f2c21a", shape: "diamond" as const, text: "Train" },
      { colour: "#ffffff", shape: "square" as const, text: "Station" },
      { line: "#2a2a2a", width: 3, text: "Railway" },
      { line: "#d9d6cf", width: 5, text: "Road" },
      { line: ROUTE_COLOUR, width: 4, text: "Your way to the waypoint" },
      { line: "#b9ad8a", width: 2, text: "Footpath or track" },
      { area: "#8a857c", text: "Building" },
      { area: "#3d6a8a", text: "Water" },
    ],
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !e.repeat) minimap.toggleBig();
    if (e.code === "KeyN" && !e.repeat) minimap.toggle();
    if (e.code === "KeyR" && !e.repeat && controls.mode() === "walk") combat.reload(combatClock);
    if (e.code === "KeyH" && !e.repeat && controls.mode() === "drive" && (!cycling || cycling.motor) && (controls.car()?.damage ?? 0) < 100) hearing.play("horn", controls.car());
    if (minimap.bigOpen() && (e.code === "Equal" || e.code === "NumpadAdd")) minimap.zoomBig(1);
    if (minimap.bigOpen() && (e.code === "Minus" || e.code === "NumpadSubtract")) minimap.zoomBig(-1);
  });

  // Time of day and weather: two real seconds to a game minute.
  // Things outside people's front doors, from the everyday to the bizarre; none left in the road. (Placed again
  // when a sector of the map comes or goes: each house's own, the same whichever others are loaded.)
  let clutterMeshes: THREE.InstancedMesh[] = [];
  const placeClutterNow = () => finish(placeClutterJob());
  /** The clutter by the doors placed again, a few pieces at a time: the old stands till the new's all found its place. */
  function* placeClutterJob(): Job {
    const roads = yield* roadIndexJob(world.roads, manifest.tileSize);
    yield* roadsideDetail.setRoads(world.roads, roads, true);
    const placed: ReturnType<typeof placeClutter> = [];
    // (each house its own run of chances: the same a hundred houses at a time as all at once)
    yield* batches(world.buildings, 100, (some) => {
      for (const p of placeClutter(some, 2026)) if (clutterFits(p, roads)) placed.push(p);
    });
    // (each placing's geometries are its own: let go on the GPU too, or every sector change kept a set)
    for (const m of clutterMeshes) {
      scene.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    clutterMeshes = [];
    clutterSolids.length = 0;
    clutterNear.length = 0;
    const clutterMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    scenery.setProps(placed);
    for (const kind of CLUTTER) {
      if (fragile.has(kind.id)) continue;
      const mine = placed.filter((p) => p.id === kind.id);
      if (!mine.length) continue;
      const mesh = new THREE.InstancedMesh(buildClutterGeometry(kind.id), clutterMat, mine.length);
      mine.forEach((p, i) => {
        clutterSolids.push(postSolid(p.x, p.z, 0.35));
        q.setFromAxisAngle(up, p.yaw);
        m4.compose(new THREE.Vector3(p.x, Math.max(world.groundHeight(p.x, p.z), SEA_LEVEL), p.z), q, one);
        mesh.setMatrixAt(i, m4);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `clutter:${kind.id}`;
      scene.add(mesh);
      clutterMeshes.push(mesh);
      clutterNear.push(nearInstances(mesh));
      yield;
    }
  }
  function clutterFits(p: { x: number; z: number }, roads: RoadIndex) {
    if (onRoad(p.x, p.z, roads)) return false;
    // not inside a wall or a neighbour's house: the buildings alone (as when first placed), never the clutter
    // placed before, which each piece would otherwise find itself inside
    const free = buildingIndex ? resolve(p.x, p.z, 0.4, buildingIndex) : p;
    return Math.hypot(free.x - p.x, free.z - p.z) < 0.05;
  }
  placeClutterNow();

  // The railway: the Cambrian Line from OpenStreetMap, its stations, and two trains running it.
  let rail: Railway | undefined;
  // trains and rail replacement coaches, sent out by the timetable (a slot is reused once its run is done)
  let trains: RunningTrain[] = [];
  let trainService: ReturnType<typeof createTrainService> | undefined;
  const boards: { name: string; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; shown: string }[] = [];
  // Bus stops: at every station (where the replacement coach calls) and on the main road through each town
  // and village, a pole and a sign, with someone waiting who may have a word
  let busStops: BusStop[] = [];
  let stopsBuilt = false;
  const buildStops = () => {
    if (stopsBuilt || !rail || !places.places.length) return;
    stopsBuilt = true;
    const placed = placeBusStops(rail.stations, places, trafficSystem.driveGraph, (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL), (o) => scene.add(o));
    busStops = placed.stops;
    busRoute = stopsInOrder(busStops, rail);
    if (placed.poles && placed.flags) scene.add(placed.poles, placed.flags);
  };
  let riding: { train: number; from: string; car: number } | undefined;
  let passengers: ReturnType<typeof createPassengers> | undefined; // (made with the first trains)
  let onBus: number | undefined; // the coach or bus you're riding (its index)
  let busRoute: BusStop[] = []; // the stops in the order the coast road passes them
  let busesSentTo = -1; // minutes into the day the bus timetable has been sent out up to
  /** Whether the ground at (x, z) is in, at its full detail (or the world has none there). */
  const groundIn = (x: number, z: number) => {
    const tx = Math.floor(x / manifest.tileSize), tz = Math.floor(z / manifest.tileSize);
    return !mapGround.has(tx, tz) || world.detailed(tx, tz);
  };
  const showGardens = gardens(scene,region().gardens ?? [],world.groundHeight,groundIn);
  const nearbyTracks: ReturnType<typeof branchTracks>[] = [];
  /** The line's own height: the terrain and its own bridges, never a road bridge over it. */
  const railGround = (x: number, z: number) => Math.max(world.railHeight(x, z), SEA_LEVEL);
  const onPlatform = (x: number, z: number) => world.platformAt(x, z) ?? railGround(x, z); // (on the platform, where it's on one)
  const awayRails: AwayRailway[] = [];
  stationSolids = () => [...shelterSolids, ...awayRails.flatMap((a) => a.solids())];
  /** The platforms of every railway: the map's own, and those near you of the regions joined on. */
  const setPlatforms = () => {
    const all = [...(rail ? [{ lines: rail.platforms, widths: rail.platformWidths }] : []), ...awayRails.map((a) => a.lines())];
    world.setPlatforms(all.flatMap((a) => a.lines), all.flatMap((a) => a.widths));
  };
  const setRailLines = () => {
    const [own = [], ...more] = [rail?.points, ...awayRails.map((a) => a.line)].filter((l) => l !== undefined);
    world.setRailLine(own, more); // (a footbridge or a road over a line: lifted clear of the trains)
  };
  /** The joined regions' platforms and stations near you: come and gone as the map's sectors do. Whether any did. */
  const layAwayStations = (): boolean => {
    const me = controls.player();
    const changed = awayRails.filter((a) => a.move(me.x, me.z));
    if (!changed.length) return false;
    setPlatforms();
    for (const a of changed) a.build();
    return true;
  };
  joins.forEach((_, k) => {
    void map
      .railway(k + 1)
      .then((j) => {
        const away = awayRailway(scene, j, { ground: railGround, stand: onPlatform, keep: (x, z) => mapGround.at(x, z) >= 0 });
        awayRails.push(away);
        if (away.bridges.length) world.addBridges(away.bridges, "rail", true);
        nearbyTracks.push(branchTracks(scene, { branches: away.branches }, railGround, groundIn));
        setRailLines();
        if (away.line) {
          minimap.addLine(away.line, "#2a2a2a", 3);
          minimap.addLine(away.line, "#e8e8e8", 1.5, [6, 6]);
        }
        if (layAwayStations()) solidRebuild?.();
      })
      .catch((e) => console.warn(e));
  });
  map
    .railway(0)
    // (its track is laid on its own ground: read first, if you start in a region joined on)
    .then(async (j) => ((await world.near(0, 0)) ? j : Promise.reject(new Error("railway: no ground to lay it on"))))
    .then((j) => {
      if (!hasRailway(j)) return; // (a region with no railway: its file's line empty)
      // only the stations in the built world (the line runs on south, to Dyffryn and beyond, off the map)
      const r = trimRailway(parseRailway(j), (x, z) => mapGround.at(x, z) >= 0);
      rail = r;
      trainService = createTrainService(r, (x, z) => world.railHeight(x, z), (car) => scene.add(car));
      trains = trainService.trains;
      const ground = railGround;
      // the line's bridges (Pont Briwet): the ground follows their decks, so the track and trains cross them
      const bridgesOfLine = (j as { bridges?: number[][] }).bridges ?? [];
      if (bridgesOfLine.length) world.addBridges(bridgesOfLine.map((points) => ({ points, width: 6 })), "rail");
      nearbyTracks.push(branchTracks(scene,j,ground,groundIn));
      setRailLines();
      // the track (trackMesh.ts): ballast, sleepers and two rails along every road: the line, each passing
      // loop's other road, the sidings
      const track = trackGeometry([r, ...r.loops, ...r.sidings], ground);
      const mesh = (pos: Float32Array, colour: number, rough: number, metal = 0) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal, side: THREE.DoubleSide }));
        m.receiveShadow = true;
        if (pos === track.ballast) closeDetail(m.material,"ballast");
        m.name = "railway";
        scene.add(m);
      };
      mesh(track.ballast, 0x6f6a62, 1);
      mesh(track.rails, 0x8c8f93, 0.3, 0.8);
      const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.14, 0.26), new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.9 }), track.sleepers.length);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const one = new THREE.Vector3(1, 1, 1);
      track.sleepers.forEach((sl, i) => {
        q.setFromAxisAngle(up, sl.heading);
        sleepers.setMatrixAt(i, m4.compose(new THREE.Vector3(sl.x, sl.y, sl.z), q, one));
      });
      closeDetail(sleepers.material,"sleeper");
      sleepers.receiveShadow = true;
      scene.add(sleepers);
      // platforms and stations: a raised slab, a shelter and the name on a sign (stations.ts)
      const slabs = platformMesh(r.platforms, r.platformWidths, ground);
      // the platforms as ground you stand on, before what stands on them (the shelter, the nameboard, the
      // departure boards) is placed: those stood on the ground beneath, their legs buried in the slab
      setPlatforms();
      const stand = onPlatform;
      if (slabs) scene.add(slabs);
      for (const st of r.stations) {
        const { objects, solid } = stationThings(r, st, stand);
        scene.add(...objects);
        shelterSolids.push(solid);
      }
      // departure boards under each station's sign, kept up to date from the timetable
      for (const spot of boardSpots(r)) {
        const c = document.createElement("canvas");
        c.width = 512;
        c.height = 256;
        const tex = new THREE.CanvasTexture(c);
        // standing on the platform, facing the line (as the nameboard; the native game's stands the same way)
        const board = signBoard(tex, 2.4, 1.2, { facing: spot.facing, bottom: 1.1 });
        board.position.set(spot.x, stand(spot.x, spot.z), spot.z);
        scene.add(board);
        boards.push({ name: spot.name, canvas: c, tex, shown: "" });
      }
      solidRebuild?.();
      minimap.addLine(r.points, "#2a2a2a", 3);
      minimap.addLine(r.points, "#e8e8e8", 1.5, [6, 6]);
    })
    .catch((e) => console.warn(e));
  const trainPose = (k: number, car: number) => trainService!.pose(k, car);
  const nextStation = (t: Train) => {
    if (!rail) return undefined;
    const ahead = rail.stations.filter((s) => (s.along - t.along) * t.dir > 1);
    return t.dir === 1 ? ahead[0] : ahead[ahead.length - 1];
  };
  /** Aboard, the next stop's name: the train's station, or the bus's stop. */
  const nextRideStop = (): string | undefined => {
    if (riding) {
      const t = trains[riding.train]?.t;
      return t ? nextStation({ ...t, along: t.along + t.dir * 2 })?.name : undefined;
    }
    return onBus !== undefined ? coachService.nextStop(onBus) : undefined;
  };
  /** Aboard: pay SKIP_FARE (G) to be at the next stop now, the ride skipped (as the ports' X). */
  const skipRide = () => {
    const next = nextRideStop();
    const at = riding ? rail?.stations.find((st) => st.name === next) : busStops.find((st) => st.name === next);
    if (!next || !at) return overlay.say("No stop ahead");
    if (!pay(wallet, SKIP_FARE)) return overlay.say(`Skipping costs £${SKIP_FARE} · you have £${wallet.cash.toFixed(2)}`);
    riding = undefined;
    onBus = undefined;
    controls.seatAt(undefined);
    figure.visible = true;
    controls.respawn(at.x, at.z);
    overlay.say(`${next} · £${SKIP_FARE}`);
  };
  const boardableTrain = () => {
    if (!rail || riding || controls.mode() !== "walk") return undefined;
    const me = controls.player();
    // a train stood at a station, with you within a few metres of either car
    return trains.findIndex(({ t }, k) => t.waiting > 0 && !!t.at && [0, 1].some((c) => {
      const p = trainPose(k, c);
      return besideCar(p, me.x, me.z);
    }));
  };

  // Rooms you can see into: the furnished interiors of the buildings nearest you, built a few at a time.
  const glimpses = new Map<number, THREE.Group>();
  const GLIMPSE_MAX = () => gfx.rooms; // the graphics setting: how many nearby buildings show their rooms
  let glimpseCheck = 0;
  const updateGlimpses = (now: number) => {
    if (now - glimpseCheck < 400) return;
    glimpseCheck = now;
    const me = controls.player();
    const near = glimpsed(world.buildings, me, GLIMPSE_MAX(), indoors?.building.id);
    const keep = new Set(near.map((b) => b.id));
    for (const [id, room] of glimpses) {
      if (keep.has(id)) continue;
      scene.remove(room);
      room.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      glimpses.delete(id);
    }
    // build at most one a check, nearest first, so walking about never stutters
    const next = near.find((b) => !glimpses.has(b.id));
    if (next) {
      const room = buildInterior(next, world.groundHeight, { lights: false });
      room.traverse((o) => {
        if (o.name === "panes" || o.name === "door") o.visible = false; // the outside glass and door are already there
      });
      scene.add(room);
      glimpses.set(next.id, room);
    }
    setFurnished(glimpses.keys());
  };

  // Traffic: cars on the roads, more by day and at rush hour, few at night, coming and going out of sight.
  const trafficSystem = createTraffic(publicRoads, (x, z, y) => world.floorHeight(x, z, y)); // no traffic on the private land either
  const traffic = trafficSystem.vehicles;
  const coachService = createCoaches(() => trafficSystem.driveGraph, (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL), (o) => scene.add(o));
  for (const m of trafficSystem.meshes) scene.add(m);

  // Where you are, by name, from OpenStreetMap's places and named areas.
  let places: Places = { places: [], areas: [] };
  const placesReady = map
    .places()
    .then((found) => {
      const j = found as { streets?: unknown[] };
      places = parsePlaces(j);
      minimap.setPlaces(places.places);
      if (Array.isArray(j.streets)) minimap.setSearchStreets(parsePlaces({places:j.streets,areas:[]}).places);
    })
    .catch((e) => console.warn(e));
  let district = "";
  // smoke and fire from a damaged car
  let wreckOf: unknown;
  let burningSince: number | undefined;
  const smoke = Array.from({ length: 40 }, () => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0x777777, transparent: true, opacity: 0, depthWrite: false }));
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, life: 0 };
  });
  // Wrecks: burnt black and broken up where they came down, smoking for a while, cleared after two minutes
  const SMOKE_GREY = new THREE.Color(0x555555);
  // the wrecks and their fires (air/airport.ts); the fireballs and the smoke over them, world/explosions.ts
  const fires = airport.fires;
  const stepWrecks = (dt: number, at: number) => {
    airport.stepWrecks(at);
    explosions.step(dt, at, fires, (light, age, gone) => {
      if (light) light.intensity = gone ? 0 : Math.max(0, 60 - age * 50); // back to the pool when it's gone
    });
  };
  let carShell = false; // the car's mesh is showing a burnt-out shell
  // the car you're in: its kind and year (a new car brought with V gets its own year)
  let carSeen: unknown;
  let carYear = 2009;
  let carKind: CarKind = "hatchback";
  let nextCar: { kind: CarKind; colour: number } | undefined; // the car you've just taken, to look and go like it
  let districtAt0 = 0;
  const clock = { minutes: 9 * 60, day: today() }; // a new game starts at nine this morning, today's real date

  // The stars: points far off round the camera, coming out as it gets dark and the sky is clear.
  const STAR_COUNT = 2500;
  const STAR_DISTANCE = 30000;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starCol = new Float32Array(STAR_COUNT * 3);
  scatterStars(STAR_COUNT, 1405).forEach((st, i) => {
    starPos.set([st.x * STAR_DISTANCE, st.y * STAR_DISTANCE, st.z * STAR_DISTANCE], i * 3);
    const warm = (i % 7) / 7; // a touch of colour: bluish to warm white
    starCol.set([st.brightness * (0.85 + 0.15 * warm), st.brightness * 0.9, st.brightness * (1 - 0.15 * warm)], i * 3);
  });
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -1;
  scene.add(stars);

  // The moon: a disc lit to its phase, drawn afresh as the phase moves on.
  const MOON_DISTANCE = 28000;
  const moonCanvas = document.createElement("canvas");
  moonCanvas.width = moonCanvas.height = 256;
  const moonTex = new THREE.CanvasTexture(moonCanvas);
  moonTex.colorSpace = THREE.SRGBColorSpace;
  const moonMat = new THREE.SpriteMaterial({ map: moonTex, transparent: true, fog: false, depthWrite: false });
  const moon = new THREE.Sprite(moonMat);
  moon.scale.setScalar(MOON_DISTANCE * 0.055); // about three degrees across, larger than life so its phase reads on screen
  moon.renderOrder = -1;
  scene.add(moon);
  let drawnPhase = -1;
  const drawMoon = (phase: number) => {
    const g = moonCanvas.getContext("2d")!;
    const r = 120;
    g.clearRect(0, 0, 256, 256);
    g.save();
    g.translate(128, 128);
    g.fillStyle = "rgba(60,66,80,0.35)"; // the dark side, faint with earthshine
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    // the lit part: a half disc on the sunward side (the right while waxing, seen from Wales) plus or minus the terminator's ellipse
    const waxing = phase < 0.5;
    const k = Math.cos(phase * Math.PI * 2); // 1 new, -1 full
    g.fillStyle = "#f4f1e6";
    g.beginPath();
    g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, !waxing);
    g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0 ? waxing : !waxing);
    g.fill();
    // a few darker seas
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = "rgba(150,150,140,0.35)";
    for (const [x, y, s] of [[-30, -35, 28], [20, -20, 22], [10, 30, 30], [-45, 25, 18], [40, 45, 14]]) {
      g.beginPath();
      g.arc(x, y, s, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    moonTex.needsUpdate = true;
  };
  const weather = newWeather();
  const clockEl = document.createElement("div");
  clockEl.style.cssText =
    "position:fixed;top:312px;right:8px;width:220px;text-align:center;font:bold 16px ui-monospace,Menlo,monospace;" +
    // (an outline as well as the shadow: against a pale sky the shadow alone left it hard to read)
    "color:#fff;text-shadow:0 0 2px #000,0 0 2px #000,0 1px 3px #000;pointer-events:none;white-space:pre-line;line-height:1.35;";
  clockEl.id = "hud-clock";
  document.body.appendChild(clockEl);
  const daySky = new THREE.Color(SKY);
  const nightSky = new THREE.Color(0x1a2840);
  const greySky = new THREE.Color(0x8a939b);
  const fogColour = new THREE.Color();

  // Street lamps: posts along the lit roads; their heads glow at night and the nearest few really light the street.
  // (placed again along the roads loaded when a sector of the map comes or goes)
  let lamps: ReturnType<typeof placeStreetLights> = [];
  const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 6, 6).translate(0, 3, 0);
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.7 });
  const headMaterial = new THREE.MeshStandardMaterial({ color: 0x777064, emissive: 0x000000 });
  headMaterial.userData.glowsAfterDark = true; // (dark by day: the ports' capture marks the heads to light up at night)
  let posts: THREE.InstancedMesh | undefined;
  let heads: THREE.InstancedMesh | undefined;
  let pools: { ground: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }; glow: { mesh: THREE.Points; mat: THREE.PointsMaterial } } | undefined;
  // every lamp along the roads held (allLamps), and the ones drawn: those within LAMP_REACH of the camera, picked
  // again as you go (a county's lamps, posts and pools, were over a million triangles, most of them too far to see)
  const LAMP_REACH = 1000;
  const LAMP_REPICK = 300;
  let allLamps: ReturnType<typeof placeStreetLights> = [];
  let lampRevision = 0;
  let lampsAt = { x: Infinity, z: Infinity };
  const placeLamps = () => finish(placeLampsJob());
  function* placeLampsJob(): Job {
    allLamps = yield* streetLightsJob(world.roads);
    scenery.setLamps(allLamps);
    lampsAt = { x: Infinity, z: Infinity };
    drawLampsNear(camera.position.x, camera.position.z);
  }
  // the pools' and glows' texture and materials: made once, every placing's (made per placing they leaked)
  const poolTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffc070, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
  const glowMat = new THREE.PointsMaterial({ map: poolTex, color: 0xffc070, size: 2.4, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const drawLampsNear = (cx: number, cz: number) => {
    lampsAt = { x: cx, z: cz };
    for (const o of [posts, heads, pools?.ground.mesh, pools?.glow.mesh]) {
      if (!o) continue;
      scene.remove(o);
      // (the posts share one geometry, kept; the heads' and the pools' are each placing's own)
      if (o !== posts) (o as THREE.Mesh).geometry.dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    }
    lampRevision = scenery.revision;
    lamps = allLamps.filter((l) => Math.abs(l.x - cx) <= LAMP_REACH && Math.abs(l.z - cz) <= LAMP_REACH && !scenery.brokenLamp(l));
    const postMesh = new THREE.InstancedMesh(postGeo, postMaterial, lamps.length);
    const headMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.15, 0.25).translate(0, 6, 0), headMaterial, lamps.length);
    headMesh.name = "lamps:heads";
    const m4 = new THREE.Matrix4();
    lamps.forEach((l, i) => {
      m4.makeTranslation(l.x, Math.max(world.groundHeight(l.x, l.z), SEA_LEVEL), l.z);
      postMesh.setMatrixAt(i, m4);
      headMesh.setMatrixAt(i, m4);
    });
    postMesh.castShadow = true;
    postMesh.name = "lamps";
    scene.add(postMesh, headMesh);
    posts = postMesh;
    heads = headMesh;
    // Every lamp's pool of light on the ground beneath it, and a glow round its head, after dark: drawn all
    // at once and cheaply (only the nearest few lamps have a real light; each real light costs every pixel)
    pools = (() => {
      // the pool on the road: a small grid laid over the ground (on a slope a flat square would cut into it)
      const ground = (() => {
        const N = 5, SIZE = 16;
        const pos = new Float32Array(lamps.length * (N + 1) * (N + 1) * 3);
        const uv = new Float32Array(lamps.length * (N + 1) * (N + 1) * 2);
        const idx: number[] = [];
        lamps.forEach((l, k) => {
          const base = k * (N + 1) * (N + 1);
          for (let j = 0; j <= N; j++)
            for (let i = 0; i <= N; i++) {
              const x = l.x + (i / N - 0.5) * SIZE, z = l.z + (j / N - 0.5) * SIZE;
              const v = base + j * (N + 1) + i;
              pos.set([x, Math.max(world.groundHeight(x, z), SEA_LEVEL) + 0.18, z], v * 3);
              uv.set([i / N, j / N], v * 2);
            }
          for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++) {
              const a = base + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
              idx.push(a, c, b, b, c, d);
            }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeBoundingSphere();
        const mat = poolMat;
        const mesh = new THREE.Mesh(g, mat);
        mesh.frustumCulled = false;
        mesh.visible = false;
        scene.add(mesh);
        return { mesh, mat };
      })();
      const at = new Float32Array(lamps.length * 3);
      lamps.forEach((l, i) => {
        const y = Math.max(world.groundHeight(l.x, l.z), SEA_LEVEL);
        at.set([l.x, y + 5.85, l.z], i * 3);
      });
      // round each head, a glow that always faces you (points, drawn all at once)
      const glowGeo = new THREE.BufferGeometry();
      glowGeo.setAttribute("position", new THREE.BufferAttribute(at, 3));
      const glowPoints = new THREE.Points(glowGeo, glowMat);
      glowPoints.frustumCulled = false;
      glowPoints.visible = false;
      scene.add(glowPoints);
      return { ground, glow: { mesh: glowPoints, mat: glowMat } };
    })();
  };
  placeLamps();
  const lampLights = pointPool;
  const headlight = new THREE.SpotLight(0xfff2d8, 0, 60, 0.55, 0.5, 1.2);
  headlight.position.set(0, 0.7, -1.5);
  headlight.target.position.set(0, 0, -20);
  carMesh.add(headlight, headlight.target);

  // Rain: streaks falling round the camera.
  const DROPS = 1600;
  const rainPos = new Float32Array(DROPS * 6);
  for (let i = 0; i < DROPS; i++) {
    rainPos[i * 6] = (Math.random() - 0.5) * 60;
    rainPos[i * 6 + 1] = Math.random() * 30;
    rainPos[i * 6 + 2] = (Math.random() - 0.5) * 60;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaab8c4, transparent: true, opacity: 0 }));
  rainLines.frustumCulled = false;
  scene.add(rainLines);
  let windowMaterials: THREE.MeshStandardMaterial[] | undefined;
  const PACKET_CSS: Record<string, string> = Object.fromEntries(
    Object.entries(PACKET_COLOURS).map(([k, v]) => [k, `#${v.toString(16).padStart(6, "0")}`]),
  );
  const carried = () => SUBSTANCES.filter((s) => habit.stash[s.id] > 0);
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyT") chosen += 1;
    if (e.code === "KeyG" && !e.repeat && (riding || onBus !== undefined)) return skipRide(); // (aboard: skip the ride)
    // at the controls: G (X) the gear, T (RB) a jump jet's mode; nothing taken while flying
    if (controls.mode() === "pilot") {
      if (e.repeat) return;
      if (e.code === "KeyG") overlay.say(GEAR_SAID[toggleGear(ownPlane)]);
      const m = e.code === "KeyT" ? toggleVtol(ownPlane) : undefined;
      if (m) overlay.say(VTOL_SAID[m]);
      return;
    }
    if (e.code === "KeyG" && !e.repeat) {
      const have = carried();
      if (have.length === 0) return;
      const s = have[chosen % have.length];
      if (take(habit, s.id)) {
        overlay.say(`${s.name} taken`);
        if (habit.warning) {
          overlay.say(habit.warning); // (close to overdosing)
          habit.warning = undefined;
        }
        combat.reportUse();
      }
    }
  });
  let lastFilter = "none";
  const impairment = createImpairment();
  controls.setImpairment(impairment);
  let impairedAt = { x: 0, z: 0 };
  const baseFov = camera.fov;
  let aimZoom = 1;

  // Initialise the view before walking, restoring a save or arriving from
  // another region. Otherwise a coordinate link respawns at the origin.
  camera.position.set(START.x, Math.max(START.y, world.groundHeight(START.x, START.z) + 20), START.z);
  /** Your car where you left it in the other regions. */
  const elsewhere: NonNullable<SaveState["elsewhere"]> = { ...saved?.elsewhere };
  const garage = readGarage(saved?.garage ?? {kind:carKindFor(Math.random())});
  carKind = garage.kind;
  let appearance = appearanceFrom(saved?.appearance);
  const mannequin = buildHumanFigure(4242, true, true).group;
  const previewHead = mannequin.getObjectByName("head")!.parent!;
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x394652);
  const keyLight = new THREE.DirectionalLight(0xfff0da, 2.2);
  keyLight.position.set(2, 3, -3);
  studio.add(mannequin, keyLight, new THREE.HemisphereLight(0xe0efff, 0xad9586, 1.6));
  const portraitCamera = new THREE.PerspectiveCamera(30, 1, 0.02, 12);
  let layer = weatherLayer(appearance,weather.kind);
  const redrawOutfit = () => {
    layer = weatherLayer(appearance,weather.kind);
    dressForWeather(appearance,weather.kind,player.group,driver.group,mannequin);
    showCabin = driverDetail(driver.group,appearance);
  };
  redrawOutfit();
  // arriving from another region (src/region/travel.ts): how, taken up once
  const arriving = (() => {
    try {
      const c = carriedHere(sessionStorage.getItem(TRAVEL_KEY), region().id, Date.now());
      sessionStorage.removeItem(TRAVEL_KEY);
      return c;
    } catch {
      return undefined;
    }
  })();
  if (saved) {
    if (placed) controls.restore(saved);
    else if (saved.car) {
      const { car: _car, ...now } = controls.snapshot();
      controls.restore({ ...now, car: saved.car });
    }
    combat.restore(saved);
    for (const [id, n] of Object.entries(saved.stash ?? {})) habit.stash[id as SubstanceId] = n;
    if (saved.sanity !== undefined) habit.sanity = saved.sanity;
    controls.onFoot.pack.worn = !!saved.jetpack;
    controls.onFoot.pack.fuel = saved.jetFuel ?? 1;
    controls.onFoot.pack.nitrous = saved.jetNitrous ?? 1;
    if (saved.cash !== undefined) wallet.restore(saved.cash);
    if (saved.minutes !== undefined) clock.minutes = saved.minutes;
    if (saved.day !== undefined) clock.day = saved.day;
    if (saved.weather) weather.kind = weather.next = saved.weather;
    // saved in a boat: back in it, where it was
    if (saved.boat && boats.list[saved.boat.mooring]) {
      const b = boats.list[saved.boat.mooring].boat;
      b.x = saved.boat.x;
      b.z = saved.boat.z;
      b.heading = saved.boat.heading;
      b.fuel = saved.boat.fuel;
      boating = saved.boat.mooring;
    }
    // saved while you were down (closed or reloaded on the Wasted screen): come round at a health centre, clean,
    // as the screen would have had you, not where you fell (the health centres come with the place names)
    if (saved.down)
      void placesReady.then(() => {
        const wake = hospitalWake() ?? nearbyStreet();
        leaveEverything();
        controls.respawn(wake.x, wake.z);
        overlay.say(`Woke up at ${wake.name}`);
      });
  }
  // you start on your feet, on the ground (a new game, or one saved in the free camera came up flying in mid-air),
  // unless the address asks for a height to look from (?h=: a view, not a game)
  if (!/[?&]h=/.test(window.location.search) && controls.mode() === "fly") controls.respawn(camera.position.x, camera.position.z);
  // a new game starts at the health centre (the start view's spot was the castle's ward, the car parked in it)
  if (!placed && !asked && !arriving)
    void placesReady.then(() => {
      const start = hospitalWake() ?? nearbyStreet();
      controls.respawn(start.x, start.z);
      if (!saved?.car) controls.bringCar(); // (and your car with you, on the road there: not left where the start view was)
    });
  // on your way to another region, or another game: not saved again (you'd come back in the air past the edge, or it
  // would be written over)
  let travelling = false;
  const save = (verify = false) => {
    if (travelling) return false;
    try {
      const state = serialiseSave({ version: 1, region: region().id, elsewhere, garage, appearance, ...savedControls(), jetFuel: controls.onFoot.pack.fuel, jetNitrous: controls.onFoot.pack.nitrous, ...(controls.onFoot.pack.worn ? { jetpack: true } : {}), ...combat.snapshot(), ...(combat.isDown() ? { down: true } : {}), stash: { ...habit.stash }, sanity: habit.sanity, cash: wallet.balance(), minutes: clock.minutes, day: clock.day, weather: weather.blend >= 1 ? weather.kind : weather.next });
      games.keep(state);
      if (verify) games.keepGod(god);
      return !verify || localStorage.getItem(games.key) === state;
    } catch {
      return false;
    }
  };
  setInterval(save, 2000);
  // (back to a page you travelled from, kept by the browser as you left it: read again, with the game as it is now)
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && travelling) window.location.reload();
  });
  /** The other regions whose worlds are here to go to: looked for at the start, and again when one's refused. */
  const reachable = new Set(map.worlds.map((w) => w.region));
  const lookFor = async (id: string) => {
    try {
      const r = await fetch(`${PACKS[id].worldPath}manifest.json`, { method: "HEAD" });
      // (a server that answers anything missing with the game's own page hasn't got it)
      if (r.ok && !r.headers.get("content-type")?.includes("html")) reachable.add(id);
    } catch {
      /* not reached: not gone to */
    }
  };
  for (const { id } of destinations) if (!reachable.has(id)) void lookFor(id);
  const canReach = (id: string) => {
    if (!reachable.has(id)) void lookFor(id);
    return reachable.has(id);
  };
  const openRegion = (id: string) => window.location.assign(`${window.location.pathname}?region=${encodeURIComponent(id)}`);
  /** Set off for region `to`: the game kept whole (it's read there), and how you arrive handed over. False, and you
   * stay, if that region's world isn't here or the game couldn't be kept. */
  const setOff = (to: string, how: Omit<Carried, "from" | "to">): boolean => {
    if (travelling || !canReach(to) || !save(true)) return false;
    try {
      sessionStorage.setItem(TRAVEL_KEY, carry({ from: region().id, to, ...how }, Date.now()));
    } catch {
      return false;
    }
    travelling = true;
    return true;
  };
  window.addEventListener("pagehide", () => save());

  // Settings, the pause menu, and controllers (wired or Bluetooth, through the Gamepad API).
  let settings = (() => {
    try {
      return parseSettings(localStorage.getItem(SETTINGS_KEY));
    } catch {
      return parseSettings(null);
    }
  })();
  const flightHud = flightDisplay();
  const scaleHud = () => {
    document.documentElement.style.setProperty("--hud-scale", String(settings.hudScale));
  };
  scaleHud();
  controls.setLook(settings.sensitivity, settings.invertY);
  // a phone or tablet: the controller drawn on the screen (input/touch.ts), read as a controller
  let touch = wantsTouch() ? createTouchPad() : undefined;
  // and any screen that's touched when it wasn't taken for one (a phone the test above misses gets its controls
  // the moment it's touched, rather than none at all)
  if (!touch && "ontouchstart" in window)
    window.addEventListener("touchstart", () => (touch ??= createTouchPad()), { once: true, passive: true });
  const connectedPad = () => (navigator.getGamepads?.() ?? []).find((g) => g && g.connected) ?? touch?.pad() ?? undefined;
  // Edge on Xbox: hand the controller to the game rather than steering a mouse pointer with it
  const nav = navigator as Navigator & { gamepadInputEmulation?: string };
  if ("gamepadInputEmulation" in nav) nav.gamepadInputEmulation = "gamepad";
  const menu = createMenu({
    settings: { ...settings },
    controllerName: () => connectedPad()?.id,
    about:
      `${region().about ?? `An open world: ${region().names.en}.`}\n` +
      "The ground is real (Welsh Government 1 m LiDAR, OS Terrain 50); roads, buildings, the railway and place names come from OpenStreetMap; everything else is made up.\n\n" +
      manifest.attribution.join("\n"),
    onChange: (next) => {
      settings = next;
      scaleHud();
      controls.setLook(settings.sensitivity, settings.invertY);
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch {
        /* settings just won't be kept */
      }
    },
  });
  menu.model.onSound((name) => hearing.ui(name));
  garageMenu(menu.model,garage,habit,()=>{
    const c=controls.car(), p=controls.player();
    return !!c && !cycling && Math.abs(c.speed)<0.5 && (controls.mode()==="drive" ||
      (controls.mode()==="walk" && Math.hypot(p.x-c.x,p.z-c.z)<5));
  }, k=>{ carKind=k; setCarShape(carMesh,CAR_KINDS[k].scale); });
  const portrait = characterMenu(menu.model, () => appearance, next => {
    appearance = next;
    redrawOutfit();
  });
  gameMenu(menu.model, games, () => save(true), () => god,
    r => { travelling = true; openRegion(r); }, canReach);
  menu.onClose(() => {
    if (!connectedPad()) void canvas.requestPointerLock?.();
  });
  const openMenu = () => {
    // (not over the Wasted screen: it ran its course behind the menu, and you came round unseen)
    if (menu.isOpen() || wastedScreen.active()) return;
    if (document.pointerLockElement) document.exitPointerLock();
    menu.open();
  };
  // in the yacht, Space (A on a controller) takes the sail down, to motor (astern too, or up into the wind), and
  // sets it again
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat || boating < 0 || menu.isOpen()) return;
    const up = boats.toggleSail(boating);
    if (up !== undefined) overlay.say(up ? "Sail up" : "Sail down · on the motor");
  });
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Escape" || e.repeat) return;
    if (menu.isOpen()) menu.back();
    else if (!talk && !ordering && !recovering && !timetableOpen && !wheel.isOpen()) openMenu();
  });
  // Paused, the game's keys do nothing (E would go through a door, G take something, F fly): presses go only
  // to the menu itself, and Escape; letting go of a key still goes through, so nothing's left held down
  window.addEventListener(
    "keydown",
    (e) => {
      // down (the Wasted screen up): nothing until you come round, as the Switch's
      const down = wastedScreen.active();
      if (!down && (!menu.isOpen() || e.code === "Escape")) return;
      if (down) {
        e.stopImmediatePropagation();
        return;
      }
      // in the menu (a focused slider, say), only the keys that move about in it; E, F, G and V stay out
      const MENU_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "Tab", "Enter", "Space"];
      if (e.target instanceof HTMLElement && e.target.closest(".amenu") && MENU_KEYS.includes(e.code)) return;
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  // Escape while the pointer is captured releases it rather than sending a key: open the menu then too
  // With the big map open, its keys are the map's: moving it, back to you; nothing reaches the game
  const MAP_PAN = 0.6; // map-widths a second
  const mapKeys = new Set<string>();
  const MAP_PASS = new Set(["KeyM", "Escape", "Equal", "Minus", "NumpadAdd", "NumpadSubtract"]);
  window.addEventListener(
    "keydown",
    (e) => {
      // (typing in a box, the map's place search: the keys are its letters, stopped there from the game)
      if (!minimap.bigOpen() || MAP_PASS.has(e.code) || e.target instanceof HTMLInputElement) return;
      if (e.code === "Slash" && !e.repeat) minimap.focusSearch();
      if (e.code === "Space" || e.code === "KeyC") minimap.recentreBig();
      // a waypoint at the map's middle (Enter; E, the pad's Y / triangle, as the native ports'), or cleared if it's
      // there already
      if ((e.code === "Enter" || e.code === "KeyE") && !e.repeat) {
        const v = minimap.bigView();
        setWaypoint(toggleWaypoint(waypoint, v, v.near));
      }
      mapKeys.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  window.addEventListener("keyup", (e) => mapKeys.delete(e.code), { capture: true });
  window.addEventListener("blur", () => mapKeys.clear());
  // A right-click on the big map sets a waypoint there (waypoint.ts), or clears it
  minimap.onWaypoint((x, z, near) => setWaypoint(toggleWaypoint(waypoint, { x, z }, near)));
  // Picking somewhere on the big map takes you there (in the car, if you were driving)
  minimap.setTeleport((x, z) => onceThere(x, z, () => {
    let tx = x;
    let tz = z;
    if (wet(tx, tz)) {
      // in the sea or a lake: the nearest road instead
      const spot = roadSpots(publicRoads, x, z, 5000)[0];
      if (!spot) return overlay.say("Can't go there");
      tx = spot.x;
      tz = spot.z;
    }
    const driving = controls.mode() === "drive" && !cycling;
    const heading = controls.car()?.heading ?? controls.heading();
    leaveEverything();
    if (driving) {
      controls.parkCarAt(tx, tz, heading);
      controls.respawn(tx + 2, tz);
      controls.enterCar();
    } else controls.respawn(tx, tz);
    if (minimap.bigOpen()) minimap.toggleBig();
    overlay.say(`Arrived at ${districtAt(places, tx, tz, Math.max(world.groundHeight(tx, tz), SEA_LEVEL))}`);
  }));
  // The command console: ` or / opens it
  const consoleUi = createConsole((line) =>
    runCommand(line, {
      travelTo: (to) => {
        if (map.worlds.some((w) => w.region === to)) {
          const at = walkingStart(to);
          onceThere(at.x, at.z, () => {
            leaveEverything();
            controls.respawn(at.x, at.z);
            controls.bringCar();
          });
          return true;
        }
        if (!setOff(to, { kind: "walk", out: 0, height: 0 })) return false;
        openRegion(to);
        return true;
      },
      teleport: (x, z) =>
        onceThere(x, z, () => {
          leaveEverything();
          controls.respawn(x, z);
        }),
      spots: () => [
        ...places.places,
        ...(rail?.stations ?? []).map((st) => ({ name: `${st.name} station`, x: st.x, z: st.z })),
        ...(world.airfield ? [{ name: region().airfield?.name ?? "Airfield", x: airport.apron.x, z: airport.apron.z }] : []),
      ],
      spawn,
      combat,
      habit,
      wallet,
      clock,
      weather,
      disaster: (kind, magnitude) => startDisaster({ kind, magnitude, start: gameMinute(), length: 0 }),
      debug: { god: () => god, set, drunk, repairCar },
      god: {
        on: () => god.on,
        set: (on) => {
          // `god on` from the console: God Mode with nothing hurting you (it switched God Mode on alone, and a
          // fall still killed you)
          god = on ? { ...god, on, infiniteHealth: true } : { ...god, on };
          saveGod();
        },
      },
      fly: () => {
        if (controls.mode() === "fly") return;
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF" }));
        window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyF" }));
      },
      refuel: () => refuel(boating >= 0 ? boats.list[boating].boat : controls.mode()==="drive" ? controls.car() : controls.mode()==="pilot" ? ownPlane : controls.mode() === "walk" && controls.onFoot.pack.worn ? controls.onFoot.pack : undefined,wallet,god),
      clear: () => consoleUi.clear(),
    }),
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (consoleUi.isOpen() || menu.isOpen() || e.repeat) return;
      if (e.code === "Backquote" || e.code === "Slash") {
        e.preventDefault();
        e.stopImmediatePropagation();
        controls.releaseKeys();
        mapKeys.clear();
        mouseAiming = false;
        consoleUi.open(e.code === "Slash" ? "/" : "");
      }
    },
    { capture: true },
  );
  let pointerWasLocked = false;
  document.addEventListener("pointerlockchange", () => {
    const locked = document.pointerLockElement === canvas;
    if (pointerWasLocked && !locked && !menu.isOpen() && !talk && !ordering && !minimap.bigOpen() && !consoleUi.isOpen()) openMenu(); // the map lets the mouse go to drag it
    pointerWasLocked = locked;
  });
  window.addEventListener("gamepadconnected", () => overlay.say("Controller connected"));
  window.addEventListener("gamepaddisconnected", () => overlay.say("Controller disconnected"));
  const triggerTravel = uiTriggers();
  let padHeld = new Set<number>();
  // (marked: the pad's, not the keyboard's)
  const key = (code: string, down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, key: PAD_KEY }));
  const KEYBOARD_HELP =
    "Click to look around · W A S D move · Shift runs · Esc menu\n" +
    "Flying: Space up, Shift down, C fast · Walking: Space jumps · F switches between flying and walking\n" +
    "V brings the car · E gets in and out · Driving: W/S go and brake, A/D steer, Space handbrake\n" +
    "On foot: click to punch or shoot · 1–5 weapon slots · hold Q weapon wheel · T choose what to take · G take it\n" +
    "M large map · N corner map · E next to a dealer to buy · C talk to someone (on foot)";
  const PAD_HELP =
    "Controller: left stick move · right stick look · RT shoot/accelerate · LT brake · A jump/handbrake\n" +
    "Y use (doors, car, dealer, train) · B talk · X take · RB choose what to take · LB (hold) weapon wheel\n" +
    "D-pad: up large map, down corner map, left/right weapon slot · View walk/fly · L3 run · R3 car · Menu pause";
  /** Read the controller once a frame: menu navigation when paused, otherwise the game. */
  const pollPad = (_now: number, dt: number) => {
    // the touch screen's controller works whatever the controller setting says (it's the only way to play)
    padBoat = { throttle: 0, steer: 0 }; // (none this frame unless the pad says so below)
    const gp = settings.controller ? connectedPad() : touch?.pad();
    // what's been dragged on the touch screen, taken every frame (so a drag while something else has the
    // controls doesn't pile up and jerk the view later)
    const [touchX, touchY] = touch?.takeLook() ?? [0, 0];
    touch?.mapMode(minimap.bigOpen());
    touch?.setMode(controls.mode()); // (the triggers' labels: Gas and Brake in a car, the throttle in a plane)
    overlay.setHelp(gp ? PAD_HELP : KEYBOARD_HELP);
    if (!gp || wastedScreen.active()) {
      for (const b of padHeld) if (BUTTONS[b]?.key) key(BUTTONS[b].key!, false);
      padHeld = new Set();
      controls.setPad({ x: 0, y: 0, throttle: 0, brake: 0 });
      padAiming = false;
      return;
    }
    const st = readPad(gp, settings);
    const mapWasOpen = minimap.bigOpen();
    const travel = triggerTravel(st, menu.isOpen() || mapWasOpen, dt);
    if (menu.isOpen()) {
      const step = Math.min(0.1, Math.max(0, dt));
      if ((travel || st.look.x || st.look.y) &&
          !portrait(travel, st.look.y * (settings.invertY ? -step : step), st.look.x * step) && travel)
        menu.scrollPage(travel);
    } else if (travel) minimap.zoomBig(travel * 8);
    const { down, up } = buttonEdges(padHeld, st.pressed);
    padHeld = st.pressed;
    // let go of a button whatever's open (a menu, the garage's offer), so nothing is left held down
    for (const b of up) if (BUTTONS[b]?.key) key(BUTTONS[b].key!, false);
    if (recovering) {
      // A, X, B for the garage's three choices
      for (const b of down) {
        if (b === 0) chooseRecovery(1);
        if (b === 2) chooseRecovery(2);
        if (b === 1) chooseRecovery(3);
      }
      return;
    }
    if (menu.isOpen()) {
      for (const b of down) {
        if (b === 12) menu.move(-1);
        if (b === 13) menu.move(1);
        if (b === 14) menu.adjust(-1);
        if (b === 15) menu.adjust(1);
        if (b === 0) menu.choose();
        if (b === 1) menu.back();
        if (b === 9) menu.close();
      }
      return;
    }
    if (minimap.bigOpen()) {
      // the map open: the left stick moves it, A brings it back to you; the d-pad still zooms, M/Back closes
      if (Math.abs(st.move.x) > 0.15 || Math.abs(st.move.y) > 0.15) minimap.panBig(st.move.x * dt * MAP_PAN, -st.move.y * dt * MAP_PAN);
      if (down.includes(0)) minimap.recentreBig();
      if (down.includes(2)) minimap.teleportToCentre(); // X: go to the crosshair
    }
    for (const b of down) {
      if (minimap.bigOpen() && (b === 0 || b === 2)) continue;
      if (b === 5) rbChoseAt = performance.now() / 1000;
      if (b === 2 && controls.mode() === "walk") {
        // X: take what RB has just chosen; else reload a gun in hand; else take what you're holding
        const carrying = SUBSTANCES.some((sub) => habit.stash[sub.id] > 0);
        const does = padX(performance.now() / 1000 - rbChoseAt, !!combat.current().magazine, carrying);
        if (does === "reload") {
          combat.reload(combatClock);
          continue;
        }
      }
      if (BUTTONS[b]?.key) key(BUTTONS[b].key!, true);
      if ((b === 14 || b === 15) && minimap.bigOpen()) {
        minimap.zoomBig(b === 15 ? 1 : -1); // with the map open, the d-pad zooms it
        continue;
      }
      if (b === 14 || b === 15) {
        // the previous or next weapon slot you have something in
        const slots = combat.slots();
        const at = slots.findIndex((x) => x.slot === combat.current().slot);
        for (let k = 1; k <= slots.length; k++) {
          const i = (at + (b === 15 ? k : -k) + slots.length * 2) % slots.length;
          if (slots[i].weapons.length) {
            combat.select(i + 1);
            break;
          }
        }
      }
    }
    if (mapWasOpen || minimap.bigOpen() || menu.isOpen()) {
      controls.setPad({ x: 0, y: 0, throttle: 0, brake: 0 });
      padAiming = false;
      return;
    }
    // the triggers are throttle and brake in a car or an aircraft; on foot, LT aims down the sights; in a boat
    // the triggers or the stick drive it (boats/boatInput.ts), and you don't fight with them
    const driving = controls.mode() === "drive" || controls.mode() === "pilot";
    controls.setPad({ x: st.move.x, y: st.move.y, throttle: driving ? st.throttle : 0, brake: driving ? st.brake : 0 });
    padBoat = boatControl({ moveX: st.move.x, moveY: st.move.y, throttle: st.throttle, brake: st.brake });
    const fights = triggersFight(controls.mode(), boating);
    padAiming = !driving && fights && st.brake > 0.5;
    if (!driving && fights && st.throttle > 0.5) {
      firingUntil = combatClock+0.25;
      combat.attack(combatClock);
    }
    if (wheel.isOpen()) wheel.move(st.look.x * 14, st.look.y * 14);
    else controls.lookBy(st.look.x * 900 * dt, st.look.y * 600 * dt);
    // dragging on the right of a touch screen looks about (or points the weapon wheel)
    // (the look's sensitivity is applied by the controls themselves)
    if (touchX || touchY) {
      if (wheel.isOpen()) wheel.move(touchX, touchY);
      else controls.lookBy(touchX * 1.4, touchY * 1.4 * (settings.invertY ? -1 : 1));
    }
  };
  void FIRE;

  // God mode: a switchboard in the menu for bending the rules; applied each frame while it's on
  const saveGod = () => {
    try {
      games.keepGod(god);
    } catch {
      /* not kept */
    }
  };
  const set = <K extends keyof GodState>(k: K) => (v: GodState[K]) => {
    god = { ...god, [k]: v };
    saveGod();
  };
  const teleportTargets = () => [
    ...(region().spots ?? []),
    ...places.places.filter((p) => p.kind === "town" || p.kind === "village" || p.kind === "hamlet").map((p) => ({ name: p.name, x: p.x, z: p.z })),
    ...(rail?.stations ?? []).map((st) => ({ name: `${st.name} station`, x: st.x, z: st.z })),
    ...PUBS.map((pub) => {
      const b = world.buildings.find((x) => x.id === pub.building);
      return b?.door ? { name: pub.name, x: b.door[0] + 2, z: b.door[1] + 2 } : undefined;
    }).filter((t): t is { name: string; x: number; z: number } => !!t),
  ];
  // built just before the game loop starts, once everything it reads (the clock, drink, health...) exists
  // Graphics: presets and every setting, applied at once where it can be (surfaces and trees after a reload)
  const applyGraphics = () => {
    try {
      localStorage.setItem(GRAPHICS_KEY, JSON.stringify(gfx));
    } catch {
      /* not kept */
    }
    scaleFactor = 1;
    budget.reset();
    resize();
    composer.renderTarget1.samples = Math.min(gfx.antialias, maxSamples);
    composer.renderTarget2.samples = Math.min(gfx.antialias, maxSamples);
    const size = SHADOW_SIZE[gfx.shadows];
    if (size && sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    if (!gfx.skyLight) scene.environment = null;
    else litAt = -1e9; // rebuild the sky light next frame
  };
  const buildGraphics = () => menu.addSection("Video Settings", (ui) => {
    const set = <K extends keyof Graphics>(k: K) => (v: Graphics[K]) => {
      gfx = { ...gfx, [k]: v };
      applyGraphics();
    };
    // cycles through the five presets; from custom settings it starts again at ultra low
    ui.cycle<PresetName | "custom">("Preset", [...PRESET_NAMES], (v) => v, () => presetOf(gfx), (v) => {
      if (v === "custom") return;
      gfx = withPreset(gfx, v);
      applyGraphics();
    });
    ui.note("A preset sets everything below; change any one and it becomes custom.");
    ui.toggle("Adaptive resolution (30 or 60 fps)", () => !!gfx.adaptive, set("adaptive"));
    ui.slider("Render resolution", 0.5, 1.25, 0.05, () => gfx.resolution, set("resolution"), (v) => `${Math.round(v * 100)}%`);
    ui.slider("Render distance", 0.5, 1.5, 0.05, () => gfx.distance, set("distance"), (v) => `${Math.round(v * 100)}%`);
    ui.cycle<Shadows>("Shadows", ["off", "low", "medium", "high", "ultra"], (v) => v, () => gfx.shadows, set("shadows"));
    ui.cycle<0 | 2 | 4>("Anti-aliasing", [0, 2, 4], (v) => (v ? `${v}x` : "off"), () => gfx.antialias, set("antialias"));
    ui.toggle("Night glow", () => gfx.bloom, set("bloom"));
    ui.toggle("Sky lighting", () => gfx.skyLight, set("skyLight"));
    ui.cycle("Rooms seen through windows", [0, 6, 12, 20], (v) => (v ? `nearest ${v} buildings` : "off"), () => gfx.rooms, set("rooms"));
    ui.cycle<Surfaces>("Surfaces (after a reload)", ["plain", "detail", "photos"], (v) => ({ plain: "plain colour", detail: "made-up detail", photos: "photographed" })[v], () => gfx.surfaces, set("surfaces"));
    ui.cycle<"standard" | "high">("Tree detail (after a reload)", ["standard", "high"], (v) => v, () => gfx.trees, set("trees"));
    ui.toggle("Rendering: direct (compatibility)", () => gfx.direct, set("direct"));
    // the renderer: switched by saving and reloading (the game's kept on leaving: pagehide), as nothing of the
    // other is loaded until it's chosen
    ui.cycle<Engine>("Rendering Engine", ["classic", "eryri"], (v) => (v === "eryri" ? "ERYRI (Experimental)" : "Classic (Default)"), () => gfx.engine, (v) => {
      if (v === gfx.engine) return;
      gfx = { ...gfx, engine: v };
      applyGraphics();
      overlay.say(t("Reloading…"));
      setTimeout(() => location.reload(), 600);
    });
    ui.note("Enhanced environmental detail, physically based materials, cinematic lighting and improved vegetation. Requires more powerful graphics hardware.");
    ui.cycle<1 | 2 | 4>("Texture quality (ERYRI, after a reload)", [1, 2, 4], (v) => ({ 1: "full", 2: "half", 4: "quarter" })[v], () => gfx.eryriTextures, set("eryriTextures"));
    ui.cycle<"off" | "standard" | "dense">("Ground cover (ERYRI, after a reload)", ["off", "standard", "dense"], (v) => v, () => gfx.eryriGrass, set("eryriGrass"));
    ui.cycle<0 | 310 | 500>("Detailed trees (ERYRI, after a reload)", [0, 310, 500], (v) => (v ? `within ${v} m` : "off"), () => gfx.eryriTrees, set("eryriTrees"));
    ui.cycle<0 | 30 | 60>("Frame rate limit", [0, 60, 30], (v) => (v ? `${v} a second` : "off"), () => gfx.frameCap, set("frameCap"));
  }, { under: "options", label: "Video Settings…" });
  /** A vehicle beside you, there and then (God Mode, and the console's spawn). */
  const spawn = (kind: SpawnKind): string => {
    if (kind === "jetpack") return wearJetpack();
    const me = controls.player();
    const h = controls.heading();
    const ahead = (d: number) => ({ x: me.x - Math.sin(h) * d, z: me.z - Math.cos(h) * d, heading: h });
    if (kind === "car") {
      if (cycling) getOffBike();
      const at = ahead(5);
      controls.parkCarAt(at.x, at.z, at.heading);
      return "Car ready";
    }
    const plane = spawnPlane(wheelOut, me.x, me.z, h, kind);
    if (plane) return plane;
    const at = ahead(2);
    if (kind === "motorbike") {
      const mesh = buildMotorbikeMesh(motorbikeColourFor(at)); // (the paint it'll be ridden in)
      mesh.position.set(at.x, airGround(at.x, at.z), at.z);
      mesh.rotation.set(0, at.heading, STAND_LEAN);
      scene.add(mesh);
      bikes.push({ x: at.x, z: at.z, heading: at.heading, mesh, motor: true });
      return "Motorbike ready";
    }
    const mesh = buildBikeMesh(bikeColourFor(at)); // (the paint it'll be ridden in)
    mesh.position.set(at.x, airGround(at.x, at.z), at.z);
    mesh.rotation.set(0, at.heading, 0.25);
    scene.add(mesh);
    bikes.push({ x: at.x, z: at.z, heading: at.heading, mesh });
    return "Bike ready";
  };
  function repairCar() {
    const car = controls.car();
    if (!car) return false;
    car.damage = 0;
    burningSince = undefined;
    return true;
  }
  const buildGodMode = () =>
    menu.addSection("Debug", (ui) =>
      buildGodModePage(ui, {
        god: () => god,
        set,
        clock,
        combat,
        habit,
        wallet,
        drunk,
        say: (text) => overlay.say(text),
        close: () => menu.close(),
        spawn,
        disaster: () => {
          const kinds = ["surge", "earthquake", "gale"] as const;
          startDisaster({ kind: kinds[Math.floor(Math.random() * 3)], start: gameMinute(), length: 0 });
        },
        repairCar: () => overlay.say(repairCar() ? "Repaired" : "No car"),
        teleport: {
          targets: teleportTargets,
          go: (to) =>
            onceThere(to.x, to.z, () => {
              leaveEverything();
              controls.respawn(to.x, to.z);
              overlay.say(`Arrived at ${to.name}`);
            }),
        },
      }),
    );

  // The weapon wheel: hold Q, point, scroll to change the weapon in a slot, let go to take it up.
  const wheel = createWheel();
  window.addEventListener("keydown", (e) => {
    if (e.code !== "KeyQ" || e.repeat || wheel.isOpen()) return;
    wheel.open();
    controls.holdLook(true);
  });
  window.addEventListener("keyup", (e) => {
    if (e.code !== "KeyQ" || !wheel.isOpen()) return;
    const slot = wheel.hovered();
    const chosen = slot && combat.slots().find((s) => s.slot === slot)?.chosen;
    if (chosen) combat.equip(chosen);
    wheel.close();
    controls.holdLook(false);
  });
  // away from the window with Q held: the key-up never comes, so close the wheel (or time stays slowed)
  window.addEventListener("blur", () => {
    if (!wheel.isOpen()) return;
    wheel.close();
    controls.holdLook(false);
  });
  document.addEventListener("mousemove", (e) => {
    if (wheel.isOpen()) wheel.move(e.movementX, e.movementY);
  });
  let wheelRolled = 0; // (a trackpad's many small rolls, added up to a mouse wheel's clicks)
  window.addEventListener("wheel", (e) => {
    if (menu.isOpen() || !e.deltaY) return;
    if (minimap.bigOpen()) return minimap.zoomBig(e.deltaY < 0 ? 1 : -1);
    const slot = wheel.isOpen() ? wheel.hovered() : undefined;
    if (slot) combat.cycle(slot, e.deltaY > 0 ? 1 : -1);
    if (wheel.isOpen() || talk || ordering) return;
    const steps = -(e.deltaMode === 1 ? e.deltaY / 3 : e.deltaMode === 2 ? e.deltaY : e.deltaY / 100);
    if (boating >= 0) return boatZoom.by(steps);
    if (controls.mode() === "pilot") return flightZoom.by(steps);
    if (controls.mode() === "walk") {
      controls.zoomBy(steps);
      return;
    }
    wheelRolled += e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    while (Math.abs(wheelRolled) >= 100) {
      controls.zoomBy(wheelRolled < 0 ? 1 : -1);
      wheelRolled -= Math.sign(wheelRolled) * 100;
    }
  });
  // Weapons lying about, marked on the map with a red star.
  const weaponPickups = loot.weaponPickups;
  let heldId = "";
  canvas.addEventListener("mousedown", (e) => {
    if (wheel.isOpen()) return;
    if (e.button === 0 && document.pointerLockElement === canvas) {
      firingUntil = combatClock+0.25;
      combat.attack(combatClock);
    }
    if (e.button === 2) mouseAiming = true;
  });
  window.addEventListener("mouseup", (e) => {
    if (e.button === 2) mouseAiming = false;
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  // Aiming down the sights: right mouse or LT, on foot with a gun: the view closes in (a rifle's scope
  // most), the shots go truer, and the look slows for fine aim
  let mouseAiming = false, firingUntil = 0;
  let padAiming = false;
  let rbChoseAt = -Infinity; // when RB last chose something to take (X then takes it, gun or no gun)
  let adsAmount = 0; // 0 hip, 1 fully aimed
  const scope = document.createElement("div");
  scope.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;transition:none;" +
    "background:radial-gradient(circle at 50% 50%, transparent 0 32vh, rgba(0,0,0,.55) 34vh, rgba(0,0,0,.92) 48vh);";
  document.body.appendChild(scope);
  // Talking: C next to someone on foot; 1 to 4 to reply; C or Escape to stop.
  let talk: { who: number; tree: Tree; node: string; indoor?: Occupant } | undefined;
  let timetableOpen = false;
  const showTalk = () => {
    if (!talk) return overlay.setDialogue(undefined);
    const n = talk.tree[talk.node];
    overlay.setDialogue(`"${n.say}"\n\n` + n.choices.map((c, i) => `${i + 1}. ${c.text}`).join("\n"));
  };
  // the street's people: shared with the native ports (game/talk.ts); the people indoors are this file's
  const street: StreetTalk = {
    people: pedestrians,
    graph: walkGraph,
    dealers,
    corners,
    wallet,
    habit,
    combat,
    say: (text) => overlay.say(text),
    mind: () => ({ drunk: drunkWobble(drunk), on: habit.active.filter((h) => !h.down).map((h) => h.id) }),
    now: () => combatClock,
    books: dealerBooks,
    named: NAMED,
  };
  const endTalk = () => {
    if (talk && !talk.indoor) endStreetTalk(street, talk.who); // back to watching the corner, or on their way
    talk = undefined;
    showTalk();
  };
  const startTalk = () => {
    const me = controls.player();
    if (indoors) {
      // someone in here
      let near: Occupant | undefined;
      let bestD = 2.6;
      for (const o of indoors.people) {
        const d = Math.hypot(o.figure.group.position.x - me.x, o.figure.group.position.z - me.z);
        if (d < bestD) {
          bestD = d;
          near = o;
        }
      }
      if (!near) return overlay.say("Nobody to talk to");
      const mind = { drunk: drunkWobble(drunk), on: habit.active.filter((h) => !h.down).map((h) => h.id) };
      talk = { who: -1, indoor: near, node: "start", tree: treeFor(near.speaker, near.seed, { mind }) };
      near.figure.group.rotation.y = Math.atan2(-(me.x - near.figure.group.position.x), -(me.z - near.figure.group.position.z)); // they turn to you
      showTalk();
      return;
    }
    talk = startStreetTalk(street, me.x, me.z);
    showTalk();
  };
  const act = (action: string) => {
    if (!talk) return;
    const who = talk.who;
    const indoor = talk.indoor;
    endTalk();
    if (indoor) {
      indoorAct(action, indoor, {
        wallet,
        say: (text) => overlay.say(text),
        report: (x, z) => combat.report(CRIME.assault, x, z),
        door: indoors?.building.door,
        pub: indoors?.pub,
        later: (fn, ms) => setTimeout(fn, ms),
      });
      return;
    }
    streetAct(street, who, action);
  };
  /** Your position for the save; on a bicycle, your car is where you left it, not under you. */
  const savedControls = () => {
    const snap = controls.snapshot();
    if (cycling && snap.car) snap.car = { ...snap.car, x: cycling.carAt.x, z: cycling.carAt.z, heading: cycling.carAt.heading, fuel: cycling.carAt.fuel, damage: cycling.carAt.damage, speed: 0 };
    if (cycling && snap.mode === "drive") snap.mode = "walk";
    if (indoors) {
      // saved inside: you come back on the doorstep (rooms aren't saved)
      const out = stepOutside(indoors.building);
      snap.walker = { x: out.x, y: Math.max(world.groundHeight(out.x, out.z), SEA_LEVEL), z: out.z };
      snap.mode = "walk";
    }
    if (boating >= 0) {
      const b = boats.list[boating].boat; // (saved in a boat: the boat and where it is)
      return { ...snap, boat: { mooring: boating, fuel:b.fuel, x: b.x, z: b.z, heading: b.heading } };
    }
    return snap;
  };
  leaveIndoors = () => {
    if (!indoors) return;
    if (talk?.indoor) endTalk();
    ordering = false;
    hearing.play("door");
    scene.remove(indoors.room);
    disposeTree(indoors.room);
    indoors = undefined;
    world.setGroundCut(undefined);
    controls.setIndoors(undefined);
    roomLights.forEach((l) => (l.intensity = 0));
  };
  leaveEverything = () => {
    leaveIndoors();
    if (boating >= 0) {
      boating = -1; // (respawned, or come round: out of the boat, which stays where it is)
      controls.seatAt(undefined);
    }
    if (recovering) {
      recovering = false; // (the garage's offer goes with you: it was still payable from the Wasted screen)
      overlay.setDialogue(undefined);
    }
    if (talk) endTalk();
    if (timetableOpen) {
      timetableOpen = false;
      overlay.setDialogue(undefined);
    }
    if (riding) {
      riding = undefined;
      controls.seatAt(undefined);
      figure.visible = true;
    }
    if (cycling) getOffBike();
    if (controls.mode() === "pilot") {
      // out of the aircraft: if it was in the air, it's lost (the apron is restocked as usual)
      if (!ownPlane.grounded) {
        const e = entryOf(ownPlane);
        if (e) e.wreckedAt = -Infinity; // cleared away straight off
        ownPlane.wrecked = true;
      }
      controls.setPiloting(besideOwnPlane());
    }
  };
  let quake = 0;
  let lightningUntil = 0;
  const gameMinute = () => (clock.day ?? 0) * 1440 + clock.minutes;
  const disasters = createDisasterRun({
    say: (text) => overlay.say(text),
    quakeStarts: (magnitude) => {
      const me = controls.player();
      scenery.quake(me.x, me.z, magnitude);
      hitPane.blast({ ...me, y: world.groundHeight(me.x, me.z) }, world.buildings, world.groundHeight, magnitude);
      alarm(pedestrians, walkGraph, me.x, me.z, 120, Math.random);
    },
  });
  const startDisaster = (d: Disaster) => disasters.start(d);
  // A write-off: V offers the garage's terms instead of a car out of nowhere
  let recovering = false;
  let ownCarWrecked = false; // a write-off left behind for a stolen car
  const showRecovery = () => overlay.setDialogue(recovering ? recoveryLines(wallet.cash).join("\n") : undefined);
  // a car you call for parks on the nearest road you can drive (never on the private reservoir land)
  controls.setParking((x, z, reach) => roadSpots(publicRoads, x, z, reach));
  controls.setWet(wet);
  controls.setSummonGuard(() => {
    if (controls.mode() === "pilot") {
      const call = callTug(ownPlane, AIRFIELD);
      if (call.tow) tow = call.tow;
      overlay.say(call.say);
      return true;
    }
    if (ownCarWrecked && !cycling) {
      // calling your own car while it's a write-off: the garage's terms, whatever you're driving now
      recovering = true;
      showRecovery();
      return true;
    }
    if (cycling) {
      overlay.say(cycling.motor ? "Get off first (E)" : "Get off first (E)");
      return true;
    }
    const car = controls.car();
    if (!car || car.damage < 100) return false;
    recovering = true;
    showRecovery();
    return true;
  });
  const chooseRecovery = (n: number) => {
    if (!recovering) return;
    recovering = false;
    showRecovery();
    if (n === 3) return;
    const r = recover(n === 1 ? "deliver" : "collect", wallet);
    if (!r.ok) {
      overlay.say(`"That's £${n === 1 ? DELIVER_COST : COLLECT_COST}. You're £${r.short} short."`);
      return;
    }
    burningSince = undefined;
    ownCarWrecked = false; // paid: it's mended
    if (r.where === "here") {
      controls.bringCar();
      const car = controls.car();
      if (car) car.damage = 0;
      overlay.say(`Car delivered · £${DELIVER_COST}`);
    } else {
      controls.parkCarAt(CAR_POUND.x, CAR_POUND.z, CAR_POUND.heading);
      overlay.say(`Car repaired · £${COLLECT_COST} · at the beach car park`);
    }
  };
  window.addEventListener("keydown", (e) => {
    if (!recovering) return;
    const n = ["Digit1", "Digit2", "Digit3"].indexOf(e.code);
    if (n >= 0 || e.code === "Escape") {
      chooseRecovery(n >= 0 ? n + 1 : 3);
      e.stopImmediatePropagation(); // the choice, not a weapon slot or the menu as well
    }
  });

  // Ordering at the bar: C near the barman; 1 to 9 and 0 to buy; C or Escape to stop.
  const drunk = newDrunk();
  let ordering = false;
  const atBar = () => {
    const bar = indoors?.pub?.bar;
    if (!bar || controls.mode() !== "walk") return false;
    const me = controls.player();
    return Math.hypot(me.x - bar.x, me.z - bar.z) < 2.6 && me.y < indoors!.plan.floor0 + 1;
  };
  const showMenu = () =>
    overlay.setDialogue(
      ordering
        ? `"What can I get you?"   (you have £${wallet.cash.toFixed(2)})\n\n` +
            DRINKS.map((d, i) => `${(i + 1) % 10}. ${d.name}  £${d.price.toFixed(2)}`).join("\n") +
            "\n\nC: that's all"
        : undefined,
    );
  window.addEventListener("keydown", (e) => {
    if (ordering) {
      const n = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"].indexOf(e.code);
      if (n >= 0 && n < DRINKS.length) {
        const d = DRINKS[n];
        if (buyDrink(wallet, drunk, d) === "bought") overlay.say(`${d.name}, £${d.price.toFixed(2)}. Iechyd da!`);
        else overlay.say(`"That's £${d.price.toFixed(2)}, and you've not got it."`);
        showMenu();
      } else if (e.code === "KeyC" || e.code === "Escape") {
        ordering = false;
        showMenu();
      }
      return;
    }
    // at the bar, C orders; unless one of the regulars is right beside you, when it's them you talk to
    const regularBeside = () => {
      const me = controls.player();
      return !!indoors?.people.some((o) => o.speaker === "regular" && Math.hypot(o.figure.group.position.x - me.x, o.figure.group.position.z - me.z) < 2);
    };
    if (e.code === "KeyC" && !e.repeat && !talk && atBar() && !regularBeside()) {
      ordering = true;
      showMenu();
      return;
    }
    if (talk) {
      const n = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
      if (n >= 0) {
        const r = choose(talk.tree, talk.node, n);
        if (r.node) {
          talk.node = r.node;
          showTalk();
        } else if (r.action) act(r.action);
        return;
      }
      if (e.code === "KeyC" || e.code === "Escape") endTalk();
      return;
    }
    if (e.code === "KeyC" && !e.repeat && controls.mode() === "walk") startTalk();
    // J: the timetable for the nearest station (or bus stop); J or Escape again to put it away
    if (e.code === "KeyB" && !e.repeat && controls.mode() === "walk") overlay.say(wearJetpack());
    if (e.code === "KeyJ" && !e.repeat && rail) {
      if (timetableOpen) {
        timetableOpen = false;
        overlay.setDialogue(undefined);
      } else {
        const me = controls.player();
        overlay.setDialogue(`${timetableText(rail, busStops, me.x, me.z, clock.minutes, clock.day ?? 0)}\n\n(J to close)`);
        timetableOpen = true;
      }
    }
    if (e.code === "Escape" && timetableOpen) {
      timetableOpen = false;
      overlay.setDialogue(undefined);
    }
    const slotKey = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"].indexOf(e.code);
    if (slotKey >= 0) combat.select(slotKey + 1);
  });
  if (import.meta.env.DEV) {
    // for checking things by hand while developing: where everyone is, as grid references
    (window as unknown as { ardudwyDebug: unknown }).ardudwyDebug = {
      scene,
      minimap,
      renderer,
      figures,
      camera,
      sound: speakers.state,
      buildings: () => world.buildings,
      habit: () => habit,
      wallet: () => wallet,
      ownPlane: () => ownPlane,
      dealers: () => [...dealers],
      pickups: () => pickups,
      clock: () => clock,
      lamps: () => lamps,
      roads: () => world.roads,
      barriers: () => world.barriers,
      peds: () => pedestrians,
      flocks: () => flocks.all(),
      groundHeight: (x: number, z: number) => Math.max(world.floorHeight(x, z), SEA_LEVEL),
      trains: () => trains,
      rail: () => rail,
      riding: () => riding,
      boats: () => boats,
      boating: () => boating,
      traffic: () => traffic,
      trafficPoses: () => trafficPoses,
      bikes: () => bikes,
      fleet: () => fleet,
      airfield: () => world.airfield,
      trainsAll: () => trains,
      coaches: () => coachService.coaches,
      coachService: () => coachService,
      busRoute: () => busRoute,
      onBus: () => onBus,
      busStops: () => busStops,
      disaster: (kind: "surge" | "earthquake" | "gale") => startDisaster({ kind, start: gameMinute(), length: 0 }),
      indoors: () => indoors,
      weaponPickups: () => weaponPickups,
      weather: () => weather,
      flights: () => flights,
      controls,
      combat: () => combat,
      railHeight: (x: number, z: number) => world.railHeight(x, z),
      terrainAndDeck: (x: number, z: number) => world.groundHeight(x, z),
      people: () =>
        pedestrians.map((p) => {
          const at = pedestrianPose(p, walkGraph);
          const { e, n } = map.bng(at.x, at.z);
          return { e: Math.round(e), n: Math.round(n), fallen: at.fallen };
        }),
    };
  }
  roadIndex = buildRoadIndex(world.roads, manifest.tileSize);
  // ERYRI: grass and flowers round you on the grassy ground (meadow.ts), off the roads and out of buildings;
  // not made at all on Classic
  const groundCover = eryri() && gfx.eryriGrass !== "off" ? meadow(scene, world, (x, z) => !!(roadIndex && onRoad(x, z, roadIndex)) || world.pavedAt(x, z) || !!(obstacles && insideAny(x, z, obstacles)), gfx.eryriGrass === "dense" ? 1.7 : 1) : undefined;
  // sheep in the fields: flocks over the farmland and meadows, not on a road, in a building or in water
  const flocks = createFlocks(mapGround.has, manifest.tileSize, world.coverAt, (x, z) =>
    wet(x, z) || (roadIndex ? onRoad(x, z, roadIndex) : false) || (obstacles ? insideAny(x, z, obstacles) : false));
  const flockMesh = createFlockMesh(SHEEP_DRAWN);
  scene.add(flockMesh.group);
  let nearSheep: Sheep[] = [];
  let sheepSince = Infinity;
  for (const f of world.failed) {
    const what = /^-?\d+_-?\d+$/.test(f.key)
      ? `Tile ${f.key}`
      : f.key.charAt(0).toUpperCase() + f.key.slice(1);
    overlay.showError(`${what} failed to load: ${f.reason}`);
  }

  let last = performance.now();
  let frames = 0;
  let windowStart = last;
  // Everything solid besides buildings: walls, fences and hedges (not where the map has one across a road),
  // tree trunks, lampposts, the things outside front doors, and station shelters
  const gardenFences = gardenSolids(region().gardens ?? []);
  const solidThings = () => {
    const parts = worldSolidParts(world, manifest.tileSize);
    parts.fences.push(...gardenFences);
    obstacles = buildObstacleIndex([...parts.buildings, ...parts.fences, ...parts.rest, ...clutterSolids, ...stationSolids()], SOLID_CHUNK);
    hopIndex = { ...obstacles, except: new Set(parts.fences) }; // (the same cells, the fences passed over)
  };
  solidThings();
  solidRebuild = solidThings;
  /** A frame drawn (the relayer's steps, and an index made a slice at a time, wait for one between). */
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
  /** An obstacle index of `footprints`, a few at a time: the old one stays in use till this one's whole. */
  function* indexJob(footprints: number[][]): Job<ReturnType<typeof buildObstacleIndex>> {
    const next = buildObstacleIndex([], SOLID_CHUNK);
    yield* batches(footprints, 500, (some) => addToIndex(next, some));
    return next;
  }
  /** solidThings, a few at a time. */
  function* solidThingsJob(): Job {
    const parts = yield* worldSolidPartsJob(world, manifest.tileSize);
    parts.fences.push(...gardenFences);
    yield;
    const next = yield* indexJob([...parts.buildings, ...parts.fences, ...parts.rest, ...clutterSolids, ...stationSolids()]);
    obstacles = next;
    hopIndex = { ...next, except: new Set(parts.fences) }; // (the same cells, the fences passed over)
  };
  // a sector of the map come or gone (world.ts lays its layers out again): what's made from them, made again; the
  // people and the traffic put on the new networks where they were
  let seenLayers = world.layersVersion();
  // (each a job in small parts, slices.ts: see relayer)
  const relayerSteps: (() => Job)[] = [
    function* () {
      seenLayers = world.layersVersion();
      clutterSolids.length = 0; // (placed again below, and added to the obstacles then: placeClutterJob)
      const { solid, solidTops: tops, solidBottoms: bottoms } = world;
      const top = buildTopIndex([], [], SOLID_CHUNK), span: typeof spans = new Map();
      for (let k = 0; k < solid.length; k += 500) {
        addTops(top, solid.slice(k, k + 500), tops.slice(k, k + 500));
        for (let i = k; i < Math.min(k + 500, solid.length); i++) span.set(solid[i], { bottom: bottoms[i], top: tops[i] });
        yield;
      }
      airTops = top;
      spans = span;
    },
    function* () {
      buildingIndex = yield* indexJob(world.solid);
    },
    function* () {
      layAwayStations();
    },
    solidThingsJob, // (the obstacles you walk and drive into, with the shelters; the clutter's added below)
    function* () {
      const land = yield* publicLandJob(world);
      zone.setInside(land.inReservoir);
      publicRoads = land.publicRoads;
    },
    function* () {
      groundedIndex = yield* indexJob(world.solid.filter((_, k) => world.solidBottoms[k] === -Infinity));
    },
    function* () {
      yield* walkNetwork.setRoadsJob(publicRoads);
      yield* rehomeJob(pedestrians, walkGraph, walkNetwork.nearest);
      hospitalList = undefined; // (the hospitals' nearest paths, from the network as it is now)
    },
    function* () {
      yield* trafficSystem.setRoadsJob(publicRoads);
      roadIndex = yield* roadIndexJob(world.roads, manifest.tileSize);
    },
    placeLampsJob,
    function* () {
      placeBikesNow();
    },
    function* () {
      holdLoot();
    },
    function* () {
      yield* placeClutterJob();
      if (obstacles) addToIndex(obstacles, clutterSolids); // (the clutter's solids, placed again: the jump's index shares the cells)
    },
    function* () {
      pubNames = pubNamesOf(world.buildings);
      placeSigns();
    },
  ];
  const RELAYER_MS = 5; // milliseconds of a frame it may have
  /** A sector come or gone (world.ts laid its layers out again): what's made from them made again, a few
   * milliseconds a frame (all at once stalled the game for a second or two); the people and traffic put on
   * the new networks where they were. One at a time: a newer change is taken up when this one's done. */
  let relayerBusy = false;
  const relayer = async () => {
    relayerBusy = true;
    try {
      for (const step of relayerSteps) {
        await spreadJob(step(), nextFrame, RELAYER_MS);
        await nextFrame();
      }
    } catch (e) {
      console.error("relayer", e);
      seenLayers = -1; // (tried again next frame)
    } finally {
      relayerBusy = false;
    }
  };
  // what the third-person camera stops short of: the solids, with their heights, and the vehicles near you
  controls.setCameraProbe(() => {
    const me = controls.player(), near = (x: number, z: number) => Math.abs(x - me.x) < CAMERA_NEAR && Math.abs(z - me.z) < CAMERA_NEAR;
    const boxes: Box[] = [];
    for (const v of traffic) {
      const at = vehiclePose(v, trafficSystem.driveGraph);
      if (near(at.x, at.z)) boxes.push({ ...at, y: world.groundHeight(at.x, at.z), ...CAR_BOX });
    }
    const mine = controls.car();
    if (mine && near(mine.x, mine.z)) boxes.push({ x: mine.x, y: mine.y, z: mine.z, heading: mine.heading, ...CAR_BOX });
    for (const c of coachService.coaches)
      if (near(c.mesh.position.x, c.mesh.position.z)) boxes.push({ ...carPose(c.mesh), ...COACH_BOX });
    for (const tr of trains)
      for (const car of tr.cars) if (near(car.position.x, car.position.z)) boxes.push({ ...carPose(car), ...TRAIN_BOX });
    return { solids: obstacles ? { index: obstacles, spans } : undefined, boxes };
  });
  // compile an interior's shaders now, on a sample room, so the first door you go through doesn't stall
  {
    const sample = world.buildings.find((b) => b.door && useOf(b) === "home");
    if (sample) {
      const room = buildInterior(sample, world.groundHeight, { lights: false });
      room.add(buildHumanFigure(1).group);
      scene.add(room);
      // and the lamps' pools and glows, which only show after dark (compiled now, not at dusk)
      if (pools) pools.ground.mesh.visible = pools.glow.mesh.visible = true;
      renderer.compile(scene, camera);
      // and the night's glow (bloom), drawn once now so its shaders are ready before dark
      if (gfx.bloom && !gfx.direct) {
        const was = bloom.enabled;
        bloom.enabled = true;
        composer.render();
        bloom.enabled = was;
      }
      if (pools) pools.ground.mesh.visible = pools.glow.mesh.visible = false;
      scene.remove(room);
      disposeTree(room);
    }
  }
  buildGraphics();
  buildGodMode();
  applyGraphics();
  const MAP_LOOK = new THREE.Vector3();
  let hintsAt = 0;
  let boardsAt = 0;
  const NO_BOARDS: typeof boards = [];
  /** How things stand, as the sounds need to know it. */
  const lookNow = new THREE.Vector3();
  let boatPull = 0; // (its throttle, as of the last step)
  const heardNow = (): HearState => {
    const me = controls.player(), car = controls.car(), light = lightingAt(clock.minutes, weather), v = combat.view();
    const boat = boating >= 0 ? boats.list[boating].boat : undefined;
    camera.getWorldDirection(lookNow);
    const wanted = v.wanted;
    return {
      camera: camera.position, look: lookNow, you: me, mode: controls.mode(), minutes: clock.minutes,
      paused: menu.isOpen() || minimap.bigOpen(),
      volume: settings.soundAway || document.hasFocus() ? settings.volume : 0, ambience: settings.ambience, engines: settings.engines, effects: settings.effects,
      indoors, grounded: controls.grounded(), swimming: controls.swimming(), canopy: controls.parachuting(),
      jetpack: controls.onFoot.flying() ? controls.onFoot.pack.lit : 0,
      carried: !!riding || onBus !== undefined || !!boat,
      car, carKind, cycling, drive: controls.driving(), plane: controls.mode() === "pilot" ? ownPlane : undefined,
      boat, boatThrottle: boatPull,
      sea: SEA_LEVEL + floodRise, ground: world.groundHeight,
      road: (x, z) => (!!roadIndex && onRoad(x, z, roadIndex)) || onDeck(x, z), water: surfaceOver,
      traffic: { vehicles: traffic, poses: trafficPoses },
      trains: trains.flatMap((tr) => (tr.done ? [] : [{ of: tr, x: tr.cars[0].position.x, y: tr.cars[0].position.y, z: tr.cars[0].position.z, speed: tr.t.speed }])),
      buses: coachService.coaches.flatMap((c) => (c.done ? [] : [{ of: c, x: c.mesh.position.x, y: c.mesh.position.y, z: c.mesh.position.z, speed: c.wait > 0 ? 0 : COACH_SPEED }])),
      flights: airport.flights.filter((f) => f.mesh.visible).map((f) => f.plane),
      sheep: nearSheep,
      wanted, health: v.health, down: wastedScreen.active(), cash: wallet.cash,
      police: wanted ? pedestrians.filter((p) => (p as Actor).police && !p.down).map((p) => ({ ...pedestrianPose(p, walkGraph), y: me.y })) : [],
      fires, rain: weather.kind === "snow" ? 0 : light.rain /* (snow falls without a sound) */, storm: weather.kind === "thunderstorm", lightning: performance.now() < lightningUntil,
    };
  };
  const frame = (now: number) => {
    const real = Math.min((now - last) / 1000, 0.1);
    // paused in the menu; time slows while you choose a weapon
    const dt = menu.isOpen() || minimap.bigOpen() ? 0 : real * (wheel.isOpen() ? 0.25 : 1) * wastedScreen.timeScale(); // the big map pauses, as GTA's does
    if (gfx.adaptive && dt > 0 && !document.hidden) {
      const next = budget.frame(real * 1000, gfx.frameCap || 60);
      if (next !== scaleFactor) {
        scaleFactor = next;
        resize();
      }
    }
    combatClock += dt;
    // the big map open: WASD or the arrows move it
    if (minimap.bigOpen()) {
      const ax = (mapKeys.has("KeyD") || mapKeys.has("ArrowRight") ? 1 : 0) - (mapKeys.has("KeyA") || mapKeys.has("ArrowLeft") ? 1 : 0);
      const az = (mapKeys.has("KeyS") || mapKeys.has("ArrowDown") ? 1 : 0) - (mapKeys.has("KeyW") || mapKeys.has("ArrowUp") ? 1 : 0);
      if (ax || az) minimap.panBig(ax * real * MAP_PAN, az * real * MAP_PAN);
    }
    last = now;
    pollPad(now, real);
    controls.setAiming(mouseAiming || padAiming || adsAmount>0.01, adsAmount);
    movingCar = controls.car();
    fuelRules(movingCar,god);
    if (boating>=0) fuelRules(boats.list[boating].boat,god);
    controls.onFoot.fastLanding = god.on;
    if (controls.parachuting() && obstacles && scenery.trees.snag(obstacles,controls.player()) && controls.onFoot.snag())
      overlay.say("Parachute caught · cut away to drop");
    controls.onFoot.vehicleRules(god);
    controls.update(dt);
    const propFocus = controls.mode() === "pilot" ? ownPlane : controls.mode() === "drive" && movingCar ? movingCar : controls.player();
    scenery.update(propFocus.x, propFocus.z, dt, obstacles);
    if (scenery.trees.data) {
      const veg = world.group.getObjectByName("vegetation");
      if (veg) tiltTrees(veg, scenery.trees.data);
    }
    roadsideDetail.update(propFocus.x, propFocus.z, gfx.distance);
    wildlife(propFocus.x,propFocus.z,dt);
    if (controls.mode()==="drive") showCabin!(!cycling);
    driver.group.visible = controls.mode() === "drive" && !controls.firstPerson(); // (from your seat, not your own head)
    // A close front orbit can place the face inside the normal near plane.
    const closeWalk = controls.mode()==="walk" &&
      Math.hypot(camera.position.x-figure.position.x,camera.position.z-figure.position.z)<1.7;
    const playNear = controls.firstPerson() ? SEAT_NEAR : closeWalk ? 0.12 : (controls.mode() === "pilot" ? planeTight : controls.tight()) ? CLOSE_NEAR : 1;
    if (!rail) {
      const near = playNear; // (with a railway, set with the carriages' below)
      if (camera.near !== near) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
    }
    // on a bicycle you sit on its saddle (in the middle, over the back wheel), not in the car's
    // right-hand-drive seat that the same figure uses when driving
    // (pedalling: the cranks turned by the distance ridden, the rider's feet on them; bikeMesh.ts)
    if (cycling) {
      const bike = controls.car();
      const ridden = Math.abs(bike?.speed ?? 0) * dt;
      pedals = crankAfter(pedals, ridden);
      spokes = wheelAfter(spokes, ridden);
      const shown = riderBikes.get(riderPaint);
      driver.group.position.set(0, BIKE_SEAT.y, BIKE_SEAT.z);
      controls.setSeatEye(undefined); // (no first-person view on a bike)
      if (cycling.motor) {
        // on a motorbike: feet on the pegs, the wheels turning, leaning into the turns (items/motorbikes.ts)
        if (shown) turnMotorbike(shown, spokes);
        driver.ride(motorbikeTargets());
        if (bike && dt > 0) {
          const turn = Math.atan2(Math.sin(bike.heading - leanHeading), Math.cos(bike.heading - leanHeading)) / dt;
          carMesh.rotation.z = leanInto(bike.speed, turn);
          leanHeading = bike.heading;
        }
      } else {
        if (shown) turnBike(shown, pedals, spokes);
        driver.ride(riderTargets(pedals));
      }
    } else {
      const driven = controls.car();
      if (driven) turnCarWheels(carMesh, driven.speed * dt, driven.steerAngle);
      driver.group.position.set(...driverPlace(CAR_KINDS[carKind].scale));
      driver.sit();
      const at = driver.group.position;
      controls.setSeatEye(seatEye.set(at.x, at.y + EYES_UP, at.z - 0.12));
    }
    {
      // coming down hard off a crest, a wall or a cliff hurts whoever is driving
      const car = controls.car();
      if (car && car.impact > 0) {
        if (controls.mode() === "drive" && car.impact > 10) {
          combat.hurt((car.impact - 10) * 6, combatClock, "A hard landing"); // a 25 m drop lands at about 22 m/s: badly hurt, not dead
          if (car.impact > 14) overlay.say(car.impact > 22 ? "Crash landing" : "Hard landing");
        }
        hearing.knock(car.impact * 0.7, car);
        car.impact = 0;
      }
      // indestructible (God Mode): the traffic shoved aside slowly, blown up fast, and you drive on
      ramming = !!car && controls.mode() === "drive" && god.on && god.noCarDamage;
      if (ramming && car) {
        for (const i of ramTraffic(traffic, trafficSystem.driveGraph, car, CAR_RADIUS)) {
          const p = trafficPoses[i] ?? { x: car.x, z: car.z };
          explode(p.x, world.groundHeight(p.x, p.z) + 1, p.z, now / 1000);
          trafficSystem.remove(i);
          combat.smash(crashDamage(Math.abs(car.speed)), p.x, p.z, true);
        }
        trafficPoses = trafficSystem.poses();
      }
      // hitting things: hurts in a big crash, and a car you hit in traffic stops
      if (car && car.crash > 0) {
        if (controls.mode() === "drive" && car.crash > 14) combat.hurt((car.crash - 14) * 5, combatClock, "A car crash");
        let driven = false;
        for (let i = 0; i < trafficPoses.length; i++) {
          if (Math.hypot(trafficPoses[i].x - car.x, trafficPoses[i].z - car.z) >= 4.5) continue;
          traffic[i].parked = Math.max(traffic[i].parked, 8);
          driven = true;
        }
        combat.smash(crashDamage(car.crash), car.x, car.z, driven);
        if (car.contact && hitPane(car.contact, car.crash, world.buildings, world.groundHeight) === "shatter") hearing.play("smash", car.contact);
        if (!scenery.trees.wood(car.contact)) hearing.knock(car.crash, car);
        car.contact = undefined;
        car.crash = 0;
      }
      // smoke when it's badly knocked about; on fire when wrecked, then it goes up
      keepIntact(god, car); // (indestructible: undone before the fire check, not after it)
      if (car && carShell && car.damage < 100) {
        setWrecked(carMesh, false); // a fresh car: the shell's gone
        carShell = false;
      }
      if (car) {
        if (car !== wreckOf) {
          wreckOf = car;
          burningSince = undefined;
          // a car that comes already wrecked (a game loaded, the parked car back after a bike) burnt out long
          // ago: a shell, not a fresh fire (it said "Get out!" with you nowhere near it)
          if (car.damage >= 100) {
            burningSince = -1;
            setWrecked(carMesh, true, { seed: Math.round(car.x + car.z), crumple: 0.14 });
            carShell = true;
          }
        }
        // repaired (God Mode, the console) before it went up: the fire's out
        if (car.damage < 100 && burningSince !== undefined && burningSince >= 0) burningSince = undefined;
        if (car.damage >= 100 && burningSince === undefined) {
          burningSince = combatClock; // (game time: no going up behind the pause menu)
          if (controls.mode() === "drive") overlay.say("Engine fire! Get out!");
        }
        if (burningSince !== undefined && burningSince >= 0 && combatClock - burningSince > 6) {
          explode(car.x, car.y, car.z, now / 1000);
          if (controls.mode() === "drive") combat.hurt(100, combatClock, "Burned in a wrecked car");
          burningSince = -1; // done: a burnt-out shell
          setWrecked(carMesh, true, { seed: Math.round(car.x + car.z), crumple: 0.14 });
          carShell = true;
          fires.push({ x: car.x, y: car.y, z: car.z, until: now / 1000 + 30 });
        }
        if (car.damage > 50 && Math.random() < dt * (car.damage >= 100 ? 30 : 8)) {
          const puff = smoke.find((p) => p.life <= 0);
          if (puff) {
            const fx = -Math.sin(car.heading);
            const fz = -Math.cos(car.heading);
            puff.mesh.position.set(car.x + fx * 1.3, car.y + 1.0, car.z + fz * 1.3);
            puff.life = 2.5;
            (puff.mesh.material as THREE.MeshBasicMaterial).color.setHex(burningSince !== undefined ? 0xff7a20 : 0x777777);
          }
        }
      }
      for (const p of smoke) {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.mesh.visible = p.life > 0;
        p.mesh.position.y += dt * 1.6;
        p.mesh.scale.setScalar(0.5 + (2.5 - p.life) * 0.7);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life / 2.5) * 0.5;
        if (burningSince === undefined || burningSince < 0) (p.mesh.material as THREE.MeshBasicMaterial).color.lerp(SMOKE_GREY, dt);
      }
    }
    const focus = controls.player();
    followSun(focus.x, focus.y, focus.z);
    // the sky round you (a box 70 km across: left at the middle, past 35 km out you'd be outside it, the sky black)
    sky.position.set(camera.position.x, 0, camera.position.z);
    // build what's come into range (a couple of pieces a frame, nearest first) and free what's far behind
    world.update(camera.position.x, camera.position.z, gfx.distance); // detailed ground fetched near you (as far as things are drawn), dropped far away
    if (!relayerBusy && world.layersVersion() !== seenLayers) void relayer(); // (a sector come or gone: the networks and indices made again)
    streamChunks(world.chunks, camera.position.x, camera.position.z, gfx.distance, CHUNKS_PER_FRAME);
    // what you have taken, and what you pick up
    stepHabit(habit, dt);
    const high = effects(habit);
    // what it does to your hands and feet: tripping over, nodding off, left and right swapped, the shakes
    {
      const me = controls.player();
      const moved = Math.hypot(me.x - impairedAt.x, me.z - impairedAt.z) / Math.max(dt, 1e-3);
      impairedAt = { x: me.x, z: me.z };
      const onFoot = controls.mode() === "walk" && !controls.parachuting() && !riding && onBus === undefined && controls.grounded(); // (on a train you're carried; no tripping mid-jump)
      const imp = impairment.step(dt, habit, drunk.units, onFoot && !indoors, moved > 0.8, moved > 4);
      if (imp.say) overlay.say(imp.say);
      if (imp.hurt) combat.hurt(imp.hurt, combatClock, "Tripped over");
    }
    // wading through floodwater is slow going
    const wading = controls.mode() === "walk" && floodRise > 0.2 && (groundAt?.(controls.player().x, controls.player().z) ?? 99) < SEA_LEVEL + floodRise - 0.3;
    controls.setFlyPace(god.on ? god.flySpeed : 1);
    controls.setPace(high.pace * (god.on ? god.walkPace : 1) * (wading && !controls.swimming() ? 0.45 : 1), god.on && god.superJump, god.on && god.moonGravity); // (swimming has its own pace, as the ports')
    combat.setRapidFire(god.on && god.rapidFire);
    combat.setInfiniteAmmo(god.on && god.infiniteAmmo); combat.setInvincible(god.on && god.infiniteHealth);
    if (god.on) {
      if (god.infiniteHealth) combat.setHealth(100);
      if (god.infiniteSanity) habit.sanity = 100;
      if (god.wantedLock >= 0) combat.setWanted(god.wantedLock);
    }
    {
      const car = controls.car();
      if (car) {
        car.tune = (cycling ? (cycling.motor ? MOTORBIKE_POWER : BIKE_POWER) : CAR_KINDS[carKind].power) * (god.on ? god.carPower : 1); // a bicycle has pedal power
        keepIntact(god, car);
        keepNitrous(god, car);
      }
    }
    combat.setModifiers(high);
    if (habit.harm > 0) {
      combat.hurt(habit.harm, combatClock, "Overdosed");
      habit.harm = 0;
    }
    if (habit.sanity <= 0) habit.breakdown = true; // however it got there (the slider, an earthquake, the drugs)
    if (habit.breakdown) {
      // sanity gone: you black out and come round, shaken, somewhere familiar
      habit.breakdown = false;
      habit.active = [];
      habit.sanity = 40;
      leaveEverything();
      const woke = nearbyStreet();
      controls.respawn(woke.x, woke.z);
      overlay.say(`Lost your grip · woke up at ${woke.name}`);
    }
    {
      const nod = impairment.filter(); // nodding off: the view dims
      const filter = nod ? (high.filter === "none" ? nod : `${high.filter} ${nod}`) : high.filter;
      if (filter !== lastFilter) {
        canvas.style.filter = filter;
        lastFilter = filter;
      }
    }
    stepDrunk(drunk, dt);
    // a dealer scared off their corner goes back to it once they've calmed down and you're not watching
    for (const [i, c] of corners) {
      const p = pedestrians[i];
      if (!p || p.down || p.mood || p.free || talk?.who === i) continue;
      const at = pedestrianPose(p, walkGraph);
      const me = controls.player();
      if (Math.hypot(at.x - me.x, at.z - me.z) > 80 && Math.hypot(c.x - me.x, c.z - me.z) > 80) p.free = { ...c };
    }
    for (const sg of signs) sg.visible = !indoors;
    if (ordering && !atBar()) {
      ordering = false;
      showMenu();
    }
    const pub = indoors?.pub;
    if (pub) {
      const inFor = combatClock - pub.since; // (game time: no glass smashing behind the pause menu)
      if (pub.dropAt !== undefined && !pub.dropped && inFor >= pub.dropAt) {
        pub.dropped = true;
        // (from behind the bar, and from the room)
        const from = pub.bar ?? controls.player(), y = controls.player().y + 1;
        hearing.play("smash", { x: from.x, y, z: from.z });
        const loudest = pub.crowd[1]?.group.position ?? from;
        hearing.play("cheer", { x: loudest.x, y: y + 0.5, z: loudest.z }, { delay: 0 });
        pub.crowd.forEach((f, i) => i > 0 && f.cheer(true));
        overlay.say(`Glass smashed: "WAHEYYYY!"`);
      }
      if (pub.dropped && pub.dropAt !== undefined && inFor > pub.dropAt + 3) pub.crowd.forEach((f) => f.cheer(false));
    }
    // aiming down the sights
    {
      const gun = combat.current();
      const want = (mouseAiming || padAiming) && controls.mode() === "walk" && !!gun.magazine && !wheel.isOpen();
      adsAmount += ((want ? 1 : 0) - adsAmount) * Math.min(1, dt * 10);
      const zoom = gun.slot === "rifle" ? 0.3 : 0.6; // a rifle's scope closes in most
      combat.setAiming(adsAmount > 0.5);
      controls.setLook(settings.sensitivity * (1 - adsAmount * (1 - zoom)), settings.invertY);
      scope.style.opacity = gun.slot === "rifle" ? String(adsAmount) : String(adsAmount * 0.35);
      aimZoom = 1 - adsAmount * (1 - zoom);
    }
    {
      // the shakes, and down on the ground for a moment after a trip
      const [sx, sy] = impairment.shake();
      camera.rotation.y += sx;
      camera.rotation.x += sy;
      const down = impairment.now().down;
      if (down > 0 && controls.mode() === "walk") camera.position.y -= Math.min(1, down) * 1.1; // (on foot: the free camera keeps its place frame to frame)
    }
    // nitrous: flames from the exhaust of whatever you're in, and the view widening as you surge (nitroFx.ts)
    {
      const mode = controls.mode();
      const burning = mode === "drive" ? !!controls.car()?.boosting : mode === "pilot" ? !!ownPlane?.boosting : controls.mode() === "walk" && controls.onFoot.pack.worn && controls.onFoot.pack.boosting;
      const secs = now / 1000;
      showNitro(carBody, mode === "drive" && !cycling && burning, secs);
      if (cycling) {
        const shown = riderBikes.get(riderPaint);
        if (shown) showNitro(shown, burning, secs);
      }
      nitroZoom = nitroFov(nitroZoom, burning, dt);
      // the bar, bottom right: blue, glowing orange while it burns (as the ports')
      const tank = mode === "drive" ? controls.car()?.nitrous ?? 1 : mode === "pilot" && ownPlane ? ownPlane.nitrous ?? 1 : controls.mode() === "walk" && controls.onFoot.pack.worn ? controls.onFoot.pack.nitrous : -1;
      nitroBar.style.display = tank >= 0 ? "block" : "none";
      if (tank >= 0) {
        nitroFill.style.width = `${Math.round(Math.max(0, Math.min(1, tank)) * 100)}%`;
        nitroFill.style.background = burning ? "#ff8c1a" : "#5ab3ff";
        nitroFill.style.boxShadow = burning ? "0 0 12px #ff7a1a" : "none";
        nitroLabel.style.color = burning ? "#ffb060" : "#ddd";
      }
    }
    const sway = Math.min(1, high.wobble + drunkWobble(drunk));
    if (sway > 0) {
      const t = now / 1000;
      camera.rotation.z += Math.sin(t * 1.1) * 0.035 * sway;
      camera.fov = (baseFov * aimZoom + Math.sin(t * 0.6) * 5 * sway) * nitroZoom * controls.fovScale();
      camera.updateProjectionMatrix();
    } else if (camera.fov !== baseFov * aimZoom * nitroZoom * controls.fovScale()) {
      camera.fov = baseFov * aimZoom * nitroZoom * controls.fovScale(); // (flying, narrowed by the mouse wheel)
      camera.updateProjectionMatrix();
    }
    if (wheel.isOpen()) wheel.draw(combat.slots(), combat.current().id);
    const cur = combat.current();
    if (cur.id !== heldId) {
      heldId = cur.id;
      player.hold(buildWeaponMesh(cur.id), cur.slot !== "melee");
    }
    loot.draw(now, controls.player());
    if (controls.mode() === "walk") {
      const me = controls.player();
      loot.collect(me.x, me.z, !!indoors, wallet, (id) => combat.give(id), (id) => (habit.stash[id] += 1), (text) => overlay.say(text));
    }

    if (minimap.visible() || minimap.bigOpen()) {
      // the maps' markers (ui/mapMarkers.ts, shared with the native ports)
      const car = controls.car();
      const marks: MapMarker[] = mapMarkers({
        radar: combat.radar(),
        pubs: PUBS.map((pub) => ({ name: pub.name, door: world.buildings.find((x) => x.id === pub.building)?.door })),
        packets: pickups.map((p) => ({ x: p.x, z: p.z, taken: p.taken, colour: PACKET_CSS[p.id] })),
        weapons: weaponPickups,
        cash: cashDrops,
        bikes: bikes.map((b) => ({ x: b.x, z: b.z, shown: b.mesh.visible })),
        busStops,
        airfield: world.airfield ? { x: airport.apron.x, z: airport.apron.z - 60 } : undefined,
        parkedAircraft: fleet.filter((f) => !f.craft.wrecked && f.craft.grounded).map((f) => f.craft),
        coaches: coachService.running(),
        dealers: [...dealers].map((i) => pedestrians[i]).filter((p) => p && !p.down).map((p) => pedestrianPose(p, walkGraph)),
        police: pedestrians.filter((a) => a.police && !a.down).map((a) => pedestrianPose(a, walkGraph)),
        named: [...NAMED].filter(([i]) => pedestrians[i] && !pedestrians[i].down).map(([i, c]) => ({ at: pedestrianPose(pedestrians[i], walkGraph), name: c.name, colour: c.map.colour })),
        stations: rail?.stations,
        trains: rail ? trains.map((tr, k) => (tr.done ? undefined : trainPose(k, 0))).filter((p): p is { x: number; z: number; heading: number } => !!p) : [],
        traffic: trafficPoses,
        flights: flights.filter((f) => f.mesh.visible).map((f) => f.plane),
        car: car && controls.mode() !== "drive" ? car : undefined,
      });
      // the maps turn with the camera, whatever you're in (on foot, driving, cycling, flying, on a train):
      // the camera's own look, not the on-foot look (which stands still while the aircraft's camera flies)
      camera.getWorldDirection(MAP_LOOK);
      const mapHeading = Math.hypot(MAP_LOOK.x, MAP_LOOK.z) > 0.05 ? Math.atan2(-MAP_LOOK.x, -MAP_LOOK.z) : controls.heading();
      // and centre on you: in the air that's the aircraft, not the chase camera behind it
      const me = controls.mode() === "pilot" ? { x: ownPlane.x, y: ownPlane.y, z: ownPlane.z } : controls.player();
      // the waypoint: cleared when you're there; the way there by road worked out again when you leave it (a
      // second apart at most: the road graph's search is a whole-graph one), or when the roads held change
      if (waypoint && arrived(waypoint, me)) {
        setWaypoint(undefined);
        overlay.say(t("Waypoint reached"));
      } else if (waypoint) {
        // flying: straight there, every frame (no roads in the air); on the ground by road, and at once on landing
        const due = wayDue({ flying: controls.mode() === "pilot", flown: wayFlown, since: (now - wayAt) / 1000, strayed: now - wayAt > 1000 && strayed(wayRoute, me), roadsChanged: trafficSystem.driveGraph !== wayGraph });
        if (due === "straight") wayRoute = routePoints(undefined, me, waypoint);
        else if (due === "road") {
          wayAt = now;
          wayGraph = trafficSystem.driveGraph;
          wayRoute = routePoints(routeBetween(trafficSystem.driveGraph, me, waypoint), me, waypoint);
        }
        wayFlown = due === "straight";
      }
      minimap.setWaypoint(waypoint, wayRoute);
      minimap.draw(me, mapHeading, marks);
      minimap.drawBig(me, mapHeading, marks);
    }
    const have = carried();
    const nearDealer = controls.mode() === "walk" ? nearestDealer(street, controls.player().x, controls.player().z) : undefined;
    // the hints along the bottom: worked out ten times a second, not every frame
    if (now >= hintsAt) {
    hintsAt = now + 100;
    const dealerLine =
      nearDealer === undefined
        ? ""
        : `E: buy ${substance(dealerOffer(nearDealer)).name} · ${wallet.cash === 0 ? "free" : `£${PRICES[dealerOffer(nearDealer)]}`}`;
    const on = habit.active.map((a) => `${substance(a.id).name}${a.down ? " (coming down)" : ""} ${Math.ceil(a.left)}s`);
    overlay.setItems(
      [have.length ? `${have[chosen % have.length].name} ×${habit.stash[have[chosen % have.length].id]} · T change · G take` : "", on.join(" · ")]
        .concat(dealerLine)
        .concat(drunk.units >= 0.5 ? `Drink: ${drunk.units.toFixed(1)} units${drunkWobble(drunk) > 0.5 ? " (steaming)" : drunkWobble(drunk) > 0 ? " (merry)" : ""}` : "")
        .concat(atBar() && !ordering ? "C: order" : "")
        .concat(nearOwnPlane() ? "E: fly" : "")
        .concat(nearestBike() ? "E: ride" : "")
        .concat(controls.mode() === "walk" && !indoors && trafficPoses.some((p) => Math.hypot(p.x - controls.player().x, p.z - controls.player().z) < STEAL_REACH) ? "E: steal car" : "")
        .concat(controls.mode() === "walk" && zone.nearGate(controls.player().x, controls.player().z) ? zone.hint() : "")
        .concat((() => {
          const k = boardableTrain();
          const next = nextRideStop();
          if (k === undefined || k < 0) return riding ? `On the train${next ? ` · G: skip to ${next} (£${SKIP_FARE})` : ""}` : "";
          const t = trains[k].t;
          return `E: train to ${nextStation({ ...t, along: t.along + t.dir * 2 })?.name ?? "the end of the line"} · £${TRAIN_FARE.toFixed(2)}`;
        })())
        .concat((() => {
          if (onBus !== undefined) {
            const next = nextRideStop();
            return `${coachService.coaches[onBus]?.bus ? "On the bus" : "On the coach"}${next ? ` · G: skip to ${next} (£${SKIP_FARE})` : ""}`;
          }
          if (controls.mode() !== "walk" || riding) return "";
          const me = controls.player();
          const k = coachService.standingNear(me.x, me.z, 7);
          if (k === undefined) return "";
          return `E: ${coachService.coaches[k].bus ? "bus" : "coach"} to ${coachService.nextStop(k) ?? "the end of the route"} · £${BUS_FARE.toFixed(2)}`;
        })())
        .filter(Boolean)
        .map(t)
        .join("   "),
    );
    }

    // the clock, the weather and the light
    stepClock(clock, dt * (god.on ? god.timeScale : 1));
    holdWeather(weather, god.on && god.weather !== "any" ? god.weather : undefined);
    stepWeather(weather, dt, Math.random, clock.day);
    if (layer !== weatherLayer(appearance,weather.kind)) redrawOutfit();
    // natural disasters: a one-in-a-hundred chance each game hour
    {
      const driving = controls.mode() === "drive" ? controls.car() : undefined;
      const now2 = disasters.step(gameMinute(), dt, now, { weather, car: driving, habit });
      floodRise = now2.floodRise;
      sea.position.y = SEA_LEVEL + floodRise;
      quake = now2.quake;
      if (now2.lightning) lightningUntil = now + 120;
    }
    const light = lightingAt(clock.minutes, weather);
    const sunNow = sunAt(clock.minutes);
    const moonNow = moonAt(clock.day, clock.minutes);
    const lunar = moonPhase(clock.day, clock.minutes);
    const moonUp = moonNow.y > -0.02;
    if (sunNow.y > -0.05) SUN_DIR.set(sunNow.x, Math.max(sunNow.y, 0.02), sunNow.z);
    else if (moonUp) SUN_DIR.set(moonNow.x, Math.max(moonNow.y, 0.05), moonNow.z); // moonlight, from the moon
    else SUN_DIR.set(0.2, 1, 0.3).normalize(); // no moon: a faint glow from the whole sky
    skyUniforms.sunPosition.value.set(sunNow.x, sunNow.y, sunNow.z);
    skyUniforms.turbidity.value = 4 + 8 * light.rain + (1 - light.sun / 2.6) * 4;
    sun.intensity = sunNow.y > -0.05 ? light.sun : (moonUp ? 0.12 + 0.6 * lunar.illumination : 0.1) * (1 - light.cover * 0.7);
    // stars and moon, round the camera
    stars.position.copy(camera.position);
    sea.position.x = camera.position.x; // plain colour, so following the camera can't be seen
    sea.position.z = camera.position.z;
    starMat.opacity = Math.max(0, light.night - 0.2) * 1.25 * (1 - light.cover * 1.3);
    stars.visible = starMat.opacity > 0.01 && !indoors;
    moon.position.set(camera.position.x + moonNow.x * MOON_DISTANCE, camera.position.y + moonNow.y * MOON_DISTANCE, camera.position.z + moonNow.z * MOON_DISTANCE);
    moon.visible = moonUp && !indoors;
    moonMat.opacity = Math.max(0.15, 1 - light.cover * 1.1) * (0.35 + 0.65 * light.night);
    if (Math.abs(lunar.phase - drawnPhase) > 0.004) {
      drawnPhase = lunar.phase;
      drawMoon(lunar.phase);
    }
    sun.color.setHex(sunNow.y > -0.05 ? 0xfff0d8 : 0x9fb4d8);
    sun.castShadow = gfx.shadows !== "off"; // never switched with the time of day: that would rebuild every shader at dusk and dawn
    // the sky's reflection map does much of the lighting now; the hemisphere light just fills in
    if (gfx.skyLight) relight(now);
    else scene.environment = null;
    // the castle's floodlights come on with the street lights, fading in with the dark
    world.floodlit.value = light.lampsOn ? Math.min(1, 0.4 + light.night) : 0;
    bloom.enabled = gfx.bloom && light.night > 0.55; // by day the bright sky would bloom the whole screen; glows are for the dark
    scene.environmentIntensity = (0.01 + 0.05 * (1 - light.night)) * (1 - light.cover * 0.35); // the sky is very bright in HDR: a little goes a long way
    skyLight.intensity = light.ambient * (eryri() ? skyLightScale(gfx.skyLight) : 0.5);
    if (eryri()) {
      // ERYRI: the clouds drift and follow the weather, and the roads wet in the rain (atmosphere.ts)
      const clouds = cloudsFor(light.cover);
      skyUniforms.time.value += dt;
      skyUniforms.cloudCoverage.value = clouds.coverage;
      skyUniforms.cloudDensity.value = clouds.density;
      world.setRoadWetness(light.rain);
    }
    showGardens(camera.position.x,camera.position.z,gfx.distance);
    for (const near of nearbyTracks) near(camera.position.x,camera.position.z,gfx.distance);
    putAwaited();
    windTime.value += dt * (1 + light.rain); // (the grass and leaves sway, more in the rain)
    groundCover?.(camera.position, !indoors, gfx.distance);
    // the water's light and time, and the ground under it round the camera (for its depth)
    WATER.uTime.value = now / 1000; // (seconds, as the native clock and the boats)
    WATER.uWaterSun.value.set(SUN_DIR.x, Math.max(SUN_DIR.y, 0.05), SUN_DIR.z).normalize();
    WATER.uWaterSky.value.copy(fogColour);
    WATER.uWaterLight.value.set(sun.intensity, light.ambient);
    if (windowStale(waterWindow, camera.position.x, camera.position.z)) {
      waterWindow = groundWindow(camera.position.x, camera.position.z, (x, z) => world.groundHeight(x, z));
      setGroundWindow(WATER, waterWindow);
    }
    fogColour.copy(daySky).lerp(greySky, Math.min(1, light.fog * 900)).lerp(nightSky, light.night);
    setFog(scene.fog as THREE.Fog, fogModel(light.fog, light.night), fogColour);
    renderer.toneMappingExposure = (0.9 + 0.2 * light.night) * (now < lightningUntil ? 3.5 : 1); // let the eye adjust a little at night; lightning lights everything
    // not while paused (nothing shakes behind the menu), nor flying (the free camera keeps its place, so the
    // shake added up into a drift)
    if (quake > 0 && dt > 0 && controls.mode() !== "fly") {
      camera.position.x += (Math.random() - 0.5) * quake;
      camera.position.y += (Math.random() - 0.5) * quake;
      camera.rotation.z += (Math.random() - 0.5) * quake * 0.05;
    }
    if (now - districtAt0 > 500) {
      const me = controls.player();
      district = districtAt(places, me.x, me.z, Math.max(world.groundHeight(me.x, me.z), SEA_LEVEL));
      districtAt0 = now;
    }
    const myCar = controls.car();
    if (myCar && myCar !== carSeen) {
      carSeen = myCar;
      carYear = 1996 + Math.floor(Math.random() * 29);
      // the kind of car (and its paint): the one you took, or one of the two kinds at random
      carKind = garage.kind = nextCar?.kind ?? garage.kind;
      setCarShape(carMesh, CAR_KINDS[carKind].scale);
      setCarPaint(carMesh, nextCar?.colour ?? 0xb4202a);
      nextCar = undefined;
    }
    const carLine = controls.mode() === "pilot"
      ? `\nYour ${AIRCRAFT[ownPlane.kind].name} · ${Math.round(ownPlane.speed * 1.944)} kn · ${Math.round((ownPlane.y - airGround(ownPlane.x, ownPlane.z)) * 3.281)} ft · throttle ${Math.round(ownPlane.throttle * 100)}%`
      : controls.mode() === "drive" && myCar ? `\n${carYear} ${cycling ? (cycling.motor ? "motorbike" : "bicycle") : CAR_KINDS[carKind].name} · ${myCar.damage >= 100 ? "wrecked" : `damage ${Math.round(myCar.damage)}%`}` : "";
    const gauge = controls.mode() === "pilot" ? nitrousText(ownPlane, t) + fuelText(ownPlane) : controls.mode() === "drive" && myCar ? nitrousText(myCar, t) + fuelText(myCar) : boating>=0 ? fuelText(boats.list[boating].boat) : controls.mode() === "walk" && controls.onFoot.pack.worn ? "Jetpack" + nitrousText(controls.onFoot.pack, t) + fuelText(controls.onFoot.pack) : "";
    const wayLine = waypoint ? `\n${t("Waypoint")} ${distanceText(Math.hypot(waypoint.x - controls.player().x, waypoint.z - controls.player().z))}` : "";
    clockEl.textContent = `${t(district)}${wayLine}${tLines(carLine)}${gauge}\n${t(dateText(clock.day))}\n${clockText(clock.minutes)} · ${t({ clear: "Clear", cloudy: "Cloudy", rain: "Rain", fog: "Fog", snow: "Snow", thunderstorm: "Thunderstorm" }[weather.blend >= 1 ? weather.kind : weather.next])}${light.night > 0.5 ? `\n${t(lunar.name)}` : ""}`;

    // (moved a way: the lamps near drawn again)
    if (lampRevision !== scenery.revision || Math.hypot(camera.position.x - lampsAt.x, camera.position.z - lampsAt.z) > LAMP_REPICK) drawLampsNear(camera.position.x, camera.position.z);
    if (pools) {
      pools.ground.mesh.visible = pools.glow.mesh.visible = light.lampsOn && !indoors;
      if (light.lampsOn) pools.ground.mat.opacity = 0.25 + 0.3 * light.night;
    }
    headMaterial.emissive.setHex(light.lampsOn ? 0xffc070 : 0x000000);
    headMaterial.emissiveIntensity = light.lampsOn ? 2 : 0;
    {
      // the pool's free slots go to the nearest street lamps after dark (slot 0 is the room's, slot 3 a blast's)
      const free = lampLights.filter((_l, k) => !(k === 0 && indoors) && !(k === 3 && blasts.length > 0));
      if (light.lampsOn) {
        const c = camera.position;
        const near: { i: number; d: number }[] = [];
        for (let i = 0; i < lamps.length; i++) {
          const dx = lamps[i].x - c.x, dz = lamps[i].z - c.z;
          if (Math.abs(dx) > 200 || Math.abs(dz) > 200) continue; // only those round about
          near.push({ i, d: dx * dx + dz * dz });
        }
        near.sort((a, b) => a.d - b.d);
        free.forEach((pl, k) => {
          const n = near[k];
          if (!n) return void (pl.intensity = 0);
          const l = lamps[n.i];
          pl.position.set(l.x, Math.max(world.groundHeight(l.x, l.z), SEA_LEVEL) + 5.8, l.z);
          pl.color.setHex(0xffc98a);
          pl.distance = 28;
          pl.intensity = 30;
        });
      } else for (const l of free) l.intensity = 0;
    }
    headlight.intensity = light.lampsOn && controls.car() ? 40 : 0;
    if (!windowMaterials || windowMaterials.length === 0) {
      windowMaterials = [];
      world.group.traverse((o) => {
        if (o.name.startsWith("buildings:glass")) {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (!windowMaterials!.includes(m)) windowMaterials!.push(m);
        }
      });
    }
    for (const m of windowMaterials) {
      m.emissive.setHex(0xffb860);
      m.emissiveIntensity = light.lampsOn ? 0.15 + 0.6 * light.night : 0;
    }

    const rainMat = rainLines.material as THREE.LineBasicMaterial;
    rainMat.opacity = 0.55 * light.rain;
    rainLines.visible = light.rain > 0.03 && !indoors;
    if (rainLines.visible) {
      const c = camera.position;
      const snow = weather.kind === "snow";
      rainMat.color.setHex(snow?0xffffff:0xaab8c4);
      const fall = (snow?1.9:14) * dt;
      for (let i = 0; i < DROPS; i++) {
        let y = rainPos[i * 6 + 1] - fall;
        if (y < -15) y += 30;
        rainPos[i * 6 + 1] = y;
        rainPos[i * 6 + 3] = rainPos[i * 6];
        rainPos[i * 6 + 4] = y + (snow?0.065:0.6);
        rainPos[i * 6 + 5] = rainPos[i * 6 + 2];
      }
      rainLines.position.set(c.x, c.y, c.z);
      rainGeo.attributes.position.needsUpdate = true;
    }

    // traffic: keep the numbers to the time of day, then drive
    {
      const me = controls.player();
      const inTheWay: { x: number; z: number }[] = [];
      for (const a of pedestrians) {
        if (a.down) continue;
        const at = pedestrianPose(a, walkGraph);
        if (Math.hypot(at.x - me.x, at.z - me.z) < TRAFFIC_NEAR) inTheWay.push(at);
      }
      if (controls.mode() === "walk") inTheWay.push(me);
      const car = controls.car();
      if (car) inTheWay.push({ x: car.x, z: car.z });
      trafficPoses = trafficSystem.step({
        me,
        camera: camera.position,
        minutes: clock.minutes,
        scale: god.on ? god.traffic : 1,
        inTheWay,
        dt,
        now: now / 1000,
        lampsOn: light.lampsOn,
      });
    }

    if (!indoors) updateGlimpses(now);
    {
      // where you and the car were this frame, for the reservoir boundary next frame
      const me = controls.player();
      lastWalkerAt = { x: me.x, z: me.z };
      const car = controls.car();
      lastCarAt = car ? { x: car.x, z: car.z } : undefined;
      // the gate swings to where it's set
      if (gate) swingGate(gate, zone.gate.open, dt);
      // leave it open or unlocked and walk off: a reminder, once
      const left = zone.leftBehind(me.x, me.z);
      if (left) overlay.say(left);
    }

    // bus stops, and whoever's waiting at the one you've come to
    buildStops();
    if (controls.mode() === "walk") {
      const me = controls.player();
      const stop = nearestStop(busStops, me.x, me.z, 6);
      const said = stop && stopEncounter(stop, clock.day ?? 0, clock.minutes, wallet, habit);
      if (said) overlay.say(`${said} · J: timetable`);
    }

    // the timetable: send out what's due; coaches for the cancelled ones
    if (rail) {
      const day = clock.day ?? 0;
      // (the signals work from where you are: the train you're riding, else you; signalling.ts)
      const viewer = riding ? trainService!.pose(riding.train, 0) : controls.player();
      for (const { svc, minutesIn } of trainService!.dispatch(day, clock.minutes, viewer)) {
        if (minutesIn < 30) coachService.send(rail.stations, svc.dir, svc.id); // a rail replacement coach, by road
      }
      // the regular bus, both ways along the coast road every hour (only what's just due: a jump in the
      // clock doesn't send out a day's buses at once)
      if (busRoute.length > 1) {
        if (busesSentTo < 0 || clock.minutes < busesSentTo || clock.minutes - busesSentTo > 30) busesSentTo = clock.minutes;
        for (const b of busesDue(day, busesSentTo, clock.minutes)) coachService.sendVia(b.dir === 1 ? busRoute : [...busRoute].reverse(), b.id, true);
        busesSentTo = clock.minutes;
      }
      // the coaches and buses drive on, waiting a while at each stop; you ride on yours, and get off at the next
      const arrivedAt = coachService.step(dt);
      if (onBus !== undefined) {
        const c = coachService.coaches[onBus];
        const stopName = arrivedAt.get(onBus);
        if (stopName !== undefined || !c || c.done) {
          const h = c ? c.mesh.rotation.y : 0;
          const side = 2.6; // off by the kerb, beside the door
          const x = (c?.mesh.position.x ?? controls.player().x) - Math.cos(h) * side, z = (c?.mesh.position.z ?? controls.player().z) + Math.sin(h) * side;
          onBus = undefined;
          figure.visible = true;
          controls.respawn(x, z);
          overlay.say(stopName ?? "End of the route");
        } else controls.respawn(c.mesh.position.x, c.mesh.position.z, true); // carried along in your seat
      }
      controls.setRideView(onBus !== undefined); // (behind and over the bus or coach, to see the road ahead)
      // the departure boards, redrawn when what they say changes (checked once a second)
      const boardsDue = now >= boardsAt;
      if (boardsDue) boardsAt = now + 1000;
      for (const b of boardsDue ? boards : NO_BOARDS) {
        const rows = boardLines(b.name, clock.minutes, day, rail);
        const text = rows.map((r) => `${r.due} ${r.to} ${r.status}`).join("|");
        if (text === b.shown) continue;
        b.shown = text;
        const g = b.canvas.getContext("2d")!;
        g.fillStyle = "#0b1a2e";
        g.fillRect(0, 0, 512, 256);
        g.fillStyle = "#ffb000";
        g.font = "bold 30px ui-monospace, Menlo, monospace";
        g.fillText(b.name.slice(0, 24), 16, 40);
        g.font = "24px ui-monospace, Menlo, monospace";
        rows.forEach((r, i) => {
          g.fillStyle = "#ffb000";
          g.fillText(`${r.due} ${r.to.slice(0, 16)}`, 16, 96 + i * 56);
          g.fillStyle = r.onTime ? "#7ee07a" : "#ff6b4a";
          g.fillText(r.status, 16, 122 + i * 56);
        });
        if (!rows.length) {
          g.fillStyle = "#ffb000";
          g.fillText("No more trains today", 16, 110);
        }
        b.tex.needsUpdate = true;
      }
    }

    // trains
    // the boats: the one you're in by W/S and A/D (as an aircraft's throttle and roll), the rest at their moorings
    {
      const input = boating >= 0 ? controls.flightInput(dt) : undefined;
      // (the keys, and a controller's triggers or stick or a touch screen's stick: boats/boatInput.ts)
      const drive = { throttle: Math.max(-1, Math.min(1, (input?.throttle ?? 0) + padBoat.throttle)), steer: Math.max(-1, Math.min(1, (input?.roll ?? 0) + padBoat.steer)) };
      boatPull = boating >= 0 ? drive.throttle : 0;
      boats.step(dt, now / 1000, clock.minutes, waterUnder, boating, boating >= 0 ? drive : { throttle: 0, steer: 0 }); // (aground at the shore, it stops)
      if (boating >= 0) {
        const i = boating;
        boatZoom.step(dt);
        const seat = boats.seat(i);
        const b = boats.list[i].boat;
        controls.seatAt({ ...seat, y: seat.y - SEATED_DROP }, (_feet, yaw, pitch) => {
          // behind and over it; not through a quay, a wall or a bank behind it (camera/clearView.ts)
          const c = boats.camera(i, yaw, pitch, boatZoom.now());
          const over = { x: b.x, y: b.y + 1.5, z: b.z };
          const held = holdClear(over, c, boatReach, { solids: obstacles ? { index: obstacles, spans } : undefined, ground: (x, z) => world.groundHeight(x, z) }, dt);
          boatReach = held.reach;
          return held;
        });
      }
    }
    if (rail) {
      const me = controls.player();
      const events = trainService!.step(dt, light.lampsOn, (k) => riding?.train === k, riding ? trainService!.pose(riding.train, 0) : controls.player());
      // riding, the camera close in a carriage: its near plane in too (at a metre, the wall beside you vanished)
      // (and from your seat in a car, the dashboard half a metre off: controls.ts)
      const near = riding ? RIDING_NEAR : playNear;
      if (camera.near !== near) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
      // the passengers sat in the cars near the view (placed as the cars are now)
      passengers ??= createPassengers(scene, 32);
      passengers.update(trains, (k, c) => carPose(trains[k].cars[c]), camera.position);
      trains.forEach((tr, k) => {
        const { t } = tr;
        if (tr.done) return;
        const ev = events[k];
        if (riding?.train === k) {
          if (ev?.arrived) {
            // off on the platform side, beside the train
            const p = trainPose(k, 0);
            const st = rail!.stations.find((s) => s.name === ev.arrived)!;
            const rx = Math.cos(p.heading);
            const rz = -Math.sin(p.heading);
            const side = Math.sign((st.x - p.x) * rx + (st.z - p.z) * rz) || 1;
            riding = undefined;
            controls.seatAt(undefined);
            figure.visible = true;
            controls.respawn(p.x + rx * side * 3.2, p.z + rz * side * 3.2);
            overlay.say(ev.arrived);
          } else {
            // sat in your seat in the car you boarded, carried with it; the camera inside it
            const car = carPose(tr.cars[riding.car]);
            const seat = seatInWorld(car, seatsIn(riding.car === 0)[PLAYER_SEAT]);
            controls.seatAt({ ...seat, y: seat.y - SEATED_DROP }, (_feet, yaw, pitch) => ridingCamera(car, seat, yaw, pitch));
          }
        } else if (controls.mode() === "walk" && t.speed > 2) {
          // standing on the line in front of a moving train is the end of you
          for (let c = 0; c < 2; c++) {
            const p = trainPose(k, c);
            const fx = -Math.sin(p.heading);
            const fz = -Math.cos(p.heading);
            const ax = me.x - p.x;
            const az = me.z - p.z;
            if (Math.abs(ax * fx + az * fz) < CAR_LENGTH / 2 && Math.abs(-ax * fz + az * fx) < 1.8) {
              combat.hurt(100, combatClock, "Hit by a train");
              overlay.say("Hit by a train");
            }
          }
        }
      });
    }

    // your aircraft
    {
      const secs = now / 1000;
      if (controls.mode() === "pilot" && !ownPlane.wrecked) {
        ownPlane.unbreakable = god.on && god.noCarDamage; // (indestructible: aircraft too)
        ownPlane.power = god.on ? god.carPower : 1; // (vehicle power: aircraft too)
        fuelRules(ownPlane,god);
        keepNitrous(god, ownPlane);
        // on the tug's towbar: where it pulls you, engines idle
        if (tow) {
          const p = stepTow(tow, dt);
          Object.assign(ownPlane, { x: p.x, z: p.z, heading: p.heading, speed: 0, throttle: 0 });
          if (p.done) {
            tow = undefined;
            overlay.say("Ready for take-off");
          }
        }
        const previousFlight = { x: ownPlane.x, y: ownPlane.y, z: ownPlane.z, stalled: ownPlane.stalled, caught: ownPlane.caught };
        let ev = stepAircraft(ownPlane, tow ? { throttle: 0, pitch: 0, roll: 0, yaw: 0 } : controls.flightInput(dt), dt, airGround);
        const strike = wildlife.strike(ownPlane, previousFlight);
        if (strike) overlay.say(strike);
        if (obstacles) scenery.trees.aircraft(obstacles, previousFlight, ownPlane);
        if (ownPlane.caught && !previousFlight.caught) overlay.say("Caught in trees");
        else if (ownPlane.stalled && !previousFlight.stalled) overlay.say("Stall · lower nose and level wings");
        // flying into a building or the castle, below its top, is a crash too; on the ground it stops you (a
        // crash if fast)
        // (touching down on water isn't a landing: it's ditching; flight.ts meetObstacles, as the ports')
        const into = !ownPlane.caught && !ownPlane.wrecked && obstacles ? airContact(ownPlane, obstacles, spans) : undefined;
        // (the sea at its usual level: a storm surge over the runway doesn't ditch it, it rolls through the flood)
        ev = meetObstacles(ownPlane, ev, into, (ev === "landed" || ownPlane.grounded) && !onDeck(ownPlane.x, ownPlane.z) && !!groundAt && waterSurface(ownPlane.x, ownPlane.z, groundAt(ownPlane.x, ownPlane.z), SEA_LEVEL, waterIndex) !== undefined);
        if (ev === "takeoff") overlay.say("Airborne");
        if (ev === "landed") (overlay.say("Landed"), hearing.knock(3, ownPlane));
        if (ev === "crash") {
          const e = entryOf(ownPlane);
          if (e) e.wreckedAt = secs;
          explode(ownPlane.x, ownPlane.y, ownPlane.z, secs);
          controls.setPiloting(besideOwnPlane());
          combat.hurt(100, combatClock, "Crashed the plane");
        } else {
          // the chase camera, behind and a little above
          const h = ownPlane.heading, pt = ownPlane.pitch;
          const fx = -Math.sin(h) * Math.cos(pt), fy = Math.sin(pt), fz = -Math.cos(h) * Math.cos(pt);
          const back = Math.max(16, AIRCRAFT[ownPlane.kind].length * 1.4) * flightZoom.step(dt), up = Math.max(4.5, AIRCRAFT[ownPlane.kind].length * 0.25);
          const roof = chaseUp(ownPlane); // (banked a quarter as far; its own roof near the vertical, in a loop)
          const d = controls.flightLook(new THREE.Vector3(fx, fy, fz), roof, dt, ownPlane.grounded && Math.abs(ownPlane.speed) < 1.5);
          camera.position.set(ownPlane.x - d.x * back, ownPlane.y + up - d.y * back, ownPlane.z - d.z * back);
          camera.position.y = Math.max(camera.position.y, airGround(camera.position.x, camera.position.z) + 1.5);
          // (not through a hangar or a hill behind it: in from over the plane as far as the first, eased back out)
          const over = { x: ownPlane.x, y: ownPlane.y + 2, z: ownPlane.z };
          const held = holdClear(over, camera.position, planeReach, { solids: obstacles ? { index: obstacles, spans } : undefined, ground: airGround }, dt);
          planeReach = held.reach;
          planeTight = held.close;
          camera.position.set(held.x, held.y, held.z);
          camera.up.copy(roof);
          camera.lookAt(ownPlane.x + d.x * 30, ownPlane.y + d.y * 30 + 1, ownPlane.z + d.z * 30);
          camera.up.set(0, 1, 0);
        }
      }
      if (controls.mode() !== "pilot" || ownPlane.wrecked) tow = undefined; // (climbed out: the tug goes)
      tug.visible = !!tow;
      if (tow) {
        const at = tugAt(ownPlane, AIRCRAFT[ownPlane.kind].length);
        tug.position.set(at.x, airGround(at.x, at.z), at.z);
        tug.rotation.set(0, at.heading, 0);
      }
      // aircraft bailed out of fly on, nose dropping, banking, until they hit something
      for (const a of unpiloted) {
        if (a.wrecked) {
          unpiloted.delete(a);
          continue;
        }
        const ev = stepUnpiloted(a, dt, airGround,
            () => obstacles ? airContact(a, obstacles, spans) : undefined,
          () => a.grounded && !onDeck(a.x, a.z) && !!groundAt && waterSurface(a.x, a.z, groundAt(a.x, a.z), SEA_LEVEL, waterIndex) !== undefined,
            from => { if (obstacles) scenery.trees.aircraft(obstacles,from,a); });
        if (ev === "stopped") unpiloted.delete(a);
        if (ev === "crash") {
          unpiloted.delete(a);
          explode(a.x, a.y, a.z, secs);
          const me = controls.player();
          if (Math.hypot(me.x - a.x, me.z - a.z) < 15 && Math.abs(me.y - a.y) < 10) combat.hurt(100, combatClock, "Your own plane came down on you");
        }
      }
      ejectionSeat.visible = controls.onFoot.ejecting();
      canopy.visible = controls.parachuting();
      showJetpack(jetpack, controls.onFoot.pack.worn, controls.onFoot.pack.lit, secs);
      for (const b of bikes) if (b.slide) slideBike(b, dt, airGround, (x, z) => (obstacles ? resolve(x, z, 0.4, obstacles) : { x, z }));
      // coming down too hard on your feet hurts, and from high enough it kills
      const hit = controls.onFoot.harm();
      if (hit > 0) combat.hurt(hit, combatClock, "Fell");
      // wrecks cleared after a minute, enough standing ready, each on its wheels or its belly
      airport.stepFleet(secs, controls.player(), controls.mode() === "pilot" ? ownPlane : undefined);
    }

    // planes
    const secs = now / 1000;
    const me3 = controls.player();
    const meY = controls.mode() === "fly" ? camera.position.y : me3.y;
    airport.stepFlights(dt, secs, { x: me3.x, y: meY, z: me3.z }, (x, y, z) => {
      explode(x, y, z, secs);
      if (Math.hypot(x - me3.x, z - me3.z) < 15) {
        combat.hurt(100, combatClock, "A plane came down on you");
        overlay.say("Hit by a plane");
      }
      for (const a of pedestrians) {
        const at = pedestrianPose(a, walkGraph);
        if (Math.hypot(at.x - x, at.z - z) < 12) damage(a, 200, { x, z }, walkGraph);
      }
    });
    stepWrecks(dt, secs);

    if (talk) {
      const me = controls.player();
      if (talk.indoor) {
        // someone indoors: the talk ends if you walk off or leave
        const f = talk.indoor.figure.group.position;
        if (controls.mode() !== "walk" || !indoors || Math.hypot(f.x - me.x, f.z - me.z) > 4) endTalk();
      } else {
        const at = pedestrianPose(pedestrians[talk.who], walkGraph);
        if (controls.mode() !== "walk" || pedestrians[talk.who].down || Math.hypot(at.x - me.x, at.z - me.z) > 4) endTalk();
      }
    }

    combat.update(dt, combatClock);
    // the sheep near the view: who's near looked at once a second, those walked and drawn
    sheepSince += dt;
    if (sheepSince > 1) {
      sheepSince = 0;
      nearSheep = flocks.near(camera.position.x, camera.position.z, SHEEP_RANGE, SHEEP_DRAWN);
    }
    for (const c of clutterNear) c.update(camera.position.x, camera.position.z, CLUTTER_RANGE * gfx.distance);
    stepSheep(nearSheep, dt, (x, z) => (obstacles ? resolve(x, z, 0.4, obstacles) : { x, z }));
    flockMesh.update(nearSheep, (x, z) => Math.max(world.floorHeight(x, z), SEA_LEVEL));
    for (const [i, c] of NAMED) steerCharacter(c, pedestrians[i], combatClock); // (each haunt for a while, in turn)
    if (controls.mode() !== "fly" && controls.mode() !== "pilot") bustle(camera.position.x,camera.position.z,dt);
    stepPedestrians(pedestrians, walkGraph, dt, (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL), (x, z) => (obstacles ? resolve(x, z, 0.3, obstacles) : { x, z }));
    pedGrid = poseGrid(pedestrians, walkGraph, pedGrid); // where everyone is, once a frame (its arrays reused)
    const dx = figure.position.x-lastFigure.x, dz = figure.position.z-lastFigure.z;
    const moved = Number.isNaN(lastFigure.x) ? 0 : Math.hypot(dx,dz);
    lastFigure.copy(figure.position);
    controls.onFoot.limp = wastedScreen.down();
    if (controls.onFoot.limp && controls.mode() === "walk") {
      figure.visible = true;
      figure.position.copy(controls.player());
      player.animate(0);
      controls.onFoot.pose(player, controls.heading(), real);
    } else if (controls.swimming()) {
      // swimming: lying in the water, its back at the surface, the arms going round (slowly, treading water)
      stroke += dt * (moved > 1e-4 ? 4 : 1.5);
      figure.position.y += SWIM_LIFT; // (the controls put it at your feet each frame)
      player.swim(stroke);
    } else if (riding || boating >= 0) {
      player.seat(); // (sat in your seat on the train, or in a boat)
    } else {
      if (ejectionSeat.visible) player.seat();
      else if (controls.parachuting()) player.glide(glideTime += dt);
      else {
        locomotion(dx,dz,dt,camera.rotation.x,mouseAiming || padAiming || adsAmount>0.01 || combatClock<firingUntil,controls.heading());
        controls.onFoot.pose(player, controls.heading(), dt);
      }
    }
    flightHud(controls.mode() === "pilot" && !minimap.bigOpen() && !menu.isOpen() ? ownPlane : undefined, settings.hudScale);
    const peopleNear = figures.update(
      pedestrians,
      walkGraph,
      (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL),
      camera.position.x,
      camera.position.z,
      PEDESTRIAN_RANGE,
      dt,
    );
    renderer.info.reset();
    const carY=carMesh.position.y, footY=figure.position.y;
    carShade(carMesh,world.floorHeight,!cycling,roadIndex,carBody.scale);
    footShade(figure,world.floorHeight,controls.mode()==="walk" && !controls.swimming(),roadIndex);
    // your back to a wall, the camera's where you are: it looks out as from your own eyes, for this picture
    inYou = !controls.onFoot.limp && figure.visible && controls.mode() === "walk" && insideYou(camera.position, figure.position, inYou);
    if (inYou) figure.visible = false;
    const preview = portrait();
    if (preview) previewHead.rotation.y = preview.headYaw;
    for (const g of [player.group, driver.group, mannequin]) (g.userData.drape as (() => boolean) | undefined)?.();
    if (preview) {
      mannequin.rotation.y = preview.angle;
      mannequin.userData.advanceHair?.(real,0,0);
      const aspect = canvas.width / canvas.height;
      portraitCamera.aspect = aspect;
      const z = preview.zoom;
      const y = z <= 1 ? 0.92 + 0.25*z : 1.17 + 0.48*Math.min(1,z-1);
      const distance = z <= 1 ? 3.96 - 1.43*z : 2.53 - 1.48*(z-1);
      portraitCamera.position.set(0, y, -distance / Math.min(1, aspect));
      portraitCamera.lookAt(0, y, 0);
      portraitCamera.setViewOffset(canvas.width, canvas.height, canvas.width * 0.23, 0, canvas.width, canvas.height);
      renderer.render(studio, portraitCamera);
    } else if (gfx.direct) renderer.render(scene, camera);
    else {
      composer.render();
      // a graphics error in the first frames (the effects pass not supported here): draw directly from now on
      if (renderChecks < 5) {
        renderChecks++;
        const err = renderer.getContext().getError();
        if (err !== 0) {
          gfx = { ...gfx, direct: true };
          applyGraphics();
          overlay.say("Effects off · not supported here");
        }
      }
    }

    speakers.play(hearing.step(heardNow(), dt));

    // Read the composited WebGL frame before the browser discards it. Keeping
    // preserveDrawingBuffer off avoids a copy on every ordinary frame.
    if (captureFrame) {
      captureFrame = false;
      canvas.toBlob(blob => {
        if (!blob) return;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "Annwn-" + Date.now() + ".png";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      });
    }
    carMesh.position.y=carY;
    figure.position.y=footY;
    if (inYou) figure.visible = true;
    frames++;
    if (now - windowStart >= 500) {
      const ms = (now - windowStart) / frames;
      const { e, n } = map.bng(camera.position.x, camera.position.z);
      overlay.setCombat({ ...combat.view(), sanity: habit.sanity, cash: wallet.cash });
      overlay.setStats(1000 / ms, ms, e, n, camera.position.y, controls.mode(), renderer.info.render.triangles, controls.mph(), peopleNear, controls.mode() === "drive" ? controls.car() : controls.player(), {
        calls: renderer.info.render.calls, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0, photoMB: photoMemory() / 2 ** 20,
      });
      frames = 0;
      windowStart = now;
    }
  };
  // One subsystem going wrong must not freeze the screen: log it (once per kind of error), and still draw
  const frameErrors = new Set<string>();
  // the splash (index.html) fades out once the world is up and the first frame is drawn
  const splash = document.getElementById("splash");
  let splashGone = false;
  // Arriving from another region: you in the air on approach to its airfield (else, with no
  // runway, at its start)
  if (arriving)
    try {
    const by = arriving.by ?? region().airfield?.at;
    const home = world.airfield && by ? homeField(world.airfield, by) : world.airfield;
    const a = arriving.kind === "walk" ? undefined : approach(home?.runways ?? [], arriving.out, arriving.height); // (the region's own airfield: Llanbedr, not RAF Valley)
    const kind = (arriving.kind in AIRCRAFT ? arriving.kind : "light") as Aircraft["kind"];
    if (a) {
      wheelOut({ x: a.x, z: a.z, heading: a.heading, kind });
      const craft = fleet[fleet.length - 1].craft;
      Object.assign(craft, { y: airGround(a.x, a.z) + a.height, grounded: false, speed: AIRCRAFT[kind].stall * 1.5, throttle: 0.7, pitch: 0, roll: 0, climb: 0 });
      ownPlane = craft;
      controls.setPiloting();
      overlay.say(`${region().names.en}: on approach`);
    } else {
      const at = arriving.kind === "walk" ? walkingStart() : region().start;
      controls.respawn(at.x,at.z);
      if (arriving.kind === "walk") {
        controls.bringCar();
        delete elsewhere[arriving.from]; // (your car's come with you)
      }
    }
    } catch (e) {
      // (an arrival that goes wrong never stops the game: you're put down at the region's start)
      console.error("arriving", e);
      (window as unknown as { __arrivalError?: string }).__arrivalError = String(e);
      controls.respawn(region().start.x, region().start.z);
    }
  /** Past this region's edge towards a neighbour, in the air: the screen fades, where you're going said, and the
   * other region opened. */
  let refusedAt = -Infinity; // (you can't go: said now and then, not every frame past the edge)
  const leaveFor = (n: Neighbour) => {
    if (!setOff(n.region, { kind: ownPlane.kind, ...n.arrive })) {
      if (performance.now() - refusedAt > 10_000) {
        refusedAt = performance.now();
        overlay.say(t("Can't fly on from here"));
      }
      return;
    }
    // the fade, the flight between over the clouds (crossing.ts), then the other region
    playCrossing((lang() === "cy" && n.scene.cy) || n.scene.en, n.leave.edge === "west" ? -1 : 1, () =>
      openRegion(n.region),
    );
  };
  const frameDue = createFrameCap();
  renderer.setAnimationLoop((now) => {
    if (!travelling && controls.mode() === "pilot" && !ownPlane.grounded && !ownPlane.wrecked) {
      const n = leaving(region().neighbours ?? [], ownPlane.x, ownPlane.z, true);
      if (n) leaveFor(n);
    }
    if (!splashGone && splash) {
      splashGone = true;
      requestAnimationFrame(() => {
        progress.set(1);
        progress.stop();
        endCrossing(); // (arriving: down out of the clouds, where the splash never showed)
        splash.style.opacity = "0";
        setTimeout(() => splash.remove(), 900);
      });
    }
    // (the frame rate limit: a refresh it skips is simply not drawn; the next frame's step covers the time)
    if (!frameDue(now, gfx.frameCap)) return;
    try {
      frame(now);
    } catch (e) {
      const what = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      if (!frameErrors.has(what)) {
        frameErrors.add(what);
        console.error("frame:", e);
      }
      try {
        renderer.render(scene, camera);
      } catch {
        /* nothing more to be done this frame */
      }
    }
  });
}

void start();
