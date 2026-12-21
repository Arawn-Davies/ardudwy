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

PACKAGE = Path(__file__).parent


def _code_key() -> str:
    # any change to the pipeline's code makes every tile again (safe, and code changes are rare); or the key given in
    # ARDUDWY_CODE_KEY: an earlier run's, to keep its tiles through an edit that doesn't touch how a tile is made
    if given := os.environ.get("ARDUDWY_CODE_KEY"):
        return given
    h = hashlib.sha256()
    for f in sorted(PACKAGE.glob("*.py")):
        h.update(f.name.encode())
        h.update(f.read_bytes())
    return h.hexdigest()


CODE_KEY = _code_key()


def key(*parts) -> str:
    """A cache key for `parts` (anything JSON can write), with the pipeline's code in it."""
    text = json.dumps([CODE_KEY, *parts], sort_keys=True, separators=(",", ":"), default=list)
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
