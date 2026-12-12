import * as THREE from "three";

export type PlantKind = "tree" | "bush";

const SHAPES: Record<PlantKind, { colour: number; width: number; detail: number }> = {
  // width is the crown's width as a fraction of the plant's height
  tree: { colour: 0x2f4f2a, width: 0.65, detail: 1 },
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

/** One instanced mesh: a rounded crown per plant, standing on the ground. */
export function buildVegetationMesh(
  plants: Float32Array,
  groundHeight: (x: number, z: number) => number,
  kind: PlantKind,
): THREE.InstancedMesh {
  const shape = SHAPES[kind];
  const geometry = new THREE.IcosahedronGeometry(0.5, shape.detail);
  // one unit tall with its foot at y = 0, whatever the polyhedron's own extent
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  geometry.translate(0, -box.min.y, 0);
  geometry.scale(1, 1 / (box.max.y - box.min.y), 1);
  const material = new THREE.MeshStandardMaterial({ color: shape.colour, roughness: 1, flatShading: true });
  const count = plants.length / 3;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const x = plants[i * 3];
    const z = plants[i * 3 + 1];
    const h = plants[i * 3 + 2];
    // vary girth and turn each plant, repeatably, so a wood is not a grid of clones
    const vary = ((i * 2654435761) >>> 0) / 4294967296;
    const w = h * shape.width * (0.8 + 0.4 * vary);
    pos.set(x, groundHeight(x, z), z);
    quat.setFromAxisAngle(up, vary * Math.PI * 2);
    scale.set(w, h, w);
    mesh.setMatrixAt(i, m.compose(pos, quat, scale));
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}
