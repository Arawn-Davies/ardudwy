/**
 * The web game's baked map (src/ui/minimap.ts), drawn without a browser for the native ports: the land,
 * water, roads and buildings in the same colours, widths and order, at the same resolution, into an RGB
 * image. Polygons fill even-odd; roads stroke with round caps and joins (as the canvas does).
 */
import { BAKE_MAX, BAKE_PIXELS, MAP_STYLE, airfieldMap } from "../../../src/ui/minimap";
import { COAST, LAND, SEA, seaCells } from "../../../src/ui/seaMap";

const rgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

export function rasterMap(o: {
  extent: { x0: number; z0: number; x1: number; z1: number };
  roads: { kind: string; width: number; points: number[] }[];
  buildings: { points: number[] }[];
  water: { points: number[]; holes?: number[][] }[];
  airfield?: Parameters<typeof airfieldMap>[0];
  lines?: { points: number[]; colour: string; width: number }[];
  /** The ground's height (undefined where none is known), and the sea's: at or below it, the sea, drawn as water
   * (no polygon holds it), and the unknown joined to it; a line along the coast (seaMap.ts). */
  ground?: (x: number, z: number) => number | undefined;
  seaLevel?: number;
}) {
  const { x0, z0, x1, z1 } = o.extent;
  const scale = Math.min(BAKE_MAX, Math.sqrt(BAKE_PIXELS / Math.max(1, (x1 - x0) * (z1 - z0))));
  const w = Math.ceil((x1 - x0) * scale), h = Math.ceil((z1 - z0) * scale);
  const img = new Uint8Array(w * h * 3);
  const land = rgb(MAP_STYLE.land);
  for (let i = 0; i < w * h; i++) img.set(land, i * 3);
  const px = (x: number) => (x - x0) * scale, py = (z: number) => (z - z0) * scale;

  // even-odd scanline fill of a closed ring (x, z pairs), sampled at pixel centres
  const fill = (pts: number[], c: number[]) => {
    const n = pts.length / 2;
    if (n < 3) return;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
      lo = Math.min(lo, py(pts[i * 2 + 1]));
      hi = Math.max(hi, py(pts[i * 2 + 1]));
    }
    const xs: number[] = [];
    for (let row = Math.max(0, Math.floor(lo)); row <= Math.min(h - 1, Math.ceil(hi)); row++) {
      const y = row + 0.5;
      xs.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ay = py(pts[i * 2 + 1]), by = py(pts[j * 2 + 1]);
        if (ay > y !== by > y) {
          const ax = px(pts[i * 2]), bx = px(pts[j * 2]);
          xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const from = Math.max(0, Math.ceil(xs[k] - 0.5)), to = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
        for (let col = from; col <= to; col++) img.set(c, (row * w + col) * 3);
      }
    }
  };
  // a disc, for round caps and joins
  const disc = (cx: number, cy: number, r: number, c: number[]) => {
    for (let row = Math.max(0, Math.floor(cy - r)); row <= Math.min(h - 1, Math.ceil(cy + r)); row++)
      for (let col = Math.max(0, Math.floor(cx - r)); col <= Math.min(w - 1, Math.ceil(cx + r)); col++)
        if ((col + 0.5 - cx) ** 2 + (row + 0.5 - cy) ** 2 <= r * r) img.set(c, (row * w + col) * 3);
  };
  // a polyline `width` pixels wide: each segment a quad, a disc at every point
  const stroke = (pts: number[], width: number, c: number[]) => {
    const r = width / 2;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const ax = px(pts[i]), ay = py(pts[i + 1]);
      disc(ax, ay, r, c);
      if (i + 3 >= pts.length) break;
      const bx = px(pts[i + 2]), by = py(pts[i + 3]);
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = (-(by - ay) / len) * r, ny = ((bx - ax) / len) * r;
      // as a ring in pixels, filled through the same routine (in world units back again)
      const quad = [ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny].map((v, k) => (k % 2 ? v / scale + z0 : v / scale + x0));
      fill(quad, c);
    }
  };

  const water = rgb(MAP_STYLE.water);
  if (o.ground) {
    const sea = o.seaLevel ?? 0;
    const ground = o.ground;
    const cells = seaCells({ cols: w, rows: h, at: (col, row) => ground(x0 + (col + 0.5) / scale, z0 + (row + 0.5) / scale), seaLevel: sea });
    const coast = rgb(MAP_STYLE.coast);
    for (let i = 0; i < w * h; i++) {
      if (cells[i] === SEA) img.set(water, i * 3);
      else if (cells[i] === COAST) {
        img.set(coast, i * 3);
        // two pixels wide, the second inland (clear at the whole region's scale)
        const c = i % w;
        for (const j of [c < w - 1 ? i + 1 : -1, c > 0 ? i - 1 : -1, i + w < w * h ? i + w : -1, i >= w ? i - w : -1])
          if (j >= 0 && cells[j] === LAND) img.set(coast, j * 3);
      }
    }
  }
  for (const wa of o.water) fill(wa.points, water);
  for (const wa of o.water) for (const h of wa.holes ?? []) fill(h, land); // (islands: land again)
  // the airfield: aprons, then the runways and taxiways over them (as the web game's map)
  const af = airfieldMap(o.airfield);
  const tarmac = rgb(MAP_STYLE.airfield);
  for (const a of af.aprons) fill(a, tarmac);
  for (const s of af.strips) stroke(s.points, Math.max(MAP_STYLE.minMain, s.width * scale), tarmac);
  const main = rgb(MAP_STYLE.road), small = rgb(MAP_STYLE.smallRoad);
  for (const r of o.roads) {
    const isSmall = MAP_STYLE.small.includes(r.kind);
    stroke(r.points, Math.max(isSmall ? MAP_STYLE.minSmall : MAP_STYLE.minMain, r.width * scale), isSmall ? small : main);
  }
  const building = rgb(MAP_STYLE.building);
  for (const b of [...o.buildings, ...af.hangars]) fill(b.points, building);
  for (const l of o.lines ?? []) stroke(l.points, l.width, rgb(l.colour));
  return { width: w, height: h, scale, x0, z0, image: img };
}
