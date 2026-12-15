// Headless Chrome over the DevTools protocol: open a page, run a script in it, print what it returns.
// node chrome.mjs <chrome> <profileDir> <url> <scriptFile> [shot.jpg]   (used by ports/capture.sh)
import { spawn } from "node:child_process";
import fs from "node:fs";

const [chrome, profile, url, exprFile, shot] = process.argv.slice(2);
const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(chrome, [
  "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--no-first-run", "--no-default-browser-check",
  "--window-size=1920,1080", "about:blank",
], { stdio: "ignore" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 100 && !target; i++) {
  await wait(100);
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    target = list.find((t) => t.type === "page");
  } catch { /* not up yet */ }
}
if (!target) { console.log("chrome did not start"); proc.kill(); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
try {
  await send("Page.enable");
  if (process.env.MOBILE) {
    // a phone on its side: an iPhone's screen, touch, and its user agent
    await send("Emulation.setDeviceMetricsOverride", { width: 844, height: 390, deviceScaleFactor: 3, mobile: true, screenOrientation: { type: "landscapePrimary", angle: 90 } });
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    // (MOBILE=android: Chrome on an Android phone's user agent instead)
    if (process.env.MOBILE === "android")
      await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", platform: "Linux armv8l" });
    else await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", platform: "iPhone" });
    await send("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
  } else await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  if (process.env.THROTTLE) await send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.THROTTLE) });
  await send("Page.navigate", { url });
  await wait(1500);
  const expression = fs.readFileSync(exprFile, "utf8");
  const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (res.result?.exceptionDetails) console.log("EXCEPTION:", JSON.stringify(res.result.exceptionDetails).slice(0, 600));
  else console.log(res.result?.result?.value);
  if (shot) {
    const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
    fs.writeFileSync(shot, Buffer.from(s.result.data, "base64"));
  }
} finally {
  ws.close();
  proc.kill();
}
