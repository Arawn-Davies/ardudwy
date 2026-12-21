/**
 * The signalling: how far each train may run this step, so that two trains are never seen meeting outside a
 * passing loop. The line is single track but for its loops (Harlech's, Porthmadog's). The rules:
 * - **Follow.** A train keeps FOLLOW_GAP behind the one ahead going its way, seen or not.
 * - **Wait in a loop.** A train in (or coming up to) a loop, with an oncoming train in sight on the single line
 *   beyond it, waits at the loop's far junction until that train is in the loop.
 * - **One each way in sight.** A second train going the same way waits short of the edge of sight.
 * - **Hold.** Two trains heading at each other with no loop between them, the stretch between them in sight:
 *   the one out of sight stands where it is (both out of sight: the later service).
 * - **Resolve.** Both in sight already (a jump, a teleport): the later service is moved back out of sight.
 * Out of sight, nothing but the following gap is kept: what isn't seen can't be seen to go wrong.
 */
import { type Railway, type Train, nearestAlong, trackAt } from "./railway";
import { CAR_LENGTH } from "./trainService";

/** Metres, centre to centre: the nearest a train comes behind another going its way. */
export const FOLLOW_GAP = 600;
/** Metres from the viewer: what's in sight. */
export const SIGHT = 2000;
/** Metres short of a loop's far junction that a train waiting in it stands. */
export const LOOP_MARGIN = 30;
/** Metres short of the edge of sight that a second train going the same way is stood (one each way in sight). */
export const SIGHT_EDGE = 50;
/** Metres beyond the edge of sight within which a train coming at one in sight on single track is held. */
export const HOLD_REACH = 1500;
/** Metres past the edge of sight that a train moved out of it is put. */
const OUT_OF_SIGHT = 100;

/** A train running, and its service's departure (game minutes): the later one gives way. */
export type Running = { t: Train; order: number };

/** The stretch of line (as `along`) within SIGHT of the viewer; undefined with no viewer, or one far from the line. */
export function sightWindow(r: Railway, viewer: { x: number; z: number } | undefined): [number, number] | undefined {
  if (!viewer) return undefined;
  const v = nearestAlong(r, viewer.x, viewer.z);
  const p = trackAt(r, v);
  const d = Math.hypot(viewer.x - p.x, viewer.z - p.z);
  if (d > SIGHT) return undefined;
  const half = Math.sqrt(SIGHT * SIGHT - d * d);
  return [Math.max(0, v - half), Math.min(r.length, v + half)];
}

const overlaps = (a: number, b: number, w: [number, number] | undefined) => !!w && Math.max(a, b) >= w[0] && Math.min(a, b) <= w[1];
const inside = (a: number, w: [number, number] | undefined) => !!w && a >= w[0] && a <= w[1];
/** The tighter of two limits for a train running `dir`. */
const tighter = (dir: 1 | -1, a: number | undefined, b: number) => (a === undefined ? b : dir === 1 ? Math.min(a, b) : Math.max(a, b));

/** An oncoming pair heading at each other (not yet passed): the up train (dir 1) below the down train. */
const approaching = (a: Train, b: Train) => a.dir !== b.dir && (a.dir === 1 ? a.along < b.along : b.along < a.along);

/** Whether a train placed at `t` would be a second going its way in sight (one each way in sight). */
export function crowdsSight(t: Train, others: Train[], window: [number, number] | undefined): boolean {
  return inside(t.along, window) && others.some((o) => o !== t && o.dir === t.dir && inside(o.along, window));
}

/**
 * Whether two trains are a meeting in sight: heading at each other on single track (no loop between them),
 * the stretch between them in sight. A train being placed mustn't make one.
 */
export function meetingInSight(r: Railway, a: Train, b: Train, window: [number, number] | undefined): boolean {
  if (!approaching(a, b)) return false;
  const lo = Math.min(a.along, b.along), hi = Math.max(a.along, b.along);
  return !loopBetween(r, lo, hi) && overlaps(lo, hi, window);
}

/**
 * Whether a loop lies between the up train at `lo` and the down train at `hi` that they can still meet in:
 * neither has gone past where it would wait in it.
 */
const loopBetween = (r: Railway, lo: number, hi: number) => r.loops.some((l) => lo <= l.to - LOOP_MARGIN && hi >= l.from + LOOP_MARGIN);

/**
 * For each train, the `along` it may run to (its signal), or undefined for none. A train held where it
 * stands has its own `along`: the caller stands it still.
 */
export function limits(r: Railway, trains: Running[], window: [number, number] | undefined): (number | undefined)[] {
  const out: (number | undefined)[] = trains.map(() => undefined);
  const loops = [...r.loops].sort((a, b) => a.from - b.from);
  trains.forEach(({ t }, i) => {
    // 1. follow: FOLLOW_GAP behind the nearest train ahead going this way
    let ahead: Train | undefined;
    for (const { t: o } of trains) {
      if (o === t || o.dir !== t.dir || (o.along - t.along) * t.dir <= 0) continue;
      if (!ahead || Math.abs(o.along - t.along) < Math.abs(ahead.along - t.along)) ahead = o;
    }
    if (ahead) out[i] = tighter(t.dir, out[i], ahead.along - t.dir * FOLLOW_GAP);

    // 2. wait in a loop: the loop it's in, or the next ahead, with an oncoming train on the single line beyond
    if (!window) return;
    const k = t.dir === 1 ? loops.findIndex((l) => l.to > t.along) : loops.map((l) => l.from < t.along).lastIndexOf(true);
    const L = loops[k];
    if (!L) return;
    const far = t.dir === 1 ? L.to : L.from;
    const wait = far - t.dir * LOOP_MARGIN;
    if ((wait - t.along) * t.dir < 0) return; // (already past where it'd wait: out on the single line)
    // the single line beyond: up to the next loop, or the line's end; and the loop's own far end, where a
    // train coming in isn't yet wholly inside it
    const beyond = t.dir === 1 ? (loops[k + 1]?.from ?? r.length) : (loops[k - 1]?.to ?? 0);
    const lo = Math.min(far - t.dir * CAR_LENGTH, beyond), hi = Math.max(far - t.dir * CAR_LENGTH, beyond);
    // (only one in sight: one out of sight is held by rule 3, and goes on past when it's stood a while)
    const meets = trains.some(({ t: o }) => o.dir !== t.dir && o.along >= lo && o.along <= hi && inside(o.along, window));
    if (meets) out[i] = tighter(t.dir, out[i], wait);
  });

  // 4. one each way in sight: a second train going the same way waits short of the edge of sight (so the
  // two in sight always meet in a loop, never locked in it; the service caller jumps a held one on past)
  if (window) {
    trains.forEach(({ t }, i) => {
      const coming = t.dir === 1 ? t.along < window[0] : t.along > window[1];
      if (!coming || !trains.some(({ t: o }) => o !== t && o.dir === t.dir && inside(o.along, window))) return;
      const edge = t.dir === 1 ? window[0] - SIGHT_EDGE : window[1] + SIGHT_EDGE;
      out[i] = tighter(t.dir, out[i], (edge - t.along) * t.dir <= 0 ? t.along : edge);
    });
  }

  // 3. hold: an oncoming pair with no loop between them, the stretch between them in sight
  if (window) {
    for (let i = 0; i < trains.length; i++) {
      for (let j = i + 1; j < trains.length; j++) {
        const a = trains[i], b = trains[j];
        if (!approaching(a.t, b.t)) continue;
        const lo = Math.min(a.t.along, b.t.along), hi = Math.max(a.t.along, b.t.along);
        if (loopBetween(r, lo, hi) || !overlaps(lo, hi, window)) continue;
        const ia = inside(a.t.along, window), ib = inside(b.t.along, window);
        if (ia && ib) continue; // (both in sight: resolve's)
        const held = ia ? j : ib ? i : a.order >= b.order ? i : j;
        // (one in sight holds only a train coming up to the edge of sight: one miles off couldn't get there
        // before it's gone, and held there it'd stand for nothing, then be put on past unseen)
        const h = trains[held].t.along;
        if ((ia || ib) && (h < window[0] - HOLD_REACH || h > window[1] + HOLD_REACH)) continue;
        out[held] = h;
      }
    }
  }
  return out;
}

/**
 * Both trains of an oncoming pair in sight on single track, no loop between (after a jump), or two passing
 * through each other caught in sight (you moved fast): the later service is moved back along its run to just
 * out of sight and stood still. Returns those that would be
 * moved back past the line's end, for the caller to retire.
 */
export function resolve(r: Railway, trains: Running[], window: [number, number] | undefined): number[] {
  const gone: number[] = [];
  if (!window) return gone;
  for (let i = 0; i < trains.length; i++) {
    for (let j = i + 1; j < trains.length; j++) {
      const a = trains[i], b = trains[j];
      if (a.t.dir === b.t.dir || !inside(a.t.along, window) || !inside(b.t.along, window)) continue;
      const lo = Math.min(a.t.along, b.t.along), hi = Math.max(a.t.along, b.t.along);
      if (approaching(a.t, b.t)) {
        if (loopBetween(r, lo, hi)) continue;
      } else if (hi - lo >= 2 * CAR_LENGTH || r.loops.some((l) => l.from <= lo && l.to >= hi)) continue; // (passed and clear, or each on its own road in a loop)
      const k = a.order >= b.order ? i : j;
      const t = trains[k].t;
      const back = t.dir === 1 ? window[0] - OUT_OF_SIGHT : window[1] + OUT_OF_SIGHT;
      if (back < 0 || back > r.length) {
        if (!gone.includes(k)) gone.push(k);
        continue;
      }
      t.along = back;
      t.speed = 0;
      t.at = undefined;
      t.waiting = 0;
    }
  }
  return gone;
}
