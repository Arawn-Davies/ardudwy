#!/usr/bin/env node
// Leicestershire's own houses and gardens (regions/leicestershire: cut once, by hand, for one neighbourhood) fitted to
// the houses its map has now: a house put in where the map has one since is taken out, each garden starts at its
// house's wall and stops at the next, and one nobody could walk out of goes. Run it after the region's houses change:
//   node scripts/fit-gardens.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const dir = "regions/leicestershire", read = (f) => JSON.parse(readFileSync(f, "utf8"));
const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
try {
  const { SAME_HOUSE, builtShare, fitGardens, houseAt } = await vite.ssrLoadModule("/src/world/gardenFit.ts");
  const mapped = read(`public/${dir}/buildings.json`).buildings.map((b) => b.points);
  const infill = read(`${dir}/west-knighton.json`), rows = read(`${dir}/gardens.json`);
  const inMapped = houseAt(mapped);
  const kept = infill.filter((b) => builtShare(b.points, inMapped) <= SAME_HOUSE);
  const fitted = fitGardens(rows, [...mapped, ...kept.map((b) => b.points)]);
  writeFileSync(`${dir}/west-knighton.json`, JSON.stringify(kept));
  writeFileSync(`${dir}/gardens.json`, JSON.stringify(fitted));
  console.log(`houses put in ${infill.length} -> ${kept.length}; gardens ${rows.length} -> ${fitted.length}`);
} finally {
  await vite.close();
}
