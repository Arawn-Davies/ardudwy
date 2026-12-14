import { SLOTS, type Slot, WEAPONS } from "../combat/weapons";
import { wheelPick } from "../combat/weapons";
import { t } from "./lang";

/**
 * The weapon wheel: hold Q and it opens in the middle of the screen, one
 * segment per slot. Move the mouse towards a segment, scroll to change the
 * weapon in it, and let go of Q to take it up.
 */

const LABEL: Record<Slot, string> = { melee: "Melee", pistol: "Pistols", shotgun: "Shotguns", smg: "SMGs", rifle: "Rifles" };
const SIZE = 460;

export function createWheel() {
  const el = document.createElement("canvas");
  el.width = SIZE;
  el.height = SIZE;
  el.style.cssText = `position:fixed;left:50%;top:50%;width:${SIZE}px;height:${SIZE}px;transform:translate(-50%,-50%);display:none;pointer-events:none;z-index:15;`;
  document.body.appendChild(el);
  const c = el.getContext("2d")!;
  let dx = 0;
  let dy = 0;

  const draw = (slots: { slot: Slot; weapons: string[]; chosen?: string }[], current: string) => {
    const n = slots.length;
    const hover = wheelPick(dx, dy, n);
    c.clearRect(0, 0, SIZE, SIZE);
    const R = SIZE / 2 - 4;
    const r = 70;
    const cx = SIZE / 2;
    const cy = SIZE / 2;
    for (let i = 0; i < n; i++) {
      const s = slots[i];
      const a0 = -Math.PI / 2 + ((i - 0.5) * Math.PI * 2) / n + 0.02;
      const a1 = -Math.PI / 2 + ((i + 0.5) * Math.PI * 2) / n - 0.02;
      c.beginPath();
      c.arc(cx, cy, R, a0, a1);
      c.arc(cx, cy, r, a1, a0, true);
      c.closePath();
      const empty = s.weapons.length === 0;
      c.fillStyle = i === hover && !empty ? "rgba(230,190,70,.85)" : empty ? "rgba(20,20,20,.45)" : "rgba(20,24,28,.8)";
      c.fill();
      c.strokeStyle = "rgba(255,255,255,.35)";
      c.stroke();
      const mid = (a0 + a1) / 2;
      const tx = cx + Math.cos(mid) * (r + R) * 0.5;
      const ty = cy + Math.sin(mid) * (r + R) * 0.5;
      c.textAlign = "center";
      c.fillStyle = empty ? "rgba(255,255,255,.35)" : i === hover ? "#111" : "#fff";
      c.font = "bold 13px ui-monospace, Menlo, monospace";
      c.fillText(`${i + 1} ${t(LABEL[s.slot])}`, tx, ty - 12);
      c.font = "15px ui-monospace, Menlo, monospace";
      const w = WEAPONS.find((x) => x.id === s.chosen);
      c.fillText(empty ? "—" : t(w?.name ?? ""), tx, ty + 8);
      if (s.weapons.length > 1) {
        c.font = "12px ui-monospace, Menlo, monospace";
        c.fillText(t(`${s.weapons.indexOf(s.chosen ?? "") + 1} of ${s.weapons.length} · scroll`), tx, ty + 26);
      }
    }
    c.fillStyle = "rgba(10,10,10,.85)";
    c.beginPath();
    c.arc(cx, cy, r - 6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#fff";
    c.font = "bold 13px ui-monospace, Menlo, monospace";
    c.textAlign = "center";
    c.fillText(t(WEAPONS.find((x) => x.id === current)?.name ?? ""), cx, cy + 4);
  };

  return {
    open() {
      dx = 0;
      dy = 0;
      el.style.display = "block";
    },
    close() {
      el.style.display = "none";
    },
    isOpen: () => el.style.display !== "none",
    /** Move the pointer by (mx, my) pixels, kept within the wheel. */
    move(mx: number, my: number) {
      dx += mx;
      dy += my;
      const d = Math.hypot(dx, dy);
      if (d > 150) {
        dx = (dx / d) * 150;
        dy = (dy / d) * 150;
      }
    },
    /** The slot the pointer is over, if any. */
    hovered: (): Slot | undefined => {
      const i = wheelPick(dx, dy, SLOTS.length);
      return i === undefined ? undefined : SLOTS[i];
    },
    draw,
  };
}
