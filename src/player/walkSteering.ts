// A tap starts with a lateral step. Sustained pressure curves the stride
// forward, with a wider turning radius when already walking forwards.
export function createWalkSteering() {
  let direction = 0, weight = 0;
  return (side: number, right: number, forward: number, dt: number) => {
    const sign = Math.sign(side * (forward < 0 ? -1 : 1));
    if (sign !== direction || !right) weight = 0;
    direction = sign;
    if (!side || !right) return {yaw:0, right, forward};

    // Integrate the exponential ramp so a given press turns by the same
    // amount at 30 and 60 fps. Releasing the key stops yaw immediately.
    const rise = 0.14;
    const gain = (1-weight) * -Math.expm1(-dt/rise);
    const yaw = -sign * (forward ? 0.82 : 1.25) * (dt-rise*gain);
    weight += gain;
    const lateral = right / Math.max(1,Math.hypot(right,forward)) * (1 - 0.82*weight);
    const length = Math.min(1,Math.hypot(right,forward));
    const ahead = Math.sqrt(Math.max(0,length*length-lateral*lateral));
    return {yaw, right:lateral, forward:forward<0 ? -ahead : ahead};
  };
}
