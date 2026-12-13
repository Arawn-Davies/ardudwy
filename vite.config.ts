import fs from "node:fs";
import { defineConfig } from "vitest/config";

// HTTPS for playing from other devices (Edge on Windows or Xbox only lets a page use a controller over a
// secure connection): point ARDUDWY_CERTS at a folder holding key.pem and cert.pem (see docs/building.md)
const certs = process.env.ARDUDWY_CERTS;
const https = certs ? { key: fs.readFileSync(`${certs}/key.pem`), cert: fs.readFileSync(`${certs}/cert.pem`) } : undefined;

export default defineConfig({
  base: "./",
  server: { https },
  preview: { https },
  test: { environment: "node" },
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
