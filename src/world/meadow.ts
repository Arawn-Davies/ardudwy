import * as THREE from "three";
import { seeded, windTime } from "./grove";

const CELL = 8;
const density: Record<string, number> = {
  field: 1, grass: 0.62, gardens: 0.2, fairway: 0.14, heath: 1.3, woodland: 0.65, marsh: 1.6,
};

/** A tuft of tapered, arching blades. The root stays anchored as gusts pass. */
export function tuft(broad: boolean) {
  const rand = seeded(broad ? 541 : 214);
  const pos: number[] = [], colours: number[] = [], indices: number[] = [];
  const vertex = (x: number, y: number, z: number, light: number) => {
    pos.push(x, y, z);
    colours.push(light * (0.76 + 0.25 * light), light, light * 0.78);
  };
  for (let i = 0; i < (broad ? 9 : 19); i++) {
    const a = i * 2.4 + rand() * 0.5, x = Math.cos(a), z = Math.sin(a);
    const r = broad ? 0.012 : rand() * 0.17;
    const h = 0.145 + rand() * 0.235, bend = h * (0.23 + rand() * (broad ? 1.2 : 0.48));
    const w = broad ? 0.045 : 0.011 + rand() * 0.011;
    const k = pos.length / 3;
    for (const t of [0, 0.55]) {
      const width = w * (broad ? 0.2 + 1.5 * t : 1 - t * 0.45);
      for (const side of [-width, width]) {
        vertex((r + bend * t * t) * x - side * z, h * t - 0.024, (r + bend * t * t) * z + side * x, 0.26 + t * 1.36);
      }
    }
    vertex((r + bend) * x, h - (broad ? bend * 0.5 : 0), (r + bend) * z, 1.46);
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

type Ground = {
  groundHeight(x: number, z: number): number;
  coverAt(x: number, z: number): string | undefined;
  layersVersion(): number;
};

/** Recycle a distance-scaled ring of small patches instead of rebuilding every frame or carpeting the county. */
/** `thickness`: tufts per patch, times the standard (Video Settings: Ground cover, dense 1.7). */
export function meadow(scene: THREE.Object3D, world: Ground, blocked: (x: number, z: number) => boolean, thickness = 1, compact = false) {
  const blades = tuft(false), herbs = tuft(true);
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.91 });
  const fadeRange = {value:26};
  material.onBeforeCompile = shader => {
    shader.uniforms.windTime = windTime;
    shader.uniforms.meadowRange = fadeRange;
    shader.vertexShader = "uniform float meadowRange; uniform float windTime;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec2 root = instanceMatrix[3].xz;
      float wind = sin(dot(root,vec2(0.46,0.32)) + windTime * 1.8 + sin(dot(root,vec2(-0.19,0.37)) + windTime * 0.53));
      // Undo the random tuft rotation so the whole field bends downwind.
      vec2 breeze = vec2(1.,0.45) * (0.65 * wind + 0.2*sin(3.1*windTime + root.x));
      float tip = max(position.y,0.);
      transformed.xz += vec2(dot(instanceMatrix[0].xz,breeze),dot(instanceMatrix[2].xz,breeze)) * tip * tip;
      transformed = mix(transformed, vec3(0.,-0.024,0.), smoothstep(meadowRange*0.65,meadowRange,distance(cameraPosition.xz,root)));
    `);
  };
  const cells = new Map<string, ReturnType<typeof patch>>();
  const pool: ReturnType<typeof patch>[] = [];
  const capacity = Math.round(420 * thickness);
  const patch = () => {
    const grass = new THREE.InstancedMesh(blades, material, capacity);
    const plants = new THREE.InstancedMesh(herbs, material, 56);
    if (compact) {
      grass.userData.still = plants.userData.still = true;
      grass.name = plants.name = "meadow";
    }
    grass.receiveShadow = plants.receiveShadow = true;
    scene.add(grass, plants);
    return { grass, plants, blades:0, herbs:0 };
  };
  const m = new THREE.Matrix4(), c = new THREE.Color(), scale = new THREE.Vector3();
  // Instances are scattered in seeded random order. A shorter prefix
  // thins distant cover without resampling terrain or moving existing tufts.
  function thin(cell: ReturnType<typeof patch>, dx:number, dz:number) {
    const d = Math.hypot(dx,dz);
    const density = Math.min(1, (compact ? 2.25 : 6.25) / Math.max(1,d*d));
    cell.grass.count = Math.round(cell.blades*density);
    cell.plants.count = Math.round(cell.herbs*density);
    cell.grass.visible = cell.grass.count>0;
    cell.plants.visible = cell.plants.count>0;
  }
  function populate(cx: number, cz: number, dx:number, dz:number) {
    const cell = pool.pop() ?? patch();
    const rand = seeded(Math.imul(cx, 19349663) ^ Math.imul(cz, 73856093));
    const { grass, plants } = cell;
    grass.count = plants.count = 0;
    for (let i = 0; i < capacity; i++) {
      const x = (cx + rand()) * CELL, z = (cz + rand()) * CELL;
      const cover = world.coverAt(x, z);
      const height = cover && density[cover];
      if (!height || blocked(x, z)) continue;
      const y = world.groundHeight(x, z);
      if (y < 1.4 || Math.abs(world.groundHeight(x + 0.32, z) - y) > 0.26 ||
          Math.abs(world.groundHeight(x, z + 0.32) - y) > 0.26) continue;
      const variation = Math.sin(x * 0.87 + z * 0.4) * Math.cos(z * 0.71);
      const plant = plants.count < 56 && rand() < 0.045 + 0.08 * variation;
      const mesh = plant ? plants : grass;
      const size = (0.64 + rand() * 0.56 + variation * 0.27) * (plant ? 1.38 : 1);
      m.makeRotationY(rand() * Math.PI * 2);
      m.scale(scale.set(size, height * size, size)).setPosition(x, y, z);
      mesh.setMatrixAt(mesh.count, m);
      c.setHex(plant ? 0x507132 : variation > 0.5 ? 0xa7a451 : 0x79933e).multiplyScalar(0.62 + rand() * 0.64);
      mesh.setColorAt(mesh.count++, c);
    }
    for (const mesh of [grass, plants]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.visible = mesh.count > 0;
      if (compact) mesh.userData.cullAt = { x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL };
      else mesh.computeBoundingSphere();
    }
    cell.blades=grass.count;
    cell.herbs=plants.count;
    thin(cell,dx,dz);
    cells.set(`${cx}:${cz}`, cell);
  }
  const offsets = Array.from({length:121},(_,i)=>[i%11-5,Math.floor(i/11)-5])
    .sort(([a,b], [x,z]) => a*a+b*b-x*x-z*z);
  let last = "", version = -1;
  const keep = new Set<string>();
  let queue: number[][] = [];
  return (eye: THREE.Vector3, enabled: boolean, distance = 1) => {
    const scale = THREE.MathUtils.clamp(distance,0.5,1.5);
    fadeRange.value = 26*scale;
    const x = Math.floor(eye.x / CELL), z = Math.floor(eye.z / CELL);
    const centre = enabled && eye.y < world.groundHeight(eye.x, eye.z) + 37 ? `${x}:${z}:${scale}` : "";
    if (last !== centre || version !== world.layersVersion()) {
      last = centre;
      keep.clear();
      queue = [];
      const radius=(compact ? 3 : 3.5)*scale;
      const nextVersion=world.layersVersion();
      if (centre) for (const offset of offsets) {
        const [dx,dz]=offset;
        if (dx*dx+dz*dz>radius*radius) break;
        const id=`${x+dx}:${z+dz}`;
        keep.add(id);
        const existing=cells.get(id);
        if (existing && version===nextVersion) thin(existing,dx,dz);
        else queue.push(offset);
      }
      for (const [id, cell] of cells) if (!keep.has(id) || version !== nextVersion) {
        cells.delete(id);
        cell.grass.visible = cell.plants.visible = false;
        pool.push(cell);
      }
      version = nextVersion;
    }
    for (let i = 0; i < (compact ? 1 : 3) && queue.length; i++) {
      const [dx, dz] = queue.shift()!;
      populate(x + dx, z + dz, dx, dz);
    }
  };
}
