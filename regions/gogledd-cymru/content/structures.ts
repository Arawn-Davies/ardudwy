import type { Tower } from "../../../src/world/castleDrawing";
import type { CastlePlan } from "../../../src/world/castlePlan";

/** Castell Harlech: its plan (wall-walks, openings, stairs) and its towers, as measured and drawn. */

const CLARK_PLAN = "G.T. Clark, Mediaeval Military Architecture in England vol. 2 (1884), Harlech Castle";

/** Harlech, as built. */
export const harlechPlan: CastlePlan = {
  // the curtains' wall-walks, 5-6 ft wide behind a 3 ft parapet (here from the inner face to the parapet)
  walks: [
    { name: "the south curtain's walk", source: `${CLARK_PLAN}: wall-walk 5-6 ft wide behind a 3 ft parapet`, from: { x: -20, z: 29.25 }, to: { x: 15, z: 29.25 }, width: 2.5, parapet: 1 },
    { name: "the east curtain's walk (south)", source: `${CLARK_PLAN}: wall-walk 5-6 ft wide behind a 3 ft parapet`, from: { x: 16.75, z: 15 }, to: { x: 16.75, z: 28 }, width: 1.5, parapet: 1 },
    { name: "the north curtain's walk", source: `${CLARK_PLAN}: wall-walk 5-6 ft wide behind a 3 ft parapet`, from: { x: -20, z: -22 }, to: { x: 15, z: -22 }, width: 2, parapet: 1 },
  ],
  openings: [
    // 54 ft by 8 ft through the gatehouse, between its two front towers and its two guard rooms, from the ward to
    // the bridge. Where: the mapped footpath through it (OSM way 967125981, along z 4.4 to 4.7) and the gap the
    // survey shows between the front towers (z 3 to 6). Its height isn't recorded: arched from 3 m to 4.5 m
    // (an estimate)
    // (its round-headed inner arch, in the porch on the ward side, about two thirds of the porch's 5 m: springing
    // at 2.5 m, crowned at 3.5 m, as photographed: Cadw's photograph of the gatehouse from the ward)
    { name: "the gate passage", source: `${CLARK_PLAN}: gate passage 54 x 8 ft; placed by OSM way 967125981 and the survey; arch from photographs of the gatehouse`, from: { x: -1, z: 4.5 }, to: { x: 31, z: 4.5 }, width: 2.44, springing: 2.5, crown: 3.5 },
    // the screens passage out through the west range and curtain to the outer ward (Cadw's plan: the screens
    // between the great hall and the buttery; the mapped path through it, OSM way 240116833, along z 6.2)
    { name: "the screens passage", source: "Cadw plan (facts only): the screens passage through the west range; placed by OSM way 240116833; size estimated", from: { x: -29, z: 6.2 }, to: { x: -17, z: 6.2 }, width: 1.8, springing: 2.2, crown: 3 },
    // the segmental-arched postern in the middle of the north curtain (no portcullis); its size estimated
    { name: "the north postern", source: `${CLARK_PLAN}: a segmental-arched postern mid north curtain; size estimated`, from: { x: 0.5, z: -18 }, to: { x: 0.5, z: -27 }, width: 1.5, springing: 2, crown: 2.7 },
  ],
  stairs: [
    // the stair up the gate porch's south side to its top, at the gatehouse's first-floor door (Clark: a door in the
    // south pier to a stair up to the first floor; photographed curving up the porch; mapped, OSM way 967125982:
    // south along x 5.1, round, and back north along x 7)
    {
      name: "the stair to the gatehouse's first floor",
      source: `${CLARK_PLAN}: a stair from the south pier up to the first floor; OSM way 967125982; Cadw's photograph of the gatehouse`,
      // (the survey shows it: up south along x 4-5, round before the stair turret at z 11 on a landing, back north
      // along x 6.5-8 to the porch's top at 63.5 m)
      width: 1.2,
      flights: [
        { from: { x: 4.5, z: 5.75 }, towards: "south", treads: 8 },
        { from: { x: 4.25, z: 9.75 }, towards: "east", treads: 5 },
        { from: { x: 7.25, z: 9.75 }, towards: "north", treads: 7 },
      ],
      arrives: { x: 6.75, z: 5.25 },
    },
    // up the inner face of the east curtain, then on up the south curtain's to its walk
    {
      name: "the stair to the south walk",
      source: `${CLARK_PLAN}: an open stair on corbels up the inner face of the east curtain, then the south curtain's, to the wall-walk`,
      // (1.5 m wide: the first flight against the east curtain's face, x 16; the second against the south
      // curtain's, z 28, its head at the walk; each turn's tread meeting the next)
      width: 1.5,
      flights: [
        { from: { x: 15.25, z: 15.25 }, towards: "south", treads: 24 },
        { from: { x: 14.25, z: 27.25 }, towards: "west", treads: 13 },
      ],
      arrives: { x: 8.25, z: 28.75 },
    },
  ],
};

const CLARK_TOWERS = "G.T. Clark, Mediaeval Military Architecture in England vol. 2 (1884): corner towers drums 34 ft (10.4 m) across";

/** Harlech's towers: the corner drums at Clark's 10.4 m across, each centred where its wall best covers the
 * survey's round corner (their 1343 names: docs/castle-reference.md); the gatehouse's front towers and its rear
 * ones (the stair turrets on Pennant's plan) at the survey's own size. */
export const harlechTowers: Tower[] = [
  { name: "the Chapel tower (north-west)", source: `${CLARK_TOWERS}; centred on the survey's round corner`, x: -24.6, z: -21.1, radius: 5.2 },
  { name: "the Prison tower (north-east)", source: `${CLARK_TOWERS}; centred on the survey's round corner`, x: 19.5, z: -24.9, radius: 5.2 },
  { name: "the Weathercock tower (south-west)", source: `${CLARK_TOWERS}; centred on the survey's round corner`, x: -24.8, z: 30, radius: 5.2 },
  { name: "the Garden tower (south-east)", source: `${CLARK_TOWERS}; centred on the survey's round corner`, x: 19.3, z: 33.4, radius: 5.2 },
  { name: "the gatehouse's north front tower", source: "the survey: its rounded front and hollow inside, north of the gate passage", x: 23.6, z: -2, radius: 4 },
  { name: "the gatehouse's south front tower", source: "the survey: its rounded front and hollow inside, south of the gate passage", x: 23.6, z: 10.6, radius: 4 },
  { name: "the gatehouse's north rear tower", source: "Pennant's plan (1781): the gatehouse's rear stair turrets; placed on the survey", x: 8.6, z: -7.7, radius: 3.5 },
  { name: "the gatehouse's south rear tower", source: "Pennant's plan (1781): the gatehouse's rear stair turrets; placed on the survey", x: 8.6, z: 14, radius: 3.5 },
];
