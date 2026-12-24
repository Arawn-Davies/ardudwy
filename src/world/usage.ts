import type { Building } from "./buildings";

/**
 * What a building is used for: most of the map's are only "yes", and what they are is in their name (a health
 * centre, a Co-op, a village hall). It decides the rooms inside, who's there and what you're told as you go in.
 */
export type Use =
  | "home" | "shop" | "cafe" | "pub" | "chapel" | "mosque" | "clinic" | "office" | "school" | "library"
  | "hall" | "workshop" | "hotel" | "station" | "store";

const KINDS: [RegExp, Use][] = [
  [/^(pub|bar|nightclub)$/, "pub"],
  [/^(hotel|hostel|guest_house|dormitory)$/, "hotel"],
  [/^(house|detached|semidetached_house|terrace|apartments|flats|bungalow|farm|cottage|cabin|chalet|static_caravan|mobile_home|park_home|houseboat|residential)$/, "home"],
  [/^(retail|shop|supermarket|kiosk)$/, "shop"],
  [/^(restaurant|cafe|fast_food)$/, "cafe"],
  [/^(church|chapel|cathedral|monastery)$/, "chapel"],
  [/^mosque$/, "mosque"],
  [/^(hospital|clinic|doctors)$/, "clinic"],
  [/^(school|college|university|kindergarten)$/, "school"],
  [/^library$/, "library"],
  [/^(hall|pavilion|community_centre|sports_centre|sports_hall|grandstand|student_union)$/, "hall"],
  [/^(industrial|warehouse|manufacture|factory|hangar|fire_station)$/, "workshop"],
  [/^train_station$/, "station"],
  [/^(office|government|civic|public|commercial|service)$/, "office"],
  [/^(garages?|shed|hut|barn|farm_auxiliary|agricultural|stable|cowshed|sty|outbuilding|greenhouse|conservatory|ruins|bunker|storage_tank|tank|silo|toilets|carport|roof|construction|collapsed|shelter|boathouse)$/, "store"],
];

// (in this order: "Church Farm" is a farm, "The Old Post Office Tearoom" a café, "Oadby Methodist Church Hall" a hall)
const NAMES: [RegExp, Use][] = [
  [/\bschool ?house$/, "home"],
  [/\b(public house|inn|arms|tavern|tafarn|brewery tap|taproom|sports bar|wine bar)\b/, "pub"],
  [/\b(hotel|guest ?house|hostel|gwesty|travelodge|premier inn|b ?& ?b)\b/, "hotel"],
  [/\b(day nursery|nursery school|pre-?school|playgroup|school|ysgol|academy|college|coleg|university|lecture theatre|faculty|kindergarten|sixth form)\b(?!.*\b(house|cottages?)$)/, "school"],
  [/\b(health|medical|surgery|surgeries|clinic|clinig|dental|dentists?|doctors?|hospital|ysbyty|meddygfa|iechyd|physio\w*|veterinary|vets?|opticians?|hospice)\b/, "clinic"],
  [/\b(library|llyfrgell)\b/, "library"],
  [/\b(masjid|mosque|islamic|jamia)\b/, "mosque"],
  [/\b(railway station|train station|bus station|gorsaf)\b/, "station"],
  [/\b(caf[eé]|caffi|coffee|costa|starbucks|tea ?rooms?|tearoom|restaurant|bistro|pizza|pizzeria|grill|kebab|takeaway|chippy|fish (&|and) chips?|chips|mcdonald'?s?|kfc|burger king|subway|greggs|tandoori|balti|canteen|cafeteria)\b/, "cafe"],
  [/\b(village hall|church hall|parish hall|community|neuadd|canolfan|memorial hall|scouts?|guides?|social club|youth|sports?|leisure|cricket|football|rugby|bowls|tennis|golf|gym|theatre|theatr|cinema|pavilion|town hall|institute|army cadets?|legion)\b/, "hall"],
  [/\b(farm|cottages?|villas?|bungalow|fferm|bwthyn|care home|nursing home|residential home|almshouses|halls? of residence)$/, "home"],
  [/\b(church|chapel|capel|eglwys|cathedral|saints?|st\.? \w+'?s?$|methodist|baptist|catholic|gurdwara|mandir|temple|synagogue|kingdom hall|meeting house)\b/, "chapel"],
  [/\b(shop|siop|stores?|spar|co-?op(erative)?|tesco|aldi|lidl|asda|morrisons|sainsbury'?s?|iceland|waitrose|premier|londis|nisa|costcutter|b ?& ?m|boots|pharmacy|fferyllfa|chemist|post office|swyddfa'?r post|supermarket|express|hair\w*|barbers?|beauty|bakery|butchers?|florist|off licence|newsagents?|market|bank|halfords|argos|wickes|screwfix|food ?hall)\b/, "shop"],
  [/\b(garage|motors?|tyres?|mot|autos?|car|works|gwaith|workshops?|ltd|limited|engineering|depot|warehouse|unit|industrial|mill|foundry|fire station|recycling|plant|hangar|factory)\b/, "workshop"],
  [/\b(offices?|swyddfa|police|heddlu|council|cyngor|court house|magistrates|telephone exchange|centre|building|chambers|headquarters|hq|services|hub)\b/, "office"],
  [/\b(mineshaft|shaft|containers?|hide|hut|shed|barn|shelter|bunker|substation|sub-station|pump ?house|toilets?|tower|castle|ruins?)\b/, "store"],
];

/** Kinds that say little or nothing: the name, where there is one, says more. */
const VAGUE = new Set(["yes", "public", "civic", "commercial", "service", "building", "retail", "residential"]);
const BIG = 420; // square metres: nobody's house, past this

function footprint(points: number[]) {
  let s = 0;
  const n = points.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) s += points[j * 2] * points[i * 2 + 1] - points[i * 2] * points[j * 2 + 1];
  return Math.abs(s) / 2;
}

export function useOf(b: Pick<Building, "kind" | "name" | "points">): Use {
  const kind = b.kind ?? "yes";
  const named = b.name && VAGUE.has(kind) ? NAMES.find(([k]) => k.test(b.name!.toLowerCase()))?.[1] : undefined;
  if (named) return named;
  const known = KINDS.find(([k]) => k.test(kind))?.[1];
  if (known) return known;
  return footprint(b.points) > BIG ? "office" : "home";
}

const CALLED: Record<Use, string> = {
  home: "a house", shop: "a shop", cafe: "a café", pub: "a pub", chapel: "a chapel", mosque: "a mosque", clinic: "a surgery",
  office: "offices", school: "a school", library: "a library", hall: "a hall", workshop: "a workshop", hotel: "a hotel",
  station: "a station", store: "a store",
};
/** What a building is called as you go in: its name, or what it is. */
export function calledOf(b: Pick<Building, "kind" | "name" | "points">): string {
  if (b.name) return b.name;
  return !b.kind || VAGUE.has(b.kind) ? CALLED[useOf(b)] : b.kind.replace(/^semidetached_house$/, "semi-detached house").replace(/_/g, " ");
}

/** Who's there to talk to: someone at home, someone at work, or nobody. */
export function speakerIn(use: Use): "resident" | "worker" | undefined {
  return use === "home" ? "resident" : use === "store" ? undefined : "worker";
}

/** A shelter you wait under (a tram's, a bus's): a roof on posts, not a stone house with a front door. */
export const isWaitingShelter = (name: string | undefined) => !!name && /\b(tram|bus|coach|passenger|waiting|cycle|smoking|platform)\b.*\bshelters?\b/i.test(name);
