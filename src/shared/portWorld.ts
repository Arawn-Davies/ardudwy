/**
 * The web game's world, for the native ports: loadWorld and streamChunks run exactly as in the browser
 * (in QuickJS on a port's world thread), and this mirrors the resulting scene to the port as changes:
 * meshes that appeared (their arrays, matrix and colour), meshes that went, and what's shown or hidden.
 * The port uploads and draws; it never builds any of the world itself.
 */
import * as THREE from "three";
import { parseManifest } from "../world/manifest";
import { streamChunks } from "../world/chunks";
import { loadWorld, type LoadResult } from "../world/world";

/** A mesh as the port uploads it. */
export type MirrorMesh = {
  id: number;
  name: string;
  position: Float32Array;
  normal: Float32Array;
  colour?: Float32Array; // per vertex (linear), if the material uses vertex colours
  index?: Uint32Array;
  matrix: Float32Array; // world matrix, column-major
  hex: number; // the material's colour (sRGB hex)
  glow: number; // 1 for what lights up after dark (window glass)
  instances?: Float32Array; // an instanced mesh: a matrix each
  tints?: Float32Array; // and a colour each (linear)
};

export type MirrorChanges = { add: MirrorMesh[]; remove: number[]; show: number[]; hide: number[] };

const CHUNKS_PER_SYNC = 6; // chunks built per sync (the browser builds 2 a frame at 60 frames a second)

/** Browser bits QuickJS lacks, so the shared world code runs as it is (and asks for plain surfaces). */
export function polyfill(): void {
  const g = globalThis as Record<string, unknown>;
  if (!g.location) g.location = { search: "?plain" };
  if (!g.URLSearchParams)
    g.URLSearchParams = class {
      constructor(private s: string) {}
      has(k: string) {
        return this.s.includes(k);
      }
    };
  if (!g.TextDecoder)
    g.TextDecoder = class {
      decode(b: ArrayBuffer | Uint8Array) {
        const u = b instanceof Uint8Array ? b : new Uint8Array(b);
        let out = "";
        for (let i = 0; i < u.length; ) {
          const c = u[i++];
          let cp = c;
          if (c >= 0xf0) cp = ((c & 7) << 18) | ((u[i++] & 63) << 12) | ((u[i++] & 63) << 6) | (u[i++] & 63);
          else if (c >= 0xe0) cp = ((c & 15) << 12) | ((u[i++] & 63) << 6) | (u[i++] & 63);
          else if (c >= 0xc0) cp = ((c & 31) << 6) | (u[i++] & 63);
          out += String.fromCodePoint(cp);
        }
        return out;
      }
    };
}

/**
 * Start loading the world from `readFile` (a path under the world's folder, e.g. "world/manifest.json",
 * to its bytes, or undefined if missing). `ready()` says when it's up; then `sync()` streams and mirrors.
 */
export function createWorldMirror(readFile: (path: string) => ArrayBuffer | undefined, startX: number, startZ: number, distance = 1) {
  polyfill();
  const fetchBuf = (url: string) => {
    const b = readFile(url);
    return b ? Promise.resolve(b) : Promise.reject(new Error(`missing ${url}`));
  };
  let world: LoadResult | undefined;
  let error = "";
  const manifestBytes = readFile("world/manifest.json");
  if (!manifestBytes) error = "world/manifest.json is missing";
  else {
    const manifest = parseManifest(JSON.parse(new TextDecoder().decode(manifestBytes)));
    loadWorld(manifest, "world/", fetchBuf, { x: startX, z: startZ }).then(
      (w) => {
        world = w;
        streamChunks(w.chunks, startX, startZ, distance, Infinity);
      },
      (e) => (error = String((e as Error)?.stack ?? e)),
    );
  }

  const ids = new WeakMap<THREE.Object3D, number>();
  const known = new Map<number, boolean>(); // id -> shown
  let next = 1;
  const camera = new THREE.PerspectiveCamera();

  const describe = (m: THREE.Mesh, id: number): MirrorMesh | undefined => {
    const g = m.geometry as THREE.BufferGeometry;
    const pos = g?.getAttribute("position");
    if (!pos) return undefined;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    m.updateWorldMatrix(true, false);
    const out: MirrorMesh = {
      id,
      name: m.name || m.parent?.name || "",
      position: pos.array as Float32Array,
      normal: (g.getAttribute("normal")?.array as Float32Array) ?? new Float32Array(0),
      colour: mat?.vertexColors ? (g.getAttribute("color")?.array as Float32Array | undefined) : undefined,
      index: g.getIndex() ? new Uint32Array(g.getIndex()!.array) : undefined,
      matrix: new Float32Array(m.matrixWorld.elements),
      hex: mat?.color ? mat.color.getHex() : 0xffffff,
      glow: /glass/.test(m.name) ? 1 : 0,
    };
    const inst = m as THREE.Mesh & Partial<THREE.InstancedMesh>;
    if (inst.isInstancedMesh && inst.instanceMatrix) {
      out.instances = (inst.instanceMatrix.array as Float32Array).slice(0, (inst.count ?? 0) * 16);
      if (inst.instanceColor) out.tints = (inst.instanceColor.array as Float32Array).slice(0, (inst.count ?? 0) * 3);
    }
    return out;
  };

  return {
    ready: () => world !== undefined,
    error: () => error,
    /** The solid ground at (x, z): the web game's own (detailed tiles, decks, the backdrop). */
    floorAt: (x: number, z: number) => (world ? world.floorHeight(x, z) : 0),
    /** The ground on an n x n grid from (x0, z0), `step` metres apart (row by row along x), for the port's player. */
    floorGrid(x0: number, z0: number, n: number, step: number): Float32Array {
      const out = new Float32Array(n * n);
      if (!world) return out;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[j * n + i] = world.floorHeight(x0 + i * step, z0 + j * step);
      return out;
    },
    /** Stream round (x, z) as the browser does, and say what changed since the last sync. */
    sync(x: number, z: number): MirrorChanges {
      const changes: MirrorChanges = { add: [], remove: [], show: [], hide: [] };
      if (!world) return changes;
      world.update(x, z);
      streamChunks(world.chunks, x, z, distance, CHUNKS_PER_SYNC);
      // each terrain tile's level of detail, for a viewer here
      camera.position.set(x, world.groundHeight(x, z) + 2, z);
      camera.updateMatrixWorld();
      world.group.traverse((o) => {
        if ((o as THREE.LOD).isLOD) (o as THREE.LOD).update(camera);
      });
      world.group.updateMatrixWorld();
      // what's there, and what's shown (everything up the parents visible)
      const seen = new Set<number>();
      const walk = (o: THREE.Object3D, shown: boolean) => {
        const vis = shown && o.visible;
        if ((o as THREE.Mesh).isMesh) {
          let id = ids.get(o);
          if (id === undefined) {
            id = next++;
            ids.set(o, id);
          }
          seen.add(id);
          const was = known.get(id);
          if (was === undefined) {
            const d = describe(o as THREE.Mesh, id);
            if (d) {
              changes.add.push(d);
              known.set(id, vis);
              if (!vis) changes.hide.push(id);
            }
          } else if (was !== vis) {
            known.set(id, vis);
            (vis ? changes.show : changes.hide).push(id);
          }
        }
        for (const c of o.children) walk(c, vis);
      };
      walk(world.group, true);
      for (const id of known.keys())
        if (!seen.has(id)) {
          known.delete(id);
          changes.remove.push(id);
        }
      return changes;
    },
  };
}
