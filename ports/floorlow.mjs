// The lowest ground of each 64 m square of a converted world, from its 2 m floor: WORLD/floor-low.bin, 4 by 4 u16 a
// tile (encoded as floor.bin is, the tiles in pack.json's order). Joined to another world, that one's distant land is
// kept below it (Pack::sinkBackdrop), as each world's own already is below its own tiles.
//   node ports/floorlow.mjs WORLD...
import { closeSync, openSync, readFileSync, readSync, renameSync, writeFileSync } from "node:fs";

const PER = 4;
for (const world of process.argv.slice(2)) {
  const { floor } = JSON.parse(readFileSync(`${world}/pack.json`, "utf8"));
  const n = floor.samples, step = (n - 1) / PER;
  const tile = new Uint16Array(n * n), bytes = new Uint8Array(tile.buffer);
  const out = new Uint16Array(floor.tiles.length * PER * PER);
  const fd = openSync(`${world}/${floor.file}`, "r");
  for (let t = 0; t < floor.tiles.length; t++) {
    if (readSync(fd, bytes, 0, bytes.length, t * bytes.length) !== bytes.length) throw new Error(`${world}: a short floor`);
    for (let cz = 0; cz < PER; cz++)
      for (let cx = 0; cx < PER; cx++) {
        let low = 65535;
        for (let z = cz * step; z <= (cz + 1) * step; z++) for (let x = cx * step; x <= (cx + 1) * step; x++) low = Math.min(low, tile[z * n + x]);
        out[(t * PER + cz) * PER + cx] = low;
      }
  }
  closeSync(fd);
  writeFileSync(`${world}/floor-low.bin.part`, new Uint8Array(out.buffer));
  renameSync(`${world}/floor-low.bin.part`, `${world}/floor-low.bin`);
  console.log(`${world}: ${floor.tiles.length} tiles`);
}
