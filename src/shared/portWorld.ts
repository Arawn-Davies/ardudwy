/**
 * The browser bits the shared world code expects, for running it outside a browser: in Node, where the
 * world is baked for the native ports (ports/core/js/bake.ts), and in QuickJS.
 */

/** Browser bits QuickJS lacks, so the shared world code runs as it is (and asks for plain surfaces). */
export function polyfill(): void {
  const g = globalThis as Record<string, unknown>;
  if (!g.location) g.location = { search: "?plain" };
  if (!g.URLSearchParams)
    g.URLSearchParams = class {
      constructor(private s: string) {}
      has(k: string) {
        return this.s.includes(k);
      }
    };
  if (!g.TextDecoder)
    g.TextDecoder = class {
      decode(b: ArrayBuffer | Uint8Array) {
        const u = b instanceof Uint8Array ? b : new Uint8Array(b);
        let out = "";
        for (let i = 0; i < u.length; ) {
          const c = u[i++];
          let cp = c;
          if (c >= 0xf0) cp = ((c & 7) << 18) | ((u[i++] & 63) << 12) | ((u[i++] & 63) << 6) | (u[i++] & 63);
          else if (c >= 0xe0) cp = ((c & 15) << 12) | ((u[i++] & 63) << 6) | (u[i++] & 63);
          else if (c >= 0xc0) cp = ((c & 31) << 6) | (u[i++] & 63);
          out += String.fromCodePoint(cp);
        }
        return out;
      }
    };
}
