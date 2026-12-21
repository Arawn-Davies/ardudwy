// What three.js holds (geometries, textures) and the JS heap, at Harlech, then after each of three trips to Bala and
// back: each trip lays the sectors out twice. Steady counts mean what each re-layout replaces is let go.
(async () => {
  navigator.getGamepads = () => [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 120 && !window.ardudwyDebug; i++) await wait(500);
  const d = window.ardudwyDebug;
  await wait(6000);
  const heap = () => { window.gc?.(); window.gc?.(); return Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6); };
  const held = () => ({ geometries: d.renderer.info.memory.geometries, textures: d.renderer.info.memory.textures, heapMB: heap() });
  const out = [held()];
  for (let trip = 0; trip < 3; trip++) {
    d.controls.respawn(33000, -3500);
    await wait(12000);
    d.controls.respawn(100, 100);
    await wait(12000);
    out.push(held());
  }
  // (geometries after the last trip no more than after the first, give or take what's near you)
  const ok = out[3].geometries <= out[1].geometries * 1.05 && out[3].textures <= out[1].textures * 1.05;
  return JSON.stringify({ ok, out });
})()
