import * as THREE from "three";

import { closeDetail } from "../render/closeDetail";
import type { Bridges } from "./bridges";

type Approach = [x: number, z: number, height: number];
export type Span = { from: [number, number]; to: [number, number]; approaches?: [Approach, Approach] };

function grade([[x, z, h], [endX, endZ, endH]]: [Approach, Approach]) {
  const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz);
  return (px: number, pz: number) => {
    const distance = ((px - x) * dx + (pz - z) * dz) / length;
    const across = ((px - x) * dz - (pz - z) * dx) / length;
    if (Math.abs(across) > 11 || distance < -2 || distance > length + 2) return;
    return h + (endH - h) * THREE.MathUtils.clamp(distance / length, 0, 1);
  };
}

/** A road split into short ways over open water has no reliable ground at
 * its internal joins. Fit both lanes and footways to one shore-to-shore grade. */
export function alignSpans(roads: Bridges | undefined, spans: Span[] = []) {
  if (!roads) return;
  for (const { approaches } of spans) {
    if (!approaches) continue;
    const height = grade(approaches);
    const [[x, z], [ex, ez]] = approaches;
    const cell = (v: number) => Math.floor(v / roads.cell);
    for (let i = cell(Math.min(x, ex) - 12); i <= cell(Math.max(x, ex) + 12); i++)
      for (let j = cell(Math.min(z, ez) - 12); j <= cell(Math.max(z, ez) + 12); j++)
        for (const s of roads.cells.get(i + "_" + j) ?? []) {
          const a = height(s.ax, s.az), b = height(s.bx, s.bz);
          if (a === undefined || b === undefined) continue;
          s.ya = a;
          s.yb = b;
          s.suspended = true;
        }
  }
}

/** An architectural approximation fitted to the two mapped carriageways.
 * Local +Z follows the deck. Batch all the masonry and ironwork into one draw. */
export function suspensionBridge({ from, to, approaches }: Span, floor: (x: number, z: number) => number) {
  const dx = to[0] - from[0], dz = to[1] - from[1];
  const length = Math.hypot(dx, dz);
  const half = length / 2;
  // The centre between the two lanes can be over open water.
  const deck = ([x, z]: [number, number]) =>
    Math.max(...[-2, 2].map(side => floor(x + side * dz / length, z - side * dx / length)));
  const height = approaches && grade(approaches);
  const a = height?.(...from) ?? deck(from), b = height?.(...to) ?? deck(to);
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
    // Hangers and posts terminate inside a beam or rail. Omit their hidden ends.
    const post = pitch === 0 && w < 0.15 && d < 0.15;
    for (const face of cube.groups) {
      if (post && (face.materialIndex === 2 || face.materialIndex === 3)) continue;
      for (let i = face.start; i < face.start + face.count; i++) indices.push(base + cube.index!.getX(i));
    }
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
    const intervals = 36;
    for (let i = 0; i < intervals; i++) {
      const t = i / intervals, y = height(t), dy = height(t + 1 / intervals) - y;
      const z = length * t - half, step = length / intervals;
      block(x, y + dy / 2, z + step / 2, 0.48, 0.42, Math.hypot(step, dy) + 0.04, iron, -Math.atan2(dy, step));
      const bottom = t * (b - a);
      if (i) block(x, (bottom + y) / 2, z, 0.105, y - bottom, 0.105, iron);
    }
    for (const sign of [-1, 1]) {
      const y = sign < 0 ? 0 : b - a;
      block(x, y + 8.5, sign * (half + 33), 0.48, 0.42, Math.hypot(66, 17), iron, sign * Math.atan2(17, 66));
    }
  }
  if (approaches) {
    // Provide a continuous wearing course even on older native packs whose
    // baked carriageway descends under the separate pavement meshes.
    const along = ([x, z]: Approach) => ((x - from[0]) * dx + (z - from[1]) * dz) / length - half;
    const start = along(approaches[0]), end = along(approaches[1]);
    const rise = approaches[1][2] - approaches[0][2];
    const mid = (approaches[0][2] + approaches[1][2]) / 2 - a;
    const run = Math.hypot(end - start, rise), pitch = -Math.atan2(rise, end - start);
    block(0, mid - 0.27, (start + end) / 2, 10.4, 0.58, run, 0x4d5051, pitch);
    for (const sign of [-1, 1]) {
      // Horizontal rails meet the hangers above the edge beam.
      for (const rail of [0.36, 0.72, 1.08])
        block(sign * 4.95, mid + rail, (start + end) / 2, 0.085, 0.075, run, iron, pitch);
      for (const boundary of [start, end]) {
        const distance = Math.abs(boundary) - half;
        const count = Math.ceil(distance / 5);
        for (let i = 1; i <= count; i++) {
          const z = Math.sign(boundary) * (half + distance * i / count);
          block(sign * 4.95, mid + 0.55 + (z - (start + end) / 2) * rise / (end - start), z, 0.09, 1.1, 0.09, iron);
        }
      }
      block(sign * 4.4, mid + 0.09, (start + end) / 2, 0.35, 0.16, run, trim, pitch);
      block(sign * 4.09, mid + 0.029, (start + end) / 2, 0.105, 0.01, run, 0xd4d1b9, pitch);
    }
    for (let z = -half + 30; z < half - 26; z += 9)
      block(0, mid + 0.029 + (z - (start + end) / 2) * rise / (end - start), z, 0.1, 0.01, 3, 0xd4d1b9, pitch);
  }
  cube.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  closeDetail(mesh.material, "stone");
  mesh.position.set((from[0] + to[0]) / 2, a, (from[1] + to[1]) / 2);
  mesh.rotation.y = Math.atan2(dx, dz);
  return mesh;
}
