import * as THREE from "three";
import { buildBuildingGeometries, parseBuildings } from "./buildings";
import { decodeGrid, decodeHeights, sampleSurface } from "./heightmap";
import type { WorldManifest } from "./manifest";
import { type Surface, buildRoadGeometry, parseRoads, surfaceOf } from "./roads";
import { buildStructureGeometry } from "./structures";
import { buildTerrainGeometry } from "./terrainMesh";
import { buildVegetationMesh, decodePlants } from "./vegetation";
import { buildWaterGeometry, parseWater } from "./water";
import { tileKey, tileOf, tileOrigin } from "./tileGrid";

export type LoadResult = {
  group: THREE.Group;
  failed: { key: string; reason: string }[];
  /** Height of the drawn ground under a world position: detailed tiles, else the backdrop, else 0. */
  groundHeight: (x: number, z: number) => number;
  /**
   * The lowest a viewer may stand: the drawn ground, except that just outside
   * the detailed tiles (where the backdrop is lowered beneath them) it never
   * drops below the tiles' edge.
   */
  floorHeight: (x: number, z: number) => number;
};

const TILE_STRIDE = 2;
const BACKDROP_STRIDE = 1;

const ROAD_LIFT = 0.15; // metres above the terrain
const ROAD_COLOURS: Record<Surface, number> = { paved: 0x3c3f42, track: 0x8a7a5e, path: 0xb5a98c };
const STRUCTURE_COLOUR = 0x8d877a;
const WATER_COLOUR = 0x3f6478;
const WATER_LIFT = 0.05;
const WALL_COLOUR = 0xa39c8f;
const ROOF_COLOUR = 0x4a4f57; // slate
const STRUCTURE_FOOTING = 0.5; // metres the walls continue below ground

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function loadWorld(
  manifest: WorldManifest,
  baseUrl: string,
  fetchBuf: (url: string) => Promise<ArrayBuffer>,
): Promise<LoadResult> {
  const group = new THREE.Group();
  const failed: LoadResult["failed"] = [];
  const tileHeights = new Map<string, Float32Array>();
  const { tileSize, samples, height } = manifest;
  const spacing = tileSize / (samples - 1);

  const tileMaterial = new THREE.MeshStandardMaterial({ color: 0x6f8f5a, roughness: 1 });
  const backdropMaterial = new THREE.MeshStandardMaterial({ color: 0x7d9478, roughness: 1 });

  const tileJobs = manifest.tiles.map(async (t) => {
    const heights = decodeHeights(await fetchBuf(baseUrl + t.file), samples, height);
    const mesh = new THREE.Mesh(
      buildTerrainGeometry(heights, samples, spacing, TILE_STRIDE),
      tileMaterial,
    );
    const o = tileOrigin(t.tx, t.tz, tileSize);
    mesh.name = `tile:${tileKey(t.tx, t.tz)}`;
    mesh.position.set(o.x, 0, o.z);
    return { key: tileKey(t.tx, t.tz), mesh, heights };
  });

  const b = manifest.backdrop;
  const backdropJob = (async () => {
    const heights = decodeHeights(await fetchBuf(baseUrl + b.file), b.samples, height);
    const mesh = new THREE.Mesh(
      buildTerrainGeometry(heights, b.samples, b.spacing, BACKDROP_STRIDE),
      backdropMaterial,
    );
    const half = ((b.samples - 1) / 2) * b.spacing;
    mesh.name = "backdrop";
    mesh.position.set(-half, 0, -half);
    return { mesh, heights, half };
  })();

  const [tiles, backdrop] = await Promise.all([
    Promise.allSettled(tileJobs),
    Promise.allSettled([backdropJob]),
  ]);

  tiles.forEach((r, i) => {
    const t = manifest.tiles[i];
    if (r.status === "fulfilled") {
      group.add(r.value.mesh);
      tileHeights.set(r.value.key, r.value.heights);
    } else {
      failed.push({ key: tileKey(t.tx, t.tz), reason: reasonOf(r.reason) });
    }
  });
  let far: { heights: Float32Array; half: number } | undefined;
  if (backdrop[0].status === "fulfilled") {
    group.add(backdrop[0].value.mesh);
    far = backdrop[0].value;
  } else failed.push({ key: "backdrop", reason: reasonOf(backdrop[0].reason) });

  const tileSurface = (x: number, z: number): number | undefined => {
    const { tx, tz } = tileOf(x, z, tileSize);
    const heights = tileHeights.get(tileKey(tx, tz));
    if (!heights) return undefined;
    const o = tileOrigin(tx, tz, tileSize);
    return sampleSurface(heights, samples, spacing, TILE_STRIDE, x - o.x, z - o.z);
  };
  const backdropSurface = (x: number, z: number): number => {
    if (!far || Math.abs(x) > far.half || Math.abs(z) > far.half) return 0;
    return sampleSurface(far.heights, b.samples, b.spacing, BACKDROP_STRIDE, x + far.half, z + far.half);
  };
  const groundHeight = (x: number, z: number) => tileSurface(x, z) ?? backdropSurface(x, z);

  const txs = manifest.tiles.map((t) => t.tx);
  const tzs = manifest.tiles.map((t) => t.tz);
  const edge = 1e-6; // stay just inside the last tile when clamping onto its far edge
  const extent = {
    x0: Math.min(...txs) * tileSize,
    x1: (Math.max(...txs) + 1) * tileSize - edge,
    z0: Math.min(...tzs) * tileSize,
    z1: (Math.max(...tzs) + 1) * tileSize - edge,
  };
  const floorHeight = (x: number, z: number) => {
    const here = tileSurface(x, z);
    if (here !== undefined) return here;
    const far = backdropSurface(x, z);
    if (manifest.tiles.length === 0) return far;
    const cx = Math.min(Math.max(x, extent.x0), extent.x1);
    const cz = Math.min(Math.max(z, extent.z0), extent.z1);
    if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > b.spacing) return far;
    return Math.max(far, tileSurface(cx, cz) ?? far);
  };

  if (manifest.roads) {
    try {
      const text = new TextDecoder().decode(await fetchBuf(baseUrl + manifest.roads.file));
      const roads = parseRoads(JSON.parse(text));
      const roadGroup = new THREE.Group();
      roadGroup.name = "roads";
      for (const surface of ["paved", "track", "path"] as const) {
        const some = roads.filter((r) => surfaceOf(r.kind) === surface);
        if (some.length === 0) continue;
        const mesh = new THREE.Mesh(
          buildRoadGeometry(some, groundHeight, ROAD_LIFT),
          new THREE.MeshStandardMaterial({
            color: ROAD_COLOURS[surface],
            roughness: 1,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        );
        mesh.name = `roads:${surface}`;
        roadGroup.add(mesh);
      }
      group.add(roadGroup);
    } catch (e) {
      failed.push({ key: "roads", reason: reasonOf(e) });
    }
  }

  if (manifest.water) {
    try {
      const text = new TextDecoder().decode(await fetchBuf(baseUrl + manifest.water.file));
      const mesh = new THREE.Mesh(
        buildWaterGeometry(parseWater(JSON.parse(text)), WATER_LIFT),
        new THREE.MeshStandardMaterial({
          color: WATER_COLOUR,
          roughness: 0.35,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      mesh.name = "water";
      group.add(mesh);
    } catch (e) {
      failed.push({ key: "water", reason: reasonOf(e) });
    }
  }

  if (manifest.vegetation) {
    for (const [kind, name] of [["tree", "trees"], ["bush", "bushes"]] as const) {
      const entry = manifest.vegetation[name];
      try {
        const plants = decodePlants(await fetchBuf(baseUrl + entry.file));
        if (plants.length / 3 !== entry.count) {
          throw new Error(`expected ${entry.count} plants, got ${plants.length / 3}`);
        }
        if (entry.count === 0) continue;
        const mesh = buildVegetationMesh(plants, groundHeight, kind);
        mesh.name = `vegetation:${name}`;
        group.add(mesh);
      } catch (e) {
        failed.push({ key: `vegetation:${name}`, reason: reasonOf(e) });
      }
    }
  }

  if (manifest.buildings) {
    try {
      const text = new TextDecoder().decode(await fetchBuf(baseUrl + manifest.buildings.file));
      const { walls, roofs } = buildBuildingGeometries(parseBuildings(JSON.parse(text)), STRUCTURE_FOOTING);
      const buildingGroup = new THREE.Group();
      buildingGroup.name = "buildings";
      const wallMesh = new THREE.Mesh(walls, new THREE.MeshStandardMaterial({ color: WALL_COLOUR, roughness: 1 }));
      wallMesh.name = "buildings:walls";
      const roofMesh = new THREE.Mesh(roofs, new THREE.MeshStandardMaterial({ color: ROOF_COLOUR, roughness: 0.9 }));
      roofMesh.name = "buildings:roofs";
      buildingGroup.add(wallMesh, roofMesh);
      group.add(buildingGroup);
    } catch (e) {
      failed.push({ key: "buildings", reason: reasonOf(e) });
    }
  }

  const structureMaterial = new THREE.MeshStandardMaterial({ color: STRUCTURE_COLOUR, roughness: 1 });
  for (const s of manifest.structures) {
    try {
      const heights = decodeGrid(await fetchBuf(baseUrl + s.file), s.cols, s.rows, height);
      const baseAt = (i: number, j: number) =>
        groundHeight(s.x + (i + 0.5) * s.cell, s.z + (j + 0.5) * s.cell) - STRUCTURE_FOOTING;
      const mesh = new THREE.Mesh(
        buildStructureGeometry(heights, s.cols, s.rows, s.cell, baseAt),
        structureMaterial,
      );
      mesh.name = `structure:${s.name}`;
      mesh.position.set(s.x, 0, s.z);
      group.add(mesh);
    } catch (e) {
      failed.push({ key: `structure:${s.name}`, reason: reasonOf(e) });
    }
  }

  return { group, failed, groundHeight, floorHeight };
}
