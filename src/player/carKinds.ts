/**
 * The two kinds of car: a small city hatchback (a Micra's size, 3.8 x 1.67 x 1.5 m: modest power, light, short)
 * and a compact SUV (a CR-V's, 4.6 x 1.85 x 1.68 m: more power, bigger all round). `power` multiplies the engine (top speed rises with
 * its cube root: about 84 and 98 mph); `scale` is the body's width, height and length against the
 * hatchback's.
 */
export type CarKind = "hatchback" | "suv";

export const CAR_KINDS: Record<CarKind, { name: string; power: number; scale: [number, number, number] }> = {
  hatchback: { name: "hatchback", power: 0.8, scale: [1, 1, 1] },
  suv: { name: "SUV", power: 1.3, scale: [1.11, 1.12, 1.21] },
};

/** A kind for a new car: a little under half are SUVs. */
export const carKindFor = (r: number): CarKind => (r < 0.45 ? "suv" : "hatchback");
