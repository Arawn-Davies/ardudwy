import * as THREE from "three";
import { decodeHeights, sampleHeight } from "./heightmap";
import type { WorldManifest } from "./manifest";
import { buildTerrainGeometry } from "./terrainMesh";
import { tileKey, tileOf, tileOrigin } from "./tileGrid";

export type LoadResult = {
  group: THREE.Group;
  failed: { key: string; reason: string }[];
  /** Terrain height under a world position; 0 where no detailed tile is loaded. */
  groundHeight: (x: number, z: number) => number;
};

const TILE_STRIDE = 2;
const BACKDROP_STRIDE = 2;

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
    return mesh;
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
  if (backdrop[0].status === "fulfilled") group.add(backdrop[0].value);
  else failed.push({ key: "backdrop", reason: reasonOf(backdrop[0].reason) });

  const groundHeight = (x: number, z: number) => {
    const { tx, tz } = tileOf(x, z, tileSize);
    const heights = tileHeights.get(tileKey(tx, tz));
    if (!heights) return 0;
    const o = tileOrigin(tx, tz, tileSize);
    return sampleHeight(heights, samples, spacing, x - o.x, z - o.z);
  };

  return { group, failed, groundHeight };
}
