/**
 * God mode: a switchboard in the pause menu for bending the game's rules.
 * Nothing here applies until `on` is set. Kept in the browser between visits.
 */

export type GodWeather = "any" | "clear" | "cloudy" | "rain" | "fog" | "snow" | "thunderstorm";

export type GodState = {
  /** The master switch: none of the rest applies while it's off. */
  on: boolean;
  superJump: boolean;
  moonGravity: boolean;
  /** Health never falls. */
  infiniteHealth: boolean;
  /** Sanity never falls. */
  infiniteSanity: boolean;
  /** The magazine never runs down. */
  infiniteMoney: boolean;
  infiniteAmmo: boolean;
  /** No wait between shots or swings. */
  rapidFire: boolean;
  /** The wanted level held at this many stars, or -1 to leave it to the game. */
  wantedLock: number;
  /** Vehicles are indestructible: cars and bikes take no damage, aircraft bump down, stop at walls and float. */
  noCarDamage: boolean;
  /** The nitrous tank never runs down, in anything you drive or fly. */
  infiniteNitrous: boolean;
  infiniteFuel: boolean;
  /** Game time runs at this many times its usual pace; 0 stops the clock. */
  timeScale: number;
  /** Walking and running speed, times. */
  walkPace: number;
  /** The free camera's flying speed (fly mode), times. */
  flySpeed: number;
  /** Every vehicle's engine power, times (top speed rises with it): cars, bikes, motorbikes and aircraft. */
  carPower: number;
  /** Traffic on the roads, times the usual for the hour. */
  traffic: number;
  /** Weather held fixed, or "any" to let it change. */
  weather: GodWeather;
};

export const GOD_DEFAULTS: GodState = {
  on: false,
  superJump: false,
  moonGravity: false,
  infiniteHealth: true, // (God Mode on means nothing kills you, unless you turn this off)
  infiniteSanity: false,
  infiniteMoney: false,
  infiniteAmmo: false,
  rapidFire: false,
  wantedLock: -1,
  noCarDamage: false,
  infiniteNitrous: false,
  infiniteFuel: false,
  timeScale: 1,
  walkPace: 1,
  flySpeed: 1,
  carPower: 1,
  traffic: 1,
  weather: "any",
};

export const LIMITS = {
  timeScale: [0, 60],
  walkPace: [0.25, 8],
  flySpeed: [0.25, 20],
  carPower: [0.25, 8],
  traffic: [0, 3],
  wantedLock: [-1, 5],
} as const;

export const WEATHERS: GodWeather[] = ["any", "clear", "cloudy", "rain", "fog", "snow", "thunderstorm"];

/** Where God Mode's switches are kept. */
export const GOD_KEY = "ardudwy-god";

export function parseGod(text: string | null): GodState {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text ?? "") as Record<string, unknown>;
    if (!o || typeof o !== "object") return { ...GOD_DEFAULTS };
  } catch {
    return { ...GOD_DEFAULTS };
  }
  const flag = (k: keyof GodState) => (typeof o[k] === "boolean" ? (o[k] as boolean) : (GOD_DEFAULTS[k] as boolean));
  const num = (k: keyof typeof LIMITS) => {
    const v = o[k];
    if (typeof v !== "number" || !Number.isFinite(v)) return GOD_DEFAULTS[k] as number;
    return Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v));
  };
  return {
    on: flag("on"),
    superJump: flag("superJump"),
    moonGravity: flag("moonGravity"),
    infiniteHealth: flag("infiniteHealth"),
    infiniteSanity: flag("infiniteSanity"),
    infiniteMoney: flag("infiniteMoney"),
    infiniteAmmo: flag("infiniteAmmo"),
    rapidFire: flag("rapidFire"),
    wantedLock: Math.round(num("wantedLock")),
    noCarDamage: flag("noCarDamage"),
    infiniteNitrous: flag("infiniteNitrous"),
    infiniteFuel: flag("infiniteFuel"),
    timeScale: num("timeScale"),
    walkPace: num("walkPace"),
    flySpeed: num("flySpeed"),
    carPower: num("carPower"),
    traffic: num("traffic"),
    weather: WEATHERS.includes(o.weather as GodWeather) ? (o.weather as GodWeather) : "any",
  };
}

/** Infinite nitrous: the tank of what you're driving or flying kept full (God Mode on, and the switch). */
export function keepNitrous(god: GodState, v: { nitrous?: number } | undefined): void {
  if (v && god.on && god.infiniteNitrous) v.nitrous = 1;
}

/** Indestructible vehicles: the car's damage undone; called before the wreck and fire checks read it. */
export function keepIntact(god: GodState, v: { damage: number } | undefined): void {
  if (v && god.on && god.noCarDamage) v.damage = 0;
}
