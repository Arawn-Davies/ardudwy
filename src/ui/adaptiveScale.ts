/** A slow feedback loop for GPU-bound scenes. A few loading hitches cannot
 * trigger a resize. Recover one step at a time after several steady seconds. */
export function adaptiveScale() {
  let step = 10, elapsed = 0, late = 0, samples = 0, steady = 0;
  const clear = () => { elapsed = late = samples = 0; };
  return {
    reset() {
      clear();
      steady = 0;
      step = 10;
    },
    frame(ms: number, target: 30 | 60) {
      if (!(ms > 0 && ms < 100)) return step / 10;
      elapsed += ms;
      samples++;
      if (ms > 1000 / target + 3) late++;
      if (elapsed >= 1500) {
        if (late > samples * 0.22) {
          step = Math.max(7, step - 1);
          steady = 0;
        } else if (late <= samples * 0.05) {
          if (++steady >= 5) {
            step = Math.min(10, step + 1);
            steady = 0;
          }
        } else steady = 0;
        clear();
      }
      return step / 10;
    },
  };
}
