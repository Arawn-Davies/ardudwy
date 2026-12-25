/** A sector: [sx, sz], `size` metres square from (sx·size, sz·size). */
export type Sector = [number, number] | [number, number, number];

/** A sector's name: its square's, and for a square more than one joined world has ground in, whose part it is after
 * the first's (joined.ts). */
export const sectorKey = (s: Sector): string => s.join("_");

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
  /** The share of `radius` held (less on a phone, that draws less far). */
  reach = 1;
  constructor(
    readonly size: number,
    private readonly list: Sector[],
    readonly radius: number,
  ) {}

  /** Move to (x, z): the sectors to fetch now, and those to drop. */
  update(x: number, z: number): { fetch: Sector[]; drop: Sector[] } {
    const fetch: Sector[] = []; // (the one you're in first, then the nearest)
    const radius = this.radius * this.reach;
    for (const s of sectorsWanted(x, z, radius, this.size, this.list)) {
      const k = sectorKey(s);
      if (this.held.has(k)) continue;
      this.held.set(k, s);
      fetch.push(s);
    }
    const drop: Sector[] = [];
    for (const [k, s] of this.held)
      if (distanceTo(x, z, s, this.size) > radius + this.size) {
        this.held.delete(k);
        drop.push(s);
      }
    fetch.sort((a, b) => distanceTo(x, z, a, this.size) - distanceTo(x, z, b, this.size));
    return { fetch, drop };
  }

  /** Whether the world has a sector there at all. */
  exists(sx: number, sz: number): boolean {
    return this.list.some((s) => s[0] === sx && s[1] === sz);
  }

  /** The names of the sectors the world has there (one for each world with ground in the square). */
  keysAt(sx: number, sz: number): string[] {
    return this.list.filter((s) => s[0] === sx && s[1] === sz).map(sectorKey);
  }

  /** The sectors held now, in the world's order. */
  loaded(): Sector[] {
    return this.list.filter((s) => this.held.has(sectorKey(s)));
  }
}

/** A sample stride by distance from `bands` ([edge, stride] in order; `beyond` past the last), changed from `current`
 * only once `margin` metres clearly past the edge between them (no flicker at an edge). */
function banded(d: number, bands: [number, number][], beyond: number, margin: number, current?: number): number {
  const at = (dist: number) => bands.find(([edge]) => dist <= edge)?.[1] ?? beyond;
  const wanted = at(d);
  if (current === undefined || wanted === current) return wanted;
  return at(wanted > current ? d - margin : d + margin) === wanted ? wanted : current;
}

/** The far ground: within 6 km at its full 16 m, within 12 km at every other sample (32 m), beyond at every
 * fourth (64 m). A county of land out to 20 km at 16 m was millions of triangles of distant fields. */
export function farStride(d: number, current?: number): number {
  return banded(d, [[6000, 1], [12000, 2]], 4, 500, current);
}

/** The 4 m ground (a sector's, by its middle's distance): in full in the sectors round you, every other sample (8 m)
 * further off (within 1.6 km the 1 m and 2 m tiles are drawn anyway). */
export function groundStride(d: number, current?: number): number {
  return banded(d, [[3000, 1]], 2, 500, current);
}
