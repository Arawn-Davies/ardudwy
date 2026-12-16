/**
 * The people sat in the trains near you: for each car within PASSENGER_RANGE, its service's passengers
 * (carriage.ts `passengerSeats`), seated in their seats and carried with the car. Figures come from a pool
 * (no more than its size are ever drawn), each built for one person (its looks from the service, car and seat,
 * so the same person looks the same every time) and rebuilt only when it's given to someone else.
 */
import * as THREE from "three";
import { SEATED_DROP, buildHumanFigure } from "../npc/human";
import { PLAYER_SEAT, type Seat, hashOf, passengerSeats, seatInWorld, seatsIn } from "./carriage";

/** How near (m) a car must be for its passengers to be drawn. */
export const PASSENGER_RANGE = 150;

type Pose = { x: number; y: number; z: number; heading: number };
type Figure = ReturnType<typeof buildHumanFigure>;

export function createPassengers(parent: THREE.Object3D, poolSize = 32) {
  const pool: { figure?: Figure; seed: number }[] = Array.from({ length: poolSize }, () => ({ seed: -1 }));
  const seats = [seatsIn(true), seatsIn(false)];
  let shown = 0;
  const place = (figure: Figure, w: { p: Pose; seat: Seat }) => {
    const at = seatInWorld(w.p, w.seat);
    figure.group.position.set(at.x, at.y - SEATED_DROP, at.z);
    figure.group.rotation.y = at.heading;
    figure.group.visible = true;
  };
  return {
    /** Seat this frame's passengers: `pose(k, car)` is where train k's car is (as its mesh is placed). */
    update(trains: { cars: unknown[]; service?: string; done?: boolean }[], pose: (k: number, car: number) => Pose, viewer: { x: number; z: number }) {
      // the cars near enough, nearest first
      const near: { k: number; car: number; p: Pose; d: number }[] = [];
      trains.forEach((tr, k) => {
        if (tr.done) return;
        for (let car = 0; car < tr.cars.length; car++) {
          const p = pose(k, car);
          const d = Math.hypot(p.x - viewer.x, p.z - viewer.z);
          if (d <= PASSENGER_RANGE) near.push({ k, car, p, d });
        }
      });
      near.sort((a, b) => a.d - b.d);
      // who's to be seated, nearest cars first, as many as the pool holds
      const wanted: { seed: number; p: Pose; seat: Seat }[] = [];
      for (const { k, car, p } of near) {
        const service = trains[k].service ?? `train ${k}`;
        const list = seats[car === 0 ? 0 : 1];
        // (the back car, which you board, keeps your seat free)
        for (const s of passengerSeats(service, car, list.length, car === 0 ? undefined : PLAYER_SEAT)) {
          if (wanted.length < pool.length) wanted.push({ seed: hashOf(`${service}:${car}:${s}`), p, seat: list[s] });
        }
      }
      // each keeps the figure it had (no rebuilding as the order changes); the rest take the free ones
      const taken = new Set<number>();
      const slotOf = new Map<number, number>();
      pool.forEach((slot, j) => slot.figure && slotOf.set(slot.seed, j));
      const fresh: typeof wanted = [];
      for (const w of wanted) {
        const j = slotOf.get(w.seed);
        if (j !== undefined && !taken.has(j)) {
          taken.add(j);
          place(pool[j].figure!, w);
        } else fresh.push(w);
      }
      let free = 0;
      for (const w of fresh) {
        while (taken.has(free)) free++;
        const slot = pool[free];
        taken.add(free);
        if (slot.figure) {
          // (its meshes freed, not left on the GPU)
          parent.remove(slot.figure.group);
          slot.figure.group.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.geometry.dispose();
              (m.material as THREE.Material).dispose();
            }
          });
        }
        slot.figure = buildHumanFigure(w.seed);
        slot.figure.seat();
        slot.seed = w.seed;
        parent.add(slot.figure.group);
        place(slot.figure, w);
      }
      pool.forEach((slot, j) => slot.figure && !taken.has(j) && (slot.figure.group.visible = false));
      shown = wanted.length;
    },
    /** How many passengers are drawn now. */
    shown: () => shown,
  };
}
