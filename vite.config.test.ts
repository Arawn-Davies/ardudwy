import { expect, test } from "vitest";
import config from "./vite.config";

test("the dev server doesn't watch the built world, the pipeline's caches or the ports' builds", () => {
  // Vite polls every file it watches: with the whole map built (public/world, data/cache, ports/build and the
  // scratch under .superpowers: 200,000 files) it spent four cores on it and served the world at 100 KB/s
  const ignored = (config as { server?: { watch?: { ignored?: (p: string) => boolean } } }).server?.watch?.ignored;
  expect(typeof ignored).toBe("function");
  const root = "/home/someone/ardudwy";
  for (const p of ["/public/regions/gogledd-cymru/tiles/0_2/height.bin", "/data/cache/dtm.vrt", "/ports/build/world", "/.superpowers/sdd/x", "/pipeline/data/osm-harlech.json"]) {
    expect(ignored!(root + p), p).toBe(true);
  }
  for (const p of ["/src/main.ts", "/index.html", "/public/textures/grass.jpg"]) expect(ignored!(root + p), p).toBe(false);
});

test("the test run leaves out the scratch under .superpowers (probes against a world that moves)", () => {
  const exclude = (config as { test?: { exclude?: string[] } }).test?.exclude ?? [];
  expect(exclude).toContain(".superpowers/**");
  expect(exclude).toContain("**/node_modules/**");
});
