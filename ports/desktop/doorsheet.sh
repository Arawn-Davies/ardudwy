#!/bin/sh
# The door sheet: each door in ports/doors.json shot outside facing it, inside after E, and inside facing back
# out, in the web game and the native game, laid side by side in OUT_DIR/index.html. How interiors and doors
# are checked (docs/superpowers/specs/2026-12-15-models-interiors-handling-design.md).
#   ports/desktop/doorsheet.sh OUT_DIR
# Needs Google Chrome and the native game built (ports/desktop/native.sh) with its world; quit the game first.
set -e
out="$1"
if [ -z "$out" ]; then
  echo "usage: ports/desktop/doorsheet.sh OUT_DIR" >&2
  exit 2
fi
mkdir -p "$out"
out="$(cd "$out" && pwd -P)"
cd "$(dirname "$0")/../.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
APP="${APP:-$PWD/ports/desktop/out/package/Ardudwy.app/Contents/MacOS/Ardudwy}"
[ -x "$APP" ] || APP=$PWD/ports/desktop/out/package/Ardudwy/ardudwy
PORT=5195
PROFILE="$PWD/ports/build/chrome-profile-doors"
mkdir -p "$PROFILE"
# each shot: where you stand, which way you face, and whether you go in first (walking up to the door as you
# would, from 6.5 m out: beyond any flight of steps up to it, 20 treads at most; then E)
node -e '
  const { doors } = JSON.parse(require("fs").readFileSync("ports/doors.json", "utf8"));
  doors.forEach((d, k) => {
    const [dx, dz] = d.door, [nx, nz] = d.normal, yawIn = Math.atan2(nx, nz);
    const views = [["outside", dx + nx * 3.5, dz + nz * 3.5, yawIn, 0], ["inside", dx + nx * 6.5, dz + nz * 6.5, yawIn, 1], ["inside-out", dx + nx * 6.5, dz + nz * 6.5, yawIn, 2]];
    for (const [view, x, z, yaw, enter] of views) console.log([k, view, x.toFixed(2), z.toFixed(2), yaw.toFixed(3), enter].join(" "));
  });
' > "$out/.shots"
# the native game: once the world's in, up to the door (W held 5 s: 76 presses of 4 frames) and E (scripted
# presses go one every 4 frames, from frame 10); looking back out, the left arrow held turns you round
wait=$(node -e 'console.log(Array(40).fill("wait").join(","))')
walk="hold:KeyW,$(node -e 'console.log(Array(76).fill("wait").join(","))'),up:KeyW"
turn="hold:ArrowLeft,$(node -e 'console.log(Array(22).fill("wait").join(","))'),up:ArrowLeft"
while read -r k view x z yaw enter; do
  press=""
  [ "$enter" = 1 ] && press="--press $wait,$walk,key:KeyE"
  [ "$enter" = 2 ] && press="--press $wait,$walk,key:KeyE,wait,wait,wait,$turn"
  # shellcheck disable=SC2086
  ARDUDWY_NO_DIALOG=1 "$APP" --at "$x" "$z" --yaw "$yaw" --time 12:00 $press --frames 640 --shot "$out/n$k-$view.ppm" > /dev/null 2>&1 || true
  if command -v sips > /dev/null 2>&1; then sips -s format png "$out/n$k-$view.ppm" --out "$out/n$k-$view.png" > /dev/null 2>&1
  else pnmtopng "$out/n$k-$view.ppm" > "$out/n$k-$view.png"; fi
  rm -f "$out/n$k-$view.ppm"
done < "$out/.shots"
echo "doorsheet: native done"
# the web game: a dev build, headless; a shot that catches the loading screen is taken again
npx vite --port $PORT --strictPort --host 127.0.0.1 > /dev/null 2>&1 &
VITE=$!
trap 'kill $VITE 2>/dev/null' EXIT
sleep 4
echo '(async () => { await new Promise((r) => setTimeout(r, 25000)); return "warm"; })()' > "$out/.warm.js"
node ports/core/js/chrome.mjs "$CHROME" "$PROFILE" "http://127.0.0.1:$PORT/" "$out/.warm.js" > /dev/null 2>&1
while read -r k view x z yaw enter; do
  cat > "$out/.shot.js" <<EOF
(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let n = 0; n < 240 && document.getElementById("splash"); n++) await w(500);
  await w(3000);
  const d = window.ardudwyDebug, c = d.controls;
  d.clock().minutes = 720;
  c.respawn($x, $z); await w(800); c.look($yaw, -0.1); await w(1500);
  const key = async (code, ms) => { window.dispatchEvent(new KeyboardEvent("keydown", { code })); await w(ms); window.dispatchEvent(new KeyboardEvent("keyup", { code })); };
  if ($enter) { await key("KeyW", 5000); await w(200); await key("KeyE", 100); await w(2500); c.look($yaw + ($enter === 2 ? Math.PI : 0), -0.1); await w(1500); }
  return document.getElementById("splash") ? "splash" : "ok"; })()
EOF
  for try in 1 2 3; do
    said=$(node ports/core/js/chrome.mjs "$CHROME" "$PROFILE" "http://127.0.0.1:$PORT/" "$out/.shot.js" "$out/w$k-$view.jpg" 2> /dev/null | tail -1)
    [ "$said" = "ok" ] && break
  done
done < "$out/.shots"
echo "doorsheet: web done"
# the sheet: per door, web above native, outside / inside / inside facing out
node -e '
  const { doors } = JSON.parse(require("fs").readFileSync("ports/doors.json", "utf8"));
  const views = ["outside", "inside", "inside-out"];
  const rows = doors.map((d, k) => `<h2>${k}: ${d.what} ${d.name ? "(" + d.name + ")" : ""} <small>building ${d.building}, door ${d.door.join(", ")}</small></h2>
<div class="row">${views.map((v) => `<figure><img src="w${k}-${v}.jpg"><figcaption>web: ${v}</figcaption></figure>`).join("")}</div>
<div class="row">${views.map((v) => `<figure><img src="n${k}-${v}.png"><figcaption>native: ${v}</figcaption></figure>`).join("")}</div>`).join("\n");
  require("fs").writeFileSync(process.argv[1] + "/index.html", `<!doctype html><meta charset="utf-8"><title>Ardudwy: the door sheet</title>
<style>body{font:14px system-ui;background:#111;color:#ddd;margin:16px}.row{display:flex;gap:8px;margin-bottom:6px}figure{margin:0;flex:1}img{width:100%;display:block}h2{font-size:15px;margin:18px 0 6px}small{color:#888;font-weight:normal}</style>
<h1>Ardudwy: the doors, outside and in, web and native</h1>
${rows}`);
' "$out"
echo "door sheet: $out/index.html"
