import { boundsOf, spatialCells } from "../world/spatialCells";
import { MAP_STYLE } from "./mapStyle";
import { SEA, seaCells } from "./seaMap";
import { type LabelRoad, type MapView, localRoads } from "./roadLabels";

/** Closer in than this (metres across) the big map shows the roads, water and houses themselves, wherever they're
 * loaded, over the picture of the whole map: that's tens of metres to a pixel. */
export const SHAPES_BELOW = 10_000;
/** And closer than these, the footpaths and tracks; the houses; the houses' outlines. */
const PATHS_BELOW = 2500, HOUSES_BELOW = 5000, CLOSE = 900;

export type Square = { x0: number; z0: number; x1: number; z1: number };
export type MapLine = { points: number[]; colour: string; width: number; dash: number[] };
export type MapShapes = {
  roads: LabelRoad[];
  buildings: { points: number[] }[];
  water: { points: number[]; holes?: number[][] }[];
  /** The squares of the map they're loaded for, with a picture of the ground of each with sea in it (groundCells). */
  held: (Square & { ground?: CanvasImageSource })[];
  airfield: { aprons: number[][]; strips: { points: number[]; width: number }[]; hangars: { points: number[] }[] };
  lines: MapLine[];
};

const localBuildings = spatialCells<{ points: number[] }>(256, (b) => boundsOf(b.points));

/** The metres to a cell of groundCells. */
export const GROUND_CELL = 16;

/** A square's ground as LAND, SEA and COAST (seaMap.ts), row by row; undefined with no sea in it. */
export function groundCells(b: Square, height: (x: number, z: number) => number | undefined, seaLevel: number): Uint8Array | undefined {
  const at = (v: number, c: number) => v + (c + 0.5) * GROUND_CELL;
  const cells = seaCells({ cols: (b.x1 - b.x0) / GROUND_CELL, rows: (b.z1 - b.z0) / GROUND_CELL, at: (c, r) => height(at(b.x0, c), at(b.z0, r)), seaLevel });
  return cells.includes(SEA) ? cells : undefined;
}

/** Draw what's loaded over the map: its ground, then the shapes. */
export function paintShapes(g: CanvasRenderingContext2D, map: MapShapes, view: MapView): void {
  const { x, z } = view.centre, { range, size } = view, scale = size / range, reach = range / 2 + 50;
  const px = (v: number) => (v - x) * scale + size / 2, pz = (v: number) => (v - z) * scale + size / 2;
  const inView = (p: number[]) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      if (p[i] < x0) x0 = p[i];
      if (p[i] > x1) x1 = p[i];
      if (p[i + 1] < z0) z0 = p[i + 1];
      if (p[i + 1] > z1) z1 = p[i + 1];
    }
    return x1 > x - reach && x0 < x + reach && z1 > z - reach && z0 < z + reach;
  };
  const trace = (p: number[], close: boolean) => {
    for (let i = 0; i < p.length; i += 2) i ? g.lineTo(px(p[i]), pz(p[i + 1])) : g.moveTo(px(p[i]), pz(p[i + 1]));
    if (close) g.closePath();
  };
  const fill = (p: number[]) => (g.beginPath(), trace(p, true), g.fill());

  g.fillStyle = MAP_STYLE.land;
  for (const b of map.held) {
    if (!inView([b.x0, b.z0, b.x1, b.z1])) continue;
    if (b.ground) g.drawImage(b.ground, px(b.x0), pz(b.z0), (b.x1 - b.x0) * scale, (b.z1 - b.z0) * scale);
    else g.fillRect(px(b.x0), pz(b.z0), (b.x1 - b.x0) * scale + 0.5, (b.z1 - b.z0) * scale + 0.5);
  }
  const water = map.water.filter((w) => inView(w.points));
  g.fillStyle = MAP_STYLE.water;
  for (const w of water) fill(w.points);
  g.fillStyle = MAP_STYLE.land; // (islands: land again)
  for (const w of water) for (const h of w.holes ?? []) fill(h);

  g.lineCap = g.lineJoin = "round";
  g.fillStyle = g.strokeStyle = MAP_STYLE.airfield;
  for (const a of map.airfield.aprons) if (inView(a)) fill(a);
  for (const s of map.airfield.strips) {
    if (!inView(s.points)) continue;
    g.lineWidth = Math.max(2, s.width * scale);
    g.beginPath();
    trace(s.points, false);
    g.stroke();
  }
  // the main roads over the small, thinner the further out, down to a hair for a street
  const widths = range < CLOSE ? { small: 1.5, street: 3, main: 3 } : range < PATHS_BELOW ? { small: 1, street: 1.75, main: 3 } : { small: 0, street: 1, main: 2.25 };
  const roads = localRoads(map.roads, x, z, reach).filter((r) => inView(r.points));
  const rank = (r: LabelRoad) => (MAP_STYLE.small.includes(r.kind) ? 0 : MAIN.test(r.kind) ? 2 : 1);
  for (const which of [0, 1, 2]) {
    if (!which && range >= PATHS_BELOW) continue;
    g.strokeStyle = which ? MAP_STYLE.road : MAP_STYLE.smallRoad;
    for (const r of roads) {
      if (rank(r) !== which) continue;
      g.lineWidth = Math.max([widths.small, widths.street, widths.main][which], r.width * scale);
      g.beginPath();
      trace(r.points, false);
      g.stroke();
    }
  }
  for (const l of map.lines) {
    if (!inView(l.points)) continue;
    g.save();
    g.strokeStyle = l.colour;
    g.lineWidth = l.width * Math.max(1, scale);
    g.setLineDash(l.dash.map((d) => d * Math.max(1, scale)));
    g.beginPath();
    trace(l.points, false);
    g.stroke();
    g.restore();
  }
  if (range >= HOUSES_BELOW) return;
  g.fillStyle = range < CLOSE ? "#9a948a" : MAP_STYLE.building;
  g.strokeStyle = "#5e5a52";
  g.lineWidth = 1;
  for (const h of [...localBuildings(map.buildings, x, z, reach), ...map.airfield.hangars]) {
    if (!inView(h.points)) continue;
    fill(h.points);
    if (range < CLOSE) g.stroke();
  }
}
const MAIN = /^(motorway|trunk|primary|secondary)/;
