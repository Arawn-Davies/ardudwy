import * as THREE from "three";

/**
 * Explosions and the fires they leave: a fireball that swells and fades over a second and a half, and
 * smoke rising off each burning wreck (flame at the base, grey above). Shared by the web game and the
 * native ports; a version adds its own light to a blast (the web game's lamp-pool light) through `data`.
 */

const HOT = new THREE.Color(0xfff5bd), FIRE = new THREE.Color(0xff6612), EMBER = new THREE.Color(0x802409);
const SMOKE_GREY = new THREE.Color(0x555555);
// Distort the surface once. The animation only changes transforms and
// material parameters, including when a pooled puff is reused.
function billow(radius: number, segments: number) {
  const g = new THREE.SphereGeometry(radius,segments,segments/2);
  const p = g.attributes.position;
  const colours = [];
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const noise = Math.sin(6*x+3*z)*Math.cos(7*y-2*x) + 0.55*Math.sin(11*z+8*y+4*x);
    const r = 1+0.21*noise;
    p.setXYZ(i,x*r,y*r,z*r);
    const shade = 0.73+0.17*noise;
    colours.push(shade,shade,shade);
  }
  g.setAttribute("color",new THREE.Float32BufferAttribute(colours,3));
  return g;
}

/** Seconds a fireball lasts. */
export const BLAST_LIFE = 1.6;

export function createExplosions<D = undefined>(add: (o: THREE.Object3D) => void, remove: (o: THREE.Object3D) => void, puffs = 36) {
  const blasts: { mesh: THREE.Mesh; born: number; data?: D }[] = [];
  const puffShape = billow(0.6,16);
  const smoke = Array.from({ length: puffs }, () => {
    const mesh = new THREE.Mesh(puffShape, new THREE.MeshBasicMaterial({ vertexColors:true, color: 0x2a2a2a, transparent: true, opacity: 0, depthWrite: false }));
    mesh.name = "smoke";
    mesh.visible = false;
    add(mesh);
    return { mesh, life: 0 };
  });
  return {
    blasts,
    /** A fireball at (x, y, z), `at` seconds. */
    explode(x: number, y: number, z: number, at: number, data?: D) {
      const mesh = new THREE.Mesh(billow(1,32), new THREE.MeshBasicMaterial({ vertexColors:true, depthWrite:false, color: HOT, transparent: true, opacity: 0.9 }));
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
        const t = THREE.MathUtils.clamp(age/BLAST_LIFE,0,1);
        const size = 1.2 + 5.4*(1-Math.exp(-9*t)) + 2*t;
        b.mesh.scale.set(size,size*(0.76+0.46*t),size);
        b.mesh.position.y += dt*3.1;
        b.mesh.rotation.y = t*0.64;
        const flash = b.mesh.material as THREE.MeshBasicMaterial;
        flash.color.copy(HOT).lerp(FIRE,Math.min(1,t*6)).lerp(EMBER,Math.min(1,t*1.8)).lerp(SMOKE_GREY,t*t);
        flash.opacity = 0.96*(1-t)*(1-t);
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
        if (Math.random() < dt * 12) {
          const puff = smoke.find((p) => p.life <= 0);
          if (puff) {
            puff.mesh.position.set(f.x + (Math.random() - 0.5) * 3, f.y + 0.8, f.z + (Math.random() - 0.5) * 3);
            puff.life = 4;
            puff.mesh.rotation.y = Math.random()*Math.PI*2;
          }
        }
      }
      for (const p of smoke) {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.mesh.visible = p.life > 0;
        p.mesh.position.y += dt * 2.4;
        const age = 4-p.life;
        const width = 0.44 + age*0.98;
        const flame = 1-THREE.MathUtils.smoothstep(age,0.15,0.85);
        p.mesh.scale.set(width,width+flame*(1.4+0.48*Math.sin(21*age)),width);
        p.mesh.rotation.y += dt*(0.6+flame*2);
        p.mesh.position.x += dt*(0.34+0.22*Math.sin(8*age));
        const m = p.mesh.material as THREE.MeshBasicMaterial;
        m.opacity = Math.max(0, p.life / 4) * 0.6;
        m.color.copy(HOT).lerp(FIRE,Math.min(1,age*6)).lerp(SMOKE_GREY,1-flame); // flame at the base, smoke above
      }
    },
  };
}
