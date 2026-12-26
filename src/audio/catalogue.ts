/**
 * Every sound effect: how many takes of it there are, whether it loops, how loud it is and how far it carries.
 * All of them are made in code (render.ts), so there are no recordings to license.
 */
export type Sound = {
  takes: number;
  loop?: true;
  /** How loud it is close to, 0 to 1. */
  gain: number;
  /** Metres within which it's at its loudest, and past which it isn't heard. */
  near: number;
  far: number;
};
const loop = (gain: number, near = 1, far = 100): Sound => ({ takes: 1, loop: true, gain, near, far });
const shot = (takes: number, gain: number, near = 2, far = 60): Sound => ({ takes, gain, near, far });

export const SOUNDS = {
  // engines, each at the revs it was made at (engine.ts bends them to the revs wanted)
  "engine-idle": loop(0.3, 3, 60),
  "engine-mid": loop(0.36, 4, 160),
  "engine-high": loop(0.36, 4, 220),
  moto: loop(0.4, 4, 240),
  diesel: loop(0.4, 5, 200),
  prop: loop(0.5, 12, 1400),
  jet: loop(0.55, 25, 3000),
  rotor: loop(0.6, 15, 1800),
  // the road, the air and the water going by
  traffic: loop(0.4, 4, 160),
  tyres: loop(0.3, 3, 80),
  gravel: loop(0.35, 3, 60),
  skid: loop(0.4, 4, 160),
  rush: loop(0.4),
  wash: loop(0.35, 3, 80),
  nitro: loop(0.45, 4, 160),
  train: loop(0.6, 8, 450),
  // the weather and the place
  wind: loop(0.4),
  rain: loop(0.4),
  "rain-roof": loop(0.4),
  sea: loop(0.36),
  fire: loop(0.5, 4, 70),
  babble: loop(0.28, 4, 30),
  siren: loop(0.4, 40, 900),
  // you
  "step-road": shot(4, 0.22),
  "step-grass": shot(4, 0.16),
  "step-sand": shot(4, 0.17),
  "step-boards": shot(4, 0.26),
  "step-water": shot(4, 0.26),
  land: shot(2, 0.45),
  splash: shot(2, 0.6, 3, 90),
  swim: shot(3, 0.4),
  chute: shot(1, 0.6),
  heartbeat: shot(1, 0.5),
  hurt: shot(3, 0.4),
  // fighting
  swing: shot(3, 0.28),
  punch: shot(3, 0.5),
  pistol: shot(2, 0.75, 6, 900),
  shotgun: shot(2, 0.9, 8, 1100),
  smg: shot(3, 0.6, 6, 900),
  rifle: shot(2, 0.95, 10, 1600),
  airgun: shot(1, 0.6, 3, 60),
  click: shot(1, 0.6),
  reload: shot(1, 0.6),
  boom: shot(2, 1, 20, 2500),
  // vehicles knocked about, and doors
  crash: shot(3, 0.85, 6, 300),
  bump: shot(3, 0.5, 4, 80),
  "car-door": shot(2, 0.45, 3, 50),
  ignition: shot(1, 0.4, 3, 40),
  horn: shot(1, 0.5, 8, 350),
  door: shot(2, 0.4, 3, 40),
  // the pub
  smash: shot(3, 0.55, 4, 40),
  cheer: shot(3, 0.5, 5, 60),
  // the sky, and what lives under it
  thunder: shot(3, 0.95, 600, 9000),
  bird: shot(6, 0.2, 8, 90),
  gull: shot(3, 0.24, 15, 220),
  owl: shot(2, 0.22, 15, 260),
  sheep: shot(4, 0.3, 6, 130),
  // the screen
  tick: shot(1, 0.3),
  choose: shot(1, 0.3),
  back: shot(1, 0.28),
  cash: shot(1, 0.3),
  star: shot(1, 0.35),
  wasted: shot(1, 0.6),
  timber: shot(3, 0.86, 6, 155),
} satisfies Record<string, Sound>;

export type SoundName = keyof typeof SOUNDS;
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];

/** Every take of every sound, in the order both games number them. */
export const TAKES: { name: SoundName; take: number }[] = SOUND_NAMES.flatMap((name) => Array.from({ length: SOUNDS[name].takes }, (_, take) => ({ name, take })));
const FIRST = new Map(SOUND_NAMES.map((name) => [name, TAKES.findIndex((t) => t.name === name)]));
/** The number of a take. */
export const takeNumber = (name: SoundName, take = 0): number => FIRST.get(name)! + take;

/** Seconds the longer ones last, at the most; the rest are over inside LASTS. */
const LONG: Partial<Record<SoundName, number>> = { cheer: 3.6, boom: 3.5, thunder: 6.3, wasted: 3.7, crash: 1.6, rifle: 1.9, shotgun: 1.4, owl: 2.8, bird: 2.2, gull: 2.1, splash: 1.4 };
const LASTS = 1.3;
export const lasts = (name: SoundName): number => LONG[name] ?? LASTS;
