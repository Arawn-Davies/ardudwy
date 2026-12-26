import type { GodState } from "./god";

export type Tank = { fuel?: number; unlimitedFuel?: boolean; pedal?: boolean; kind?: string; speed: number; grounded?: boolean };
export const motorised = (v: Tank) => !v.pedal && v.kind !== "rowing";
export function fuelRules(v: Tank | undefined, god: GodState) {
  if (v) v.unlimitedFuel = god.on && god.infiniteFuel;
}

/** Tanks are fractions, with old saves starting full. Only an engine under load burns fuel. */
export function powered(v: Tank, load: number, dt: number, minutes: number) {
  if (v.unlimitedFuel || !motorised(v)) return true;
  const remaining = v.fuel ?? 1;
  if (remaining <= 0) return false;
  if (load > 0 && dt > 0) v.fuel = Math.max(0, remaining - (Math.min(1, load) * dt) / (minutes * 60));
  return true;
}

export function fuelText(v?: Tank) {
  if (!v || !motorised(v)) return "";
  if (v.unlimitedFuel) return " · Fuel ∞";
  const pct = Math.ceil((v.fuel ?? 1) * 100);
  return " · Fuel " + pct + "%" + (pct <= 10 ? " · Stop and /refuel" : "");
}

export function refuel(v: Tank | undefined, wallet: { cash: number }, god: GodState) {
  if (!v || !motorised(v)) return "! Enter a motor vehicle first.";
  if (Math.abs(v.speed) > 0.3 || v.grounded === false) return "! Stop before refuelling.";
  if (god.on && god.infiniteFuel) return "Unlimited fuel is on.";
  const remaining = v.fuel ?? 1;
  if (remaining >= 1) return "Tank already full.";
  const free = god.on && god.infiniteMoney;
  const price = v.kind === "jetpack" ? 25 : v.grounded !== undefined ? 200 : 70;
  const due = Math.ceil((1 - remaining) * price * 100);
  const paid = free ? due : Math.min(due, Math.floor(wallet.cash * 100 + 0.00001));
  if (paid <= 0) return "! Not enough cash for fuel.";
  v.fuel = paid === due ? 1 : remaining + paid / (100 * price);
  if (!free) wallet.cash = Math.round(wallet.cash * 100 - paid) / 100;
  return "Refuelled" + (free ? "" : " for £" + (paid / 100).toFixed(2)) + fuelText(v);
}
