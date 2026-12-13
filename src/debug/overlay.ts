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
} {
  const stats = box("top:8px;left:8px;");
  const errors = box("top:8px;right:8px;max-width:50vw;white-space:pre-wrap;color:#ffb4a8;");
  errors.style.display = "none";
  const help = box("bottom:8px;left:8px;");
  help.textContent =
    "Click to look around · W A S D move · Shift fast · Esc release\n" +
    "Flying: Space/C up/down · Walking: Space jumps · F switches between flying and walking\n" +
    "V brings the car · E gets in and out · Driving: W/S go and brake, A/D steer, Space handbrake";
  const credits = box("bottom:8px;right:8px;max-width:60vw;white-space:pre-wrap;font-size:10px;");
  credits.textContent = attribution.join("\n");

  return {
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
