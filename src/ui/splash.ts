import { lang } from "./lang";
import { loadingLine } from "./loading";

/**
 * The splash's loading bar and its line of what's going on (index.html): `set` moves the bar (0 to 1,
 * never backwards), the lines turn over by themselves until `stop`.
 */
export function createSplashProgress() {
  const fill = document.getElementById("splash-fill");
  const line = document.getElementById("splash-line");
  const start = Math.floor(Math.random() * 1000);
  const t0 = performance.now();
  let shown = 0;
  const turn = () => {
    if (line) line.textContent = loadingLine((performance.now() - t0) / 1000, start, lang());
  };
  turn();
  const timer = setInterval(turn, 250);
  return {
    set(f: number) {
      shown = Math.max(shown, Math.min(1, f));
      if (fill) fill.style.width = `${(shown * 100).toFixed(1)}%`;
    },
    stop() {
      clearInterval(timer);
    },
  };
}
