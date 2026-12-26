/**
 * The screen when you go down: the game slows to a crawl and drains of colour, a word for the state
 * you're in slams onto the screen with what did it beneath, it all fades to black, and you come round
 * (at the hospital) as it fades back in.
 */

export const WASTED_WORDS = [
  "WASTED", "PLASTERED", "WANKERED", "SHITFACED", "BLADDERED", "TROLLIED", "HAMMERED", "LEGLESS",
  "MULLERED", "RAT-ARSED", "STEAMING", "BATTERED", "KNACKERED", "DONE IN", "SPANNERED", "SMASHED",
];

// in Welsh: drunk, blind drunk, wrecked, smashed
export const WASTED_WORDS_CY = ["WEDI MEDDWI", "CHWIL", "RACS", "MEDDW GAIB", "MEDDW DWLL", "WEDI CHWALU", "WEDI MEDDWI'N CHWIL"];

export const wastedWord = (r: number, lang: "en" | "cy" = "en") => {
  const words = lang === "cy" ? WASTED_WORDS_CY : WASTED_WORDS;
  return words[Math.min(words.length - 1, Math.floor(r * words.length))];
};

const SLOW = 2.8; // seconds slowed and grey, the word up
const DARK = 0.8; // fading to black
const BACK = 0.9; // fading back in, come round

export function createWastedScreen() {
  const root = document.createElement("div");
  root.style.cssText =
    "position:fixed;inset:0;z-index:35;display:none;align-items:center;justify-content:center;flex-direction:column;pointer-events:none;" +
    "backdrop-filter:grayscale(1) contrast(1.1) brightness(0.8);-webkit-backdrop-filter:grayscale(1) contrast(1.1) brightness(0.8);";
  const band = document.createElement("div");
  band.style.cssText =
    "width:100%;padding:28px 0 22px;text-align:center;background:linear-gradient(90deg,transparent,rgba(0,0,0,.55) 20%,rgba(0,0,0,.55) 80%,transparent);";
  const word = document.createElement("div");
  word.style.cssText =
    "font:900 clamp(56px,11vw,150px)/1 Impact,'Arial Black','Helvetica Neue',sans-serif;letter-spacing:.04em;color:#c8102e;" +
    "-webkit-text-stroke:3px #000;text-shadow:0 6px 0 #000,0 0 40px rgba(0,0,0,.8);transform-origin:center;";
  const cause = document.createElement("div");
  cause.style.cssText = "margin-top:14px;font:600 20px/1.3 system-ui,sans-serif;color:#f2f2f2;text-shadow:0 2px 4px #000;letter-spacing:.06em;";
  band.append(word, cause);
  const black = document.createElement("div");
  black.style.cssText = "position:fixed;inset:0;background:#000;opacity:0;";
  root.append(black, band);
  document.body.appendChild(root);

  let started = -1;
  let then: (() => void) | undefined;
  let done = false;
  const tick = () => {
    if (started < 0) return;
    const t = (performance.now() - started) / 1000;
    // the word slams in: big and faint to its size, with a little shake
    const slam = Math.min(1, t / 0.35);
    word.style.transform = `scale(${2.2 - 1.2 * slam}) rotate(${(1 - slam) * -4}deg)`;
    word.style.opacity = String(slam);
    cause.style.opacity = String(Math.min(1, Math.max(0, (t - 0.6) / 0.5)));
    black.style.opacity = String(Math.min(1, Math.max(0, (t - SLOW) / DARK)) - Math.max(0, (t - SLOW - DARK) / BACK));
    band.style.opacity = t > SLOW + DARK ? "0" : "1";
    root.style.backdropFilter = t > SLOW + DARK ? "none" : "grayscale(1) contrast(1.1) brightness(0.8)";
    if (!done && t >= SLOW + DARK) {
      done = true;
      then?.(); // come round, behind the black
    }
    if (t >= SLOW + DARK + BACK) {
      started = -1;
      root.style.display = "none";
      return;
    }
    requestAnimationFrame(tick);
  };

  return {
    /** Go down: `text` is the word, `why` what did it; `comeRound` runs once the screen is black. */
    show(text: string, why: string, comeRound: () => void) {
      word.textContent = text;
      // a long one still fits the screen (set outright: "" wiped the size the `font` shorthand gave, and
      // every word of 12 letters or fewer came out at 16 px, a red smear under its stroke)
      word.style.fontSize = text.length > 12 ? "clamp(40px,7vw,100px)" : "clamp(56px,11vw,150px)";
      cause.textContent = why;
      then = comeRound;
      done = false;
      started = performance.now();
      root.style.display = "flex";
      requestAnimationFrame(tick);
    },
    /** How fast the game runs meanwhile: a crawl while it's up, normal otherwise. */
    timeScale(): number {
      if (started < 0) return 1;
      const t = (performance.now() - started) / 1000;
      return t < SLOW + DARK ? 0.2 : 1;
    },
    down: () => started >= 0 && !done,
    active: () => started >= 0,
  };
}
