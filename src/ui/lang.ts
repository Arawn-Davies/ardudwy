import { region } from "../region/active";

/**
 * The interface in English or Welsh (Cymraeg), chosen under Options and kept between visits. Text is
 * written in English throughout the game and passed through t() where it's shown: in Welsh it's
 * looked up here (exactly, or by a pattern for text with numbers or names in it), and anything with no
 * Welsh yet is shown in English. People's dialogue and passing messages are English for now.
 */

export type Lang = "en" | "cy";
export const LANG_KEY = "ardudwy-lang";

let current: Lang = (() => {
  try {
    return globalThis.localStorage?.getItem(LANG_KEY) === "cy" ? "cy" : "en";
  } catch {
    return "en";
  }
})();

export const lang = (): Lang => current;

/** Switch language and keep it (the game reloads to redraw everything in it). */
export function setLang(l: Lang): void {
  current = l;
  try {
    globalThis.localStorage?.setItem(LANG_KEY, l);
  } catch {
    // no storage: it lasts this visit
  }
}

/** For tests: switch without storing. */
export const useLang = (l: Lang) => (current = l);

// Exact text: English to Welsh
/** The game's own Welsh (a region adds its own, for its places: `CY`). */
const ENGINE_CY: Record<string, string> = {
  // the menu
  "Game Menu": "Dewislen y Gêm",
  "Search places  ( / )": "Chwilio am le  ( / )",
  "Nowhere of that name": "Does unman o'r enw yna",
  "Back to Game": "Yn ôl i'r Gêm",
  Options: "Dewisiadau",
  "Options…": "Dewisiadau…",
  Controls: "Rheolyddion",
  "Controls…": "Rheolyddion…",
  "About & Credits": "Ynghylch a Diolchiadau",
  "About & Credits…": "Ynghylch a Diolchiadau…",
  Done: "Iawn",
  On: "Ymlaen",
  Off: "I ffwrdd",
  off: "i ffwrdd",
  // options
  Controller: "Rheolydd",
  "Invert look up/down": "Gwrthdroi edrych i fyny ac i lawr",
  "Look sensitivity": "Sensitifrwydd edrych",
  "Stick deadzone": "Parth marw'r ffon",
  Volume: "Lefel y sain",
  "Weather and wildlife": "Tywydd a byd natur",
  "Sound in the background": "Sain yn y cefndir",
  "the horn": "y corn",
  "Controllers only work over a secure connection: open the game at its https:// address (see docs/building.md), or on this computer at localhost.":
    "Dim ond dros gysylltiad diogel y mae rheolyddion yn gweithio: agorwch y gêm yn ei chyfeiriad https:// (gweler docs/building.md), neu ar y cyfrifiadur hwn yn localhost.",
  "No controller connected. Wired or Bluetooth: pair it with the computer, then press a button on it.":
    "Dim rheolydd wedi'i gysylltu. Gyda gwifren neu drwy Bluetooth: parwch ef â'r cyfrifiadur, yna pwyswch un o'i fotymau.",
  // video settings
  "Video Settings": "Gosodiadau Fideo",
  "Video Settings…": "Gosodiadau Fideo…",
  Preset: "Rhagosodiad",
  "ultra low": "isel iawn",
  low: "isel",
  medium: "canolig",
  high: "uchel",
  ultra: "uchel iawn",
  custom: "personol",
  "A preset sets everything below; change any one and it becomes custom.":
    "Mae rhagosodiad yn gosod popeth isod; newidiwch unrhyw un ac mae'n troi'n bersonol.",
  "Render resolution": "Cydraniad",
  "Render distance": "Pellter gweld",
  Shadows: "Cysgodion",
  "Anti-aliasing": "Llyfnhau ymylon",
  "Night glow": "Llewyrch y nos",
  "Sky lighting": "Golau'r awyr",
  "Rooms seen through windows": "Ystafelloedd drwy'r ffenestri",
  "Surfaces (after a reload)": "Arwynebau (ar ôl ail-lwytho)",
  "plain colour": "lliw plaen",
  "made-up detail": "manylion dychmygol",
  photographed: "ffotograffau",
  "Tree detail (after a reload)": "Manylder coed (ar ôl ail-lwytho)",
  standard: "safonol",
  "Rendering: direct (compatibility)": "Rendro: uniongyrchol (cydnawsedd)",
  "Frame rate limit": "Terfyn cyfradd fframiau",
  "Rendering Engine": "Peiriant Rendro",
  "Texture quality (ERYRI, after a reload)": "Ansawdd gweadau (ERYRI, ar ôl ail-lwytho)",
  "Texture quality (ERYRI)": "Ansawdd gweadau (ERYRI)",
  "Ground cover (ERYRI, after a reload)": "Gorchudd tir (ERYRI, ar ôl ail-lwytho)",
  "Detailed trees (ERYRI, after a reload)": "Coed manwl (ERYRI, ar ôl ail-lwytho)",
  full: "llawn",
  half: "hanner",
  quarter: "chwarter",
  dense: "trwchus",
  "within 310 m": "o fewn 310 m",
  "within 500 m": "o fewn 500 m",
  "Classic (Default)": "Clasurol (Diofyn)",
  "ERYRI (Experimental)": "ERYRI (Arbrofol)",
  "Enhanced environmental detail, physically based materials, cinematic lighting and improved vegetation. Requires more powerful graphics hardware.":
    "Manylder amgylcheddol gwell, defnyddiau ffisegol, goleuo sinematig a llystyfiant gwell. Mae angen caledwedd graffeg mwy pwerus.",
  "Switching the renderer: reloading…": "Newid y rendrwr: ail-lwytho…",
  "ERYRI couldn't start on this device, so the game is back on the Classic renderer.":
    "Methodd ERYRI â chychwyn ar y ddyfais hon, felly mae'r gêm yn ôl ar y rendrwr Clasurol.",
  // god mode
  "God Mode": "Modd Duw",
  "God Mode…": "Modd Duw…",
  "God mode": "Modd Duw",
  "Nothing below applies until God mode is on. Kept between visits.":
    "Does dim byd isod yn gweithio nes bod Modd Duw ymlaen. Caiff ei gadw rhwng ymweliadau.",
  "Adaptive resolution (30 or 60 fps)": "Cydraniad addasol (30 neu 60 ffrâm yr eiliad)",
  "Infinite money": "Arian diddiwedd",
  "Infinite health": "Iechyd diddiwedd",
  "Infinite sanity": "Callineb diddiwedd",
  "Infinite ammo": "Bwledi diddiwedd",
  "Infinite nitrous": "Nitrws diddiwedd",
  "Rapid fire": "Tanio cyflym",
  "Vehicles are indestructible": "Cerbydau na ellir eu dinistrio",
  nitrous: "nitro",
  "Wanted level": "Lefel yr heddlu",
  "as the game decides": "fel mae'r gêm yn penderfynu",
  "Time speed (x)": "Cyflymder amser (x)",
  "Walking speed (x)": "Cyflymder cerdded (x)",
  "Fly speed (x)": "Cyflymder hedfan (x)",
  "Vehicle power (x)": "Pŵer y cerbyd (x)",
  "Traffic (x)": "Traffig (x)",
  Weather: "Tywydd",
  "changes as it will": "yn newid fel y myn",
  "Time of day (hours)": "Amser o'r dydd (oriau)",
  Health: "Iechyd",
  Sanity: "Callineb",
  "Drink (units)": "Diod (unedau)",
  "Give every weapon (and its ammo)": "Pob arf (a'i fwledi)",
  "Five of every substance": "Pump o bob sylwedd",
  Substance: "Sylwedd",
  "Give five of it": "Rhoi pump ohono",
  "Spawn a car beside you": "Car wrth eich ochr",
  "Spawn a light aircraft in front of you": "Awyren ysgafn o'ch blaen",
  "Spawn a twin-jet airliner in front of you": "Awyren jet ddwy injan o'ch blaen",
  "Spawn a tri-jet wide-body in front of you": "Awyren jet fawr dair injan o'ch blaen",
  "Spawn a fighter jet in front of you": "Jet ymladd o'ch blaen",
  "Spawn a VTOL jump jet in front of you": "Jet naid VTOL o'ch blaen",
  "Gear up.": "Olwynion i fyny.",
  "Gear down.": "Olwynion i lawr.",
  "This one's gear is fixed.": "Mae olwynion hon yn sefydlog.",
  "The gear stays down on the ground.": "Mae'r olwynion yn aros i lawr ar y ddaear.",
  "Hover mode": "Modd hofran",
  "Jet mode": "Modd jet",
  "Spawn a bicycle beside you": "Beic wrth eich ochr",
  "Start a natural disaster": "Dechrau trychineb naturiol",
  "Sober up": "Sobri",
  "Quick actions": "Gweithredoedd cyflym",
  "Full health": "Iechyd llawn",
  "All weapons": "Pob arf",
  "Five of everything": "Pump o bopeth",
  "Sober": "Sobr",
  "Repaired": "Wedi'i drwsio",
  "Car ready": "Car yn barod",
  "Bike ready": "Beic yn barod",
  "Motorbike ready": "Beic modur yn barod",
  "E to get off": "E i ddod oddi arno",
  "Can't go there": "Allwch chi ddim mynd yno",
  "Loading the map there": "Yn llwytho'r map yno",
  "The map there won't load": "Wnaiff y map yno ddim llwytho",
  "Melee": "Agos",
  "Pistols": "Pistolau",
  "Shotguns": "Gynnau haels",
  "SMGs": "Gynnau peiriant bach",
  "Rifles": "Reifflau",
  "D-pad up": "Pad-D i fyny",
  "D-pad down": "Pad-D i lawr",
  "D-pad left": "Pad-D i'r chwith",
  "D-pad right": "Pad-D i'r dde",
  "View": "Golwg",
  "Menu": "Dewislen",
  "Repair the car": "Trwsio'r car",
  "Teleport to": "Mynd yn syth i",
  "Go there": "Mynd yno",
  // controls
  "Keyboard and mouse": "Bysellfwrdd a llygoden",
  "W A S D": "W A S D",
  "move / drive": "symud / gyrru",
  Mouse: "Llygoden",
  look: "edrych",
  "← → ↑ ↓": "← → ↑ ↓",
  "look (on foot)": "edrych (ar droed)",
  Click: "Clicio",
  "punch or shoot": "dyrnu neu saethu",
  "run / fly fast": "rhedeg / hedfan yn gyflym",
  Space: "Bylchwr",
  "jump / handbrake / fly up": "neidio / brêc llaw / hedfan i fyny",
  "use: doors, car, dealer, train": "defnyddio: drysau, car, deliwr, trên",
  "talk / order at the bar / fly down": "siarad / archebu wrth y bar / hedfan i lawr",
  "walk or fly": "cerdded neu hedfan",
  "bring the car": "nôl y car",
  "Q (hold)": "Q (dal)",
  "weapon wheel": "olwyn arfau",
  "weapon slots": "slotiau arfau",
  "choose / take what you're holding": "dewis / cymryd yr hyn sydd gennych",
  reload: "ail-lwytho",
  "large map / corner map": "map mawr / map cornel",
  "this menu / back": "y ddewislen hon / yn ôl",
  "the command console (help lists the commands)": "y consol gorchmynion (mae help yn rhestru'r gorchmynion)",
  "Left stick": "Ffon chwith",
  "Right stick": "Ffon dde",
  "move / steer": "symud / llywio",
  "shoot / accelerate": "saethu / cyflymu",
  "brake / reverse": "brecio / bacio",
  "talk / fly down": "siarad / hedfan i lawr",
  "take what RB chose / reload (gun in hand)": "cymryd yr hyn a ddewisodd RB / ail-lwytho (gwn yn eich llaw)",
  "weapon wheel (hold)": "olwyn arfau (dal)",
  "choose what to take": "dewis beth i'w gymryd",
  menu: "dewislen",
  run: "rhedeg",
  "large map": "map mawr",
  "corner map": "map cornel",
  "previous weapon slot": "slot arf blaenorol",
  "next weapon slot": "slot arf nesaf",
  // the HUD
  Police: "Heddlu",
  Fists: "Dyrnau",
  // the map
  "Cash dropped": "Arian ar lawr",
  Dealer: "Deliwr",
  "Police officer": "Heddwas",
  "Pub or bar": "Tafarn neu far",
  Weapon: "Arf",
  "Aircraft (flying)": "Awyren (yn hedfan)",
  "Aircraft you can take (E)": "Awyren y gallwch ei chymryd (E)",
  Bicycle: "Beic",
  "Bus stop (J: timetable)": "Arhosfan bws (J: amserlen)",
  "Rail replacement coach": "Bws yn lle trên",
  "Your car": "Eich car",
  Traffic: "Traffig",
  Train: "Trên",
  Station: "Gorsaf",
  Railway: "Rheilffordd",
  Road: "Ffordd",
  "Footpath or track": "Llwybr troed neu drac",
  Building: "Adeilad",
  Water: "Dŵr",
  "Map key   (M to close · drag, WASD or arrows to move · scroll or + / - to zoom · Enter: waypoint)":
    "Allwedd y map   (M i gau · llusgo, WASD neu'r saethau i symud · sgrolio neu + / - i chwyddo · Enter: cyfeirbwynt)",
  "⌖ Back to you": "⌖ Yn ôl atoch chi",
  "drag to move · scroll to zoom · double-click to go there · right-click: waypoint": "llusgo i symud · sgrolio i chwyddo · clic dwbl i fynd yno · clic de: cyfeirbwynt",
  Waypoint: "Cyfeirbwynt",
  "Can't fly on from here": "Dim hedfan ymlaen o fan hyn",
  "Waypoint reached": "Wedi cyrraedd y cyfeirbwynt",
  "Your way to the waypoint": "Eich ffordd i'r cyfeirbwynt",
  "Map key   (Map to close · drag to move · pinch to zoom · double-tap to go there)": "Allwedd y map   (Map i gau · llusgo i symud · pinsio i chwyddo · tapio dwbl i fynd yno)",
  // where you are, the weather and the moon
  "Open country": "Cefn gwlad",
  Clear: "Clir",
  Cloudy: "Cymylog",
  Rain: "Glaw",
  Fog: "Niwl",
  "New moon": "Lleuad newydd",
  "Waxing crescent": "Lleuad gilgant yn cynyddu",
  "First quarter": "Chwarter cyntaf",
  "Waxing gibbous": "Lleuad amgrwm yn cynyddu",
  "Full moon": "Lleuad lawn",
  "Waning gibbous": "Lleuad amgrwm yn lleihau",
  "Last quarter": "Chwarter olaf",
  "Waning crescent": "Lleuad gilgant yn lleihau",
  // the hints along the bottom
  "C: order": "C: archebu",
  "E: fly": "E: hedfan",
  "E: ride": "E: reidio",
  "E: steal car": "E: dwyn y car",
  "On the train": "Ar y trên",
  "E: unlock gate": "E: datgloi'r giât",
  "E: shut gate": "E: cau'r giât",
  "E: lock gate": "E: cloi'r giât",
  "E: open gate": "E: agor y giât",
  // going down: what did it
  "Shot by the police": "Wedi'ch saethu gan yr heddlu",
  "Beaten up": "Wedi cael cweir",
  Hurt: "Wedi brifo",
  "A car crash": "Damwain car",
  "Police called": "Heddlu wedi'u galw",
  "A hard landing": "Glanio'n galed",
  "A plane came down on you": "Daeth awyren i lawr arnoch",
  "Burned in a wrecked car": "Wedi llosgi mewn car racs",
  "Crashed the plane": "Wedi chwalu'r awyren",
  "Hit by a train": "Wedi'ch taro gan drên",
  Fell: "Wedi cwympo",
  "Parachute gone": "Parasiwt wedi mynd",
  "Bailed out": "Wedi neidio",
  "Bailed out · Space: parachute": "Wedi neidio · Space: parasiwt",
  "Bailed out · A: parachute": "Wedi neidio · A: parasiwt",
  "Jetpack · hold Space": "Jetpac · dal Space",
  "Jetpack · hold A": "Jetpac · dal A",
  "Jetpack off": "Jetpac i ffwrdd",
  "Jetpack on or off": "Jetpac ymlaen neu i ffwrdd",
  "jetpack on or off (Space: rise)": "jetpac ymlaen neu i ffwrdd (Space: codi)",
  "bail out of anything, at any speed": "neidio allan o unrhyw beth, ar unrhyw gyflymder",
  "open the parachute; Y cuts it away": "agor y parasiwt; Y i'w dorri'n rhydd",
  "hold to rise; L-stick click: fast": "dal i godi; clic ffon L: cyflym",
  "Y (moving)": "Y (wrth symud)",
  "A (falling)": "A (yn cwympo)",
  "A (jetpack on)": "A (jetpac ymlaen)",
  Overdosed: "Gorddos",
  "Your own plane came down on you": "Daeth eich awyren eich hun i lawr arnoch",
  "Gate unlocked": "Giât heb ei chloi",
  "Gate shut · E to lock": "Giât ar gau · E i'w chloi",
  "Gate locked": "Giât dan glo",
  "Gate open": "Giât ar agor",
  "Engine fire! Get out!": "Injan ar dân! Allan!",
  "Crash landing": "Glanio trychinebus",
  "Hard landing": "Glanio caled",
  "Out": "Allan",
  "Car repaired · at the beach car park": "Car wedi'i drwsio · ym maes parcio'r traeth",
  "3. Never mind": "3. Dim ots",
  "Never mind": "Dim ots",
  "Car stolen": "Car wedi'i ddwyn",
  "Get off first (E)": "Dewch oddi arno'n gyntaf (E)",
  "Stop on the ground first": "Stopiwch ar y ddaear yn gyntaf",
  "No tug here": "Dim tynfad yma",
  "Already on the runway": "Ar y rhedfa yn barod",
  "Under tow": "Yn cael eich tynnu",
  "Ready for take-off": "Yn barod i godi",
  "One disaster at a time": "Un trychineb ar y tro",
  "Careful: any more is an overdose": "Gofal: rhagor ac fe gewch chi orddos",
  "On the bus": "Ar y bws",
  "Gear up": "Offer glanio i fyny",
  "Gear down": "Offer glanio i lawr",
  "Fixed gear": "Offer glanio sefydlog",
  "Not on the ground": "Nid ar y ddaear",
  Airborne: "Yn yr awyr",
  Landed: "Wedi glanio",
  "Parachute open": "Parasiwt ar agor",
  "Sail up": "Hwyl i fyny",
  "Sail down · on the motor": "Hwyl i lawr · ar yr injan",
  "No stop ahead": "Dim arhosfan o'ch blaen",
  "Hit by a plane": "Wedi'ch taro gan awyren",
  "Nobody to talk to": "Neb i siarad ag e",
  "They won't talk": "Dydyn nhw ddim am siarad",
  "Out of ammo": "Dim bwledi ar ôl",
  Reloading: "Yn ail-lwytho",
  "Water going down": "Y dŵr yn gostwng",
  "Wind dropping": "Y gwynt yn gostegu",
  "Earthquake over": "Y daeargryn ar ben",
  "Controller connected": "Rheolydd wedi'i gysylltu",
  "Controller disconnected": "Rheolydd wedi'i ddatgysylltu",
  "On the coach": "Ar y coets",
};

/** Welsh for the game's words: its own, with the region's for its places and people. */
export const CY: Record<string, string> = { ...ENGINE_CY, ...(region().text?.cy ?? {}) };

const DAYS: Record<string, string> = { Sun: "Sul", Mon: "Llun", Tue: "Maw", Wed: "Mer", Thu: "Iau", Fri: "Gwe", Sat: "Sad" };
const MONTHS: Record<string, string> = {
  Jan: "Ion", Feb: "Chwe", Mar: "Maw", Apr: "Ebr", May: "Mai", Jun: "Meh",
  Jul: "Gorff", Aug: "Awst", Sep: "Medi", Oct: "Hyd", Nov: "Tach", Dec: "Rhag",
}; // prettier-ignore
const AIRCRAFT: Record<string, string> = { "light aircraft": "awyren ysgafn", "twin-jet airliner": "awyren jet ddwy injan", "tri-jet wide-body": "awyren jet dair injan" };
const CARS: Record<string, string> = { hatchback: "car bach", SUV: "SUV", bicycle: "beic", motorbike: "beic modur" };

// Text with numbers or names in it
const PATTERNS: [RegExp, (...m: string[]) => string][] = [
  [/^(.+) · Upper Town$/, (_, p) => `${p} · Y Dref Uchaf`],
  [/^(.+) · Lower Town$/, (_, p) => `${p} · Y Dref Isaf`],
  [/^Near (.+)$/, (_, p) => `Ger ${p}`],
  [/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (\d+) (\w{3}) (\d+)$/, (_, d, n, m, y) => `${DAYS[d]} ${n} ${MONTHS[m] ?? m} ${y}`],
  [/^Controller connected: (.+)$/, (_, n) => `Rheolydd wedi'i gysylltu: ${n}`],
  [/^nearest (\d+) buildings$/, (_, n) => `yr ${n} adeilad agosaf`],
  [/^(\d+) a second$/, (_, n) => `${n} yr eiliad`],
  [/^held at (\d) ★$/, (_, n) => `wedi'i dal ar ${n} ★`],
  [/^held: (\w+)$/, (_, w) => `wedi'i ddal: ${CY[w[0].toUpperCase() + w.slice(1)]?.toLowerCase() ?? w}`],
  [/^(.+) \(packet\)$/, (_, s) => `${s} (pecyn)`],
  [/^Woke up at (.+)$/, (_, p) => `Deffro yn ${p}`],
  [/^Arrived at (.+)$/, (_, p) => `Wedi cyrraedd ${p}`],
  [/^(.+) station$/, (_, s) => `Gorsaf ${s}`],
  [/^(\d+) of (\d+) · scroll$/, (_, a, b) => `${a} o ${b} · sgroliwch`],
  [/^Car (\d+) m away$/, (_, m) => `Car ${m} m i ffwrdd`],
  [/^Car beside you$/, () => "Car wrth eich ymyl"],
  [/^£([\d.]+) short$/, (_, p) => `£${p} yn brin`],
  [/^Ticket (£[\d.]+) · next stop: (.+)$/, (_, p, s) => `Tocyn ${p} · nesaf: ${s}`],
  [/^No ticket · next stop: (.+)$/, (_, s) => `Dim tocyn · nesaf: ${s}`],
  [/^Fare (£[\d.]+) · next stop: (.+)$/, (_, p, s) => `Tâl ${p} · nesaf: ${s}`],
  [/^Free ride · next stop: (.+)$/, (_, s) => `Am ddim · nesaf: ${s}`],
  [/^"That's a write-off\. We can sort it\." \(you have £([\d.]+)\)$/, (_, p) => `"Mae hwnna'n racs. Gallwn ni ei drefnu." (mae gennych £${p})`],
  [/^(\d\. )?Repaired and delivered to you: £(\d+)$/, (_, n, p) => `${n ?? ""}Wedi'i drwsio a'i ddanfon atoch: £${p}`],
  [/^(\d\. )?Repaired; collect it yourself from the beach car park: £(\d+)$/, (_, n, p) => `${n ?? ""}Wedi'i drwsio; casglwch ef eich hun o faes parcio'r traeth: £${p}`],
  [/^E: train to (.+) · (£[\d.]+)$/, (_, s, p) => `E: trên i ${s} · ${p}`],
  [/^E: buy (.+) · (£\d+|free)$/, (_, s, p) => `E: prynu ${s} · ${p === "free" ? "am ddim" : p}`],
  [/^(.+) ×(\d+) · T change · G take$/, (_, s, n) => `${s} ×${n} · T newid · G cymryd`],
  [/^Drink: ([\d.]+) units(.*)$/, (_, u, how) => `Diod: ${u} uned${how.includes("steaming") ? " (yn chwil)" : how.includes("merry") ? " (yn llon)" : ""}`],
  [/^Your (.+?) · (\d+) kn · (\d+) ft · throttle (\d+)%$/, (_, a, kn, ft, th) => `Eich ${AIRCRAFT[a] ?? a} · ${kn} not · ${ft} tr · sbardun ${th}%`],
  [/^(\d{4}) (hatchback|SUV|bicycle|motorbike) · wrecked$/, (_, y, c) => `${CARS[c]} ${y} · yn racs`],
  [/^(\d{4}) (hatchback|SUV|bicycle|motorbike) · damage (\d+)%$/, (_, y, c, d) => `${CARS[c]} ${y} · difrod ${d}%`],
];

/** `text` in the chosen language (English as written; Welsh where there's Welsh for it). */
export function t(text: string): string {
  if (current === "en" || !text) return text;
  const exact = CY[text];
  if (exact !== undefined) return exact;
  for (const [re, to] of PATTERNS) {
    const m = re.exec(text);
    if (m) return to(...m);
  }
  return text;
}

/** Lines joined by line breaks, each in the chosen language. */
export const tLines = (text: string) => text.split("\n").map(t).join("\n");
