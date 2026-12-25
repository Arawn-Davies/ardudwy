"""A cache of built tiles, so a world rebuild only redoes the tiles whose inputs changed.

Each tile's heights and land cover are stored under a hash of exactly what they're made from: the
pipeline's code, the tile's place, the LiDAR windows that overlap it (by their checksums), OS Terrain 50,
the lakes carved into it and the areas that colour it. Adding a new area, or refreshing OpenStreetMap,
then rebuilds only the tiles those changes touch. The cache lives under data/cache/ (not in git).
"""

import hashlib
import json
import os
from pathlib import Path

from .stagecache import code_reached

PACKAGE = Path(__file__).parent


# What makes each kind, by the functions it's made with (stagecache.py code_reached: what they run, no more).
PRODUCERS = {
    "height": ("build._heights_of",),
    "cover": ("build._cover_of",),
    "level": ("build._levelled",),
}
# Code that makes the same tiles as the code before it, and that code's key: {kind: {fingerprint: key}}. An edit that's
# quicker, or tidier, or about something else in the same functions, keeps every tile a county's build has made. Only
# with proof: scripts/same-tiles.py makes some hundreds of the kept tiles again, compares them byte for byte, and
# writes the line to put here.
SAME = {
    # 2026-12-24: the areas asked by rows, a neighbouring world's ease (none here), keys by the code reached: 501 of
    # Gogledd Cymru's tiles the same; levelling.py itself unchanged
    "height": {"2edb31341525ba3fcf14f9cb520bd48bab1d9301482086a107816644a6d114aa": "c524be1958ed166489d2c926ed99f436a0da8533376fe37fd33157f40f198475"},
    "cover": {"b30f7bb918ca9994aa1d6aae5cf3d86629d37ddc9cb091a7afc0e46310df92cd": "45d599b2a53c7d146f57755e19791a90b9d120f927728c30dc34d8ae0e1e1c0c"},
    "level": {"48f138eef7cd1d3705f42b15a448f40a416960d34faddc123335bc258be57c5c": "df7ce8b375778f4a0d94026a3e8d5d4f6fbbb44681b12dc8919706dbe41b045d"},
}


def _fingerprint(kind, package):
    return code_reached(*PRODUCERS[kind], package=package)


def _code_key(kind="height", package=PACKAGE):
    if given := os.environ.get("ARDUDWY_CODE_KEY"):
        return given
    fingerprint = _fingerprint(kind, package)
    return SAME.get(kind, {}).get(fingerprint, fingerprint)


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
