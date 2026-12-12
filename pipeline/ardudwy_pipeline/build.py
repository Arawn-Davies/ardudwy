"""Write the world: terrain tiles, backdrop and manifest."""

import json
import shutil
from pathlib import Path

from .backdrop import build_backdrop
from .config import WorldConfig
from .fetch import Source
from .grid import slice_tiles
from .terrain import HEIGHT_OFFSET, HEIGHT_SCALE, build_tile

MANIFEST_VERSION = 1
BACKDROP_FILE = "backdrop/height.bin"


def _write_heights(path: Path, values) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(values.astype("<u2").tobytes())


def build_world(
    cfg: WorldConfig, dtm: Path, terrain50: Path, sources: list[Source], out_dir: Path
) -> None:
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)

    tiles = []
    for tx, tz in slice_tiles(cfg):
        rel = f"tiles/{tx}_{tz}/height.bin"
        _write_heights(out_dir / rel, build_tile(tx, tz, cfg, dtm, terrain50))
        tiles.append({"file": rel, "tx": tx, "tz": tz})

    _write_heights(out_dir / BACKDROP_FILE, build_backdrop(cfg, terrain50))

    manifest = {
        "attribution": list(dict.fromkeys(s.attribution for s in sources)),
        "backdrop": {
            "file": BACKDROP_FILE,
            "samples": cfg.backdrop_samples,
            "spacing": cfg.backdrop_spacing,
        },
        "height": {"offset": int(HEIGHT_OFFSET), "scale": HEIGHT_SCALE},
        "origin": {"e": cfg.origin_e, "n": cfg.origin_n},
        "samples": cfg.tile_size + 1,
        "tileSize": cfg.tile_size,
        "tiles": tiles,
        "version": MANIFEST_VERSION,
    }
    text = json.dumps(manifest, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    (out_dir / "manifest.json").write_text(text, encoding="utf-8")
