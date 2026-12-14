import type { Lang } from "./lang";

/**
 * What the splash says while the world loads, a line at a time (as The Sims' loading screens do): the
 * business of a day round here. Shared by the web game's splash and the native ports'.
 */
export const LOADING_LINES: string[] = [
  "Nipping to the shop…",
  "Grabbing some baccy…",
  "Falling down Llech…",
  "Filling up in Porthmadog (Harlech's fuel is daylight robbery)…",
  "Getting fuel from Tesco…",
  "Waiting for the 38 to Barmouth…",
  "Parking at the castle (badly)…",
  "Arguing about the parking on the high street…",
  "Counting sheep on the Rhinogydd…",
  "Shaking sand out of everything after Harlech beach…",
  "Waiting at the level crossing in Llanbedr…",
  "Reversing up Ffordd Isa for a tractor…",
  "Queuing for chips…",
  "Checking the tide times…",
  "Telling the tourists it's pronounced 'Harlech', not 'Har-letch'…",
  "Putting the kettle on…",
  "Waiting for the rail replacement bus…",
  "Getting a pint in before last orders…",
];

export const LOADING_LINES_CY: string[] = [
  "Picio i'r siop…",
  "Nôl baco…",
  "Disgyn i lawr Llech…",
  "Llenwi'r tanc ym Mhorthmadog (mae petrol Harlech yn lladrad noeth)…",
  "Nôl petrol o Tesco…",
  "Disgwyl am y 38 i'r Bermo…",
  "Parcio wrth y castell (yn wael)…",
  "Ffraeo am y parcio ar y stryd fawr…",
  "Cyfri defaid ar y Rhinogydd…",
  "Ysgwyd tywod allan o bopeth ar ôl traeth Harlech…",
  "Disgwyl wrth y groesfan yn Llanbedr…",
  "Bacio i fyny Ffordd Isa am dractor…",
  "Ciwio am sglodion…",
  "Gwirio amser y llanw…",
  "Dweud wrth yr ymwelwyr sut i ddweud 'Harlech'…",
  "Rhoi'r tegell ymlaen…",
  "Disgwyl am y bws yn lle'r trên…",
  "Cael peint cyn yr archeb olaf…",
];

/** Seconds each line stays up. */
export const LOADING_LINE_SECONDS = 1.8;

/** The line to show `seconds` into the load, in `lang`: in turn, from a starting point that changes each time. */
export function loadingLine(seconds: number, start: number, lang: Lang = "en"): string {
  const lines = lang === "cy" ? LOADING_LINES_CY : LOADING_LINES;
  return lines[(start + Math.floor(seconds / LOADING_LINE_SECONDS)) % lines.length];
}
