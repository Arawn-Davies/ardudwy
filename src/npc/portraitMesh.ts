import * as T from "three";
import portraits from "./portraits.json";

// The QuickJS host has no browser atob. Decode only the selected appearance,
// then reuse the immutable source data for the editor and weather changes.
const cache = new Map<string, T.BufferGeometry>();
/** Base64's bytes. */
export function bytesOf(encoded: string): Uint8Array {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const sextets = new Uint8Array(128);
  for (let i=0; i<alphabet.length; i++) sextets[alphabet.charCodeAt(i)] = i;
  const bytes = new Uint8Array(Math.floor(encoded.replace(/=+$/, "").length * 3 / 4));
  let value = 0, bits = 0, n = 0;
  for (let i = 0; i < encoded.length && n < bytes.length; i++) {
    value = (value << 6) | sextets[encoded.charCodeAt(i)];
    bits += 6;
    if (bits >= 8) bytes[n++] = value >> (bits -= 8);
  }
  return bytes;
}
function unpack(encoded: string) {
  const bytes = bytesOf(encoded);
  const data = new DataView(bytes.buffer);
  const count = data.getUint16(0, true);
  const position = new Float32Array(3 * count), rgb = new Float32Array(3 * count);
  // Divide out the original base complexion in linear light, retaining
  // lip colour, creases, fingernails and the relief around the eyes.
  const reference = [228, 181, 154];
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 3; j++) {
      position[3*i+j] = data.getInt16(2+9*i+2*j, true) / 20000;
      rgb[3*i+j] = Math.pow(data.getUint8(8+9*i+j) / reference[j], 2.2);
    }
  }
  const start = 2 + 9 * count;
  const index = new Uint16Array((bytes.length - start) / 2);
  for (let i = 0; i < index.length; i++) index[i] = data.getUint16(start+2*i, true);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("color", new T.BufferAttribute(rgb, 3));
  g.setIndex(new T.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

/** Adapted HM08 meshes and diffuse samples. See LICENSES/MakeHuman.md. */
export function portraitMesh(female: boolean, part: "head" | "hand", skin: number, side = 1) {
  const key = (female ? "female" : "male") + part;
  let source = cache.get(key);
  if (!source) {
    source = unpack(portraits[female ? "female" : "male"][part]);
    cache.set(key, source);
  }
  const mesh = source.clone(), c = new T.Color(skin);
  const rgb = mesh.attributes.color;
  for (let i=0; i<rgb.count; i++)
    rgb.setXYZ(i, rgb.getX(i)*c.r, rgb.getY(i)*c.g, rgb.getZ(i)*c.b);
  if (side < 0) mesh.scale(-1, 1, 1);
  // The hand's stored inside out, so it's the unmirrored one that's turned round.
  if ((side < 0) !== (part === "hand")) {
    const idx = mesh.index!.array;
    for (let i=0; i<idx.length; i+=3) {
      const v = idx[i]; idx[i] = idx[i+1]; idx[i+1] = v;
    }
    mesh.computeVertexNormals();
  }
  return mesh;
}
