import * as THREE from "three";

/**
 * A sign that stands where it's put: a board with the picture on both faces (each the right way round), on two
 * posts down to the ground, facing `facing` (radians: 0 faces +z). A sprite turned to face the camera wherever
 * it was, as if glued to it.
 */
export function signBoard(
  map: THREE.Texture,
  width: number,
  height: number,
  opts: { facing: number; bottom: number; posts?: boolean; post?: number } = { facing: 0, bottom: 2 },
): THREE.Group {
  const g = new THREE.Group();
  g.name = "sign";
  // the faces unlit, so it reads in any light (and the Switch's scenery capture leaves them to its own boards)
  const face = new THREE.MeshBasicMaterial({ map, fog: true });
  const plane = new THREE.PlaneGeometry(width, height);
  const front = new THREE.Mesh(plane, face);
  front.position.y = opts.bottom + height / 2;
  front.position.z = 0.03;
  const back = new THREE.Mesh(plane, face);
  back.position.y = opts.bottom + height / 2;
  back.position.z = -0.03;
  back.rotation.y = Math.PI;
  g.add(front, back);
  // the board's edge, and its posts
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f2e, roughness: 0.7 });
  const edge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, height + 0.08, 0.05), dark);
  edge.position.y = opts.bottom + height / 2;
  g.add(edge);
  if (opts.posts !== false) {
    const tall = opts.bottom + height;
    for (const x of [-width / 2 + 0.15, width / 2 - 0.15]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(opts.post ?? 0.08, tall, opts.post ?? 0.08), dark);
      post.position.set(x, tall / 2, 0);
      post.castShadow = true;
      g.add(post);
    }
  }
  g.rotation.y = opts.facing;
  return g;
}
