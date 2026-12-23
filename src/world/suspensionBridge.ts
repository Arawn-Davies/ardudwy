import * as THREE from "three";

type Span = { from: [number, number]; to: [number, number] };

/** An architectural approximation fitted to the two mapped carriageways.
 * Local +Z follows the deck. Batch all the masonry and ironwork into one draw. */
export function suspensionBridge({ from, to }: Span, floor: (x: number, z: number) => number) {
  const dx = to[0] - from[0], dz = to[1] - from[1];
  const length = Math.hypot(dx, dz);
  const half = length / 2;
  // The centre between the two lanes can be over open water.
  const deck = ([x, z]: [number, number]) =>
    Math.max(...[-2, 2].map(side => floor(x + side * dz / length, z - side * dx / length)));
  const a = deck(from), b = deck(to);
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const cube = new THREE.BoxGeometry();
  const vertices = cube.getAttribute("position");
  const point = new THREE.Vector3(), colour = new THREE.Color();
  function block(x: number, y: number, z: number, w: number, h: number, d: number, tint: number, pitch = 0) {
    const base = positions.length / 3;
    colour.setHex(tint);
    const c = Math.cos(pitch), s = Math.sin(pitch);
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i);
      positions.push(x + w * point.x, y + h * point.y * c - d * point.z * s, z + d * point.z * c + h * point.y * s);
      colours.push(colour.r, colour.g, colour.b);
    }
    for (const i of cube.index!.array) indices.push(base + i);
  }

  const stone = 0x928b7c, trim = 0xbab4a4, iron = 0x455851;
  for (const side of [-1, 1]) {
    const z = side * half, y = side < 0 ? 0 : b - a;
    block(0, y - 22.2, z, 15, 44, 9, stone);
    for (const x of [-5.7, 0, 5.7]) {
      const width = x ? 2.8 : 0.85;
      block(x, y + 2.5, z, width, 5.4, 7, stone);
      block(x, y + 4.9, z, width + 0.3, 0.35, 7.4, trim);
    }
    // Stepped intrados around each lane, with continuous masonry above.
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 12; j++) {
        const t = (j + 0.5) / 6 - 1;
        const rise = 1.9 * Math.sqrt(1 - t * t);
        block(sign * (2.4 + 2 * t), y + 6 + rise / 2, z, 4 / 12, 2 - rise, 7, stone);
      }
      block(sign * 5.75, y + 6, z, 2.7, 2, 7, stone);
      block(sign * 4.95, y + 11.8, z, 3.6, 8, 6.2, stone);
      block(sign * 4.95, y + 15.9, z, 4, 0.55, 6.7, trim);
      block(sign * 4.95, y + 16.45, z, 3.3, 0.55, 6, stone);
    }
    block(0, y + 6, z, 0.8, 2, 7, stone);
    block(0, y + 7.4, z, 14.4, 0.8, 7.5, trim);
    block(0, y + 14.5, z, 6.3, 2, 5.8, stone);
  }
  for (const x of [-4.95, 4.95]) {
    const height = (t: number) => 17 - 52 * t * (1 - t) + t * (b - a);
    for (let i = 0; i < 40; i++) {
      const t = i / 40, y = height(t), dy = height(t + 1 / 40) - y;
      const z = length * t - half, step = length / 40;
      block(x, y + dy / 2, z + step / 2, 0.48, 0.42, Math.hypot(step, dy) + 0.04, iron, -Math.atan2(dy, step));
      const bottom = t * (b - a);
      if (i) block(x, (bottom + y) / 2, z, 0.105, y - bottom, 0.105, iron);
    }
    for (const sign of [-1, 1]) {
      const y = sign < 0 ? 0 : b - a;
      block(x, y + 8.5, sign * (half + 33), 0.48, 0.42, Math.hypot(66, 17), iron, sign * Math.atan2(17, 66));
    }
  }
  cube.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  mesh.position.set((from[0] + to[0]) / 2, a, (from[1] + to[1]) / 2);
  mesh.rotation.y = Math.atan2(dx, dz);
  return mesh;
}
