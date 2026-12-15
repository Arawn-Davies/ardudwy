/**
 * What the trains and the buses cost, the web game's and the ports' alike: a ticket to ride to the next stop,
 * or (aboard) to skip the ride and be there now.
 */
/** A train ticket, pounds (ridden without one if you're broke). */
export const TRAIN_FARE = 20;
/** The bus fare, pounds (or free if you're broke). */
export const BUS_FARE = 20;
/** Aboard a train or a bus: to skip the ride and be at the next stop now, pounds. */
export const SKIP_FARE = 100;

/** Pay `amount` from `wallet` if there's enough: whether it was paid. */
export function pay(wallet: { cash: number }, amount: number): boolean {
  if (wallet.cash < amount) return false;
  wallet.cash = Math.round((wallet.cash - amount) * 100) / 100;
  return true;
}
