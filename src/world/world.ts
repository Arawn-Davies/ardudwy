import { cutRailBed } from "./railBed";
import * as THREE from "three";
import { tileExtent } from "./tileExtent";
import { COVER_COLOURS, SEA_LEVEL, STRUCTURE_COLOUR } from "../shared/look";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cutGateway } from "./reservoir";
import { BARRIER_KINDS, type Barrier, buildBarbedWire, buildBarrierGeometry, buildPostAndRail, gateAdderJob, parseBarriers, roadOpenerJob, withBarbedWire } from "./barriers";
import { type Building, buildBuildingGeometries, canopySolids, isCanopy, parseBuildingsJob } from "./buildings";
import { type Chunk, ChunkList, free, groupByChunk, pointsByChunkJob, splitAtTiles } from "./chunks";
import { type LayoutStep, runSteps, spreadSteps } from "./layoutRun";
import { replaceFront } from "./arrays";
import { alignSpans } from "./spanGrade";
import { type BridgeLine, type Bridges, type Decks, bridgeGeometry, buildBridges, buildBridgesJob, buildSurface, deckAt, upOnDeck } from "./bridges";
import { PLATFORM_HEIGHT, PLATFORM_WIDTH, platformEnds, platformRise, withRamps } from "./railway";
import { decodeGrid, decodeHeights, sampleSurface } from "./heightmap";
import type { WorldManifest } from "./manifest";
import { type Road, type Surface, ROAD_LIFT, buildRoadGeometry, drawnAs, parseRoadsJob } from "./roads";
import { buildStructureGeometry, fillDropouts } from "./structures";
import { type CastleGrid, archOver, carveWalks, layStairs, refine } from "./castlePlan";
import { dressCastle } from "./castleDrawing";
import { MAX_STEPS, STEP_RISE, STEP_TREAD, doorSteps, doorWaysJob, doorsOf, buildFacadeGeometries, facadeLayout, wallHoles } from "./facades";
import { addSkins } from "./skins";
import { addToIndex, buildObstacleIndex, insideAny } from "./obstacles";
import { buildStreets, streetGroundJob } from "./streets";
import { glassMaterial } from "./glass";
import { buildingOnFloor } from "./storeys";
import { roadRoom, roadRoomJob } from "./roadRoom";
import { recentred } from "./recentre";
import { cutBox, cutPlanes } from "./groundCut";
import { mergePlantsJob } from "./mergePlants";
import { CellMarks } from "./cellMarks";
import { type Sector, SectorSet, farStride, groundStride, sectorKey } from "./sectors";
import { type WorldFiles, plainFiles } from "./joinedFiles";
import { sinkUnder } from "./sinkBackdrop";
import { splitTerracesJob } from "./terraces";
import { type Job, batches, finish } from "../shared/slices";
import { coverColourer, decodeCover } from "./landcover";
import { buildTerrainGeometry } from "./terrainMesh";
import { letGo } from "../render/letGo";
import { buildVegetationMesh, decodePlants } from "./vegetation";
import { type Water, WATER_LIFT, buildWaterGeometry, parseWater } from "./water";
import { WATER, addWaterLook } from "./waterLook";
import { detailWanted } from "./surfaces";
import { applyLook } from "./applyLook";
import { eryri } from "../render/eryri";
import { wetRoad } from "../render/atmosphere";
import { grove } from "./grove";
import { graphicsWanted } from "../ui/graphics";

/** Photographed materials where there's a browser to load them and the graphics are set high; made-up detail otherwise. */
// (ERYRI draws in its scans: photographed surfaces, whatever the Surfaces setting; render/eryri.ts)
const photos = () => typeof document !== "undefined" && detailWanted() && (graphicsWanted().surfaces === "photos" || eryri());
import { region } from "../region/active";
import { tileKey, tileOf, tileOrigin } from "./tileGrid";
import { usableAirfield } from "./usableAirfield";
export { usableAirfield };

/**
 * A building measured up from its floor (storeys.ts buildingOnFloor), its door no higher than its flight of steps
 * allows above the way it meets: the room straight out from the door, the flight's width, before a road, a pavement,
 * a path or public steps, as many treads as fit there over that way's edge. Its flight ends at the kerb (doorSteps
 * stops there), never across it, and reaches the ground where it does.
 */
/** The buildings drawn: all but those a region's landmark replaces (drawn instead; their footprints stay solid). */
export function withoutReplaced<B extends { id: number }>(list: B[], replaced: number[]): B[] {
  if (!replaced.length) return list;
  const gone = new Set(replaced);
  return list.filter((b) => !gone.has(b.id));
}

export function floorForDoor(roads: Road[], groundHeight: (x: number, z: number) => number, kerb = roadRoom(roads, 1, "every way")) {
  const reach = MAX_STEPS * STEP_TREAD + STEP_TREAD; // (as far as a flight can ever run)
  return <B extends Building>(b: B) => {
    const door = b.door ? doorsOf(b, groundHeight).door : undefined;
    if (!door) return buildingOnFloor(b, groundHeight);
    const { x, z, ux, uz, nx, nz, w } = door;
    const half = (w + 0.4) / 2;
    // (how far it is to a way from there, up to the metre the kerb's index looks; 0 on one)
    const clear = (o: number) => {
      let least = Infinity;
      for (const a of [-half, 0, half]) least = Math.min(least, kerb(x + ux * a + nx * o, z + uz * a + nz * o).room);
      return least;
    };
    // out 5 cm at a time, but over what's known to be clear in a stride: a town's doors were a second and a half's work
    let room = 0;
    for (let c = clear(0.05); room < reach && c > 0; c = clear(room + 0.05)) {
      const to = room + c - 0.05;
      do room += 0.05;
      while (room < reach && room < to);
    }
    if (room >= reach) return buildingOnFloor(b, groundHeight);
    // (over the lower of the ground at the kerb and a tread past it: a road falling away from the wall)
    const kerbGround = Math.min(groundHeight(x + nx * room, z + nz * room), groundHeight(x + nx * (room + STEP_TREAD), z + nz * (room + STEP_TREAD)));
    const top = kerbGround + Math.floor(room / STEP_TREAD + 1e-9) * STEP_RISE;
    return buildingOnFloor(b, groundHeight, () => top);
  };
}

export type Airfield = {
  runways: { points: number[]; width: number }[];
  taxiways: { points: number[]; width: number }[];
  aprons: number[][];
  hangars: number[][];
};

export type LoadResult = {
  group: THREE.Group;
  failed: { key: string; reason: string }[];
  /** ERYRI: paved roads darker and shinier in the rain, 0 dry to 1 pouring (render/atmosphere.ts). */
  setRoadWetness: (rain: number) => void;
  /** Height of the drawn ground under a world position: detailed tiles, else the backdrop, else 0. */
  groundHeight: (x: number, z: number) => number;
  /**
   * The lowest a viewer may stand: the drawn ground, except that just outside
   * the detailed tiles (where the backdrop is lowered beneath them) it never
   * drops below the tiles' edge.
   */
  /** The floor at (x, z) (decks, platforms, the ground); for someone at height `y`, a bridge's deck over a way
   * passing under it if they're up on it. */
  floorHeight: (x: number, z: number, y?: number) => number;
  /** Whether tile (tx, tz)'s detailed heights are in (or failed, or the world has no coarse level). */
  detailed: (tx: number, tz: number) => boolean;
  /** Read any tile's detailed heights there and then, from here on (the native bake's: see loadWorld). */
  readGround: (read: (url: string) => ArrayBuffer | undefined) => void;
  /** Roads, buildings and plants, one piece per tile-sized area, each with its draw distance. */
  chunks: Chunk[];
  /** The buildings and the castle's columns, as blocks: footprints (flattened x, z corners)... */
  solid: number[][];
  /** ...the height of each one's top (a building's roof, the castle's masonry), the same order... */
  solidTops: number[];
  /** ...and where each one's masonry starts: -Infinity from the ground, else a passage's lintel. What's drawn
   * is what's solid (obstacles.ts, inTheWay). */
  solidBottoms: number[];
  /** The land cover at (x, z) by the coarse grid (8 m): "field", "grass", "woodland"..., or undefined off the map. */
  coverAt: (x: number, z: number) => string | undefined;
  /** Whether a pavement's been laid there (near you). */
  pavedAt: (x: number, z: number) => boolean;
  /** Every building that was read, with its kind and door. */
  buildings: Building[];
  /** Walls, fences and hedges, as lines. */
  barriers: { kind: string; points: number[] }[];
  /** Trees as x, z, height triples. */
  trees: Float32Array<ArrayBufferLike>;
  /** Lakes and the reservoir, which cars cannot drive into. */
  water: Water[];
  /** The roads and paths that were read, in world coordinates. */
  roads: Road[];
  /** Bumped each time the layers (roads, buildings, walls, solids) are laid out again, as sectors come and go:
   * whoever indexes them rebuilds when it changes. */
  layersVersion: () => number;
  /** The squares of the map whose roads, houses and walls are laid out now (undefined: all of it). */
  laidGround: () => { x0: number; z0: number; x1: number; z1: number }[] | undefined;
  /** Llanbedr airfield's runways, taxiways, aprons and hangars, if built. */
  airfield?: Airfield;
  /**
   * Fetch the detailed heights of the tiles near (x, z), a few at a time, and drop those far away (worlds
   * with a coarse height file only; otherwise every tile is detailed from the start). Call it each frame.
   */
  update: (x: number, z: number, distance?: number) => void;
  /** More bridges (the railway's), whose decks the ground then follows. */
  /** `near`: a railway's too far off to be there always (a world joined on): only those round you, as its roads' are. */
  addBridges: (lines: BridgeLine[], kind?: "road" | "rail", near?: boolean) => void;
  /** The ground alone at (x, z), from the finest of it held; undefined where there's no tile, or its world's isn't
   * read yet. */
  tileGround: (x: number, z: number) => number | undefined;
  /** Whether the ground of the world at (x, z) has been read (a map of several reads each as you near it). */
  holds: (x: number, z: number) => boolean;
  /** Read it, if it hasn't been: whether it's held then. Waited for before you're put down somewhere far off. */
  near: (x: number, z: number) => Promise<boolean>;
  /** Goes up each time a world's ground is read. */
  groundRead: () => number;
  /** The railway's line, once it's loaded: a road or path bridge over it is lifted clear of the trains. */
  setRailLine: (line: number[], more?: number[][]) => void;
  /** The stations' platforms (their centre lines): ground you stand on, 0.9 m up, not slabs you walk through. */
  setPlatforms: (lines: number[][], widths?: number[]) => void;
  /** Indoors: the ground not drawn inside the room (its footprint, from its floor up); undefined: drawn again. */
  setGroundCut: (room: { points: number[]; floor: number } | undefined) => void;
  /** Every deck stood on (the bridges, the platforms), exactly: for the ports, whose floor grid is too coarse
   * for a footbridge 1.5 m wide. */
  decks: () => Decks;
  /** The top of a station's platform at (x, z), or undefined off every platform. */
  platformAt: (x: number, z: number) => number | undefined;
  /** The height the railway runs at: the terrain, or a railway bridge (never lifted onto a road bridge). */
  railHeight: (x: number, z: number) => number;
  /** Whether (x, z) is on a bridge deck (so not in the water beneath). */
  onBridge: (x: number, z: number) => boolean;
  /** How brightly the castle's floodlights shine, 0 (off) to 1: set it each frame (on with the street lights). */
  floodlit: { value: number };
};

/** Window glass: see-through up to GLASS_CLEAR metres away, where the rooms behind are furnished, opaque by GLASS_OPAQUE. */
export const GLASS_CLEAR = 3.5;
export const GLASS_OPAQUE = 9;
const GLASS_NEAR_OPACITY = 0.35;
const TILE_STRIDE = 2; // the nearest, finest level: also the surface things stand on
// Coarser levels of each tile and the distance (m) beyond which each is used.
const TILE_LEVELS = [
  { stride: 2, distance: 0 },
  { stride: 4, distance: 600 },
  { stride: 8, distance: 1200 },
];
const fineRange = TILE_LEVELS[TILE_LEVELS.length - 1].distance; // the finer levels are drawn (and held) this near
const SKIRT_PER_STRIDE = 1.5; // metres of skirt per metre of cell, hiding gaps between levels
const BACKDROP_PIECES = [8, 4, 2, 1]; // pieces per side, the largest that divides the grid
const BACKDROP_STRIDE = 1;

const ROAD_COLOURS: Record<Surface, number> = { paved: 0xffffff, track: 0x8a7a5e, path: 0xb5a98c };
const WATER_COLOUR = 0x3f6478;
/** How long a frame may spend laying out what's come in as you go (milliseconds); and where there's nothing round you yet. */
const LAYOUT_MS = 5;
const LAYOUT_NOW_MS = 40;
const STREET_RANGE = 450; // kerbs, pavements and white lines
const STRUCTURE_FOOTING = 0.5; // metres the castle walls continue below ground
const BUILDING_FOOTING = 2.5; // deeper for buildings, which are also seen on coarser distant terrain

// How far away each kind of detail is still drawn, in metres.
const ROAD_RANGE = 1200; // roads are draped on fine terrain; beyond this the terrain is too coarse for them
const BUILDING_RANGE = 3500;
/** Within this the buildings are drawn in full (windows, doors, glass, chimneys); beyond it, out to BUILDING_RANGE,
 * as plain walls and roofs (a city's windows a kilometre off were millions of triangles nobody could see). */
export const BUILDING_FULL_RANGE = 700;
export const TRIM_RANGE = 450; // metres: window frames and doors drawn within this of you (chunk centre)
const TREE_RANGE = 1500;
const BUSH_RANGE = 700;
const BARRIER_RANGE = 600;

/** A soft round glow, white in the middle fading to nothing, for lamps seen from afar. */
let glowTex: THREE.Texture | undefined;
function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const v = Math.max(0, 1 - d) ** 2;
      data.set([255, 255, 255, Math.round(v * 255)], (y * size + x) * 4);
    }
  glowTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  glowTex.needsUpdate = true;
  return glowTex;
}

const SEA_LEVEL_FOR_BRIDGES = region().bridgeDatum; // metres (ordnance datum), the sea the decks stay clear of (the region's)

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Buildings, the castle, trees, walls and hedges cast shadows; everything but the backdrop receives them. */
function shade<T extends THREE.Object3D>(root: T): T {
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const name = o.name || root.name;
    o.castShadow = /^(buildings|structure|vegetation:trees|barriers:(wall|hedge|barbed|fence))/.test(name);
    o.receiveShadow = !name.startsWith("backdrop");
  });
  return root;
}

const BACKDROP_SAND = new THREE.Color(COVER_COLOURS.sand);
const BACKDROP_SHORE = new THREE.Color(COVER_COLOURS.shore);
const BACKDROP_GRASS = new THREE.Color(COVER_COLOURS.grass);
const BACKDROP_HEATH = new THREE.Color(COVER_COLOURS.heath);
const BACKDROP_ROCK = new THREE.Color(COVER_COLOURS.rock);
const mixed = new THREE.Color();
/** The backdrop's colour at `h` metres: sand and shore near the sea, grass, then heath, then rock high up. */
export function backdropColour(h: number, out: number[]): void {
  const step = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const above = h - SEA_LEVEL;
  if (above < 2.5) mixed.copy(BACKDROP_SAND).lerp(BACKDROP_SHORE, step(1.5, 2.5, above));
  else if (above < 8) mixed.copy(BACKDROP_SHORE).lerp(BACKDROP_GRASS, step(2.5, 8, above));
  else if (above < 450) mixed.copy(BACKDROP_GRASS).lerp(BACKDROP_HEATH, step(250, 450, above));
  else mixed.copy(BACKDROP_HEATH).lerp(BACKDROP_ROCK, step(450, 700, above));
  out[0] = mixed.r;
  out[1] = mixed.g;
  out[2] = mixed.b;
}

export async function loadWorld(
  manifest: WorldManifest,
  baseUrl: string,
  fetchBuf: (url: string) => Promise<ArrayBuffer>,
  /** Where play starts: the detailed ground round it is fetched before the world is handed back. */
  near?: { x: number; z: number },
  /** Draw every tile's coarse ground as one batch (the web game). Off for the native bake, which exports each
   * tile's stand-in as its own unit and knows nothing of batches. */
  opts: {
    batchCoarse?: boolean;
    /** Metres round you whose sectors are held (all of them if not given: the bake, and today's web game). */
    sectorRadius?: number;
    /** Every tile's far (16 m) stand-in as well as the 4 m everywhere (the native bake: the ports draw the far level
     * beyond their own 4 m). */
    farStandIns?: boolean;
    /** Metres round you the far level's stand-ins are built (beyond: the backdrop). 20 km if not given. */
    farRange?: number;
    /** The render distance to start at (then update's): below 1, sectorRadius and farRange come in with it. */
    distance?: number;
    /** Metres round you the tiles' detailed ground is fetched: FINE_LOAD if not given (the native bake's, no further
     * than what it stands on needs: fetched all the way out, each tile was read a dozen times over the walk). */
    fineLoad?: number;
    /** The tiles whose stand-ins (4 m and far) are built, every sector held (a native bake's block: its own, not the
     * margin's round it). All of them if not given. Every tile's heights are held either way. */
    standInTiles?: (tx: number, tz: number) => boolean;
    /** Where the world's files come from, by the manifest's names: `baseUrl`'s folder, if not given (a map of several
     * worlds has a folder each: joinedFiles.ts). */
    files?: WorldFiles;
  } = {},
): Promise<LoadResult> {
  const files = opts.files ?? plainFiles(baseUrl, fetchBuf);
  const group = new THREE.Group();
  const failed: LoadResult["failed"] = [];
  const chunks: Chunk[] = new ChunkList(); // (indexed by where they are: streaming looks only at what's near)
  const trims: { mesh: THREE.Mesh; x: number; z: number }[] = [];
  const solid: number[][] = [];
  const solidTops: number[] = [];
  const solidBottoms: number[] = [];
  let buildingList: Building[] = [];
  let roadList: Road[] = [];
  const tileHeights = new Map<string, Float32Array>();
  const { tileSize, samples, height } = manifest;
  const spacing = tileSize / (samples - 1);

  const tileMaterial = new THREE.MeshStandardMaterial({ color: COVER_COLOURS.grass /* (the grass everywhere else: 0x6f8f5a was paler) */, roughness: 1 });
  const coveredMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  // grass and earth grain on the ground (materials.ts)
  applyLook(tileMaterial, "ground", photos(), eryri(), graphicsWanted().eryriTextures);
  applyLook(coveredMaterial, "ground-covered", photos(), eryri(), graphicsWanted().eryriTextures);
  const COVER_VARIATION = 0.07;
  // the backdrop (OS Terrain 50, past the detailed tiles) coloured by its height, as the land is: the tidal
  // sands and shore just above the sea (Traeth Bach, the Glaslyn), then grass, heath on the hills, rock on
  // the tops; one green throughout drew the estuaries' sands as flat green fields
  const backdropMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });

  type Tile = WorldManifest["tiles"][number];
  // A tile's detailed heights and land-cover colours, fetched
  // Match the pipeline's all-samples check. A coarse grid alone can
  // miss rocks and islands. Share one immutable height field per depth.
  const beds = new Map<number, Float32Array>();
  const flatBeds = new WeakSet<Float32Array>();
  const bedTile = (depth: number) => {
    let heights = beds.get(depth);
    if (!heights) {
      heights = new Float32Array(samples * samples).fill(depth);
      beds.set(depth, heights);
      flatBeds.add(heights);
    }
    return { heights, colour: undefined };
  };
  /** A tile's detailed heights from its file, the railway's bed cut in them. */
  const fineHeights = (t: Tile, file: ArrayBuffer): Float32Array => {
    const heights = decodeHeights(file, samples, height);
    const profile = region().railProfile;
    if (profile) {
      const origin = tileOrigin(t.tx, t.tz, tileSize);
      cutRailBed(profile, origin.x, origin.z, samples, spacing, heights);
    }
    return heights;
  };
  const fetchTile = async (t: Tile) => {
    if (t.flatBed !== undefined && t.flatBed < SEA_LEVEL - 1) return bedTile(t.flatBed);
    const heights = fineHeights(t, await files.buf(t.file));
    // Older packs have no marker. Still skip their cover fetch and fine meshes.
    if (heights[0] === -3 && heights[0] < SEA_LEVEL - 1) {
      let i = 1;
      while (i < heights.length && heights[i] === heights[0]) i++;
      if (i === heights.length) return bedTile(heights[0]);
    }
    let colour: ((i: number, j: number, out: number[]) => void) | undefined;
    if (t.cover && manifest.cover) {
      const c = manifest.cover;
      try {
        const cover = decodeCover(await files.buf(t.cover), c.samples);
        colour = coverColourer(cover, c.samples, c.step, c.classes, COVER_VARIATION);
      } catch (e) {
        failed.push({ key: `cover:${tileKey(t.tx, t.tz)}`, reason: reasonOf(e) });
      }
    }
    return { heights, colour };
  };
  const valid = TILE_LEVELS.filter((l) => (samples - 1) % l.stride === 0);
  const coarsest = valid[valid.length - 1];
  const centreOf = (t: { tx: number; tz: number }) => {
    const o = tileOrigin(t.tx, t.tz, tileSize);
    return { x: o.x + tileSize / 2, z: o.z + tileSize / 2 };
  };
  const levelMesh = (heights: Float32Array, n: number, step: number, stride: number, colour?: (i: number, j: number, out: number[]) => void) => {
    while (stride > 1 && (n - 1) % stride !== 0) stride = Math.floor(stride / 2); // (a stride the tile's cells divide by)
    const m = new THREE.Mesh(
      buildTerrainGeometry(heights, n, step, stride, { skirt: step * stride * SKIRT_PER_STRIDE, colour }),
      colour ? coveredMaterial : tileMaterial,
    );
    m.position.set(-tileSize / 2, 0, -tileSize / 2);
    return m;
  };
  // The coarsest ground stays for the whole game (it is small), shown wherever the finer levels aren't.
  // Every tile's is drawn in one go (batchCoarse, below: one draw for all of them, each tile culled and
  // hidden on its own), where a mesh a tile was 500 draws a frame. A tile's stand-in is a marker in its
  // place whose `visible` shows or hides its part of the batch.
  const coarseTiles: { marker: THREE.Object3D; mesh: THREE.Mesh; bind: (batch: THREE.BatchedMesh, id: number) => void }[] = [];
  type StandIns = typeof coarseTiles;
  const coarseMesh = (t: { tx: number; tz: number }, mesh: THREE.Mesh, kind: "coarse" | "far" = "coarse", list: StandIns = coarseTiles): THREE.Object3D => {
    if (!opts.batchCoarse) {
      const coarse = new THREE.Group();
      coarse.add(mesh);
      coarse.name = `tile:${tileKey(t.tx, t.tz)}:${kind}`;
      const c = centreOf(t);
      coarse.position.set(c.x, 0, c.z);
      coarse.userData.triangles = (mesh.geometry.index?.count ?? 0) / 3;
      return shade(coarse);
    }
    const marker = new THREE.Object3D();
    marker.name = `tile:${tileKey(t.tx, t.tz)}:${kind}`;
    const c = centreOf(t);
    marker.position.set(c.x, 0, c.z);
    marker.userData.triangles = (mesh.geometry.index?.count ?? 0) / 3;
    let shown = true;
    let batch: THREE.BatchedMesh | undefined;
    let id = -1;
    Object.defineProperty(marker, "visible", {
      get: () => shown,
      set: (v: boolean) => {
        shown = v;
        if (batch && id >= 0) batch.setVisibleAt(id, v);
      },
    });
    list.push({
      marker,
      mesh,
      bind: (b, i) => {
        batch = b;
        id = i;
        marker.userData.instance = i;
        b.setVisibleAt(i, shown);
      },
    });
    return marker;
  };
  const batchCoarse = (list: StandIns = coarseTiles, name = "tile:coarse"): THREE.BatchedMesh[] => {
    const made: THREE.BatchedMesh[] = [];
    const byMaterial = new Map<THREE.Material, StandIns>();
    for (const c of list) {
      const m = c.mesh.material as THREE.Material;
      const bucket = byMaterial.get(m);
      if (bucket) bucket.push(c);
      else byMaterial.set(m, [c]);
    }
    const at = new THREE.Matrix4();
    for (const [material, list] of byMaterial) {
      const vertices = list.reduce((n, c) => n + c.mesh.geometry.getAttribute("position").count, 0);
      const indices = list.reduce((n, c) => n + (c.mesh.geometry.index?.count ?? 0), 0);
      const batch = new THREE.BatchedMesh(list.length, vertices, indices, material);
      batch.name = name;
      // Opaque ground tiles do not overlap except at their skirts.
      batch.sortObjects = false;
      for (const c of list) {
        const id = batch.addInstance(batch.addGeometry(c.mesh.geometry));
        // the tile's corner at its origin: the marker at its centre, the mesh back half a tile from that
        batch.setMatrixAt(id, at.makeTranslation(c.marker.position.x + c.mesh.position.x, c.mesh.position.y, c.marker.position.z + c.mesh.position.z));
        c.bind(batch, id);
        c.mesh.geometry.dispose(); // (copied into the batch)
      }
      letGo(batch);
      group.add(shade(batch));
      made.push(batch);
    }
    return made;
  };
  // the finer levels are built when you come near and freed when you leave
  const fineBuild = (t: Tile, heights: Float32Array, colour?: (i: number, j: number, out: number[]) => void) => () => {
    const lod = new THREE.LOD();
    if (flatBeds.has(heights)) {
      const bed = new THREE.Mesh(buildTerrainGeometry(heights, samples, spacing, samples - 1), tileMaterial);
      bed.position.set(-tileSize / 2, 0, -tileSize / 2);
      lod.addLevel(bed, 0);
    } else for (const level of valid.slice(0, -1)) lod.addLevel(levelMesh(heights, samples, spacing, level.stride, colour), level.distance);
    // Anchored at the tile's centre, because that is where the level's distance is measured from.
    lod.name = `tile:${tileKey(t.tx, t.tz)}`;
    if (opts.batchCoarse) for (const m of lod.children) letGo((m as THREE.Mesh).geometry);
    const c = centreOf(t);
    lod.position.set(c.x, 0, c.z);
    return shade(lod);
  };
  const tileJobs = manifest.coarse
    ? []
    : manifest.tiles.map(async (t) => {
        const { heights, colour } = await fetchTile(t);
        const coarse = coarseMesh(t, levelMesh(heights, samples, spacing, coarsest.stride, colour));
        return { key: tileKey(t.tx, t.tz), coarse, build: fineBuild(t, heights, colour), centre: centreOf(t), heights };
      });

  const b = manifest.backdrop;
  /** A world's distant ground as drawn and stood on: its grid, its corner in the world's metres, and whose it is
   * (its world's place among the far level's parts). */
  type Backdrop = { heights: Float32Array; samples: number; spacing: number; x0: number; z0: number; half: number; part: number; mesh: THREE.Group };
  // Split into pieces so the renderer can skip the ones out of view.
  const piecesOf = (d: Backdrop) => {
    const cells = d.samples - 1;
    const perSide = BACKDROP_PIECES.find((n) => cells % (n * BACKDROP_STRIDE) === 0) ?? 1;
    return { perSide, size: cells / perSide };
  };
  const drawPiece = (d: Backdrop, pi: number, pj: number) => {
    const { perSide, size } = piecesOf(d);
    const geometry = buildTerrainGeometry(d.heights, d.samples, d.spacing, BACKDROP_STRIDE, {
      window: { i0: pi * size, j0: pj * size, ni: size, nj: size },
      colour: (i, j, out) => backdropColour(d.heights[j * d.samples + i], out),
    });
    if (opts.batchCoarse) letGo(geometry); // (the browser's: the native bake reads it)
    const had = d.mesh.children[pj * perSide + pi] as THREE.Mesh | undefined;
    if (had) {
      had.geometry.dispose();
      had.geometry = geometry;
      return;
    }
    const piece = new THREE.Mesh(geometry, backdropMaterial);
    piece.name = `backdrop:${pi}_${pj}`;
    d.mesh.add(piece);
  };
  const fetchBackdrop = async ({ file, samples: n, spacing: step }: { file: string; samples: number; spacing: number }, x: number, z: number, part: number): Promise<Backdrop> => {
    const half = ((n - 1) / 2) * step;
    const d: Backdrop = { heights: decodeHeights(await files.buf(file), n, height), samples: n, spacing: step, x0: x - half, z0: z - half, half, part, mesh: new THREE.Group() };
    d.mesh.name = "backdrop";
    d.mesh.position.set(d.x0, 0, d.z0);
    return d;
  };
  const backdropJob = fetchBackdrop(b, 0, 0, 0);

  const [tiles, backdrop] = await Promise.all([
    Promise.allSettled(tileJobs),
    Promise.allSettled([backdropJob]),
  ]);

  // A world with a coarse height file: every tile's heights on a 4 m grid from the start, the detailed
  // ones fetched as you come near (update)
  const coarseHeights = new Map<string, Float32Array>();
  const coarseCovers = new Map<string, Uint8Array>(); // each tile's land cover on the coarse grid
  let coverSamples = 0;
  const coarseStandIns = new Map<string, THREE.Object3D>();
  // A world held by sector (a finite radius; not the native bake, which holds them all) with a far level: the whole
  // region's ground at 16 m from the start, each held sector's tiles at 4 m as it comes (holdGround, below)
  // (and for the native bake, opts.farStandIns: every sector held, the 4 m everywhere, the far stand-ins as well, for
  // the ports to draw beyond their own 4 m)
  const sectoredGround = !!manifest.far && !!manifest.coarse && !!manifest.sectors?.layers.includes("coarse") && Number.isFinite(opts.sectorRadius ?? Infinity);
  let farLevel = manifest.far && manifest.coarse && (sectoredGround || opts.farStandIns) ? manifest.far : undefined;
  // Every tile by its place. (A county's 250,000: their numbers, not a copy of them.)
  const tileNo = new Map<string, number>();
  manifest.tiles.forEach((t, k) => tileNo.set(tileKey(t.tx, t.tz), k));
  const tileAt = (key: string): Tile | undefined => {
    const k = tileNo.get(key);
    return k === undefined ? undefined : manifest.tiles[k];
  };
  /** The far level's ground as its files have it, a part a world: read as you near it, each tile's heights made out
   * when they're wanted (a map of three worlds decoded whole was 300 MB). */
  type FarPart = NonNullable<NonNullable<WorldManifest["far"]>["parts"]>[number] & { heights?: ArrayBuffer; covers?: Uint8Array; coming?: Promise<void>; failedAt?: number };
  const farParts: FarPart[] = farLevel
    ? (farLevel.parts ?? [{ file: farLevel.file, cover: farLevel.cover?.file, from: 0, count: manifest.tiles.length, x0: -Infinity, z0: -Infinity, x1: Infinity, z1: Infinity }]).map((q) => ({ ...q }))
    : [];
  const farPartOf = (k: number) => farParts.find((q) => k >= q.from && k < q.from + q.count);
  const farDecoded = new Map<string, Float32Array>(); // the last few thousand, oldest first
  const FAR_DECODED = 3000;
  const farHeightsOf = (key: string): Float32Array | undefined => {
    const kept = farDecoded.get(key);
    if (kept || !farLevel) return kept;
    const k = tileNo.get(key);
    const part = k === undefined ? undefined : farPartOf(k);
    if (k === undefined || !part?.heights) return undefined;
    const per = farLevel.samples ** 2 * 2;
    const h = decodeHeights(part.heights.slice((k - part.from) * per, (k - part.from + 1) * per), farLevel.samples, height);
    if (farDecoded.size >= FAR_DECODED) farDecoded.delete(farDecoded.keys().next().value!);
    farDecoded.set(key, h);
    return h;
  };
  const farCoverOf = (key: string): Uint8Array | undefined => {
    const k = tileNo.get(key);
    const part = k === undefined ? undefined : farPartOf(k);
    if (k === undefined || !part?.covers || !farLevel?.cover) return undefined;
    const per = farLevel.cover.samples ** 2;
    return part.covers.subarray((k - part.from) * per, (k - part.from + 1) * per);
  };
  const readFar = async (part: FarPart) => {
    const { samples: n, cover: fc } = farLevel!;
    const all = await files.buf(part.file);
    if (all.byteLength !== n * n * 2 * part.count) throw new Error(`expected ${n * n * 2 * part.count} bytes, got ${all.byteLength}`);
    if (fc && part.cover && manifest.cover) {
      try {
        const buf = new Uint8Array(await files.buf(part.cover));
        if (buf.byteLength !== fc.samples * fc.samples * part.count) throw new Error(`expected ${fc.samples * fc.samples * part.count} bytes, got ${buf.byteLength}`);
        part.covers = buf;
      } catch (e) {
        failed.push({ key: "far cover", reason: reasonOf(e) });
      }
    }
    part.heights = all;
  };
  const farStandIns = new Map<string, THREE.Object3D>();
  const farTiles: StandIns = [];
  /** A tile's far stand-in (its 16 m ground), into `list` for batching; hidden where its 4 m is held. */
  const farStandIn = (t: { tx: number; tz: number }, list: StandIns, stride = 1): THREE.Object3D | undefined => {
    const key = tileKey(t.tx, t.tz);
    const heights = farHeightsOf(key);
    if (!heights) return undefined; // (its world's not read yet: partCame, below)
    const n = farLevel!.samples;
    const fc = farLevel!.cover;
    const cov = farCoverOf(key);
    const colour = cov && fc && manifest.cover ? coverColourer(cov, fc.samples, (n - 1) / (fc.samples - 1), manifest.cover.classes, COVER_VARIATION) : undefined;
    const standIn = coarseMesh(t, levelMesh(heights, n, tileSize / (n - 1), stride, colour), "far", list);
    // The batch draws these tiles. The markers only switch individual
    // instances, so leave them out of scene traversal and shadow passes.
    if (!opts.batchCoarse) group.add(standIn);
    farStandIns.set(key, standIn);
    if (coarseHeights.has(key)) standIn.visible = false;
    return standIn;
  };
  /** How far (x, z) is from the box a part of the far level lies in. */
  const farAway = (q: FarPart, x: number, z: number) => Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1));
  if (farLevel) {
    try {
      // (the world play starts in; the others as you near them, nearFar)
      const from = { x: near?.x ?? 0, z: near?.z ?? 0 };
      const nearest = Math.min(...farParts.map((q) => farAway(q, from.x, from.z)));
      await Promise.all(farParts.filter((q) => farAway(q, from.x, from.z) <= nearest).map(readFar));
      // (the bake's: every tile's stand-in now; the web game's: those within the far range, as you go, farSet)
      if (!sectoredGround) for (const t of manifest.tiles) if (!opts.standInTiles || opts.standInTiles(t.tx, t.tz)) farStandIn(t, farTiles);
    } catch (e) {
      failed.push({ key: "far", reason: reasonOf(e) });
      if (farLevel.parts) {
        for (const q of farParts) if (!q.heights) q.failedAt = Date.now(); // (tried again in a while)
      } else {
        // (said so, and the whole 4 m file read instead, as a world without a far level: no ground lost)
        for (const o of farStandIns.values()) group.remove(o);
        farStandIns.clear();
        farDecoded.clear();
        farParts.length = 0;
        farTiles.length = 0;
        farLevel = undefined;
      }
    }
  }
  if (manifest.coarse && !(farLevel && sectoredGround)) {
    const c = manifest.coarse;
    try {
      const all = await files.buf(c.file);
      const per = c.samples * c.samples * 2;
      if (all.byteLength !== per * manifest.tiles.length) throw new Error(`expected ${per * manifest.tiles.length} bytes, got ${all.byteLength}`);
      const step = tileSize / (c.samples - 1);
      // their land cover, if the world has it (else they're grass): without it they were one flat green, paler
      // than the grass beside them, the detailed tiles' marsh and fields cut off square against it
      let covers: Uint8Array | undefined;
      const cc = c.cover;
      if (cc && manifest.cover) {
        try {
          const buf = new Uint8Array(await files.buf(cc.file));
          if (buf.byteLength === cc.samples * cc.samples * manifest.tiles.length) covers = buf;
          else throw new Error(`expected ${cc.samples * cc.samples * manifest.tiles.length} bytes, got ${buf.byteLength}`);
        } catch (e) {
          failed.push({ key: "coarse cover", reason: reasonOf(e) });
        }
      }
      manifest.tiles.forEach((t, k) => {
        const h = decodeHeights(all.slice(k * per, (k + 1) * per), c.samples, height);
        const key = tileKey(t.tx, t.tz);
        coarseHeights.set(key, h);
        // the distant ground: every other coarse sample (as coarse as the old coarsest level)
        const per2 = cc ? cc.samples * cc.samples : 0;
        if (covers && cc) {
          coarseCovers.set(key, covers.subarray(k * per2, (k + 1) * per2));
          coverSamples = cc.samples;
        }
        if (opts.standInTiles && !opts.standInTiles(t.tx, t.tz)) return;
        const colour =
          covers && cc && manifest.cover
            ? coverColourer(covers.subarray(k * per2, (k + 1) * per2), cc.samples, (c.samples - 1) / (cc.samples - 1), manifest.cover.classes, COVER_VARIATION)
            : undefined;
        const standIn = coarseMesh(t, levelMesh(h, c.samples, step, Math.max(1, coarsest.stride / c.stride), colour));
        group.add(standIn);
        coarseStandIns.set(key, standIn);
      });
    } catch (e) {
      failed.push({ key: "coarse", reason: reasonOf(e) });
    }
  }
  tiles.forEach((r, i) => {
    const t = manifest.tiles[i];
    if (r.status === "fulfilled") {
      group.add(r.value.coarse);
      if (fineRange > 0) chunks.push({ build: r.value.build, parent: group, ...r.value.centre, range: fineRange, standIn: r.value.coarse });
      tileHeights.set(r.value.key, r.value.heights);
    } else {
      failed.push({ key: tileKey(t.tx, t.tz), reason: reasonOf(r.reason) });
    }
  });
  batchCoarse();
  batchCoarse(farTiles, "tile:far");
  const backdrops: Backdrop[] = [];
  const here = { x: near?.x ?? 0, z: near?.z ?? 0 }; // where you are, as of the last update
  /** Work that can wait, done a piece a frame (update): what comes as you go stalls nothing. */
  const chores: (() => void)[] = [];
  const SUNK_AT_ONCE = 4000; // tiles
  /** Keep a backdrop below another world's tiles (its own world's, it was built below: sinkBackdrop.ts), then draw the
   * pieces of it that changed again. */
  const sink = (d: Backdrop, q: FarPart) => {
    if (!q.heights || farParts[d.part] === q) return;
    const n = farLevel!.samples, { perSide, size } = piecesOf(d), changed = new Set<number>();
    for (let from = 0; from < q.count; from += SUNK_AT_ONCE)
      chores.push(() => {
        const count = Math.min(SUNK_AT_ONCE, q.count - from);
        const box = sinkUnder(d.heights, d, manifest.tiles.slice(q.from + from, q.from + from + count), new Uint16Array(q.heights!, from * n * n * 2, count * n * n), n, tileSize, height);
        if (!box) return;
        // (a point on the line between two pieces is in both)
        const last = (i: number) => Math.min(perSide - 1, Math.floor(i / size)), first = (i: number) => Math.max(0, Math.ceil(i / size) - 1);
        for (let pj = first(box.j0); pj <= last(box.j1); pj++) for (let pi = first(box.i0); pi <= last(box.i1); pi++) changed.add(pj * perSide + pi);
      });
    chores.push(() => {
      for (const k of changed) chores.push(() => drawPiece(d, k % perSide, Math.floor(k / perSide)));
    });
  };
  const addBackdrop = (d: Backdrop) => {
    const { perSide } = piecesOf(d);
    for (let pj = 0; pj < perSide; pj++) for (let pi = 0; pi < perSide; pi++) drawPiece(d, pi, pj);
    shade(d.mesh);
    backdrops.push(d);
    group.add(d.mesh);
    for (const q of farParts) sink(d, q);
  };
  if (backdrop[0].status === "fulfilled") addBackdrop(backdrop[0].value);
  else failed.push({ key: "backdrop", reason: reasonOf(backdrop[0].reason) });
  // (the other worlds', seen from afar: not waited for)
  for (const d of manifest.backdrops ?? []) void fetchBackdrop(d, d.x, d.z, d.part).then(addBackdrop, (e) => failed.push({ key: "backdrop", reason: reasonOf(e) }));

  let fineNow: ((key: string) => Float32Array | undefined) | undefined;
  /** From here on, the ground's detailed heights wherever they're asked for, a tile not held read there and then (the
   * native bake, its files at hand: a road miles long is drawn whole, and its far end lay on the 4 m heights of tiles
   * not yet come to, up out of the detailed ground it's seen on). */
  const readGround = (read: (url: string) => ArrayBuffer | undefined) => {
    const at = new Map(manifest.tiles.map((t) => [tileKey(t.tx, t.tz), t] as const));
    const kept = new Map<string, Float32Array | undefined>(); // the last few hundred, oldest first
    fineNow = (key) => {
      if (kept.has(key)) return kept.get(key);
      const t = at.get(key);
      const file = t && t.flatBed === undefined ? read(baseUrl + t.file) : undefined;
      const heights = t && file ? fineHeights(t, file) : undefined;
      if (kept.size >= 400) kept.delete(kept.keys().next().value!);
      kept.set(key, heights);
      return heights;
    };
  };
  const tileSurface = (x: number, z: number): number | undefined => {
    const { tx, tz } = tileOf(x, z, tileSize);
    const key = tileKey(tx, tz);
    const o = tileOrigin(tx, tz, tileSize);
    const heights = tileHeights.get(key);
    if (heights) return sampleSurface(heights, samples, spacing, TILE_STRIDE, x - o.x, z - o.z);
    const rough = coarseHeights.get(key);
    const now = rough && fineNow?.(key);
    if (now) return sampleSurface(now, samples, spacing, TILE_STRIDE, x - o.x, z - o.z);
    if (rough && manifest.coarse) {
      const n = manifest.coarse.samples;
      return sampleSurface(rough, n, tileSize / (n - 1), 1, x - o.x, z - o.z);
    }
    const farH = farLevel && farHeightsOf(key);
    if (farH && farLevel) return sampleSurface(farH, farLevel.samples, tileSize / (farLevel.samples - 1), 1, x - o.x, z - o.z);
    return undefined;
  };

  // ---- Each held sector's tiles at 4 m: their heights, and their stand-ins (one batch a sector), the far level's
  // hidden under them; let go with the sector ----
  const groundSet = farLevel && sectoredGround && manifest.sectors ? new SectorSet(manifest.sectors.size, manifest.sectors.list, opts.sectorRadius ?? Infinity) : undefined;
  type Ground = { tiles: [number, number][]; heights: ArrayBuffer; covers?: Uint8Array };
  const groundHeld = new Map<string, { keys: string[]; objects: THREE.Object3D[]; g: Ground; stride: number }>();
  /** How far a ground sector's middle is from (x, z). */
  const groundDistance = (key: string, x: number, z: number) => {
    const [sx, sz] = key.split("_").map(Number);
    return Math.hypot((sx + 0.5) * groundSet!.size - x, (sz + 0.5) * groundSet!.size - z);
  };
  let groundCheckedAt = { x: Infinity, z: Infinity };
  const fetchGround = async (key: string): Promise<Ground | undefined> => {
    try {
      const tiles = ((await files.json(`sectors/${key}/tiles.json`)) as { tiles: [number, number][] }).tiles;
      const heights = await files.buf(`sectors/${key}/coarse.bin`);
      const c = manifest.coarse!;
      if (heights.byteLength !== tiles.length * c.samples * c.samples * 2) throw new Error(`expected ${tiles.length * c.samples * c.samples * 2} bytes, got ${heights.byteLength}`);
      let covers: Uint8Array | undefined;
      if (c.cover && manifest.cover) {
        try {
          covers = new Uint8Array(await files.buf(`sectors/${key}/coarse_cover.bin`));
          if (covers.byteLength !== tiles.length * c.cover.samples * c.cover.samples) throw new Error(`expected ${tiles.length * c.cover.samples * c.cover.samples} bytes, got ${covers.byteLength}`);
        } catch (e) {
          failed.push({ key: `coarse cover:${key}`, reason: reasonOf(e) });
          covers = undefined;
        }
      }
      return { tiles, heights, covers };
    } catch (e) {
      failed.push({ key: `ground:${key}`, reason: reasonOf(e) });
      return undefined;
    }
  };
  const holdGround = (key: string, g: Ground, stride = 1) => {
    const c = manifest.coarse!;
    const per = c.samples * c.samples * 2;
    const cc = c.cover;
    const cper = cc ? cc.samples * cc.samples : 0;
    const step = tileSize / (c.samples - 1);
    const list: StandIns = [];
    const objects: THREE.Object3D[] = [];
    const keys: string[] = [];
    g.tiles.forEach(([tx, tz], k) => {
      const tkey = tileKey(tx, tz);
      const t = tileAt(tkey);
      if (!t) return;
      keys.push(tkey);
      const h = decodeHeights(g.heights.slice(k * per, (k + 1) * per), c.samples, height);
      coarseHeights.set(tkey, h);
      const cov = g.covers && cc ? g.covers.subarray(k * cper, (k + 1) * cper) : undefined;
      if (cov && cc) {
        coarseCovers.set(tkey, cov);
        coverSamples = cc.samples;
      }
      const colour = cov && cc && manifest.cover ? coverColourer(cov, cc.samples, (c.samples - 1) / (cc.samples - 1), manifest.cover.classes, COVER_VARIATION) : undefined;
      const standIn = coarseMesh(t, levelMesh(h, c.samples, step, Math.max(1, coarsest.stride / c.stride) * stride, colour), "coarse", list);
      if (!opts.batchCoarse) {
        group.add(standIn);
        objects.push(standIn);
      }
      coarseStandIns.set(tkey, standIn);
      const f = farStandIns.get(tkey);
      if (f) f.visible = false;
    });
    objects.push(...batchCoarse(list, "tile:coarse"));
    groundHeld.set(key, { keys, objects, g, stride });
  };
  const dropGround = (key: string) => {
    const held = groundHeld.get(key);
    if (!held) return;
    groundHeld.delete(key);
    for (const tkey of held.keys) {
      coarseHeights.delete(tkey);
      coarseCovers.delete(tkey);
      coarseStandIns.delete(tkey);
      const f = farStandIns.get(tkey);
      if (f) f.visible = true;
    }
    for (const o of held.objects) {
      group.remove(o);
      if ((o as THREE.BatchedMesh).isBatchedMesh) (o as THREE.BatchedMesh).dispose();
      else o.traverse((n) => (n as THREE.Mesh).geometry?.dispose());
    }
  };
  let groundBusy = false;
  /** The 4 m ground of the sectors round (x, z): fetched as they come near, let go well behind. */
  const streamGround = (x: number, z: number) => {
    if (!groundSet || groundBusy) return;
    // (moved a way: the held sectors whose step should change (sectors.ts groundStride), made again at it)
    if (Math.hypot(x - groundCheckedAt.x, z - groundCheckedAt.z) >= 250) {
      groundCheckedAt = { x, z };
      for (const [key, held] of [...groundHeld]) {
        const want = groundStride(groundDistance(key, x, z), held.stride);
        if (want === held.stride) continue;
        dropGround(key);
        holdGround(key, held.g, want);
      }
    }
    const { fetch, drop } = groundSet.update(x, z);
    if (!fetch.length && !drop.length) return;
    for (const s of drop) dropGround(sectorKey(s));
    if (!fetch.length) return;
    groundBusy = true;
    void Promise.all(fetch.map(async (s) => [sectorKey(s), await fetchGround(sectorKey(s))] as const))
      .then((got) => {
        for (const [key, g] of got) if (g) holdGround(key, g, groundStride(groundDistance(key, x, z)));
      })
      .finally(() => (groundBusy = false));
  };
  // The far level's stand-ins, a batch a sector, built within farRange of you and let go beyond it (the backdrop's
  // there): a county's 16 m ground drawn whole would be a gigabyte
  // (by the square, whoever's ground is in it: one two worlds share is drawn in one)
  const FAR_RANGE = opts.farRange ?? 20000;
  const farSquares = (list: Sector[]) => [...new Map(list.map(([sx, sz]) => [`${sx}_${sz}`, [sx, sz] as Sector])).values()];
  const farSet = farLevel && sectoredGround && manifest.sectors ? new SectorSet(manifest.sectors.size, farSquares(manifest.sectors.list), FAR_RANGE) : undefined;
  const tilesOfSector = new Map<string, Tile[]>();
  if (farSet)
    for (const t of manifest.tiles) {
      const sk = `${Math.floor((t.tx * tileSize) / farSet.size)}_${Math.floor((t.tz * tileSize) / farSet.size)}`;
      const tiles = tilesOfSector.get(sk);
      if (tiles) tiles.push(t);
      else tilesOfSector.set(sk, [t]);
    }
  const farHeld = new Map<string, THREE.Object3D[]>();
  // each held sector's far ground at a step for its distance (sectors.ts farStride): coarser further off
  const farStrides = new Map<string, number>();
  const sectorDistance = (sk: string, x: number, z: number) => {
    const [sx, sz] = sk.split("_").map(Number);
    return Math.hypot((sx + 0.5) * farSet!.size - x, (sz + 0.5) * farSet!.size - z);
  };
  const holdFar = (sk: string, stride = 1) => {
    const list: StandIns = [];
    const objects = (tilesOfSector.get(sk) ?? []).map((t) => farStandIn(t, list, stride)).filter((o) => o !== undefined);
    farHeld.set(sk, opts.batchCoarse ? batchCoarse(list, "tile:far") : objects);
    farStrides.set(sk, stride);
  };
  const dropFar = (sk: string) => {
    for (const t of tilesOfSector.get(sk) ?? []) farStandIns.delete(tileKey(t.tx, t.tz));
    for (const o of farHeld.get(sk) ?? []) {
      group.remove(o);
      if ((o as THREE.BatchedMesh).isBatchedMesh) (o as THREE.BatchedMesh).dispose();
      else o.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
    }
    farHeld.delete(sk);
    farStrides.delete(sk);
  };
  let farCheckedAt = { x: Infinity, z: Infinity };
  /** How much of the usual ranges is held, for the render distance: what isn't drawn as far isn't held as far (a map
   * of three regions held as a computer does was 3 GB as it loaded, and a phone's browser closed it). */
  let reach = 1;
  const ranged = [groundSet, farSet]; // (and the sectors' own set, once made)
  const setReach = (distance: number) => {
    const to = Math.min(1, distance);
    if (to === reach) return;
    reach = to;
    for (const set of ranged) if (set) set.reach = to;
    lastFarX = lastFarZ = Infinity; // (looked at again now, not a few steps on)
  };
  let lastFarX = Infinity, lastFarZ = Infinity;
  const resample = new Set<string>();
  const stale = new Set<string>(); // the squares held with a world's ground missing, come since
  const FAR_RETRY = 30_000; // ms
  /** A world's far ground has come: drawn in the squares held already, and the other worlds' backdrops kept below it. */
  const partCame = (q: FarPart) => {
    for (const sk of farHeld.keys())
      if ((tilesOfSector.get(sk) ?? []).some((t) => farPartOf(tileNo.get(tileKey(t.tx, t.tz))!) === q)) (stale.add(sk), resample.add(sk));
    for (const d of backdrops) sink(d, q);
  };
  /** Read the far ground of the worlds near (x, z) that isn't held. */
  const nearFar = (x: number, z: number) => {
    for (const q of farParts) {
      if (q.heights || q.coming || farAway(q, x, z) > FAR_RANGE * reach * 1.5) continue;
      if (q.failedAt !== undefined && Date.now() - q.failedAt < FAR_RETRY) continue;
      void readPart(q);
    }
  };
  const readPart = (q: FarPart) =>
    (q.coming ??= readFar(q)
      .then(() => partCame(q))
      .catch((e) => {
        if (q.failedAt === undefined) failed.push({ key: "far", reason: reasonOf(e) });
        q.failedAt = Date.now();
      })
      .finally(() => (q.coming = undefined)));
  /** The worlds whose ground may be at (x, z), or the nearest. */
  const partsAt = (x: number, z: number) => {
    const least = Math.min(...farParts.map((q) => farAway(q, x, z)));
    return farParts.filter((q) => farAway(q, x, z) <= least);
  };
  const holds = (x: number, z: number) => partsAt(x, z).every((q) => q.heights);
  const nearGround = async (x: number, z: number) => {
    await Promise.all(partsAt(x, z).map((q) => (q.heights ? undefined : readPart(q))));
    return holds(x, z);
  };
  const streamFar = (x: number, z: number) => {
    if (!farSet) return;
    // Distant sectors start 20 km away and have a full sector of
    // hysteresis. Avoid scanning the entire region on each camera tick.
    if (Math.hypot(x-lastFarX,z-lastFarZ) < 32) {
      if (!resample.size) return;
    } else {
      lastFarX=x;
      lastFarZ=z;
      nearFar(x,z);
      const { fetch, drop } = farSet.update(x, z);
      for (const [sx, sz] of drop) {
        const key = sx + "_" + sz;
        resample.delete(key);
        stale.delete(key);
        dropFar(key);
      }
      for (const [sx, sz] of fetch) {
        const key = sx + "_" + sz;
        holdFar(key, farStride(sectorDistance(key,x,z)));
      }
    }
    if (Math.hypot(x-farCheckedAt.x,z-farCheckedAt.z) >= 250) {
      farCheckedAt = { x, z };
      for (const [sk, stride] of farStrides) {
        if (farStride(sectorDistance(sk,x,z),stride) !== stride) resample.add(sk);
      }
    }
    // Rebuild one existing sector per frame. Recheck its distance in
    // case the player turned round or teleported while it was queued.
    for (const sk of resample) {
      resample.delete(sk);
      const stride = farStrides.get(sk);
      if (stride === undefined) continue;
      const want = farStride(sectorDistance(sk,x,z),stride);
      if (!stale.delete(sk) && want === stride) continue;
      dropFar(sk);
      holdFar(sk,want);
      break;
    }
  };
  setReach(opts.distance ?? 1);
  streamFar(near?.x ?? 0, near?.z ?? 0);
  // (the start's own, before its detailed tiles are fetched: they're fetched only where the 4 m ground is held)
  if (groundSet) {
    const keys = groundSet.update(near?.x ?? 0, near?.z ?? 0).fetch.map(sectorKey);
    const got = await Promise.all(keys.map(fetchGround));
    keys.forEach((k, i) => got[i] && holdGround(k, got[i]!, groundStride(groundDistance(k, near?.x ?? 0, near?.z ?? 0))));
  }
  // Detailed tiles fetched near the viewer and dropped far away (coarse worlds only)
  const FINE_LOAD = opts.fineLoad ?? 1600; // metres (times the distance setting, when that's more: the ground under what's drawn)
  const FINE_DROP = 2300;
  const MAX_FETCHING = 4;
  const fineChunks = new Map<string, Chunk>();
  const fetching = new Set<string>();
  const tileFailedAt = new Map<string, number>(); // tiles that wouldn't load, and when they last failed
  const RETRY_MS = 30_000;
  const startFine = (t: Tile): Promise<void> => {
    const key = tileKey(t.tx, t.tz);
    fetching.add(key);
    return fetchTile(t)
      .then(({ heights, colour }) => {
        tileHeights.set(key, heights);
        const chunk: Chunk = { build: fineBuild(t, heights, colour), parent: group, ...centreOf(t), range: fineRange, standIn: coarseStandIns.get(key) };
        // whatever was built on this tile's coarse heights meanwhile (far-off buildings, or roads and walls
        // after a failed fetch) is built again on the detailed ones
        // (only the built ones can need it: the list's `live`, not every chunk in a county, a fetch at a time)
        for (const c of (chunks as ChunkList).live) if ((c.tile === key || c.tiles?.has(key)) && c.object) free(c);
        chunks.push(chunk);
        fineChunks.set(key, chunk);
      })
      .catch((e) => {
        // couldn't fetch it: say so once, try again in a while, and make do with the coarse heights meanwhile
        if (!tileFailedAt.has(key)) failed.push({ key, reason: reasonOf(e) });
        tileFailedAt.set(key, Date.now());
      })
      .finally(() => fetching.delete(key));
  };
  let streamStructures = () => {};
  const update = (x: number, z: number, distance = 1) => {
    here.x = x;
    here.z = z;
    chores.shift()?.();
    setReach(distance);
    streamStructures();
    streamSectors(x, z); // (the sectors round you: held, and the layers laid out again as they come and go)
    streamGround(x, z); // (and their ground at 4 m)
    streamFar(x, z); // (and the far level's within its range)
    const far = Math.max(1, distance);
    // window frames and doors: only near enough to see
    for (let i = trims.length - 1; i >= 0; i--) {
      const t = trims[i];
      if (!t.mesh.parent?.parent) {
        trims.splice(i, 1); // freed with its chunk (a rebuilt chunk adds itself again)
        continue;
      }
      t.mesh.visible = Math.hypot(t.x - x, t.z - z) < TRIM_RANGE;
    }
    if (!manifest.coarse) return;
    const want: { t: Tile; d: number }[] = [];
    // (the tiles within reach, by their place, and those held: never every tile of the map, a county's 100,000)
    const reach = Math.ceil((FINE_LOAD * far) / tileSize) + 1;
    const cx = Math.floor(x / tileSize), cz = Math.floor(z / tileSize);
    const near: Tile[] = [];
    for (let tz = cz - reach; tz <= cz + reach; tz++)
      for (let tx = cx - reach; tx <= cx + reach; tx++) {
        const t = tileAt(tileKey(tx, tz));
        if (t) near.push(t);
      }
    for (const key of tileHeights.keys()) {
      const t = tileAt(key);
      if (t && (Math.abs(t.tx - cx) > reach || Math.abs(t.tz - cz) > reach)) near.push(t);
    }
    for (const t of near) {
      const key = tileKey(t.tx, t.tz);
      const c = centreOf(t);
      const d = Math.hypot(c.x - x, c.z - z);
      const resting = Date.now() - (tileFailedAt.get(key) ?? -Infinity) < RETRY_MS;
      if (d <= FINE_LOAD * far && !tileHeights.has(key) && !fetching.has(key) && !resting && coarseHeights.has(key)) want.push({ t, d });
      else if (d > FINE_DROP * far && tileHeights.has(key)) {
        // far behind: drop the detailed heights and ground; the coarse stays
        const chunk = fineChunks.get(key);
        if (chunk) {
          free(chunk);
          chunks.splice(chunks.indexOf(chunk), 1);
          fineChunks.delete(key);
          if (chunk.standIn) chunk.standIn.visible = true;
        }
        tileHeights.delete(key);
      }
    }
    want.sort((a, b) => a.d - b.d);
    for (const { t } of want) {
      if (fetching.size >= MAX_FETCHING) break;
      void startFine(t);
    }
  };
  // the ground right round the start is detailed before play begins
  if (manifest.coarse && near) {
    const close = manifest.tiles.filter((t) => {
      const c = centreOf(t);
      // (2.2 tiles: wide enough that the castle, beside the default start, stands on detailed ground)
      return Math.hypot(c.x - near.x, c.z - near.z) <= tileSize * 2.2 && coarseHeights.has(tileKey(t.tx, t.tz));
    });
    await Promise.all(close.map(startFine));
  }
  /** Things drawn on the ground wait for its detailed heights, where those come later. */
  const groundReady = (key: string) => () => !manifest.coarse || tileHeights.has(key) || tileFailedAt.has(key);
  const backdropSurface = (x: number, z: number): number => {
    for (const d of backdrops)
      if (Math.abs(x - d.x0 - d.half) <= d.half && Math.abs(z - d.z0 - d.half) <= d.half) return sampleSurface(d.heights, d.samples, d.spacing, BACKDROP_STRIDE, x - d.x0, z - d.z0);
    return 0;
  };
  const terrainHeight = (x: number, z: number) => tileSurface(x, z) ?? backdropSurface(x, z);
  // Bridges: the deck, where there is one above the terrain (roads now; the railway's when it loads).
  // Road and railway decks are kept apart, so a train under a road bridge stays on its track, and nothing
  // on a road, path or railway passing underneath at ground level is lifted onto a deck above it.
  const roadBridgeLines: BridgeLine[] = [];
  const railBridgeLines: BridgeLine[] = [];
  let roadBridges: Bridges | undefined;
  let railBridges: Bridges | undefined;
  let levelWays: Bridges | undefined; // every road and path that isn't a bridge, for "is this underneath?"
  const bridgeMaterial = new THREE.MeshStandardMaterial({ color: 0xa7a59e, roughness: 0.85 }); // concrete
  let bridgeMesh: THREE.Mesh | undefined;
  let railLine: number[] | undefined, otherLines: number[][] = []; // (the map's own, and the joined worlds')
  const railBridgesAbout: BridgeLine[] = []; // (the joined worlds': those within RAIL_ABOUT of you are built)
  const RAIL_ABOUT = 6000;
  /** The railway the road bridges are held clear of. */
  const railFor = () => (railLine ? { line: railLine, more: otherLines, height: terrainHeight } : undefined);
  /** `made`: the road bridges, where they're worked out already. */
  const addBridges = (lines: BridgeLine[], kind: "road" | "rail" = "road", about = false, made?: Bridges) => {
    (kind === "road" ? roadBridgeLines : about ? railBridgesAbout : railBridgeLines).push(...lines);
    const railLines = [...railBridgeLines, ...railBridgesAbout.filter(({ points: p }) => Math.hypot(p[0] - here.x, p[1] - here.z) < RAIL_ABOUT)];
    roadBridges = made ? made : roadBridgeLines.length ? buildBridges(roadBridgeLines, terrainHeight, SEA_LEVEL_FOR_BRIDGES, railFor()) : undefined;
    railBridges = railLines.length ? buildBridges(railLines, terrainHeight, SEA_LEVEL_FOR_BRIDGES) : undefined;
    const all = [...roadBridgeLines, ...railLines];
    // (the structure: the road bridges lifted as their decks are, the railway's as theirs)
    alignSpans(roadBridges, region().suspensionSpans);
    for (const cut of region().railCuttings ?? []) {
      for (const s of roadBridges?.segments ?? []) {
        if (Math.abs((s.ax+s.bx)/2-cut.x)<cut.halfWidth && Math.abs((s.az+s.bz)/2-cut.z)<cut.halfLength)
          s.suspended = true;
      }
    }
    const lifted = roadBridges;
    const bridges = all.length
      ? { ...(lifted ?? { segments: [], cells: new Map(), cell: 64 }), segments: [...(lifted?.segments ?? []), ...(railBridges?.segments ?? [])] }
      : undefined;
    // the structure: decks and piers, redrawn with each new set of bridges
    if (bridgeMesh) {
      group.remove(bridgeMesh);
      bridgeMesh.geometry.dispose();
      bridgeMesh = undefined;
    }
    if (bridges) {
      bridgeMesh = new THREE.Mesh(bridgeGeometry(bridges, terrainHeight), bridgeMaterial);
      bridgeMesh.name = "bridges";
      bridgeMesh.castShadow = true;
      bridgeMesh.receiveShadow = true;
      group.add(bridgeMesh);
    }
  };
  const underneath = (x: number, z: number) => !!levelWays && deckAt(levelWays, x, z) !== undefined;
  /** The deck above (x, z), road or railway; where a way at ground level passes underneath, only for whoever's up
   * on it (`y`, their height: bridges.ts upOnDeck), else none. */
  const deck = (x: number, z: number, y?: number) => {
    const r = roadBridges ? deckAt(roadBridges, x, z) : undefined;
    const t = railBridges ? deckAt(railBridges, x, z) : undefined;
    const d = r === undefined ? t : t === undefined ? r : Math.max(r, t);
    if (d === undefined) return undefined;
    return underneath(x, z) && !upOnDeck(d, y) ? undefined : d;
  };
  let platforms: Bridges | undefined;
  let platformLines = new Set<number[]>();
  const groundHeight = (x: number, z: number) => {
    const g = terrainHeight(x, z);
    const d = deck(x, z);
    const top = d !== undefined && d > g ? d : g;
    const pl = platforms ? deckAt(platforms, x, z) : undefined;
    return pl !== undefined && pl > top ? pl : top;
  };
  /** The ground a road's laid on: past the last tiles, their edge's for a few metres, where it runs on to meet a
   * neighbouring world's (the pipeline's grid.py OVER); on the backdrop there it dropped away at its end. */
  const PAST_EDGE = 9;
  const roadGround = (x: number, z: number) => {
    if (tileSurface(x, z) !== undefined) return groundHeight(x, z);
    const { tx, tz } = tileOf(x, z, tileSize);
    const o = tileOrigin(tx, tz, tileSize);
    // the nearest point of each side of the square it's in, just across it
    const across: [number, number][] = [[o.x - 1e-3, z], [o.x + tileSize + 1e-3, z], [x, o.z - 1e-3], [x, o.z + tileSize + 1e-3]];
    for (const [ex, ez] of across) if (Math.hypot(ex - x, ez - z) < PAST_EDGE && tileSurface(ex, ez) !== undefined) return groundHeight(ex, ez);
    return groundHeight(x, z);
  };
  /** The height a road's bridge carries it at: its deck, whatever passes under it (groundHeight there is the way's). */
  const bridgeHeight = (x: number, z: number) => {
    const g = terrainHeight(x, z);
    const d = roadBridges ? deckAt(roadBridges, x, z) : undefined;
    return d !== undefined && d > g ? d : g;
  };
  /** The height the railway runs at: the terrain, or a railway bridge's deck (never a road bridge's). */
  const railHeight = (x: number, z: number) => {
    const g = terrainHeight(x, z);
    const d = railBridges ? deckAt(railBridges, x, z) : undefined;
    return d !== undefined && d > g ? d : g;
  };

  const span = tileExtent(manifest.tiles); // (not Math.min(...): a whole region's tiles overflow the stack)
  const edge = 1e-6; // stay just inside the last tile when clamping onto its far edge
  const extent = {
    x0: span.tx0 * tileSize,
    x1: (span.tx1 + 1) * tileSize - edge,
    z0: span.tz0 * tileSize,
    z1: (span.tz1 + 1) * tileSize - edge,
  };
  const floorHeight = (x: number, z: number, y?: number) => {
    // the stations' platforms: stood on (walking goes by this, not groundHeight: they were walked through)
    const pl = platforms ? deckAt(platforms, x, z) : undefined;
    if (pl !== undefined) return Math.max(pl, surfaceHeight(x, z, y));
    return surfaceHeight(x, z, y);
  };
  const surfaceHeight = (x: number, z: number, y?: number) => {
    const d = deck(x, z, y);
    if (d !== undefined) return Math.max(d, terrainHeight(x, z));
    const here = tileSurface(x, z);
    if (here !== undefined) return here;
    const far = backdropSurface(x, z);
    if (manifest.tiles.length === 0) return far;
    const cx = Math.min(Math.max(x, extent.x0), extent.x1);
    const cz = Math.min(Math.max(z, extent.z0), extent.z1);
    if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > b.spacing) return far;
    return Math.max(far, tileSurface(cx, cz) ?? far);
  };

  /** Line features (roads, walls, fences) cut at tile edges and grouped by tile: each tile draws what's on it. */
  function* byTile<T extends { id: string; points: number[] }>(items: T[]): Job<Map<string, T[]>> {
    const out = new Map<string, T[]>();
    let done = 0;
    for (const it of items) {
      if (++done % 100 === 0) yield;
      splitAtTiles(it.points, tileSize).forEach((piece, k) => {
        const part = { ...it, id: `${it.id}#${k}`, points: piece.points };
        const list = out.get(piece.key);
        if (list) list.push(part);
        else out.set(piece.key, [part]);
      });
    }
    return out;
  }
  const chunkCentre = (key: string) => {
    const [cx, cz] = key.split("_").map(Number);
    return { x: (cx + 0.5) * tileSize, z: (cz + 0.5) * tileSize };
  };

  // ---- The world's layers (roads, water, plants, buildings, walls), held by sector ----
  // Each sector's items are held while you're near it (SectorSet) and laid out together as the sectors come and go:
  // each item whole in every sector it touches, with its place in the map's list (`n`), so the held sectors merged by
  // that place are the map's own lists in its own order. A world not cut into sectors is one sector, "all".
  type Held = { roads: unknown[]; water: unknown[]; buildings: unknown[]; barriers: unknown[]; plants: Record<string, { plants: Float32Array; idx: Uint32Array }> };
  const held = new Map<string, Held>();
  const sec = manifest.sectors;
  const sectorSet = sec ? new SectorSet(sec.size, sec.list, opts.sectorRadius ?? Infinity) : undefined;
  if (sectorSet) sectorSet.reach = reach;
  ranged.push(sectorSet);
  const PLANT_KINDS = [["tree", "trees"], ["bush", "bushes"]] as const;
  const fetchSector = async (key: string): Promise<Held> => {
    const h: Held = { roads: [], water: [], buildings: [], barriers: [], plants: {} };
    const whole = key === "all";
    const at = (layer: string, file: string) => (whole ? file : `sectors/${key}/${layer}.json`);
    const numbered = (list: unknown[]) => (whole ? list.map((it, n) => ({ ...(it as object), n })) : list);
    for (const [layer, entry, field] of [["roads", manifest.roads, "roads"], ["water", manifest.water, "water"], ["buildings", manifest.buildings, "buildings"], ["barriers", manifest.barriers, "barriers"]] as const) {
      if (!entry || (!whole && !sec?.layers.includes(layer))) continue;
      try {
        const list = ((await files.json(at(layer, entry.file))) as Record<string, unknown> | null)?.[field];
        if (!Array.isArray(list)) throw new Error(`${layer}: expected an object with a ${field} array`);
        h[layer] = numbered(list);
        // Native adds these to existing packs at runtime.
        if (layer === "buildings" && !opts.farStandIns && region().infill) {
          const size = sec?.size ?? 1;
          for (const b of region().infill!) {
            // (in the first of its square's sectors, where two worlds have ground in it; numbered past every map's own)
            if (whole || key === sectorSet?.keysAt(Math.floor(b.points[0] / size), Math.floor(b.points[1] / size))[0]) h.buildings.push({ ...b, n: 1e12 + b.id });
          }
        }
      } catch (e) {
        failed.push({ key: layer, reason: reasonOf(e) });
      }
    }
    for (const [, name] of PLANT_KINDS) {
      const entry = manifest.vegetation?.[name];
      if (!entry || (!whole && !sec?.layers.includes(name))) continue;
      try {
        if (whole) {
          const plants = decodePlants(await files.buf(entry.file));
          if (plants.length / 3 !== entry.count) throw new Error(`expected ${entry.count} plants, got ${plants.length / 3}`);
          h.plants[name] = { plants, idx: Uint32Array.from({ length: plants.length / 3 }, (_, i) => i) };
        } else {
          const stem = entry.file.replace(/^.*\//, "").replace(/\.bin$/, "");
          const plants = decodePlants(await files.buf(`sectors/${key}/${stem}.bin`));
          h.plants[name] = { plants, idx: new Uint32Array((await files.buf(`sectors/${key}/${stem}.idx`)).slice(0)) };
        }
      } catch (e) {
        failed.push({ key: `vegetation:${name}`, reason: reasonOf(e) });
      }
    }
    return h;
  };
  /** A layer's items from every held sector, each once, in the map's order. */
  function* mergedJob(layer: "roads" | "water" | "buildings" | "barriers"): Job<unknown[]> {
    const byPlace = new Map<number, unknown>();
    for (const h of [...held.values()]) {
      yield;
      for (const it of h[layer]) if (!byPlace.has((it as { n: number }).n)) byPlace.set((it as { n: number }).n, it);
    }
    yield;
    // (sorted as bare numbers: a town's in a few milliseconds, where a comparison called for each was tens)
    return Array.from(Float64Array.from(byPlace.keys()).sort(), (n) => byPlace.get(n));
  }
  const merged = (layer: Parameters<typeof mergedJob>[0]): unknown[] => finish(mergedJob(layer));
  const mergedPlants = (name: string): Job<Float32Array> => {
    const parts: { plants: Float32Array; idx: Uint32Array }[] = [];
    for (const h of held.values()) if (h.plants[name]) parts.push(h.plants[name]);
    return mergePlantsJob(parts);
  };

  // each layer's chunks as last laid out, by key, with what's in them: a chunk whose contents haven't changed is kept
  const laid = new Map<string, Map<string, { sig: string; chunk: Chunk }>>();
  let next = new Map<string, Map<string, { sig: string; chunk: Chunk }>>();
  const put = (layer: string, key: string, sig: string, chunk: Chunk) => {
    if (!next.has(layer)) next.set(layer, new Map());
    next.get(layer)!.set(key, { sig, chunk });
  };
  const commit = (layer: string) => {
    const before = laid.get(layer) ?? new Map<string, { sig: string; chunk: Chunk }>();
    const after = next.get(layer) ?? new Map<string, { sig: string; chunk: Chunk }>();
    // (linear: the old way found each kept chunk's key by a search of them all, and took each one gone out with a
    // search and a splice of the whole list: a county's layer was a fifth of a second)
    const gone = new Set<Chunk>();
    for (const [k, b] of before) {
      const a = after.get(k);
      if (a && a.sig === b.sig) {
        after.set(k, b);
        continue;
      }
      free(b.chunk);
      gone.add(b.chunk);
    }
    if (gone.size) (chunks as ChunkList).removeAll(gone);
    for (const [k, a] of after) if (before.get(k)?.chunk !== a.chunk) chunks.push(a.chunk);
    laid.set(layer, after);
  };
  const idsOf = (list: { id?: unknown; n?: unknown }[]) => list.map((it) => String(it.n ?? it.id)).join(",");

  // the region's airfield (runways, taxiways, aprons, hangars), if it has one and it's been built
  let airfield: Airfield | undefined;
  try {
    airfield = usableAirfield((await files.json("airfield.json")) as Parameters<typeof usableAirfield>[0]);
  } catch {
    airfield = undefined;
  }
  // the pavements laid so far, by half-metre square (no grass grows on them)
  const pavements = new CellMarks();
  // whether a point's on a mapped way (set with the buildings: their flights of steps stop at the kerb)
  let onRoad: ((x: number, z: number) => boolean) | undefined;
  let waterList: Water[] = [];
  let barrierList: { kind: string; points: number[] }[] = [];
  let treeList: Float32Array<ArrayBufferLike> = new Float32Array(0);

  // the groups and materials, made once
  // the scans the buildings and streets are drawn in (skins.ts), pixels a side; 0 on the plain settings
  const surfaces = typeof document !== "undefined" && detailWanted() ? graphicsWanted().surfaces : "plain";
  const skinSize = eryri() ? 1024 / graphicsWanted().eryriTextures : photos() ? 512 : surfaces === "detail" ? 256 : 0;
  const roadGroup = new THREE.Group();
  roadGroup.name = "roads";
  const roadMaterials = Object.fromEntries((["paved", "track", "path"] as const).map((surface) => {
    const material = new THREE.MeshStandardMaterial({ color: ROAD_COLOURS[surface], roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    if (surface === "paved") {
      // (each road's own tarmac by vertex, in its scan: roads.ts, skins.ts)
      material.name = "road-paved";
      material.vertexColors = true;
      if (skinSize) addSkins(material, skinSize);
    } else applyLook(material, "road-unpaved", photos(), eryri(), graphicsWanted().eryriTextures);
    return [surface, material];
  })) as Record<"paved" | "track" | "path", THREE.MeshStandardMaterial>;
  if (manifest.roads) group.add(roadGroup);
  let waterMesh: THREE.Mesh | undefined;
  let waterSig = "";
  const vegetationGroup = new THREE.Group();
  vegetationGroup.name = "vegetation";
  if (manifest.vegetation) group.add(vegetationGroup);
  const buildingGroup = new THREE.Group();
  buildingGroup.name = "buildings";
  // (each house's own colour by vertex, buildings.ts buildingColours: the stone, painted, the slate)
  const wallMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1 });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }); // (its underside seen from the street, where it overhangs)
  wallMaterial.name = "wall"; // (their looks, for the native bake: materials.ts)
  roofMaterial.name = "roof";
  if (skinSize) {
    // each house in its own scan: brick, stone, render, slate, tile (by its style: houseStyle.ts)
    addSkins(wallMaterial, skinSize);
    addSkins(roofMaterial, skinSize);
  }
  // window glass: clear up close where the rooms behind are furnished, else with a room of its own behind it (glass.ts)
  const windowGlass = glassMaterial(GLASS_CLEAR, GLASS_OPAQUE, GLASS_NEAR_OPACITY);
  const doorMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  if (manifest.buildings) group.add(buildingGroup);
  const barrierGroup = new THREE.Group();
  barrierGroup.name = "barriers";
  const barrierMaterials = new Map<string, THREE.MeshStandardMaterial>();
  for (const [kind, spec] of Object.entries(BARRIER_KINDS)) if (kind !== "fence") barrierMaterials.set(kind, new THREE.MeshStandardMaterial({ color: spec.colour, roughness: 1 }));
  // (grove.ts: ERYRI's near trees, within its range: Video Settings, Detailed trees)
  const nearTrees = typeof document !== "undefined" && eryri() ? graphicsWanted().eryriTrees : 0;
  const detailedPlants = nearTrees > 0;
  if (eryri()) {
    // ERYRI: the field walls in their stone scan, the hedges in leaves (Classic's are plain colour)
    applyLook(barrierMaterials.get("wall")!, "wall", photos(), true, graphicsWanted().eryriTextures);
    applyLook(barrierMaterials.get("hedge")!, "leaves", false);
  }
  // barbed-wire fences: wooden posts and three strands of wire; ordinary fences: wooden posts and two rails
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 });
  const wireMaterial = new THREE.LineBasicMaterial({ color: 0x7d8286 });
  const fenceMaterial = new THREE.MeshStandardMaterial({ color: 0x7a6248, roughness: 0.9 });
  if (manifest.barriers) group.add(barrierGroup);
  // how many of the solids are the buildings' (the castle's come after, made once)
  let buildingSolids = 0;
  /** Bumped each time the layers are laid out again: whoever indexes the solids or roads rebuilds then. */
  let layersVersion = 0;
  let laidGround: { x0: number; z0: number; x1: number; z1: number }[] | undefined;

  /** Lay out every layer from the sectors held now: each layer a step (layoutSteps), run one after another. */
  const layoutSteps = (): LayoutStep[] => [
    () => {
      next = new Map();
    },
    function* () {
      // the roads: drawn tile by tile; bridges' decks; the ways that pass under them
      if (manifest.roads) {
        try {
          const roads = yield* parseRoadsJob({ roads: yield* mergedJob("roads") });
          roadList = roads;
          yield;
          levelWays = yield* buildBridgesJob(roads.filter((r) => !r.bridge).map((r) => ({ points: r.points, width: r.width })), () => 0, -100);
          yield;
          const spans = roads.filter((r) => r.bridge).map((r) => ({ points: r.points, width: r.width + 1 })), over = railLine;
          const made = yield* buildBridgesJob(spans, terrainHeight, SEA_LEVEL_FOR_BRIDGES, railFor());
          yield;
          roadBridgeLines.length = 0;
          addBridges(spans, "road", false, spans.length && railLine === over ? made : undefined); // (a railway come since: made again)
          for (const surface of ["paved", "track", "path"] as const) {
            yield;
            const some = roads.filter((r) => drawnAs(r.kind) === surface);
            const material = roadMaterials[surface];
            for (const [key, list] of yield* byTile(some)) {
              const build = () => {
                const mesh = new THREE.Mesh(buildRoadGeometry(list, roadGround, ROAD_LIFT, bridgeHeight), material);
                mesh.name = `roads:${surface}:${key}`;
                return shade(mesh);
              };
              put("roads", `${surface}:${key}`, idsOf(list as { id: string }[]) + list.map((l) => l.points.length).join(","), { build: recentred(build, chunkCentre(key).x, chunkCentre(key).z), parent: roadGroup, ...chunkCentre(key), range: ROAD_RANGE, ready: groundReady(key), tile: key });
            }
          }
        } catch (e) {
          failed.push({ key: "roads", reason: reasonOf(e) });
        }
        commit("roads");
      }
    },
    () => {
      // the lakes: one mesh, made again when they change
      if (manifest.water) {
        try {
          const bodies = parseWater({ water: merged("water") });
          waterList = bodies;
          const sig = idsOf(bodies as unknown as { id: number }[]);
          if (sig !== waterSig) {
            waterSig = sig;
            if (waterMesh) {
              group.remove(waterMesh);
              waterMesh.geometry.dispose();
            }
            const mesh = new THREE.Mesh(
              buildWaterGeometry(bodies, WATER_LIFT),
              new THREE.MeshStandardMaterial({ color: WATER_COLOUR, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
            );
            mesh.name = "water";
            (mesh.material as THREE.MeshStandardMaterial).name = "water"; // (its look: the bake tags the lakes with it, drawn as water natively too)
            addWaterLook(mesh.material as THREE.MeshStandardMaterial, WATER);
            shade(mesh);
            // (among the world's groups where it always was: after the roads, before the plants)
            group.add(mesh);
            const before = group.children.indexOf(vegetationGroup);
            if (before >= 0) {
              group.children.pop();
              group.children.splice(before, 0, mesh);
            }
            waterMesh = mesh;
          }
        } catch (e) {
          failed.push({ key: "water", reason: reasonOf(e) });
        }
      }
    },
    function* () {
      // trees and bushes, by chunk (a kind a frame, spread)
      if (manifest.vegetation) {
        for (const [kind, name] of PLANT_KINDS) {
          try {
            const plants = yield* mergedPlants(name);
            if (kind === "tree") treeList = plants;
            const count = plants.length / 3;
            if (count === 0) continue;
            yield;
            for (const [key, some] of yield* pointsByChunkJob(plants, tileSize)) {
              const list = { length: some.length / 3 };
              const build = () => {
                const mesh = buildVegetationMesh(some, groundHeight, kind);
                mesh.name = `vegetation:${name}:${key}`;
                return shade(mesh);
              };
              const centre = chunkCentre(key);
              const far = recentred(build, centre.x, centre.z);
              const range = kind === "tree" ? TREE_RANGE : BUSH_RANGE;
              // ERYRI: within 310 m each tree and bush in detail, branches and leaves (grove.ts), the usual beyond
              const near = () => {
                const group = grove(some, groundHeight, kind, Math.floor(Math.abs(some[0])) % 11);
                group.name = `vegetation:${name}:${key}`;
                return shade(group);
              };
              const lod = detailedPlants ? { build: recentred(near, centre.x, centre.z), range: nearTrees, far: { build: far, range } } : { build: far, range };
              put("vegetation", `${name}:${key}`, `${list.length}:${some[0]}:${some[some.length - 1]}`, { ...lod, parent: vegetationGroup, ...centre, ready: groundReady(key), tile: key });
            }
          } catch (e) {
            failed.push({ key: `vegetation:${name}`, reason: reasonOf(e) });
          }
          yield;
        }
        commit("vegetation");
      }
    },
    function* () {
      // the buildings: their solids (the castle's after them), drawn tile by tile (spread: a frame after each part)
      if (manifest.buildings) {
        try {
          // (each measured up from its floor: on a slope, its rooms and its uphill wall keep their height)
          // (a row of houses mapped as one building split into its houses, terraces.ts)
          // (and its door no more steps above the road's edge than fit before the road: a flight never runs across it)
          // (whether a point's on a road, a footway, a path or public steps: a door's flight stops at the kerb; made
          // once, for the doors' floors and their steps)
          const kerb = yield* roadRoomJob(roadList, 1, "every way");
          const split = yield* splitTerracesJob(yield* parseBuildingsJob({ buildings: yield* mergedJob("buildings") }));
          const floored = floorForDoor(roadList, groundHeight, kerb);
          const all: ReturnType<typeof floored<(typeof split)[number]>>[] = [];
          for (let i = 0; i < split.length; i++) {
            all.push(floored(split[i]));
            if (i % 25 === 24) yield; // (a door's floor is a search out to its kerb)
          }
          onRoad = (x: number, z: number) => kerb(x, z).room === 0;
          yield;
          const bs: number[][] = [], bTops: number[] = [], bBottoms: number[] = [];
          let stood = 0;
          for (const building of all) {
            if (++stood % 25 === 0) yield;
            // a canopy (a roof on posts): its roof raised off the ground, walked and driven under, and its posts
            const canopy = canopySolids(building);
            if (canopy.length) {
              for (const c of canopy) {
                bs.push(c.points);
                bBottoms.push(c.bottom);
                bTops.push(c.top);
              }
              continue;
            }
            bs.push(building.points);
            bBottoms.push(-Infinity);
            bTops.push(building.top);
            // the steps up to its door: solid, walked up (each a riser), standing on the ground below (not down to
            // the ground's bottom: the walk network's paths go past them)
            for (const st of doorSteps(building, groundHeight, onRoad)) {
              bs.push(st.points);
              bBottoms.push(st.bottom);
              bTops.push(st.top);
            }
          }
          replaceFront(solid, buildingSolids, bs);
          replaceFront(solidTops, buildingSolids, bTops);
          replaceFront(solidBottoms, buildingSolids, bBottoms); // (not spread into a call: a county's overflowed the stack)
          buildingSolids = bs.length;
          buildingList = all;
          yield;
          const replaced = (region().landmarks ?? []).flatMap((l) => l.replaces ?? []);
          const byChunk = groupByChunk(withoutReplaced(all, replaced), (b) => ({ x: b.points[0], z: b.points[1] }), tileSize);
          let chunks = 0;
          for (const [key, list] of byChunk) {
            if (++chunks % 60 === 0) yield;
            const build = () => {
              const holesFor = (b: Building) => wallHoles(facadeLayout(b, groundHeight));
              const { walls: wallsOnly, roofs, stacks } = buildBuildingGeometries(list, BUILDING_FOOTING, holesFor);
              const facade = buildFacadeGeometries(list, groundHeight, onRoad);
              const walls = mergeGeometries([wallsOnly, stacks, facade.bays].filter((g) => g.getAttribute("position").count)) ?? wallsOnly; // (with the chimneys, eaves and bays)
              const wallMesh = new THREE.Mesh(walls, wallMaterial);
              wallMesh.name = `buildings:walls:${key}`;
              const roofMesh = new THREE.Mesh(roofs, roofMaterial);
              roofMesh.name = `buildings:roofs:${key}`;
              const glassMesh = new THREE.Mesh(facade.glass, windowGlass);
              glassMesh.name = `buildings:glass:${key}`;
              // window frames, sills, curtains, doors and steps in one mesh, coloured by vertex: one draw; and only
              // drawn near enough to see (past that they're a pixel or less)
              const frames = facade.frames;
              const trimMesh = new THREE.Mesh(mergeGeometries([frames, facade.doors, facade.steps]) ?? facade.doors, doorMaterial); // (and the steps up to the doors, slate)
              trimMesh.name = `buildings:trim:${key}`;
              frames.dispose();
              trims.push({ mesh: trimMesh, ...chunkCentre(key) }); // (its chunk is added to the scene as soon as it's built)
              const piece = new THREE.Group();
              piece.name = `buildings:${key}`;
              piece.add(wallMesh, roofMesh, trimMesh, glassMesh);
              return shade(piece);
            };
            // built as far off as they're seen (on the coarse heights out there), and built again on the detailed
            // heights when those come, so floors, doors and windows sit where the rooms inside them are
            // every tile its buildings stand on (one across a tile's edge has its door and windows placed on the
            // other tile's ground too: rebuilt when that one's detailed heights come, or a door sat up to 1.2 m off)
            const tiles = new Set<string>();
            for (const b of list) for (let k = 0; k < b.points.length; k += 2) tiles.add(tileKey(Math.floor(b.points[k] / tileSize), Math.floor(b.points[k + 1] / tileSize)));
            // beyond the full range: the plain blocks, walls and roofs only, casting no shadow
            const farBuild = () => {
              const { walls, roofs } = buildBuildingGeometries(list, BUILDING_FOOTING);
              const g = new THREE.Group();
              g.name = `buildings:far:${key}`;
              g.add(new THREE.Mesh(walls, wallMaterial), new THREE.Mesh(roofs, roofMaterial));
              return g;
            };
            put("buildings", key, list.map((b) => `${b.id}`).join(","), {
              build: recentred(build, chunkCentre(key).x, chunkCentre(key).z), parent: buildingGroup, ...chunkCentre(key), range: BUILDING_FULL_RANGE, tile: key, tiles,
              far: { build: recentred(farBuild, chunkCentre(key).x, chunkCentre(key).z), range: BUILDING_RANGE },
            });
          }
        } catch (e) {
          failed.push({ key: "buildings", reason: reasonOf(e) });
        }
        commit("buildings");
      }
    },
    function* () {
      // walls, hedges and fences: never across a road (a gap wherever one crosses), a gate in every field and yard
      if (manifest.barriers) {
        try {
          const airLines = airfield ? [...airfield.runways.map((r) => ({ kind: "runway", ...r })), ...airfield.taxiways.map((t) => ({ kind: "taxiway", ...t }))] : [];
          // (and a gate where a house's flight of steps goes out through its garden wall: facades.ts doorWays)
          const ways = yield* doorWaysJob(buildingList, groundHeight, onRoad);
          // (and a gateway in each private zone's wall, where its gate hangs: the region's)
          const wired = withBarbedWire(parseBarriers({ barriers: yield* mergedJob("barriers") }));
          yield;
          // (cut where roads cross, then gated: a barrier at a time, a slice a frame; a county's at once was 0.6 s)
          const open = yield* roadOpenerJob([...roadList, ...airLines, ...ways], airfield?.aprons ?? []);
          const opened: Barrier[] = [];
          for (let i = 0; i < wired.length; i++) {
            open(wired[i], opened);
            if (i % 50 === 49) yield;
          }
          yield;
          const gate = yield* gateAdderJob(roadList);
          let all: Barrier[] = [];
          for (let i = 0; i < opened.length; i++) {
            gate(opened[i], all);
            if (i % 50 === 49) yield;
          }
          for (const z of region().privateZones ?? []) all = all.flatMap((b) => cutGateway(b.points, z.gate, z.gatewayHalf).map((points) => ({ ...b, points })));
          barrierList = all;
          yield;
          const sigOf = (list: { id: string; points: number[] }[]) => list.map((b) => `${b.id}:${b.points.length}:${b.points[0]}`).join(",");
          for (const kind of Object.keys(BARRIER_KINDS)) {
            if (kind === "fence") continue; // fences are posts and rails, below
            yield;
            const material = barrierMaterials.get(kind)!;
            const some = all.filter((b) => b.kind === kind);
            for (const [key, list] of yield* byTile(some)) {
              const build = () => {
                const mesh = new THREE.Mesh(buildBarrierGeometry(list, kind, groundHeight), material);
                mesh.name = `barriers:${kind}:${key}`;
                return shade(mesh);
              };
              put("barriers", `${kind}:${key}`, sigOf(list), { build: recentred(build, chunkCentre(key).x, chunkCentre(key).z), parent: barrierGroup, ...chunkCentre(key), range: BARRIER_RANGE, ready: groundReady(key), tile: key });
            }
          }
          for (const [key, list] of yield* byTile(all.filter((b) => b.kind === "barbed"))) {
            const build = () => {
              const { posts, wire } = buildBarbedWire(list, groundHeight);
              const fence = new THREE.Group();
              fence.name = `barriers:barbed:${key}`;
              fence.add(new THREE.Mesh(posts, postMaterial), new THREE.LineSegments(wire, wireMaterial));
              return shade(fence);
            };
            put("barriers", `barbed-wire:${key}`, sigOf(list), { build: recentred(build, chunkCentre(key).x, chunkCentre(key).z), parent: barrierGroup, ...chunkCentre(key), range: BARRIER_RANGE, ready: groundReady(key), tile: key });
          }
          for (const [key, list] of yield* byTile(all.filter((b) => b.kind === "fence"))) {
            const build = () => {
              const mesh = new THREE.Mesh(buildPostAndRail(list, groundHeight), fenceMaterial);
              mesh.name = `barriers:fence:${key}`;
              return shade(mesh);
            };
            put("barriers", `fence:${key}`, sigOf(list), { build: recentred(build, chunkCentre(key).x, chunkCentre(key).z), parent: barrierGroup, ...chunkCentre(key), range: BARRIER_RANGE, ready: groundReady(key), tile: key });
          }
        } catch (e) {
          failed.push({ key: "barriers", reason: reasonOf(e) });
        }
        commit("barriers");
      }
    },
    function* () {
      // the streets: kerbs, pavements and painted lines, laid round the houses and the garden walls (streets.ts)
      if (manifest.roads && manifest.buildings) {
        try {
          const feet = buildObstacleIndex([], 32);
          yield* batches(buildingList, 100, (some) => addToIndex(feet, some.filter((b) => !isCanopy(b)).map((b) => b.points)));
          const ground = yield* streetGroundJob(roadList, buildingList, (x, z) => insideAny(x, z, feet), barrierList);
          yield;
          pavements.clear();
          for (const [key, list] of yield* byTile(roadList.map((road, n) => ({ id: road.id, road, n, points: road.points })))) {
            const build = () => {
              const mesh = new THREE.Mesh(buildStreets(list, ground, groundHeight, (x, z) => pavements.add(x, z)), roadMaterials.paved);
              mesh.name = `roads:street:${key}`;
              return shade(mesh);
            };
            put("streets", key, list.map(({ road }) => `${road.id}:${road.points.length}`).join(","), { build: recentred(build, chunkCentre(key).x, chunkCentre(key).z), parent: roadGroup, ...chunkCentre(key), range: STREET_RANGE, ready: groundReady(key), tile: key });
          }
        } catch (e) {
          failed.push({ key: "streets", reason: reasonOf(e) });
        }
        commit("streets");
      }
    },
    () => {
      layersVersion++;
      const size = sectorSet?.size ?? 0;
      laidGround = sectorSet?.loaded().filter((s) => held.has(sectorKey(s))).map(([i, j]) => ({ x0: i * size, z0: j * size, x1: (i + 1) * size, z1: (j + 1) * size }));
    },
  ];
  const layout = () => runSteps(layoutSteps());
  /** The same, a layer a frame (as you go: a sector's coming laid out without a stall of seconds). */
  const layoutSpread = (urgent: boolean) =>
    // (a frame drawn between, where there are frames; else just the rest of the queue first)
    spreadSteps(layoutSteps(), () => new Promise<void>((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => setTimeout(r, 0)) : setTimeout(r, 0))), undefined, urgent ? LAYOUT_NOW_MS : LAYOUT_MS);

  // the sectors round where play starts (all of them, unless the caller gives a radius), then the layers from them
  {
    const keys = sectorSet ? sectorSet.update(near?.x ?? 0, near?.z ?? 0).fetch.map(sectorKey) : ["all"];
    const got = await Promise.all(keys.map((k) => fetchSector(k)));
    keys.forEach((k, i) => held.set(k, got[i]));
    layout();
  }
  let sectorsBusy = false;
  /** Hold the sectors round (x, z), fetch the new ones and drop those well behind, then lay the layers out again. */
  const streamSectors = (x: number, z: number) => {
    if (!sectorSet || sectorsBusy) return;
    const { fetch, drop } = sectorSet.update(x, z);
    if (!fetch.length && !drop.length) return;
    sectorsBusy = true;
    // (where you stand has nothing laid out yet, a jump across the map: quickly then, not smoothly)
    const here = sectorSet.keysAt(Math.floor(x / sectorSet.size), Math.floor(z / sectorSet.size));
    const urgent = fetch.some((s) => here.includes(sectorKey(s)));
    for (const s of drop) held.delete(sectorKey(s));
    void Promise.all(fetch.map(async (s) => held.set(sectorKey(s), await fetchSector(sectorKey(s)))))
      .then(() => layoutSpread(urgent))
      .finally(() => (sectorsBusy = false));
  };


  const floodlit = { value: 0 };
  const floodGlows: THREE.SpriteMaterial[] = [];
  /** The masonry, floodlit from round `floodCentre` (each structure's own middle). */
  const masonry = (floodCentre: { value: THREE.Vector2 }) => {
    const structureMaterial = new THREE.MeshStandardMaterial({ color: STRUCTURE_COLOUR, roughness: 1 });
    applyLook(structureMaterial, "castle", photos(), eryri(), graphicsWanted().eryriTextures); // the castle's masonry
    // Floodlit at night, as Harlech castle is: warm lamps at the foot of the walls wash the stone brightest at the
    // base, fading with height, on the wall faces rather than the tops
    {
      const before = structureMaterial.onBeforeCompile;
      structureMaterial.onBeforeCompile = (shader, renderer) => {
        before?.call(structureMaterial, shader, renderer);
        shader.uniforms.floodlit = floodlit;
        shader.uniforms.floodCentre = floodCentre;
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nattribute float aboveGround;\nvarying float vAbove;\nvarying vec3 vFloodNormal;\nvarying vec3 vFloodPos;")
          .replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\nvAbove = aboveGround;\nvFloodNormal = normalize(mat3(modelMatrix) * objectNormal);\nvFloodPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
          );
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform float floodlit;\nuniform vec2 floodCentre;\nvarying float vAbove;\nvarying vec3 vFloodNormal;\nvarying vec3 vFloodPos;")
          .replace(
            "#include <emissivemap_fragment>",
            `#include <emissivemap_fragment>
            {
              vec3 n = normalize(vFloodNormal);
              float face = 1.0 - smoothstep(0.35, 0.9, abs(n.y));                          // walls, not tops
              vec2 out2 = vFloodPos.xz - floodCentre;
              float outward = smoothstep(-0.2, 0.6, dot(n.xz, out2 / max(length(out2), 1.0))); // the outer faces; the courtyard stays dark
              float rise = 0.12 + 0.88 * exp(-max(vAbove, 0.0) / 9.0);                      // brightest at the foot, greying up the towers
              // the masonry: blocks of stone a little lighter or darker, so it reads as stone from afar
              vec3 cell = floor(vFloodPos * vec3(1.6, 2.4, 1.6));
              float stone = 0.78 + 0.32 * fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
              totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.4) * (0.95 * floodlit * face * outward * rise * stone);
            }`,
          );
      };
      const key = structureMaterial.customProgramCacheKey.bind(structureMaterial);
      structureMaterial.customProgramCacheKey = () => `${key()}|floodlit`;
    }
    return structureMaterial;
  };
  const buildStructure = async (s: WorldManifest["structures"][number]) => {
    const floodCentre = { value: new THREE.Vector2() };
    try {
      const survey = await files.buf(s.file);
      const structureMaterial = masonry(floodCentre);
      const heights = decodeGrid(survey, s.cols, s.rows, height);
      fillDropouts(heights, s.cols, s.rows); // (the survey's one-cell gaps: a wall you'd drop through)
      // the castle as it's built over the survey's tops (castlePlan.ts): at half the cell, its wall-walks
      // levelled, its openings arched, its stairs laid. Every cell a block from its bottom to its top
      let g: CastleGrid = { x: s.x, z: s.z, cols: s.cols, rows: s.rows, cell: s.cell, heights };
      const own = region().structures?.[s.name]; // (the region's plan and towers for it, by its name)
      const plan = own?.plan;
      let bottoms: Float32Array = new Float32Array(g.cols * g.rows).fill(-Infinity);
      if (plan) {
        g = refine(g);
        carveWalks(g, plan.walks);
        bottoms = archOver(g, plan.openings, groundHeight);
        // (each on its own: one that can't be laid, said so and left out, takes none of the others with it)
        for (const stair of plan.stairs) {
          try {
            layStairs(g, [stair], groundHeight);
          } catch (e) {
            console.warn(`castle stairs: ${(e as Error).message}`);
          }
        }
      }
      const baseAt = (i: number, j: number) => groundHeight(g.x + (i + 0.5) * g.cell, g.z + (j + 0.5) * g.cell) - STRUCTURE_FOOTING;
      for (let j = 0; j < g.rows; j++) {
        for (let i = 0; i < g.cols; i++) {
          const top = g.heights[j * g.cols + i];
          if (Number.isNaN(top)) continue;
          const x0 = g.x + i * g.cell;
          const z0 = g.z + j * g.cell;
          solid.push([x0, z0, x0 + g.cell, z0, x0 + g.cell, z0 + g.cell, x0, z0 + g.cell]);
          solidTops.push(top);
          solidBottoms.push(bottoms[j * g.cols + i]);
        }
      }
      // how it's drawn: its towers as drums and its walls battlemented (castleDrawing.ts), the blocks the drums
      // stand in left undrawn (still solid)
      const dressing = plan ? dressCastle(g, own?.towers ?? [], groundHeight, STRUCTURE_FOOTING) : undefined;
      const drawn = dressing ? g.heights.map((h, k) => (dressing.hidden[k] ? NaN : h)) : g.heights;
      const mesh = new THREE.Mesh(
        buildStructureGeometry(drawn, g.cols, g.rows, g.cell, baseAt, (i, j) => {
          const b = bottoms[j * g.cols + i];
          return Number.isFinite(b) ? b : undefined;
        }),
        structureMaterial,
      );
      mesh.name = `structure:${s.name}`;
      shade(mesh);
      const drums = dressing && dressing.positions.length ? new THREE.Mesh(new THREE.BufferGeometry(), structureMaterial) : undefined;
      if (drums && dressing) {
        drums.geometry.setAttribute("position", new THREE.BufferAttribute(dressing.positions, 3));
        drums.geometry.setAttribute("normal", new THREE.BufferAttribute(dressing.normals, 3));
        drums.geometry.computeBoundingSphere();
        drums.name = `structure-towers:${s.name}`;
        shade(drums);
      }
      // how high each point of the walls stands above the ground there, for the floodlights' fall-off
      for (const m of drums ? [mesh, drums] : [mesh]) {
        const pos = m.geometry.getAttribute("position");
        const above = new Float32Array(pos.count);
        for (let k = 0; k < pos.count; k++) above[k] = pos.getY(k) - groundHeight(g.x + pos.getX(k), g.z + pos.getZ(k));
        m.geometry.setAttribute("aboveGround", new THREE.BufferAttribute(above, 1));
      }
      // the floodlights themselves: warm glows on the ground just outside the walls, every 30 degrees round
      {
        let cx = 0, cz = 0, n = 0;
        for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) if (!Number.isNaN(g.heights[j * g.cols + i])) { cx += i; cz += j; n++; }
        cx /= n || 1;
        cz /= n || 1;
        floodCentre.value.set(g.x + cx * g.cell, g.z + cz * g.cell);
        const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < g.cols && j < g.rows && !Number.isNaN(g.heights[Math.floor(j) * g.cols + Math.floor(i)]);
        const lamps = new THREE.Group();
        lamps.name = `floodlights:${s.name}`;
        const glow = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffb860, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false });
        for (let a = 0; a < 360; a += 18) {
          const dx = Math.cos((a * Math.PI) / 180), dz = Math.sin((a * Math.PI) / 180);
          // from outside the castle inwards to the outer wall (the middle is an open courtyard)
          let r = Math.hypot(g.cols, g.rows);
          while (r > 0 && !inside(cx + dx * r, cz + dz * r)) r -= 0.5;
          if (r <= 0) continue;
          const x = g.x + (cx + dx * (r + 1)) * g.cell, z = g.z + (cz + dz * (r + 1)) * g.cell;
          const sprite = new THREE.Sprite(glow);
          sprite.position.set(x, groundHeight(x, z) + 1, z);
          sprite.scale.set(10, 3.5, 1);
          lamps.add(sprite);
        }
        group.add(lamps);
        floodGlows.push(glow);
      }
      mesh.position.set(s.x, 0, s.z);
      group.add(mesh);
      if (drums) {
        drums.position.set(s.x, 0, s.z);
        group.add(drums);
      }
    } catch (e) {
      failed.push({ key: `structure:${s.name}`, reason: reasonOf(e) });
    }
  };
  /** Whether the ground under all of a structure is held in detail (its walls are measured up from it). */
  const grounded = (s: WorldManifest["structures"][number]) => {
    const a = tileOf(s.x, s.z, tileSize), z = tileOf(s.x + s.cols * s.cell, s.z + s.rows * s.cell, tileSize);
    for (let tz = a.tz; tz <= z.tz; tz++) for (let tx = a.tx; tx <= z.tx; tx++) if (tileNo.has(tileKey(tx, tz)) && !tileHeights.has(tileKey(tx, tz))) return false;
    return true;
  };
  // (on a map of several worlds, each when you're there: a castle 130 km off has no ground to stand on yet)
  let structuresToCome = manifest.far?.parts ? manifest.structures.filter((s) => !grounded(s)) : [];
  for (const s of manifest.structures) if (!structuresToCome.includes(s)) await buildStructure(s);
  streamStructures = () => {
    const now = structuresToCome.filter(grounded);
    if (!now.length) return;
    structuresToCome = structuresToCome.filter((s) => !now.includes(s));
    for (const s of now) void buildStructure(s).then(() => layersVersion++);
  };

  // the lamps' glows follow the floodlights
  const flood = { get value() { return floodlit.value; }, set value(v: number) { floodlit.value = v; for (const g of floodGlows) g.opacity = Math.min(1, v * 1.2); } };
  const detailed = (tx: number, tz: number) => {
    const key = tileKey(tx, tz);
    return !manifest.coarse || tileHeights.has(key) || tileFailedAt.has(key);
  };
  const coverAt = (x: number, z: number) => {
    if (!manifest.cover) return undefined;
    const tx = Math.floor(x / tileSize), tz = Math.floor(z / tileSize);
    const c = coverSamples ? coarseCovers.get(tileKey(tx, tz)) : undefined;
    // (beyond the held sectors: the far level's cover, at 16 m)
    const fc = !c && farLevel?.cover ? farCoverOf(tileKey(tx, tz)) : undefined;
    const n = c ? coverSamples : (farLevel?.cover?.samples ?? 0);
    const cov = c ?? fc;
    if (!cov || !n) return undefined;
    const step = tileSize / (n - 1);
    const i = Math.round((x - tx * tileSize) / step), j = Math.round((z - tz * tileSize) / step);
    return manifest.cover.classes[cov[j * n + i]];
  };
  return { group, failed, setRoadWetness(rain: number) {
    const wet = wetRoad(rain);
    roadMaterials.paved.roughness = wet.roughness;
    roadMaterials.paved.color.setHex(ROAD_COLOURS.paved).multiplyScalar(wet.shade);
  }, groundHeight, floorHeight, detailed, readGround, chunks, solid, solidTops, solidBottoms, coverAt, pavedAt: (x, z) => pavements.has(x, z), get roads() {
      return roadList;
    },
    get buildings() {
      return buildingList;
    },
    get water() {
      return waterList;
    },
    get barriers() {
      return barrierList;
    },
    get trees() {
      return treeList;
    },
    layersVersion: () => layersVersion,
    laidGround: () => laidGround,
    floodlit: flood, update, addBridges, setRailLine: (line: number[], more: number[][] = []) => ((railLine = line), (otherLines = more), addBridges([])),
    decks: () => ({ road: roadBridges, rail: railBridges, platforms, level: levelWays }),
    setPlatforms: (lines: number[][], widths: number[] = []) => {
      // (each with a slope up at either end: a 0.9 m step was a wall, or a lucky jump)
      const ends = lines.flatMap((pl, k) => platformEnds(pl, widths[k] ?? PLATFORM_WIDTH));
      platforms = lines.length
        ? buildSurface(lines.map((points, k) => ({ points: withRamps(points), width: widths[k] ?? PLATFORM_WIDTH })), (x, z) => terrainHeight(x, z) + PLATFORM_HEIGHT * platformRise(ends, x, z))
        : undefined;
      // the paths built already where a platform's come or gone (built before the railway came: on the ground, under
      // it) built again, on it
      const changed = [...lines.filter((pl) => !platformLines.has(pl)), ...[...platformLines].filter((pl) => !lines.includes(pl))].map((pl) => {
        const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
        for (let i = 0; i < pl.length; i += 2) (box.x0 = Math.min(box.x0, pl[i])), (box.x1 = Math.max(box.x1, pl[i])), (box.z0 = Math.min(box.z0, pl[i + 1])), (box.z1 = Math.max(box.z1, pl[i + 1]));
        return box;
      });
      platformLines = new Set(lines);
      const m = tileSize;
      for (const c of chunks)
        if (c.object && c.parent.name === "roads" && changed.some((b) => c.x >= b.x0 - m && c.x <= b.x1 + m && c.z >= b.z0 - m && c.z <= b.z1 + m)) free(c);
    },
    platformAt: (x: number, z: number) => (platforms ? deckAt(platforms, x, z) : undefined),
    setGroundCut: (room: { points: number[]; floor: number } | undefined) => {
      const planes = room ? cutPlanes(cutBox(room.points, room.floor)) : [];
      for (const m of [tileMaterial, coveredMaterial]) {
        m.clippingPlanes = planes;
        m.clipIntersection = true;
        m.needsUpdate = true;
      }
    },
    tileGround: tileSurface, holds, near: nearGround, groundRead: () => farParts.filter((q) => q.heights).length,
    railHeight, airfield, onBridge: (x: number, z: number) => deck(x, z) !== undefined };
}
