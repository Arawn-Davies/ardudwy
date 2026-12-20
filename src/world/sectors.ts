/** A sector: [sx, sz], `size` metres square from (sx·size, sz·size). */
export type Sector = [number, number];

/** How far from a point to the nearest part of a sector's square, metres (0 inside it). */
function distanceTo(x: number, z: number, [sx, sz]: Sector, size: number): number {
  const dx = Math.max(sx * size - x, 0, x - (sx + 1) * size);
  const dz = Math.max(sz * size - z, 0, z - (sz + 1) * size);
  return Math.hypot(dx, dz);
}

/** The world's sectors (`list`) whose square comes within `radius` of (x, z), in the list's order. */
export function sectorsWanted(x: number, z: number, radius: number, size: number, list: Sector[]): Sector[] {
  return list.filter((s) => distanceTo(x, z, s, size) <= radius);
}

/**
 * Which of the world's sectors are loaded, as you move: those within `radius` are fetched, and one is dropped only
 * once it's a further sector's width away (so going back and forth along an edge doesn't fetch and drop the same
 * sector over and over).
 */
export class SectorSet {
  private held = new Map<string, Sector>();
  constructor(
    readonly size: number,
    private readonly list: Sector[],
    readonly radius: number,
  ) {}

  /** Move to (x, z): the sectors to fetch now, and those to drop. */
  update(x: number, z: number): { fetch: Sector[]; drop: Sector[] } {
    const fetch: Sector[] = [];
    for (const s of sectorsWanted(x, z, this.radius, this.size, this.list)) {
      const k = `${s[0]}_${s[1]}`;
      if (this.held.has(k)) continue;
      this.held.set(k, s);
      fetch.push(s);
    }
    const drop: Sector[] = [];
    for (const [k, s] of this.held)
      if (distanceTo(x, z, s, this.size) > this.radius + this.size) {
        this.held.delete(k);
        drop.push(s);
      }
    return { fetch, drop };
  }

  /** The sectors held now, in the world's order. */
  loaded(): Sector[] {
    return this.list.filter((s) => this.held.has(`${s[0]}_${s[1]}`));
  }
}
