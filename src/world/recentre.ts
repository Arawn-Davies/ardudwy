import * as THREE from "three";

/** What each geometry has been moved by already (a chunk rebuilt, or two chunks sharing one). */
const movedBy = new WeakMap<THREE.BufferGeometry, { x: number; z: number }>();

/**
 * A chunk's build (meshes in world coordinates: roads, buildings, trees, walls) made to draw the same with its own
 * numbers small: its geometry, or its instances' matrices, moved by minus the chunk's corner (`x`, `z`), and the
 * chunk placed there. three.js works out each mesh's place relative to the camera in double precision, so the GPU
 * only ever sees small numbers: a chunk 100 km from the origin is drawn as steadily as one beside it (float32 steps
 * there are 8 mm). An instanced mesh's shape (shared by many) is left as it is; a geometry another chunk has moved
 * already is copied, not moved twice.
 */
export function recentred(build: () => THREE.Object3D, x: number, z: number): () => THREE.Object3D {
  return () => {
    const root = build();
    root.traverse((o) => {
      const inst = o as THREE.InstancedMesh;
      if (inst.isInstancedMesh) {
        const m = new THREE.Matrix4();
        const shift = new THREE.Matrix4().makeTranslation(-x, 0, -z);
        for (let i = 0; i < inst.count; i++) {
          inst.getMatrixAt(i, m);
          inst.setMatrixAt(i, m.premultiply(shift));
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox?.();
        inst.computeBoundingSphere?.();
        return;
      }
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh && !(o as THREE.LineSegments).isLineSegments && !(o as THREE.Points).isPoints) return;
      const g = mesh.geometry as THREE.BufferGeometry;
      if (!g?.getAttribute("position")) return;
      const before = movedBy.get(g);
      if (before && before.x === x && before.z === z) return; // (this chunk's own, moved when it was first built)
      const geometry = before ? g.clone().translate(before.x - x, 0, before.z - z) : g.translate(-x, 0, -z);
      movedBy.set(geometry, { x, z });
      mesh.geometry = geometry;
    });
    root.position.x += x;
    root.position.z += z;
    return root;
  };
}
