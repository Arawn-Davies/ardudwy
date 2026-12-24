/**
 * The kinds of aircraft: a light single-engine high-wing, a narrow-body twin-jet airliner (737-sized)
 * and a wide-body tri-jet (DC-10-sized). Their performance, in game terms: top speed is where thrust
 * and drag balance (√(thrust / drag)), the jets' about 440 knots. And two fast jets of no particular air force:
 * a swept-wing fighter, quick and nimble, and a jump jet that lifts straight off and hovers on its nozzles.
 */
export type AircraftKind = "light" | "twinjet" | "trijet" | "fighter" | "jumpjet";

export type AircraftType = {
  kind: AircraftKind;
  /** What it's called on screen. */
  name: string;
  /** m/s² at full throttle. */
  thrust: number;
  /** Per metre: speed² × drag. */
  drag: number;
  /** m/s² rolling on the wheels. */
  rolling: number;
  /** m/s² braking on the ground (S held, throttle closed). */
  brake: number;
  /** m/s: fast enough to lift off. */
  liftOff: number;
  /** m/s: below this it won't hold its height. */
  stall: number;
  rollRate: number;
  maxRoll: number;
  pitchRate: number;
  maxPitch: number;
  yawRate: number;
  /** The arrow keys' own rates, rad/s, quicker than the stick's: turning (level, leaning into it) and lifting the nose. */
  arrowTurn: number;
  arrowTilt: number;
  /** Metres from the ground to its middle, on its wheels. */
  gear: number;
  /** Metres: wingspan and length. */
  span: number;
  length: number;
  /** Passing flights: cruising speed (m/s), climb (m/s), turn (rad/s), height (m). */
  cruise: number;
  climb: number;
  turn: number;
  cruiseHeight: number;
  /**
   * A jump jet's nozzles: m/s² straight up at full throttle (more than gravity), turned down when it's slow,
   * so it lifts off from a standstill and hovers; set only for one that can.
   */
  hover?: number;
};

const KNOT = 0.5144; // m/s
const topSpeedDrag = (thrust: number, knots: number) => thrust / (knots * KNOT) ** 2;

export const AIRCRAFT: Record<AircraftKind, AircraftType> = {
  light: {
    kind: "light", name: "light aircraft",
    thrust: 7, drag: topSpeedDrag(7, 140), rolling: 0.4, brake: 2,
    liftOff: 28, stall: 22, rollRate: 1.4, maxRoll: 1.1, pitchRate: 0.8, maxPitch: 0.6, yawRate: 0.25, arrowTurn: 1, arrowTilt: 1.4,
    gear: 1.2, span: 11, length: 8,
    cruise: 48, climb: 6, turn: 0.22, cruiseHeight: 300,
  },
  twinjet: {
    kind: "twinjet", name: "twin-jet airliner",
    thrust: 3.4, drag: topSpeedDrag(3.4, 440), rolling: 0.3, brake: 3,
    liftOff: 75, stall: 60, rollRate: 0.6, maxRoll: 0.8, pitchRate: 0.35, maxPitch: 0.45, yawRate: 0.08, arrowTurn: 0.5, arrowTilt: 0.7,
    gear: 2.6, span: 34, length: 33,
    cruise: 150, climb: 12, turn: 0.06, cruiseHeight: 1500,
  },
  trijet: {
    kind: "trijet", name: "tri-jet wide-body",
    // (more thrust than it was, 2.9: it took a mile and a half of runway to get going; its top speed is the same)
    thrust: 4.5, drag: topSpeedDrag(4.5, 440), rolling: 0.3, brake: 2.6,
    liftOff: 84, stall: 68, rollRate: 0.45, maxRoll: 0.7, pitchRate: 0.3, maxPitch: 0.4, yawRate: 0.06, arrowTurn: 0.45, arrowTilt: 0.6,
    gear: 3.8, span: 50, length: 55,
    cruise: 160, climb: 10, turn: 0.045, cruiseHeight: 2000,
  },
  fighter: {
    kind: "fighter", name: "fighter jet",
    thrust: 25, drag: topSpeedDrag(25, 750), rolling: 0.3, brake: 4,
    liftOff: 75, stall: 55, rollRate: 4, maxRoll: 1.3, pitchRate: 1.6, maxPitch: 0.8, yawRate: 0.3, arrowTurn: 1.3, arrowTilt: 2.4,
    gear: 1.6, span: 10, length: 15,
    cruise: 250, climb: 40, turn: 0.2, cruiseHeight: 1200,
  },
  jumpjet: {
    kind: "jumpjet", name: "jump jet",
    thrust: 14, drag: topSpeedDrag(14, 560), rolling: 0.3, brake: 4,
    liftOff: 60, stall: 45, rollRate: 3, maxRoll: 1.2, pitchRate: 1.3, maxPitch: 0.8, yawRate: 0.5, arrowTurn: 1.3, arrowTilt: 2,
    gear: 1.5, span: 9.5, length: 14,
    cruise: 200, climb: 30, turn: 0.2, cruiseHeight: 1000,
    hover: 14,
  },
};

export const KINDS = Object.keys(AIRCRAFT) as AircraftKind[];
