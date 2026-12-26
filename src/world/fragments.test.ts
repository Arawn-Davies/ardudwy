import type { InstancedMesh } from "three";
import { expect, it } from "vitest";
import { parseSettings, type Settings } from "../input/gamepad";
import { fragments } from "./fragments";

it.each([true, false])("bounds debris and disables blood independently (lightweight %s)", lightweight => {
  let mesh!: InstancedMesh;
  let level: Settings["blood"] = parseSettings('{"blood":"invalid"}').blood;
  const fx = fragments(o => mesh = o as InstancedMesh, () => 0, lightweight, () => level);
  fx.burst("blood", 0, 1, 0);
  fx.update(0.01);
  expect(mesh.count).toBe(3);
  fx.update(0.4);
  expect(mesh.count).toBe(0);
  level = parseSettings('{"blood":"full"}').blood;
  fx.burst("blood", 0, 1, 0);
  fx.burst("wood", 0, 1, 0);
  fx.update(1);
  const both = mesh.count;
  level = parseSettings('{"blood":"off"}').blood;
  fx.burst("blood", 0, 1, 0);
  fx.update(0.01);
  expect(mesh.count).toBe(both / 2);
  for (let i = 0; i < 50; i++) fx.burst("glass", 0, 1, 0);
  fx.update(0.01);
  expect(mesh.count).toBe(lightweight ? 24 : 96);
  fx.update(5);
  expect(mesh.count).toBe(0);
});
