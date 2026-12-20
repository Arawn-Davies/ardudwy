"""The world cut into sectors (SECTOR metres square), so a map the size of a county is loaded by the sectors near
you, not whole (the regions roadmap, Phase 2).

`write_sectors(out_dir)` reads a built world's whole-map layers and writes sectors/<sx>_<sz>/: each road, wall and
water body whole in every sector it touches, each building in the sector its middle is in, each tree and bush where
it stands. Every item carries its place in the map's own list (`n`; for plants, a .idx of them), so the sectors
near you merged back together, by id, are the map's lists in the map's own order. The manifest lists the sectors.
"""

import json
import math
import struct
from pathlib import Path

SECTOR = 4096  # metres: 16 tiles of 256 m
STEP = 16  # metres between the points a line is looked at along, for the sectors it passes through

LINE_LAYERS = {"roads": "roads", "barriers": "barriers"}  # file -> its list's key: lines, whole in each sector
AREA_LAYERS = {"water": "water"}  # by the box round them
POINT_LAYERS = {"buildings": "buildings"}  # by their middle


def _sector(x: float, z: float) -> tuple[int, int]:
    return math.floor(x / SECTOR), math.floor(z / SECTOR)


def _line_sectors(points: list[float]) -> set[tuple[int, int]]:
    out = {_sector(points[0], points[1])}
    for i in range(0, len(points) - 3, 2):
        x0, z0, x1, z1 = points[i : i + 4]
        n = max(1, math.ceil(math.hypot(x1 - x0, z1 - z0) / STEP))
        for k in range(1, n + 1):
            out.add(_sector(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n))
    return out


def _box_sectors(points: list[float]) -> set[tuple[int, int]]:
    xs, zs = points[0::2], points[1::2]
    (a, b), (c, d) = _sector(min(xs), min(zs)), _sector(max(xs), max(zs))
    return {(i, j) for i in range(a, c + 1) for j in range(b, d + 1)}


def _middle_sector(points: list[float]) -> set[tuple[int, int]]:
    xs, zs = points[0::2], points[1::2]
    return {_sector(sum(xs) / len(xs), sum(zs) / len(zs))}


def write_sectors(out_dir: Path) -> int:
    """Write `out_dir`'s sectors and list them in its manifest; how many sectors."""
    manifest_path = out_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    files: dict[tuple[int, int], dict[str, list]] = {}
    layers: list[str] = []

    def add(sector, layer, item):
        files.setdefault(sector, {}).setdefault(layer, []).append(item)

    for layer, key in {**LINE_LAYERS, **AREA_LAYERS, **POINT_LAYERS}.items():
        entry = manifest.get(layer)
        if not entry:
            continue
        layers.append(layer)
        items = json.loads((out_dir / entry["file"]).read_text(encoding="utf-8"))[key]
        where = _line_sectors if layer in LINE_LAYERS else _box_sectors if layer in AREA_LAYERS else _middle_sector
        for n, item in enumerate(items):
            for s in where(item["points"]):
                add(s, layer, {**item, "n": n})

    plants: dict[tuple[int, int], dict[str, tuple[bytearray, list[int]]]] = {}
    for kind, entry in (manifest.get("vegetation") or {}).items():
        layers.append(kind)
        data = (out_dir / entry["file"]).read_bytes()
        for n in range(len(data) // 12):
            x, y, z = struct.unpack_from("<3f", data, n * 12)
            buf, idx = plants.setdefault(_sector(x, z), {}).setdefault(kind, (bytearray(), []))
            buf += data[n * 12 : n * 12 + 12]
            idx.append(n)

    sectors = sorted(set(files) | set(plants))
    for s in sectors:
        d = out_dir / "sectors" / f"{s[0]}_{s[1]}"
        d.mkdir(parents=True, exist_ok=True)
        # (every layer in every sector, empty where there's nothing: the game never asks for what isn't there)
        for layer in layers:
            if layer in (manifest.get("vegetation") or {}):
                continue
            key = {**LINE_LAYERS, **AREA_LAYERS, **POINT_LAYERS}[layer]
            items = files.get(s, {}).get(layer, [])
            (d / f"{layer}.json").write_text(json.dumps({key: items}, separators=(",", ":")) + "\n", encoding="utf-8")
        for kind in manifest.get("vegetation") or {}:
            buf, idx = plants.get(s, {}).get(kind, (bytearray(), []))
            name = Path(manifest["vegetation"][kind]["file"]).stem
            (d / f"{name}.bin").write_bytes(bytes(buf))
            (d / f"{name}.idx").write_bytes(struct.pack(f"<{len(idx)}I", *idx))
    manifest["sectors"] = {"size": SECTOR, "layers": layers, "list": [list(s) for s in sectors]}
    manifest_path.write_text(json.dumps(manifest, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    return len(sectors)
