import { type Origin, bngToWorld } from "../world/coords";

export type StartView = { x: number; z: number; y: number; yaw: number; pitch: number };

const MAX_PITCH = Math.PI / 2 - 0.01;

/**
 * Where the camera starts, from the page's query string:
 * `?e=258480&n=331046&h=140&heading=90&pitch=-30` — British National Grid
 * easting and northing, height in metres, compass heading and pitch in
 * degrees. Anything missing or unusable keeps the fallback's value.
 */
export function parseStartView(search: string, origin: Origin, fallback: StartView): StartView {
  const params = new URLSearchParams(search);
  const num = (key: string): number | undefined => {
    const raw = params.get(key);
    if (raw === null || raw.trim() === "") return undefined;
    const v = Number(raw);
    return Number.isFinite(v) ? v : undefined;
  };
  const view = { ...fallback };
  const e = num("e");
  const n = num("n");
  if (e !== undefined) view.x = bngToWorld(e, origin.n, origin).x;
  if (n !== undefined) view.z = bngToWorld(origin.e, n, origin).z;
  const h = num("h");
  if (h !== undefined) view.y = h;
  const heading = num("heading");
  if (heading !== undefined) view.yaw = -(heading * Math.PI) / 180;
  const pitch = num("pitch");
  if (pitch !== undefined) {
    view.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, (pitch * Math.PI) / 180));
  }
  return view;
}
