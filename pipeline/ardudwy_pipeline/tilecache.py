"""A cache of built tiles, so a world rebuild only redoes the tiles whose inputs changed.

Each tile's heights and land cover are stored under a hash of exactly what they're made from: the
pipeline's code, the tile's place, the LiDAR windows that overlap it (by their checksums), OS Terrain 50,
the lakes carved into it and the areas that colour it. Adding a new area, or refreshing OpenStreetMap,
then rebuilds only the tiles those changes touch. The cache lives under data/cache/ (not in git).
"""

import ast
import hashlib
import json
import os
from pathlib import Path

from .stagecache import code_of

PACKAGE = Path(__file__).parent


# At 789a6ab all three kinds used the hash of the entire package. Keep its
# cache only while the actual producers still match that revision.
LEGACY = "2596bc89680037599dc24a8574039fc2349a3ac019c6733dd1b773fc3648d74b"
BASELINE = {
    "height": "80ce457ff54cac47aa857e441258f54ae359ba3a9d75e13763b228c06a4a9693",
    "cover": "adc9ef69c8de200d170b647bdfad5e1fea9a3c8b55b30b6b595e13596d57787a",
    "level": "60fac0baf964da05332064f562abfda286ff8fe47dd006f7c353aede60317478",
}
PRODUCERS = {
    "height": ("terrain", {"_measure_tile", "_rasters_under", "_carve_on_tile", "_carve_index", "RASTER_KINDS", "WINDOW_MARGIN"}),
    "cover": ("landcover", {"_measure_tile"}),
    "level": ("levelling", {"_level_tile_job", "_bilinear", "_write_heights"}),
}


def _fingerprint(kind, package):
    module, names = PRODUCERS[kind]
    source = (package / "build.py").read_text()
    tree = ast.parse(source)
    lines = source.splitlines(keepends=True)
    h = hashlib.sha256(code_of(module, package=package).encode())
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name in names or (
            isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id in names for t in node.targets)
        ):
            h.update("".join(lines[node.lineno - 1:node.end_lineno]).encode())
    return h.hexdigest()


def _code_key(kind="height", package=PACKAGE):
    if given := os.environ.get("ARDUDWY_CODE_KEY"):
        return given
    fingerprint = _fingerprint(kind, package)
    return LEGACY if fingerprint == BASELINE.get(kind) else fingerprint


CODE_KEYS = {kind: _code_key(kind) for kind in PRODUCERS}
CODE_KEY = CODE_KEYS["height"]


def key(*parts) -> str:
    """Cover and level both include their input height key."""
    text = json.dumps([CODE_KEYS[parts[0]], *parts], sort_keys=True, separators=(",", ":"), default=list)
    return hashlib.sha256(text.encode()).hexdigest()


class TileCache:
    def __init__(self, root: Path | None):
        self.root = Path(root) if root else None
        self.hits = 0
        self.misses = 0

    def _path(self, k: str) -> Path:
        return self.root / k[:2] / f"{k}.bin"

    def get(self, k: str) -> bytes | None:
        if self.root is None:
            return None
        p = self._path(k)
        if p.exists():
            self.hits += 1
            return p.read_bytes()
        self.misses += 1
        return None

    def put(self, k: str, data: bytes) -> None:
        if self.root is None:
            return
        p = self._path(k)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_bytes(data)
        tmp.replace(p)
