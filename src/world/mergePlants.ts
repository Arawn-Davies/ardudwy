import { type Job, finish } from "../shared/slices";

/**
 * The held sectors' plants (each sector's in the map's order, `idx` their places in it) merged into the map's own
 * order: a merge of the sorted lists, not a sort of every plant (a county's hundreds of thousands, each an array
 * of its own, made and sorted every time a sector came: most of a second). A plant in two sectors comes once.
 */
export const mergePlants = (parts: { plants: Float32Array; idx: Uint32Array }[]): Float32Array => finish(mergePlantsJob(parts));

/** mergePlants a few thousand at a time (slices.ts). */
export function* mergePlantsJob(parts: { plants: Float32Array; idx: Uint32Array }[]): Job<Float32Array> {
  const at = parts.map(() => 0);
  let total = 0;
  for (const p of parts) total += p.idx.length;
  const out = new Float32Array(total * 3);
  let j = 0;
  let last = -1;
  for (let done = 1; ; done++) {
    if (done % 5000 === 0) yield;
    // the part whose next plant comes first in the map (a few parts: looked through each time)
    let best = -1;
    for (let k = 0; k < parts.length; k++)
      if (at[k] < parts[k].idx.length && (best < 0 || parts[k].idx[at[k]] < parts[best].idx[at[best]])) best = k;
    if (best < 0) break;
    const i = at[best]++;
    const n = parts[best].idx[i];
    if (n === last) continue;
    last = n;
    out.set(parts[best].plants.subarray(i * 3, i * 3 + 3), j * 3);
    j++;
  }
  return j === total ? out : out.slice(0, j * 3);
}
