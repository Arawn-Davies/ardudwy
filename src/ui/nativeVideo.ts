/**
 * The native ports' renderer (docs/eryri.md): Classic, or ERYRI's scanned surfaces, chosen in the menu's Options and
 * kept as the other settings are. The host reads it (port.ts nativeVideo) and swaps its looks while the game runs:
 * nothing to reload, as the web game must.
 */
export type NativeEngine = "classic" | "eryri";
export type NativeVideo = {
  engine: NativeEngine;
  /** ERYRI's scans loaded at 1/textures their size: full, half or quarter (a quarter or a sixteenth the memory). */
  textures: 1 | 2 | 4;
  distance?: number;
  target?: 0 | 30 | 60;
};

export const DEFAULT_NATIVE_VIDEO: NativeVideo = { engine: "eryri", textures: 1 };
export const NATIVE_VIDEO_KEY = "ardudwy-native-video";

/** The settings as kept; anything not understood is the default, a field at a time. */
export function parseNativeVideo(saved: string | null): NativeVideo {
  let o: unknown;
  try {
    o = saved === null ? undefined : JSON.parse(saved);
  } catch {
    o = undefined;
  }
  const v = o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : {};
  return {
    engine: v.engine === "classic" || v.engine === "eryri" ? v.engine : DEFAULT_NATIVE_VIDEO.engine,
    ...(typeof v.distance === "number" && Number.isFinite(v.distance) ? { distance: Math.max(0.5, Math.min(1.5, v.distance)) } : {}),
    ...(v.target === 30 || v.target === 60 ? { target: v.target } : {}),
    textures: v.textures === 2 || v.textures === 4 ? v.textures : 1,
  };
}

/** ERYRI couldn't start (a scan that won't load, a shader the GL won't compile): back on Classic, and why, to say. */
export function nativeVideoFailed(v: NativeVideo, reason: string): { video: NativeVideo; note: string } {
  return { video: { ...v, engine: "classic" }, note: reason };
}
