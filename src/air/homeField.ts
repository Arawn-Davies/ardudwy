import type { Airfield } from "../world/world";

/** How far from the region's named airfield its runways, aprons and hangars lie. */
export const HOME_REACH = 4000;

const near = (pts: number[], at: { x: number; z: number }) => {
  for (let i = 0; i + 1 < pts.length; i += 2) if (Math.hypot(pts[i] - at.x, pts[i + 1] - at.z) <= HOME_REACH) return true;
  return false;
};

/**
 * The region's own airfield, of all those mapped (Gogledd Cymru's Llanbedr, not RAF Valley or Mona on Ynys Mon):
 * the runways, taxiways, aprons and hangars within HOME_REACH of its named place (`at`, the region's airfield.at).
 * The others are still drawn; this is the one flown from and parked at. With nothing near `at`, all of them.
 */
export function homeField(field: Airfield, at: { x: number; z: number }): Airfield {
  const runways = field.runways.filter((r) => near(r.points, at));
  if (!runways.length) return field;
  return {
    runways,
    taxiways: field.taxiways.filter((t) => near(t.points, at)),
    aprons: field.aprons.filter((a) => near(a, at)),
    hangars: field.hangars.filter((h) => near(h, at)),
  };
}
