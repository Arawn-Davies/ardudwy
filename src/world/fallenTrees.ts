import * as T from "three";

// Keep the upright transforms for the few affected trees only. The same
// world-space roots identify the leaves, trunks and distant stand-ins.
export function fallenTrees() {
  const originals = new WeakMap<T.InstancedMesh, Map<number,T.Matrix4>>();
  const pivot = new T.Matrix4(), axis = new T.Vector3(), origin = new T.Vector3();
  const matrix = new T.Matrix4();
  const visited = new WeakMap<T.InstancedMesh, number>();
  let revision = 0;
  let previous = new Float32Array(0);
  return (group: T.Object3D, data?: Float32Array) => {
    if (!data) return;
    if (previous.length !== data.length || previous.some((v,k) => v !== data[k])) {
      previous = data.slice();
      revision++;
    }
    for (const chunk of group.children) {
      if (!chunk.name.startsWith("vegetation:trees")) continue;
      chunk.traverse(o => {
        const m = o as T.InstancedMesh;
        if (!m.isInstancedMesh || visited.get(m) === revision) return;
        visited.set(m,revision);
        const saved = originals.get(m) ?? new Map<number,T.Matrix4>();
        let dirty = saved.size > 0;
        for (const [i,value] of saved) m.setMatrixAt(i,value);
        if (!m.boundingBox) m.computeBoundingBox();
        const box = m.boundingBox!;
        for (let k = 0; k < data.length && data[k+3]; k += 4) {
          const x = data[k]-chunk.position.x, z = data[k+1]-chunk.position.z;
          if (x < box.min.x-1 || x > box.max.x+1 || z < box.min.z-1 || z > box.max.z+1) continue;
          const a = m.instanceMatrix.array;
          for (let i = 0; i < m.count; i++) {
            if (Math.abs(a[i*16+12]-x) > 0.05 || Math.abs(a[i*16+14]-z) > 0.05) continue;
            m.getMatrixAt(i,matrix);
            if (!saved.has(i)) saved.set(i,matrix.clone());
            const yaw = data[k+2];
            origin.setFromMatrixPosition(matrix);
            pivot.makeRotationAxis(axis.set(Math.cos(yaw),0,-Math.sin(yaw)),data[k+3]);
            m.setMatrixAt(i,matrix.premultiply(pivot).setPosition(origin));
            dirty = true;
          }
        }
        if (dirty) {
          originals.set(m,saved);
          m.instanceMatrix.needsUpdate = true;
        }
      });
    }
  };
}
