import type { BoatKind } from "./boat";
import data from "./moorings.json";

/** Where the boats are moored (moorings.json): on drawn water by the real slipways and moorings. */
export type Mooring = { kind: BoatKind; where: string; x: number; z: number; heading: number };
export const moorings: Mooring[] = (data as { moorings: Mooring[] }).moorings;
