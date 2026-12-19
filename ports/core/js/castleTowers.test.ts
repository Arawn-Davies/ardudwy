/** Harlech's drawn towers (src/world/castleDrawing.ts) against the survey's own castle, where it's been fetched
 * (public/regions isn't kept in git). */
import { existsSync, readFileSync } from "fs";
import { describe, expect, test } from "vitest";
import { refine } from "../../../src/world/castlePlan";
import { harlechTowers as HARLECH_TOWERS } from "../../../regions/gogledd-cymru/content/structures";

// (the survey's own castle, where it's been fetched: public/regions isn't kept in git)
const SURVEY = "public/regions/gogledd-cymru/structures/castle.bin";
describe.skipIf(!existsSync(SURVEY))("Harlech's towers on the survey", () => {
  test("each drum's wall stands on the survey's masonry over most of its ring", () => {
    const b = readFileSync(SURVEY);
    const cols = 71, rows = 82;
    const heights = new Float32Array(cols * rows);
    for (let k = 0; k < heights.length; k++) {
      const raw = b.readUInt16LE(k * 2);
      heights[k] = raw === 0 ? NaN : raw * 0.02 - 100;
    }
    const g = refine({ x: -37, z: -37, cols, rows, cell: 1, heights });
    for (const t of HARLECH_TOWERS) {
      let n = 0, solid = 0;
      for (let j = 0; j < g.rows; j++)
        for (let i = 0; i < g.cols; i++) {
          const x = g.x + (i + 0.5) * g.cell, z = g.z + (j + 0.5) * g.cell;
          const d = Math.hypot(x - t.x, z - t.z);
          if (d > t.radius - 0.25 || d < t.radius - 1.5) continue;
          n++;
          if (!Number.isNaN(g.heights[j * g.cols + i])) solid++;
        }
      expect(solid / n, t.name).toBeGreaterThan(0.8);
    }
  });
});
