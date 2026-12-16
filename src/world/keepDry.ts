/**
 * Keeps a car out of the water (web and port alike): a move that would put it in the wet goes back to its last
 * dry spot; stranded in water already (a surge), it may only go shallower. A different car (new, stolen,
 * summoned, loaded) starts its last dry spot where it is, not where the last car was (a stolen car by the
 * reservoir, its last dry spot down in the town, the reservoir higher: "shallower", it drove in).
 */
export function createDryKeeper() {
  let car: object | undefined;
  let last = { x: 0, z: 0 };
  return (forCar: { x: number; z: number }, clear: { x: number; z: number }, wet: (x: number, z: number) => boolean, ground: (x: number, z: number) => number): { x: number; z: number } => {
    if (forCar !== car) {
      car = forCar;
      last = { x: forCar.x, z: forCar.z };
    }
    if (wet(clear.x, clear.z) && (!wet(last.x, last.z) || ground(clear.x, clear.z) < ground(last.x, last.z) - 0.01)) return { ...last };
    last = { x: clear.x, z: clear.z };
    return clear;
  };
}
