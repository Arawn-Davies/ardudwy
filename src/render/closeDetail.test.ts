import * as THREE from "three";
import { expect, test } from "vitest";
import { meshShape } from "../shared/port";
import { buildCarMesh } from "../player/carMesh";
import { buildHumanFigure } from "../npc/human";
import { defaults } from "../npc/appearance";
import { dressForWeather } from "../npc/avatar";

test("web and native use the same pattern on each part without texturing bare skin", () => {
  const figure = buildHumanFigure(8, true, true);
  const car = buildCarMesh();
  const check = (root: THREE.Object3D, name: string, kind: number) => {
    const mesh = root.getObjectByName(name) as THREE.Mesh;
    expect(meshShape(mesh).detailKind).toBe(kind);
    if (!kind) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    const shader = { ...THREE.ShaderLib.standard };
    material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain("vDetailPosition = position");
    expect(shader.fragmentShader).toContain(`closeDetail(vDetailPosition, ${kind}.0)`);
  };
  check(car, "tyre", 2);
  check(car, "body", 3);
  check(car, "headlamps", 9);
  check(car, "taillamps", 9);
  dressForWeather({ ...defaults, top: "Shirt", outerwear: "Automatic" }, "clear", figure.group);
  check(figure.group, "bodyWoven", 1);
  check(figure.group, "bodySkin", 0);
  check(figure.group, "head", 0);
  dressForWeather({ ...defaults, outerwear: "Automatic" }, "rain", figure.group);
  check(figure.group, "bodyCloth", 0);
});

test("both lamp meshes modulate emitted light with one optical pattern evaluation", () => {
  const car = buildCarMesh();
  for (const name of ["headlamps", "taillamps"]) {
    const mesh = car.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const shader = { ...THREE.ShaderLib.standard };
    mesh.material.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader.match(/closeDetail\(vDetailPosition/g)).toHaveLength(1);
    expect(shader.fragmentShader).toContain("totalEmissiveRadiance = lensEmission(vDetailPosition, surfaceLight)");
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox!;
    if (name === "taillamps") expect(bounds.min.z).toBeGreaterThan(0);
    else expect(bounds.max.z).toBeLessThan(0);
  }
});
