import { expect, test } from "vitest";
import { GEAR_SAID, VTOL_SAID } from "../air/flight";
import { spawnPlane } from "../air/airport";

const files = Object.entries(import.meta.glob("../**/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>).filter(([f]) => !f.endsWith(".test.ts"));

/** The most words in any one part of a message (its parts are set apart with " · "). */
const wordy = (text: string) => Math.max(...text.replace(/\$\{[^}]*\}/g, "X").split(/ · |: /).map((part) => part.split(/\s+/).filter((w) => /[A-Za-z]{2}/.test(w)).length));

test("what the game tells you is a few words, not a sentence (what people say to you is theirs)", () => {
  const long: string[] = [];
  for (const [file, text] of files)
    for (const line of text.split("\n")) {
      if (!/\b(say|message)\(/.test(line)) continue;
      for (const [text] of line.slice(line.search(/\b(say|message)\(/)).matchAll(/"(?:[^"\\]|\\.)*"|`(?:[^`$]|\$\{(?:[^{}]|\{[^}]*\})*\}|\$)*`/g)) {
        const said = text.slice(1, -1);
        if (/^"/.test(said) || !/^[A-Z£+$]/.test(said)) continue; // (someone speaking, or part of a longer one)
        if (wordy(said) > 6) long.push(`${file}: ${said}`);
      }
    }
  expect(long).toEqual([]);
});

test("the gear, a jump jet's modes and a spawned aircraft are named, no more", () => {
  expect(VTOL_SAID).toEqual({ hover: "Hover mode", jet: "Jet mode" });
  expect(GEAR_SAID.up).toBe("Gear up");
  for (const what of ["plane", "jet", "widebody", "fighter", "vtol"]) expect(wordy(spawnPlane(() => {}, 0, 0, 0, what)!), what).toBeLessThan(6);
});
