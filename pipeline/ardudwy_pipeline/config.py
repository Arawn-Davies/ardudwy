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
    # The worlds this one is joined to (their region ids, beside it in regions/): tiles they have are left to them
    beside: tuple["WorldConfig", ...] = ()
    # Worlds with an origin of their own set down against this one (region.toml's [[joined]]): their tiles are left
    # to them too, roads run over the edge to meet theirs, and the ground eases into theirs there (ease.py)
    joined: tuple["Joined", ...] = ()


@dataclass(frozen=True)
class Joined:
    """A world joined on: how far its origin is east and south of this one's as the game sets it down, in metres."""

    region: str
    east: int
    south: int
    world: WorldConfig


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
        beside=tuple(load_config(path.parent.parent / other / path.name) for other in raw.get("beside", [])),
        joined=tuple(
            Joined(j["region"], j["east"], j["south"], load_config(path.parent.parent / j["region"] / path.name)) for j in raw.get("joined", [])
        ),
    )
