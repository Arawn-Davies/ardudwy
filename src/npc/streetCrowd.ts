import { pedestrianPoseInto, type PedestrianPose, type WalkGraph } from "./pedestrians";
import type { Actor } from "./behaviour";

/** Bring idle walkers from distant streets into busy neighbourhoods. Keep the
 * population and figure budgets fixed, and never relocate an active encounter. */
export function streetCrowd(
  network: { graph: WalkGraph; townNodes(x: number, z: number): number[] },
  people: Actor[],
  reserved: (i: number) => boolean,
) {
  const pose = {} as PedestrianPose;
  let delay = 0,
    cursor = 0;
  return (x: number, z: number, dt: number) => {
    delay -= dt;
    if (dt <= 0 || delay > 0) return;
    delay = 0.85;
    const nodes = network.townNodes(x, z);
    if (nodes.length < 10) return;
    const graph = network.graph;
    const target = Math.min(40, 6 + Math.floor(nodes.length * 0.35));
    let nearby = 0;
    const distant: Actor[] = [];
    const occupied = new Set<number>();
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      if (p.from >= graph.count || p.to >= graph.count || p.down || p.free || p.police || p.home || p.mood || reserved(i)) continue;
      pedestrianPoseInto(p, graph, pose);
      const d = (pose.x - x) ** 2 + (pose.z - z) ** 2;
      if (d < 115 ** 2) {
        occupied.add(p.from);
        occupied.add(p.to);
        if (++nearby >= target) return;
      } else if (d > 550 ** 2 && distant.length < 5) distant.push(p);
    }
    for (let i = 0; i < nodes.length && distant.length && nearby < target; i++) {
      const from = nodes[(cursor + i) % nodes.length];
      if (occupied.has(from)) continue;
      const adjacent = graph.neighbours(from);
      if (!adjacent.length) continue;
      const to = adjacent[Math.abs(distant[distant.length - 1].seed) % adjacent.length];
      const nx = graph.x(from) * 0.75 + graph.x(to) * 0.25,
        nz = graph.z(from) * 0.75 + graph.z(to) * 0.25;
      const d = (nx - x) ** 2 + (nz - z) ** 2;
      if (d < 42 ** 2 || d > 110 ** 2 || occupied.has(to)) continue;
      const p = distant.pop()!;
      p.from = from;
      p.to = to;
      p.t = 0.25;
      delete p.shown;
      occupied.add(from);
      occupied.add(to);
      nearby++;
    }
    cursor = (cursor + 13) % nodes.length;
  };
}
