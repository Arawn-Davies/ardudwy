import type * as THREE from "three";
import { type Look, LOOKS, photoOptions } from "./materials";
import { addPhoto, loadPhotoSet } from "./photo";
import { addDetail, makeDetail } from "./surfaces";

/**
 * Give a material its look (materials.ts): its photograph when photos are wanted and it has one, else its
 * surface detail; and name it by the look, for the native bake to tag its meshes with.
 */
export function applyLook(material: THREE.MeshStandardMaterial, look: Look, photos: boolean): void {
  material.name = look;
  const spec = LOOKS[look];
  if (photos && spec.photo) addPhoto(material, loadPhotoSet(spec.photo.set), photoOptions(spec.photo));
  else if (spec.detail) addDetail(material, makeDetail(spec.detail.kind), spec.detail.metres, spec.detail.strength, spec.detail.from);
}
