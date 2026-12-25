import * as THREE from "three";

/** What three.js calls once an attribute is in the graphics card's memory: its own copy goes. */
function drop(this: THREE.BufferAttribute): void {
  this.array = new (this.array.constructor as new (n: number) => THREE.TypedArray)(0);
}

/**
 * Let a shape's numbers go once the graphics card has them, where nothing reads or changes them after: the ground of a
 * map of three regions was held twice over, 400 MB of it, and a phone's browser closes a page that holds too much.
 * (Where the shape is, for passing over what's out of view, is worked out first.)
 */
export function letGo(shape: THREE.BufferGeometry | THREE.BatchedMesh): void {
  shape.computeBoundingSphere(); // (a batch works out each of its shapes' on the way)
  const g = shape instanceof THREE.BatchedMesh ? shape.geometry : shape;
  for (const a of [...Object.values(g.attributes), g.index]) if (a instanceof THREE.BufferAttribute) a.onUpload(drop);
}
