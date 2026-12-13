import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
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
