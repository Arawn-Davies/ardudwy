import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { plantTransforms, type PlantKind } from "./vegetation";

export const windTime = { value: 0 };
export function seeded(seed: number) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
}

// Draw an entire branching spray once. Cutouts let the sun through the gaps between leaves.
let spray: THREE.CanvasTexture | undefined;
function leaves() {
  if (spray) return spray;
  if (typeof document === "undefined") return null; // (no canvas to paint it on: tests; the shapes are the same)
  const rand = seeded(122);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext("2d")!;
  function twig(x: number, y: number, angle: number, length: number, depth: number) {
    const dx = Math.sin(angle) * length, dy = -Math.cos(angle) * length;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + dx, y + dy);
    g.lineWidth = 1 + depth * 1.4;
    g.strokeStyle = "#78634a";
    g.stroke();
    for (let i = 0; i < 7; i++) {
      const k = 0.25 + i * 0.12, side = i % 2 ? 1 : -1;
      const a = angle + (0.18 + rand() * 0.94) * side;
      const u = x + k * dx, v = y + k * dy;
      if (depth) twig(u, v, a, length * (0.42 + 0.24 * rand()), depth - 1);
      else {
        g.save();
        g.translate(u, v);
        g.rotate(a);
        const l = 18 + rand() * 32;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(l * 0.53, -l * 0.55, 0, -l);
        g.quadraticCurveTo(-l * 0.49, -l * 0.62, 0, 0);
        const c = Math.round(140 + rand() * 104);
        g.fillStyle = `rgb(${c},${c},${Math.floor(c * 0.79)})`;
        g.fill();
        g.restore();
      }
    }
  }
  twig(512, 1015, 0, 481, 3);
  spray = new THREE.CanvasTexture(canvas);
  spray.colorSpace = THREE.SRGBColorSpace;
  return spray;
}

const axis = new THREE.Vector3(0, 1, 0);
function limb(a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const v = b.clone().sub(a);
  const centre = a.clone().lerp(b, 0.5);
  return new THREE.CylinderGeometry(r * 0.42, r, v.length(), 7)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(axis, v.normalize()))
    .translate(centre.x, centre.y, centre.z);
}

export function crown(kind: PlantKind, variant: number) {
  const rand = seeded(119 + variant * 71);
  const tree = kind === "tree";
  const wood = [], sprays = [];
  const trunk = new THREE.Vector3(0, -0.04, 0);
  wood.push(limb(trunk, new THREE.Vector3(0.02, 0.78, 0), tree ? 0.056 : 0.023));
  const n = tree ? 17 : 8;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const a = i * 2.39996 + rand() * 0.55;
    const y = (tree ? 0.23 : 0.02) + t * (tree ? 0.52 : 0.61);
    const radius = (0.23 + rand() * 0.18) * Math.sqrt(1 - t * t);
    const root = new THREE.Vector3(0, y, 0);
    const end = new THREE.Vector3(radius * Math.sin(a), y + 0.09 + rand() * 0.09, radius * Math.cos(a));
    wood.push(limb(root, end, tree ? 0.019 : 0.009));
    for (let j = 0; j < (tree ? 6 : 5); j++) {
      const p = root.clone().lerp(end, 0.4 + rand() * 0.65);
      const plane = new THREE.PlaneGeometry(0.41 + rand() * 0.21, tree ? 0.28 : 0.54);
      plane.translate(0, tree ? 0.12 : 0.23, 0);
      plane.rotateX(rand() * 1.35);
      plane.rotateY(a + j * 2.4);
      plane.translate(p.x, p.y, p.z);
      sprays.push(plane);
    }
  }
  return { branches: mergeGeometries(wood), foliage: mergeGeometries(sprays) };
}

let leafMaterial: THREE.MeshStandardMaterial | undefined;
let bark: THREE.MeshStandardMaterial | undefined; // (made on first use, as the leaves are)
export function grove(points: Float32Array, ground: (x: number, z: number) => number, kind: PlantKind, variant: number) {
  if (!leafMaterial) {
    leafMaterial = new THREE.MeshStandardMaterial({ map: leaves(), alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.85 });
    leafMaterial.onBeforeCompile = shader => {
      shader.uniforms.windTime = windTime;
      shader.vertexShader = "uniform float windTime;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        float gust = dot(instanceMatrix[3].xz, vec2(0.57,0.27)) + windTime * 1.7;
        transformed.x += uv.y * 0.018 * (sin(gust) + 0.35 * sin(3.4 * gust + position.z * 21.0));
      `);
    };
  }
  const { matrices, colours } = plantTransforms(points, ground, kind);
  const { branches, foliage } = crown(kind, variant);
  const group = new THREE.Group();
  const count = points.length / 3;
  bark ??= new THREE.MeshStandardMaterial({ color: 0x514237, roughness: 0.96 });
  const stems = new THREE.InstancedMesh(branches, bark, count);
  const green = new THREE.InstancedMesh(foliage, leafMaterial, count);
  stems.instanceMatrix.array.set(matrices);
  green.instanceMatrix.array.set(matrices);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) green.setColorAt(i, color.fromArray(colours, i * 3).multiplyScalar(2.65));
  group.add(stems, green);
  return group;
}
