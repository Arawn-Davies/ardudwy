/**
 * The game's rules for the Switch port, which runs this bundle in QuickJS and does only the drawing,
 * the input and the file loading in C++. Everything here is the web game's own code (the walker, the
 * follow camera, the place names, the language, the look), so the two versions can't drift apart.
 * Plain numbers and objects in and out: nothing here touches the DOM or draws.
 */
import { followCamera, stepWalker, type Walker } from "../player/walker";
import { districtAt, parsePlaces, type Places } from "../world/districts";
import { t, useLang, type Lang } from "../ui/lang";
import { wastedWord } from "../ui/wasted";
import * as look from "./look";

export { look };

/** The ground under (x, z), from the C++ side (the same heights the web game uses). */
export type FloorAt = (x: number, z: number) => number;

/** What the controller says this frame: the left stick to move, the right to look. */
export type PadInput = { moveX: number; moveY: number; lookX: number; lookY: number; run: boolean; jump: boolean };

export type View = {
  /** Where your feet are. */
  x: number;
  y: number;
  z: number;
  /** Which way you face (0 north, positive left) and look (positive up). */
  yaw: number;
  pitch: number;
  /** The camera: where it is and what it looks at. */
  camera: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  /** The name of where you are, in the chosen language. */
  place: string;
};

const LOOK_SPEED = 2.4; // radians a second at full stick
const CAMERA_DISTANCE = 4.5;
const HEAD = 1.5;

export function createPlayer(x: number, z: number, floorAt: FloorAt, placesJson: unknown, language: Lang = "en") {
  useLang(language);
  const places: Places = parsePlaces(placesJson);
  const walker: Walker = { pos: { x, y: floorAt(x, z), z } as Walker["pos"], vy: 0, grounded: true };
  let yaw = 0;
  let pitch = -0.15;
  return {
    /** Advance `dt` seconds with this frame's controller input, and say where everything is. */
    step(pad: PadInput, dt: number): View {
      yaw -= pad.lookX * LOOK_SPEED * dt;
      pitch = Math.max(-1.2, Math.min(0.6, pitch - pad.lookY * LOOK_SPEED * dt));
      stepWalker(walker, { forward: -pad.moveY, right: pad.moveX, run: pad.run, jump: pad.jump }, yaw, dt, floorAt);
      const cam = followCamera(walker.pos, yaw, pitch, CAMERA_DISTANCE);
      // never under the ground
      cam.y = Math.max(cam.y, floorAt(cam.x, cam.z) + 0.4);
      const p = walker.pos;
      return {
        x: p.x,
        y: p.y,
        z: p.z,
        yaw,
        pitch,
        camera: { x: cam.x, y: cam.y, z: cam.z },
        target: { x: p.x, y: p.y + HEAD, z: p.z },
        place: t(districtAt(places, p.x, p.z, p.y)),
      };
    },
  };
}

/** A word for going down, in the chosen language. */
export const goneDown = (r: number, language: Lang) => wastedWord(r, language);
