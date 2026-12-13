// The world bake (bake.ts) as one Node script: `npx vite build --config ports/core/js/bake.config.ts`
// writes ports/build/bake.mjs.
import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  publicDir: false,
  build: {
    outDir: resolve(import.meta.dirname, "../../build"),
    emptyOutDir: false,
    target: "node20",
    minify: false,
    ssr: resolve(import.meta.dirname, "bake.ts"),
    rollupOptions: { output: { entryFileNames: "bake.mjs" } },
  },
  ssr: { noExternal: true },
});
