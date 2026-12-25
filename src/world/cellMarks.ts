/** Squares to a block's side: 256 m of half-metre squares. */
const SIDE = 512;

/** Half-metre squares of the ground marked (the pavements laid): a bit each, in 256 m blocks made as they're
 * needed. A Set of them stops at 16.7 million, fewer than a county's pavements. */
export class CellMarks {
  private blocks = new Map<string, Uint32Array>();

  private at(x: number, z: number): { key: string; bit: number } {
    const i = Math.round(x * 2), j = Math.round(z * 2);
    const bi = Math.floor(i / SIDE), bj = Math.floor(j / SIDE);
    return { key: `${bi}_${bj}`, bit: (j - bj * SIDE) * SIDE + (i - bi * SIDE) };
  }

  add(x: number, z: number): void {
    const { key, bit } = this.at(x, z);
    let block = this.blocks.get(key);
    if (!block) this.blocks.set(key, (block = new Uint32Array((SIDE * SIDE) / 32)));
    block[bit >> 5] |= 1 << (bit & 31);
  }

  has(x: number, z: number): boolean {
    const { key, bit } = this.at(x, z);
    const block = this.blocks.get(key);
    return !!block && (block[bit >> 5] & (1 << (bit & 31))) !== 0;
  }

  clear(): void {
    this.blocks.clear();
  }
}
