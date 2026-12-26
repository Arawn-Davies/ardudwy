import type { Aircraft } from "./flight";
import { engineCount } from "./birds";

export function instruments(a: Aircraft) {
  const speed = Math.round(Math.abs(a.speed)*1.94384);
  const altitude = Math.round(a.y*3.28084);
  const heading = ((Math.round(-a.heading*180/Math.PI)%360)+360)%360;
  const climb = Math.round(a.climb*196.85/10)*10;
  const failed = a.failed ?? 0, engines = engineCount(a);
  return {
    gear: (a.kind ?? "light") === "light" ? "FIXED GEAR" : "X / G  GEAR " + (a.gearUp ? "UP" : "DN"),
    roll: a.roll, pitch: a.pitch,
    speed: speed+" KT", altitude: altitude+" FT",
    heading: "HDG "+String(heading).padStart(3,"0"),
    climb: (climb>0?"+":"")+climb+" FPM",
    status: [a.caught && "SNAG", a.stalled && "STALL", failed > 0 && "ENG "+(engines-failed)+"/"+engines].filter(Boolean).join("  ") ||
      "THR "+Math.round(a.throttle*100)+"%",
    alert: !!(a.caught || a.stalled || failed),
  };
}

export function flightDisplay() {
  const el = document.createElement("canvas");
  el.width = 660;
  el.height = 204;
  el.hidden = true;
  el.style.cssText = "position:fixed;bottom:18px;left:50%;transform:translateX(-50%);width:330px;height:auto;pointer-events:none";
  document.body.appendChild(el);
  const c = el.getContext("2d")!;
  c.scale(2,2);
  c.translate(165,51);
  c.textAlign = "center";
  c.font = "bold 13px ui-monospace,monospace";
  return (a: Aircraft | undefined, scale: number) => {
    el.hidden = !a;
    if (!a) return;
    el.style.width = Math.min(330,window.innerWidth/scale-12)+"px";
    const f = instruments(a);
    c.clearRect(-165,-51,330,102);
    c.fillStyle = "rgba(10,18,27,0.86)";
    c.fillRect(-165,-51,330,102);
    c.save();
    c.beginPath();
    c.arc(0,0,42,0,Math.PI*2);
    c.clip();
    c.rotate(-f.roll);
    const y = Math.max(-42,Math.min(42,f.pitch*77));
    c.fillStyle = "#3976aa";
    c.fillRect(-44,-44,88,88);
    c.fillStyle = "#88532e";
    c.fillRect(-44,y,88,88);
    c.fillStyle = "white";
    for (let k=-2;k<=2;k++) {
      const width = k === 0 ? 88 : 20;
      c.fillRect(-width/2,y+k*13.44-0.8,width,1.6);
    }
    c.restore();
    c.fillStyle = "#ffd44c";
    for (const x of [-26,6]) c.fillRect(x,-1.5,20,3);
    c.fillRect(-2,-2,4,4);
    c.fillStyle = "#e7f4ff";
    c.fillText(f.speed,-104,-16);
    c.fillText(f.altitude,104,-16);
    c.fillText(f.heading,-104,6);
    c.fillText(f.climb,104,6);
    c.fillText(f.gear,-104,30,115);
    c.fillStyle = f.alert ? "#ff8763" : "#8cddc2";
    c.fillText(f.status,104,30,115);
  };
}
