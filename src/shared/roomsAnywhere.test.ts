import { expect, test } from "vitest";
import { createPlayer, moversFrame, setBuildings } from "./port";

const places = { places: [{ name: "Harlech", kind: "town", x: 0, z: 0 }], areas: [] };
const flat = () => 10;
const still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false };

test("a building's rooms are drawn wherever on the map it is, not only near the map's middle", async () => {
  const X = -40000, Z = 60000;
  setBuildings({ buildings: [{ id: 21, kind: "house", base: 10, top: 18, points: [X - 4, Z - 10, X + 4, Z - 10, X + 4, Z - 2, X - 4, Z - 2], door: [X, Z - 2] }] });
  const p = createPlayer(X, Z - 0.8, flat, places);
  let v = p.step({ ...still, keyboard: true } as never, 1 / 60);
  for (let tries = 0; tries < 5 && !/at the door to leave/.test(v.hint ?? ""); tries++) {
    v = p.step({ ...still, use: true, keyboard: true } as never, 1 / 60);
    for (let k = 0; k < 5; k++) v = p.step({ ...still, keyboard: true } as never, 1 / 60);
  }
  expect(v.hint).toContain("at the door to leave");
  const near = moversFrame(v.camera.x, v.camera.z) as unknown as { added: { id: number; name: string }[]; draws: { id: number }[] };
  for (const name of ["walls", "floor", "ceiling"]) {
    const id = near.added.find((a) => a.name === name)?.id;
    expect(id, name).toBeDefined();
    expect(near.draws.some((d) => d.id === id), name).toBe(true);
  }
});
