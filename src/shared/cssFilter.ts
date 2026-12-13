/**
 * A CSS filter (as the web game puts on its canvas for what you've taken) as one colour matrix and a blur,
 * for the native ports to apply to the frame: rgb' = M · rgb + offset, then blurred by `blur` pixels. The
 * functions compose in order, with the matrices the Filter Effects spec gives each.
 */
export type ColourFilter = { matrix: number[]; offset: number[]; blur: number };

type M3 = number[]; // 3x3, row by row
const mul = (a: M3, b: M3): M3 => {
  const r = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return r;
};
const scale = (s: number): M3 => [s, 0, 0, 0, s, 0, 0, 0, s];

function saturate(s: number): M3 {
  return [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s,
  ];
}
function hueRotate(deg: number): M3 {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
}
function sepia(a: number): M3 {
  const k = 1 - a;
  return [
    0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k,
    0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k,
    0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k,
  ];
}
function grayscale(a: number): M3 {
  const k = 1 - a;
  return [
    0.2126 + 0.7874 * k, 0.7152 - 0.7152 * k, 0.0722 - 0.0722 * k,
    0.2126 - 0.2126 * k, 0.7152 + 0.2848 * k, 0.0722 - 0.0722 * k,
    0.2126 - 0.2126 * k, 0.7152 - 0.7152 * k, 0.0722 + 0.9278 * k,
  ];
}

export function cssFilter(filter: string): ColourFilter {
  let m: M3 = scale(1);
  let off = [0, 0, 0];
  let blur = 0;
  // each step: rgb' = S · rgb + t, applied after what came before
  const apply = (s: M3, t = [0, 0, 0]) => {
    m = mul(s, m);
    off = [0, 1, 2].map((i) => s[i * 3] * off[0] + s[i * 3 + 1] * off[1] + s[i * 3 + 2] * off[2] + t[i]);
  };
  for (const [, fn, arg] of filter.matchAll(/([a-z-]+)\(([^)]*)\)/g)) {
    const v = parseFloat(arg);
    if (fn === "saturate") apply(saturate(v));
    else if (fn === "brightness") apply(scale(v));
    else if (fn === "contrast") apply(scale(v), [0.5 - 0.5 * v, 0.5 - 0.5 * v, 0.5 - 0.5 * v]);
    else if (fn === "sepia") apply(sepia(v));
    else if (fn === "grayscale") apply(grayscale(v));
    else if (fn === "hue-rotate") apply(hueRotate(v));
    else if (fn === "blur") blur = Math.max(blur, v);
  }
  return { matrix: m, offset: off, blur };
}
