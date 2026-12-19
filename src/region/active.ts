import { gogleddCymru } from "../../regions/gogledd-cymru";
import type { Region } from "./api";

/** The region being played: one per run (a page or a native session), the default unless set at start. */
let active: Region = gogleddCymru;

export const region = (): Region => active;
export const setRegion = (r: Region): void => {
  active = r;
};
