/**
 * A region: one map's content and behaviour, given to the engine, which names no place itself
 * (docs/superpowers/specs/2026-12-19-regions-phase1-toolkit-design.md). A region pack (regions/<id>/index.ts)
 * exports one. Every part past the first few is optional: the engine does without what a region lacks.
 */

/** The version of this API a pack is written against. */
export const REGION_API = 1;

export type View = { x: number; z: number; y: number; yaw: number; pitch: number };

export type Region = {
  api: typeof REGION_API;
  /** Lower-case letters, digits and dashes: its pack's folder, and its world's under public/regions/. */
  id: string;
  names: { en: string; cy?: string };
  /** The languages it's played in, the first its own. */
  languages: string[];
  /** Where its world is served from, relative to the game's page. */
  worldPath: string;
  /** Metres above the datum: the sea's surface. */
  seaLevel: number;
  /** The datum bridges' decks are measured from (the sea's level at the coast's mean). */
  bridgeDatum: number;
  /** Where a new game's camera starts. */
  start: View;
};
