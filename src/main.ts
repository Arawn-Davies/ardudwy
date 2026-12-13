import * as THREE from "three";
import { SEA_LEVEL } from "./shared/look";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Sky } from "three/addons/objects/Sky.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { clockText, lightingAt, newWeather, placeStreetLights, stepClock, stepWeather, sunAt } from "./world/sky";
import { parseStartView } from "./camera/startView";
import { SAVE_KEY, parseSave, serialiseSave } from "./save";
import { collect, scatterIndoors, scatterPickups } from "./items/pickups";
import { type CashDrop, dropCash, pickUpCash, scatterCash } from "./items/cash";
import { PRICES, chooseDealers, deal, dealerCorners, dealerOffer } from "./items/dealers";
import { createMinimap, type MapMarker } from "./ui/minimap";
import { AIRFIELD, type Plane, newFlight, stepPlane } from "./air/planes";
import { PLANE_THROWN_OFF, buildPlaneMesh } from "./air/planeMesh";
import { AIRCRAFT, type AircraftKind } from "./air/types";
import { setWrecked } from "./world/wreck";
import { type Aircraft, newAircraft, stepAircraft } from "./air/flight";
import { placeBikes } from "./items/bikes";
import { buildBikeMesh } from "./items/bikeMesh";
import { alarm, damage } from "./npc/behaviour";
import { type Tree, choose, treeFor } from "./npc/dialogue";
import { SUBSTANCES, type SubstanceId, effects, findSubstance, newHabit, step as stepHabit, substance, take } from "./items/substances";
import { createOverlay, showFatal } from "./debug/overlay";
import { createConsole } from "./ui/console";
import { createWastedScreen, wastedWord } from "./ui/wasted";
import { lang, t, tLines } from "./ui/lang";
import { COMMANDS, parseCommand } from "./game/commands";
import { MAX_POLICE, createCombat } from "./combat/session";
import { CRIME } from "./combat/wanted";
import type { Actor } from "./npc/behaviour";
import { buildHumanFigure, createCrowd, strideAfter } from "./npc/human";
import {
  type Pedestrian,
  type WalkGraph,
  avoidPedestrians,
  buildWalkGraph,
  pedestrianPose,
  spawnPedestrians,
  stepPedestrians,
  type PoseGrid,
  avoidInGrid,
  poseGrid,
} from "./npc/pedestrians";
import { GROUND_SURFACE, ROAD_SURFACE } from "./player/car";
import { buildCarMesh, setCarPaint, setCarShape } from "./player/carMesh";
import { CAR_KINDS, type CarKind, carKindFor } from "./player/carKinds";
import { attachControls } from "./player/controls";
import { streamChunks } from "./world/chunks";
import { boardFor, hhmm, servicesFor, timeAt } from "./world/timetable";
import { type Disaster, intensityOf, rollDisaster } from "./world/disasters";
import { nearestNode, routeBetween } from "./npc/busroute";
import { roadSpots } from "./player/parking";
import { type ObstacleIndex, buildObstacleIndex, resolve } from "./world/obstacles";
import { type Spots, buildInterior, doorNear, keepInside, occupantKind, stepInside, stepOutside } from "./world/interiors";
import { type RoadIndex, buildRoadIndex, onRoad } from "./world/roadIndex";
import type { Building } from "./world/buildings";
import { type Plan, floorLevel, floorUnder } from "./world/storeys";
import { DRINKS, PUBS, buyDrink, drunkWobble, newDrunk, planVisit, stepDrunk } from "./items/pubs";
import { cheer, smash } from "./ui/sound";
import { createWheel } from "./ui/wheel";
import { BUTTONS, FIRE, buttonEdges, parseSettings, readPad } from "./input/gamepad";
import { createMenu } from "./ui/menu";
import { GRAPHICS_KEY, type Graphics, PRESETS, PRESET_NAMES, type PresetName, SHADOW_SIZE, type Shadows, type Surfaces, graphicsWanted, lighterThan, presetOf } from "./ui/graphics";
import { BEACH_CAR_PARK, COLLECT_COST, DELIVER_COST, recover, recoveryLines } from "./game/recovery";
import { GOD_DEFAULTS, type GodState, type GodWeather, LIMITS, parseGod } from "./game/god";
import { dateText, moonAt, moonPhase, scatterStars, today } from "./world/calendar";
import { type Places, districtAt, parsePlaces } from "./world/districts";
import { CLUTTER, buildClutterGeometry, placeClutter } from "./world/clutter";
import { lineSolids, postSolid } from "./world/solids";
import { GATEWAY_HALF, RESERVOIR_GATE, canCross, gateHint, newGate, operateGate, roadsOutside, zoneTest } from "./world/reservoir";
import { LINE_SPEED, type Railway, type Train, newTrain, parseRailway, stepTrain, trackAt, trimRailway } from "./world/railway";
import { type Vehicle, buildDriveGraph, densityAt, laneOffset, spawnVehicle, stepTraffic, vehiclePose } from "./npc/traffic";
import { WEAPONS } from "./combat/weapons";
import { buildWeaponMesh } from "./combat/weaponMesh";
import { scatter } from "./items/pickups";
import { worldToBng } from "./world/coords";
import { loadManifest } from "./world/manifest";
import { loadWorld } from "./world/world";

const WORLD_URL = "world/";
const MAX_RENDER_WIDTH = 1920;
const MAX_RENDER_HEIGHT = 1080;
const SKY = 0xa9c1d6;
const DRIVE_KINDS = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "service"]);
const PEDESTRIANS = 1400; // people walking the streets and paths, of all the towns
const PEDESTRIAN_RANGE = 500; // metres within which they are drawn
const STARTING_CASH = 100; // pounds in your pocket at the start of a new game // placeholder sea until the real one (spec step 5)
// Start south-west of the castle, level with its towers, looking north-east at it.
const DEFAULT_START = { x: -250, z: 250, y: 75, yaw: -Math.PI / 4, pitch: -0.05 };

async function fetchBuf(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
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

  let manifest;
  try {
    manifest = await loadManifest(WORLD_URL);
  } catch (e) {
    showFatal(`The world could not be loaded.\n${e instanceof Error ? e.message : String(e)}`);
    return;
  }

  // ?e=&n=&h=&heading=&pitch= in the address starts the camera somewhere else
  const START = parseStartView(window.location.search, manifest.origin, DEFAULT_START);
  const canvas = document.getElementById("view") as HTMLCanvasElement;
  // anti-aliasing is done after the scene (the effect composer's samples, set by the graphics settings), not on the canvas too
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, logarithmicDepthBuffer: true });
  // Lost the graphics (usually out of memory on a console or a small graphics card): save a lighter preset
  // and restart on it, rather than sitting on a blank screen until the browser switches 3D off for the page
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    const lighter = lighterThan(gfx);
    try {
      localStorage.setItem(GRAPHICS_KEY, JSON.stringify(lighter));
      localStorage.setItem("ardudwy-gpu-lost", new Date().toISOString());
    } catch {
      /* not kept */
    }
    showFatal(`The graphics ran out of memory. Restarting on the "${presetOf(lighter)}" preset…`);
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
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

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
  scene.fog = new THREE.FogExp2(SKY, 0.000032);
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
  sea.name = "sea";
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = SEA_LEVEL;
  scene.add(sea);

  const camera = new THREE.PerspectiveCamera(60, 1, 1, 80000);
  // The floor is solid: the terrain, or the sea where the terrain is under water.
  let floorAt = (_x: number, _z: number) => SEA_LEVEL;
  // The player is a figure like everyone else, in clothes of their own.
  const player = buildHumanFigure(4242);
  const figure = player.group;
  figure.name = "figure";
  scene.add(figure);
  figure.traverse((o) => (o.castShadow = true));
  let stride = 0;
  const lastFigure = new THREE.Vector3(NaN, 0, 0);
  const carMesh = buildCarMesh();
  scene.add(carMesh);
  // You, at the wheel: right-hand drive, seen through the glass while driving.
  const driver = buildHumanFigure(4242);
  driver.sit();
  driver.group.position.set(0.3, 0.38, 0.25);
  driver.group.visible = false;
  carMesh.add(driver.group);
  carMesh.traverse((o) => (o.castShadow = true));
  let obstacles: ObstacleIndex | undefined;
  let trafficPoses: { x: number; z: number; heading: number }[] = [];
  const clutterSolids: number[][] = [];
  const shelterSolids: number[][] = [];
  let inReservoir: (x: number, z: number) => boolean = () => false;
  const reservoirGate = newGate();
  let lastWalkerAt: { x: number; z: number } | undefined;
  let lastCarAt: { x: number; z: number } | undefined;
  let gateLeftWarned = false;
  let solidRebuild: (() => void) | undefined;
  let lastDry = { x: 0, z: 0 };
  let waterBodies: { level: number; points: number[] }[] = [];
  const inPoly = (pts: number[], x: number, z: number) => {
    let c = false;
    const n = pts.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = pts[i * 2], zi = pts[i * 2 + 1], xj = pts[j * 2], zj = pts[j * 2 + 1];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  /** Water a car can't drive into: a lake or the reservoir, or the sea where the ground is below it. */
  const wet = (x: number, z: number) => {
    if (onDeck(x, z)) return false; // a bridge carries you over
    if (groundAt && groundAt(x, z) < SEA_LEVEL + floodRise - 0.25) return true; // the sea, or a storm surge over the low ground
    return waterBodies.some((w) => inPoly(w.points, x, z));
  };
  let groundAt: ((x: number, z: number) => number) | undefined;
  let floodRise = 0; // metres the sea stands above its usual level in a storm surge
  let onDeck: (x: number, z: number) => boolean = () => false;
  const TRAFFIC_RADIUS = 1.3; // metres: a small car, seen as a circle
  const STEAL_REACH = 3.2; // metres from a car in the traffic to take it
  type PubVisit = { name: string; dropAt?: number; since: number; dropped: boolean; crowd: ReturnType<typeof buildHumanFigure>[]; bar?: Spots["bar"] };
  // someone inside a building you can talk to (C)
  type Occupant = { figure: ReturnType<typeof buildHumanFigure>; speaker: "resident" | "worker" | "regular"; seed: number };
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
  const controls = attachControls(
    camera,
    canvas,
    figure,
    carMesh,
    START,
    (x, z) => floorAt(x, z),
    (x, z, radius) => {
      if (indoors && radius < ON_FOOT) return keepInside(x, z, radius, indoors.building.points);
      let clear = obstacles ? resolve(x, z, radius, obstacles) : { x, z };
      // the private reservoir's boundary can only be crossed through its open gate
      const was = radius >= ON_FOOT ? lastCarAt : lastWalkerAt;
      if (was && !canCross(was, clear, inReservoir, reservoirGate, RESERVOIR_GATE)) clear = { ...was };
      // no driving into water: the car stops at the bank of a lake, the reservoir or the sea
      if (radius >= ON_FOOT) {
        if (wet(clear.x, clear.z)) clear = { ...lastDry };
        else lastDry = { x: clear.x, z: clear.z };
      }
      // the traffic is solid: you and your car are pushed clear of it
      for (const p of trafficPoses) {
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
  );
  const overlay = createOverlay(manifest.attribution);
  controls.setTell((text) => overlay.say(text));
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
    new THREE.WebGLRenderTarget(1, 1, { type: floatTargets ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: Math.min(4, maxSamples) }),
  );
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  renderer.info.autoReset = false; // count the whole frame, not just the last pass
  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // the graphics' render resolution scales a sensible base (the screen's, capped at 1080p)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_RENDER_WIDTH / w, MAX_RENDER_HEIGHT / h) * gfx.resolution);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();

  const world = await loadWorld(manifest, WORLD_URL, fetchBuf, { x: START.x, z: START.z });
  scene.add(world.group);
  // everything in range of the start, built before the first frame (shadows are set as each piece is built)
  streamChunks(world.chunks, START.x, START.z, gfx.distance, Infinity);
  waterBodies = world.water;
  groundAt = world.groundHeight;
  onDeck = world.onBridge;
  floorAt = (x, z) => (indoors ? floorUnder(indoors.plan, x, z, controls.player().y) : Math.max(world.floorHeight(x, z), SEA_LEVEL));
  // The pubs and bars, where OpenStreetMap has them, under made-up names, with a sign over the door.
  const pubNames = new Map<number, string>();
  const signs: THREE.Sprite[] = [];
  for (const pub of PUBS) {
    const b = world.buildings.find((x) => x.id === pub.building);
    if (!b) continue;
    b.kind = "pub";
    pubNames.set(b.id, pub.name);
    if (!b.door) continue;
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
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(sign), fog: true }));
    sprite.scale.set(3.2, 0.8, 1);
    const out = stepOutside(b); // just outside the door: hang the sign out over the pavement
    const ox = (out.x - b.door[0]) / 1.2;
    const oz = (out.z - b.door[1]) / 1.2;
    sprite.position.set(b.door[0] + ox * 0.6, Math.max(world.groundHeight(b.door[0], b.door[1]), b.base) + 3.0, b.door[1] + oz * 0.6);
    sprite.name = `sign:${pub.name}`;
    scene.add(sprite);
    signs.push(sprite);
  }
  obstacles = buildObstacleIndex(world.solid, manifest.tileSize);

  // The private reservoir: no one else goes on its land; you hold the key to its gate
  const RESERVOIR_WATER = 331141224; // OpenStreetMap way of the reservoir
  const reservoirWater = world.water.find((w) => w.id === RESERVOIR_WATER);
  const publicWays = world.roads.filter((r) => ["primary", "secondary", "tertiary", "unclassified", "residential", "service"].includes(r.kind));
  inReservoir = reservoirWater ? zoneTest(reservoirWater.points, publicWays, 6) : () => false;
  // Llanbedr airfield's airside (runways, taxiways, aprons, and a margin) is no place for walkers or traffic
  const airLines = world.airfield ? [...world.airfield.runways, ...world.airfield.taxiways] : [];
  const nearLine = (p: number[], x: number, z: number, reach: number) => {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1];
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2));
      if (Math.hypot(p[i] + dx * t - x, p[i + 1] + dz * t - z) < reach) return true;
    }
    return false;
  };
  const inAirside = (x: number, z: number) =>
    !!world.airfield && (world.airfield.aprons.some((a) => inPoly(a, x, z)) || airLines.some((l) => nearLine(l.points, x, z, l.width / 2 + 10)));
  const publicRoads = roadsOutside(world.roads, (x, z) => inReservoir(x, z) || inAirside(x, z));
  // the gate (a five-bar farm gate on two posts) and a post-and-wire fence round the private land
  const gateLeaf = new THREE.Group();
  {
    const metal = new THREE.MeshStandardMaterial({ color: 0x6b7378, roughness: 0.5, metalness: 0.6 });
    const ground = (x: number, z: number) => Math.max(world.groundHeight(x, z), SEA_LEVEL);
    const y0 = ground(RESERVOIR_GATE.x, RESERVOIR_GATE.z);
    // the gate hangs in the gap in the boundary wall, lined up with the wall
    const wallDir = { x: 375.1 - 370.6, z: 181.7 - 182.7 }; // the wall's direction either side of the gateway (OSM way 969279611)
    const len = Math.hypot(wallDir.x, wallDir.z);
    const ux = wallDir.x / len, uz = wallDir.z / len;
    const width = GATEWAY_HALF * 2 - 0.2;
    const hinge = new THREE.Group();
    hinge.position.set(RESERVOIR_GATE.x - ux * (width / 2), y0, RESERVOIR_GATE.z - uz * (width / 2));
    hinge.rotation.y = Math.atan2(-uz, ux);
    for (const h of [0.25, 0.5, 0.75, 1.0, 1.25]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, 0.06), metal);
      bar.position.set(width / 2, h, 0);
      gateLeaf.add(bar);
    }
    for (const x of [0.03, width / 2, width - 0.03]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 0.06), metal);
      upright.position.set(x, 0.65, 0);
      gateLeaf.add(upright);
    }
    hinge.add(gateLeaf);
    scene.add(hinge);
    const post = (x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 }));
      m.position.set(x, ground(x, z) + 0.8, z);
      m.castShadow = true;
      scene.add(m);
    };
    post(hinge.position.x, hinge.position.z);
    post(RESERVOIR_GATE.x + ux * (width / 2), RESERVOIR_GATE.z + uz * (width / 2));
  }
  const walkGraph = buildWalkGraph(publicRoads);
  const strayCash = (): CashDrop[] => scatterCash(walkGraph, 160, 777);
  const pedestrians: Actor[] = spawnPedestrians(walkGraph, PEDESTRIANS, 2026).map((p) => ({ ...p, health: 100 }));
  const figures = createCrowd(pedestrians.length + MAX_POLICE);
  // Money, and the dealers among the crowd.
  const wallet = { cash: STARTING_CASH };
  const cashDrops: CashDrop[] = []; // money lying about, and what people drop when knocked out
  let dropSeed = 1;
  const dealers = chooseDealers(pedestrians.length, 31);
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
  const DEALER_REACH = 1.8;
  const nearestDealer = (x: number, z: number) => {
    let best: number | undefined;
    let bestD = DEALER_REACH;
    for (const i of dealers) {
      const p = pedestrians[i];
      if (!p || p.down) continue;
      const at = pedestrianPose(p, walkGraph);
      const d = Math.hypot(at.x - x, at.z - z);
      if (d <= bestD) {
        best = i;
        bestD = d;
      }
    }
    return best;
  };
  scene.add(figures.group);
  figures.group.traverse((o) => (o.castShadow = true));
  crowd = { pedestrians, graph: walkGraph };
  cashDrops.push(...strayCash());
  // anything that puts you somewhere new (waking up after dying, a blackout, a teleport) first takes you
  // out of whatever you were in: a building, a train, off a bicycle, out of the aircraft, a conversation
  let leaveEverything: () => void = () => {};
  /** A street within a mile or so of you, chosen at random (where you come round): the coast is long. */
  const nearbyStreet = () => {
    const me = controls.player();
    const near = walkGraph.streets.filter((s) => Math.hypot(walkGraph.x(s) - me.x, walkGraph.z(s) - me.z) < 1500);
    const pool = near.length ? near : walkGraph.streets;
    const n = pool[Math.floor(Math.random() * pool.length)];
    const x = walkGraph.x(n);
    const z = walkGraph.z(n);
    return { x, z, name: districtAt(places, x, z, Math.max(world.groundHeight(x, z), SEA_LEVEL)) };
  };
  // Going down, you come round at the nearest hospital or health centre (Ysbyty Alltwen in Tremadog, the
  // health centre on Ffordd Morfa in Harlech): on the path nearest the middle of its grounds
  let hospitalList: { name: string; x: number; z: number }[] | undefined; // worked out when first wanted (places load later)
  const hospitals = () => (hospitalList ??= places.areas
    .filter((a) => a.kind === "hospital" || a.kind === "health_centre")
    .map((a) => {
      let x = 0, z = 0;
      const n = a.points.length / 2;
      for (let i = 0; i < n; i++) {
        x += a.points[i * 2];
        z += a.points[i * 2 + 1];
      }
      x /= n;
      z /= n;
      // the nearest point people walk to, so you're not put inside a ward
      let best = -1, bestD = 300;
      for (let k = 0; k < walkGraph.count; k++) {
        const d = Math.hypot(walkGraph.x(k) - x, walkGraph.z(k) - z);
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
      return best >= 0 ? { name: a.name, x: walkGraph.x(best), z: walkGraph.z(best) } : { name: a.name, x, z };
    }));
  const hospitalWake = () => {
    const list = hospitals();
    if (!list.length) return undefined;
    const me = controls.player();
    return list.reduce((a, b) => (Math.hypot(a.x - me.x, a.z - me.z) <= Math.hypot(b.x - me.x, b.z - me.z) ? a : b));
  };
  const wastedScreen = createWastedScreen();
  const combat = createCombat({
    scene,
    camera,
    actors: pedestrians,
    graph: walkGraph,
    crowd: figures,
    groundHeight: (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL),
    obstacles: () => obstacles,
    controls: { ...controls, respawn: (x: number, z: number) => (leaveEverything(), controls.respawn(x, z)) },
    respawnAt: () => hospitalWake() ?? nearbyStreet(),
    message: (text) => overlay.say(text),
    wasted: (cause, comeRound) => {
      leaveEverything();
      wastedScreen.show(wastedWord(Math.random(), lang()), t(cause), comeRound);
    },
    onKnockOut: (x, z) => dropCash(cashDrops, x, z, dropSeed++),
  });
  // Doors: E within reach of one goes in, and E at it from inside comes out.
  controls.setUse(() => {
    if (controls.mode() === "pilot") {
      // climbing out: once it's stopped on the ground; in the air, bailing out under a parachute
      if (ownPlane.grounded && ownPlane.speed < 3) {
        controls.setPiloting(besideOwnPlane());
        overlay.say("You climb out.");
      } else if (!ownPlane.grounded) {
        const side = besideOwnPlane();
        unpiloted.add(ownPlane); // it flies on without you, for a while
        controls.bailOut(side.x + (side.x - ownPlane.x), ownPlane.y - 2, side.z + (side.z - ownPlane.z));
        overlay.say("You bail out! The parachute opens. (WASD to steer.)");
      } else overlay.say("Stop it first.");
      return true;
    }
    if (cycling && controls.mode() === "drive") {
      getOffBike();
      return true;
    }
    if (controls.mode() !== "walk") return false;
    if (indoors) {
      // indoors, E is only ever the door
      const me = controls.player();
      if (me.y > indoors.plan.floor0 + 1 || !doorNear(me.x, me.z, [indoors.building])) return true;
      const out = stepOutside(indoors.building);
      leaveIndoors();
      controls.respawn(out.x, out.z);
      return true;
    }
    {
      const b = nearestBike();
      if (b) {
        const car = controls.car();
        cycling = { carAt: car ? { x: car.x, z: car.z, heading: car.heading, damage: car.damage } : { x: b.x, z: b.z, heading: b.heading, damage: 0 } };
        b.mesh.visible = false;
        controls.parkCarAt(b.x, b.z, b.heading);
        const bike = controls.car();
        if (bike) {
          bike.tune = BIKE_POWER;
          bike.topSpeed = BIKE_TOP;
        }
        controls.enterCar();
        showBikeBody(true);
        overlay.say("On your bike. E to get off.");
        return true;
      }
    }
    // a car in the traffic, close by: haul the driver out and take it (unless your own car is nearer)
    {
      const me = controls.player();
      const own = controls.car();
      const ownD = own ? Math.hypot(own.x - me.x, own.z - me.z) : Infinity;
      let best = -1;
      let bestD = STEAL_REACH;
      trafficPoses.forEach((p, k) => {
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        if (d < bestD && d < ownD) {
          bestD = d;
          best = k;
        }
      });
      if (best >= 0) {
        const pose = trafficPoses[best];
        nextCar = { kind: traffic[best].kind ?? "hatchback", colour: traffic[best].colour };
        // your own car, if it's a write-off, is still that (taking someone else's doesn't mend it)
        if ((controls.car()?.damage ?? 0) >= 100) ownCarWrecked = true;
        traffic.splice(best, 1);
        trafficPoses.splice(best, 1);
        controls.parkCarAt(pose.x, pose.z, pose.heading);
        controls.enterCar();
        combat.report(CRIME.carTheft, pose.x, pose.z);
        overlay.say("You haul the driver out and take the car.");
        return true;
      }
    }
    if (nearOwnPlane()) {
      ownPlane = planeInReach()!.craft;
      controls.setPiloting();
      overlay.say("W/S throttle · ↑/↓ pitch · A/D roll and steer · Z/X rudder · E climbs out (bails out in the air)");
      return true;
    }
    const me = controls.player();
    if (Math.hypot(me.x - RESERVOIR_GATE.x, me.z - RESERVOIR_GATE.z) < 3.5) {
      overlay.say(operateGate(reservoirGate));
      gateLeftWarned = false;
      return true;
    }
    const k = boardableTrain();
    if (k !== undefined && k >= 0) {
      const t = trains[k].t;
      const to = nextStation({ ...t, along: t.along + t.dir * 2 });
      if (wallet.cash >= 3.5) {
        wallet.cash = Math.round((wallet.cash - 3.5) * 100) / 100;
        overlay.say(`You buy a ticket (£3.50) and get on. Next stop: ${to?.name ?? "the end of the line"}.`);
      } else overlay.say(`You get on without a ticket. Next stop: ${to?.name ?? "the end of the line"}.`);
      riding = { train: k, from: t.at ?? "" };
      figure.visible = false;
      return true;
    }
    const dealerAt = nearestDealer(me.x, me.z);
    if (dealerAt !== undefined) {
      const offer = dealerOffer(dealerAt);
      const book = dealerBooks.get(dealerAt) ?? {};
      dealerBooks.set(dealerAt, book);
      const d = deal(wallet, habit, offer, performance.now() / 1000, book);
      const name = substance(offer).name;
      if (d.kind === "free") overlay.say(`The dealer slips you some ${name.toLowerCase()}. "First one's on me."`);
      else if (d.kind === "bought") overlay.say(`You buy ${name.toLowerCase()} for £${d.price}.`);
      else if (d.kind === "short") overlay.say(`${name} is £${d.price}. You have £${wallet.cash}.`);
      else overlay.say(`"Come back when you've got some cash."`);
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
    const room = buildInterior(b, world.groundHeight, { lights: false });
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
    const plan = room.userData.plan as Plan;
    indoors = { building: b, room, plan, people: [] };
    const name = pubNames.get(b.id);
    if (name) {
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
      indoors.pub = { name, ...planVisit(Math.random), since: performance.now() / 1000, dropped: false, crowd, bar: spots.bar };
      // the barman works; everyone else is a regular with a story or two
      indoors.people = crowd.map((f, i) => ({ figure: f, speaker: i === 0 && spots.bar ? "worker" : "regular", seed: b.id + i * 13 }));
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
        indoors!.people.push({ figure: f, speaker: speaker!, seed: b.id + i * 13 });
      });
    }
    controls.setIndoors(b.points);
    const at = stepInside(b);
    controls.respawn(at.x, at.z);
    overlay.say(
      name
        ? `${name}. Go to the bar and press C to order. E at the door to leave.`
        : `Inside: ${(b.kind ?? "building").replace(/_/g, " ")}${plan.storeys > 1 ? `, ${plan.storeys} floors; the stairs are along a side wall` : ""}. E at the door to leave.`,
    );
    return true;
  });

  // Substances: packets lying about, picked up by walking over them; T chooses, G takes.
  const habit = newHabit();
  const pickups = scatterPickups(walkGraph, 450, 99).concat(scatterIndoors(world.buildings, (b) => floorLevel(b as Building, world.groundHeight), 0.33, 4321));
  const PACKET_COLOURS: Record<SubstanceId, number> = {
    cannabis: 0x4e8a3a, cocaine: 0xf4f4f4, speed: 0xe8d6a0, mdma: 0xd070c8,
    ketamine: 0xb8d8f0, heroin: 0x7a5a3a, lsd: 0xf0e040, mushrooms: 0xa07850,
  };
  const packets = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.22, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ emissive: 0x222222, roughness: 0.6 }),
    pickups.length,
  );
  packets.name = "packets";
  pickups.forEach((p, i) => packets.setColorAt(i, new THREE.Color(PACKET_COLOURS[p.id])));
  scene.add(packets);
  let chosen = 0;

  // Cash lying where people fell.
  const notes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.3, 0.03, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x5ea55a, emissive: 0x1a3a18, roughness: 0.7 }),
    256,
  );
  notes.name = "cash";
  notes.count = 0;
  scene.add(notes);

  // Aircraft out of Llanbedr (light aircraft mostly, now and then an airliner): six about at a time,
  // a take-off every half minute or so.
  const FLIGHTS = 6;
  const flights: { plane: Plane; mesh: THREE.Group; waitUntil: number }[] = [];
  /** The flight's mesh, rebuilt when the next flight is a different kind. */
  const flightMesh = (f: { plane: Plane; mesh?: THREE.Group }) => {
    if (f.mesh?.userData.kind === f.plane.kind) return f.mesh;
    if (f.mesh) {
      scene.remove(f.mesh);
      f.mesh.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    const mesh = buildPlaneMesh(f.plane.kind);
    mesh.userData.kind = f.plane.kind;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  };
  for (let k = 0; k < FLIGHTS; k++) {
    const plane = newFlight(k, Math.random);
    flights.push({ plane, mesh: flightMesh({ plane }), waitUntil: performance.now() / 1000 + k * 25 });
  }
  // Your own aircraft, parked on the apron at Llanbedr: E to climb in, fly it, land it, E to climb out
  // Llanbedr airfield as mapped: the planes roll from the end of its longest runway, park on its main
  // apron and outside its hangars
  const field = world.airfield;
  const lineLength = (p: number[]) => {
    let l = 0;
    for (let i = 0; i + 3 < p.length; i += 2) l += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
    return l;
  };
  const polyArea = (p: number[]) => {
    let a = 0;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += (p[j] + p[i]) * (p[j + 1] - p[i + 1]);
    return Math.abs(a / 2);
  };
  const centroidOf = (p: number[]) => {
    let x = 0, z = 0;
    for (let i = 0; i < p.length; i += 2) {
      x += p[i] / (p.length / 2);
      z += p[i + 1] / (p.length / 2);
    }
    return { x, z };
  };
  if (field?.runways.length) {
    const main = field.runways.reduce((a, b) => (lineLength(a.points) >= lineLength(b.points) ? a : b)).points;
    const end = main.length - 2;
    Object.assign(AIRFIELD, { x: main[0], z: main[1], heading: Math.atan2(-(main[end] - main[0]), -(main[end + 1] - main[1])) });
  }
  const mainApron = field?.aprons.length ? field.aprons.reduce((a, b) => (polyArea(a) >= polyArea(b) ? a : b)) : undefined;
  const APRON = mainApron ? centroidOf(mainApron) : { x: AIRFIELD.x + Math.cos(AIRFIELD.heading) * 45, z: AIRFIELD.z - Math.sin(AIRFIELD.heading) * 45 };
  const airGround = (x: number, z: number) => Math.max(world.groundHeight(x, z), SEA_LEVEL);
  // where aircraft are parked: a row on the main apron, and one outside each hangar's doors
  const parkingSlots: { x: number; z: number; heading: number; kind: AircraftKind }[] = [];
  {
    const faceRunway = (x: number, z: number) => Math.atan2(-(AIRFIELD.x - x), -(AIRFIELD.z - z));
    if (mainApron) {
      // the biggest first, wherever its wings clear the apron's edges and the others already placed:
      // a wide-body, a twin-jet, then light aircraft
      const c = centroidOf(mainApron);
      const want: AircraftKind[] = ["trijet", "twinjet", "light", "light", "light"];
      const placed: { x: number; z: number; r: number }[] = [];
      for (const kind of want) {
        const r = AIRCRAFT[kind].span / 2 + 2;
        let best: { x: number; z: number; d: number } | undefined;
        for (let dx = -80; dx <= 80; dx += 4)
          for (let dz = -60; dz <= 60; dz += 4) {
            const x = c.x + dx, z = c.z + dz;
            const fits = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]].every(([ox, oz]) => inPoly(mainApron, x + ox, z + oz));
            if (!fits || placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r)) continue;
            const d = Math.hypot(dx, dz) + (kind === "light" ? 0 : -Math.abs(dx)); // big ones to the ends, small in the middle
            if (!best || d < best.d) best = { x, z, d };
          }
        if (!best) continue;
        placed.push({ x: best.x, z: best.z, r });
        parkingSlots.push({ x: best.x, z: best.z, heading: faceRunway(best.x, best.z), kind });
      }
    }
    for (const h of field?.hangars ?? []) {
      const hc = centroidOf(h);
      const dx = APRON.x - hc.x, dz = APRON.z - hc.z, l = Math.hypot(dx, dz) || 1;
      const out = Math.sqrt(polyArea(h)) / 2 + 14; // just outside its doors, towards the apron
      const x = hc.x + (dx / l) * out, z = hc.z + (dz / l) * out;
      parkingSlots.push({ x, z, heading: Math.atan2(dx / l, dz / l) + Math.PI, kind: "light" }); // nose out of the hangar
    }
    if (!parkingSlots.length) parkingSlots.push({ x: APRON.x, z: APRON.z, heading: AIRFIELD.heading, kind: "light" });
  }
  // The airfield's aircraft: one at every spot to begin with; as they're taken, more are wheeled out to
  // the spots left empty; the ones you leave stay where you left them (a dozen at most).
  type Parked = { craft: Aircraft; mesh: THREE.Group; wreckedAt?: number };
  const fleet: Parked[] = [];
  const FLEET_MAX = 12;
  const KEEP_READY = 4; // aircraft standing ready at the field, at least
  const RESTOCK_EVERY = 20; // seconds between wheeling out another, while there are too few
  let lastRestock = -Infinity;
  const wheelOut = (spot: { x: number; z: number; heading: number; kind?: AircraftKind } = parkingSlots[0]) => {
    const kind = spot.kind ?? "light";
    const mesh = buildPlaneMesh(kind);
    scene.add(mesh);
    const entry: Parked = { craft: newAircraft(spot.x, 0, spot.z, airGround, spot.heading, kind), mesh };
    fleet.push(entry);
    return entry;
  };
  for (const spot of parkingSlots) wheelOut(spot);
  let ownPlane: Aircraft = fleet[0].craft; // the one you're in, or last climbed into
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
    const by = parkingSlots.slice(-2);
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
    parkingSlots.slice(0, 4).forEach((sp, i) => {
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
  const canopy = (() => {
    const g = new THREE.Group();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4),
      new THREE.MeshStandardMaterial({ color: 0xe8662a, roughness: 0.7, side: THREE.DoubleSide }),
    );
    dome.position.y = 4.2;
    dome.scale.y = 0.55;
    const stripe = new THREE.Mesh(new THREE.SphereGeometry(3.22, 16, 2, 0, Math.PI * 2, Math.PI / 6, Math.PI / 12), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    stripe.position.y = 4.2;
    stripe.scale.y = 0.55;
    const lineMat = new THREE.LineBasicMaterial({ color: 0x333333 });
    const pts: number[] = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      pts.push(0, 1.4, 0, Math.cos(a) * 2.6, 4.2 + 0.3, Math.sin(a) * 2.6);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts), 3));
    g.add(dome, stripe, new THREE.LineSegments(lg, lineMat));
    g.visible = false;
    figure.add(g);
    return g;
  })();
  const besideOwnPlane = () => {
    const out = ownPlane.kind === "light" ? 4 : AIRCRAFT[ownPlane.kind].length * 0.08 + 4; // clear of the fuselage (ahead of the wing)
    const fwd = ownPlane.kind === "light" ? 0 : AIRCRAFT[ownPlane.kind].length * 0.3;
    return {
      x: ownPlane.x + Math.cos(ownPlane.heading) * out - Math.sin(ownPlane.heading) * fwd,
      z: ownPlane.z - Math.sin(ownPlane.heading) * out - Math.cos(ownPlane.heading) * fwd,
    };
  };
  /** A grounded, sound aircraft within reach on foot, if any. */
  const planeInReach = () => {
    if (controls.mode() !== "walk") return undefined;
    const me = controls.player();
    let best: Parked | undefined;
    let bestD = Infinity;
    for (const f of fleet) {
      const a = f.craft;
      const type = AIRCRAFT[a.kind];
      if (a.wrecked || !a.grounded || Math.abs(me.y - (a.y - type.gear)) > 3) continue;
      const d = Math.hypot(me.x - a.x, me.z - a.z);
      if (d < Math.max(7, type.length * 0.45) && d < bestD) {
        bestD = d;
        best = f;
      }
    }
    return best;
  };
  const nearOwnPlane = () => planeInReach() !== undefined;
  // Bicycles about the towns: E to ride one (it goes where you leave it); your car waits where it was
  const bikes = placeBikes(publicRoads, 90, 11).map((b) => {
    const mesh = buildBikeMesh([0x2a6fb0, 0xb02a2a, 0x2a8a3a, 0x222222, 0xd8b020][Math.floor(Math.abs(b.x * 7 + b.z)) % 5]);
    mesh.position.set(b.x, airGround(b.x, b.z), b.z);
    mesh.rotation.set(0, b.heading, 0.25); // leaning on its stand
    scene.add(mesh);
    return { ...b, mesh };
  });
  const riderBike = buildBikeMesh(0x2a6fb0);
  const BIKE_SEAT = { y: 0.29, z: 0.27 }; // the seated figure's place on the bike: its hips on the saddle (bikeMesh.ts)
  riderBike.visible = false;
  carMesh.add(riderBike);
  let cycling: { carAt: { x: number; z: number; heading: number; damage: number } } | undefined;
  const BIKE_POWER = 0.5; // of the car's pull (2.6 m/s²): gets going uphill and on grass; the top speed holds it back
  const BIKE_TOP = 10; // m/s, about 22 mph: a bicycle's legs
  const nearestBike = () => {
    if (controls.mode() !== "walk") return undefined;
    const me = controls.player();
    let best: (typeof bikes)[number] | undefined;
    let bestD = 2.5;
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
    for (const c of carMesh.children) c.visible = c === riderBike ? on : !on;
  };
  /** Off the bike: it stays where it is; your car goes back where you left it. */
  const getOffBike = () => {
    if (!cycling) return;
    const bike = controls.car();
    const { carAt } = cycling;
    cycling = undefined;
    if (bike) {
      const spot = bikes.find((b) => !b.mesh.visible) ?? bikes[0];
      Object.assign(spot, { x: bike.x, z: bike.z, heading: bike.heading });
      spot.mesh.position.set(bike.x, airGround(bike.x, bike.z), bike.z);
      spot.mesh.rotation.set(0, bike.heading, 0.25);
      spot.mesh.visible = true;
    }
    controls.parkCarAt(carAt.x, carAt.z, carAt.heading);
    const car = controls.car();
    if (car) {
      car.damage = carAt.damage;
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
  const blasts: { mesh: THREE.Mesh; light: THREE.PointLight; born: number }[] = [];
  const explode = (x: number, y: number, z: number, at: number) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9 }),
    );
    mesh.position.set(x, y + 1, z);
    const light = blastLights[nextBlastLight++ % blastLights.length];
    light.position.copy(mesh.position);
    light.color.setHex(0xffa040);
    light.distance = 80;
    light.intensity = 60;
    scene.add(mesh);
    blasts.push({ mesh, light, born: at });
  };

  // The mini-map, toggled with M.
  const txs = manifest.tiles.map((t) => t.tx);
  const tzs = manifest.tiles.map((t) => t.tz);
  const minimap = createMinimap({
    extent: {
      x0: Math.min(...txs) * manifest.tileSize,
      z0: Math.min(...tzs) * manifest.tileSize,
      x1: (Math.max(...txs) + 1) * manifest.tileSize,
      z1: (Math.max(...tzs) + 1) * manifest.tileSize,
    },
    roads: world.roads,
    buildings: world.buildings,
    water: [],
    key: [
      ...SUBSTANCES.map((sub) => ({ colour: `#${PACKET_COLOURS[sub.id].toString(16).padStart(6, "0")}`, shape: "dot" as const, text: `${sub.name} (packet)` })),
      { colour: "#7ee07a", shape: "square" as const, text: "Cash dropped" },
      { colour: "#c8ff3c", shape: "diamond" as const, text: "Dealer" },
      { colour: "#1c3fb0", shape: "pig" as const, text: "Police officer" },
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
      { line: "#b9ad8a", width: 2, text: "Footpath or track" },
      { area: "#8a857c", text: "Building" },
      { area: "#3d6a8a", text: "Water" },
    ],
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyM" && !e.repeat) minimap.toggleBig();
    if (e.code === "KeyN" && !e.repeat) minimap.toggle();
    if (e.code === "KeyR" && !e.repeat && controls.mode() === "walk") combat.reload();
    if (minimap.bigOpen() && (e.code === "Equal" || e.code === "NumpadAdd")) minimap.zoomBig(1);
    if (minimap.bigOpen() && (e.code === "Minus" || e.code === "NumpadSubtract")) minimap.zoomBig(-1);
  });

  // Time of day and weather: two real seconds to a game minute.
  // Things outside people's front doors, from the everyday to the bizarre; none left in the road.
  {
    const roads = buildRoadIndex(world.roads, manifest.tileSize);
    const placed = placeClutter(world.buildings, 2026).filter((p) => {
      if (onRoad(p.x, p.z, roads)) return false;
      const free = obstacles ? resolve(p.x, p.z, 0.4, obstacles) : p; // not inside a wall or a neighbour's house
      return Math.hypot(free.x - p.x, free.z - p.z) < 0.05;
    });
    const clutterMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    for (const kind of CLUTTER) {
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
    }
  }

  // The railway: the Cambrian Line from OpenStreetMap, its stations, and two trains running it.
  let rail: Railway | undefined;
  // trains and rail replacement coaches, sent out by the timetable (a slot is reused once its run is done)
  const trains: { t: Train; cars: THREE.Group[]; done?: boolean; service?: string }[] = [];
  const coaches: { mesh: THREE.Group; path: { x: number; z: number }[]; leg: number; at: number; wait: number; stops: number[]; service: string; done?: boolean }[] = [];
  const sent = new Set<string>(); // services already under way today
  const boards: { name: string; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; shown: string }[] = [];
  const COACH_SPEED = 12; // m/s
  // Bus stops: at every station (where the replacement coach calls) and on the main road through each town
  // and village, a pole and a sign, with someone waiting who may have a word
  type BusStop = { x: number; z: number; name: string; station?: string; waiting: ReturnType<typeof buildHumanFigure>[]; spokeHour: number };
  const busStops: BusStop[] = [];
  const ENCOUNTERS: { say: string; cash?: number; sanity?: number }[] = [
    { say: "Bus is forty minutes late. Again. I could've walked to Porthmadog by now." },
    { say: "Want half my pasty? I can't finish it.", sanity: 4 },
    { say: "Got fifty pee for the bus? I'm short.", cash: -1 },
    { say: "Rail replacement bus, is it? I'll believe it when I see it." },
    { say: "Found this on the seat. Not mine. Have it.", cash: 5 },
    { say: "My nain waited here in 1974. Same bus, I reckon." },
    { say: "You look like you need a lift. My cousin's got a van. Don't ask what's in the back." },
    { say: "Sheep got on the bus last week. Driver let it ride to Talsarnau." },
  ];
  let stopsBuilt = false;
  const buildStops = () => {
    if (stopsBuilt || !rail || !places.places.length) return;
    stopsBuilt = true;
    const wanted: { x: number; z: number; name: string; station?: string }[] = [
      ...rail.stations.map((st) => ({ x: st.x, z: st.z, name: st.name, station: st.name })),
      ...places.places.filter((p) => p.kind === "town" || p.kind === "village").map((p) => ({ x: p.x, z: p.z, name: p.name })),
    ];
    // the nearest point on a plain stretch of road (not a junction, where the kerb runs into the side road)
    const plainNear = (x: number, z: number) => {
      let best: number | undefined;
      let bestD = Infinity;
      for (const n of driveNodes) {
        if (driveGraph.neighbours(n).length !== 2) continue;
        const d = (driveGraph.x(n) - x) ** 2 + (driveGraph.z(n) - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      return best ?? nearestNode(driveGraph, x, z);
    };
    // every stop's pole and flag merged into one mesh each (one draw each, not two per stop)
    const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6), flagGeo = new THREE.BoxGeometry(0.06, 0.45, 0.6);
    const poles: THREE.BufferGeometry[] = [], flags: THREE.BufferGeometry[] = [];
    for (const w of wanted) {
      const n = plainNear(w.x, w.z);
      if (n === undefined) continue;
      const rx = driveGraph.x(n), rz = driveGraph.z(n);
      if (Math.hypot(rx - w.x, rz - w.z) > 400) continue; // no road anywhere near
      if (busStops.some((b) => Math.hypot(b.x - rx, b.z - rz) < 150)) continue;
      // by the kerb: off the road to one side, however the road runs
      const nb = driveGraph.neighbours(n)[0];
      const ex = nb !== undefined ? driveGraph.x(nb) - rx : 1, ez = nb !== undefined ? driveGraph.z(nb) - rz : 0;
      const el = Math.hypot(ex, ez) || 1;
      const out = (nb !== undefined ? driveGraph.edge(n, nb).width : 5) / 2 + 1.5;
      const x = rx - (ez / el) * out, z = rz + (ex / el) * out;
      const y = Math.max(world.groundHeight(x, z), SEA_LEVEL);
      poles.push(poleGeo.clone().translate(x, y + 1.35, z));
      flags.push(flagGeo.clone().translate(x, y + 2.5, z + 0.3));
      const waiting: ReturnType<typeof buildHumanFigure>[] = [];
      for (let k = 0; k < 1 + (Math.abs(Math.round(x + z)) % 2); k++) {
        const f = buildHumanFigure(Math.round(x * 3 + z) + k);
        f.group.position.set(x + 0.8 + k * 0.7, y, z - 0.6);
        f.group.rotation.y = Math.PI / 2;
        scene.add(f.group);
        waiting.push(f);
      }
      busStops.push({ x, z, name: w.name, station: w.station, waiting, spokeHour: -1 });
    }
    if (poles.length) {
      const pole = new THREE.Mesh(mergeGeometries(poles)!, new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: 0.6 }));
      const flag = new THREE.Mesh(mergeGeometries(flags)!, new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5 }));
      pole.name = "bus stop poles";
      flag.name = "bus stop flags";
      scene.add(pole, flag);
    }
  };
  const nearestStop = (x: number, z: number, within: number) => busStops.find((b) => Math.hypot(b.x - x, b.z - z) < within);
  const buildCoach = () => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 3.0, 11.5), new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 }));
    body.position.y = 1.9;
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.5, 11.52), new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.5 }));
    band.position.y = 1.2;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.9, 10.5), new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.1, metalness: 0.3 }));
    glass.position.y = 2.6;
    g.add(body, band, glass);
    g.traverse((o) => (o.castShadow = true));
    scene.add(g);
    return g;
  };
  let riding: { train: number; from: string } | undefined;
  const CAR_LENGTH = 23; // metres: a two-car diesel unit
  const buildTrainCar = (front: boolean) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.0, CAR_LENGTH - 0.6), new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.4, metalness: 0.3 }));
    body.position.y = 2.0;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.35, CAR_LENGTH - 0.6), new THREE.MeshStandardMaterial({ color: 0xb8202a, roughness: 0.5 }));
    stripe.position.y = 1.0;
    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.8, CAR_LENGTH - 3), new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.1, metalness: 0.5, emissive: 0x000000 }));
    windows.position.y = 2.5;
    windows.name = "trainWindows";
    const under = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, CAR_LENGTH - 4), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }));
    under.position.y = 0.55;
    g.add(body, stripe, windows, under);
    if (front) {
      const nose = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.6, 0.6), new THREE.MeshStandardMaterial({ color: 0xf2c21a, roughness: 0.5 })); // the yellow warning front
      nose.position.set(0, 1.6, -(CAR_LENGTH / 2 - 0.2));
      g.add(nose);
    }
    g.traverse((o) => (o.castShadow = true));
    scene.add(g);
    return g;
  };
  fetch(`${WORLD_URL}railway.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`railway.json: ${r.status}`))))
    .then((j) => {
      // only the stations in the built world (the line runs on south, to Dyffryn and beyond, off the map)
      const built = new Set(manifest.tiles.map((t) => `${t.tx}_${t.tz}`));
      const r = trimRailway(parseRailway(j), (x, z) => built.has(`${Math.floor(x / manifest.tileSize)}_${Math.floor(z / manifest.tileSize)}`));
      rail = r;
      // the line has its own heights: the terrain and its own bridges, never a road bridge over it
      const ground = (x: number, z: number) => Math.max(world.railHeight(x, z), SEA_LEVEL);
      // the line's bridges (Pont Briwet): the ground follows their decks, so the track and trains cross them
      const bridgesOfLine = (j as { bridges?: number[][] }).bridges ?? [];
      if (bridgesOfLine.length) world.addBridges(bridgesOfLine.map((points) => ({ points, width: 6 })), "rail");
      // the track: ballast, sleepers and two rails, sampled every few metres along the line
      const STEP = 3;
      const ballast: number[] = [];
      const rails: number[] = [];
      const strip = (out: number[], a: { x: number; z: number; heading: number }, b: { x: number; z: number; heading: number }, off: number, half: number, lift: number) => {
        const corner = (p: { x: number; z: number; heading: number }, side: number) => {
          const rx = Math.cos(p.heading);
          const rz = -Math.sin(p.heading);
          const x = p.x + rx * (off + side * half);
          const z = p.z + rz * (off + side * half);
          return [x, ground(p.x, p.z) + lift, z];
        };
        const [a0, a1, b0, b1] = [corner(a, -1), corner(a, 1), corner(b, -1), corner(b, 1)];
        out.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1);
      };
      for (let s = 0; s + STEP <= r.length; s += STEP) {
        const a = trackAt(r, s);
        const b = trackAt(r, s + STEP);
        strip(ballast, a, b, 0, 1.6, 0.12);
        strip(rails, a, b, -0.72, 0.04, 0.32);
        strip(rails, a, b, 0.72, 0.04, 0.32);
      }
      const mesh = (pos: number[], colour: number, rough: number, metal = 0) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal, side: THREE.DoubleSide }));
        m.receiveShadow = true;
        m.name = "railway";
        scene.add(m);
      };
      mesh(ballast, 0x6f6a62, 1);
      mesh(rails, 0x8c8f93, 0.3, 0.8);
      const sleeperCount = Math.floor(r.length / 0.7);
      const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.14, 0.26), new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.9 }), sleeperCount);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const one = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < sleeperCount; i++) {
        const p = trackAt(r, i * 0.7);
        q.setFromAxisAngle(up, p.heading);
        sleepers.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, ground(p.x, p.z) + 0.2, p.z), q, one));
      }
      sleepers.receiveShadow = true;
      scene.add(sleepers);
      // platforms and stations: a raised slab, a shelter and the name on a sign
      // (every platform slab merged into one mesh: one draw, not one per slab)
      const slab = new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.9 });
      const slabs: THREE.BufferGeometry[] = [];
      for (const pl of r.platforms) {
        for (let i = 0; i + 3 < pl.length; i += 2) {
          const ax = pl[i], az = pl[i + 1], bx = pl[i + 2], bz = pl[i + 3];
          const len = Math.hypot(bx - ax, bz - az);
          if (len < 0.5) continue;
          slabs.push(
            new THREE.BoxGeometry(2.4, 0.9, len + 1.2)
              .rotateY(Math.atan2(-(bx - ax), -(bz - az)))
              .translate((ax + bx) / 2, ground((ax + bx) / 2, (az + bz) / 2) + 0.45, (az + bz) / 2),
          );
        }
      }
      if (slabs.length) {
        const m = new THREE.Mesh(mergeGeometries(slabs)!, slab);
        m.name = "platforms";
        m.receiveShadow = true;
        scene.add(m);
      }
      for (const st of r.stations) {
        const p = trackAt(r, st.along);
        const rx = Math.cos(p.heading);
        const rz = -Math.sin(p.heading);
        const side = Math.sign((st.x - p.x) * rx + (st.z - p.z) * rz) || 1;
        const sx = p.x + rx * side * 5.5;
        const sz = p.z + rz * side * 5.5;
        const shelter = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 1.4), new THREE.MeshStandardMaterial({ color: 0x2f4a3a, roughness: 0.6, transparent: true, opacity: 0.85 }));
        shelter.position.set(sx, ground(sx, sz) + 1.2, sz);
        shelter.rotation.y = p.heading;
        shelter.castShadow = true;
        scene.add(shelter);
        shelterSolids.push(postSolid(sx, sz, 1.5));
        const c = document.createElement("canvas");
        c.width = 512;
        c.height = 128;
        const g = c.getContext("2d")!;
        g.fillStyle = "#f4f4f4";
        g.fillRect(0, 0, 512, 128);
        g.fillStyle = "#b8202a";
        g.fillRect(0, 96, 512, 32);
        g.fillStyle = "#1a1a1a";
        g.font = "bold 64px Helvetica, Arial, sans-serif";
        g.textAlign = "center";
        g.fillText(st.name, 256, 72);
        const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
        sign.scale.set(4, 1, 1);
        sign.position.set(sx + rx * side * 1.5, ground(sx, sz) + 3.4, sz + rz * side * 1.5);
        scene.add(sign);
      }
      // departure boards under each station's sign, kept up to date from the timetable
      for (const st of r.stations) {
        const c = document.createElement("canvas");
        c.width = 512;
        c.height = 256;
        const tex = new THREE.CanvasTexture(c);
        const board = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }));
        board.scale.set(4, 2, 1);
        // on the platform, beside the track (not on the line itself, where you'd stand in it)
        const tp = trackAt(r, st.along);
        const bx = st.x + Math.cos(tp.heading) * 5, bz = st.z - Math.sin(tp.heading) * 5;
        board.position.set(bx, ground(bx, bz) + 2.0, bz);
        scene.add(board);
        boards.push({ name: st.name, canvas: c, tex, shown: "" });
      }
      solidRebuild?.();
      minimap.addLine(r.points, "#2a2a2a", 3);
      minimap.addLine(r.points, "#e8e8e8", 1.5, [6, 6]);
    })
    .catch((e) => console.warn(e));
  const trainPose = (k: number, car: number) => {
    const t = trains[k].t;
    // the front car leads in the direction of travel
    const along = t.along + t.dir * (car === 0 ? CAR_LENGTH / 2 : -CAR_LENGTH / 2);
    const p = trackAt(rail!, along);
    return { ...p, heading: t.dir === 1 ? p.heading : p.heading + Math.PI };
  };
  const nextStation = (t: Train) => {
    if (!rail) return undefined;
    const ahead = rail.stations.filter((s) => (s.along - t.along) * t.dir > 1);
    return t.dir === 1 ? ahead[0] : ahead[ahead.length - 1];
  };
  const boardableTrain = () => {
    if (!rail || riding || controls.mode() !== "walk") return undefined;
    const me = controls.player();
    // a train stood at a station, with you within a few metres of either car
    return trains.findIndex(({ t }, k) => t.waiting > 0 && !!t.at && [0, 1].some((c) => {
      const p = trainPose(k, c);
      return Math.hypot(p.x - me.x, p.z - me.z) < 9;
    }));
  };

  // Rooms you can see into: the furnished interiors of the buildings nearest you, built a few at a time.
  const glimpses = new Map<number, THREE.Group>();
  const GLIMPSE_RANGE = 40; // metres: past this the glass has gone dark (see GLASS_CLEAR, GLASS_OPAQUE)
  const GLIMPSE_MAX = () => gfx.rooms; // the graphics setting: how many nearby buildings show their rooms
  let glimpseCheck = 0;
  const updateGlimpses = (now: number) => {
    if (now - glimpseCheck < 400) return;
    glimpseCheck = now;
    const me = controls.player();
    const near = world.buildings
      .filter((b) => Math.hypot(b.points[0] - me.x, b.points[1] - me.z) < GLIMPSE_RANGE && b.id !== indoors?.building.id)
      .sort((a, b) => Math.hypot(a.points[0] - me.x, a.points[1] - me.z) - Math.hypot(b.points[0] - me.x, b.points[1] - me.z))
      .slice(0, GLIMPSE_MAX());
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
  };

  // Traffic: cars on the roads, more by day and at rush hour, few at night, coming and going out of sight.
  const driveGraph = buildDriveGraph(publicRoads); // no traffic on the private land either
  const driveNodes = Array.from({ length: driveGraph.count }, (_, n) => n).filter((n) => driveGraph.neighbours(n).length > 0);
  const driveNodesByTile = new Map<string, number[]>(); // the road points, by 256 m tile, for spawning near you
  for (const n of driveNodes) {
    const key = `${Math.floor(driveGraph.x(n) / 256)}_${Math.floor(driveGraph.z(n) / 256)}`;
    const list = driveNodesByTile.get(key);
    if (list) list.push(n);
    else driveNodesByTile.set(key, [n]);
  }
  const traffic: Vehicle[] = [];
  const MAX_TRAFFIC = 36;
  const TRAFFIC_NEAR = 650; // metres: cars further than this from you are taken off
  const trafficBody = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.45, 0.62, 3.3).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.4 }),
    MAX_TRAFFIC,
  );
  const trafficCabin = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.3, 0.5, 1.75).translate(0, 1.06, 0.15),
    new THREE.MeshStandardMaterial({ color: 0x1c2630, roughness: 0.1, metalness: 0.5 }),
    MAX_TRAFFIC,
  );
  const trafficWheels = new THREE.InstancedMesh(
    (() => {
      const w = new THREE.CylinderGeometry(0.3, 0.3, 1.5, 12).rotateZ(Math.PI / 2);
      return mergeGeometries([w.clone().translate(0, 0.3, -1.05), w.clone().translate(0, 0.3, 1.05)])!;
    })(),
    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }),
    MAX_TRAFFIC,
  );
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0x000000 });
  const trafficLamps = new THREE.InstancedMesh(
    (() => {
      const l = new THREE.BoxGeometry(0.3, 0.14, 0.05);
      return mergeGeometries([l.clone().translate(-0.5, 0.62, -1.66), l.clone().translate(0.5, 0.62, -1.66)])!;
    })(),
    headlightMat,
    MAX_TRAFFIC,
  );
  for (const m of [trafficBody, trafficCabin, trafficWheels, trafficLamps]) {
    m.count = 0;
    m.castShadow = true;
    m.frustumCulled = false;
    m.name = "traffic";
    scene.add(m);
  }
  let trafficSpawnAt = 0;

  // Where you are, by name, from OpenStreetMap's places and named areas.
  let places: Places = { places: [], areas: [] };
  fetch(`${WORLD_URL}places.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`places.json: ${r.status}`))))
    .then((j) => {
      places = parsePlaces(j);
      minimap.setPlaces(places.places);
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
  const fireSmoke = Array.from({ length: 36 }, () => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0, depthWrite: false }));
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, life: 0 };
  });
  const fires: { x: number; y: number; z: number; until: number }[] = [];
  const debris: { mesh: THREE.Group; until: number }[] = [];
  /** A plane mesh, wrecked, flat on the ground at (x, z). */
  const WRECK_LIFT: Record<AircraftKind, number> = { light: -0.3, twinjet: 1.2, trijet: 2 }; // its middle, lying on its belly
  const groundWreck = (mesh: THREE.Object3D, x: number, z: number, heading: number, seed: number, kind: AircraftKind = "light") => {
    setWrecked(mesh, true, { seed, crumple: kind === "light" ? 0.35 : 1.2, throwOff: PLANE_THROWN_OFF });
    mesh.position.set(x, airGround(x, z) + WRECK_LIFT[kind], z); // settled into the ground, not resting on its wheels
    mesh.rotation.set(-0.12, heading, 0.35);
  };
  /** Leave a burning wreck of a light aircraft where one came down. */
  const leaveWreck = (x: number, z: number, heading: number, at: number, kind: AircraftKind = "light") => {
    const mesh = buildPlaneMesh(kind);
    groundWreck(mesh, x, z, heading, Math.round(x * 7 + z), kind);
    scene.add(mesh);
    debris.push({ mesh, until: at + 120 });
    fires.push({ x, y: airGround(x, z), z, until: at + 45 });
  };
  const stepWrecks = (dt: number, at: number) => {
    for (let i = debris.length - 1; i >= 0; i--) {
      if (at < debris[i].until) continue;
      scene.remove(debris[i].mesh);
      debris[i].mesh.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      debris.splice(i, 1);
    }
    for (let i = fires.length - 1; i >= 0; i--) {
      const f = fires[i];
      if (at >= f.until) {
        fires.splice(i, 1);
        continue;
      }
      if (Math.random() < dt * 9) {
        const puff = fireSmoke.find((p) => p.life <= 0);
        if (puff) {
          puff.mesh.position.set(f.x + (Math.random() - 0.5) * 3, f.y + 0.8, f.z + (Math.random() - 0.5) * 3);
          puff.life = 4;
          (puff.mesh.material as THREE.MeshBasicMaterial).color.setHex(Math.random() < 0.3 ? 0xff7a20 : 0x2a2a2a);
        }
      }
    }
    for (const p of fireSmoke) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.mesh.visible = p.life > 0;
      p.mesh.position.y += dt * 2.4;
      p.mesh.scale.setScalar(0.6 + (4 - p.life) * 1.1);
      const m = p.mesh.material as THREE.MeshBasicMaterial;
      m.opacity = Math.max(0, p.life / 4) * 0.6;
      m.color.lerp(SMOKE_GREY, Math.min(1, dt * 2)); // flame at the base, smoke above
    }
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
    "color:#fff;text-shadow:0 1px 3px #000;pointer-events:none;white-space:pre-line;line-height:1.35;";
  document.body.appendChild(clockEl);
  const daySky = new THREE.Color(SKY);
  const nightSky = new THREE.Color(0x1a2840);
  const greySky = new THREE.Color(0x8a939b);
  const fogColour = new THREE.Color();

  // Street lamps: posts along the lit roads; their heads glow at night and the nearest few really light the street.
  const lamps = placeStreetLights(world.roads);
  const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 6, 6).translate(0, 3, 0);
  const posts = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.7 }), lamps.length);
  const headMaterial = new THREE.MeshStandardMaterial({ color: 0x777064, emissive: 0x000000 });
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.15, 0.25).translate(0, 6, 0), headMaterial, lamps.length);
  const m4 = new THREE.Matrix4();
  lamps.forEach((l, i) => {
    m4.makeTranslation(l.x, Math.max(world.groundHeight(l.x, l.z), SEA_LEVEL), l.z);
    posts.setMatrixAt(i, m4);
    heads.setMatrixAt(i, m4);
  });
  posts.castShadow = true;
  posts.name = "lamps";
  scene.add(posts, heads);
  // Every lamp's pool of light on the ground beneath it, and a glow round its head, after dark: drawn all
  // at once and cheaply (only the nearest few lamps have a real light; each real light costs every pixel)
  const pools = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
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
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffc070, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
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
    const glowMat = new THREE.PointsMaterial({ map: tex, color: 0xffc070, size: 2.4, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const glowPoints = new THREE.Points(glowGeo, glowMat);
    glowPoints.frustumCulled = false;
    glowPoints.visible = false;
    scene.add(glowPoints);
    return { ground, glow: { mesh: glowPoints, mat: glowMat } };
  })();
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
    if (e.code === "KeyG" && !e.repeat) {
      const have = carried();
      if (have.length === 0) return;
      const s = have[chosen % have.length];
      if (take(habit, s.id)) {
        overlay.say(`You take the ${s.name.toLowerCase()}.`);
        combat.reportUse();
      }
    }
  });
  let lastFilter = "none";
  const baseFov = camera.fov;
  let aimZoom = 1;

  // Carry on where you left off, unless the address asks to start somewhere.
  const asked = /[?&](e|n)=/.test(window.location.search);
  const saved = asked ? undefined : parseSave(localStorage.getItem(SAVE_KEY));
  if (saved) {
    controls.restore(saved);
    combat.restore(saved);
    for (const [id, n] of Object.entries(saved.stash ?? {})) habit.stash[id as SubstanceId] = n;
    if (saved.sanity !== undefined) habit.sanity = saved.sanity;
    if (saved.cash !== undefined) wallet.cash = saved.cash;
    if (saved.minutes !== undefined) clock.minutes = saved.minutes;
    if (saved.day !== undefined) clock.day = saved.day;
    if (saved.weather) weather.kind = weather.next = saved.weather;
  }
  const save = () => {
    try {
      localStorage.setItem(SAVE_KEY, serialiseSave({ version: 1, ...savedControls(), ...combat.snapshot(), stash: { ...habit.stash }, sanity: habit.sanity, cash: wallet.cash, minutes: clock.minutes, day: clock.day, weather: weather.blend >= 1 ? weather.kind : weather.next }));
    } catch {
      // storage full or blocked: the game goes on unsaved
    }
  };
  setInterval(save, 2000);
  window.addEventListener("pagehide", save);

  // Settings, the pause menu, and controllers (wired or Bluetooth, through the Gamepad API).
  const SETTINGS_KEY = "ardudwy-settings";
  let settings = (() => {
    try {
      return parseSettings(localStorage.getItem(SETTINGS_KEY));
    } catch {
      return parseSettings(null);
    }
  })();
  controls.setLook(settings.sensitivity, settings.invertY);
  const connectedPad = () => (navigator.getGamepads?.() ?? []).find((g) => g && g.connected) ?? undefined;
  // Edge on Xbox: hand the controller to the game rather than steering a mouse pointer with it
  const nav = navigator as Navigator & { gamepadInputEmulation?: string };
  if ("gamepadInputEmulation" in nav) nav.gamepadInputEmulation = "gamepad";
  const menu = createMenu({
    settings: { ...settings },
    controllerName: () => connectedPad()?.id,
    about:
      "An open world set in and around Harlech, Gwynedd.\n" +
      "The ground is real (Welsh Government 1 m LiDAR, OS Terrain 50); roads, buildings, the railway and place names come from OpenStreetMap; everything else is made up.\n\n" +
      manifest.attribution.join("\n"),
    onChange: (next) => {
      settings = next;
      controls.setLook(settings.sensitivity, settings.invertY);
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch {
        /* settings just won't be kept */
      }
    },
  });
  menu.onClose(() => {
    if (!connectedPad()) void canvas.requestPointerLock?.();
  });
  const openMenu = () => {
    if (menu.isOpen()) return;
    if (document.pointerLockElement) document.exitPointerLock();
    menu.open();
  };
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Escape" || e.repeat) return;
    if (menu.isOpen()) menu.back();
    else if (!talk && !ordering && !recovering && !timetableOpen && !wheel.isOpen()) openMenu();
  });
  // Escape while the pointer is captured releases it rather than sending a key: open the menu then too
  // With the big map open, its keys are the map's: moving it, back to you; nothing reaches the game
  const MAP_PAN = 0.6; // map-widths a second
  const mapKeys = new Set<string>();
  const MAP_PASS = new Set(["KeyM", "Escape", "Equal", "Minus", "NumpadAdd", "NumpadSubtract"]);
  window.addEventListener(
    "keydown",
    (e) => {
      if (!minimap.bigOpen() || MAP_PASS.has(e.code)) return;
      if (e.code === "Space" || e.code === "KeyC") minimap.recentreBig();
      mapKeys.add(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
  window.addEventListener("keyup", (e) => mapKeys.delete(e.code), { capture: true });
  window.addEventListener("blur", () => mapKeys.clear());
  // Picking somewhere on the big map takes you there (in the car, if you were driving)
  minimap.setTeleport((x, z) => {
    let tx = x;
    let tz = z;
    if (wet(tx, tz)) {
      // in the sea or a lake: the nearest road instead
      const spot = roadSpots(publicRoads, x, z, 5000)[0];
      if (!spot) return overlay.say("You can't go there.");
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
    overlay.say(`You arrive at ${districtAt(places, tx, tz, Math.max(world.groundHeight(tx, tz), SEA_LEVEL))}.`);
  });
  // The command console: ` or / opens it
  const consoleUi = createConsole((line) => {
    const c = parseCommand(line);
    if (!c) return [];
    if ("error" in c) return [`! ${c.error}`];
    const [a0, a1] = c.args;
    const n = (v: string | undefined) => (v === undefined ? NaN : Number(v));
    switch (c.name) {
      case "help":
        return COMMANDS.map((x) => `${x.usage.padEnd(34)} ${x.help}`);
      case "clear":
        consoleUi.clear();
        return [];
      case "tp": {
        if (Number.isFinite(n(a0)) && Number.isFinite(n(a1))) {
          leaveEverything();
          controls.respawn(n(a0), n(a1));
          return [`At ${a0}, ${a1}.`];
        }
        const want = c.args.join(" ").toLowerCase();
        if (!want) return ["! tp <place> | tp <x> <z>"];
        const spots = [
          ...places.places,
          ...(rail?.stations ?? []).map((st) => ({ name: `${st.name} station`, x: st.x, z: st.z })),
          { name: "Llanbedr Airfield", x: APRON.x, z: APRON.z },
        ];
        const hit =
          spots.find((p) => p.name.toLowerCase() === want) ??
          spots.find((p) => p.name.toLowerCase().startsWith(want)) ??
          spots.find((p) => p.name.toLowerCase().includes(want));
        if (!hit) return [`! Nowhere called "${c.args.join(" ")}".`];
        leaveEverything();
        controls.respawn(hit.x, hit.z);
        return [`You arrive at ${hit.name}.`];
      }
      case "spawn":
        return a0 === "car" || a0 === "plane" || a0 === "jet" || a0 === "widebody" || a0 === "bike" ? [spawn(a0)] : ["! spawn car|plane|jet|widebody|bike"];
      case "give": {
        // substances: give drugs (five of each), or give <substance> [how many]
        if (a0 === "drugs") {
          for (const sub of SUBSTANCES) habit.stash[sub.id] += 5;
          return ["Five of everything."];
        }
        const sub = a0 ? findSubstance(a0) : undefined;
        if (sub) {
          const count = Number.isFinite(n(a1)) ? Math.max(1, Math.min(99, Math.round(n(a1)))) : 5;
          habit.stash[sub] += count;
          return [`${count} × ${substance(sub).name}. T to choose it, G to take it.`];
        }
        if (a0 === "all") {
          for (const w of WEAPONS) combat.give(w.id);
          return ["Every weapon, and ammo for the guns."];
        }
        if (a0 === "ammo") {
          combat.give(combat.current().id);
          return [`More ammunition for the ${combat.current().name.toLowerCase()}.`];
        }
        const w = WEAPONS.find((x) => x.id === a0 || x.name.toLowerCase().includes(c.args.join(" ").toLowerCase()));
        if (!w) return [`! No weapon "${c.args.join(" ")}". Try: ${WEAPONS.map((x) => x.id).join(", ")}`];
        combat.give(w.id);
        combat.equip(w.id);
        return [`${w.name}, in your hand.`];
      }
      case "money":
        if (!Number.isFinite(n(a0))) return ["! money <pounds>"];
        wallet.cash = Math.max(0, Math.round(n(a0) * 100) / 100);
        return [`£${wallet.cash.toFixed(2)} in your pocket.`];
      case "health":
        if (!Number.isFinite(n(a0))) return ["! health <0-100>"];
        combat.setHealth(n(a0));
        return [`Health ${Math.round(combat.view().health)}.`];
      case "heal":
        combat.setHealth(100);
        habit.sanity = 100;
        habit.active = [];
        return ["Right as rain."];
      case "sanity":
        if (!Number.isFinite(n(a0))) return ["! sanity <0-100>"];
        habit.sanity = Math.max(0, Math.min(100, n(a0)));
        return [`Sanity ${habit.sanity}.`];
      case "wanted":
        if (!Number.isFinite(n(a0))) return ["! wanted <0-5>"];
        combat.setWanted(n(a0));
        return [`Wanted level ${combat.view().wanted}.`];
      case "time": {
        const m = /^(\d{1,2}):?(\d{2})?$/.exec(a0 ?? "");
        if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return ["! time <hh:mm>"];
        clock.minutes = Number(m[1]) * 60 + Number(m[2] ?? 0);
        return [`It's ${clockText(clock.minutes)}.`];
      }
      case "weather": {
        if (a0 !== "clear" && a0 !== "cloudy" && a0 !== "rain" && a0 !== "fog") return ["! weather clear|cloudy|rain|fog"];
        weather.kind = weather.next = a0;
        weather.blend = 1;
        return [`The weather: ${a0}.`];
      }
      case "disaster":
        if (a0 !== "surge" && a0 !== "earthquake" && a0 !== "gale") return ["! disaster surge|earthquake|gale"];
        startDisaster({ kind: a0, start: gameMinute(), length: 0 });
        return [`A ${a0 === "surge" ? "storm surge" : a0}.`];
      case "god":
        if (a0 !== "on" && a0 !== "off") return [`! god on|off (it's ${god.on ? "on" : "off"})`];
        god = { ...god, on: a0 === "on" };
        saveGod();
        return [`God Mode ${a0}.`];
      case "fly":
        if (controls.mode() !== "fly") {
          window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF" }));
          window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyF" }));
        }
        return ["The free camera. F to walk again."];
    }
    return [];
  });
  window.addEventListener(
    "keydown",
    (e) => {
      if (consoleUi.isOpen() || menu.isOpen() || e.repeat) return;
      if (e.code === "Backquote" || e.code === "Slash") {
        e.preventDefault();
        e.stopImmediatePropagation();
        consoleUi.open();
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
  window.addEventListener("gamepadconnected", (e) => overlay.say(`Controller connected: ${(e as GamepadEvent).gamepad.id}`));
  window.addEventListener("gamepaddisconnected", () => overlay.say("Controller disconnected."));
  let padHeld = new Set<number>();
  const key = (code: string, down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code }));
  const KEYBOARD_HELP =
    "Click to look around · W A S D move · Shift fast · Esc menu\n" +
    "Flying: Space/C up/down · Walking: Space jumps · F switches between flying and walking\n" +
    "V brings the car · E gets in and out · Driving: W/S go and brake, A/D steer, Space handbrake\n" +
    "On foot: click to punch or shoot · 1–5 weapon slots · hold Q weapon wheel · T choose what to take · G take it\n" +
    "M large map · N corner map · E next to a dealer to buy · C talk to someone (on foot)";
  const PAD_HELP =
    "Controller: left stick move · right stick look · RT shoot/accelerate · LT brake · A jump/handbrake\n" +
    "Y use (doors, car, dealer, train) · B talk · X take · RB choose what to take · LB (hold) weapon wheel\n" +
    "D-pad: up large map, down corner map, left/right weapon slot · View walk/fly · L3 run · R3 car · Menu pause";
  /** Read the controller once a frame: menu navigation when paused, otherwise the game. */
  const pollPad = (now: number, dt: number) => {
    const gp = settings.controller ? connectedPad() : undefined;
    overlay.setHelp(gp ? PAD_HELP : KEYBOARD_HELP);
    if (!gp) {
      for (const b of padHeld) if (BUTTONS[b]?.key) key(BUTTONS[b].key!, false);
      padHeld = new Set();
      controls.setPad({ x: 0, y: 0, throttle: 0, brake: 0 });
      return;
    }
    const st = readPad(gp, settings);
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
      if (b === 2 && combat.current().magazine && controls.mode() === "walk") {
        combat.reload(); // X with a gun in hand reloads it
        continue;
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
    // the triggers are throttle and brake in a car or an aircraft; on foot, LT aims down the sights
    const driving = controls.mode() === "drive" || controls.mode() === "pilot";
    controls.setPad({ x: st.move.x, y: st.move.y, throttle: driving ? st.throttle : 0, brake: driving ? st.brake : 0 });
    padAiming = !driving && st.brake > 0.5;
    if (!driving && controls.mode() === "walk" && st.throttle > 0.5) combat.attack(now / 1000);
    if (wheel.isOpen()) wheel.move(st.look.x * 14, st.look.y * 14);
    else controls.lookBy(st.look.x * 900 * dt, st.look.y * 600 * dt);
  };
  void FIRE;

  // God mode: a switchboard in the menu for bending the rules; applied each frame while it's on
  const GOD_KEY = "ardudwy-god";
  let god: GodState = (() => {
    try {
      return parseGod(localStorage.getItem(GOD_KEY));
    } catch {
      return { ...GOD_DEFAULTS };
    }
  })();
  const saveGod = () => {
    try {
      localStorage.setItem(GOD_KEY, JSON.stringify(god));
    } catch {
      /* not kept */
    }
  };
  const set = <K extends keyof GodState>(k: K) => (v: GodState[K]) => {
    god = { ...god, [k]: v };
    saveGod();
  };
  const teleportTargets = () => [
    { name: "Castell Harlech", x: 0, z: 30 },
    ...places.places.filter((p) => p.kind === "town" || p.kind === "village" || p.kind === "hamlet").map((p) => ({ name: p.name, x: p.x, z: p.z })),
    ...(rail?.stations ?? []).map((st) => ({ name: `${st.name} station`, x: st.x, z: st.z })),
    ...PUBS.map((pub) => {
      const b = world.buildings.find((x) => x.id === pub.building);
      return b?.door ? { name: pub.name, x: b.door[0] + 2, z: b.door[1] + 2 } : undefined;
    }).filter((t): t is { name: string; x: number; z: number } => !!t),
  ];
  let teleportPick = 0;
  let substancePick: SubstanceId = "cannabis";
  // built just before the game loop starts, once everything it reads (the clock, drink, health...) exists
  // Graphics: presets and every setting, applied at once where it can be (surfaces and trees after a reload)
  const applyGraphics = () => {
    try {
      localStorage.setItem(GRAPHICS_KEY, JSON.stringify(gfx));
    } catch {
      /* not kept */
    }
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
      gfx = { ...PRESETS[v] };
      applyGraphics();
    });
    ui.note("A preset sets everything below; change any one and it becomes custom.");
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
  }, { under: "options", label: "Video Settings…" });
  /** A vehicle beside you, there and then (God Mode, and the console's spawn). */
  const PLANE_SPAWNS: Record<string, AircraftKind> = { plane: "light", jet: "twinjet", widebody: "trijet" };
  const spawn = (kind: "car" | "plane" | "jet" | "widebody" | "bike"): string => {
    const me = controls.player();
    const h = controls.heading();
    const ahead = (d: number) => ({ x: me.x - Math.sin(h) * d, z: me.z - Math.cos(h) * d, heading: h });
    if (kind === "car") {
      if (cycling) getOffBike();
      const at = ahead(5);
      controls.parkCarAt(at.x, at.z, at.heading);
      return "A car, as ordered. E to get in.";
    }
    const planeKind = PLANE_SPAWNS[kind];
    if (planeKind) {
      const type = AIRCRAFT[planeKind];
      const d = Math.round(10 + Math.max(type.length, type.span) / 2);
      const at = ahead(d);
      wheelOut({ x: at.x, z: at.z, heading: at.heading, kind: planeKind });
      const runway = planeKind === "light" ? "somewhere open" : `about ${Math.round((type.liftOff ** 2 / (2 * type.thrust * 0.85)) / 100) * 100} m of runway`;
      return `A ${type.name}, ${d} m ahead. Walk up and press E. (It needs ${runway} to take off.)`;
    }
    const at = ahead(2);
    const mesh = buildBikeMesh(0x2a6fb0);
    mesh.position.set(at.x, airGround(at.x, at.z), at.z);
    mesh.rotation.set(0, at.heading, 0.25);
    scene.add(mesh);
    bikes.push({ x: at.x, z: at.z, heading: at.heading, mesh });
    return "A bicycle. E to ride it.";
  };
  const buildGodMode = () => menu.addSection("God Mode", (ui) => {
    ui.toggle("God mode", () => god.on, set("on"));
    ui.note("Nothing below applies until God mode is on. Kept between visits.");
    ui.toggle("Infinite health", () => god.infiniteHealth, set("infiniteHealth"));
    ui.toggle("Infinite sanity", () => god.infiniteSanity, set("infiniteSanity"));
    ui.toggle("Infinite ammo", () => god.infiniteAmmo, set("infiniteAmmo"));
    ui.toggle("Rapid fire", () => god.rapidFire, set("rapidFire"));
    ui.toggle("Cars take no damage", () => god.noCarDamage, set("noCarDamage"));
    ui.cycle("Wanted level", [-1, 0, 1, 2, 3, 4, 5], (v) => (v < 0 ? "as the game decides" : `held at ${v} ★`), () => god.wantedLock, set("wantedLock"));
    ui.slider("Time speed (x)", LIMITS.timeScale[0], LIMITS.timeScale[1], 0.5, () => god.timeScale, set("timeScale"));
    ui.slider("Walking speed (x)", LIMITS.walkPace[0], LIMITS.walkPace[1], 0.25, () => god.walkPace, set("walkPace"));
    ui.slider("Car power (x)", LIMITS.carPower[0], LIMITS.carPower[1], 0.25, () => god.carPower, set("carPower"));
    ui.slider("Traffic (x)", LIMITS.traffic[0], LIMITS.traffic[1], 0.1, () => god.traffic, set("traffic"));
    ui.cycle<GodWeather>("Weather", ["any", "clear", "cloudy", "rain", "fog"], (v) => (v === "any" ? "changes as it will" : `held: ${v}`), () => god.weather, set("weather"));
    ui.slider("Time of day (hours)", 0, 23.99, 0.25, () => clock.minutes / 60, (h) => (clock.minutes = h * 60));
    ui.slider("Health", 1, 100, 1, () => combat.view().health, (h) => combat.setHealth(h));
    ui.slider("Sanity", 0, 100, 1, () => habit.sanity, (v) => (habit.sanity = v));
    ui.slider("Drink (units)", 0, 30, 0.5, () => drunk.units, (v) => (drunk.units = v));
    ui.action("Give every weapon (and its ammo)", () => {
      for (const w of WEAPONS) combat.give(w.id);
      overlay.say("Every weapon, and ammo for the guns.");
    });
    ui.action("Five of every substance", () => {
      for (const sub of SUBSTANCES) habit.stash[sub.id] += 5;
      overlay.say("Five of everything.");
    });
    // or just the one: choose it, then give it
    ui.cycle("Substance", SUBSTANCES.map((sub) => sub.id), (id) => substance(id).name, () => substancePick, (id) => (substancePick = id));
    ui.action("Give five of it", () => {
      habit.stash[substancePick] += 5;
      overlay.say(`5 × ${substance(substancePick).name}. T to choose it, G to take it.`);
    });
    ui.action("Spawn a car beside you", () => (menu.close(), overlay.say(spawn("car"))));
    ui.action("Spawn a light aircraft in front of you", () => (menu.close(), overlay.say(spawn("plane"))));
    ui.action("Spawn a twin-jet airliner in front of you", () => (menu.close(), overlay.say(spawn("jet"))));
    ui.action("Spawn a tri-jet wide-body in front of you", () => (menu.close(), overlay.say(spawn("widebody"))));
    ui.action("Spawn a bicycle beside you", () => (menu.close(), overlay.say(spawn("bike"))));
    ui.action("Start a natural disaster", () => {
      const kinds = ["surge", "earthquake", "gale"] as const;
      startDisaster({ kind: kinds[Math.floor(Math.random() * 3)], start: gameMinute(), length: 0 });
      menu.close();
    });
    ui.action("£1,000", () => {
      wallet.cash += 1000;
      overlay.say("£1,000 richer.");
    });
    ui.action("Sober up", () => {
      habit.active = [];
      drunk.units = 0;
      overlay.say("Clear-headed again.");
    });
    ui.action("Repair the car", () => {
      const car = controls.car();
      if (car) {
        car.damage = 0;
        burningSince = undefined;
        overlay.say("Good as new.");
      }
    });
    ui.cycle("Teleport to", Array.from({ length: 80 }, (_, i) => i), (i) => teleportTargets()[i % Math.max(1, teleportTargets().length)]?.name ?? "-", () => teleportPick, (i) => (teleportPick = i));
    ui.action("Go there", () => {
      const list = teleportTargets();
      const t = list[teleportPick % Math.max(1, list.length)];
      if (!t) return;
      leaveEverything();
      controls.respawn(t.x, t.z);
      overlay.say(`You arrive at ${t.name}.`);
      menu.close();
    });
  });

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
  document.addEventListener("mousemove", (e) => {
    if (wheel.isOpen()) wheel.move(e.movementX, e.movementY);
  });
  window.addEventListener("wheel", (e) => {
    if (minimap.bigOpen()) minimap.zoomBig(e.deltaY < 0 ? 1 : -1);
    const slot = wheel.isOpen() ? wheel.hovered() : undefined;
    if (slot) combat.cycle(slot, e.deltaY > 0 ? 1 : -1);
  });
  // Weapons lying about, marked on the map with a red star.
  const WEAPON_PICKUPS = WEAPONS.filter((w) => w.id !== "fists" && w.id !== "pistol").map((w) => w.id);
  const weaponPickups = scatter(walkGraph, 90, 4242, WEAPON_PICKUPS);
  const crate = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.28),
    new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0x801010, roughness: 0.4, metalness: 0.3 }),
    weaponPickups.length,
  );
  crate.name = "weaponPickups";
  scene.add(crate);
  let heldId = "";
  canvas.addEventListener("mousedown", (e) => {
    if (wheel.isOpen()) return;
    if (e.button === 0 && document.pointerLockElement === canvas) combat.attack(performance.now() / 1000);
    if (e.button === 2) mouseAiming = true;
  });
  window.addEventListener("mouseup", (e) => {
    if (e.button === 2) mouseAiming = false;
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  // Aiming down the sights: right mouse or LT, on foot with a gun: the view closes in (a rifle's scope
  // most), the shots go truer, and the look slows for fine aim
  let mouseAiming = false;
  let padAiming = false;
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
  const endTalk = () => {
    if (talk) {
      const corner = corners.get(talk.who);
      const p = pedestrians[talk.who];
      if (corner && p) p.free = { ...corner }; // back to watching the corner
      else delete p?.free;
    }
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
      if (!near) return overlay.say("There's nobody close enough to talk to.");
      const mind = { drunk: drunkWobble(drunk), on: habit.active.filter((h) => !h.down).map((h) => h.id) };
      talk = { who: -1, indoor: near, node: "start", tree: treeFor(near.speaker, near.seed, { mind }) };
      near.figure.group.rotation.y = Math.atan2(-(me.x - near.figure.group.position.x), -(me.z - near.figure.group.position.z)); // they turn to you
      showTalk();
      return;
    }
    let who: number | undefined;
    let best = 2.5;
    pedestrians.forEach((p, i) => {
      if (p.down) return;
      const at = pedestrianPose(p, walkGraph);
      const d = Math.hypot(at.x - me.x, at.z - me.z);
      if (d < best) {
        best = d;
        who = i;
      }
    });
    if (who === undefined) return overlay.say("There's nobody close enough to talk to.");
    const p = pedestrians[who];
    if (p.mood && !p.police) return overlay.say("They're in no mood to chat.");
    const at = pedestrianPose(p, walkGraph);
    const kind = p.police ? "police" : dealers.has(who) ? "dealer" : "local";
    const offer = dealerOffer(who);
    const mind = { drunk: drunkWobble(drunk), on: habit.active.filter((h) => !h.down).map((h) => h.id) };
    talk = { who, node: "start", tree: treeFor(kind, who, { offer: substance(offer).name, price: PRICES[offer], mind }) };
    if (!p.police) p.free = { x: at.x, z: at.z, heading: Math.atan2(-(me.x - at.x), -(me.z - at.z)) }; // they stop and face you
    showTalk();
  };
  const act = (action: string) => {
    if (!talk) return;
    const who = talk.who;
    const indoor = talk.indoor;
    const p = pedestrians[who];
    endTalk();
    if (indoor) {
      if (action === "beg") overlay.say(Math.random() < 0.3 ? (wallet.cash += 2, `"Here's two quid. Don't spend it all at once."`) : `"In my house, asking for money? The cheek."`);
      else if (action === "insult") {
        if (indoor.speaker === "resident") overlay.say(`"Right, out. OUT. Before I call the police."`);
        else if (indoor.speaker === "worker") {
          combat.report(CRIME.assault, indoors?.building.door?.[0] ?? 0, indoors?.building.door?.[1] ?? 0);
          overlay.say(`"I'm pressing the alarm. Get out of my shop."`);
        } else overlay.say(`"Oi! Outside, you. Now."`);
      } else if (action === "round") {
        if (wallet.cash >= ROUND_COST) {
          wallet.cash -= ROUND_COST;
          indoors?.pub?.crowd.forEach((f) => f.cheer(true));
          setTimeout(() => indoors?.pub?.crowd.forEach((f) => f.cheer(false)), 3000);
          overlay.say(`You get a round in (£${ROUND_COST}). A great cheer goes up: "Iechyd da!"`);
        } else overlay.say(`"That's £${ROUND_COST} for a round, butt. You're short."`);
      }
      return;
    }
    if (action === "beg") {
      if (Math.random() < 0.3) {
        const n = 1 + Math.floor(Math.random() * 5);
        wallet.cash += n;
        overlay.say(`"Here, have £${n}."`);
      } else overlay.say(`"${["Get a job.", "Sorry, I've got nothing on me.", "Not today, love."][Math.floor(Math.random() * 3)]}"`);
    } else if (action === "insult") {
      if (p.police) {
        combat.offend(1);
        overlay.say(`"Right. You're coming with me."`);
      } else alarm([p], walkGraph, pedestrianPose(p, walkGraph).x, pedestrianPose(p, walkGraph).z, 5, Math.random);
    } else if (action === "buy") {
      const offer = dealerOffer(who);
      const book = dealerBooks.get(who) ?? {};
      dealerBooks.set(who, book);
      const d = deal(wallet, habit, offer, performance.now() / 1000, book);
      const name = substance(offer).name;
      overlay.say(
        d.kind === "free" ? `"Have that one on me."` : d.kind === "bought" ? `You buy ${name.toLowerCase()} for £${d.price}.` : d.kind === "short" ? `"That's £${d.price}. Come back when you've got it."` : `"Come back when you've got some cash."`,
      );
    } else if (action === "wanted") {
      overlay.say(combat.view().wanted === 0 ? `"Not that I know of. Mind how you go."` : `"You're in a lot of trouble, sunshine."`);
    }
  };
  const ROUND_COST = 12;
  /** Your position for the save; on a bicycle, your car is where you left it, not under you. */
  const savedControls = () => {
    const snap = controls.snapshot();
    if (cycling && snap.car) snap.car = { ...snap.car, x: cycling.carAt.x, z: cycling.carAt.z, heading: cycling.carAt.heading, speed: 0 };
    if (cycling && snap.mode === "drive") snap.mode = "walk";
    if (indoors) {
      // saved inside: you come back on the doorstep (rooms aren't saved)
      const out = stepOutside(indoors.building);
      snap.walker = { x: out.x, y: Math.max(world.groundHeight(out.x, out.z), SEA_LEVEL), z: out.z };
      snap.mode = "walk";
    }
    return snap;
  };
  leaveIndoors = () => {
    if (!indoors) return;
    if (talk?.indoor) endTalk();
    ordering = false;
    scene.remove(indoors.room);
    disposeTree(indoors.room);
    indoors = undefined;
    controls.setIndoors(undefined);
    roomLights.forEach((l) => (l.intensity = 0));
  };
  leaveEverything = () => {
    leaveIndoors();
    if (talk) endTalk();
    if (timetableOpen) {
      timetableOpen = false;
      overlay.setDialogue(undefined);
    }
    if (riding) {
      riding = undefined;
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
  let disaster: Disaster | undefined;
  let disasterHour = -1;
  let quake = 0;
  let lightningUntil = 0;
  const gameMinute = () => (clock.day ?? 0) * 1440 + clock.minutes;
  const startDisaster = (d: Disaster) => {
    disaster = { ...d, length: d.length || { surge: 90, earthquake: 3, gale: 120 }[d.kind] };
    const me = controls.player();
    if (d.kind === "earthquake") alarm(pedestrians, walkGraph, me.x, me.z, 120, Math.random); // everyone runs
    overlay.say(
      d.kind === "surge"
        ? "STORM SURGE: the sea's coming in over the low ground. Get up high, and keep the car out of it."
        : d.kind === "earthquake"
          ? "EARTHQUAKE! Everything's shaking."
          : "GALE WARNING: a storm's blowing in off the bay. Mind the gusts on the road.",
    );
  };
  // A write-off: V offers the garage's terms instead of a car out of nowhere
  let recovering = false;
  let ownCarWrecked = false; // a write-off left behind for a stolen car
  const showRecovery = () => overlay.setDialogue(recovering ? recoveryLines(wallet.cash).join("\n") : undefined);
  // a car you call for parks on the nearest road you can drive (never on the private reservoir land)
  controls.setParking((x, z, reach) => roadSpots(publicRoads, x, z, reach));
  controls.setSummonGuard(() => {
    if (ownCarWrecked && !cycling) {
      // calling your own car while it's a write-off: the garage's terms, whatever you're driving now
      recovering = true;
      showRecovery();
      return true;
    }
    if (cycling) {
      overlay.say("Get off the bike first (E).");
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
      overlay.say(`Repaired and delivered: £${DELIVER_COST}.`);
    } else {
      controls.parkCarAt(BEACH_CAR_PARK.x, BEACH_CAR_PARK.z, BEACH_CAR_PARK.heading);
      overlay.say(`Repaired: £${COLLECT_COST}. It's waiting at the beach car park (the red square on the map).`);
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
    if (e.code === "KeyJ" && !e.repeat && rail) {
      if (timetableOpen) {
        timetableOpen = false;
        overlay.setDialogue(undefined);
      } else {
        const me = controls.player();
        const st = [...rail.stations].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
        const stop = nearestStop(me.x, me.z, 60);
        const rows = boardFor(stop?.station ?? st.name, clock.minutes, clock.day ?? 0, rail, 6);
        const lines = rows.map((r) => `${hhmm(r.due)}  to ${r.to.padEnd(18)} ${r.status}`);
        const head = stop && !stop.station ? `${stop.name} bus stop. Local bus every hour at :15 and :45.\nTrains from ${st.name}:` : `${st.name} station: departures`;
        overlay.setDialogue(`${head}\n\n${lines.join("\n") || "No more trains today."}\n\n(J to close)`);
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
      renderer,
      figures,
      camera,
      buildings: () => world.buildings,
      habit: () => habit,
      wallet: () => wallet,
      dealers: () => [...dealers],
      pickups: () => pickups,
      clock: () => clock,
      lamps: () => lamps,
      roads: () => world.roads,
      barriers: () => world.barriers,
      peds: () => pedestrians,
      groundHeight: (x: number, z: number) => Math.max(world.floorHeight(x, z), SEA_LEVEL),
      trains: () => trains,
      rail: () => rail,
      riding: () => riding,
      traffic: () => traffic,
      trafficPoses: () => trafficPoses,
      bikes: () => bikes,
      fleet: () => fleet,
      airfield: () => world.airfield,
      trainsAll: () => trains,
      coaches: () => coaches,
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
          const { e, n } = worldToBng(at.x, at.z, manifest.origin);
          return { e: Math.round(e), n: Math.round(n), fallen: at.fallen };
        }),
    };
  }
  roadIndex = buildRoadIndex(world.roads, manifest.tileSize);
  for (const f of world.failed) {
    const what = /^-?\d+_-?\d+$/.test(f.key)
      ? `Tile ${f.key}`
      : f.key.charAt(0).toUpperCase() + f.key.slice(1);
    overlay.showError(`${what} failed to load: ${f.reason}`);
  }
  camera.position.set(START.x, Math.max(START.y, world.groundHeight(START.x, START.z) + 20), START.z);

  let last = performance.now();
  let frames = 0;
  let windowStart = last;
  // Everything solid besides buildings: walls, fences and hedges (not where the map has one across a road),
  // tree trunks, lampposts, the things outside front doors, and station shelters
  const solidThings = () => {
    const drivable = buildRoadIndex(world.roads.filter((r) => DRIVE_KINDS.has(r.kind)), manifest.tileSize);
    const extra: number[][] = [];
    const HALF: Record<string, number> = { wall: 0.3, fence: 0.12, hedge: 0.5, barbed: 0.12 };
    // a wall or fence is left open only where it crosses a road you can drive (mapped across the
    // carriageway): its middle on the road, its ends not both on it. One running alongside a road or a
    // path stays solid.
    for (const b of world.barriers)
      extra.push(...lineSolids(b.points, HALF[b.kind] ?? 0.2, (mx, mz, ax, az, bx, bz) => onRoad(mx, mz, drivable) && !(onRoad(ax, az, drivable) && onRoad(bx, bz, drivable))));
    for (let i = 0; i < world.trees.length; i += 3) extra.push(postSolid(world.trees[i], world.trees[i + 1], 0.22));
    for (const l of lamps) extra.push(postSolid(l.x, l.z, 0.12));
    for (const c of clutterSolids) extra.push(c);
    for (const sh of shelterSolids) extra.push(sh);
    obstacles = buildObstacleIndex([...world.solid, ...extra], manifest.tileSize);
  };
  solidThings();
  solidRebuild = solidThings;
  // compile an interior's shaders now, on a sample room, so the first door you go through doesn't stall
  {
    const sample = world.buildings.find((b) => b.door && occupantKind(b.kind) === "resident");
    if (sample) {
      const room = buildInterior(sample, world.groundHeight, { lights: false });
      room.add(buildHumanFigure(1).group);
      scene.add(room);
      // and the lamps' pools and glows, which only show after dark (compiled now, not at dusk)
      pools.ground.mesh.visible = pools.glow.mesh.visible = true;
      renderer.compile(scene, camera);
      // and the night's glow (bloom), drawn once now so its shaders are ready before dark
      if (gfx.bloom && !gfx.direct) {
        const was = bloom.enabled;
        bloom.enabled = true;
        composer.render();
        bloom.enabled = was;
      }
      pools.ground.mesh.visible = pools.glow.mesh.visible = false;
      scene.remove(room);
      disposeTree(room);
    }
  }
  buildGraphics();
  buildGodMode();
  applyGraphics();
  const SPIN = new THREE.Matrix4();
  const MAP_LOOK = new THREE.Vector3();
  const T_M4 = new THREE.Matrix4(), T_Q = new THREE.Quaternion(), T_ONE = new THREE.Vector3(1, 1, 1), T_UP = new THREE.Vector3(0, 1, 0), T_POS = new THREE.Vector3(), T_COLOUR = new THREE.Color();
  const trafficMeshes = () => [trafficBody, trafficCabin, trafficWheels, trafficLamps];
  let hintsAt = 0;
  let boardsAt = 0;
  const NO_BOARDS: typeof boards = [];
  const frame = (now: number) => {
    const real = Math.min((now - last) / 1000, 0.1);
    // paused in the menu; time slows while you choose a weapon
    const dt = menu.isOpen() || minimap.bigOpen() || consoleUi.isOpen() ? 0 : real * (wheel.isOpen() ? 0.25 : 1) * wastedScreen.timeScale(); // the big map pauses, as GTA's does
    // the big map open: WASD or the arrows move it
    if (minimap.bigOpen()) {
      const ax = (mapKeys.has("KeyD") || mapKeys.has("ArrowRight") ? 1 : 0) - (mapKeys.has("KeyA") || mapKeys.has("ArrowLeft") ? 1 : 0);
      const az = (mapKeys.has("KeyS") || mapKeys.has("ArrowDown") ? 1 : 0) - (mapKeys.has("KeyW") || mapKeys.has("ArrowUp") ? 1 : 0);
      if (ax || az) minimap.panBig(ax * real * MAP_PAN, az * real * MAP_PAN);
    }
    last = now;
    pollPad(now, real);
    controls.update(dt);
    driver.group.visible = controls.mode() === "drive";
    // on a bicycle you sit on its saddle (in the middle, over the back wheel), not in the car's
    // right-hand-drive seat that the same figure uses when driving
    if (cycling) driver.group.position.set(0, BIKE_SEAT.y, BIKE_SEAT.z);
    else driver.group.position.set(0.3, 0.38 + (CAR_KINDS[carKind].scale[1] - 1) * 0.9, 0.25);
    {
      // coming down hard off a crest, a wall or a cliff hurts whoever is driving
      const car = controls.car();
      if (car && car.impact > 0) {
        if (controls.mode() === "drive" && car.impact > 10) {
          combat.hurt((car.impact - 10) * 6, now / 1000, "A hard landing"); // a 25 m drop lands at about 22 m/s: badly hurt, not dead
          if (car.impact > 14) overlay.say(car.impact > 22 ? "That landing nearly killed you." : "Oof. That was a hard landing.");
        }
        car.impact = 0;
      }
      // hitting things: hurts in a big crash, and a car you hit in traffic stops
      if (car && car.crash > 0) {
        if (controls.mode() === "drive" && car.crash > 14) combat.hurt((car.crash - 14) * 5, now / 1000, "A car crash");
        for (let i = 0; i < trafficPoses.length; i++) {
          if (Math.hypot(trafficPoses[i].x - car.x, trafficPoses[i].z - car.z) < 4.5) traffic[i].parked = Math.max(traffic[i].parked, 8);
        }
        car.crash = 0;
      }
      // smoke when it's badly knocked about; on fire when wrecked, then it goes up
      if (car && carShell && car.damage < 100) {
        setWrecked(carMesh, false); // a fresh car: the shell's gone
        carShell = false;
      }
      if (car) {
        if (car !== wreckOf) {
          wreckOf = car;
          burningSince = undefined;
        }
        if (car.damage >= 100 && burningSince === undefined) {
          burningSince = now / 1000;
          overlay.say("The engine's caught fire. Get out!");
        }
        if (burningSince !== undefined && burningSince > 0 && now / 1000 - burningSince > 6) {
          explode(car.x, car.y, car.z, now / 1000);
          if (controls.mode() === "drive") combat.hurt(100, now / 1000, "Burned in a wrecked car");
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
    // build what's come into range (a couple of pieces a frame, nearest first) and free what's far behind
    world.update(camera.position.x, camera.position.z); // detailed ground fetched near you, dropped far away
    streamChunks(world.chunks, camera.position.x, camera.position.z, gfx.distance, CHUNKS_PER_FRAME);
    // what you have taken, and what you pick up
    stepHabit(habit, dt);
    const high = effects(habit);
    // wading through floodwater is slow going
    const wading = controls.mode() === "walk" && floodRise > 0.2 && (groundAt?.(controls.player().x, controls.player().z) ?? 99) < SEA_LEVEL + floodRise - 0.3;
    controls.setPace(high.pace * (god.on ? god.walkPace : 1) * (wading ? 0.45 : 1));
    combat.setRapidFire(god.on && god.rapidFire);
    combat.setInfiniteAmmo(god.on && god.infiniteAmmo);
    if (god.on) {
      if (god.infiniteHealth) combat.setHealth(100);
      if (god.infiniteSanity) habit.sanity = 100;
      if (god.wantedLock >= 0) combat.setWanted(god.wantedLock);
    }
    {
      const car = controls.car();
      if (car) {
        car.tune = (cycling ? BIKE_POWER : CAR_KINDS[carKind].power) * (god.on ? god.carPower : 1); // a bicycle has pedal power
        if (god.on && god.noCarDamage) car.damage = 0;
      }
    }
    combat.setModifiers(high);
    if (habit.harm > 0) {
      combat.hurt(habit.harm, now / 1000, "Overdosed");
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
      overlay.say(`You lost your grip. You come round in ${woke.name}, shaking.`);
    }
    if (high.filter !== lastFilter) {
      canvas.style.filter = high.filter;
      lastFilter = high.filter;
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
      const inFor = now / 1000 - pub.since;
      if (pub.dropAt !== undefined && !pub.dropped && inFor >= pub.dropAt) {
        pub.dropped = true;
        smash();
        cheer(Math.max(4, pub.crowd.length + 3));
        pub.crowd.forEach((f, i) => i > 0 && f.cheer(true));
        overlay.say(`CRASH. The barman drops a glass, and the whole of ${pub.name} roars: "WAHEYYYY!"`);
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
    const sway = Math.min(1, high.wobble + drunkWobble(drunk));
    if (sway > 0) {
      const t = now / 1000;
      camera.rotation.z += Math.sin(t * 1.1) * 0.035 * sway;
      camera.fov = baseFov * aimZoom + Math.sin(t * 0.6) * 5 * sway;
      camera.updateProjectionMatrix();
    } else if (camera.fov !== baseFov * aimZoom) {
      camera.fov = baseFov * aimZoom;
      camera.updateProjectionMatrix();
    }
    if (wheel.isOpen()) wheel.draw(combat.slots(), combat.current().id);
    const cur = combat.current();
    if (cur.id !== heldId) {
      heldId = cur.id;
      player.hold(buildWeaponMesh(cur.id), cur.slot !== "melee");
    }
    const spin = SPIN;
    for (let i = 0; i < weaponPickups.length; i++) {
      const p = weaponPickups[i];
      if (p.taken) {
        crate.setMatrixAt(i, spin.makeScale(0, 0, 0));
        continue;
      }
      const y = Math.max(world.groundHeight(p.x, p.z), SEA_LEVEL) + 0.5 + Math.sin(now / 300 + i) * 0.1;
      crate.setMatrixAt(i, spin.makeRotationY(now / 500 + i).setPosition(p.x, y, p.z));
    }
    crate.instanceMatrix.needsUpdate = true;
    if (controls.mode() === "walk") {
      const me = controls.player();
      for (const p of weaponPickups) {
        if (p.taken || Math.hypot(p.x - me.x, p.z - me.z) > 1.0) continue;
        p.taken = true;
        const w = WEAPONS.find((x) => x.id === p.id)!;
        overlay.say(combat.give(p.id) ? `Picked up: ${w.name}. Hold Q for the weapon wheel.` : w.magazine ? `${w.name}: you take its ammo.` : `${w.name}: you've already got one.`);
      }
      const found = pickUpCash(cashDrops, wallet, me.x, me.z, 1.0);
      if (found > 0) overlay.say(`Picked up £${found}.`);
      for (const id of collect(pickups.filter((p) => !!p.indoors === !!indoors), me.x, me.z, 0.9)) {
        habit.stash[id] += 1;
        overlay.say(`Picked up: ${substance(id).name}`);
      }
    }
    pickups.forEach((p, i) => {
      if (p.taken) {
        packets.setMatrixAt(i, spin.makeScale(0, 0, 0));
        return;
      }
      const y = (p.y !== undefined ? p.y - 0.2 : Math.max(world.groundHeight(p.x, p.z), SEA_LEVEL)) + 0.35 + Math.sin(now / 400 + i) * 0.08;
      spin.makeRotationY(now / 700 + i).setPosition(p.x, y, p.z);
      packets.setMatrixAt(i, spin);
    });
    packets.instanceMatrix.needsUpdate = true;
    let n = 0;
    for (const d of cashDrops) {
      if (d.taken || n >= 256) continue;
      spin.makeRotationY(d.amount).setPosition(d.x, Math.max(world.groundHeight(d.x, d.z), SEA_LEVEL) + 0.05, d.z);
      notes.setMatrixAt(n++, spin);
    }
    notes.count = n;
    notes.instanceMatrix.needsUpdate = true;

    if (minimap.visible() || minimap.bigOpen()) {
      const marks: MapMarker[] = [];
      for (const pub of PUBS) {
        const b = world.buildings.find((x) => x.id === pub.building);
        if (b?.door) marks.push({ x: b.door[0], z: b.door[1], colour: "#e0a020", size: 4, shape: "pint", label: pub.name });
      }
      for (const p of pickups) if (!p.taken) marks.push({ x: p.x, z: p.z, colour: PACKET_CSS[p.id], size: 2.5 });
      for (const p of weaponPickups) if (!p.taken) marks.push({ x: p.x, z: p.z, colour: "#ff3b3b", size: 3, shape: "weapon" });
      for (const d of cashDrops) if (!d.taken) marks.push({ x: d.x, z: d.z, colour: "#7ee07a", size: 2.5, shape: "square" });
      for (const b of bikes) if (b.mesh.visible) marks.push({ x: b.x, z: b.z, colour: "#5ab0ff", size: 2.5, shape: "bike" });
      for (const b of busStops) marks.push({ x: b.x, z: b.z, colour: "#ffd23f", size: 3, shape: "square" });
      marks.push({ x: APRON.x, z: APRON.z - 60, colour: "#9fe3ff", size: 0.1, label: "Llanbedr Airfield" });
      for (const f of fleet) if (!f.craft.wrecked && f.craft.grounded) marks.push({ x: f.craft.x, z: f.craft.z, colour: "#9fe3ff", size: 4.5, shape: "plane" });
      for (const c of coaches) if (!c.done) marks.push({ x: c.mesh.position.x, z: c.mesh.position.z, colour: "#c8102e", size: 4, shape: "square" });
      for (const i of dealers) {
        const p = pedestrians[i];
        if (!p || p.down) continue;
        const at = pedestrianPose(p, walkGraph);
        marks.push({ x: at.x, z: at.z, colour: "#c8ff3c", size: 4, shape: "diamond" });
      }
      for (const a of pedestrians) {
        if (!a.police || a.down) continue;
        const at = pedestrianPose(a, walkGraph);
        marks.push({ x: at.x, z: at.z, colour: "#1c3fb0", size: 3.5, shape: "pig" });
      }
      if (rail) {
        for (const st of rail.stations) marks.push({ x: st.x, z: st.z, colour: "#ffffff", size: 3, shape: "square", label: st.name });
        trains.forEach((tr, k) => {
          if (tr.done) return; // its run is over
          const p = trainPose(k, 0);
          marks.push({ x: p.x, z: p.z, colour: "#f2c21a", size: 4, shape: "diamond" });
        });
      }
      for (const p of trafficPoses) marks.push({ x: p.x, z: p.z, colour: "#c9ccd0", size: 2 });
      for (const f of flights) if (f.mesh.visible) marks.push({ x: f.plane.x, z: f.plane.z, colour: "#ffffff", size: 3.5, shape: "plane" });
      const car = controls.car();
      if (car && controls.mode() !== "drive") marks.push({ x: car.x, z: car.z, colour: "#d02a30", size: 3, shape: "square" });
      // the maps turn with the camera, whatever you're in (on foot, driving, cycling, flying, on a train):
      // the camera's own look, not the on-foot look (which stands still while the aircraft's camera flies)
      camera.getWorldDirection(MAP_LOOK);
      const mapHeading = Math.hypot(MAP_LOOK.x, MAP_LOOK.z) > 0.05 ? Math.atan2(-MAP_LOOK.x, -MAP_LOOK.z) : controls.heading();
      // and centre on you: in the air that's the aircraft, not the chase camera behind it
      const me = controls.mode() === "pilot" ? { x: ownPlane.x, y: ownPlane.y, z: ownPlane.z } : controls.player();
      minimap.draw(me, mapHeading, marks);
      minimap.drawBig(me, mapHeading, marks);
    }
    const have = carried();
    const nearDealer = controls.mode() === "walk" ? nearestDealer(controls.player().x, controls.player().z) : undefined;
    // the hints along the bottom: worked out ten times a second, not every frame
    if (now >= hintsAt) {
    hintsAt = now + 100;
    const dealerLine =
      nearDealer === undefined
        ? ""
        : `E: buy ${substance(dealerOffer(nearDealer)).name} from the dealer, £${PRICES[dealerOffer(nearDealer)]}${wallet.cash === 0 ? " (or one free with no cash)" : ""}`;
    const on = habit.active.map((a) => `${substance(a.id).name}${a.down ? " (coming down)" : ""} ${Math.ceil(a.left)}s`);
    overlay.setItems(
      [have.length ? `Holding: ${have[chosen % have.length].name} ×${habit.stash[have[chosen % have.length].id]} (T to change, G to take)` : "", on.join(" · ")]
        .concat(dealerLine)
        .concat(drunk.units >= 0.5 ? `Drink: ${drunk.units.toFixed(1)} units${drunkWobble(drunk) > 0.5 ? " (steaming)" : drunkWobble(drunk) > 0 ? " (merry)" : ""}` : "")
        .concat(atBar() && !ordering ? "C: order at the bar" : "")
        .concat(nearOwnPlane() ? "E: fly your aircraft" : "")
        .concat(nearestBike() ? "E: ride the bicycle" : "")
        .concat(controls.mode() === "walk" && !indoors && trafficPoses.some((p) => Math.hypot(p.x - controls.player().x, p.z - controls.player().z) < STEAL_REACH) ? "E: take the car (a crime if seen)" : "")
        .concat(controls.mode() === "walk" && Math.hypot(controls.player().x - RESERVOIR_GATE.x, controls.player().z - RESERVOIR_GATE.z) < 3.5 ? gateHint(reservoirGate) : "")
        .concat((() => {
          const k = boardableTrain();
          if (k === undefined || k < 0) return riding ? "On the train" : "";
          const t = trains[k].t;
          return `E: board the train to ${nextStation({ ...t, along: t.along + t.dir * 2 })?.name ?? "the end of the line"} (£3.50)`;
        })())
        .filter(Boolean)
        .map(t)
        .join("   "),
    );
    }

    // the clock, the weather and the light
    stepClock(clock, dt * (god.on ? god.timeScale : 1));
    if (god.on && god.weather !== "any") {
      weather.kind = weather.next = god.weather;
      weather.blend = 1;
      weather.left = 9999;
    }
    stepWeather(weather, dt, Math.random);
    // natural disasters: a one-in-a-hundred chance each game hour
    {
      const nowMin = gameMinute();
      const hour = Math.floor(nowMin / 60);
      if (hour !== disasterHour) {
        disasterHour = hour;
        if (!disaster) {
          const d = rollDisaster(Math.random, nowMin);
          if (d) startDisaster(d);
        }
      }
      const I = disaster ? intensityOf(disaster, nowMin) : 0;
      if (disaster && nowMin > disaster.start + disaster.length) {
        overlay.say(disaster.kind === "surge" ? "The water's going down." : disaster.kind === "gale" ? "The wind's dropping." : "The ground's still at last.");
        disaster = undefined;
      }
      floodRise = disaster?.kind === "surge" ? 3 * I : 0;
      sea.position.y = SEA_LEVEL + floodRise;
      if (disaster?.kind === "gale" && I > 0) {
        weather.kind = weather.next = "rain";
        weather.blend = 1;
        weather.left = Math.max(weather.left, 60);
        // gusts shove the car about
        const car = controls.car();
        if (car && controls.mode() === "drive") {
          const gust = Math.sin(now / 700) * Math.sin(now / 2300) * 2.5 * I;
          car.x += gust * dt;
        }
        // lightning
        if (Math.random() < dt * 0.25 * I) lightningUntil = now + 120;
      }
      if (disaster?.kind === "earthquake" && I > 0) {
        quake = 0.35 * I;
        const car = controls.car();
        if (car && controls.mode() === "drive") car.damage = Math.min(99, car.damage + dt * 4 * I);
        habit.sanity = Math.max(0, habit.sanity - dt * 1.5 * I);
      } else quake = 0;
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
    skyLight.intensity = light.ambient * 0.5;
    fogColour.copy(daySky).lerp(greySky, Math.min(1, light.fog * 900)).lerp(nightSky, light.night);
    (scene.fog as THREE.FogExp2).color.copy(fogColour);
    (scene.fog as THREE.FogExp2).density = light.fog * (1 + light.night * 0.5);
    renderer.toneMappingExposure = (0.9 + 0.2 * light.night) * (now < lightningUntil ? 3.5 : 1); // let the eye adjust a little at night; lightning lights everything
    if (quake > 0) {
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
      carKind = nextCar?.kind ?? carKindFor(Math.random());
      setCarShape(carMesh, CAR_KINDS[carKind].scale);
      setCarPaint(carMesh, nextCar?.colour ?? 0xb4202a);
      nextCar = undefined;
    }
    const carLine = controls.mode() === "pilot"
      ? `\nYour ${AIRCRAFT[ownPlane.kind].name} · ${Math.round(ownPlane.speed * 1.944)} kn · ${Math.round((ownPlane.y - airGround(ownPlane.x, ownPlane.z)) * 3.281)} ft · throttle ${Math.round(ownPlane.throttle * 100)}%`
      : controls.mode() === "drive" && myCar ? `\n${carYear} ${cycling ? "bicycle" : CAR_KINDS[carKind].name} · ${myCar.damage >= 100 ? "wrecked" : `damage ${Math.round(myCar.damage)}%`}` : "";
    clockEl.textContent = `${t(district)}${tLines(carLine)}\n${t(dateText(clock.day))}\n${clockText(clock.minutes)} · ${t({ clear: "Clear", cloudy: "Cloudy", rain: "Rain", fog: "Fog" }[weather.blend >= 1 ? weather.kind : weather.next])}${light.night > 0.5 ? `\n${t(lunar.name)}` : ""}`;

    pools.ground.mesh.visible = pools.glow.mesh.visible = light.lampsOn && !indoors;
    if (light.lampsOn) {
      pools.ground.mat.opacity = 0.25 + 0.3 * light.night;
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
      const fall = 14 * dt;
      for (let i = 0; i < DROPS; i++) {
        let y = rainPos[i * 6 + 1] - fall;
        if (y < -15) y += 30;
        rainPos[i * 6 + 1] = y;
        rainPos[i * 6 + 3] = rainPos[i * 6];
        rainPos[i * 6 + 4] = y + 0.6;
        rainPos[i * 6 + 5] = rainPos[i * 6 + 2];
      }
      rainLines.position.set(c.x, c.y, c.z);
      rainGeo.attributes.position.needsUpdate = true;
    }

    // traffic: keep the numbers to the time of day, then drive
    {
      const me = controls.player();
      const want = Math.min(traffic.length + 3, Math.round(MAX_TRAFFIC * densityAt(clock.minutes) * (god.on ? god.traffic : 1)), MAX_TRAFFIC);
      for (let i = traffic.length - 1; i >= 0; i--) {
        const p = vehiclePose(traffic[i], driveGraph);
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        const seen = Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 200;
        if (d > TRAFFIC_NEAR || (traffic.length > want + 2 && d > 250 && !seen)) traffic.splice(i, 1);
      }
      if (now / 1000 > trafficSpawnAt && traffic.length < want && driveNodes.length) {
        trafficSpawnAt = now / 1000 + 0.4;
        // a road point 180-550 m off: drawn from the tiles round about (the whole map is far too big to
        // pick from at random), a few tries
        const tx = Math.floor(me.x / 256), tz = Math.floor(me.z / 256);
        const near: number[][] = [];
        for (let i = tx - 3; i <= tx + 3; i++) for (let j = tz - 3; j <= tz + 3; j++) {
          const list = driveNodesByTile.get(`${i}_${j}`);
          if (list) near.push(list);
        }
        for (let tries = 0; tries < 6 && near.length; tries++) {
          const list = near[Math.floor(Math.random() * near.length)];
          const n = list[Math.floor(Math.random() * list.length)];
          const d = Math.hypot(driveGraph.x(n) - me.x, driveGraph.z(n) - me.z);
          if (d > 180 && d < 550) {
            const next = driveGraph.neighbours(n);
            const v = spawnVehicle(driveGraph, n, next[Math.floor(Math.random() * next.length)], Math.random);
            v.kind = carKindFor(Math.random());
            traffic.push(v);
            break;
          }
        }
      }
      const inTheWay: { x: number; z: number }[] = [];
      for (const a of pedestrians) {
        if (a.down) continue;
        const at = pedestrianPose(a, walkGraph);
        if (Math.hypot(at.x - me.x, at.z - me.z) < TRAFFIC_NEAR) inTheWay.push(at);
      }
      if (controls.mode() === "walk") inTheWay.push(me);
      const car = controls.car();
      if (car) inTheWay.push({ x: car.x, z: car.z });
      stepTraffic(traffic, driveGraph, dt, Math.random, inTheWay);
      trafficPoses = traffic.map((v) => vehiclePose(v, driveGraph));
      const meshes = trafficMeshes();
      trafficPoses.forEach((p, i) => {
        T_Q.setFromAxisAngle(T_UP, p.heading);
        const sc = CAR_KINDS[traffic[i].kind ?? "hatchback"].scale;
        T_M4.compose(T_POS.set(p.x, Math.max(world.groundHeight(p.x, p.z), SEA_LEVEL), p.z), T_Q, T_ONE.set(sc[0], sc[1], sc[2]));
        for (const m of meshes) m.setMatrixAt(i, T_M4);
        trafficBody.setColorAt(i, T_COLOUR.setHex(traffic[i].colour));
      });
      for (const m of meshes) {
        m.count = traffic.length;
        m.instanceMatrix.needsUpdate = true;
      }
      if (trafficBody.instanceColor) trafficBody.instanceColor.needsUpdate = true;
      headlightMat.emissive.setHex(light.lampsOn ? 0xfff0c0 : 0x000000);
      headlightMat.emissiveIntensity = light.lampsOn ? 3 : 0;
    }

    if (!indoors) updateGlimpses(now);
    {
      // where you and the car were this frame, for the reservoir boundary next frame
      const me = controls.player();
      lastWalkerAt = { x: me.x, z: me.z };
      const car = controls.car();
      lastCarAt = car ? { x: car.x, z: car.z } : undefined;
      // the gate swings to where it's set
      const want = reservoirGate.open ? -1.75 : 0;
      gateLeaf.rotation.y += (want - gateLeaf.rotation.y) * Math.min(1, dt * 3);
      // leave it open or unlocked and walk off: a reminder, once
      const away = Math.hypot(me.x - RESERVOIR_GATE.x, me.z - RESERVOIR_GATE.z) > 30 && !inReservoir(me.x, me.z);
      if (away && !reservoirGate.locked && !gateLeftWarned) {
        gateLeftWarned = true;
        overlay.say(reservoirGate.open ? "You've left the reservoir gate open." : "You've left the reservoir gate unlocked.");
      }
    }

    // bus stops, and whoever's waiting at the one you've come to
    buildStops();
    if (controls.mode() === "walk") {
      const me = controls.player();
      const stop = nearestStop(me.x, me.z, 6);
      const hour = Math.floor(((clock.day ?? 0) * 1440 + clock.minutes) / 60);
      if (stop && stop.spokeHour !== hour) {
        stop.spokeHour = hour;
        const e = ENCOUNTERS[(hour * 7 + Math.round(stop.x)) % ENCOUNTERS.length];
        if (e.cash && wallet.cash + e.cash >= 0) wallet.cash += e.cash;
        if (e.sanity) habit.sanity = Math.min(100, habit.sanity + e.sanity);
        overlay.say(`At the bus stop: "${e.say}"${e.cash ? (e.cash > 0 ? ` (+£${e.cash})` : ` (-£${-e.cash})`) : ""}  ·  J for the timetable`);
      }
    }

    // the timetable: send out what's due; coaches for the cancelled ones
    if (rail) {
      const day = clock.day ?? 0;
      const services = servicesFor(day, rail);
      for (const svc of services) {
        const leaves = svc.depart + svc.delay;
        const runFor = (timeAt(svc, rail, svc.dir === 1 ? rail.stations[rail.stations.length - 1].name : rail.stations[0].name) ?? svc.depart) - svc.depart;
        if (sent.has(svc.id) || clock.minutes < leaves || clock.minutes > leaves + runFor) continue;
        sent.add(svc.id);
        const minutesIn = clock.minutes - leaves; // already on its way when the game began
        if (!svc.replaced) {
          const startAlong = svc.dir === 1 ? 0 : rail.length;
          const along = Math.min(rail.length, Math.max(0, startAlong + svc.dir * minutesIn * 2 * LINE_SPEED * 0.8));
          const slot = trains.find((x) => x.done);
          if (slot) {
            Object.assign(slot.t, newTrain(along, svc.dir));
            slot.done = false;
            slot.service = svc.id;
            slot.cars.forEach((c) => (c.visible = true));
          } else trains.push({ t: newTrain(along, svc.dir), cars: [buildTrainCar(true), buildTrainCar(false)], service: svc.id });
        } else if (minutesIn < 30) {
          // a rail replacement coach, by road from station to station
          const order = svc.dir === 1 ? rail.stations : [...rail.stations].reverse();
          const path: { x: number; z: number }[] = [];
          const stops: number[] = [];
          for (let i = 0; i + 1 < order.length; i++) {
            const leg = routeBetween(driveGraph, order[i], order[i + 1]);
            if (!leg) continue;
            if (path.length) leg.shift();
            path.push(...leg);
            stops.push(path.length - 1);
          }
          if (path.length > 1) {
            const slot = coaches.find((c) => c.done);
            const coach = slot ?? { mesh: buildCoach(), path, leg: 0, at: 0, wait: 0, stops, service: svc.id };
            Object.assign(coach, { path, leg: 0, at: 0, wait: 20, stops, service: svc.id, done: false });
            coach.mesh.visible = true;
            if (!slot) coaches.push(coach);
          }
        }
      }
      // the coaches drive on, waiting a while at each station
      for (const c of coaches) {
        if (c.done) continue;
        if (c.wait > 0) {
          c.wait -= dt;
        } else {
          let move = COACH_SPEED * dt;
          while (move > 0 && c.leg + 1 < c.path.length) {
            const a = c.path[c.leg], b = c.path[c.leg + 1];
            const len = Math.hypot(b.x - a.x, b.z - a.z);
            if (c.at + move < len) {
              c.at += move;
              move = 0;
            } else {
              move -= len - c.at;
              c.leg++;
              c.at = 0;
              if (c.stops.includes(c.leg)) {
                c.wait = 20;
                break;
              }
            }
          }
          if (c.leg + 1 >= c.path.length) {
            c.done = true;
            c.mesh.visible = false;
          }
        }
        if (!c.done) {
          const a = c.path[c.leg], b = c.path[Math.min(c.leg + 1, c.path.length - 1)];
          const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          const x = a.x + ((b.x - a.x) * c.at) / len, z = a.z + ((b.z - a.z) * c.at) / len;
          const side = laneOffset(6.5);
          const h = Math.atan2(-(b.x - a.x), -(b.z - a.z));
          c.mesh.position.set(x + Math.cos(h) * side, Math.max(world.groundHeight(x, z), SEA_LEVEL), z - Math.sin(h) * side);
          c.mesh.rotation.y = h;
        }
      }
      // the departure boards, redrawn when what they say changes (checked once a second)
      const boardsDue = now >= boardsAt;
      if (boardsDue) boardsAt = now + 1000;
      for (const b of boardsDue ? boards : NO_BOARDS) {
        const rows = boardFor(b.name, clock.minutes, day, rail, 3);
        const text = rows.map((r) => `${hhmm(r.due)} ${r.to} ${r.status}`).join("|");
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
          g.fillText(`${hhmm(r.due)} ${r.to.slice(0, 16)}`, 16, 96 + i * 56);
          g.fillStyle = r.status === "On time" ? "#7ee07a" : "#ff6b4a";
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
    if (rail) {
      const me = controls.player();
      trains.forEach((tr, k) => {
        const { t, cars } = tr;
        if (tr.done) return;
        const ev = stepTrain(t, rail!, dt);
        // at the end of the line, its run is over: the slot waits for the next service
        if (!t.at && t.waiting > 0 && (t.along <= 0.5 || t.along >= rail!.length - 0.5) && riding?.train !== k && t.waited > 0) {
          tr.done = true;
          cars.forEach((c) => (c.visible = false));
          return;
        }
        cars.forEach((g, c) => {
          const p = trainPose(k, c);
          g.position.set(p.x, Math.max(world.railHeight(p.x, p.z), SEA_LEVEL) + 0.3, p.z);
          g.rotation.y = p.heading;
          const w = g.getObjectByName("trainWindows") as THREE.Mesh;
          (w.material as THREE.MeshStandardMaterial).emissive.setHex(light.lampsOn ? 0xffe0a0 : 0x000000);
          (w.material as THREE.MeshStandardMaterial).emissiveIntensity = light.lampsOn ? 0.6 : 0;
        });
        if (riding?.train === k) {
          if (ev?.arrived) {
            // off on the platform side, beside the train
            const p = trainPose(k, 0);
            const st = rail!.stations.find((s) => s.name === ev.arrived)!;
            const rx = Math.cos(p.heading);
            const rz = -Math.sin(p.heading);
            const side = Math.sign((st.x - p.x) * rx + (st.z - p.z) * rz) || 1;
            riding = undefined;
            figure.visible = true;
            controls.respawn(p.x + rx * side * 3.2, p.z + rz * side * 3.2);
            overlay.say(`${ev.arrived}. You get off the train.`);
          } else {
            const p = trainPose(k, 1);
            controls.respawn(p.x, p.z); // you ride in the back car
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
              combat.hurt(100, now / 1000, "Hit by a train");
              overlay.say("You were hit by a train.");
            }
          }
        }
      });
    }

    // your aircraft
    {
      const secs = now / 1000;
      if (controls.mode() === "pilot" && !ownPlane.wrecked) {
        let ev = stepAircraft(ownPlane, controls.flightInput(), dt, airGround);
        // flying into a building, low down, is a crash too; on the ground it stops you (a crash if fast)
        if (!ownPlane.wrecked && obstacles && ownPlane.y - airGround(ownPlane.x, ownPlane.z) < 14) {
          const c = resolve(ownPlane.x, ownPlane.z, 2, obstacles);
          if (Math.hypot(c.x - ownPlane.x, c.z - ownPlane.z) > 0.3) {
            if (ownPlane.grounded && ownPlane.speed < 12) {
              ownPlane.x = c.x;
              ownPlane.z = c.z;
              ownPlane.speed = 0;
            } else {
              ownPlane.wrecked = true;
              ev = "crash";
            }
          }
        }
        // touching down on water isn't a landing: it's ditching
        if (ev === "landed" && wet(ownPlane.x, ownPlane.z)) {
          ownPlane.wrecked = true;
          ev = "crash";
        }
        if (ev === "takeoff") overlay.say("Airborne.");
        if (ev === "landed") overlay.say("Down safely.");
        if (ev === "crash") {
          const e = entryOf(ownPlane);
          if (e) e.wreckedAt = secs;
          explode(ownPlane.x, ownPlane.y, ownPlane.z, secs);
          controls.setPiloting(besideOwnPlane());
          combat.hurt(100, secs, "Crashed the plane");
        } else {
          // the chase camera, behind and a little above
          const h = ownPlane.heading, pt = ownPlane.pitch;
          const fx = -Math.sin(h) * Math.cos(pt), fy = Math.sin(pt), fz = -Math.cos(h) * Math.cos(pt);
          const back = Math.max(16, AIRCRAFT[ownPlane.kind].length * 1.4), up = Math.max(4.5, AIRCRAFT[ownPlane.kind].length * 0.25);
          camera.position.set(ownPlane.x - fx * back, ownPlane.y + up - fy * back, ownPlane.z - fz * back);
          camera.position.y = Math.max(camera.position.y, airGround(camera.position.x, camera.position.z) + 1.5);
          camera.up.set(Math.sin(ownPlane.roll) * 0.25 * Math.cos(h), 1, -Math.sin(ownPlane.roll) * 0.25 * Math.sin(h)).normalize();
          camera.lookAt(ownPlane.x + fx * 30, ownPlane.y + fy * 30 + 1, ownPlane.z + fz * 30);
          camera.up.set(0, 1, 0);
        }
      }
      // aircraft bailed out of fly on, nose dropping, banking, until they hit something
      for (const a of unpiloted) {
        if (a.wrecked) {
          unpiloted.delete(a);
          continue;
        }
        let ev = stepAircraft(a, { throttle: -0.3, pitch: -0.12, roll: 0.15, yaw: 0 }, dt, airGround);
        if (obstacles && a.y - airGround(a.x, a.z) < 14 && Math.hypot(resolve(a.x, a.z, 2, obstacles).x - a.x, resolve(a.x, a.z, 2, obstacles).z - a.z) > 0.3) ev = "crash";
        if (ev === "landed" || ev === "crash" || a.grounded) {
          a.wrecked = true;
          unpiloted.delete(a);
          explode(a.x, a.y, a.z, secs);
          const me = controls.player();
          if (Math.hypot(me.x - a.x, me.z - a.z) < 15 && Math.abs(me.y - a.y) < 10) combat.hurt(100, secs, "Your own plane came down on you");
        }
      }
      canopy.visible = controls.parachuting();
      // wrecks are cleared away after a minute
      for (let i = fleet.length - 1; i >= 0; i--) {
        const f = fleet[i];
        if (f.craft.wrecked && f.wreckedAt === undefined) f.wreckedAt = secs;
        if (f.craft.wrecked && secs - (f.wreckedAt ?? secs) > 60) {
          scene.remove(f.mesh);
          fleet.splice(i, 1);
        }
      }
      // never short of aircraft: while there are fewer than a few standing ready, another is wheeled out to
      // an empty spot every little while
      const flying = controls.mode() === "pilot" ? ownPlane : undefined;
      const atSpot = (f: Parked) => parkingSlots.some((sp) => Math.hypot(f.craft.x - sp.x, f.craft.z - sp.z) < 15);
      const ready = fleet.filter((f) => f.craft !== flying && !f.craft.wrecked && f.craft.grounded && atSpot(f)).length;
      if (ready < KEEP_READY && secs - lastRestock > RESTOCK_EVERY) {
        const free = parkingSlots.find((sp) => !fleet.some((f) => Math.hypot(f.craft.x - sp.x, f.craft.z - sp.z) < 12));
        if (free) {
          lastRestock = secs;
          // a dozen at most: the oldest left far away goes first
          if (fleet.length >= FLEET_MAX) {
            const me = controls.player();
            const k = fleet.findIndex((f) => f.craft !== flying && Math.hypot(f.craft.x - me.x, f.craft.z - me.z) > 300);
            if (k >= 0) {
              scene.remove(fleet[k].mesh);
              fleet.splice(k, 1);
            }
          }
          wheelOut(free);
        }
      }
      for (const f of fleet) {
        const a = f.craft;
        if (a.wrecked) {
          // down: burnt and broken where it hit, on the ground (not hanging where it stopped, in one piece)
          if (!f.mesh.userData.downed) {
            f.mesh.userData.downed = true;
            groundWreck(f.mesh, a.x, a.z, a.heading, Math.round(a.x * 3 + a.z), a.kind);
            fires.push({ x: a.x, y: airGround(a.x, a.z), z: a.z, until: secs + 45 });
          }
          continue;
        }
        f.mesh.position.set(a.x, a.y, a.z);
        f.mesh.rotation.set(a.pitch, a.heading, -a.roll);
      }
    }

    // planes
    const secs = now / 1000;
    const me3 = controls.player();
    const meY = controls.mode() === "fly" ? camera.position.y : me3.y;
    for (const f of flights) {
      if (secs < f.waitUntil) continue;
      const ev = stepPlane(f.plane, dt, { x: me3.x, y: meY, z: me3.z }, (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL));
      f.mesh.visible = f.plane.phase !== "wreck" && f.plane.phase !== "landed";
      f.mesh.position.set(f.plane.x, f.plane.y + AIRCRAFT[f.plane.kind].gear, f.plane.z);
      f.mesh.rotation.set(f.plane.phase === "dive" ? -0.5 : 0, f.plane.heading, 0);
      if (ev === "crash") {
        explode(f.plane.x, f.plane.y, f.plane.z, secs);
        leaveWreck(f.plane.x, f.plane.z, f.plane.heading, secs, f.plane.kind);
        if (Math.hypot(f.plane.x - me3.x, f.plane.z - me3.z) < 15) {
          combat.hurt(100, secs, "A plane came down on you");
          overlay.say("A plane came down on top of you.");
        }
        for (const a of pedestrians) {
          const at = pedestrianPose(a, walkGraph);
          if (Math.hypot(at.x - f.plane.x, at.z - f.plane.z) < 12) damage(a, 200, { x: f.plane.x, z: f.plane.z }, walkGraph);
        }
      }
      if (f.plane.phase === "landed" || f.plane.phase === "wreck") {
        f.plane = newFlight(0, Math.random);
        f.mesh = flightMesh(f);
        f.waitUntil = secs + (ev === "crash" ? 45 : 8);
        f.mesh.visible = false;
      }
    }
    stepWrecks(dt, secs);
    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i];
      const age = secs - b.born;
      b.mesh.scale.setScalar(2 + age * 14);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - age * 0.6);
      b.light.intensity = Math.max(0, 60 - age * 50);
      if (age > 1.6) {
        scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        b.light.intensity = 0; // back to the pool
        blasts.splice(i, 1);
      }
    }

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

    combat.update(dt, now / 1000);
    stepPedestrians(pedestrians, walkGraph, dt, (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL), (x, z) => (obstacles ? resolve(x, z, 0.3, obstacles) : { x, z }));
    pedGrid = poseGrid(pedestrians, walkGraph, pedGrid); // where everyone is, once a frame (its arrays reused)
    const moved = Number.isNaN(lastFigure.x) ? 0 : Math.hypot(figure.position.x - lastFigure.x, figure.position.z - lastFigure.z);
    lastFigure.copy(figure.position);
    if (moved < 3) stride = strideAfter(stride, moved);
    player.animate(moved > 1e-4 ? stride : 0);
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
    if (gfx.direct) renderer.render(scene, camera);
    else {
      composer.render();
      // a graphics error in the first frames (the effects pass not supported here): draw directly from now on
      if (renderChecks < 5) {
        renderChecks++;
        const err = renderer.getContext().getError();
        if (err !== 0) {
          gfx = { ...gfx, direct: true };
          applyGraphics();
          overlay.say("This device can't run the effects pass; drawing the scene directly (Video Settings, Rendering).");
        }
      }
    }

    frames++;
    if (now - windowStart >= 500) {
      const ms = (now - windowStart) / frames;
      const { e, n } = worldToBng(camera.position.x, camera.position.z, manifest.origin);
      overlay.setCombat({ ...combat.view(), sanity: habit.sanity, cash: wallet.cash });
      overlay.setStats(1000 / ms, ms, e, n, camera.position.y, controls.mode(), renderer.info.render.triangles, controls.mph(), peopleNear);
      frames = 0;
      windowStart = now;
    }
  };
  // One subsystem going wrong must not freeze the screen: log it (once per kind of error), and still draw
  const frameErrors = new Set<string>();
  // the splash (index.html) fades out once the world is up and the first frame is drawn
  const splash = document.getElementById("splash");
  let splashGone = false;
  renderer.setAnimationLoop((now) => {
    if (!splashGone && splash) {
      splashGone = true;
      requestAnimationFrame(() => {
        splash.style.opacity = "0";
        setTimeout(() => splash.remove(), 900);
      });
    }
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
