/**
 * What stands along a railway: platforms, and each station's shelter and nameboard. And the railway of a region joined
 * on to the map (openMap.ts): its tracks round you (branchTracks.ts), its stations as you near them; the trains run on
 * the map's own.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PLATFORM_HEIGHT, PLATFORM_RAMP, PLATFORM_WIDTH, type Railway, type Station, hasRailway, parseRailway, platformEnds, stationSpot, trimRailway } from "./railway";
import { signBoard } from "./signBoard";
import { postSolid } from "./solids";

type Height = (x: number, z: number) => number;

/** Every platform as one shape: a slab along each, on the ground `under` it (never a slab under a footbridge's steps
 * lifted onto them), and a slope up at each end, as the ground you walk on has (world.setPlatforms). */
export function platformSlabs(platforms: number[][], widths: number[], under: Height): THREE.BufferGeometry | undefined {
  const slabs: THREE.BufferGeometry[] = [];
  platforms.forEach((pl, k) => {
    const width = widths[k] ?? PLATFORM_WIDTH;
    for (let i = 0; i + 3 < pl.length; i += 2) {
      const ax = pl[i], az = pl[i + 1], bx = pl[i + 2], bz = pl[i + 3];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.5) continue;
      slabs.push(
        new THREE.BoxGeometry(width, PLATFORM_HEIGHT, len + 1.2)
          .rotateY(Math.atan2(-(bx - ax), -(bz - az)))
          .translate((ax + bx) / 2, under((ax + bx) / 2, (az + bz) / 2) + PLATFORM_HEIGHT / 2, (az + bz) / 2),
      );
    }
    // the slope: a wedge, its top brought down to the ground at the foot
    for (const e of platformEnds(pl, width)) {
      const wedge = new THREE.BoxGeometry(width, PLATFORM_HEIGHT, PLATFORM_RAMP);
      const v = wedge.attributes.position;
      for (let k = 0; k < v.count; k++) if (v.getZ(k) > 0 && v.getY(k) > 0) v.setY(k, -PLATFORM_HEIGHT / 2);
      wedge.computeVertexNormals();
      const cx = e.x + (e.ux * PLATFORM_RAMP) / 2, cz = e.z + (e.uz * PLATFORM_RAMP) / 2;
      slabs.push(wedge.rotateY(Math.atan2(-e.ux, -e.uz)).translate(cx, under(cx, cz) + PLATFORM_HEIGHT / 2, cz));
    }
  });
  const all = slabs.length ? mergeGeometries(slabs)! : undefined; // (one draw, not one a slab)
  for (const s of slabs) s.dispose();
  return all;
}

let slabMaterial: THREE.MeshStandardMaterial | undefined;
export function platformMesh(platforms: number[][], widths: number[], under: Height): THREE.Mesh | undefined {
  const g = platformSlabs(platforms, widths, under);
  if (!g) return undefined;
  const m = new THREE.Mesh(g, (slabMaterial ??= new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.9 })));
  m.name = "platforms";
  m.receiveShadow = true;
  return m;
}

/** A station's name as painted on its board. */
export function nameSign(name: string, facing: number): THREE.Object3D {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f4f4";
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#b8202a";
  g.fillRect(0, 96, 512, 32);
  g.fillStyle = "#1a1a1a";
  g.font = "bold 64px Helvetica, Arial, sans-serif";
  g.textAlign = "center";
  g.fillText(name, 256, 72);
  return signBoard(new THREE.CanvasTexture(c), 4, 1, { facing, bottom: 2.6 });
}

/** A station's shelter and nameboard, on its platform (`stand`: the platform's top, or the ground), and what's solid
 * of them. */
export function stationThings(r: Railway, st: Station, stand: Height, sign: typeof nameSign = nameSign): { objects: THREE.Object3D[]; solid: number[] } {
  // on the station's platform (railway.ts stationSpot): the shelter 1.2 m in from its back edge, the nameboard along
  // its back edge beside it (clear of a train's side at the front edge)
  const p = stationSpot(r, st);
  const rx = Math.cos(p.heading), rz = -Math.sin(p.heading), side = p.side;
  const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading); // (along the platform)
  const sx = p.x + rx * side * (PLATFORM_WIDTH / 2 - 1.2) + fx * 4, sz = p.z + rz * side * (PLATFORM_WIDTH / 2 - 1.2) + fz * 4;
  const shelter = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 1.4), new THREE.MeshStandardMaterial({ color: 0x2f4a3a, roughness: 0.6, transparent: true, opacity: 0.85 }));
  shelter.position.set(sx, stand(sx, sz) + 1.2, sz);
  shelter.rotation.y = p.heading;
  shelter.castShadow = true;
  // the nameboard, on posts, along the platform's edge: read from the platform and from the train
  const nx = p.x + rx * side * (PLATFORM_WIDTH / 2 - 0.2) - fx * 4, nz = p.z + rz * side * (PLATFORM_WIDTH / 2 - 0.2) - fz * 4;
  const board = sign(st.name, Math.atan2(rx * side, rz * side));
  board.position.set(nx, stand(nx, nz), nz);
  return { objects: [shelter, board], solid: postSolid(sx, sz, 1.5) };
}

const NEAR = 3500; // metres: a joined region's platforms and stations within this of you are there

export type AwayRailway = ReturnType<typeof awayRailway>;
/** The railway of a region joined on, from its railway.json moved to where it stands. `move` as you go (whether any
 * platform or station came or went); then `lines` for the ground (world.setPlatforms), and `build` what's seen. */
export function awayRailway(
  parent: THREE.Object3D,
  json: Record<string, unknown>,
  o: { ground: Height; stand: Height; sign?: typeof nameSign; keep?: (x: number, z: number) => boolean },
) {
  const whole = hasRailway(json) ? parseRailway(json) : undefined;
  const r = whole && o.keep ? trimRailway(whole, o.keep) : whole;
  const group = new THREE.Group();
  group.name = "awayRailway";
  parent.add(group);
  const middle = (pl: number[]) => ({ x: pl[Math.floor(pl.length / 4) * 2], z: pl[Math.floor(pl.length / 4) * 2 + 1] });
  let platforms: number[] = [], stations: Station[] = [], solids: number[][] = [];
  return {
    /** Its main line (none in a region without a railway). */
    line: r?.points,
    /** Every track of it, for branchTracks. */
    branches: [...((json.branches as number[][] | undefined) ?? []), ...(r ? [r.points, ...r.loops.map((l) => l.points), ...r.sidings.map((s) => s.points)] : [])],
    bridges: ((json.bridges as number[][] | undefined) ?? []).map((points) => ({ points, width: 6 })),
    move(x: number, z: number): boolean {
      if (!r) return false;
      const near = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z) < NEAR;
      const pl = r.platforms.flatMap((p, k) => (near(middle(p)) ? [k] : [])), st = r.stations.filter(near);
      if (pl.join() === platforms.join() && st.length === stations.length && st.every((s, i) => s === stations[i])) return false;
      platforms = pl;
      stations = st;
      return true;
    },
    lines: () => ({ lines: platforms.map((k) => r!.platforms[k]), widths: platforms.map((k) => r!.platformWidths[k]) }),
    build(): void {
      group.traverse((v) => {
        const m = v as THREE.Mesh;
        m.geometry?.dispose();
        if (m.material && m.material !== slabMaterial) {
          (m.material as THREE.MeshBasicMaterial).map?.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
      group.clear();
      solids = [];
      if (!r) return;
      const { lines, widths } = this.lines();
      const slabs = platformMesh(lines, widths, o.ground);
      if (slabs) group.add(slabs);
      for (const st of stations) {
        const { objects, solid } = stationThings(r, st, o.stand, o.sign);
        group.add(...objects);
        solids.push(solid);
      }
    },
    /** What's solid of what's built. */
    solids: () => solids,
  };
}
