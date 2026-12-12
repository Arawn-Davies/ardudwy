/** What is kept between visits, in the browser's local storage. */
export type SaveState = {
  version: 1;
  mode: "fly" | "walk" | "drive";
  camera: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  walker: { x: number; y: number; z: number };
  car?: { x: number; z: number; heading: number; speed: number };
  health: number;
  wanted: number;
  /** 1-based weapon number. */
  weapon: number;
};

export const SAVE_KEY = "ardudwy.save";

export function serialiseSave(s: SaveState): string {
  return JSON.stringify(s);
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const point = (v: unknown, keys: string[]) =>
  typeof v === "object" && v !== null && keys.every((k) => finite((v as Record<string, unknown>)[k]));

/** A saved game, or undefined for anything missing, old or damaged. */
export function parseSave(text: string | null): SaveState | undefined {
  if (!text) return undefined;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof o !== "object" || o === null || o.version !== 1) return undefined;
  if (o.mode !== "fly" && o.mode !== "walk" && o.mode !== "drive") return undefined;
  if (!point(o.camera, ["x", "y", "z"]) || !point(o.walker, ["x", "y", "z"])) return undefined;
  if (![o.yaw, o.pitch, o.health, o.wanted, o.weapon].every(finite)) return undefined;
  if (o.car !== undefined && !point(o.car, ["x", "z", "heading", "speed"])) return undefined;
  const s: SaveState = {
    version: 1,
    mode: o.mode,
    camera: o.camera as SaveState["camera"],
    yaw: o.yaw as number,
    pitch: o.pitch as number,
    walker: o.walker as SaveState["walker"],
    health: Math.min(100, Math.max(1, o.health as number)),
    wanted: Math.min(5, Math.max(0, Math.round(o.wanted as number))),
    weapon: o.weapon as number,
  };
  if (o.car !== undefined) s.car = o.car as SaveState["car"];
  return s;
}
