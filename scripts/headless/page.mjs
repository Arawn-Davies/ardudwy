// Headless Chrome over the DevTools protocol: open a page, run an expression file, optionally screenshot.
// node page.mjs <chrome> <profileDir> <url> <exprFile> [shot.jpg]   (THROTTLE=n slows the CPU n times)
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
    const list = await (await fetch(`http://localhost:${port}/json`)).json();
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
  // CONSOLE=1: the page's errors and warnings as they come (what went wrong while it loaded)
  if (process.env.CONSOLE && msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type))
    console.log("console." + msg.params.type + ":", msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 1500));
  if (process.env.CONSOLE && msg.method === "Runtime.exceptionThrown") console.log("thrown:", (msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).slice(0, 1500));
});
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
try {
  await send("Page.enable");
  if (process.env.CONSOLE) await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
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
