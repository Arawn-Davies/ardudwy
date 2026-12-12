export function tileOf(x: number, z: number, tileSize: number): { tx: number; tz: number } {
  return { tx: Math.floor(x / tileSize), tz: Math.floor(z / tileSize) };
}

/** World position of a tile's north-west corner (sample 0, 0). */
export function tileOrigin(tx: number, tz: number, tileSize: number): { x: number; z: number } {
  return { x: tx * tileSize, z: tz * tileSize };
}

export function tileKey(tx: number, tz: number): string {
  return `${tx}_${tz}`;
}
