/**
 * A north-up map in the corner of the screen, centred on you, toggled with M.
 * The streets, buildings and water are drawn once onto a large canvas; each
 * frame the part round you is copied and the markers drawn on top.
 */

export type MapMarker = { x: number; z: number; colour: string; size: number; shape?: "dot" | "square" | "diamond" };

/** Where world point (x, z) falls on a `size`-pixel map `range` metres across, centred on `centre`. */
export function toMap(x: number, z: number, centre: { x: number; z: number }, range: number, size: number) {
  const scale = size / range;
  return { px: size / 2 + (x - centre.x) * scale, py: size / 2 + (z - centre.z) * scale };
}

const SIZE = 220; // pixels
const RANGE = 400; // metres across
const BAKE = 1; // pixels per metre on the baked map

export function createMinimap(base: {
  extent: { x0: number; z0: number; x1: number; z1: number };
  roads: { kind: string; width: number; points: number[] }[];
  buildings: { points: number[] }[];
  water: { points: number[] }[];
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
        c.fillStyle = m.colour;
        c.beginPath();
        if (m.shape === "square") c.rect(px - m.size, py - m.size, m.size * 2, m.size * 2);
        else if (m.shape === "diamond") {
          c.moveTo(px, py - m.size * 1.4);
          c.lineTo(px + m.size, py);
          c.lineTo(px, py + m.size * 1.4);
          c.lineTo(px - m.size, py);
        } else c.arc(px, py, m.size, 0, Math.PI * 2);
        c.fill();
      }
      // you: an arrow pointing the way you face
      c.translate(SIZE / 2, SIZE / 2);
      c.rotate(-heading);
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
      // N at the top
      c.fillStyle = "#fff";
      c.font = "bold 12px ui-monospace, Menlo, monospace";
      c.fillText("N", SIZE / 2 - 4, 14);
    },
  };
}
