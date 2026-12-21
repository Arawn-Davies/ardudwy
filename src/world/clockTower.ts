/**
 * Leicester's Clock Tower (the Haymarket Memorial Clock Tower, 1868): a slim Gothic tower on its island where
 * Haymarket, Gallowtree Gate, Church Gate, Humberstone Gate and East Gates meet. Built from simple solids in its
 * proportions: a granite plinth, a pale stone shaft with a statue at each corner (de Montfort, Wyggeston, White and
 * Newton), buttresses up it, a clock on each face at about 13.5 m, gables, and a spire to about 21 m.
 * Its centre is at the origin, standing on y 0.
 */
import * as THREE from "three";

const STONE = 0xd9cfbd;
const GRANITE = 0x7d756f;
const SLATE = 0x565b63;
const FACE = 0xf2eee4;
const HANDS = 0x1d1d1f;

export function buildClockTower(): THREE.Group {
  const g = new THREE.Group();
  g.name = "clockTower";
  const stone = new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.85 });
  const granite = new THREE.MeshStandardMaterial({ color: GRANITE, roughness: 0.6 });
  const slate = new THREE.MeshStandardMaterial({ color: SLATE, roughness: 0.7 });
  const face = new THREE.MeshStandardMaterial({ color: FACE, roughness: 0.5, emissive: 0x000000 });
  face.userData.glowsAfterDark = true; // (lit at night, as the real one)
  const hands = new THREE.MeshStandardMaterial({ color: HANDS, roughness: 0.5 });
  const box = (w: number, h: number, d: number, y: number, mat: THREE.Material, x = 0, z = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    g.add(m);
    return m;
  };
  // the stepped granite plinth, and the shaft
  box(5.2, 0.5, 5.2, 0, granite);
  box(4.6, 0.6, 4.6, 0.5, granite);
  box(3.6, 11, 3.6, 1.1, stone);
  // the corner pedestals and their statues (a figure in the round, simply)
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    box(0.9, 2.2, 0.9, 1.1, granite, sx * 2.05, sz * 2.05);
    const fig = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.8, 8), stone);
    fig.position.set(sx * 2.05, 3.3 + 0.9, sz * 2.05);
    g.add(fig);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), stone);
    head.position.set(sx * 2.05, 3.3 + 1.95, sz * 2.05);
    g.add(head);
    // a buttress up each corner of the shaft
    box(0.5, 7.5, 0.5, 5.4, stone, sx * 1.75, sz * 1.75);
  }
  // the clock stage, a little wider, its cornice, and a clock on each face
  box(3.9, 3.2, 3.9, 12.1, stone);
  box(4.2, 0.35, 4.2, 15.3, granite);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), face);
    dial.name = "clockTower:face";
    dial.position.set(Math.sin(a) * 1.96, 13.7, Math.cos(a) * 1.96);
    dial.rotation.y = a;
    g.add(dial);
    for (const [len, rot] of [[0.7, 0.9], [0.5, -2.2]]) {
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.07, len, 0.03), hands);
      hand.position.set(Math.sin(a) * 1.98 + Math.cos(a) * Math.sin(rot) * len * 0.5, 13.7 + Math.cos(rot) * len * 0.5, Math.cos(a) * 1.98 - Math.sin(a) * Math.sin(rot) * len * 0.5);
      hand.rotation.set(0, a, -rot);
      g.add(hand);
    }
  }
  // gables over the clocks, then the spire to its tip
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const gable = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.6, 3), stone);
    gable.position.set(Math.sin(a) * 1.6, 16.45, Math.cos(a) * 1.6);
    gable.rotation.y = a;
    g.add(gable);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.7, 5.2, 4), slate);
  spire.name = "clockTower:spire";
  spire.position.y = 15.65 + 2.6;
  spire.rotation.y = Math.PI / 4;
  g.add(spire);
  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.6, 6), granite);
  finial.position.y = 15.65 + 5.2 + 0.7;
  g.add(finial);
  for (const m of g.children) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  return g;
}
