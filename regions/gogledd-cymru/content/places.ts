import type { Pub } from "../../../src/items/pubs";

/**
 * Pubs and bars, where OpenStreetMap has a pub or bar in Harlech (amenity=pub/bar, plus the restaurant-bar on
 * Ffordd Newydd), by the OSM id of the building they occupy; the names are made up.
 */
export const pubs: Pub[] = [
  { building: 967247967, name: "Yr Hebog" }, // at the crossroads
  { building: 1530802130, name: "Tafarn y Graig" }, // down at the bottom of the hill
  { building: 967401077, name: "Y Llong Lwyd" },
  { building: 967351694, name: "Bar y Seren" },
];

/** Harlech's beach car park (OpenStreetMap way 71230319, the public pay car park at the end of the road by the
 * dunes): where a lost car is brought. World metres. */
export const carPound = { x: -647.3, z: -479.3, heading: Math.PI / 2 };

/** The long boundaries along the lane up to the reservoir: mapped as walls, but barbed-wire fences on the ground
 * (OSM ways, by id). */
export const barbedWire = [
  "360086821", "969279641", "969280874", "969298783", "969298786",
  "969298789", "969298792", "969298795", "969325804", "969580168",
];

/** Llanbedr airfield, about 5 km south of the castle, runway roughly 350 degrees; its circuit over Harlech and
 * out over the bay (the sea's to the west), round to the south. World metres. */
export const airfield = {
  name: "Llanbedr Airfield",
  at: { x: -980, z: 5340, heading: 0.17 },
  circuit: {
    over: { x: [-600, 400] as [number, number], z: [-400, 600] as [number, number] },
    out: { x: [-4000, -2000] as [number, number], z: [-3000, 1000] as [number, number] },
    roundX: [-2500, -1500] as [number, number],
  },
};

/** Places to be put down at besides the towns, stations and pubs: Harlech's castle. */
export const spots = [{ name: "Castell Harlech", x: 0, z: 30 }];

export const about = "An open world set in and around Harlech, Gwynedd.";

/** The private reservoir above Harlech (you hold the key to its gate): its water (OSM way 331141224), the gate
 * where the access track meets its boundary wall, and that wall's line either side (OSM way 969279611). */
export const reservoir = {
  water: 331141224,
  gate: { x: 372.9, z: 182.2 },
  gatewayHalf: 1.9,
  wall: [370.6, 182.7, 375.1, 181.7] as [number, number, number, number],
};
