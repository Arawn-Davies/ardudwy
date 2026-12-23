import type { MenuModel } from "../ui/menuModel";

export const fabric = {
  Slate: 0x465368, Charcoal: 0x262934, Navy: 0x223854, Denim: 0x486988, Ivory: 0xe6deca,
  Ochre: 0xc88a34, Rust: 0xa74832, Forest: 0x305542, Plum: 0x673d57, Teal: 0x226463,
  Sand: 0xbc9974, Red: 0xbb2734, Moss: 0x777958, White: 0xeeeeea, Black: 0x17191d,
};
export const tones = { Porcelain: 0xf5ceba, Fair: 0xedbb9c, Peach: 0xd99e7b, Olive: 0xc08e67,
  Tan: 0xb87850, Caramel: 0xa56745, Umber: 0x804931, Walnut: 0x603828, Espresso: 0x40261f };
export const hairDyes = { Brown: 0x462c21, Black: 0x1f1919, Chestnut: 0x743e28, Auburn: 0x974628,
  Blonde: 0xc49d62, Silver: 0xafa9a2, White: 0xdedbd2 };
const colours = Object.keys(fabric) as (keyof typeof fabric)[];
export const choices = {
  sex: ["Male", "Female"], build: ["Regular", "Slim", "Athletic", "Broad", "Full"],
  skin: Object.keys(tones) as (keyof typeof tones)[], face: ["Oval", "Angular", "Round", "Long"],
  eyes: ["Brown", "Blue", "Green", "Grey"], hair: ["Swept", "Crop", "Bob", "Long", "Bun", "Ponytail", "Plait", "Curls", "Afro", "Centre part", "Fade", "Bald"],
  dye: Object.keys(hairDyes) as (keyof typeof hairDyes)[], beard: ["Clean shaven", "Stubble", "Beard", "Moustache"],
  top: ["Field jacket", "T-shirt", "Polo", "Shirt", "Jumper", "Hoodie", "Raincoat", "Puffer", "Blazer", "Vest", "Track jacket", "Sports jersey", "Day dress", "Evening dress", "V-neck tee", "Long sleeve tee", "Striped tee", "Oversized tee", "Oxford shirt", "Short sleeve shirt", "Flannel shirt", "Henley"],
  outerwear: ["Automatic", "None", "Raincoat", "Wool coat", "Puffer", "Leather jacket", "Denim jacket"],
  topColour: colours, legs: ["Jeans", "Chinos", "Joggers", "Cargo trousers", "Shorts", "Leggings", "Suit trousers", "Track pants", "Running shorts", "A-line skirt", "Pleated skirt", "Pencil skirt", "Mini skirt", "Denim skirt", "Wrap skirt", "Midi skirt", "Skinny jeans", "Bootcut jeans", "Baggy jeans", "Wide trousers", "Cropped trousers", "Slim trousers"],
  legColour: colours, hosiery: ["Bare legs", "Sheer tights", "Black tights", "Coloured tights", "Knee socks"],
  shoes: ["Trainers", "Boots", "Dress shoes", "High tops", "Running shoes", "Loafers", "Flats", "Heels", "Sandals", "Ankle boots", "Tall boots", "Court shoes", "Canvas shoes", "Brogues", "Platform shoes"], shoeColour: colours,
  hat: ["None", "Beanie", "Baseball cap", "Brimmed hat"], glasses: ["None", "Spectacles", "Sunglasses"],
  accessory: ["None", "Scarf", "Backpack", "Tie"], accent: colours,
} as const;
export type Appearance = { -readonly [K in keyof typeof choices]: typeof choices[K][number] };
export const defaults: Appearance = {
  sex: "Male", build: "Regular", skin: "Olive", face: "Oval", eyes: "Brown", hair: "Swept", dye: "Brown",
  beard: "Clean shaven", outerwear: "Automatic", top: "Field jacket", topColour: "Forest", legs: "Jeans", legColour: "Denim",
  hosiery: "Bare legs", shoes: "Boots", shoeColour: "Charcoal", hat: "None", glasses: "None", accessory: "None", accent: "Ochre",
};
export function defaultLook(sex: Appearance["sex"]): Appearance {
  return sex === "Male" ? {...defaults} : {
    ...defaults, sex, face: "Round", hair: "Long", dye: "Chestnut",
    top: "Day dress", topColour: "Plum", legs: "A-line skirt", legColour: "Plum",
    hosiery: "Sheer tights", shoes: "Flats", shoeColour: "Black", accent: "Sand",
  };
}
const labels: Record<keyof Appearance, string> = {
  sex: "Character", build: "Body type", skin: "Skin tone", face: "Face shape", eyes: "Eyes", hair: "Hairstyle",
  dye: "Hair colour", beard: "Facial hair", top: "Top", outerwear: "Outerwear", topColour: "Top colour", legs: "Bottoms",
  legColour: "Bottom colour", hosiery: "Hosiery", shoes: "Footwear", shoeColour: "Shoe colour", hat: "Headwear",
  glasses: "Eyewear", accessory: "Accessory", accent: "Accent colour",
};
const keys = Object.keys(choices) as (keyof Appearance)[];
export function appearanceFrom(input: unknown): Appearance {
  const a = defaultLook((input as Partial<Appearance> | null)?.sex === "Female" ? "Female" : "Male");
  if (input && typeof input === "object") for (const k of keys) {
    const v = (input as Record<string, unknown>)[k];
    if (typeof v === "string" && (choices[k] as readonly string[]).includes(v)) Object.assign(a, { [k]: v });
  }
  return a;
}

function look(top: Appearance["top"], topColour: Appearance["topColour"], legs: Appearance["legs"],
  legColour: Appearance["legColour"], shoes: Appearance["shoes"], shoeColour: Appearance["shoeColour"],
  accessory: Appearance["accessory"] = "None", hosiery: Appearance["hosiery"] = "Bare legs", accent: Appearance["accent"] = "White") {
  return {top, topColour, legs, legColour, shoes, shoeColour, accessory, hosiery, accent, hat: "None" as const};
}
const outfits: Record<string, ReturnType<typeof look>> = {
  "Business suit": look("Blazer","Navy","Suit trousers","Navy","Dress shoes","Black","Tie","Bare legs","Red"),
  "Skirt suit": look("Blazer","Charcoal","Pencil skirt","Charcoal","Heels","Black","None","Sheer tights"),
  Casual: look("T-shirt","Ivory","Jeans","Denim","Trainers","White"),
  Sportswear: look("Track jacket","Teal","Track pants","Navy","Running shoes","White"),
  Running: look("Sports jersey","Red","Running shorts","Black","Running shoes","Slate"),
  Hiking: look("Raincoat","Ochre","Cargo trousers","Moss","Boots","Rust","Backpack","Bare legs","Forest"),
  "Day dress": look("Day dress","Teal","A-line skirt","Teal","Flats","Sand","None","Bare legs","Sand"),
  "Evening dress": look("Evening dress","Plum","Pencil skirt","Plum","Heels","Black","None","Sheer tights","Black"),
  "Pleated skirt": look("Jumper","Rust","Pleated skirt","Navy","Loafers","Black","None","Black tights"),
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
  let view = 0, angle = 0;
  let original = get();
  const looks = new Map<Appearance["sex"],Appearance>();
  page.onShow = () => { original = get(); angle = 0; view = 0; };
  ui.cycle("View", views, v => v, () => views[view], v => { view = views.indexOf(v); });
  ui.cycle("Rotate", angles, v => v, () => angles[angle], v => { angle = angles.indexOf(v); });
  for (const key of keys) {
    if (key === "top") {
      const names = Object.keys(outfits);
      const custom = () => {
        const {top,topColour,legs,legColour,shoes,shoeColour,accessory,hosiery,accent,hat} = original;
        return {top,topColour,legs,legColour,shoes,shoeColour,accessory,hosiery,accent,hat};
      };
      ui.cycle("Outfit", ["Custom", ...names], v => v,
        () => names.find(n => Object.entries(outfits[n]).every(([k,v]) => get()[k as keyof Appearance] === v)) ?? "Custom",
        v => { apply({...get(), ...(outfits[v] ?? custom())}); view = 0; });
    }
    ui.cycle<string>(labels[key], [...choices[key]], v => v, () => get()[key], v => {
      if (key === "sex") {
        const previous = get();
        looks.set(previous.sex, previous);
        const sex = v as Appearance["sex"];
        apply(looks.get(sex) ?? {...defaultLook(sex), skin:previous.skin});
        view = 0;
        return;
      }
      const next = { ...get(), [key]: v };
      if (next.top.endsWith("dress")) {
        if (key === "legs" && !v.endsWith("skirt")) next.top = "Shirt";
        else if (key === "top") next.legs = v === "Day dress" ? "A-line skirt" : "Pencil skirt";
        if (key === "legColour") next.topColour = next.legColour;
        else next.legColour = next.topColour;
      }
      apply(next);
      view = ["skin", "face", "eyes", "hair", "dye", "beard", "glasses", "hat"].includes(key) ? 1 : 0;
    });
  }
  ui.action("Undo changes", () => { apply(original); view = angle = 0; });
  ui.action("Reset to defaults", () => { apply(defaultLook(get().sex)); view = angle = 0; });
  model.link("Character…", "character");
  return () => model.current() === page ? { view, angle: radians[angle] } : undefined;
}
