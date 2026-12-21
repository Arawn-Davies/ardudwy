// Flying between regions (src/region/travel.ts): run from a page of the game's own origin that isn't the game (a
// world file: page.mjs <chrome> <profile> http://localhost:5174/regions/gogledd-cymru/places.json travel.js), with a
// fresh profile. It hands over what an arriving flight carries, opens the game in a frame (which shares the page's
// session), checks you arrive in the air on approach with it, then flies you past the east edge and checks
// you're sent on to Leicestershire with what you carry.
(async () => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms));
  sessionStorage.setItem("ardudwy.travel", JSON.stringify({ from: "leicestershire", to: "gogledd-cymru", cash: 777, wanted: 1, minutes: 900, day: 20807, weather: "clear", kind: "light", out: 6000, height: 450, at: Date.now() }));
  document.body.innerHTML = "";
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;inset:0;width:1280px;height:720px;border:0";
  f.src = location.origin + "/";
  document.body.appendChild(f);
  await w(1000);
  const win = f.contentWindow;
  for (let i = 0; i < 240 && !win.ardudwyDebug; i++) await w(500);
  const d = win.ardudwyDebug;
  if (!d) return JSON.stringify({ ok: false, why: "no game" });
  await w(6000);
  const p = d.ownPlane();
  const arrived = { mode: d.controls.mode(), cash: d.wallet().cash, up: Math.round(p.y - d.groundHeight(p.x, p.z)), flying: !p.grounded, left: win.sessionStorage.getItem("ardudwy.travel") };
  p.x = 36600; // (past the east edge, in the air)
  await w(1500);
  const stored = JSON.parse(win.sessionStorage.getItem("ardudwy.travel") || "null");
  await w(3000);
  const went = f.contentWindow.location.search;
  const ok = arrived.mode === "pilot" && arrived.cash === 777 && arrived.flying && arrived.up > 300 && arrived.left === null && stored?.to === "leicestershire" && stored?.cash === 777 && went === "?region=leicestershire";
  return JSON.stringify({ ok, arrived, stored: stored && { to: stored.to, cash: stored.cash }, went });
})()
