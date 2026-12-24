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
import time

BUILD = Path("ports/build")
BUNDLE = BUILD / "bake.mjs"
DEPS = BUILD / "bake-inputs.json"
STATE = ".bake.json"
MAP_CODE = {"ports/core/js/mapShapes.ts", "ports/core/js/mapVector.ts"}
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


def inputs(world, region, extras, target, shards):
    # Vite supplies the transitive input list. Hash the small sources, stat the large data files.
    paths = set(read(DEPS)) | {"package-lock.json", "ports/core/js/bake.config.ts"}
    paths.add(f"regions/{region}/index.ts")
    code = {}
    for name in sorted(paths):
        if name.startswith("regions/") and not name.startswith(f"regions/{region}/"):
            continue
        p = Path(name)
        code[name] = hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
    places = world / "places.json"
    ignore = {world / "map.png", world / ".map.png.tmp"}
    if target == "desktop":
        ignore.add(places)
    data = digest(sorted((str(p), stamp(p)) for p in files(world) if p not in ignore))
    common = dict(region=region, target=target, world=data,
                  code=digest({k: v for k, v in code.items() if k not in MAP_CODE}))
    geometry = dict(common, scenery=stamp(extras) if extras.exists() else None, shards=shards,
                    margin=os.getenv("ARDUDWY_BAKE_MARGIN"), part=os.getenv("ARDUDWY_PACK_PART"))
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


def checkpoint(folder, key, run, k, force):
    # The join removes its own links to intermediate files. A failed join can reuse the originals.
    marker = folder / STATE
    record = read(marker)
    if not force and record.get("key") == key and record.get("outputs") == inventory(folder):
        print(f"shard {k}: reusing completed work", flush=True)
        return
    if folder.exists():
        shutil.rmtree(folder)
    folder.mkdir()
    run(folder, k)
    header = read(folder / f"shard-{k}.json")
    for f in [f"floor-s{k}.bin", f"shard-{k}.units", *(p["file"] for p in header["parts"])]:
        (folder / f).stat()
    marker.write_text(json.dumps(dict(key=key, outputs=inventory(folder))))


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
    shards = int(os.getenv("ARDUDWY_BAKE_SHARDS", "1"))
    heap = int(os.getenv("ARDUDWY_BAKE_HEAP", "12288"))
    if shards < 1 or heap < 1:
        parser.error("shard count and heap must be positive")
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
        return inputs(world, region, extras, target, shards)
    keys = scan()
    todo = plan(old, keys, before, targets, args.force)
    if not todo or args.dry_run:
        return
    if todo != ["places"]:
        subprocess.run(["node_modules/.bin/vite", "build", "--config", "ports/core/js/bake.config.ts"], check=True)
        # A new import can change the dependency graph.
        updated = scan()
        if keys != updated:
            keys = updated
            todo = plan(old, keys, before, targets, args.force)
    if not todo:
        return
    full = "geometry" in todo
    cache = out.with_name("." + out.name + ".shards")
    if full:
        cache.mkdir(exist_ok=True)
    png = cache / "map.png"
    def run(dest, k, only=None):
        env = dict(os.environ, ARDUDWY_REGION=region, ARDUDWY_BAKE_SHARD=f"{k}/{shards}",
                   ARDUDWY_BAKE_MAP_ONLY=str(int(only == "map")), ARDUDWY_BAKE_LOOKS_ONLY="0",
                   ARDUDWY_BAKE_TEXTURES_ONLY=str(int(only == "textures")), ARDUDWY_MAP_PNG=str(png))
        started = time.monotonic()
        print(f"bake: {only or f'shard {k}/{shards}'} (heap {heap} MiB)", flush=True)
        subprocess.run(["node", f"--max-old-space-size={heap}", BUNDLE, "public/", str(dest)+"/", extras, target],
                       check=True, env=env)
        print(f"finished in {time.monotonic()-started:.1f}s", flush=True)

    with tempfile.TemporaryDirectory(dir=out.parent, prefix=".baking-") as tmp:
        stage = Path(tmp)
        if full:
            # Serial by default: a shard count sets restart granularity, never multiplies heap use.
            for k in range(1, shards):
                folder = cache / str(k)
                # Captured scenery is appended by shard zero alone.
                shard_key = {name: v for name, v in keys["geometry"].items() if name != "scenery"}
                checkpoint(folder, shard_key, run, k, args.force)
                link_tree(folder, stage)
            run(stage, 0)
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
                    run(stage, 0, k)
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
        shutil.rmtree(cache)


if __name__ == "__main__":
    main()
