// The region the bake bakes (ports/bake.sh --region ID sets ARDUDWY_REGION), by itself (the native host joins the baked
// worlds): as the web game's address names it, for src/region/active.ts, which decides as it loads. Imported first by
// bake.ts, so it runs before anything reads it.
const id = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ARDUDWY_REGION;
if (id) (globalThis as { location?: { search: string } }).location = { search: `?region=${encodeURIComponent(id)}&alone` };
export {};
