// The game's shared rules (src/shared/port.ts and what it uses) as one script for QuickJS on the
// Switch: `npx vite build --config ports/core/js/vite.config.ts` writes ports/build/logic.js.
import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  publicDir: false, // the bundle only: not the web game's public/ (the world data)
  build: {
    outDir: resolve(import.meta.dirname, "../../build"),
    emptyOutDir: false,
    target: "es2020",
    minify: false,
    lib: { entry: resolve(import.meta.dirname, "../../../src/shared/port.ts"), name: "Game", formats: ["iife"], fileName: () => "logic.js" },
  },
});
