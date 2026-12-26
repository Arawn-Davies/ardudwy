import type { MenuModel } from "../ui/menuModel";

export const fabric = {
  Graphite: 0x343337, Clay: 0xa95644, Sage: 0x829078, Ice: 0xb2cada, Lilac: 0xab8bac,
  Slate: 0x465368, Charcoal: 0x262934, Navy: 0x223854, Denim: 0x486988, Ivory: 0xe6deca,
  Ochre: 0xc88a34, Rust: 0xa74832, Forest: 0x305542, Plum: 0x673d57, Teal: 0x226463,
  Sand: 0xbc9974, Red: 0xbb2734, Moss: 0x777958, White: 0xeeeeea, Black: 0x17191d,
  Cobalt: 0x2254cd, Aqua: 0x59e3ef, Lemon: 0xf9db45, Orchid: 0xa042eb, Espresso: 0x55362b,
  Coral: 0xf35e65, Lagoon: 0x19c5be, Flamingo: 0xed80ab, Mint: 0xa2e4cb, Linen: 0xf1e5d1,
};
export const tones = { Porcelain: 0xf5ceba, Fair: 0xedbb9c, Peach: 0xd99e7b, Olive: 0xc08e67,
  Tan: 0xb87850, Caramel: 0xa56745, Umber: 0x804931, Walnut: 0x603828, Espresso: 0x40261f };
export const hairDyes = { Brown: 0x462c21, Black: 0x1f1919, Chestnut: 0x743e28, Auburn: 0x974628,
  Blonde: 0xc49d62, Silver: 0xafa9a2, White: 0xdedbd2, Espresso: 0x301e18, Copper: 0xb65b33, Honey: 0xbf8850, Platinum: 0xe6d6b8 };
const colours = Object.keys(fabric) as (keyof typeof fabric)[];
export const choices = {
  sex: ["Male", "Female"], build: ["Regular", "Slim", "Athletic", "Broad", "Full"],
  skin: Object.keys(tones) as (keyof typeof tones)[], face: ["Oval", "Angular", "Round", "Long"],
  eyes: ["Brown", "Blue", "Green", "Grey"], hair: ["Swept", "Crop", "Bob", "Long", "Bun", "Ponytail", "Plait", "Curls", "Afro", "Centre part", "Fade", "Bald",
    "Beach waves", "Sleek centre part", "French bob", "Angled bob", "Butterfly layers", "Deep side part",
    "Textured pixie", "Quiff", "French crop", "Slick back", "Twin braids", "Low ponytail"],
  dye: Object.keys(hairDyes) as (keyof typeof hairDyes)[], beard: ["Clean shaven", "Stubble", "Beard", "Moustache"],
  top: ["Ribbed crop", "Baby tee", "Boxy tee", "Varsity jacket", "Moto jacket", "Field jacket", "T-shirt", "Polo", "Shirt", "Jumper", "Hoodie", "Raincoat", "Puffer", "Blazer", "Vest", "Track jacket", "Sports jersey", "Day dress", "Evening dress", "V-neck tee", "Long sleeve tee", "Striped tee", "Oversized tee", "Oxford shirt", "Short sleeve shirt", "Flannel shirt", "Henley", "Linen blazer", "Mini dress", "Bikini top", "Bandeau", "Cropped sweatshirt", "Surfer tee", "Skater dress", "Slip dress"],
  outerwear: ["Automatic", "None", "Raincoat", "Wool coat", "Puffer", "Leather jacket", "Denim jacket"],
  topColour: colours, legs: ["Bike shorts", "Denim shorts", "Parachute cargos", "Jeans", "Chinos", "Joggers", "Cargo trousers", "Shorts", "Leggings", "Suit trousers", "Track pants", "Running shorts", "A-line skirt", "Pleated skirt", "Pencil skirt", "Mini skirt", "Denim skirt", "Wrap skirt", "Midi skirt", "Skinny jeans", "Bootcut jeans", "Baggy jeans", "Wide trousers", "Cropped trousers", "Slim trousers", "Linen trousers", "Tennis skirt", "Beach shorts", "Bikini bottoms", "Skater skirt", "Box pleat skirt", "Sarong skirt", "Fluted skirt", "Circle skirt", "Board shorts", "Linen shorts"],
  legColour: colours, hosiery: ["Bare legs", "Sheer tights", "Black tights", "Coloured tights", "Knee socks"],
  shoes: ["Court trainers", "Trainers", "Boots", "Dress shoes", "High tops", "Running shoes", "Loafers", "Flats", "Heels", "Sandals", "Ankle boots", "Tall boots", "Court shoes", "Canvas shoes", "Brogues", "Platform shoes"], shoeColour: colours, shoeTrim: ["Original", ...colours],
  hat: ["None", "Beanie", "Baseball cap", "Brimmed hat"], glasses: ["None", "Spectacles", "Sunglasses"],
  accessory: ["None", "Chain", "Scarf", "Backpack", "Tie"], accent: colours,
} as const;
export type Appearance = { -readonly [K in keyof typeof choices]: typeof choices[K][number] };
export const defaults: Appearance = {
  sex: "Male", build: "Regular", skin: "Olive", face: "Oval", eyes: "Brown", hair: "Swept", dye: "Brown",
  beard: "Clean shaven", outerwear: "Automatic", top: "Boxy tee", topColour: "Ivory", legs: "Parachute cargos", legColour: "Graphite",
  hosiery: "Bare legs", shoes: "Court trainers", shoeColour: "White", shoeTrim: "Original", hat: "None", glasses: "None", accessory: "Chain", accent: "Black",
};
export function defaultLook(sex: Appearance["sex"]): Appearance {
  return sex === "Male" ? {...defaults} : {
    ...defaults, sex, face: "Round", hair: "Long", dye: "Chestnut",
    top: "Ribbed crop", topColour: "Ivory", legs: "Bike shorts", legColour: "Graphite",
    hosiery: "Bare legs", shoes: "Court trainers", shoeColour: "White", accent: "Sage",
  };
}
const labels: Record<keyof Appearance, string> = {
  sex: "Character", build: "Body type", skin: "Skin tone", face: "Face shape", eyes: "Eyes", hair: "Hairstyle",
  dye: "Hair colour", beard: "Facial hair", top: "Top", outerwear: "Outerwear", topColour: "Top colour", legs: "Bottoms",
  legColour: "Bottom colour", hosiery: "Hosiery", shoes: "Footwear", shoeColour: "Shoe colour", shoeTrim: "Shoe trim", hat: "Headwear",
  glasses: "Eyewear", accessory: "Accessory", accent: "Accent colour",
};
const keys = Object.keys(choices) as (keyof Appearance)[];
// Keep legacy values in the save schema. The editor only offers the current collection.
const retired = new Set(["Field jacket","Day dress","Evening dress","Blazer","Oxford shirt","Henley",
  "Suit trousers","A-line skirt","Pencil skirt","Midi skirt","Cropped trousers","Dress shoes",
  "Court shoes","Brogues","Flats","Tie"]);

export function appearanceFrom(input: unknown): Appearance {
  const a = defaultLook((input as Partial<Appearance> | null)?.sex === "Female" ? "Female" : "Male");
  if (input && typeof input === "object") for (const k of keys) {
    const v = (input as Record<string, unknown>)[k];
    if (typeof v === "string" && (choices[k] as readonly string[]).includes(v)) Object.assign(a, { [k]: v });
  }
  // Move the two original starter outfits to their replacements, preserving
  // the player's face, hair, body, accessories and other individual choices.
  if ((a.top === "Day dress" && a.legs === "A-line skirt" && a.topColour === "Plum" && a.shoes === "Flats") ||
      (a.top === "Field jacket" && a.topColour === "Forest" && a.legs === "Jeans" && a.shoes === "Boots")) {
    const {top,topColour,legs,legColour,hosiery,shoes,shoeColour,accent} = defaultLook(a.sex);
    Object.assign(a,{top,topColour,legs,legColour,hosiery,shoes,shoeColour,accent});
  }
  return a;
}

function look(top: Appearance["top"], topColour: Appearance["topColour"], legs: Appearance["legs"],
  legColour: Appearance["legColour"], shoes: Appearance["shoes"], shoeColour: Appearance["shoeColour"],
  accessory: Appearance["accessory"] = "None", hosiery: Appearance["hosiery"] = "Bare legs", accent: Appearance["accent"] = "White") {
  return {top, topColour, legs, legColour, shoes, shoeColour, accessory, hosiery, accent, hat: "None" as const};
}
export const outfits: Record<string, ReturnType<typeof look>> = {
  "Street sport": look("Ribbed crop","Ivory","Bike shorts","Graphite","Court trainers","White","Chain","Bare legs","Sage"),
  "Night ride": look("Moto jacket","Black","Skinny jeans","Graphite","Ankle boots","Black","Chain","Bare legs","Ivory"),
  "Boardwalk": look("Baby tee","Lilac","Denim shorts","Ice","Trainers","White","Chain","Bare legs","White"),
  "Bodycon mini dress": look("Mini dress","Coral","Mini skirt","Coral","Heels","Ivory","Chain","Bare legs","Ivory"),
  "Skate": look("Boxy tee","Ivory","Parachute cargos","Graphite","Court trainers","White","Chain","Bare legs","Black"),
  "Varsity": look("Varsity jacket","Forest","Baggy jeans","Denim","High tops","White","None","Bare legs","Ivory"),
  "After dark": look("Ribbed crop","Black","Mini skirt","Black","Tall boots","Black","Chain","Black tights","Charcoal"),
  "Studio": look("Baby tee","Sage","Leggings","Graphite","Running shoes","White"),
  "Off duty": look("Hoodie","Slate","Joggers","Charcoal","Court trainers","Ivory","None","Bare legs","Ice"),
  "Track day": look("Track jacket","Teal","Track pants","Navy","Running shoes","White"),
  "South Beach": look("Linen blazer","Linen","Linen trousers","Linen","Loafers","Sand","Chain","Bare legs","Lagoon"),
  "Ocean Drive": look("Linen blazer","Mint","Linen trousers","Mint","Court trainers","White","None","Bare legs","Flamingo"),
  "Courtside": look("Ribbed crop","White","Tennis skirt","White","Court trainers","White","None","Bare legs","Lagoon"),
  "Poolside": look("Bikini top","Lagoon","Bikini bottoms","Lagoon","Sandals","Ivory","None","Bare legs","White"),
  "Sunset": look("Bandeau","Coral","Sarong skirt","Flamingo","Sandals","Ivory","Chain","Bare legs","Ivory"),
  "Palm court": look("Skater dress","Mint","Skater skirt","Mint","Court trainers","White"),
  "Midnight": look("Slip dress","Black","Fluted skirt","Black","Heels","Black","Chain","Bare legs","Ivory"),
  "Beach break": look("Surfer tee","White","Board shorts","Lagoon","Sandals","Black","None","Bare legs","Coral"),
  "Campus": look("Cropped sweatshirt","Lilac","Box pleat skirt","Navy","High tops","White"),
  "Promenade": look("Bikini top","Teal","Linen shorts","Linen","Sandals","Sand"),
  "Dance floor": look("Bandeau","Black","Circle skirt","Coral","Heels","Black"),
  "Surf club": look("Vest","White","Beach shorts","Coral","Sandals","Black","None","Bare legs","Lagoon"),
  "Trail": look("Raincoat","Ochre","Cargo trousers","Moss","Boots","Rust","Backpack","Bare legs","Forest"),
};

export function weatherLayer(a: Appearance, weather: string) {
  if (a.outerwear !== "Automatic") return a.outerwear;
  return weather === "snow" || weather === "thunderstorm" ? "Wool coat" : weather === "rain" ? "Raincoat" : "None";
}

export function characterMenu(model: MenuModel, get: () => Appearance, apply: (a: Appearance) => void) {
  const page = model.makePage("character", "Character");
  const ui = model.uiFor(page);
  const views = ["Full body", "Face", "Outfit"];
  const angles = ["Front", "Three-quarter", "Profile", "Back", "Other side"];
  const radians = [0, -0.68, -Math.PI / 2, Math.PI, Math.PI / 2];
  let view = 0, angle = 0, zoom = 0, headYaw = 0;
  const framing = [0, 2, 1];
  let original = get();
  let selected: string | undefined;
  const looks = new Map<Appearance["sex"],Appearance>();
  page.onShow = () => { original = get(); selected = undefined; angle = zoom = headYaw = 0; view = 0; };
  ui.cycle("View", views, v => v, () => views[view], v => { view = views.indexOf(v); zoom = framing[view]; });
  const nearest = () => radians.reduce((best, r, i) =>
    Math.cos(angle-r) > Math.cos(angle-radians[best]) ? i : best, 0);
  ui.cycle("Rotate", angles, v => v, () => angles[nearest()], v => { angle = radians[angles.indexOf(v)]; });
  for (const key of keys) {
    if (key === "top") {
      const names = Object.keys(outfits);
      const custom = () => {
        const {top,topColour,legs,legColour,shoes,shoeColour,shoeTrim,accessory,hosiery,accent,hat,outerwear} = original;
        return {top,topColour,legs,legColour,shoes,shoeColour,shoeTrim,accessory,hosiery,accent,hat,outerwear};
      };
      ui.cycle("Outfit", ["Custom", ...names], v => v,
        () => selected ?? names.find(n => Object.entries(outfits[n]).every(([k,v]) => get()[k as keyof Appearance] === v)) ?? "Custom",
        v => { selected = v; apply({...get(), outerwear:"Automatic", shoeTrim:"Original", ...(outfits[v] ?? custom())}); view = zoom = 0; });
    }
    ui.cycle<string>(labels[key], [...choices[key]].filter(v => !retired.has(v)), v => v === "Mini dress" ? "Bodycon mini dress" : v, () => get()[key], v => {
      if (["topColour","legColour","shoeColour","shoeTrim","accent"].includes(key)) {
        selected ??= Object.keys(outfits).find(n => Object.entries(outfits[n]).every(([k,value]) => get()[k as keyof Appearance] === value));
      } else if (["sex","top","legs","shoes","hosiery","accessory","hat","outerwear"].includes(key)) selected = undefined;
      if (key === "sex") {
        const previous = get();
        looks.set(previous.sex, previous);
        const sex = v as Appearance["sex"];
        apply(looks.get(sex) ?? {...defaultLook(sex), skin:previous.skin});
        view = zoom = 0;
        return;
      }
      const next = { ...get(), [key]: v };
      if (next.top.endsWith("dress")) {
        if (key === "legs" && next.top === "Mini dress" && v !== "Mini skirt") next.top = "Ribbed crop";
        else if (key === "legs" && !v.endsWith("skirt")) next.top = "Shirt";
        else if (key === "top") next.legs = v === "Mini dress" ? "Mini skirt" : v === "Skater dress" ? "Skater skirt" : v === "Slip dress" ? "Fluted skirt" : v === "Day dress" ? "A-line skirt" : "Pencil skirt";
        if (key === "legColour") next.topColour = next.legColour;
        else next.legColour = next.topColour;
      }
      apply(next);
      view = ["skin", "face", "eyes", "hair", "dye", "beard", "glasses", "hat"].includes(key) ? 1 : 0;
      zoom = framing[view];
    });
  }
  ui.action("Undo changes", () => { selected = undefined; apply(original); view = angle = zoom = headYaw = 0; });
  ui.action("Reset to defaults", () => { selected = undefined; apply(defaultLook(get().sex)); view = angle = zoom = headYaw = 0; });
  model.link("Character…", "character");
  return (travel = 0, vertical = 0, horizontal = 0) => {
    if (model.current() !== page) return;
    if (travel && Number.isFinite(travel)) angle = (angle - travel * Math.PI * 0.8) % (2 * Math.PI);
    if (vertical && Number.isFinite(vertical)) zoom = Math.min(2.3,Math.max(0,zoom-vertical*1.55));
    if (horizontal && Number.isFinite(horizontal)) headYaw = Math.max(-0.92, Math.min(0.92, headYaw-horizontal*2.1));
    return { view, angle, zoom, headYaw };
  };
}
