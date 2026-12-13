/**
 * The two kinds of car: a small city hatchback (Micra-sized: modest power, light, short) and a compact
 * SUV (CR-V-sized: more power, bigger all round). `power` multiplies the engine (top speed rises with
 * its cube root: about 84 and 98 mph); `scale` is the body's width, height and length against the
 * hatchback's.
 */
export type CarKind = "hatchback" | "suv";

export const CAR_KINDS: Record<CarKind, { name: string; power: number; scale: [number, number, number] }> = {
  hatchback: { name: "hatchback", power: 0.8, scale: [1, 1, 1] },
  suv: { name: "SUV", power: 1.3, scale: [1.2, 1.2, 1.42] },
};

/** A kind for a new car: a little under half are SUVs. */
export const carKindFor = (r: number): CarKind => (r < 0.45 ? "suv" : "hatchback");
