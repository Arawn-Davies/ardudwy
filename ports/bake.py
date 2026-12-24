"""Incremental native world targets. Run through ports/bake.sh from any directory."""
import argparse
import ctypes
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time

from bakeblocks import block_keys

BUILD = Path("ports/build")
BUNDLE = BUILD / "bake.mjs"
DEPS = BUILD / "bake-inputs.json"
STATE = ".bake.json"
MAP_CODE = {"ports/core/js/mapShapes.ts", "ports/core/js/mapVector.ts"}
# what only the join uses (the whole map's picture and solids): a change there bakes no block again
JOIN_CODE = {"ports/core/js/mapPng.ts", "ports/core/js/mapRaster.ts", "ports/core/js/solidsFile.ts", "ports/core/js/bakeShards.ts"}
TARGETS = ("geometry", "map", "textures", "places")


def read(path):
    try:
        return json.loads(path.read_bytes())
    except (FileNotFoundError, ValueError):
        return {}


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def files(root):
    for folder, dirs, names in os.walk(root):
        for name in names:
            if name != ".DS_Store":
                yield Path(folder) / name


def stamp(path):
    s = path.stat()
    return [s.st_size, s.st_mtime_ns]


def inputs(world, region, extras, target):
    # Vite supplies each source's hash, of its code as the bundle has it (bake.config.ts). Stat the large data files.
    code = {name: h for name, h in read(DEPS).items() if not name.startswith("regions/") or name.startswith(f"regions/{region}/")}
    places = world / "places.json"
    ignore = {world / "map.png", world / ".map.png.tmp"}
    if target == "desktop":
        ignore.add(places)
    data = digest(sorted((str(p), stamp(p)) for p in files(world) if p not in ignore))
    common = dict(region=region, target=target, world=data,
                  code=digest({k: v for k, v in code.items() if k not in MAP_CODE}))
    geometry = dict(common, blocks=digest({k: v for k, v in code.items() if k not in MAP_CODE | JOIN_CODE}), scenery=stamp(extras) if extras.exists() else None, part=os.getenv("ARDUDWY_PACK_PART"))
    textures = digest(sorted((str(p), stamp(p)) for p in files(Path("public/textures"))))
    return dict(geometry=geometry, map=dict(common, shapes=digest([code.get(k) for k in sorted(MAP_CODE)])),
                places=dict(names=stamp(places) if places.is_file() else None),
                textures=dict(code=common["code"], photos=textures))


def owner(name):
    if name == "places.json":
        return "places"
    if name.startswith("map-shapes."):
        return "map"
    if name.startswith("textures/") or name in ("looks.json", "looks-eryri.json"):
        return "textures"
    return "geometry"


def inventory(folder):
    result = {k: {} for k in TARGETS}
    for p in files(folder):
        name = str(p.relative_to(folder))
        if name != STATE:
            result[owner(name)][name] = stamp(p)
    return result


def plan(old, keys, outputs, targets, force):
    todo = []
    for k in targets:
        previous = old.get("inputs", {}).get(k, {})
        reasons = [name for name, value in keys[k].items() if previous.get(name) != value]
        if not previous:
            reasons = ["no recorded inputs"]
        if old.get("outputs", {}).get(k) != outputs[k]:
            reasons.append("output missing or changed")
        if force:
            reasons.append("forced")
        if reasons:
            todo.append(k)
        print(f"{k}: " + (", ".join(reasons) or "up to date"), flush=True)
    return todo


def exchange(stage, out):
    """Atomic directory exchange, even for a populated world shared via a symlink."""
    if not out.exists():
        stage.rename(out)
        return
    lib = ctypes.CDLL(None, use_errno=True)
    a, b = os.fsencode(stage), os.fsencode(out)
    if sys.platform == "darwin":
        rc = lib.renamex_np(a, b, 2)  # RENAME_SWAP
    elif sys.platform == "linux":
        rc = lib.renameat2(-100, a, -100, b, 2)  # RENAME_EXCHANGE
    else:
        raise RuntimeError("atomic directory exchange unavailable")
    if rc:
        raise OSError(ctypes.get_errno(), "cannot exchange world directories")


def validate(folder):
    pack = read(folder / "pack.json")
    floor = pack["floor"]
    if (folder / floor["file"]).stat().st_size != 2 * floor["samples"] ** 2 * len(floor["tiles"]):
        raise ValueError("floor length mismatch")
    end = 0
    for unit in pack["units"]:
        if unit[5] != end:
            raise ValueError("mesh metadata gap")
        end += unit[6]
    if not end or (folder / pack["meta"]).stat().st_size != end:
        raise ValueError("mesh metadata length mismatch")
    end = 0
    for part in pack["parts"]:
        if part["at"] != end:
            raise ValueError("pack part gap")
        end += (folder / part["file"]).stat().st_size
    if not end:
        raise ValueError("empty pack")
    if (folder / "map-shapes.json").exists():
        m = read(folder / "map-shapes.json")
        if (folder / m["file"]).stat().st_size != sum(c[3] for level in m["levels"] for c in level["cells"]):
            raise ValueError("map length mismatch")


def link_tree(src, dest, skip=()):
    for p in files(src):
        name = p.relative_to(src)
        if str(name) == STATE or owner(str(name)) in skip:
            continue
        (dest / name).parent.mkdir(parents=True, exist_ok=True)
        os.link(p, dest / name)


def checkpoint(folder, key, run, block, force):
    """A block's files in `folder`, baked if they aren't there whole from the same `key`. Whether they had to be."""
    marker = folder / STATE
    record = read(marker)
    if not force and record.get("key") == key and record.get("outputs") == inventory(folder):
        return False
    if folder.exists():
        shutil.rmtree(folder)
    folder.mkdir(parents=True)
    run(folder, block)
    header = read(folder / f"block-{block}.json")
    for f in [f"floor-b{block}.bin", f"block-{block}.units", *(p["file"] for p in header["parts"])]:
        (folder / f).stat()
    marker.write_text(json.dumps(dict(key=key, outputs=inventory(folder))))
    return True


def spare_memory():
    """Bytes that could be had without swapping, or None where it can't be told."""
    try:
        if sys.platform == "darwin":
            lines = subprocess.run(["vm_stat"], capture_output=True, text=True, check=True).stdout.splitlines()
            page = int(re.search(r"page size of (\d+)", lines[0]).group(1))
            pages = {k: int(v.strip(" .")) for k, _, v in (line.partition(":") for line in lines[1:]) if v.strip(" .").isdigit()}
            return page * sum(pages.get(k, 0) for k in ("Pages free", "Pages inactive", "Pages speculative", "Pages purgeable"))
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                return int(line.split()[1]) * 1024
    except (OSError, subprocess.SubprocessError, AttributeError, ValueError):
        pass
    return None


BLOCK_MEMORY = 3 * 2**30  # what one block's process may reach


def side_by_side():
    """How many blocks to bake at once: ARDUDWY_BAKE_JOBS, or what the cores and the memory to spare allow."""
    if given := os.getenv("ARDUDWY_BAKE_JOBS"):
        return max(1, int(given))
    spare = spare_memory()
    return max(1, min((os.cpu_count() or 2) - 2, 8, int((spare if spare is not None else BLOCK_MEMORY) / BLOCK_MEMORY)))


def bake_blocks(keys, store, run, jobs, force, biggest=lambda b: 0):
    """Every block in `keys` baked into `store`, `jobs` at once, those already there from the same inputs kept. The
    first that fails stops the rest, once those running are done (each finished one is kept for the next try)."""
    todo = sorted(keys, key=biggest)
    lock, failed, made = threading.Lock(), [], []

    def work():
        while True:
            with lock:
                if failed or not todo:
                    return
                block = todo.pop()
            try:
                if checkpoint(store / block, keys[block], run, block, force):
                    with lock:
                        made.append(block)
                        print(f"block {block} baked ({len(made)}, {len(todo)} left to look at)", flush=True)
            except BaseException as e:  # noqa: B036 (raised again below, in the caller's thread)
                with lock:
                    failed.append(e)
                return

    threads = [threading.Thread(target=work) for _ in range(min(jobs, len(todo)) or 1)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    if failed:
        raise failed[0]
    print(f"blocks: {len(made)} baked, {len(keys) - len(made)} kept", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--region", default="")
    parser.add_argument("--switch", action="store_true")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--only", choices=["map", "textures", "places"])
    args = parser.parse_args()
    region = args.region or "gogledd-cymru"
    if not re.fullmatch("[a-z0-9-]+", region):
        parser.error("invalid region")
    world = Path("public/regions") / region
    if not (world / "manifest.json").is_file():
        print(f"bake: no world in {world}, skipping")
        return
    suffix = "-" + args.region if args.region else ""
    target = "switch" if args.switch else "desktop"
    # (ARDUDWY_BAKE_OUT: beside the world being played, to be put in its place once the game's closed)
    out = Path(os.getenv("ARDUDWY_BAKE_OUT") or BUILD / ("world" + ("-switch" if args.switch else "") + suffix)).resolve()
    extras = BUILD / f"extras{suffix}.json"
    heap = int(os.getenv("ARDUDWY_BAKE_HEAP", "12288"))
    if heap < 1:
        parser.error("the heap must be positive")
    if args.only and not (out / "pack.json").exists():
        parser.error("--only requires an existing pack")
    if args.switch and args.only in ("map", "places"):
        parser.error("Switch uses the raster map and places affect terrain detail")
    targets = [args.only] if args.only else [k for k in TARGETS if k != "map" or not args.switch]
    if not args.dry_run:
        BUILD.mkdir(parents=True, exist_ok=True)
        lock = (BUILD / ".bake.lock").open("a")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        world_lock = out.with_name("." + out.name + ".lock").open("a")
        fcntl.flock(world_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    old = read(out / STATE)
    before = inventory(out)
    def scan():
        return inputs(world, region, extras, target)
    # (a moment's work, and what tells which of the code the bake's made of)
    subprocess.run(["node_modules/.bin/vite", "build", "--logLevel", "warn", "--config", "ports/core/js/bake.config.ts"], check=True)
    keys = scan()
    todo = plan(old, keys, before, targets, args.force)
    if not todo or args.dry_run:
        return
    full = "geometry" in todo
    # the blocks, kept from one bake to the next (the world's own files are links to them: no room taken twice)
    store = BUILD / "blocks" / (region + ("-switch" if args.switch else ""))
    if full:
        store.mkdir(parents=True, exist_ok=True)
    png = store / "map.png"
    def run(dest, block="", only=None):
        env = dict(os.environ, ARDUDWY_REGION=region, ARDUDWY_BAKE_BLOCK=block,
                   ARDUDWY_BAKE_MAP_ONLY=str(int(only == "map")), ARDUDWY_BAKE_LOOKS_ONLY="0",
                   ARDUDWY_BAKE_TEXTURES_ONLY=str(int(only == "textures")), ARDUDWY_MAP_PNG=str(png))
        started = time.monotonic()
        if not block:
            print(f"bake: {only or 'the whole map, and the blocks joined'}", flush=True)
        subprocess.run(["node", f"--max-old-space-size={heap}", BUNDLE, "public/", str(dest)+"/", extras, target],
                       check=True, env=env)
        if not block:
            print(f"finished in {time.monotonic()-started:.1f}s", flush=True)

    with tempfile.TemporaryDirectory(dir=out.parent, prefix=".baking-") as tmp:
        stage = Path(tmp)
        if full:
            started = time.monotonic()
            code = {k: v for k, v in keys["geometry"].items() if k in ("blocks", "target", "part")}
            made_from = block_keys(world, code, store / "digests.json")
            print(f"{len(made_from)} blocks looked at in {time.monotonic()-started:.1f}s", flush=True)
            jobs = side_by_side()
            print(f"bake: {jobs} blocks at once", flush=True)
            sizes = {b: sum(p.stat().st_size for p in files(store / b)) if (store / b).exists() else 0 for b in made_from}
            bake_blocks(made_from, store, run, jobs, args.force, lambda b: sizes[b])
            print(f"blocks done in {time.monotonic()-started:.1f}s", flush=True)
            for block in made_from:
                link_tree(store / block, stage)
            run(stage)
            if not args.switch:
                subprocess.run(["node", "ports/floorlow.mjs", str(stage)], check=True)  # (for a world joined to others)
            if (out / "joined.json").exists():
                shutil.copyfile(out / "joined.json", stage / "joined.json")  # (which worlds it's joined to: not the bake's own)
            todo = targets
        else:
            link_tree(out, stage, todo)
            for k in todo:
                if k == "places":
                    if (world / "places.json").exists():
                        shutil.copyfile(world / "places.json", stage / "places.json")
                else:
                    run(stage, only=k)
        validate(stage)
        if keys != scan():
            raise RuntimeError("bake inputs changed during generation")
        for k in todo:
            old.setdefault("inputs", {})[k] = keys[k]
        after = inventory(stage)
        for k in todo:
            old.setdefault("outputs", {})[k] = after[k]
        (stage / STATE).write_text(json.dumps(old))
        stage.chmod(0o755)
        exchange(stage, out)
        if full and stage.exists() and not read(stage / STATE).get("inputs", {}).get("geometry"):
            # A pre-incremental world may include untracked files. Preserve it intact.
            backup = out.with_name(f".{out.name}.previous-{time.time_ns()}")
            stage.rename(backup)
            print(f"previous world kept at {backup}")
        if full and not args.switch and png.exists():
            shutil.copyfile(png, world / ".map.png.tmp")
            (world / ".map.png.tmp").replace(world / "map.png")
    if full:
        for gone in [d for d in store.iterdir() if d.is_dir() and d.name not in made_from]:
            shutil.rmtree(gone)  # (a block no longer on the map)


if __name__ == "__main__":
    main()
