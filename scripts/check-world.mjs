/** Read-only check of a finished or staged v3 desktop pack. Run from the repo root:
 * node scripts/check-world.mjs ports/build/world public/regions/gogledd-cymru
 * Every mesh range is checked. Inflate only the two blocks touching each
 * split to keep the check cheap on a machine that is also running the game.
 */
import { openSync, closeSync, statSync, readSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import assert from "node:assert/strict";

const [dir, web] = process.argv.slice(2);
assert(dir && web, "Expected native pack and web region directories");
const json = file => JSON.parse(readFileSync(file, "utf8"));
const size = file => statSync(join(dir, file)).size;
const pack = json(join(dir, "pack.json"));
assert.equal(pack.version, 3);
const { floor, parts, units } = pack;
const tileBytes = floor.samples ** 2 * 2;
const tiles = new Set(floor.tiles.map(([x,z]) => x + "_" + z));
assert.equal(tiles.size, floor.tiles.length, "Repeated native tile");
assert.equal(size(floor.file), tiles.size * tileBytes, "Floor size");
const manifest = json(join(web, "manifest.json"));
const missing = new Set(tiles);
for (const {tx, tz} of manifest.tiles)
  assert(missing.delete(tx + "_" + tz), "Unmatched or repeated web tile " + tx + "_" + tz);
assert.equal(missing.size, 0, "Native tiles absent from web");
const sectors = json(join(dir, "sectors.json"));
for (const [x,z] of sectors.list) {
  const folder = join("sectors", x + "_" + z);
  const sector = json(join(dir, folder, "sector.json"));
  assert.equal(size(join(folder, "floor.bin")), sector.tiles.length * tileBytes, folder);
  for (const [tx,tz] of sector.tiles) {
    assert.equal(Math.floor(tx * floor.tileSize / sectors.size), x, folder);
    assert.equal(Math.floor(tz * floor.tileSize / sectors.size), z, folder);
    assert(tiles.delete(tx + "_" + tz), "Unmatched or repeated sector tile " + tx + "_" + tz);
  }
}
assert.equal(tiles.size, 0, "Tiles absent from sectors");

let end = 0;
for (const part of parts) {
  assert.equal(part.at, end, "Non-contiguous split at " + part.file);
  end += size(part.file);
  part.end = end;
}
function read(fd, bytes, at) {
  const buf = Buffer.allocUnsafe(bytes);
  assert.equal(readSync(fd, buf, 0, bytes, at), bytes, "Short read at " + at);
  return buf;
}
const meta = openSync(join(dir, pack.meta), "r");
let next = 0, blocks = 0, batch = Buffer.alloc(0), start = 0;
for (const [i, unit] of units.entries()) {
  const [, , , , standIn, at, bytes] = unit;
  assert.equal(at, next, "Metadata gap at unit " + i);
  assert(standIn === -1 || units[standIn]?.[0] === 2, "Invalid stand-in at " + i);
  next += bytes;
  if (next > start + batch.length) {
    start = at;
    batch = read(meta, Math.min(Math.max(bytes, 2 ** 20), size(pack.meta) - at), at);
  }
  for (const mesh of JSON.parse(batch.toString("utf8", at - start, next - start))) {
    for (const block of [mesh.position, mesh.normal, mesh.colour, mesh.index, mesh.instance, mesh.tint]) {
      if (!block) continue;
      const [offset, length, raw] = block;
      const part = parts.find(p => p.at <= offset && offset < p.end);
      assert(part && length > 0 && raw > 0 && offset + length <= part.end, "Invalid block at " + offset);
      if (offset === part.at) part.first = block;
      if (offset + length === part.end) part.last = block;
      blocks++;
    }
  }
}
closeSync(meta);
assert.equal(next, size(pack.meta), "Unreferenced metadata");
for (const part of parts) {
  const fd = openSync(join(dir, part.file), "r");
  for (const block of [part.first, part.last]) {
    assert(block, "Missing boundary block in " + part.file);
    const [offset, length, raw] = block;
    const bytes = read(fd, length, offset - part.at);
    assert.equal(inflateSync(bytes, { maxOutputLength: raw }).length, raw, part.file);
  }
  closeSync(fd);
}
console.log(dir, floor.tiles.length, "tiles,", sectors.list.length, "sectors,", units.length, "units,", blocks, "block ranges,", parts.length, "parts verified");
