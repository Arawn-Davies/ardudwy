import { expect, test } from "vitest";
import type { Building } from "./buildings";
import { pubNamesOf } from "./rooms";

test("a pub's building takes the game's name for it everywhere (the Lion Hotel is Yr Hebog, inside and out)", () => {
  const lion: Building = { id: 967247967, base: 0, top: 8, points: [0, 0, 10, 0, 10, 8, 0, 8], kind: "retail", name: "Lion Hotel", door: [5, 8] };
  const names = pubNamesOf([lion]);
  expect(names.get(lion.id)).toBe("Yr Hebog");
  expect(lion.name).toBe("Yr Hebog");
  expect(lion.kind).toBe("pub");
});
