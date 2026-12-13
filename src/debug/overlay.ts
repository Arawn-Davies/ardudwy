const BOX =
  "position:fixed;font:12px/1.4 ui-monospace,Menlo,monospace;color:#fff;" +
  "background:rgba(0,0,0,.55);padding:6px 8px;pointer-events:none;white-space:pre;";

function box(style: string): HTMLDivElement {
  const el = document.createElement("div");
  el.style.cssText = BOX + style;
  document.body.appendChild(el);
  return el;
}

/** Full-page message for failures that stop the game from starting. */
export function showFatal(message: string): void {
  const el = box(
    "inset:0;display:flex;align-items:center;justify-content:center;" +
      "font-size:16px;white-space:pre-wrap;text-align:center;background:#1d2a33;",
  );
  el.textContent = message;
}

export function createOverlay(attribution: string[]): {
  setStats(fps: number, ms: number, e: number, n: number, height: number, mode: string, triangles: number, mph: number, people: number): void;
  showError(message: string): void;
  /** Health, wanted level, weapon, and the crosshair while on foot. */
  setCombat(view: { health: number; wanted: number; weapon: string; aiming: boolean; sanity?: number; cash?: number }): void;
  /** A message in the middle of the screen for a few seconds. */
  say(text: string): void;
  /** What you carry and what you are on. */
  setItems(text: string): void;
  /** The conversation in progress, or undefined to hide it. */
  setDialogue(text: string | undefined): void;
  /** Replace the controls shown in the corner (keyboard or controller). */
  setHelp(text: string): void;
} {
  const stats = box("top:8px;left:8px;");
  const errors = box("top:8px;right:8px;max-width:50vw;white-space:pre-wrap;color:#ffb4a8;");
  errors.style.display = "none";
  const help = box("bottom:8px;left:8px;");
  help.textContent =
    "Click to look around · W A S D move · Shift fast · Esc release\n" +
    "Flying: Space/C up/down · Walking: Space jumps · F switches between flying and walking\n" +
    "V brings the car · E gets in and out · Driving: W/S go and brake, A/D steer, Space handbrake\n" +
    "On foot: click to punch or shoot · 1–5 weapon slots · hold Q weapon wheel · T choose what to take · G take it\n" +
    "M large map · N corner map · E next to a dealer (dark hoodie) to buy; with no cash they give you one · C talk to someone (on foot)";
  const credits = box("bottom:8px;right:8px;max-width:60vw;white-space:pre-wrap;font-size:10px;");
  credits.textContent = attribution.join("\n");

  const combat = box("top:8px;left:50%;transform:translateX(-50%);font-size:14px;text-align:center;");
  const crosshair = box(
    "top:50%;left:50%;transform:translate(-50%,-50%);padding:0;background:none;font-size:22px;line-height:1;",
  );
  crosshair.textContent = "+";
  const notice = box(
    "top:38%;left:50%;transform:translateX(-50%);font-size:18px;padding:10px 16px;display:none;white-space:normal;",
  );
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  const talk = box(
    "bottom:110px;left:50%;transform:translateX(-50%);font-size:15px;padding:12px 16px;max-width:640px;white-space:pre-wrap;",
  );
  talk.style.display = "none";
  const items = box("top:44px;left:50%;transform:translateX(-50%);font-size:13px;text-align:center;");
  items.style.display = "none";

  return {
    setCombat({ health, wanted, weapon, aiming, sanity = 100, cash = 0 }) {
      const bar = (v: number) => "█".repeat(Math.ceil(v / 10)).padEnd(10, "░");
      const stars = "●".repeat(wanted) + "○".repeat(5 - wanted);
      combat.textContent = `Iechyd ${bar(health)}   Sanity ${bar(sanity)}   Heddlu ${stars}   £${Number.isInteger(cash) ? cash : cash.toFixed(2)}   ${weapon}`;
      combat.style.color = wanted > 0 ? "#ffd0c8" : "#fff";
      crosshair.style.display = aiming ? "block" : "none";
    },
    setHelp(text) {
      if (help.textContent !== text) help.textContent = text;
    },
    setDialogue(text) {
      talk.style.display = text ? "block" : "none";
      if (text) talk.textContent = text;
    },
    setItems(text) {
      items.style.display = text ? "block" : "none";
      items.textContent = text;
    },
    say(text) {
      notice.textContent = text;
      notice.style.display = "block";
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => (notice.style.display = "none"), 4000);
    },
    setStats(fps, ms, e, n, height, mode, triangles, mph, people) {
      stats.textContent =
        `${fps.toFixed(0)} fps  ${ms.toFixed(1)} ms  ${(triangles / 1e6).toFixed(2)}M triangles\n` +
        `E ${e.toFixed(0)}  N ${n.toFixed(0)}\n` +
        `height ${height.toFixed(0)} m  ` +
        (mode === "drive" ? `driving ${mph.toFixed(0)} mph` : mode === "walk" ? "walking" : "flying") +
        `  ${people} people near`;
    },
    showError(message) {
      errors.style.display = "block";
      errors.textContent += (errors.textContent ? "\n" : "") + message;
    },
  };
}
