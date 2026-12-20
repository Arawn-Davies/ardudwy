(async () => {
  navigator.getGamepads = () => [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 120 && !window.ardudwyDebug; i++) await wait(500);
  const d = window.ardudwyDebug;
  await wait(6000);
  const count = () => { let n = 0; d.scene.traverse((o) => { if (o.name && o.name.startsWith("clutter:")) n += o.instanceMatrix.count; }); return n; };
  const out = { start: count() };
  d.controls.respawn(3000, 0); // (far enough east for a sector to come, none to go: 4 km held, let go 8 km on)
  await wait(15000);
  out.moved = count();
  d.controls.respawn(100, 100);
  await wait(15000);
  out.back = count();
  // (placed, not drawn: each kind's instances drawn are only those near you)
  out.ok = out.moved >= out.start * 0.9 && out.back >= out.start * 0.9;
  return JSON.stringify(out);
})()
