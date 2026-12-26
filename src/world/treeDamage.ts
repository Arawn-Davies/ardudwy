import type { Aircraft } from "../air/flight";
import { AIRCRAFT } from "../air/types";
import { crashDamage, type Car } from "../player/car";
import { eachNear, type ObstacleIndex } from "./obstacles";

type Point = { x: number; z: number };
type Tree = Point & { footprint: number[]; t: number };
const crown = (tree: Point) => 8 + 5*Math.abs(Math.sin(tree.x*7+tree.z));
type Ground = (x: number, z: number) => number;
type Sound = (at: Point & { y: number }, broken: boolean) => void;

// The packed world stores tree trunks as 44 cm squares. Allow for float32
// rounding at regional coordinates, but never remove a neighbouring wall.
function trunk(f: number[]) {
  return f.length === 8 && f[0] === f[6] && f[2] === f[4] && f[1] === f[3] && f[5] === f[7]
    && Math.abs(f[2] - f[0] - 0.44) < 0.018 && Math.abs(f[5] - f[1] - 0.44) < 0.018;
}

export function treeDamage(ground: Ground, sound: Sound) {
  const falls: (Point & { yaw: number; age: number; footprint: number[] })[] = [];
  const seen = new Set<number[]>();
  const hits: Tree[] = [];
  let time = 0, nextSound = 0;
  let woodContact: Point | undefined;
  // Share a bounded list of recent falls with both renderers.
  const data = new Float32Array(32 * 4);
  function sweep(index: ObstacleIndex, from: Point, to: Point, radius: number) {
    const dx = to.x - from.x, dz = to.z - from.z, length2 = dx*dx + dz*dz;
    hits.length = 0;
    seen.clear();
    eachNear(index, Math.min(from.x,to.x)-radius, Math.min(from.z,to.z)-radius,
      Math.max(from.x,to.x)+radius, Math.max(from.z,to.z)+radius, seen, f => {
        if (!trunk(f)) return;
        const x = (f[0]+f[4])/2, z = (f[1]+f[5])/2;
        const t = length2 ? Math.min(1, Math.max(0, ((x-from.x)*dx+(z-from.z)*dz)/length2)) : 0;
        if ((x-from.x-dx*t)**2 + (z-from.z-dz*t)**2 <= radius*radius) hits.push({ x,z,t, footprint:f });
      });
    if (hits.length > 1) hits.sort((a,b) => a.t-b.t);
  }
  function knock(index: ObstacleIndex, tree: Tree, yaw: number, broken: boolean) {
    const { x,z } = tree;
    if (time >= nextSound) {
      sound({ x,z,y:ground(x,z)+1 }, broken);
      nextSound = time + 0.11;
    }
    if (broken) {
      const ignored = index.felled ??= new Set();
      if (falls.length === 32) ignored.delete(falls.shift()!.footprint);
      ignored.add(tree.footprint);
      falls.push({ x,z,yaw,age:0,footprint:tree.footprint });
    }
  }
  return {
    get data() { return falls.length ? data : undefined; },
    update(x: number,z: number,dt: number) {
      time += dt;
      if (!falls.length) return;
      data.fill(0);
      let n = 0;
      for (let i = falls.length-1; i >= 0 && n < data.length; i--) {
        const f = falls[i];
        f.age += dt;
        if ((f.x-x)**2+(f.z-z)**2 > 600**2) continue;
        data[n++] = f.x;
        data[n++] = f.z;
        data[n++] = f.yaw;
        data[n++] = 1.48 * Math.min(1, (f.age/0.9)**2);
      }
    },
    refresh(index?: ObstacleIndex) {
      if (!index) return;
      for (const f of falls) {
        sweep(index,f,f,0.04);
        for (const hit of hits) {
          const ignored = index.felled ??= new Set();
          ignored.delete(f.footprint);
          f.footprint = hit.footprint;
          ignored.add(hit.footprint);
        }
      }
    },
    snag(index: ObstacleIndex, p: Point & {y:number}) {
      const height = p.y-ground(p.x,p.z);
      if (height < 1 || height > 11) return false;
      sweep(index,p,p,2.5);
      return hits.some(tree => Math.abs(p.y+4.5-ground(tree.x,tree.z)-crown(tree)) < 1.5);
    },
    car(index: ObstacleIndex, from: Point, to: Point, radius: number, car: Car) {
      if (Math.abs(car.speed) < 0.4 || (car.airborne && Math.abs(car.y-ground(to.x,to.z)) > 11)) return;
      sweep(index, from, to, radius+0.31);
      for (const tree of hits) {
        const dx = Math.max(0,Math.abs(tree.x-to.x)-0.22), dz = Math.max(0,Math.abs(tree.z-to.z)-0.22);
        if (dx*dx+dz*dz > radius*radius) continue;
        const speed = Math.abs(car.speed);
        const broken = speed >= 23;
        woodContact = tree;
        knock(index,tree,car.heading + (car.speed > 0 ? Math.PI : 0),broken);
        if (!broken) break;
        car.speed *= 0.52;
        car.damage = Math.min(100,car.damage + crashDamage(speed*0.48));
      }
    },
    wood(at?: Point) {
      const p = woodContact;
      woodContact = undefined;
      return !!(p && at && Math.hypot(at.x-p.x,at.z-p.z) < 0.65);
    },
    aircraft(index: ObstacleIndex, from: Point & { y:number }, a: Aircraft) {
      if (a.wrecked || a.caught || (a.grounded && !a.speed)) return;
      const spec = AIRCRAFT[a.kind];
      if (Math.min(from.y-ground(from.x,from.z),a.y-ground(a.x,a.z)) > 22) return;
      const dx = a.x-from.x, dz = a.z-from.z, dy = a.y-from.y;
      sweep(index,from,a,Math.min(6, spec.span*0.42));
      let reach = 1;
      for (const tree of hits) {
        if (tree.t > reach) break;
        if (a.grounded && (tree.x-from.x)*dx+(tree.z-from.z)*dz <= 0) continue;
        const y = from.y + dy*tree.t, floor = ground(tree.x,tree.z);
        const height = crown(tree);
        if (y > floor + height || y < floor-1) continue;
        const broken = Math.hypot(a.speed,a.climb) >= (a.grounded ? 19 : 28);
        knock(index,tree,Math.atan2(dx,dz),broken);
        if (broken) {
          a.speed *= 0.58;
          a.climb *= 0.55;
          a.fall = (a.fall ?? 0)*0.55;
          reach = tree.t + (reach-tree.t)*0.58;
          a.x = from.x + dx*reach;
          a.z = from.z + dz*reach;
          a.y = from.y + dy*reach;
        } else {
          a.x = from.x + dx*tree.t;
          a.z = from.z + dz*tree.t;
          a.y = Math.max(floor+spec.gear,y);
          a.speed = a.climb = a.throttle = 0;
          if (!a.grounded) a.caught = true;
          return;
        }
      }
    },
  };
}
