"""World configuration loaded from a region pack's region.toml (regions/<id>/)."""

import tomllib
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class WorldConfig:
    origin_e: int
    origin_n: int
    tile_size: int
    bounds_e: tuple[int, int]
    bounds_n: tuple[int, int]
    backdrop_spacing: int
    backdrop_samples: int
    # Rectangles (e_min, n_min, e_max, n_max) the detailed tiles cover; empty means the bounds
    areas: tuple[tuple[int, int, int, int], ...] = ()


def load_config(path: Path) -> WorldConfig:
    with open(path, "rb") as f:
        raw = tomllib.load(f)
    return WorldConfig(
        origin_e=raw["origin_e"],
        origin_n=raw["origin_n"],
        tile_size=raw["tile_size"],
        bounds_e=tuple(raw["bounds_e"]),
        bounds_n=tuple(raw["bounds_n"]),
        backdrop_spacing=raw["backdrop_spacing"],
        backdrop_samples=raw["backdrop_samples"],
        areas=tuple(tuple(a) for a in raw.get("areas", [])),
    )
