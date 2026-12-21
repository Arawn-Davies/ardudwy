"""The size budgets a built world's files are held to (the county-scale design's budgets, checked by `build`).

A sector's files are fetched whole as you near it, and a tile's as its ground comes in: one too big stalls the
game when it arrives and holds more memory than the platform's budget allows for the loaded radius. Today's
biggest (Ardudwy, 2026-12-20) are well inside these: trees.bin 7.2 MB, roads.json 0.7 MB, a tile's height 132 KB.
"""

from dataclasses import dataclass, field
from pathlib import Path

MB = 1024 * 1024


def _sector_file() -> dict[str, int]:
    return {
        # (a city's centre: Leicester's packs 5 MB of buildings into a sector; parsing 8 MB is still well under a
        # frame's stall, and the sector's total, what's held in memory, is unchanged)
        "roads.json": 8 * MB,
        "buildings.json": 8 * MB,
        "barriers.json": 4 * MB,
        "water.json": 2 * MB,
        "trees.bin": 24 * MB,
        "trees.idx": 8 * MB,
        "bushes.bin": 12 * MB,
        "bushes.idx": 4 * MB,
        # (a full sector's 4 m ground is 2.1 MB and its cover 0.3 MB, whatever's on it)
        "coarse.bin": 4 * MB,
        "coarse_cover.bin": 1 * MB,
    }


@dataclass(frozen=True)
class Budgets:
    """Bytes: each sector file by name (`sector_file_other` for one not named), a sector's files together, and
    each tile file."""

    sector_file: dict[str, int] = field(default_factory=_sector_file)
    sector_file_other: int = 2 * MB
    sector_total: int = 48 * MB
    tile_file: int = 512 * 1024


def over_budget(world: Path, budgets: Budgets = Budgets()) -> list[str]:
    """What in the built world at `world` is over its budget, one line each (path under it: size, budget)."""
    out: list[str] = []
    sectors = world / "sectors"
    for sector in sorted(p for p in sectors.iterdir() if p.is_dir()) if sectors.is_dir() else []:
        total = 0
        for f in sorted(p for p in sector.iterdir() if p.is_file()):
            n = f.stat().st_size
            total += n
            limit = budgets.sector_file.get(f.name, budgets.sector_file_other)
            if n > limit:
                out.append(f"sectors/{sector.name}/{f.name}: {n} bytes, over its {limit}")
        if total > budgets.sector_total:
            out.append(f"sectors/{sector.name}: {total} bytes in all, over its {budgets.sector_total}")
    tiles = world / "tiles"
    for f in sorted(p for p in tiles.rglob("*") if p.is_file()) if tiles.is_dir() else []:
        n = f.stat().st_size
        if n > budgets.tile_file:
            out.append(f"{f.relative_to(world).as_posix()}: {n} bytes, over its {budgets.tile_file}")
    return out
