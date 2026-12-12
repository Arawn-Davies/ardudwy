import * as THREE from "three";
import { parseStartView } from "./camera/startView";
import { createOverlay, showFatal } from "./debug/overlay";
import { MAX_POLICE, createCombat } from "./combat/session";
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
} from "./npc/pedestrians";
import { GROUND_SURFACE, ROAD_SURFACE } from "./player/car";
import { buildCarMesh } from "./player/carMesh";
import { attachControls } from "./player/controls";
import { updateVisibility } from "./world/chunks";
import { type ObstacleIndex, buildObstacleIndex, resolve } from "./world/obstacles";
import { type RoadIndex, buildRoadIndex, onRoad } from "./world/roadIndex";
import { worldToBng } from "./world/coords";
import { loadManifest } from "./world/manifest";
import { loadWorld } from "./world/world";

const WORLD_URL = "world/";
const MAX_RENDER_WIDTH = 1920;
const MAX_RENDER_HEIGHT = 1080;
const SKY = 0xa9c1d6;
const PEDESTRIANS = 600; // people walking the streets and paths
const PEDESTRIAN_RANGE = 500; // metres within which they are drawn
const SEA_LEVEL = 0.4; // placeholder sea until the real one (spec step 5)
// Start south-west of the castle, level with its towers, looking north-east at it.
const DEFAULT_START = { x: -250, z: 250, y: 75, yaw: -Math.PI / 4, pitch: -0.05 };

async function fetchBuf(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.arrayBuffer();
}

async function start(): Promise<void> {
  if (!document.createElement("canvas").getContext("webgl2")) {
    showFatal("This game needs WebGL 2, which this browser does not provide.");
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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.FogExp2(SKY, 0.000028);
  scene.add(new THREE.HemisphereLight(0xcfe3f5, 0x5a5a4a, 1.0));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(-1, 0.8, 1); // from the south-west
  scene.add(sun);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(200000, 200000),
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
  let stride = 0;
  const lastFigure = new THREE.Vector3(NaN, 0, 0);
  const carMesh = buildCarMesh();
  scene.add(carMesh);
  let obstacles: ObstacleIndex | undefined;
  let roadIndex: RoadIndex | undefined;
  let crowd: { pedestrians: Pedestrian[]; graph: WalkGraph } | undefined;
  const ON_FOOT = 1; // metres: bodies narrower than this are people, who cannot walk through each other
  const controls = attachControls(
    camera,
    canvas,
    figure,
    carMesh,
    START,
    (x, z) => floorAt(x, z),
    (x, z, radius) => {
      const clear = obstacles ? resolve(x, z, radius, obstacles) : { x, z };
      if (!crowd || radius >= ON_FOOT) return clear;
      return avoidPedestrians(clear.x, clear.z, radius, crowd.pedestrians, crowd.graph);
    },
    (x, z) => (roadIndex && onRoad(x, z, roadIndex) ? ROAD_SURFACE : GROUND_SURFACE),
  );
  const overlay = createOverlay(manifest.attribution);

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, MAX_RENDER_WIDTH / w, MAX_RENDER_HEIGHT / h),
    );
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();

  const world = await loadWorld(manifest, WORLD_URL, fetchBuf);
  scene.add(world.group);
  floorAt = (x, z) => Math.max(world.floorHeight(x, z), SEA_LEVEL);
  obstacles = buildObstacleIndex(world.solid, manifest.tileSize);

  const walkGraph = buildWalkGraph(world.roads);
  const pedestrians: Actor[] = spawnPedestrians(walkGraph, PEDESTRIANS, 2026).map((p) => ({ ...p, health: 100 }));
  const figures = createCrowd(pedestrians.length + MAX_POLICE);
  scene.add(figures.group);
  crowd = { pedestrians, graph: walkGraph };
  const combat = createCombat({
    scene,
    camera,
    actors: pedestrians,
    graph: walkGraph,
    crowd: figures,
    groundHeight: (x, z) => Math.max(world.groundHeight(x, z), SEA_LEVEL),
    obstacles: () => obstacles,
    controls,
    respawnAt: { x: DEFAULT_START.x, z: DEFAULT_START.z },
    message: (text) => overlay.say(text),
  });
  canvas.addEventListener("mousedown", (e) => {
    if (e.button === 0 && document.pointerLockElement === canvas) combat.attack(performance.now() / 1000);
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Digit1") combat.select(1);
    if (e.code === "Digit2") combat.select(2);
  });
  if (import.meta.env.DEV) {
    // for checking things by hand while developing: where everyone is, as grid references
    (window as unknown as { ardudwyDebug: unknown }).ardudwyDebug = {
      figures,
      camera,
      controls,
      combat: () => combat,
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
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    controls.update(dt);
    updateVisibility(world.chunks, camera.position.x, camera.position.z);
    combat.update(dt, now / 1000);
    stepPedestrians(pedestrians, walkGraph, dt);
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
    renderer.render(scene, camera);

    frames++;
    if (now - windowStart >= 500) {
      const ms = (now - windowStart) / frames;
      const { e, n } = worldToBng(camera.position.x, camera.position.z, manifest.origin);
      overlay.setCombat(combat.view());
      overlay.setStats(1000 / ms, ms, e, n, camera.position.y, controls.mode(), renderer.info.render.triangles, controls.mph(), peopleNear);
      frames = 0;
      windowStart = now;
    }
  });
}

void start();
