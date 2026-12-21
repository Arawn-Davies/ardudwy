import { region } from "../region/active";

/**
 * Pubs and bars: the region's (each the OpenStreetMap id of the building it's in, and its name), none if it has
 * none.
 */

export type Pub = { building: number; name: string };

export const PUBS: Pub[] = region().pubs ?? [];

export type Drink = { id: string; name: string; price: number; units: number };

export const DRINKS: Drink[] = [
  { id: "bitter", name: "Pint of bitter", price: 4.2, units: 2.3 },
  { id: "lager", name: "Pint of lager", price: 4.8, units: 2.8 },
  { id: "cider", name: "Pint of cider", price: 4.6, units: 2.6 },
  { id: "stout", name: "Pint of stout", price: 5.0, units: 2.4 },
  { id: "red", name: "Glass of red wine", price: 5.5, units: 2.3 },
  { id: "white", name: "Glass of white wine", price: 5.5, units: 2.1 },
  { id: "whisky", name: "Whisky", price: 4.0, units: 1 },
  { id: "gin", name: "Gin and tonic", price: 6.0, units: 1 },
  { id: "vodka", name: "Vodka and coke", price: 5.0, units: 1 },
  { id: "tequila", name: "Shot of tequila", price: 3.5, units: 1 },
];

/** Units of alcohol in you. */
export type Drunk = { units: number };
export const newDrunk = (): Drunk => ({ units: 0 });

const UNIT_SECONDS = 120; // a unit an hour, and a game hour is 120 real seconds

export function buyDrink(wallet: { cash: number }, drunk: Drunk, d: Drink): "bought" | "short" {
  if (wallet.cash < d.price) return "short";
  wallet.cash = Math.round((wallet.cash - d.price) * 100) / 100;
  drunk.units += d.units;
  return "bought";
}

export function stepDrunk(d: Drunk, dt: number): void {
  d.units = Math.max(0, d.units - dt / UNIT_SECONDS);
}

/** How much the world sways, 0 sober to 1 legless. */
export function drunkWobble(d: Drunk): number {
  return Math.min(1, Math.max(0, (d.units - 2) / 12));
}

export const GLASS_CHANCE = 0.44;

/** What happens this visit: on 44% of them the barman drops a glass `dropAt` seconds in. */
export function planVisit(rand: () => number): { dropAt?: number } {
  if (rand() >= GLASS_CHANCE) return {};
  return { dropAt: 4 + rand() * 26 };
}
