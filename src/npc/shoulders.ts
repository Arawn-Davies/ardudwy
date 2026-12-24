import * as T from "three";

/**
 * Bare shoulders: the body from the ribs to the neck as one smooth shape, and what's cut out of cloth to go over it (a
 * bodice up to a neckline, straps), each lying on that shape. The front is -Z; heights are above the hip joints.
 */
export type Row = [height: number, width: number, depth: number, back: number];

/** Metres over the skin that cloth lies. */
const CLOTH = 0.004;
const TOP = 0.645;

export type Shape = {
  /** Half its width at a height. */
  width: (y: number) => number;
  /** Where on it: `round` from the middle of the front (0) by its right side to the back (pi), `out` off the skin. */
  point: (round: number, y: number, out?: number) => T.Vector3;
};

/** The body through `rows` (from the lowest up), smoothly; `push` is what the chest adds in front. */
export function shapeOf(rows: Row[], push: (x: number, y: number, z: number) => number): Shape {
  const at = (y: number): Row => {
    const over = rows.findIndex((r) => r[0] >= y), k = over < 0 ? rows.length - 2 : Math.max(0, over - 1);
    const [a, b, c, d] = [rows[Math.max(0, k - 1)], rows[k], rows[k + 1], rows[Math.min(rows.length - 1, k + 2)]];
    const span = c[0] - b[0], u = T.MathUtils.clamp((y - b[0]) / span, 0, 1);
    // (a curve through them, each slope from its neighbours: the rows aren't evenly apart)
    const through = (i: 1 | 2 | 3) => {
      const from = ((c[i] - a[i]) / Math.max(1e-6, c[0] - a[0])) * span, to = ((d[i] - b[i]) / Math.max(1e-6, d[0] - b[0])) * span;
      const u2 = u * u, u3 = u2 * u;
      return b[i] * (2 * u3 - 3 * u2 + 1) + from * (u3 - 2 * u2 + u) + c[i] * (3 * u2 - 2 * u3) + to * (u3 - u2);
    };
    return [y, through(1), through(2), through(3)];
  };
  const skin = (round: number, y: number) => {
    const [, w, d, back] = at(y), x = Math.sin(round) * w, z = back - Math.cos(round) * d;
    return new T.Vector3(x, y, z - push(x, y, z));
  };
  return {
    width: (y) => at(y)[1],
    point(round, y, out = 0) {
      const p = skin(round, y);
      if (!out) return p;
      const along = skin(round + 0.01, y).sub(skin(round - 0.01, y)), up = skin(round, y + 0.002).sub(skin(round, y - 0.002));
      return p.addScaledVector(up.cross(along).normalize(), out);
    },
  };
}

function sheet(rows: T.Vector3[][], closed: boolean): T.BufferGeometry {
  const n = rows[0].length, index: number[] = [];
  for (let j = 1; j < rows.length; j++)
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const l = j * n + i, r = j * n + ((i + 1) % n);
      index.push(l - n, l, r, l - n, r, r - n);
    }
  const g = new T.BufferGeometry().setFromPoints(rows.flat());
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export const COLUMNS = 52;
const UP = 20;

/** The skin itself, from `from` up into the neck. */
export function skinOver(shape: Shape, from: number): T.BufferGeometry {
  const rows: T.Vector3[][] = [];
  for (let k = 0; k <= UP; k++) rows.push(Array.from({ length: COLUMNS }, (_, i) => shape.point((i * 2 * Math.PI) / COLUMNS, from + ((TOP - from) * k) / UP)));
  return sheet(rows, true);
}

/** Cloth round the body from `from` up to a neckline (its height all the way round), its edge turned in to the skin: the
 * rows of `COLUMNS` points that carry on a loft of the same. */
export function bodice(shape: Shape, from: number, neckline: (round: number) => number): T.Vector3[][] {
  const rows: T.Vector3[][] = [];
  const round = (i: number) => (i * 2 * Math.PI) / COLUMNS;
  for (let k = 1; k <= 10; k++) rows.push(Array.from({ length: COLUMNS }, (_, i) => shape.point(round(i), T.MathUtils.lerp(from, neckline(round(i)), k / 10), CLOTH)));
  rows.push(Array.from({ length: COLUMNS }, (_, i) => shape.point(round(i), neckline(round(i)) + 0.001, -0.003)));
  return rows;
}

/** Where the shoulder is highest, `x` off the middle. */
function ridgeAt(shape: Shape, x: number): number {
  let y = TOP;
  while (y > 0.4 && shape.width(y) < x) y -= 0.001;
  return y;
}

/** From the front at height `front`, over the shoulder `x` off the middle, to the back at height `back`: a line of points `out` off the body. */
export function overShoulder(shape: Shape, x: number, front: number, back: number, out: number): [number, number, number][] {
  const ridge = ridgeAt(shape, Math.abs(x)), line: [number, number, number][] = [];
  for (let k = 0; k <= 16; k++) {
    const behind = k > 8, u = behind ? (16 - k) / 8 : k / 8, foot = behind ? back : front;
    const y = foot + (ridge - foot) * (1 - (1 - u) ** 2), a = Math.asin(Math.min(1, Math.abs(x) / shape.width(y)));
    const p = shape.point(behind ? Math.PI - a : a, y, out);
    line.push([Math.sign(x) * p.x, p.y, p.z]);
  }
  return line;
}

/** A shirt's collar: it stands round the neck, folds over and lies on the shoulders, open in front with a point each side. */
export function collar(shape: Shape): T.BufferGeometry {
  const GAP = 0.17, N = 44, rows: T.Vector3[][] = Array.from({ length: 7 }, () => []);
  for (let i = 0; i <= N; i++) {
    const a = T.MathUtils.lerp(GAP, 2 * Math.PI - GAP, i / N), front = Math.exp(-(((Math.min(a, 2 * Math.PI - a) - GAP) / 0.42) ** 2));
    const top = 0.647 - 0.02 * (0.5 + 0.5 * Math.cos(a)), edge = 0.6 - 0.034 * front;
    const stand = (r: number, y: number) => new T.Vector3(Math.sin(a) * r, y, -0.003 - Math.cos(a) * r * 0.97);
    const fold = stand(0.0755, top), leaf = shape.point(a, edge, 0.009);
    rows[0].push(shape.point(a, edge, 0.002));
    rows[1].push(leaf);
    rows[2].push(leaf.clone().lerp(fold, 0.5).add(new T.Vector3(0, 0.004, 0)));
    rows[3].push(fold);
    rows[4].push(stand(0.0725, top + 0.003));
    rows[5].push(stand(0.0695, top));
    rows[6].push(stand(0.067, 0.612));
  }
  return sheet(rows, false);
}

/** A flat piece on the front, from `x0` to `x1` off the middle (each along its height) and `y0` up to `y1`, `out` off the body, its edges turned in. */
export function panel(shape: Shape, x0: (y: number) => number, x1: (y: number) => number, y0: number, y1: number, out: number): T.BufferGeometry {
  const UPS = Math.max(4, Math.ceil((y1 - y0) / 0.014)), ACROSS = 8, rows: T.Vector3[][] = [];
  for (let j = -1; j <= UPS + 1; j++) {
    const y = y0 + (y1 - y0) * T.MathUtils.clamp(j / UPS, 0, 1), row: T.Vector3[] = [];
    for (let i = -1; i <= ACROSS + 1; i++) {
      const x = T.MathUtils.lerp(x0(y), x1(y), T.MathUtils.clamp(i / ACROSS, 0, 1)), edge = i < 0 || i > ACROSS || j < 0 || j > UPS;
      row.push(shape.point(Math.asin(T.MathUtils.clamp(x / shape.width(y), -1, 1)), y, edge ? 0 : out));
    }
    rows.push(row);
  }
  return sheet(rows, false);
}

/** A strap from the neckline in front, over the shoulder, to the one behind: from `inner` to `outer` metres off the middle. */
export function strap(shape: Shape, side: number, inner: number, outer: number, neckline: (round: number) => number): T.BufferGeometry {
  const ACROSS = Math.max(2, Math.round((outer - inner) / 0.008)), ALONG = 18;
  /** From the front (0) over the top (1) to the back (2), `x` off the middle. */
  const path = (x: number, along: number, out: number) => {
    const ridge = ridgeAt(shape, x);
    const behind = along > 1, u = behind ? 2 - along : along;
    let from = 0.5;
    for (let k = 0; k < 3; k++) {
      const a = Math.asin(Math.min(1, x / shape.width(from)));
      from = neckline(behind ? Math.PI - a : a) - 0.008;
    }
    const y = from + (ridge - from) * (1 - (1 - u) ** 2), a = Math.asin(Math.min(1, x / shape.width(y)));
    const p = shape.point(behind ? Math.PI - a : a, y, out);
    p.x *= side;
    return p;
  };
  const rows: T.Vector3[][] = [];
  for (let j = 0; j <= 2 * ALONG; j++) {
    const along = j / ALONG, row = [path(inner, along, -0.001)];
    for (let i = 0; i <= ACROSS; i++) row.push(path(T.MathUtils.lerp(inner, outer, i / ACROSS), along, 0.003));
    row.push(path(outer, along, -0.001));
    rows.push(side < 0 ? row.reverse() : row);
  }
  return sheet(rows, false);
}

/** A chain round the neck, lying on what's under it, down to `low` in the middle of the front: its points, from there round. */
export function round(shape: Shape, low: number, over: (y: number) => number): [number, number, number][] {
  const half: T.Vector3[] = [], NAPE = 0.617, from = 1.25;
  for (let k = 0; k <= 10; k++) {
    const u = k / 10, y = T.MathUtils.lerp(low, NAPE, u), x = Math.sin(from) * shape.width(NAPE) * u;
    half.push(shape.point(Math.asin(Math.min(1, x / shape.width(y))), y, over(y)));
  }
  for (let k = 1; k <= 5; k++) half.push(shape.point(T.MathUtils.lerp(from, Math.PI, k / 5), NAPE + 0.006 * Math.sin((k / 5) * Math.PI), over(NAPE)));
  const all = half.map((p) => [p.x, p.y, p.z] as [number, number, number]);
  return [...all, ...all.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z] as [number, number, number])];
}

/**
 * Shade two pieces of skin as one where they meet: each point's normal eased towards the other's nearest, half and half
 * where they touch and none at `reach` from it. `apart` is where `b`'s middle is from `a`'s; only the first `count` of a.
 */
export function soften(a: T.BufferGeometry, b: T.BufferGeometry, apart: T.Vector3, reach: number, count = a.attributes.position.count) {
  const pa = a.attributes.position, pb = b.attributes.position, na = a.attributes.normal, nb = b.attributes.normal;
  // (each point's nearest among the other's, which are sorted into cells `reach` across: a few looked at, not all)
  const cell = (x: number, y: number, z: number) => (Math.floor(x / reach) + 512) * 1048576 + (Math.floor(y / reach) + 512) * 1024 + Math.floor(z / reach) + 512;
  const near = (p: T.BufferAttribute | T.InterleavedBufferAttribute, n: number, q: T.BufferAttribute | T.InterleavedBufferAttribute, m: number, off: number) => {
    const cells = new Map<number, number[]>(), out: { i: number; k: number; d: number }[] = [];
    for (let k = 0; k < m; k++) {
      const c = cell(q.getX(k), q.getY(k), q.getZ(k)), had = cells.get(c);
      if (had) had.push(k);
      else cells.set(c, [k]);
    }
    for (let i = 0; i < n; i++) {
      let d = reach * reach, best = -1;
      const x = p.getX(i) - off * apart.x, y = p.getY(i) - off * apart.y, z = p.getZ(i) - off * apart.z;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++)
        for (const k of cells.get(cell(x + dx * reach, y + dy * reach, z + dz * reach)) ?? []) {
          const e = (q.getX(k) - x) ** 2 + (q.getY(k) - y) ** 2 + (q.getZ(k) - z) ** 2;
          if (e < d) { d = e; best = k; }
        }
      if (best >= 0) out.push({ i, k: best, d: Math.sqrt(d) });
    }
    return out;
  };
  const v = new T.Vector3(), w = new T.Vector3();
  const eased = (n: typeof na, m: typeof na, pairs: ReturnType<typeof near>) => pairs.map(({ i, k, d }) => {
    v.fromBufferAttribute(n, i).lerp(w.fromBufferAttribute(m, k), 0.5 * (1 - T.MathUtils.smoothstep(d, 0, reach))).normalize();
    return [i, v.x, v.y, v.z] as const;
  });
  const forA = eased(na, nb, near(pa, count, pb, pb.count, 1)), forB = eased(nb, na, near(pb, pb.count, pa, count, -1));
  for (const [i, x, y, z] of forA) na.setXYZ(i, x, y, z);
  for (const [i, x, y, z] of forB) nb.setXYZ(i, x, y, z);
}
