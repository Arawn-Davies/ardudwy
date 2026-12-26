/**
 * The web game's drawing of the flight between regions (src/region/crossing.ts has its timing and its clouds): a
 * canvas over everything, the game fading to black, then dusk over the clouds with your aircraft heading the way
 * you're going, the destination named, and `go()` once you're up there. The native host draws the same (app.cpp).
 */
import { CROSSING, FLIGHT_KEY, cloudsAt, crossingAt, flightOn } from "../region/crossing";

function canvas() {
  const c = document.createElement("canvas");
  c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:1000;pointer-events:none";
  document.body.appendChild(c);
  return c;
}

/** Arriving: the flight you left in, still on over this region's loading (nothing if you didn't come by air). */
let arrivingOn: HTMLCanvasElement | undefined;
let ended = false;
{
  let f: ReturnType<typeof flightOn>;
  try {
    f = flightOn(sessionStorage.getItem(FLIGHT_KEY), Date.now());
    sessionStorage.removeItem(FLIGHT_KEY);
  } catch {
    /* no storage: the splash, as ever */
  }
  if (f) {
    const { text, dir, since } = f;
    const c = (arrivingOn = canvas());
    const start = performance.now();
    const frame = (now: number) => {
      if (!c.isConnected) return;
      drawScene(c.getContext("2d")!, (c.width = window.innerWidth), (c.height = window.innerHeight), since + Math.max(0, now - start) / 1000, dir, text);
      requestAnimationFrame(frame);
    };
    frame(start);
  } else document.documentElement.classList.remove("flying");
}

/** The world's up: down out of the clouds into it. */
export function endCrossing(): void {
  if (!arrivingOn || ended) return;
  ended = true;
  const c = arrivingOn;
  c.style.transition = "opacity 1.5s";
  c.style.opacity = "0";
  setTimeout(() => c.remove(), 1600);
}

export function playCrossing(text: string, dir: number, go: () => void): void {
  const c = canvas();
  const g = c.getContext("2d")!;
  const start = performance.now();
  let gone = false;
  const frame = (now: number) => {
    const w = (c.width = window.innerWidth), h = (c.height = window.innerHeight);
    const t = (now - start) / 1000;
    const st = crossingAt(t);
    g.fillStyle = `rgba(0,0,0,${st.black})`;
    g.fillRect(0, 0, w, h);
    if (st.scene > 0) {
      g.save();
      g.globalAlpha = st.scene;
      drawScene(g, w, h, Math.max(0, t - CROSSING.fade), dir, text);
      g.restore();
    }
    // up over the clouds: the other region opens, and the flight goes on over its loading
    if ((st.go || st.scene >= 1) && !gone) {
      gone = true;
      try {
        sessionStorage.setItem(FLIGHT_KEY, JSON.stringify({ text, dir, since: t - CROSSING.fade, at: Date.now() }));
      } catch {
        /* no storage: the splash instead */
      }
      go();
    }
    if (!gone) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function drawScene(g: CanvasRenderingContext2D, w: number, h: number, t: number, dir: number, text: string) {
  // dusk: deep blue overhead to a warm band low down
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#0b1530");
  sky.addColorStop(0.55, "#3a3f6b");
  sky.addColorStop(0.75, "#d9824a");
  sky.addColorStop(1, "#f3c27a");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  // the clouds below, streaming past
  for (const cl of cloudsAt(t, dir, w)) {
    g.fillStyle = `rgba(${Math.round(235 * cl.shade)},${Math.round(225 * cl.shade)},${Math.round(230 * cl.shade)},0.85)`;
    g.beginPath();
    g.ellipse(cl.x, cl.y * h, cl.r * 1.6, cl.r * 0.45, 0, 0, Math.PI * 2);
    g.fill();
  }
  // your aircraft, small, heading the way you're going, rocking gently
  const s = Math.max(1, h / 720) * (Number(document.documentElement.style.getPropertyValue("--hud-scale")) || 1);
  g.save();
  g.translate(w / 2, h * 0.42 + Math.sin(t * 1.3) * 6 * s);
  g.scale(dir * s, s);
  g.rotate(Math.sin(t * 0.9) * 0.03);
  g.fillStyle = "#14161c";
  g.fillRect(-60, -6, 120, 12); // fuselage
  g.beginPath(); // nose
  g.moveTo(60, -6);
  g.lineTo(78, 0);
  g.lineTo(60, 6);
  g.fill();
  g.fillRect(-12, -3, 34, 6); // wing, seen edge on
  g.fillRect(-12, -40, 10, 80); // wing span (from above and behind)
  g.beginPath(); // tail fin
  g.moveTo(-60, -6);
  g.lineTo(-74, -30);
  g.lineTo(-48, -6);
  g.fill();
  g.restore();
  // where you're going
  g.fillStyle = "#fff";
  g.font = `600 ${Math.round(28 * s)}px system-ui, sans-serif`;
  g.textAlign = "center";
  g.shadowColor = "rgba(0,0,0,.6)";
  g.shadowBlur = 8;
  g.fillText(text, w / 2, h * 0.2);
}
