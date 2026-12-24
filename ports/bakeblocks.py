"""What each block of the map (ports/core/js/bakeBlocks.ts: the same squares, keep the two alike) is baked from, as one
hash a block: the block's own tiles and those a sector either side, the sectors over them, and the few files that are
the whole map's. By what's in them, never when they were written: the pipeline writes every file of a world again each
time, nearly all of them the same. bake.py keeps a block whose hash hasn't changed."""
from array import array
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path

BLOCK = 64  # tiles a side
MARGIN = 16  # tiles held either side
LISTS = ("roads", "water", "buildings", "barriers")


def sha(*parts):
    h = hashlib.sha256()
    for p in parts:
        h.update(p if isinstance(p, bytes) else json.dumps(p, sort_keys=True).encode())
        h.update(b"\0")
    return h.hexdigest()


def blocks_of(tiles):
    """The blocks with a tile on them, north to south and west to east."""
    return sorted({(t["tx"] // BLOCK, t["tz"] // BLOCK) for t in tiles}, key=lambda b: (b[1], b[0]))


def _sector(folder):
    """A sector's ground, plants and lists: (a hash of the ground and plants, {list: [(place, hash)]}). An item's place
    in the whole map's list (`n`, and the plants' .idx) moves whenever one's added anywhere: what's kept is the order."""
    folder = Path(folder)
    h = hashlib.sha256()
    lists = {}
    for p in sorted(folder.iterdir()):
        if p.stem in LISTS and p.suffix == ".json":
            items = json.loads(p.read_bytes()).get(p.stem) or []
            lists[p.stem] = [(it.get("n", k), sha({a: b for a, b in it.items() if a != "n"})) for k, it in enumerate(items)]
        elif p.suffix == ".idx":
            places = array("I", p.read_bytes())
            order = sorted(range(len(places)), key=places.__getitem__)
            h.update(p.name.encode() + (b"in order" if order == list(range(len(places))) else array("I", order).tobytes()))
        elif p.name != ".DS_Store":
            h.update(p.name.encode() + hashlib.sha256(p.read_bytes()).digest())
    return h.hexdigest(), lists


class Digests:
    """The hashes of files, kept from one bake to the next by their size and time."""

    def __init__(self, path):
        self.path = Path(path)
        try:
            self.old = json.loads(self.path.read_bytes())
        except (FileNotFoundError, ValueError):
            self.old = {}
        self.new = {}

    def stamp(self, paths):
        return [[s.st_size, s.st_mtime_ns] for s in (os.stat(p) for p in paths)]

    def get(self, name, paths, make):
        at = self.stamp(paths)
        was = self.old.get(name)
        self.new[name] = was if was and was[0] == at else [at, make()]
        return self.new[name][1]

    def save(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.new))
        tmp.replace(self.path)


def _tile(world, t):
    h = hashlib.sha256()
    for f in ("file", "cover"):
        if t.get(f):
            h.update((world / t[f]).read_bytes())
    return h.hexdigest()


def block_keys(world, common, kept):
    """{block: its hash}. `common`: what every block's made with (the code, the options)."""
    world = Path(world)
    m = json.loads((world / "manifest.json").read_bytes())
    tiles, size = m["tiles"], m["tileSize"]
    digests = Digests(kept)
    # the whole map's ground files, a record a tile in the manifest's order: each tile's own records
    records = [f for f in (m.get("far"), (m.get("far") or {}).get("cover"), m.get("coarse"), (m.get("coarse") or {}).get("cover")) if f]
    held = [open(world / f["file"], "rb") for f in records]
    per = [os.fstat(f.fileno()).st_size // len(tiles) for f in held]

    def tile(k):
        t = tiles[k]
        own = digests.get(f"{t['tx']}_{t['tz']}", [world / t[f] for f in ("file", "cover") if t.get(f)], lambda: _tile(world, t))
        return sha(own, *(os.pread(f.fileno(), n, k * n) for f, n in zip(held, per)))

    with ThreadPoolExecutor(16) as pool:
        by_tile = dict(zip(((t["tx"], t["tz"]) for t in tiles), pool.map(tile, range(len(tiles)), chunksize=256)))
    for f in held:
        f.close()
    sectors = {}
    if m.get("sectors"):
        wanted, across = [], m["sectors"]["size"] // size
        for sx, sz in m["sectors"]["list"]:
            folder = world / "sectors" / f"{sx}_{sz}"
            at = digests.stamp(sorted(folder.iterdir())) if folder.is_dir() else None
            was = digests.old.get(f"s{sx}_{sz}")
            if at and was and was[0] == at:
                digests.new[f"s{sx}_{sz}"] = was
            elif at:
                wanted.append((sx, sz, folder, at))
        with ProcessPoolExecutor(min(6, os.cpu_count() or 1)) as pool:
            for (sx, sz, _, at), made in zip(wanted, pool.map(_sector, [str(w[2]) for w in wanted], chunksize=8)):
                digests.new[f"s{sx}_{sz}"] = [at, made]
        sectors = {(sx, sz): digests.new[f"s{sx}_{sz}"][1] for sx, sz in m["sectors"]["list"] if f"s{sx}_{sz}" in digests.new}
    digests.save()
    # what's the whole map's: the ground far off, the airfield, the structures, and the railway, cut where its stations
    # aren't on the map
    rail = json.loads((world / "railway.json").read_bytes()) if (world / "railway.json").exists() else None
    stations = [(s["x"] // size, s["z"] // size) in by_tile for s in (rail or {}).get("stations", []) if "x" in s and "z" in s]
    wide = [common, rail, stations, {k: v for k, v in m.items() if k not in ("tiles", "sectors", "vegetation", "attribution")}, sorted(m.get("vegetation") or {}),
            [sha(p.read_bytes()) for f in [m["backdrop"]["file"], "airfield.json", *(s["file"] for s in m.get("structures", []))] if (p := world / f).exists()]]
    if not m.get("sectors"):  # (a small world in one piece: its lists are the whole map's)
        layers = [m[k] for k in LISTS if m.get(k)] + list((m.get("vegetation") or {}).values())
        wide.append([sha((world / f).read_bytes()) for f in sorted(e["file"] for e in layers)])
    wide = sha(*wide)
    blocks = blocks_of(tiles)
    known = set(blocks)
    keys = {}
    for bx, bz in blocks:
        x0, x1, z0, z1 = bx * BLOCK - MARGIN, (bx + 1) * BLOCK + MARGIN, bz * BLOCK - MARGIN, (bz + 1) * BLOCK + MARGIN
        ground = [[tx, tz, by_tile[tx, tz]] for tz in range(z0, z1) for tx in range(x0, x1) if (tx, tz) in by_tile]
        over = []
        if sectors:
            near = [(sx, sz) for sx, sz in sectors if sx * across < x1 and (sx + 1) * across > x0 and sz * across < z1 and (sz + 1) * across > z0]
            over = [[k, sectors[k][0]] for k in sorted(near)]
            for name in LISTS:
                items = {n: h for k in near for n, h in sectors[k][1].get(name, [])}
                over.append([items[n] for n in sorted(items)])
        beside = [(bx + i, bz + j) in known for j in (-1, 0, 1) for i in (-1, 0, 1)]
        keys[f"{bx}_{bz}"] = sha(wide, ground, over, beside)
    return keys
