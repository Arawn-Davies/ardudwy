import fs from "node:fs";
import { configDefaults, defineConfig } from "vitest/config";

// HTTPS for playing from other devices (Edge on Windows or Xbox only lets a page use a controller over a
// secure connection): point ARDUDWY_CERTS at a folder holding key.pem and cert.pem (see docs/building.md)
const certs = process.env.ARDUDWY_CERTS;
const https = certs ? { key: fs.readFileSync(`${certs}/key.pem`), cert: fs.readFileSync(`${certs}/cert.pem`) } : undefined;

// Vite polls every file it watches: the built world, the pipeline's caches, the ports' builds and the scratch
// under .superpowers are data, 200,000 files with the whole map built, and watching them took four cores and
// served the world at 100 KB/s. (A function: the watcher takes no globs.)
const UNWATCHED = ["/public/regions/", "/data/", "/pipeline/", "/ports/", "/.superpowers/"];
const unwatched = (p: string) => UNWATCHED.some((d) => `${p.replaceAll("\\", "/")}/`.includes(d));

export default defineConfig({
  base: "./",
  server: { https, watch: { ignored: unwatched } },
  preview: { https },
  // (not the scratch under .superpowers: probes against a built world that moves)
  // (the castle and room sweeps read the baked world's solids and decks whole: a county's are hundreds of MB)
  test: { environment: "node", exclude: [...configDefaults.exclude, ".superpowers/**"], execArgv: ["--max-old-space-size=8192"] },
  plugins: [
    {
      // a version.json stamped with the build time, so a running game can tell when a newer build is ready
      name: "ardudwy-version",
      apply: "build",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ built: new Date().toISOString() }) });
      },
    },
  ],
});
