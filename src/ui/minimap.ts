/**
 * A north-up map in the corner of the screen, centred on you, toggled with N;
 * M opens a large map with a key to every symbol.
 * The streets, buildings and water are drawn once onto a large canvas; each
 * frame the part round you is copied and the markers drawn on top.
 */

export type Shape = "dot" | "square" | "diamond" | "pig" | "pint" | "weapon" | "plane";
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
const BIG_RANGE = 1800; // metres across the large map
const BAKE = 1; // pixels per metre on the baked map

export function createMinimap(base: {
  extent: { x0: number; z0: number; x1: number; z1: number };
  roads: { kind: string; width: number; points: number[] }[];
  buildings: { points: number[] }[];
  water: { points: number[] }[];
  key: KeyEntry[];
}) {
  const { x0, z0, x1, z1 } = base.extent;
  const baked = document.createElement("canvas");
  baked.width = Math.ceil((x1 - x0) * BAKE);
  baked.height = Math.ceil((z1 - z0) * BAKE);
  const b = baked.getContext("2d")!;
  b.fillStyle = "#3f5a35";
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
  b.fillStyle = "#3d6a8a";
  for (const w of base.water) {
    path(w.points, true);
    b.fill();
  }
  b.lineCap = "round";
  b.lineJoin = "round";
  for (const r of base.roads) {
    const small = ["footway", "path", "steps", "track", "bridleway", "cycleway"].includes(r.kind);
    b.strokeStyle = small ? "#b9ad8a" : "#d9d6cf";
    b.lineWidth = Math.max(small ? 1.5 : 4, r.width * BAKE);
    path(r.points, false);
    b.stroke();
  }
  b.fillStyle = "#8a857c";
  for (const h of base.buildings) {
    path(h.points, true);
    b.fill();
  }

  const el = document.createElement("canvas");
  el.width = SIZE;
  el.height = SIZE;
  el.style.cssText =
    "position:fixed;top:84px;right:8px;width:220px;height:220px;border-radius:50%;" +
    "border:2px solid rgba(255,255,255,.6);box-shadow:0 0 8px rgba(0,0,0,.5);pointer-events:none;";
  document.body.appendChild(el);
  const c = el.getContext("2d")!;
  let shown = true;

  // the large map, with its key alongside
  let big = false;
  const bigEl = document.createElement("div");
  bigEl.style.cssText =
    "position:fixed;inset:0;display:none;align-items:center;justify-content:center;gap:16px;" +
    "background:rgba(0,0,0,.6);z-index:20;pointer-events:none;font:13px ui-monospace,Menlo,monospace;color:#fff;";
  const bigCanvas = document.createElement("canvas");
  bigCanvas.style.cssText = "flex:none;border:2px solid rgba(255,255,255,.7);box-shadow:0 0 16px #000;";
  const keyEl = document.createElement("div");
  keyEl.style.cssText = "background:rgba(20,24,20,.92);padding:14px 16px;border-radius:6px;width:270px;flex:none;line-height:1.5;max-height:90vh;overflow:hidden;";
  const title = document.createElement("div");
  title.textContent = "Map key   (M to close)";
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
    label.textContent = entry.text;
    row.append(icon, label);
    keyEl.appendChild(row);
  }
  bigEl.append(bigCanvas, keyEl);
  document.body.appendChild(bigEl);

  return {
    toggle() {
      shown = !shown;
      el.style.display = shown ? "block" : "none";
    },
    visible: () => shown,
    draw(centre: { x: number; z: number }, heading: number, markers: MapMarker[]) {
      if (!shown) return;
      c.save();
      c.fillStyle = "#2f4a2a";
      c.fillRect(0, 0, SIZE, SIZE);
      const sx = (centre.x - RANGE / 2 - x0) * BAKE;
      const sy = (centre.z - RANGE / 2 - z0) * BAKE;
      c.drawImage(baked, sx, sy, RANGE * BAKE, RANGE * BAKE, 0, 0, SIZE, SIZE);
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
      b.save();
      b.strokeStyle = colour;
      b.lineWidth = width;
      b.setLineDash(dash);
      path(points, false);
      b.stroke();
      b.restore();
    },
    /** Open or close the large map. */
    toggleBig() {
      big = !big;
      bigEl.style.display = big ? "flex" : "none";
    },
    bigOpen: () => big,
    drawBig(centre: { x: number; z: number }, heading: number, markers: MapMarker[]) {
      if (!big) return;
      const size = Math.floor(Math.min(window.innerWidth - 340, window.innerHeight - 60, 1100));
      if (bigCanvas.width !== size) {
        bigCanvas.width = size;
        bigCanvas.height = size;
        bigCanvas.style.width = `${size}px`;
        bigCanvas.style.height = `${size}px`;
      }
      const g = bigCanvas.getContext("2d")!;
      g.fillStyle = "#2f4a2a";
      g.fillRect(0, 0, size, size);
      const sx = (centre.x - BIG_RANGE / 2 - x0) * BAKE;
      const sy = (centre.z - BIG_RANGE / 2 - z0) * BAKE;
      g.drawImage(baked, sx, sy, BIG_RANGE * BAKE, BIG_RANGE * BAKE, 0, 0, size, size);
      const k = Math.max(1, size / 500);
      g.font = `bold ${Math.round(11 * k)}px ui-monospace, Menlo, monospace`;
      for (const m of markers) {
        const { px, py } = toMap(m.x, m.z, centre, BIG_RANGE, size);
        if (px < -10 || py < -10 || px > size + 10 || py > size + 10) continue;
        drawSymbol(g, m.shape ?? "dot", m.colour, px, py, m.size * k);
        if (m.label) {
          g.fillStyle = "#fff";
          g.strokeStyle = "rgba(0,0,0,.85)";
          g.lineWidth = 3;
          g.strokeText(m.label, px + 8 * k, py + 4 * k);
          g.fillText(m.label, px + 8 * k, py + 4 * k);
        }
      }
      you(g, size / 2, size / 2, heading, 1.4 * k);
      // a scale bar: 250 m
      const bar = (250 / BIG_RANGE) * size;
      g.fillStyle = "#fff";
      g.fillRect(16, size - 22, bar, 4);
      g.fillText("250 m", 16, size - 30);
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
