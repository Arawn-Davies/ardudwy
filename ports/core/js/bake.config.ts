// The world bake (bake.ts) as one Node script: `npx vite build --config ports/core/js/bake.config.ts`
// writes ports/build/bake.mjs.
import { defineConfig } from "vite";
import { relative, resolve } from "node:path";

export default defineConfig({
  plugins: [{
    name: "bake-dependencies",
    generateBundle() {
      const files = [...this.getModuleIds()].filter((id) => id.startsWith(process.cwd() + "/") && !id.includes("/node_modules/"))
        .map((id) => relative(process.cwd(), id.split("?")[0]));
      this.emitFile({ type: "asset", fileName: "bake-inputs.json", source: JSON.stringify([...new Set(files)].sort()) });
    },
  }],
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
