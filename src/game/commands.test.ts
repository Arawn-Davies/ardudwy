import { expect, test } from "vitest";
import { COMMANDS, complete, parseCommand } from "./commands";

test("a line splits into a command and its arguments, case and spacing aside", () => {
  expect(parseCommand("  SPAWN   car ")).toEqual({ name: "spawn", args: ["car"] });
  expect(parseCommand("tp 120 -340")).toEqual({ name: "tp", args: ["120", "-340"] });
  expect(parseCommand('tp "Penrhyndeudraeth"')).toEqual({ name: "tp", args: ["Penrhyndeudraeth"] });
  expect(parseCommand("tp Porthmadog Harbour")).toEqual({ name: "tp", args: ["Porthmadog", "Harbour"] });
  expect(parseCommand("")).toBeUndefined();
});

test("an unknown command is reported, with a nudge to help", () => {
  expect(parseCommand("frobnicate")).toEqual({ error: 'No such command "frobnicate". Type /help for the list.' });
});

test("every command has a usage line and a description", () => {
  for (const c of COMMANDS) {
    expect(c.usage.startsWith(c.name)).toBe(true);
    expect(c.help.length).toBeGreaterThan(5);
  }
  expect(COMMANDS.map((c) => c.name)).toContain("help");
});

test("tab completes a command name from what's typed", () => {
  expect(complete("spa")).toBe("spawn ");
  expect(complete("w")).toBe("w"); // weather and wanted: not unique, left alone
  expect(complete("wea")).toBe("weather ");
});

test("tab preserves a command slash", () => {
  expect(complete("/spa")).toBe("/spawn ");
  expect(complete("/w")).toBe("/w");
});
