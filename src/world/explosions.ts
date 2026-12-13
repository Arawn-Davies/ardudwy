import * as THREE from "three";

/**
 * Explosions and the fires they leave: a fireball that swells and fades over a second and a half, and
 * smoke rising off each burning wreck (flame at the base, grey above). Shared by the web game and the
 * native ports; a version adds its own light to a blast (the web game's lamp-pool light) through `data`.
 */

const SMOKE_GREY = new THREE.Color(0x555555);
/** Seconds a fireball lasts. */
export const BLAST_LIFE = 1.6;

export function createExplosions<D = undefined>(add: (o: THREE.Object3D) => void, remove: (o: THREE.Object3D) => void, puffs = 36) {
  const blasts: { mesh: THREE.Mesh; born: number; data?: D }[] = [];
  const smoke = Array.from({ length: puffs }, () => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0, depthWrite: false }));
    mesh.name = "smoke";
    mesh.visible = false;
    add(mesh);
    return { mesh, life: 0 };
  });
  return {
    blasts,
    /** A fireball at (x, y, z), `at` seconds. */
    explode(x: number, y: number, z: number, at: number, data?: D) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9 }));
      mesh.name = "blast";
      mesh.position.set(x, y + 1, z);
      add(mesh);
      blasts.push({ mesh, born: at, data });
    },
    /**
     * Step on `dt` seconds to `at`: the fireballs swell and fade (`each` told each one's age, and when it's
     * gone), and smoke rises off each fire still burning.
     */
    step(dt: number, at: number, fires: { x: number; y: number; z: number; until: number }[], each?: (data: D | undefined, age: number, gone: boolean) => void) {
      for (let i = blasts.length - 1; i >= 0; i--) {
        const b = blasts[i];
        const age = at - b.born;
        b.mesh.scale.setScalar(2 + age * 14);
        (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - age * 0.6);
        const gone = age > BLAST_LIFE;
        each?.(b.data, age, gone);
        if (gone) {
          remove(b.mesh);
          b.mesh.geometry.dispose();
          (b.mesh.material as THREE.Material).dispose();
          blasts.splice(i, 1);
        }
      }
      for (let i = fires.length - 1; i >= 0; i--) {
        const f = fires[i];
        if (at >= f.until) {
          fires.splice(i, 1);
          continue;
        }
        if (Math.random() < dt * 9) {
          const puff = smoke.find((p) => p.life <= 0);
          if (puff) {
            puff.mesh.position.set(f.x + (Math.random() - 0.5) * 3, f.y + 0.8, f.z + (Math.random() - 0.5) * 3);
            puff.life = 4;
            (puff.mesh.material as THREE.MeshBasicMaterial).color.setHex(Math.random() < 0.3 ? 0xff7a20 : 0x2a2a2a);
          }
        }
      }
      for (const p of smoke) {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.mesh.visible = p.life > 0;
        p.mesh.position.y += dt * 2.4;
        p.mesh.scale.setScalar(0.6 + (4 - p.life) * 1.1);
        const m = p.mesh.material as THREE.MeshBasicMaterial;
        m.opacity = Math.max(0, p.life / 4) * 0.6;
        m.color.lerp(SMOKE_GREY, Math.min(1, dt * 2)); // flame at the base, smoke above
      }
    },
  };
}
