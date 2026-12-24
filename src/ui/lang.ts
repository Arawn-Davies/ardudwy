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
  "Hover mode: nozzles down. Throttle to rise and sink, nose down to move off.": "Modd hofran: ffroenellau i lawr. Sbardun i godi a suddo, trwyn i lawr i symud.",
  "Jet mode: the nozzles swing aft as it gathers speed. Then it flies like a jet, and stalls if slow.": "Modd jet: mae'r ffroenellau'n troi yn ôl wrth iddo gyflymu. Wedyn mae'n hedfan fel jet, ac yn stolio os yn araf.",
  "Spawn a bicycle beside you": "Beic wrth eich ochr",
  "Start a natural disaster": "Dechrau trychineb naturiol",
  "Sober up": "Sobri",
  "Quick actions": "Gweithredoedd cyflym",
  "Full health": "Iechyd llawn",
  "Right as rain.": "Fel y gneuen.",
  "Every weapon, and ammo for the guns.": "Pob arf, a bwledi i'r gynnau.",
  "Five of everything.": "Pump o bopeth.",
  "£1,000 richer.": "£1,000 yn gyfoethocach.",
  "Clear-headed again.": "Pen clir eto.",
  "Good as new.": "Cystal â newydd.",
  "A car, as ordered. E to get in.": "Car, fel y gofynnwyd. E i fynd i mewn.",
  "A bicycle. E to ride it.": "Beic. E i'w reidio.",
  "A motorbike. E to ride it.": "Beic modur. E i'w reidio.",
  "On the motorbike. E to get off.": "Ar y beic modur. E i ddod oddi arno.",
  "On your bike. E to get off.": "Ar eich beic. E i ddod oddi arno.",
  "You can't go there.": "Allwch chi ddim mynd yno.",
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
  "You can't fly on: the next region isn't here, or your game couldn't be saved.": "Allwch chi ddim hedfan ymlaen: dyw'r ardal nesaf ddim yma, neu doedd dim modd cadw'ch gêm.",
  "You've reached your waypoint.": "Rydych chi wedi cyrraedd eich cyfeirbwynt.",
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
  "C: order at the bar": "C: archebu wrth y bar",
  "E: fly your aircraft": "E: hedfan eich awyren",
  "E: ride the bicycle": "E: reidio'r beic",
  "E: take the car (a crime if seen)": "E: cymryd y car (trosedd os gwelir chi)",
  "On the train": "Ar y trên",
  "E: unlock the gate (you have the key)": "E: datgloi'r giât (mae'r allwedd gennych)",
  "E: shut the gate": "E: cau'r giât",
  "E: lock the gate": "E: cloi'r giât",
  "E: open the gate": "E: agor y giât",
  // going down: what did it
  "Shot by the police": "Wedi'ch saethu gan yr heddlu",
  "Beaten up": "Wedi cael cweir",
  Hurt: "Wedi brifo",
  "A car crash": "Damwain car",
  "Someone's called the police about the damage.": "Mae rhywun wedi galw'r heddlu am y difrod.",
  "A hard landing": "Glanio'n galed",
  "A plane came down on you": "Daeth awyren i lawr arnoch",
  "Burned in a wrecked car": "Wedi llosgi mewn car racs",
  "Crashed the plane": "Wedi chwalu'r awyren",
  "Hit by a train": "Wedi'ch taro gan drên",
  Fell: "Wedi cwympo",
  "You cut away the parachute.": "Rydych chi'n torri'r parasiwt i ffwrdd.",
  Overdosed: "Gorddos",
  "Your own plane came down on you": "Daeth eich awyren eich hun i lawr arnoch",
  "You unlock the gate.": "Rydych chi'n datgloi'r giât.",
  "You shut the gate. E again to lock it.": "Rydych chi'n cau'r giât. E eto i'w chloi.",
  "You lock the gate.": "Rydych chi'n cloi'r giât.",
  "You open the gate.": "Rydych chi'n agor y giât.",
  "The engine's caught fire. Get out!": "Mae'r injan ar dân. Allan!",
  "That landing nearly killed you.": "Bu bron i'r glanio yna eich lladd.",
  "Oof. That was a hard landing.": "Aw. Glanio caled oedd hwnna.",
  "You were hit by a train.": "Cawsoch eich taro gan drên.",
  "Out you get.": "Allan â chi.",
  "Repaired: it's waiting for you at the beach car park.": "Wedi'i drwsio: mae'n aros amdanoch ym maes parcio'r traeth.",
  "3. Never mind": "3. Dim ots",
  "Never mind": "Dim ots",
  "You haul the driver out and take the car.": "Rydych chi'n llusgo'r gyrrwr allan ac yn cymryd y car.",
  "Get off the bike first (E).": "Dewch oddi ar y beic yn gyntaf (E).",
  "Stop on the ground first, then call the tug.": "Arhoswch ar y ddaear yn gyntaf, yna galwch y tynfad.",
  "There's no tug out here: it's the airfield's.": "Does dim tynfad allan fan hyn: un y maes awyr yw e.",
  "You're at the end of the runway already.": "Rydych chi ar ben y rhedfa yn barod.",
  "The tug's here: towing you out to the end of the runway.": "Mae'r tynfad yma: yn eich tynnu allan i ben y rhedfa.",
  "Lined up on the runway. Throttle up to take off.": "Yn barod ar y rhedfa. Sbardun i fyny i godi.",
  "Get off the motorbike first (E).": "Dewch oddi ar y beic modur yn gyntaf (E).",
  "Hold on: one disaster at a time.": "Arhoswch: un trychineb ar y tro.",
  "Your heart's hammering and the edges are going dark. Any more and you'll overdose.": "Mae'ch calon yn curo'n wyllt ac mae'r ymylon yn tywyllu. Rhagor ac fe gewch chi orddos.",
  "On the bus": "Ar y bws",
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
  [/^You come round at (.+)\.$/, (_, p) => `Rydych chi'n dod atoch eich hun yn ${p}.`],
  [/^You arrive at (.+)\.$/, (_, p) => `Rydych chi'n cyrraedd ${p}.`],
  [/^(.+) station$/, (_, s) => `Gorsaf ${s}`],
  [/^(\d+) × (.+)\. T to choose it, G to take it\.$/, (_, n, s) => `${n} × ${s}. T i'w ddewis, G i'w gymryd.`],
  [/^(\d+) of (\d+) · scroll$/, (_, a, b) => `${a} o ${b} · sgroliwch`],
  [/^Your car's (\d+) m away\.$/, (_, m) => `Mae'ch car ${m} m i ffwrdd.`],
  [/^Your car's beside you\.$/, () => "Mae'ch car wrth eich ymyl."],
  [/^Repaired and delivered: your car's (\d+) m away\.$/, (_, m) => `Wedi'i drwsio a'i ddanfon: mae'ch car ${m} m i ffwrdd.`],
  [/^Repaired and delivered: your car's beside you\.$/, () => "Wedi'i drwsio a'i ddanfon: mae'ch car wrth eich ymyl."],
  [/^You're £([\d.]+) short\.$/, (_, p) => `Rydych chi £${p} yn brin.`],
  [/^"That's a write-off\. We can sort it\." \(you have £([\d.]+)\)$/, (_, p) => `"Mae hwnna'n racs. Gallwn ni ei drefnu." (mae gennych £${p})`],
  [/^(\d\. )?Repaired and delivered to you: £(\d+)$/, (_, n, p) => `${n ?? ""}Wedi'i drwsio a'i ddanfon atoch: £${p}`],
  [/^(\d\. )?Repaired; collect it yourself from the beach car park: £(\d+)$/, (_, n, p) => `${n ?? ""}Wedi'i drwsio; casglwch ef eich hun o faes parcio'r traeth: £${p}`],
  [/^E: board the train to (.+) \((£[\d.]+)\)$/, (_, s, p) => `E: mynd ar y trên i ${s} (${p})`],
  [/^E: buy (.+) from the dealer, (£\d+)(.*)$/, (_, s, p, rest) => `E: prynu ${s} gan y deliwr, ${p}${rest ? " (neu un am ddim heb arian)" : ""}`],
  [/^Holding: (.+) ×(\d+) \(T to change, G to take\)$/, (_, s, n) => `Yn eich llaw: ${s} ×${n} (T i newid, G i gymryd)`],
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
