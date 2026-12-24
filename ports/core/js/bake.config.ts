// The world bake (bake.ts) as one Node script: `npx vite build --config ports/core/js/bake.config.ts`
// writes ports/build/bake.mjs.
import { createHash } from "node:crypto";
import { defineConfig, minifySync } from "vite";
import { relative, resolve } from "node:path";

// the bake's own code for the whole map once its blocks are done (bake.ts, JOIN): no block is made of it, nor of what
// only it uses
const JOIN = ["mapPng.ts", "mapRaster.ts", "solidsFile.ts", "bakeShards.ts", "joinSectors.ts"].map((f) => resolve(import.meta.dirname, f));

export default defineConfig({
  plugins: [{
    name: "bake-dependencies",
    // each source file the bake's made of, by a hash of its code as it's bundled: what the bake never calls is shaken
    // out and comments are dropped, so an edit to either isn't a change (bake.py: a change bakes the whole map again).
    // The packages (three.js) as one.
    generateBundle(_, bundle) {
      const code = new Map<string, string>();
      for (const c of Object.values(bundle)) if (c.type === "chunk") for (const [id, m] of Object.entries(c.modules)) code.set(id.split("?")[0], m.code ?? "");
      const hash = (text: string) => createHash("sha256").update(text).digest("hex");
      const bare = (id: string, text: string) => hash(minifySync(id.replace(/\\.tsx?$/, ".js"), text, { mangle: false, compress: false }).code);
      const mine: Record<string, string> = {};
      let packages = "";
      for (const id of [...code.keys()].sort()) {
        if (id.startsWith(process.cwd() + "/") && !id.includes("/node_modules/")) mine[relative(process.cwd(), id)] = bare(id, code.get(id)!);
        else packages += hash(code.get(id)!);
      }
      mine["node_modules"] = hash(packages);
      this.emitFile({ type: "asset", fileName: "bake-inputs.json", source: JSON.stringify(mine) });
      // (what's reached without going through those, a block may be made of)
      const blocks = new Set<string>(), todo = [resolve(import.meta.dirname, "bake.ts")];
      for (let id = todo.pop(); id; id = todo.pop()) {
        if (blocks.has(id) || JOIN.includes(id)) continue;
        blocks.add(id);
        const m = this.getModuleInfo(id);
        todo.push(...(m?.importedIds ?? []), ...(m?.dynamicallyImportedIds ?? []));
      }
      const reached = new Set([...blocks].map((id) => relative(process.cwd(), id.split("?")[0])));
      this.emitFile({ type: "asset", fileName: "bake-join.json", source: JSON.stringify(Object.keys(mine).filter((f) => f !== "node_modules" && !reached.has(f))) });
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
