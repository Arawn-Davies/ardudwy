import * as THREE from "three";
import { expect, test, vi } from "vitest";
import { BLAST_LIFE, createExplosions } from "./explosions";

test("blast rises, cools and expires while the fire reuses its smoke pool", () => {
  const scene = new THREE.Scene();
  const fx = createExplosions(o => scene.add(o), o => scene.remove(o), 2);
  fx.explode(0,0,0,0);
  const blast = fx.blasts[0].mesh;
  const flash = blast.material as THREE.MeshBasicMaterial;
  const green = flash.color.g;
  const random = vi.spyOn(Math,"random").mockReturnValue(0.5);
  try {
    const fires = [{x:0,y:0,z:0,until:1}];
    fx.step(0.1,0.1,fires);
    expect(blast.position.y).toBeGreaterThan(1);
    expect(flash.color.g).toBeLessThan(green);
    expect(scene.children.filter(o => o.visible)).toHaveLength(2);
    fx.step(0.1,BLAST_LIFE+0.1,fires);
    expect(fx.blasts).toHaveLength(0);
    expect(scene.children).toHaveLength(2);
    fx.step(5,7,fires);
    expect(scene.children.every(o => !o.visible)).toBe(true);
  } finally {
    random.mockRestore();
  }
});
