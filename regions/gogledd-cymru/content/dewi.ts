import { SUBSTANCE_IDS, substance } from "../../../src/items/substances";
import type { Character } from "../../../src/region/api";

/** Bags he hands over when he's in a good mood. */
const GIFT = 2;

/**
 * Dewi: a big hairy man, twice anyone else's size, who runs the paths of the whole coast. Talk to him and it's even
 * odds: he gives you a couple of bags of something, or he goes for you. He's on the maps (a big footprint).
 */
export const dewi: Character = {
  name: "Dewi",
  scale: 2,
  speed: 4,
  anger: 25,
  // Harlech: the castle, and the beach (the car park at the end of Ffordd Glan Môr); E 258102 N 331243 and
  // E 257436 N 331731
  haunts: [
    { name: "Castell Harlech", x: 2, z: 7, r: 220 },
    { name: "Harlech beach", x: -664, z: -481, r: 260 },
  ],
  stay: 240,
  hairy: true,
  map: { colour: "#8a5228", key: "Dewi (even odds: a gift, or a beating)" },
  talk(rand) {
    if (rand() < 0.5) {
      const id = SUBSTANCE_IDS[Math.floor(rand() * SUBSTANCE_IDS.length) % SUBSTANCE_IDS.length];
      return { kind: "gift", id, count: GIFT, say: `Dewi grins through his beard and presses ${GIFT} bags of ${substance(id).name.toLowerCase()} into your hand.` };
    }
    return { kind: "attack", say: "Dewi doesn't like the look of you. He's coming for you." };
  },
};
