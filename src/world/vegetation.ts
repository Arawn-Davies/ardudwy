import * as THREE from "three";
import { addDetail, makeDetail } from "./surfaces";
import { graphicsWanted } from "../ui/graphics";

export type PlantKind = "tree" | "bush";

const SHAPES: Record<PlantKind, { colour: number; width: number; detail: number }> = {
  // width is the crown's width as a fraction of the plant's height
  tree: { colour: 0x2f4f2a, width: 0.4, detail: 1 },
  bush: { colour: 0x55703a, width: 1.3, detail: 0 },
};

/** Decode little-endian float32 x, z, height triples. */
export function decodePlants(buf: ArrayBuffer): Float32Array {
  if (buf.byteLength % 12 !== 0) {
    throw new Error(`expected a multiple of 12 bytes, got ${buf.byteLength}`);
  }
  const view = new DataView(buf);
  const out = new Float32Array(buf.byteLength / 4);
  for (let i = 0; i < out.length; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

/** A plant's crown, one unit tall with its foot at y = 0: a lumpy polyhedron (finer for `high` detail). */
export function plantGeometry(kind: PlantKind, high: boolean): THREE.BufferGeometry {
  const shape = SHAPES[kind];
  const geometry = new THREE.IcosahedronGeometry(0.5, shape.detail + (high ? 1 : 0));
  // a lumpy crown, not a smooth ball: push each point in or out a little, the same for shared corners
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const bump = 1 + 0.16 * Math.sin(x * 17.3 + y * 5.1) * Math.cos(z * 13.7 - y * 7.9) + 0.07 * Math.sin((x + z) * 31);
    p.setXYZ(i, x * bump, y * bump, z * bump);
  }
  geometry.computeVertexNormals();
  // one unit tall with its foot at y = 0, whatever the polyhedron's own extent
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  geometry.translate(0, -box.min.y, 0);
  geometry.scale(1, 1 / (box.max.y - box.min.y), 1);
  return geometry;
}

/**
 * Where each plant stands, how big and which way it's turned (a 4 x 4 matrix each, column-major), and
 * its green (linear RGB): varied repeatably by its index `first + i`, so a wood isn't a grid of clones.
 */
export function plantTransforms(
  plants: Float32Array,
  groundHeight: (x: number, z: number) => number,
  kind: PlantKind,
  first = 0,
): { matrices: Float32Array; colours: Float32Array } {
  const shape = SHAPES[kind];
  const count = plants.length / 3;
  const matrices = new Float32Array(count * 16);
  const colours = new Float32Array(count * 3);
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  for (let k = 0; k < count; k++) {
    const i = first + k;
    const x = plants[k * 3];
    const z = plants[k * 3 + 1];
    const h = plants[k * 3 + 2];
    const vary = ((i * 2654435761) >>> 0) / 4294967296;
    const w = h * shape.width * (0.8 + 0.4 * vary);
    pos.set(x, groundHeight(x, z), z);
    quat.setFromAxisAngle(up, vary * Math.PI * 2);
    scale.set(w, h, w);
    m.compose(pos, quat, scale).toArray(matrices, k * 16);
    // no two trees quite the same green
    const vary2 = ((i * 1597334677) >>> 0) / 4294967296;
    tint.set(shape.colour).offsetHSL((vary2 - 0.5) * 0.05, (vary - 0.5) * 0.15, (vary2 - 0.5) * 0.12);
    colours[k * 3] = tint.r;
    colours[k * 3 + 1] = tint.g;
    colours[k * 3 + 2] = tint.b;
  }
  return { matrices, colours };
}

/** One instanced mesh: a rounded crown per plant, standing on the ground. */
export function buildVegetationMesh(
  plants: Float32Array,
  groundHeight: (x: number, z: number) => number,
  kind: PlantKind,
): THREE.InstancedMesh {
  const geometry = plantGeometry(kind, graphicsWanted().trees === "high");
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  addDetail(material, makeDetail("ground"), 1.6, 0.7); // clumps of leaves
  const count = plants.length / 3;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const { matrices, colours } = plantTransforms(plants, groundHeight, kind);
  mesh.instanceMatrix.array.set(matrices);
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) mesh.setColorAt(i, tint.setRGB(colours[i * 3], colours[i * 3 + 1], colours[i * 3 + 2]));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}
