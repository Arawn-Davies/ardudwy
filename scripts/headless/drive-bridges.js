(async () => {
  navigator.getGamepads = () => [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 120 && !window.ardudwyDebug; i++) await wait(500);
  const d = window.ardudwyDebug;
  if (!d) return "not loaded";
  await wait(4000);
  const DRIVABLE = new Set(["trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "service", "living_street"]);
  const only = (new URLSearchParams(location.search).get("only") || "").split(",").filter(Boolean);
  // every bridge in the map (the game holds only the sectors near you: read them from the region's own list)
  const everyRoad = (await (await fetch("regions/gogledd-cymru/roads.json")).json()).roads;
  const bridges = everyRoad.filter((r) => r.bridge && DRIVABLE.has(r.kind) && (!only.length || only.includes(r.id)));
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  const results = [];
  if (new URLSearchParams(location.search).get("trace")) window.TRACE = [];
  for (const r of bridges) {
    const p = r.points, n = p.length / 2;
    const dir = (i, j) => { const dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const [sx, sz] = dir(0, 1), [ex, ez] = dir(n - 2, n - 1);
    // the lead-in and the lead-out along the roads joining it (straight on where none does), 25 m each
    const all = everyRoad.filter((q) => q.id !== r.id && DRIVABLE.has(q.kind));
    const along = (x, z, fx, fz) => {
      for (const q of all) {
        const qp = q.points, m = qp.length / 2;
        for (const [first, step] of [[0, 1], [m - 1, -1]]) {
          if (Math.hypot(qp[first * 2] - x, qp[first * 2 + 1] - z) > 1.5) continue;
          const out = [];
          let k = first, run = 0, px = x, pz = z;
          while (run < 25 && k + step >= 0 && k + step < m) {
            k += step;
            run += Math.hypot(qp[k * 2] - px, qp[k * 2 + 1] - pz);
            px = qp[k * 2]; pz = qp[k * 2 + 1];
            out.push([px, pz]);
          }
          if (out.length) return out;
        }
      }
      return [[x + fx * 20, z + fz * 20]];
    };
    const lead = along(p[0], p[1], -sx, -sz).reverse();
    const route = [...lead];
    for (let i = 0; i < n; i++) route.push([p[i * 2], p[i * 2 + 1]]);
    route.push(...along(p[(n - 1) * 2], p[(n - 1) * 2 + 1], ex, ez));
    const onSpan = (x, z) => { for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2)); if (Math.hypot(p[i] + dx * t - x, p[i + 1] + dz * t - z) < r.width / 2) return true; } return false; };
    const [x0, z0] = route[0];
    const h0 = Math.atan2(-(route[1][0] - x0), -(route[1][1] - z0));
    d.controls.respawn(x0 + 3, z0 + 3);
    // (the ground round it streamed in, and its sector held: the bridge among the roads the game has)
    for (let k = 0; k < 60 && !d.roads().some((q) => q.id === r.id); k++) await wait(500);
    await wait(2500);
    d.controls.parkCarAt(x0, z0, h0);
    await wait(300);
    d.controls.enterCar();
    await wait(500);
    let leg = 1, worst = Infinity, lowest = Infinity, onIt = 0, moved = 0, last = null, t = 0;
    key("keydown", "KeyW");
    const length = route.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - route[i - 1][0], q[1] - route[i - 1][1]) : 0), 0);
    const limit = 4000 + length / 6 * 1000;
    while (t < limit && leg < route.length) {
      await wait(50); t += 50;
      const c = d.controls.car();
      if (!c) break;
      while (leg < route.length && Math.hypot(route[leg][0] - c.x, route[leg][1] - c.z) < 4) leg++;
      if (leg < route.length) { c.heading = Math.atan2(-(route[leg][0] - c.x), -(route[leg][1] - c.z)); c.steerAngle = 0; }
      if (c.speed > 9) key("keyup", "KeyW"); else key("keydown", "KeyW");
      if (last) moved += Math.hypot(c.x - last.x, c.z - last.z);
      last = { x: c.x, z: c.z };
      if (window.TRACE) window.TRACE.push([Math.round(t), +c.x.toFixed(1), +c.z.toFixed(1), +c.y.toFixed(2), +d.groundHeight(c.x, c.z).toFixed(2), +c.speed.toFixed(1), +(c.vy ?? 0).toFixed(2)]);
      if (onSpan(c.x, c.z)) { onIt++; const deck = d.groundHeight(c.x, c.z); worst = Math.min(worst, c.y - deck); lowest = Math.min(lowest, c.y); }
    }
    key("keyup", "KeyW");
    const c = d.controls.car();
    results.push({ id: r.id, kind: r.kind, crossed: leg >= route.length, onIt, moved: Math.round(moved), worst: Number.isFinite(worst) ? +worst.toFixed(2) : null, lowest: Number.isFinite(lowest) ? +lowest.toFixed(1) : null, at: c ? [Math.round(c.x), Math.round(c.z), +c.y.toFixed(1)] : null });
    d.controls.respawn(x0, z0);
    await wait(300);
  }
  return JSON.stringify(window.TRACE ? { results, trace: window.TRACE } : results);
})()
