import { type WorldAt, drawRegion, plainEdges, seaBelow } from "./joinedPicture";
import { MAP_STYLE } from "./mapStyle";
import { placeRank, placeReach, placeStyle } from "../world/districts";
import { boundsOf, spatialCells } from "../world/spatialCells";
import { labelRoads, localRoads } from "./roadLabels";
import { distanceText, edgePin } from "./waypoint";
import { searchPlaces } from "./placeSearch";
import { COAST, LAND, SEA, seaCells } from "./seaMap";

/** The way to the waypoint, as GTA draws it: a bright line along the roads. */
export const ROUTE_COLOUR = "#d04ce8";
function drawRoute(g: CanvasRenderingContext2D, pts: number[], to: (x: number, z: number) => { px: number; py: number }, width: number) {
  if (pts.length < 4) return;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    const { px, py } = to(pts[i], pts[i + 1]);
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.strokeStyle = "rgba(0,0,0,.55)";
  g.lineWidth = width + 2;
  g.stroke();
  g.strokeStyle = ROUTE_COLOUR;
  g.lineWidth = width;
  g.stroke();
  g.restore();
}
/** The waypoint's pin: a flag on a post. */
function drawWaypoint(g: CanvasRenderingContext2D, px: number, py: number, k: number) {
  g.save();
  g.translate(px, py);
  g.scale(k, k);
  g.strokeStyle = "#000";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -16);
  g.stroke();
  g.fillStyle = ROUTE_COLOUR;
  g.strokeStyle = "#fff";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, -16);
  g.lineTo(11, -12);
  g.lineTo(0, -8);
  g.closePath();
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 3, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();
}
import { lang, t } from "./lang";
import { region } from "../region/active";
import { resolvedLook } from "../region/look";
/**
 * A north-up map in the corner of the screen, centred on you, toggled with N;
 * M opens a large map with a key to every symbol.
 * The streets, buildings and water are drawn once onto a large canvas; each
 * frame the part round you is copied and the markers drawn on top.
 */

export type Shape = "dot" | "square" | "diamond" | "pig" | "pint" | "weapon" | "plane" | "bike" | "footprint";
export type MapMarker = { x: number; z: number; colour: string; size: number; shape?: Shape; label?: string };
export type KeyEntry = { colour: string; shape: Shape; text: string } | { line: string; width: number; text: string } | { area: string; text: string };

/** Draw one map symbol centred at (px, py). */
export function drawSymbol(c: CanvasRenderingContext2D, shape: Shape, colour: string, px: number, py: number, size: number): void {
  c.save();
  c.fillStyle = colour;
  c.strokeStyle = "rgba(0,0,0,.7)";
  c.lineWidth = 1;
  c.beginPath();
  if (shape === "square") {
    c.rect(px - size, py - size, size * 2, size * 2);
    c.fill();
  } else if (shape === "diamond") {
    c.moveTo(px, py - size * 1.4);
    c.lineTo(px + size, py);
    c.lineTo(px, py + size * 1.4);
    c.lineTo(px - size, py);
    c.fill();
  } else if (shape === "footprint") {
    // Dewi: a big bare footprint, a sole and five toes
    const r = size * 1.2;
    c.ellipse(px, py + r * 0.3, r * 0.6, r * 0.8, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    for (const [dx, dy, t] of [[-0.48, -0.78, 0.27], [-0.12, -1.0, 0.24], [0.2, -0.98, 0.21], [0.46, -0.8, 0.18]] as const) {
      c.beginPath();
      c.arc(px + dx * r, py + dy * r, t * r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
  } else if (shape === "pig") {
    // a police officer: a pink pig's face with a snout, under a blue hat
    const r = size * 1.3;
    c.fillStyle = "#f2a5b8";
    c.arc(px, py + r * 0.15, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.fillStyle = "#e07a96";
    c.ellipse(px, py + r * 0.45, r * 0.5, r * 0.34, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#5a2030";
    c.beginPath();
    c.arc(px - r * 0.18, py + r * 0.45, r * 0.09, 0, Math.PI * 2);
    c.arc(px + r * 0.18, py + r * 0.45, r * 0.09, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#1c3fb0";
    c.fillRect(px - r * 1.05, py - r * 0.55, r * 2.1, r * 0.3); // brim
    c.fillRect(px - r * 0.7, py - r * 1.25, r * 1.4, r * 0.75); // crown
    c.fillStyle = "#f2f2f2";
    c.fillRect(px - r * 0.15, py - r * 1.1, r * 0.3, r * 0.3); // badge
  } else if (shape === "pint") {
    // a pub: a pint glass with a head on it
    const w = size * 1.1;
    c.fillStyle = "#e0a020";
    c.moveTo(px - w, py - size * 1.2);
    c.lineTo(px + w, py - size * 1.2);
    c.lineTo(px + w * 0.75, py + size * 1.4);
    c.lineTo(px - w * 0.75, py + size * 1.4);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#fff8e0";
    c.fillRect(px - w, py - size * 1.5, w * 2, size * 0.55);
  } else if (shape === "weapon") {
    // a weapon: a red star in a black ring, not to be mistaken for a packet
    c.fillStyle = "#111";
    c.arc(px, py, size * 1.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = colour;
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5 - Math.PI / 2;
      const rr = k % 2 ? size * 0.55 : size * 1.25;
      c.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr);
    }
    c.closePath();
    c.fill();
  } else if (shape === "bike") {
    // two wheels and a frame
    c.lineWidth = Math.max(1, size * 0.35);
    c.strokeStyle = colour;
    for (const dx of [-0.8, 0.8]) {
      c.beginPath();
      c.arc(px + dx * size, py + size * 0.3, size * 0.55, 0, Math.PI * 2);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(px - size * 0.8, py + size * 0.3);
    c.lineTo(px, py - size * 0.4);
    c.lineTo(px + size * 0.8, py + size * 0.3);
    c.stroke();
  } else if (shape === "plane") {
    c.fillRect(px - size * 1.6, py - size * 0.25, size * 3.2, size * 0.5); // wings
    c.fillRect(px - size * 0.25, py - size * 1.4, size * 0.5, size * 2.8); // fuselage
    c.fillRect(px - size * 0.8, py + size, size * 1.6, size * 0.35); // tail
  } else {
    c.arc(px, py, size, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** Where world point (x, z) falls on a `size`-pixel map `range` metres across, centred on `centre`. */
export function toMap(x: number, z: number, centre: { x: number; z: number }, range: number, size: number) {
  const scale = size / range;
  return { px: size / 2 + (x - centre.x) * scale, py: size / 2 + (z - centre.z) * scale };
}

const SIZE = 220; // pixels
const RANGE = 400; // metres across
/** The large map's zoom: metres across, from a single street to the whole coast. */
export const BIG_RANGE_MIN = 200;
export const BIG_RANGE_MAX = resolvedLook(region()).mapRange; // (the region's: the whole coast)
/** Closer in than this the map is drawn afresh from the roads and buildings themselves, so each house is sharp. */
export const BIG_DETAIL_BELOW = 900;
const BIG_RANGE_START = 1800;

/** How far across to show a place that's been searched for: its streets, where they're loaded (they're only drawn from
 * the roads near you); further off, just far enough out for the whole map's picture. */
export function foundRange(roads: Parameters<typeof localRoads>[0], p: { x: number; z: number }): number {
  // (localRoads is a cheap first pass: it can hand back roads further off)
  const near = (pts: number[]) => pts.some((x, i) => i % 2 === 0 && Math.abs(x - p.x) < 500 && Math.abs(pts[i + 1] - p.z) < 500);
  return localRoads(roads, p.x, p.z, 225).some((r) => near(r.points)) ? 450 : BIG_DETAIL_BELOW;
}

/** One step of zoom: in (dir > 0) or out (dir < 0), within the limits. */
export function zoomRange(range: number, dir: number, max = BIG_RANGE_MAX): number {
  return Math.min(max, Math.max(BIG_RANGE_MIN, range * (dir > 0 ? 0.8 : 1.25)));
}

/** How far the large map zooms out: the whole world's extent (a county's, 100 km and more), or the region's own if more. */
export function bigRangeMax(e: { x0: number; z0: number; x1: number; z1: number }): number {
  return Math.max(BIG_RANGE_MAX, e.x1 - e.x0, e.z1 - e.z0);
}

/**
 * Draw the source rectangle (sx, sy, sw, sh) of a picture over (0, 0, dw, dh), and past the picture's edges its edge
 * pixels carried on outward: the sea at the edge of the map goes on out to sea, the land on as land.
 */
export function drawCarried(
  g: { drawImage(img: never, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void },
  img: { width: number; height: number },
  sx: number, sy: number, sw: number, sh: number, dw: number, dh: number,
): void {
  const kx = dw / sw, ky = dh / sh;
  // each axis in up to three spans: before the picture (its first pixel), across it, after it (its last)
  const spans = (s: number, len: number, max: number) =>
    [
      { a: s, b: Math.min(0, s + len), from: 0, size: 1 },
      { a: Math.max(0, s), b: Math.min(max, s + len), from: -1, size: 0 },
      { a: Math.max(max, s), b: s + len, from: max - 1, size: 1 },
    ].filter((p) => p.b > p.a);
  for (const y of spans(sy, sh, img.height))
    for (const x of spans(sx, sw, img.width))
      g.drawImage(img as never, x.from < 0 ? x.a : x.from, y.from < 0 ? y.a : y.from, x.size || x.b - x.a, y.size || y.b - y.a, (x.a - sx) * kx, (y.a - sy) * ky, (x.b - x.a) * kx, (y.b - y.a) * ky);
}

/** A round length for the scale bar, about a quarter of the map across. */
export function scaleLength(range: number): number {
  for (const m of [50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000]) if (m >= range / 5) return m;
  return 100000;
}
export const BAKE_MAX = 1; // pixels per metre on the baked map, at most
/** The most cells the map's own sea is worked out in, without a picture (seaMap.ts): about 100 m across the six counties. */
const SEA_CELLS = 1_500_000;
export const BAKE_PIXELS = 12_000_000; // and never more pixels than this (memory; iOS refuses canvases over ~16.7M)
export { MAP_STYLE };
let BAKE = BAKE_MAX;

/** The scale (pixels per metre) a map of this extent is baked at: as fine as the pixel budget allows. */
function bakeScale(e: { x0: number; z0: number; x1: number; z1: number }): number {
  return Math.min(BAKE_MAX, Math.sqrt(BAKE_PIXELS / Math.max(1, (e.x1 - e.x0) * (e.z1 - e.z0))));
}

/** A map of several regions is drawn finer in all, to be about as fine as each one's own picture: just inside what a
 * phone's canvas holds. */
const JOINED_PIXELS = 16_000_000;

/** The scale the map itself is kept at: one region's, as its picture's; several regions' together, JOINED_PIXELS. */
export const mapScale = (e: Parameters<typeof bakeScale>[0], regions: number): number =>
  regions > 1 ? Math.min(BAKE_MAX, Math.sqrt(JOINED_PIXELS / Math.max(1, (e.x1 - e.x0) * (e.z1 - e.z0)))) : bakeScale(e);

/** The map's own sea and coast (seaMap.ts), `cell` metres to a cell. With `parts`, the boxes of ground of a map's
 * several regions, each is worked out by itself: the sea past the first's ground runs on to its edge, and there's none
 * in the unknown country between one region and the next. */
export function seaOf(o: {
  cols: number; rows: number; cell: number; x0: number; z0: number;
  ground: (x: number, z: number) => number | undefined; seaLevel: number; parts?: { x0: number; z0: number; x1: number; z1: number }[];
}): Uint8Array {
  const { cols, rows, cell, ground, seaLevel } = o;
  const height = (col: number, row: number) => ground(o.x0 + (col + 0.5) * cell, o.z0 + (row + 0.5) * cell);
  if (!o.parts || o.parts.length < 2) return seaCells({ cols, rows, at: height, seaLevel });
  const all = new Uint8Array(cols * rows); // LAND
  o.parts.forEach((p, k) => {
    const c0 = Math.max(0, Math.floor((p.x0 - o.x0) / cell)), r0 = Math.max(0, Math.floor((p.z0 - o.z0) / cell));
    const w = Math.min(cols, Math.ceil((p.x1 - o.x0) / cell)) - c0, h = Math.min(rows, Math.ceil((p.z1 - o.z0) / cell)) - r0;
    if (w <= 0 || h <= 0) return;
    const cells = seaCells({ cols: w, rows: h, at: (c, r) => height(c0 + c, r0 + r), seaLevel });
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) if (!k || height(c0 + c, r0 + r) !== undefined) all[(r0 + r) * cols + c0 + c] = cells[r * w + c];
  });
  return all;
}

/** Whether a picture of the map (the bake's map.png, ports/core/js/bake.ts) is of this extent at the bake's scale:
 * one from before the world grew is left unused, as it would lie in the wrong place. */
export function mapImageFits(img: { width: number; height: number }, e: { x0: number; z0: number; x1: number; z1: number }): boolean {
  const s = bakeScale(e);
  return img.width === Math.ceil((e.x1 - e.x0) * s) && img.height === Math.ceil((e.z1 - e.z0) * s);
}

/** The airfield, as the maps draw it: its aprons filled, runways and taxiways as strips, hangars as buildings. */
export function airfieldMap(af: { runways: { points: number[]; width: number }[]; taxiways: { points: number[]; width: number }[]; aprons: number[][]; hangars: number[][] } | undefined) {
  return {
    aprons: af?.aprons ?? [],
    strips: [...(af?.runways ?? []), ...(af?.taxiways ?? [])],
    hangars: (af?.hangars ?? []).map((points) => ({ points })),
  };
}

export function createMinimap(base: {
  extent: { x0: number; z0: number; x1: number; z1: number };
  roads: { id: string; kind: string; width: number; name?: string; nameCy?: string; ref?: string; points: number[] }[];
  buildings: { points: number[] }[];
  water: { points: number[]; holes?: number[][] }[];
  /** Llanbedr's runways, taxiways, aprons and hangars. */
  airfield?: Parameters<typeof airfieldMap>[0];
  key: KeyEntry[];
  /** The ground's height (undefined where none is known) and the sea's level: the sea and coast, without a picture. */
  sea?: {
    ground: (x: number, z: number) => number | undefined;
    seaLevel: number;
    /** Goes up as more of the ground is known (a map of several regions reads each as you near it). */
    known?: () => number;
  };
  /** Each region's map picture (the bake's map.png) and the box of ground it's of: drawn under all, once loaded, if
   * they fit. */
  pictures?: { url: string; extent: { x0: number; z0: number; x1: number; z1: number } }[];
  /** Whose ground a place is on, on a map of several regions: a picture's number, or -1. */
  worldAt?: WorldAt;
}) {
  const { x0, z0, x1, z1 } = base.extent;
  // as fine as the size of the world allows (close up, the big map draws the buildings themselves)
  const pictures = base.pictures ?? [];
  BAKE = mapScale(base.extent, pictures.length);
  const baked = document.createElement("canvas");
  const bigMax = bigRangeMax(base.extent); // (zoomed out: the whole world)
  baked.width = Math.ceil((x1 - x0) * BAKE);
  baked.height = Math.ceil((z1 - z0) * BAKE);
  const b = baked.getContext("2d")!;
  b.fillStyle = MAP_STYLE.land;
  b.fillRect(0, 0, baked.width, baked.height);
  const path = (pts: number[], close: boolean) => {
    b.beginPath();
    for (let i = 0; i < pts.length; i += 2) {
      const x = (pts[i] - x0) * BAKE;
      const y = (pts[i + 1] - z0) * BAKE;
      if (i === 0) b.moveTo(x, y);
      else b.lineTo(x, y);
    }
    if (close) b.closePath();
  };
  const af = airfieldMap(base.airfield);
  // the water, the airfield, the roads and the buildings, over the land (and the sea, when it's worked out here)
  const paintLayers = () => {
    b.fillStyle = MAP_STYLE.water;
    for (const w of base.water) {
      path(w.points, true);
      b.fill();
    }
    // its islands, land again
    b.fillStyle = MAP_STYLE.land;
    for (const w of base.water)
      for (const h of w.holes ?? []) {
        path(h, true);
        b.fill();
      }
    b.lineCap = "round";
    b.lineJoin = "round";
    // the airfield: aprons, then the runways and taxiways over them
    b.fillStyle = MAP_STYLE.airfield;
    for (const a of af.aprons) {
      path(a, true);
      b.fill();
    }
    b.strokeStyle = MAP_STYLE.airfield;
    for (const s of af.strips) {
      b.lineWidth = Math.max(MAP_STYLE.minMain, s.width * BAKE);
      path(s.points, false);
      b.stroke();
    }
    for (const r of base.roads) {
      const small = MAP_STYLE.small.includes(r.kind);
      b.strokeStyle = small ? MAP_STYLE.smallRoad : MAP_STYLE.road;
      b.lineWidth = Math.max(small ? MAP_STYLE.minSmall : MAP_STYLE.minMain, r.width * BAKE);
      path(r.points, false);
      b.stroke();
    }
    b.fillStyle = MAP_STYLE.building;
    for (const h of [...base.buildings, ...af.hangars]) {
      path(h.points, true);
      b.fill();
    }
  };
  paintLayers();
  // the sea and the coast, from the ground's heights (seaMap.ts), when there's no picture of the whole region to
  // show them (the bake's map.png, which has them at its own finer scale): a coarser grid, worked out once
  // (the grid, worked out once on first need: here, and under the shapes on the big map close in)
  const seaCell = Math.max(1 / BAKE, Math.sqrt(((x1 - x0) * (z1 - z0)) / SEA_CELLS));
  let seaLayer: HTMLCanvasElement | undefined;
  let seaTried: number | undefined; // how much of the ground was known then
  const seaGrid = () => {
    const sea = base.sea, known = sea?.known?.() ?? 0;
    if (!sea || seaTried === known) return seaLayer;
    seaTried = known;
    const cols = Math.ceil((x1 - x0) / seaCell), rows = Math.ceil((z1 - z0) / seaCell);
    const cells = seaOf({ cols, rows, cell: seaCell, x0, z0, ground: sea.ground, seaLevel: sea.seaLevel, parts: pictures.map((p) => p.extent) });
    const grid = document.createElement("canvas");
    grid.width = cols;
    grid.height = rows;
    const g = grid.getContext("2d")!;
    const data = g.createImageData(cols, rows);
    const colour = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
    const water = colour(MAP_STYLE.water), coast = colour(MAP_STYLE.coast), land = colour(MAP_STYLE.land);
    for (let k = 0; k < cells.length; k++) data.data.set(cells[k] === SEA ? water : cells[k] === COAST ? coast : land, k * 4);
    // the coast two cells wide, the second inland (clear zoomed out)
    for (let k = 0; k < cells.length; k++)
      if (cells[k] === COAST) {
        const col = k % cols;
        for (const n of [col < cols - 1 ? k + 1 : -1, col > 0 ? k - 1 : -1, k + cols < cells.length ? k + cols : -1, k >= cols ? k - cols : -1])
          if (n >= 0 && cells[n] === LAND) data.data.set(coast, n * 4);
      }
    g.putImageData(data, 0, 0);
    seaLayer = grid;
    return grid;
  };
  const paintSea = () => {
    const grid = seaGrid();
    if (!grid) return;
    b.drawImage(grid, 0, 0, grid.width * seaCell * BAKE, grid.height * seaCell * BAKE);
    paintLayers();
  };

  // the whole region (the web game holds only the part round you): the bake's picture of it, the same as the
  // native ports' map, put in under everything once it's loaded (if there is one, of this world)
  if (pictures.length) {
    const loaded = pictures.map(
      ({ url, extent }) =>
        new Promise<HTMLImageElement | undefined>((done) => {
          const img = new Image();
          img.onload = () => {
            const fits = mapImageFits(img, extent);
            if (!fits) console.warn(`${url}: ${img.width} x ${img.height} isn't of the world here: not used`);
            done(fits ? img : undefined);
          };
          img.onerror = () => done(undefined); // (not baked yet)
          img.src = url;
        }),
    );
    void Promise.all(loaded).then(async (images) => {
      if (images.includes(undefined)) paintSea();
      for (const [k, img] of images.entries())
        if (img && base.worldAt && pictures.length > 1) {
          const { extent } = pictures[k];
          await drawRegion(b, { x0, z0, scale: BAKE }, img, extent, k, base.worldAt);
          if (!k && extent.x0 === x0) seaBelow(b, (extent.z1 - z0) * BAKE, (extent.x1 - x0) * BAKE);
        } else if (img) b.drawImage(img, 0, 0);
      plainEdges(b);
    });
  } else setTimeout(paintSea, 0);

  const el = document.createElement("canvas");
  el.width = SIZE;
  el.height = SIZE;
  el.style.cssText =
    "position:fixed;top:84px;right:8px;width:220px;height:220px;border-radius:50%;" +
    "border:2px solid rgba(255,255,255,.6);box-shadow:0 0 8px rgba(0,0,0,.5);pointer-events:none;";
  el.id = "minimap";
  document.body.appendChild(el);
  const c = el.getContext("2d")!;
  let shown = true;
  let bigRange = BIG_RANGE_START;
  const lines: { points: number[]; colour: string; width: number; dash: number[] }[] = [];
  let places: { name: string; kind: string; x: number; z: number }[] = [];

  // Keep an overscanned local layer, redrawn when a streamed snapshot
  // changes or the player reaches the margin. Markers stay live over it.
  const localBuildings = spatialCells<{ points: number[] }>(256, (b) => boundsOf(b.points));
  const corner = document.createElement("canvas");
  const pad = SIZE / 2;
  corner.width = corner.height = SIZE * 2;
  const ink = corner.getContext("2d")!;
  let lastPatch: { x: number; z: number; roads: typeof base.roads; buildings: typeof base.buildings; lines: number } | undefined;
  const drawCorner = (x: number, z: number) => {
    const { roads, buildings } = base;
    const scale = SIZE / RANGE;
    if (!lastPatch || lastPatch.roads !== roads || lastPatch.buildings !== buildings || lastPatch.lines !== lines.length ||
        Math.max(Math.abs(x - lastPatch.x), Math.abs(z - lastPatch.z)) * scale >= pad - 1) {
      ink.clearRect(0, 0, corner.width, corner.height);
      const trace = (pts: number[]) => {
        ink.beginPath();
        for (let i = 0; i < pts.length; i += 2) ink.lineTo(SIZE + (pts[i] - x) * scale, SIZE + (pts[i + 1] - z) * scale);
      };
      ink.lineCap = ink.lineJoin = "round";
      for (const r of localRoads(roads, x, z, RANGE + 50)) {
        const small = MAP_STYLE.small.includes(r.kind);
        ink.strokeStyle = small ? MAP_STYLE.smallRoad : MAP_STYLE.road;
        ink.lineWidth = Math.max(small ? 1 : 2, r.width * scale);
        trace(r.points);
        ink.stroke();
      }
      for (const line of lines) {
        ink.strokeStyle = line.colour;
        ink.lineWidth = line.width;
        ink.setLineDash(line.dash);
        trace(line.points);
        ink.stroke();
      }
      ink.setLineDash([]);
      ink.fillStyle = MAP_STYLE.building;
      ink.strokeStyle = "#5e5a52";
      ink.lineWidth = 0.65;
      for (const h of localBuildings(buildings, x, z, RANGE)) {
        trace(h.points);
        ink.closePath();
        ink.fill();
        ink.stroke();
      }
      lastPatch = { x, z, roads, buildings, lines: lines.length };
    }
    c.drawImage(corner, pad + (x - lastPatch.x) * scale, pad + (z - lastPatch.z) * scale, SIZE, SIZE, 0, 0, SIZE, SIZE);
  };

  // the large map, with its key alongside
  let big = false;
  const bigEl = document.createElement("div");
  bigEl.style.cssText =
    "position:fixed;inset:0;display:none;align-items:center;justify-content:center;gap:16px;" +
    "background:rgba(0,0,0,.6);z-index:20;pointer-events:none;font:13px ui-monospace,Menlo,monospace;color:#fff;";
  const bigCanvas = document.createElement("canvas");
  bigCanvas.style.cssText = "flex:none;border:2px solid rgba(255,255,255,.7);box-shadow:0 0 16px #000;pointer-events:auto;cursor:grab;";
  const keyEl = document.createElement("div");
  keyEl.style.cssText = "background:rgba(20,24,20,.92);padding:14px 16px;border-radius:6px;width:270px;flex:none;line-height:1.5;max-height:90vh;overflow-y:auto;pointer-events:auto;";
  const title = document.createElement("div");
  title.textContent = t("Map key   (M to close · drag, WASD or arrows to move · scroll or + / - to zoom · Enter: waypoint)");
  title.style.cssText = "font-weight:bold;margin-bottom:8px;";
  keyEl.appendChild(title);
  for (const entry of base.key) {
    const row = document.createElement("div");
    row.style.cssText = "display:flex;align-items:center;gap:10px;";
    const icon = document.createElement("canvas");
    icon.width = 26;
    icon.height = 22;
    icon.style.cssText = "width:26px;height:22px;flex:none;";
    const ic = icon.getContext("2d")!;
    if ("shape" in entry) drawSymbol(ic, entry.shape, entry.colour, 13, 11, 5);
    else if ("line" in entry) {
      ic.strokeStyle = entry.line;
      ic.lineWidth = entry.width;
      ic.lineCap = "round";
      ic.beginPath();
      ic.moveTo(3, 11);
      ic.lineTo(23, 11);
      ic.stroke();
    } else {
      ic.fillStyle = entry.area;
      ic.fillRect(4, 4, 18, 14);
    }
    const label = document.createElement("span");
    label.textContent = t(entry.text);
    row.append(icon, label);
    keyEl.appendChild(row);
  }
  // where the big map looks: following you, until you drag or pan it somewhere else (as GTA's does)
  let panned: { x: number; z: number } | undefined;
  let lastCentre = { x: 0, z: 0 };
  const clampView = (v: { x: number; z: number }) => ({ x: Math.min(x1, Math.max(x0, v.x)), z: Math.min(z1, Math.max(z0, v.z)) });
  const recentre = document.createElement("button");
  recentre.textContent = t("⌖ Back to you");
  recentre.style.cssText =
    "position:absolute;top:0;left:0;margin:10px;padding:6px 10px;font:bold 13px ui-monospace,Menlo,monospace;color:#fff;" +
    "background:rgba(20,24,20,.9);border:1px solid rgba(255,255,255,.6);border-radius:5px;cursor:pointer;pointer-events:auto;display:none;";
  recentre.addEventListener("click", () => (panned = undefined));
  const mapBox = document.createElement("div");
  mapBox.style.cssText = "position:relative;flex:none;";
  mapBox.append(bigCanvas, recentre);
  let dragging: { x: number; y: number } | undefined;
  bigCanvas.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    dragging = { x: e.clientX, y: e.clientY };
    bigCanvas.style.cursor = "grabbing";
    e.preventDefault();
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging || !big) return;
    const perPixel = bigRange / bigCanvas.clientWidth;
    const from = panned ?? lastCentre;
    panned = clampView({ x: from.x - (e.clientX - dragging.x) * perPixel, z: from.z - (e.clientY - dragging.y) * perPixel });
    dragging = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener("mouseup", () => {
    dragging = undefined;
    bigCanvas.style.cursor = "grab";
  });
  // double-click somewhere on the map to go there
  let lastView = { x: 0, z: 0, range: 1 };
  let onTeleport: ((x: number, z: number) => void) | undefined;
  // the waypoint (waypoint.ts) and the way there by road, as main.ts holds them; a right-click sets or clears it
  let waypoint: { x: number; z: number } | undefined;
  let route: number[] = [];
  let onWaypoint: ((x: number, z: number, near: number) => void) | undefined;
  const worldAt = (clientX: number, clientY: number) => {
    const r = bigCanvas.getBoundingClientRect();
    const fx = (clientX - r.left) / r.width - 0.5, fz = (clientY - r.top) / r.height - 0.5;
    return { x: lastView.x + fx * lastView.range, z: lastView.z + fz * lastView.range };
  };
  bigCanvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const at = worldAt(e.clientX, e.clientY);
    onWaypoint?.(at.x, at.z, lastView.range / 40); // (on it: within a few pixels, whatever the zoom)
  });
  bigCanvas.addEventListener("dblclick", (e) => {
    const at = worldAt(e.clientX, e.clientY);
    onTeleport?.(at.x, at.z);
  });
  // on a touch screen: one finger drags it, two pinch to zoom, a double tap goes there
  let touchAt: { x: number; y: number } | undefined;
  let pinch: number | undefined;
  let lastTap = 0;
  let tapStart: { x: number; y: number; at: number; moved: boolean } | undefined; // a tap: short and still
  bigCanvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
    if (e.touches.length === 2) {
      pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      touchAt = undefined;
      return;
    }
    const t = e.touches[0];
    touchAt = { x: t.clientX, y: t.clientY };
    tapStart = { x: t.clientX, y: t.clientY, at: performance.now(), moved: false };
  }, { passive: false });
  bigCanvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    if (e.touches.length === 2 && pinch !== undefined) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (Math.abs(d - pinch) > 40) {
        bigRange = zoomRange(bigRange, d > pinch ? 1 : -1, bigMax);
        pinch = d;
      }
      return;
    }
    const t = e.touches[0];
    if (tapStart && t && Math.hypot(t.clientX - tapStart.x, t.clientY - tapStart.y) > 10) tapStart.moved = true;
    if (!touchAt || !t || !big) return;
    const perPixel = bigRange / bigCanvas.clientWidth;
    const from = panned ?? lastCentre;
    panned = clampView({ x: from.x - (t.clientX - touchAt.x) * perPixel, z: from.z - (t.clientY - touchAt.y) * perPixel });
    touchAt = { x: t.clientX, y: t.clientY };
  }, { passive: false });
  bigCanvas.addEventListener("touchend", (e) => {
    // two quick, still taps go there (two quick drags don't)
    const now = performance.now();
    if (tapStart && !tapStart.moved && now - tapStart.at < 250 && e.touches.length === 0) {
      if (now - lastTap < 350) {
        const at = worldAt(tapStart.x, tapStart.y);
        onTeleport?.(at.x, at.z);
        lastTap = 0;
      } else lastTap = now;
    }
    tapStart = undefined;
    pinch = undefined;
    // a pinch over, one finger still down: it carries on dragging
    const left = e.touches[0];
    touchAt = left ? { x: left.clientX, y: left.clientY } : undefined;
  });
  // find a place by name (placeSearch.ts): centre the crosshair without changing the route
  const searchBox = document.createElement("div");
  // (bottom right, clear of the hints along the top and the scale bar at the bottom left; the list opens upwards)
  searchBox.style.cssText = "position:absolute;bottom:0;right:0;margin:10px;width:min(260px,55vw);pointer-events:auto;display:flex;flex-direction:column-reverse;";
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.placeholder = t("Search places and streets  ( / )");
  searchInput.spellcheck = false;
  searchInput.autocomplete = "off";
  searchInput.style.cssText =
    "box-sizing:border-box;width:100%;padding:6px 10px;font:13px ui-monospace,Menlo,monospace;color:#fff;" +
    "background:rgba(20,24,20,.92);border:1px solid rgba(255,255,255,.6);border-radius:5px;outline:none;";
  const searchList = document.createElement("div");
  searchList.style.cssText = "margin-bottom:4px;background:rgba(20,24,20,.95);border-radius:5px;overflow:hidden;display:none;";
  searchBox.append(searchInput, searchList);
  mapBox.appendChild(searchBox);
  let searchable: typeof places = [];
  let found: { name: string; kind: string; x: number; z: number }[] = [];
  let chosen = 0;
  const showFound = () => {
    searchList.replaceChildren();
    searchList.style.display = searchInput.value.trim() ? "block" : "none";
    if (searchInput.value.trim() && !found.length) {
      const none = document.createElement("div");
      none.textContent = t("Nowhere of that name");
      none.style.cssText = "padding:6px 10px;color:#bbb;";
      searchList.appendChild(none);
    }
    found.forEach((p, i) => {
      const row = document.createElement("div");
      row.style.cssText = `padding:5px 10px;cursor:pointer;display:flex;justify-content:space-between;gap:8px;${i === chosen ? "background:rgba(255,255,255,.18);" : ""}`;
      const name = document.createElement("span");
      name.textContent = p.name;
      const about = document.createElement("span");
      about.textContent = `${t(p.kind.replace(/_/g, " "))} · ${distanceText(Math.hypot(p.x - lastCentre.x, p.z - lastCentre.z))}`;
      about.style.cssText = "color:#aaa;white-space:nowrap;";
      row.append(name, about);
      row.addEventListener("mousedown", (e) => {
        e.preventDefault(); // (the box keeps its focus until the place is taken)
        goToPlace(p);
      });
      searchList.appendChild(row);
    });
  };
  const closeSearch = () => {
    searchInput.value = "";
    found = [];
    showFound();
    searchInput.blur();
  };
  const goToPlace = (p: { x: number; z: number }) => {
    panned = clampView({ x: p.x, z: p.z });
    bigRange = foundRange(base.roads, p);
    closeSearch();
  };
  searchInput.addEventListener("input", () => {
    found = searchPlaces(searchable, searchInput.value, lastCentre);
    chosen = 0;
    showFound();
  });
  searchInput.addEventListener("keydown", (e) => {
    e.stopPropagation(); // typing is for the search, not the game or the map's own keys
    if (e.code === "Escape") {
      e.preventDefault();
      closeSearch();
    } else if (e.code === "Enter" || e.code === "NumpadEnter") {
      e.preventDefault();
      if (found[chosen]) goToPlace(found[chosen]);
    } else if ((e.code === "ArrowDown" || e.code === "ArrowUp") && found.length) {
      e.preventDefault();
      chosen = (chosen + (e.code === "ArrowDown" ? 1 : found.length - 1)) % found.length;
      showFound();
    }
  });
  bigEl.append(mapBox, keyEl);
  document.body.appendChild(bigEl);

  return {
    toggle() {
      shown = !shown;
      el.style.display = shown ? "block" : "none";
    },
    visible: () => shown,
    draw(centre: { x: number; z: number }, heading: number, markers: MapMarker[]) {
      if (!shown || big) return;
      c.save();
      c.fillStyle = "#2f4a2a";
      c.fillRect(0, 0, SIZE, SIZE);
      const sx = (centre.x - RANGE / 2 - x0) * BAKE;
      const sy = (centre.z - RANGE / 2 - z0) * BAKE;
      drawCarried(c, baked, sx, sy, RANGE * BAKE, RANGE * BAKE, SIZE, SIZE);
      if (BAKE < SIZE / RANGE) drawCorner(centre.x, centre.z);
      if (waypoint) {
        drawRoute(c, route, (x, z) => toMap(x, z, centre, RANGE, SIZE), 3);
        const at = toMap(waypoint.x, waypoint.z, centre, RANGE, SIZE);
        const pin = edgePin(at.px, at.py, SIZE);
        drawWaypoint(c, pin.px, pin.py, 1);
      }
      for (const m of markers) {
        const { px, py } = toMap(m.x, m.z, centre, RANGE, SIZE);
        if (px < -5 || py < -5 || px > SIZE + 5 || py > SIZE + 5) continue;
        drawSymbol(c, m.shape ?? "dot", m.colour, px, py, m.size);
      }
      you(c, SIZE / 2, SIZE / 2, heading, 1);
      c.restore();
      // N at the top
      c.fillStyle = "#fff";
      c.font = "bold 12px ui-monospace, Menlo, monospace";
      c.fillText("N", SIZE / 2 - 4, 14);
    },
    /** Draw a line onto the map itself (a railway, say), once. */
    addLine(points: number[], colour: string, width: number, dash: number[] = []) {
      lines.push({ points, colour, width, dash });
      b.save();
      b.strokeStyle = colour;
      b.lineWidth = width;
      b.setLineDash(dash);
      path(points, false);
      b.stroke();
      b.restore();
    },
    /** The waypoint (none: cleared) and the way there (flat x, z points). */
    setWaypoint(at: { x: number; z: number } | undefined, way: number[]) {
      waypoint = at;
      route = way;
    },
    /** Called with where a right-click on the large map was, and how near counts as on the waypoint (metres). */
    onWaypoint(fn: (x: number, z: number, near: number) => void) {
      onWaypoint = fn;
    },
    /** The large map's middle (where the pad sets a waypoint), and how near counts as on it. */
    bigView: () => ({ x: lastView.x, z: lastView.z, near: lastView.range / 40 }),
    /** Towns, villages and hamlets to name on the large map. */
    setPlaces(list: { name: string; kind: string; x: number; z: number }[]) {
      places = list;
      searchable = list;
    },
    setSearchStreets(streets: typeof places) {
      searchable = places.concat(streets);
    },
    /** Zoom the large map in (dir > 0) or out. */
    zoomBig(dir: number) {
      bigRange = zoomRange(bigRange, dir, bigMax);
    },
    /** Open or close the large map. */
    toggleBig() {
      big = !big;
      bigEl.style.display = big ? "flex" : "none";
      panned = undefined; // opens on you, as GTA's does
      if (!big) closeSearch();
      if (big && document.pointerLockElement) document.exitPointerLock(); // the mouse is for dragging the map now
    },
    /** Move the big map's view by (dx, dz) screen-fractions of its width (keys, a stick). */
    panBig(dx: number, dz: number) {
      const from = panned ?? lastCentre;
      panned = clampView({ x: from.x + dx * bigRange, z: from.z + dz * bigRange });
    },
    /** What happens when you pick somewhere on the map to go (double-click, or a controller at the crosshair). */
    setTeleport(fn: (x: number, z: number) => void) {
      onTeleport = fn;
    },
    /** Go to the middle of the map's view (a controller, which has no pointer: X). */
    teleportToCentre() {
      onTeleport?.(lastView.x, lastView.z);
    },
    /** Into the place search box (the big map's `/`). */
    focusSearch() {
      if (big) searchInput.focus();
    },
    /** Back to following you. */
    recentreBig() {
      panned = undefined;
    },
    bigOpen: () => big,
    drawBig(player: { x: number; z: number }, heading: number, markers: MapMarker[]) {
      if (!big) return;
      lastCentre = player;
      const centre = panned ?? player;
      recentre.style.display = panned ? "block" : "none";
      lastView = { x: centre.x, z: centre.z, range: bigRange };
      // the key beside it on a wide screen; on a narrow one (a phone upright) the map has the width to itself
      const narrow = window.innerWidth < 700;
      keyEl.style.display = narrow ? "none" : "";
      // on a touch screen, the key says how it's done there
      const keyTitle = t(document.body.classList.contains("touch") ? "Map key   (Map to close · drag to move · pinch to zoom · double-tap to go there)" : "Map key   (M to close · drag, WASD or arrows to move · scroll or + / - to zoom · Enter: waypoint)");
      if (title.textContent !== keyTitle) title.textContent = keyTitle;
      const size = Math.floor(Math.max(160, Math.min(narrow ? window.innerWidth - 32 : window.innerWidth - 340, window.innerHeight - 60, 1100)));
      // drawn at the screen's own resolution (a phone's 3 pixels to the point: soft at 1), in points
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      if (bigCanvas.width !== Math.round(size * dpr)) {
        bigCanvas.width = Math.round(size * dpr);
        bigCanvas.height = Math.round(size * dpr);
        bigCanvas.style.width = `${size}px`;
        bigCanvas.style.height = `${size}px`;
      }
      const g = bigCanvas.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = "#2f4a2a";
      g.fillRect(0, 0, size, size);
      const range = bigRange;
      const scale = size / range;
      const view = { x0: centre.x - range / 2, z0: centre.z - range / 2, x1: centre.x + range / 2, z1: centre.z + range / 2 };
      const at = (x: number, z: number) => [(x - view.x0) * scale, (z - view.z0) * scale] as const;
      if (range >= BIG_DETAIL_BELOW) {
        // far out: the map drawn once, scaled
        drawCarried(g, baked, (view.x0 - x0) * BAKE, (view.z0 - z0) * BAKE, range * BAKE, range * BAKE, size, size);
      } else {
        // close in: draw what is in view from the shapes themselves, every house sharp
        const inView = (pts: number[]) => {
          for (let i = 0; i < pts.length; i += 2) {
            if (pts[i] > view.x0 - 50 && pts[i] < view.x1 + 50 && pts[i + 1] > view.z0 - 50 && pts[i + 1] < view.z1 + 50) return true;
          }
          return false;
        };
        const trace = (pts: number[], close: boolean) => {
          g.beginPath();
          for (let i = 0; i < pts.length; i += 2) {
            const [px, py] = at(pts[i], pts[i + 1]);
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          if (close) g.closePath();
        };
        g.fillStyle = "#3f5a35";
        g.fillRect(0, 0, size, size);
        // the sea and the coast under the shapes (seaMap.ts)
        const seaUnder = seaGrid();
        if (seaUnder) drawCarried(g, seaUnder, (view.x0 - x0) / seaCell, (view.z0 - z0) / seaCell, range / seaCell, range / seaCell, size, size);
        g.fillStyle = "#3d6a8a";
        for (const w of base.water) if (inView(w.points)) (trace(w.points, true), g.fill());
        g.fillStyle = "#3f5a35"; // (islands: land again)
        for (const w of base.water) if (inView(w.points)) for (const h of w.holes ?? []) (trace(h, true), g.fill());
        g.lineCap = "round";
        g.lineJoin = "round";
        for (const r of localRoads(base.roads, centre.x, centre.z, range / 2 + 50)) {
          if (!inView(r.points)) continue;
          const small = ["footway", "path", "steps", "track", "bridleway", "cycleway"].includes(r.kind);
          g.strokeStyle = small ? "#b9ad8a" : "#d9d6cf";
          g.lineWidth = Math.max(small ? 1.5 : 3, r.width * scale);
          trace(r.points, false);
          g.stroke();
        }
        for (const l of lines) {
          g.save();
          g.strokeStyle = l.colour;
          g.lineWidth = l.width * Math.max(1, scale);
          g.setLineDash(l.dash.map((d) => d * Math.max(1, scale)));
          trace(l.points, false);
          g.stroke();
          g.restore();
        }
        g.fillStyle = "#9a948a";
        g.strokeStyle = "#5e5a52";
        g.lineWidth = 1;
        for (const h of [...localBuildings(base.buildings, centre.x, centre.z, range / 2 + 50), ...af.hangars]) {
          if (!inView(h.points)) continue;
          trace(h.points, true);
          g.fill();
          g.stroke();
        }
      }
      const k = Math.max(1, size / 500);
      // labels never overprint one another: each takes its space, and one that would land on another is left off
      const taken: [number, number, number, number][] = [];
      const texts: (() => void)[] = []; // drawn last, over the symbols
      const room = (x0: number, y0: number, x1: number, y1: number) => {
        if (taken.some(([a, b, c, d]) => x0 < c && x1 > a && y0 < d && y1 > b)) return false;
        taken.push([x0, y0, x1, y1]);
        return true;
      };
      {
        const at = toMap(player.x, player.z, centre, range, size); // your arrow's spot is kept clear
        room(at.px - 14 * k, at.py - 14 * k, at.px + 14 * k, at.py + 14 * k);
      }
      // the towns and villages first, biggest first, so they win any argument over space
      // (then the land's own names, and the farms closest in: placeRank, placeReach, placeStyle)
      for (const p of [...places].sort((a, b) => placeRank(a.kind) - placeRank(b.kind))) {
        const rank = placeRank(p.kind);
        const big = rank < 2;
        if (range > placeReach(rank)) continue;
        const { px, py } = toMap(p.x, p.z, centre, range, size);
        if (px < -60 || py < -20 || px > size + 60 || py > size + 20) continue;
        const style = placeStyle(p.kind);
        const label = style.mark + p.name;
        g.font = (p.kind === "town" || p.kind === "city") ? `bold ${Math.round(16 * k)}px Georgia, serif` : big ? `bold ${Math.round(13 * k)}px Georgia, serif` : `${style.italic ? "italic " : ""}${Math.round(rank === 4 ? 10 * k : 11 * k)}px Georgia, serif`;
        const w = g.measureText(label).width;
        const h = ((p.kind === "town" || p.kind === "city") ? 16 : big ? 13 : 11) * k;
        // over its spot, else (a town, a village, the airfield) under it, clear of your arrow (standing on the place)
        if (px - w / 2 < 2 || px + w / 2 > size - 2) continue; // (a name that would run off the edge, left off)
        const at = (big ? [py, py + h + 6 * k, py + h + 18 * k] : [py]).find((y) => y - h > 2 && y < size - 2 && room(px - w / 2, y - h, px + w / 2, y + 3));
        if (at === undefined) continue;
        const font = g.font;
        texts.push(() => {
          g.font = font;
          g.textAlign = "center";
          g.lineWidth = 4;
          g.strokeStyle = "rgba(0,0,0,.8)";
          g.fillStyle = style.colour;
          g.strokeText(label, px, at);
          g.fillText(label, px, at);
          g.textAlign = "left";
        });
      }
      // the roads' numbers and names (roadLabels.ts), after the places: where they'd land on a place's name, left off
      {
        const nameFont = `italic ${Math.round(11 * k)}px Georgia, serif`;
        const shieldFont = `bold ${Math.round(10 * k)}px ui-monospace, Menlo, monospace`;
        g.font = nameFont;
        for (const l of labelRoads(base.roads, { centre, range, size }, lang(), (s) => g.measureText(s).width)) {
          g.font = l.shield ? shieldFont : nameFont;
          const w = g.measureText(l.text).width + (l.shield ? 8 * k : 0);
          const h = (l.shield ? 14 : 12) * k;
          // the box it takes, turned with it
          const c = Math.abs(Math.cos(l.angle)), s = Math.abs(Math.sin(l.angle));
          const bw = (w * c + h * s) / 2, bh = (w * s + h * c) / 2;
          if (l.px - bw < 2 || l.py - bh < 2 || l.px + bw > size - 2 || l.py + bh > size - 2) continue;
          if (!room(l.px - bw, l.py - bh, l.px + bw, l.py + bh)) continue;
          const font = g.font;
          texts.push(() => {
            g.save();
            g.font = font;
            g.translate(l.px, l.py);
            g.rotate(l.angle);
            g.textAlign = "center";
            g.textBaseline = "middle";
            if (l.shield) {
              g.fillStyle = l.shield === "green" ? "#1f6b3a" : "#f4f4f0";
              g.strokeStyle = l.shield === "green" ? "#f4f4f0" : "#222";
              g.lineWidth = 1.5;
              g.fillRect(-w / 2, -h / 2, w, h);
              g.strokeRect(-w / 2, -h / 2, w, h);
              g.fillStyle = l.shield === "green" ? "#ffd84a" : "#111";
              g.fillText(l.text, 0, 1);
            } else {
              g.lineWidth = 3;
              g.strokeStyle = "rgba(0,0,0,.75)";
              g.fillStyle = "#fffbe6";
              g.strokeText(l.text, 0, 0);
              g.fillText(l.text, 0, 0);
            }
            g.restore();
          });
        }
      }
      if (waypoint) {
        drawRoute(g, route, (x, z) => toMap(x, z, centre, range, size), 4 * k);
        const at = toMap(waypoint.x, waypoint.z, centre, range, size);
        drawWaypoint(g, at.px, at.py, k);
      }
      g.font = `bold ${Math.round(11 * k)}px ui-monospace, Menlo, monospace`;
      for (const m of markers) {
        // zoomed right out, small things would bury the towns: keep only the big symbols, without names
        const far = range > 3000;
        if (far && m.size < 3.5 && m.shape !== "plane") continue;
        const { px, py } = toMap(m.x, m.z, centre, range, size);
        if (px < -10 || py < -10 || px > size + 10 || py > size + 10) continue;
        drawSymbol(g, m.shape ?? "dot", m.colour, px, py, m.size * k);
        const label = m.label ? t(m.label) : "";
        if (label && !far && room(px + 8 * k, py - 8 * k, px + 8 * k + g.measureText(label).width, py + 5 * k)) {
          const font = g.font;
          texts.push(() => {
            g.font = font;
            g.fillStyle = "#fff";
            g.strokeStyle = "rgba(0,0,0,.85)";
            g.lineWidth = 3;
            g.strokeText(label, px + 8 * k, py + 4 * k);
            g.fillText(label, px + 8 * k, py + 4 * k);
          });
        }
      }
      for (const t of texts) t(); // the names, over everything else
      g.font = `bold ${Math.round(11 * k)}px ui-monospace, Menlo, monospace`;
      {
        // you, wherever you are on it (just off the edge: an arrow pinned to the edge, pointing your way)
        const at = toMap(player.x, player.z, centre, range, size);
        you(g, Math.min(size - 12, Math.max(12, at.px)), Math.min(size - 12, Math.max(12, at.py)), heading, 1.4 * k);
      }
      // a scale bar of a round length
      const metres = scaleLength(range);
      const bar = metres * scale;
      g.fillStyle = "#fff";
      g.fillRect(16, size - 22, bar, 4);
      g.fillText(metres >= 1000 ? `${metres / 1000} km` : `${metres} m`, 16, size - 30);

      if (panned) {
        // a crosshair in the middle: where a controller's X takes you
        g.strokeStyle = "rgba(255,255,255,.85)";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(size / 2 - 10, size / 2);
        g.lineTo(size / 2 + 10, size / 2);
        g.moveTo(size / 2, size / 2 - 10);
        g.lineTo(size / 2, size / 2 + 10);
        g.stroke();
      }
      // the licence asks for credit where its data is shown as a map
      g.font = `${Math.round(9 * k)}px ui-monospace, Menlo, monospace`;
      g.fillText("© OpenStreetMap contributors", 16, 18 * k); // up in the corner, clear of the scale bar
      if (!document.body.classList.contains("touch")) g.fillText(t("drag to move · scroll to zoom · double-click to go there · right-click: waypoint"), 16, 32 * k); // (on touch the key says it, and Map sits there)
      g.fillText("N ↑", size - 46, 26);
    },
  };
}

/** You: an arrow pointing the way you face. */
function you(c: CanvasRenderingContext2D, x: number, y: number, heading: number, scale: number) {
  c.save();
  c.translate(x, y);
  c.rotate(-heading);
  c.scale(scale, scale);
  c.fillStyle = "#ffffff";
  c.strokeStyle = "#000000";
  c.beginPath();
  c.moveTo(0, -8);
  c.lineTo(5.5, 6);
  c.lineTo(0, 3);
  c.lineTo(-5.5, 6);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}
