#!/bin/sh
# The contact sheet: each reference view (ports/views.json) in the web game and in the native game, side by
# side with their difference, as OUT_DIR/index.html, for a PR to carry (docs: the design's Testing).
#   ports/desktop/contact.sh OUT_DIR
# Needs Google Chrome (the web game runs headless from a dev build) and the native game built
# (ports/desktop/native.sh) with its world; no other Vite dev server of this project running.
set -e
out="$1"
if [ -z "$out" ]; then
  echo "usage: ports/desktop/contact.sh OUT_DIR" >&2
  exit 2
fi
mkdir -p "$out"
out="$(cd "$out" && pwd -P)"
cd "$(dirname "$0")/../.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
APP="${APP:-ports/desktop/out/package/Ardudwy.app/Contents/MacOS/Ardudwy}"
[ -x "$APP" ] || APP=ports/desktop/out/package/Ardudwy/ardudwy
PORT=5198
# (a fresh profile each run: a game saved by an earlier one, its date, weather and where it was, never carried in)
PROFILE="$PWD/ports/build/chrome-profile-contact-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$PROFILE"
npx vite --port $PORT --strictPort --host 127.0.0.1 > /dev/null 2>&1 &
VITE=$!
trap 'kill $VITE 2>/dev/null' EXIT
sleep 3
echo '(async () => { await new Promise((r) => setTimeout(r, 25000)); return "warm"; })()' > "$out/.warm.js"
node ports/core/js/chrome.mjs "$CHROME" "$PROFILE" "http://127.0.0.1:$PORT/" "$out/.warm.js" > /dev/null
count=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("ports/views.json","utf8")).length)')
k=0
while [ $k -lt "$count" ]; do
  # the view's settings, as the web game's debug hook takes them and as the native game's options
  eval "$(node -e '
    const v = JSON.parse(require("fs").readFileSync("ports/views.json", "utf8"))['"$k"'];
    console.log(`name=${v.name}; x=${v.x}; z=${v.z}; yaw=${v.yaw}; time=${v.time}; weather=${v.weather ?? "clear"}`);
  ')"
  cat > "$out/.view.js" <<EOF
(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let n = 0; n < 240 && document.getElementById("splash"); n++) await w(500);
  await w(4000);
  const d = window.ardudwyDebug;
  const [h, m] = "$time".split(":").map(Number);
  d.clock().minutes = h * 60 + m;
  d.weather().kind = d.weather().next = "$weather";
  d.controls.respawn($x, $z);
  await w(500);
  d.controls.look($yaw, -0.05);
  // (the world held by sector: the ground, the roads and the railway round a view far from the start take a while)
  await w(20000);
  return "ok"; })()
EOF
  node ports/core/js/chrome.mjs "$CHROME" "$PROFILE" "http://127.0.0.1:$PORT/" "$out/.view.js" "$out/$name-web.jpg" > /dev/null
  "$APP" --at "$x" "$z" --yaw "$yaw" --time "$time" --command "weather $weather" --size 1920x1080 --frames 240 --shot "$out/.native.ppm" > /dev/null 2>&1
  if command -v sips > /dev/null 2>&1; then sips -s format png "$out/.native.ppm" --out "$out/$name-native.png" > /dev/null
  else pnmtopng "$out/.native.ppm" > "$out/$name-native.png"; fi
  echo "contact: $name"
  k=$((k + 1))
done
# the sheet: web, native, and their difference (worked out in the browser: no image tools needed)
node -e '
  const views = JSON.parse(require("fs").readFileSync("ports/views.json", "utf8"));
  const rows = views.map((v) => `<h2>${v.name} <small>(${v.x}, ${v.z}; ${v.time}, ${v.weather ?? "clear"})</small></h2>
<div class="row"><figure><img src="${v.name}-web.jpg"><figcaption>web</figcaption></figure>
<figure><img src="${v.name}-native.png"><figcaption>native</figcaption></figure>
<figure><canvas data-a="${v.name}-web.jpg" data-b="${v.name}-native.png"></canvas><figcaption>difference</figcaption></figure></div>`).join("\n");
  require("fs").writeFileSync(process.argv[1] + "/index.html", `<!doctype html><meta charset="utf-8"><title>Ardudwy: web and native</title>
<style>body{font:14px system-ui;background:#111;color:#ddd;margin:16px}.row{display:flex;gap:8px}figure{margin:0;flex:1}img,canvas{width:100%;display:block}h2{font-size:15px;margin:18px 0 6px}small{color:#888;font-weight:normal}</style>
<h1>Ardudwy: the web game and the native game, at the reference views</h1>
${rows}
<script>
for (const c of document.querySelectorAll("canvas")) {
  const a = new Image(), b = new Image();
  let n = 0;
  const draw = () => { if (++n < 2) return; c.width = a.naturalWidth; c.height = a.naturalHeight; const g = c.getContext("2d");
    g.drawImage(a, 0, 0); g.globalCompositeOperation = "difference"; g.drawImage(b, 0, 0, c.width, c.height); };
  a.onload = b.onload = draw; a.src = c.dataset.a; b.src = c.dataset.b;
}
</script>`);
' "$out"
echo "contact sheet: $out/index.html"
