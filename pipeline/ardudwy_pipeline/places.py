"""Place names for telling the player where they are.

Two sources, both OpenStreetMap: place nodes (towns, villages, hamlets,
localities) in their own small snapshot, regions/<id>/osm/osm-places.json,
refreshed with `refresh-places`; and named areas (estates, playing fields,
the castle, the golf course, the beach, the nature reserve) from the main
snapshot. `places` writes both, in world metres, to public/regions/gogledd-cymru/places.json.
"""

from typing import Callable

PLACE_KINDS = ("city", "town", "village", "hamlet", "locality", "suburb", "neighbourhood", "quarter", "farm", "isolated_dwelling", "island", "islet")
# memorials too small to name on a map: a plaque, a bench, a stone set in the pavement
SMALL_MEMORIALS = {"plaque", "blue_plaque", "bench", "stolperstein", "ghost_bike", "stone", "tree", "board"}
# Named features of the land, by their tags: what the map names besides the settlements (the kind it's given)
FEATURE_KINDS = (
    ("natural", "peak", "peak"), ("natural", "hill", "peak"), ("natural", "bay", "bay"), ("natural", "cape", "cape"),
    ("natural", "saddle", "pass"), ("natural", "valley", "valley"), ("natural", "water", "water"),
    ("waterway", "river", "river"), ("natural", "wood", "wood"), ("landuse", "forest", "wood"),
    # what a visitor would look for by name: the castles, memorials, cathedrals, stadiums, museums, universities
    ("historic", "castle", "landmark"), ("historic", "memorial", "landmark"), ("historic", "monument", "landmark"),
    ("building", "cathedral", "landmark"), ("leisure", "stadium", "landmark"), ("tourism", "museum", "landmark"),
    ("tourism", "attraction", "landmark"), ("amenity", "university", "landmark"),
)  # fmt: skip
AREA_KINDS = {
    ("landuse", "residential"), ("leisure", "recreation_ground"), ("leisure", "park"), ("historic", "castle"),
    ("leisure", "golf_course"), ("natural", "beach"), ("leisure", "nature_reserve"), ("amenity", "hospital"),
    ("aeroway", "aerodrome"),
}  # fmt: skip


# Buildings mapped in OpenStreetMap without their name or use (as of 2026-12), named here by their way id:
# the health centre on Ffordd Morfa, Harlech (NHS: Ardudwy Health Centre, LL46 2US)
NAMED_BUILDINGS = {1559238425: ("Ardudwy Health Centre", "health_centre")}


def places_query(south: float, west: float, north: float, east: float) -> str:
    bbox = f"{south:.5f},{west:.5f},{north:.5f},{east:.5f}"
    # the settlements, and the land's named features: lakes, rivers and woods as their middles (out center)
    return (
        f'[out:json][timeout:120];('
        f'node["place"]({bbox});'
        f'node["natural"~"^(peak|hill|bay|cape|saddle|valley)$"]["name"]({bbox});'
        f'way["natural"="water"]["name"]({bbox});relation["natural"="water"]["name"]({bbox});'
        f'way["waterway"="river"]["name"]({bbox});'
        f'way["natural"="wood"]["name"]({bbox});way["landuse"="forest"]["name"]({bbox});relation["landuse"="forest"]["name"]({bbox});'
        f'way["natural"="bay"]["name"]({bbox});'
        f'nwr["historic"~"^(castle|memorial|monument)$"]["name"]({bbox});nwr["building"="cathedral"]["name"]({bbox});'
        f'nwr["leisure"="stadium"]["name"]({bbox});nwr["tourism"~"^(attraction|museum)$"]["name"]({bbox});'
        f'nwr["amenity"="university"]["name"]({bbox});'
        f');out center;'
    )


def lonlats_of(raw: dict) -> list[tuple[float, float]]:
    """Every (lon, lat) normalise_places will convert: the nodes, and the middles (out center) of ways and relations."""
    out = []
    for el in raw.get("elements", []):
        at = el if el.get("type") == "node" else el.get("center")
        if at and "lon" in at and "lat" in at:
            out.append((at["lon"], at["lat"]))
    return out


def normalise_places(raw: dict, to_bng: Callable[[float, float], tuple[float, float]], retrieved: str) -> dict:
    places = []
    for el in raw.get("elements", []):
        tags = el.get("tags", {})
        if not tags.get("name"):
            continue
        kind = tags.get("place") if tags.get("place") in PLACE_KINDS and el.get("type") == "node" else None
        if kind is None:
            kind = next((k for key, value, k in FEATURE_KINDS if tags.get(key) == value), None)
        if kind is None or tags.get("memorial") in SMALL_MEMORIALS:
            continue
        # a node where it is; a way or relation (a lake, a river, a wood) at its middle
        at = el if el.get("type") == "node" else el.get("center")
        if not at or "lon" not in at or "lat" not in at:
            continue
        e, n = to_bng(at["lon"], at["lat"])
        place = {"id": el["id"], "name": tags["name"], "place": kind, "point": [round(e, 2), round(n, 2)]}
        ele = _metres(tags.get("ele"))
        if kind == "peak" and ele is not None:
            place["ele"] = ele
        places.append(place)
    places.sort(key=lambda p: p["id"])
    return {
        "source": "OpenStreetMap, via the Overpass API",
        "licence": "ODbL-1.0",
        "retrieved": retrieved,
        "osm_base": raw.get("osm3s", {}).get("timestamp_osm_base", ""),
        "crs": "EPSG:27700",
        "places": places,
    }


def _metres(text) -> int | None:
    """A height as tagged ("720", "623 m"), in whole metres; None if it isn't one."""
    import re

    m = re.match(r"\s*(-?\d+(?:\.\d+)?)", str(text)) if text is not None else None
    return round(float(m.group(1))) if m else None


def _area_kind(tags: dict) -> str | None:
    for key, value in AREA_KINDS:
        if tags.get(key) == value:
            return value
    return None


def build_places(places_snap: dict, osm_snap: dict, cfg) -> dict:
    """Place points and named areas in world metres (x east, z south)."""
    def world(e: float, n: float) -> tuple[float, float]:
        return (round(float(e - cfg.origin_e), 2), round(float(cfg.origin_n - n), 2))

    out_places = []
    # OSM's place nodes, then the hand-mapped ones carried in the main snapshot (from osm-additions.json)
    for p in list(places_snap["places"]) + list(osm_snap.get("places", [])):
        x, z = world(*p["point"])
        out_places.append({"name": p["name"], "kind": p["place"], "x": x, "z": z, **({"ele": p["ele"]} if "ele" in p else {})})
    areas = []
    for w in osm_snap["ways"]:
        tags = w["tags"]
        kind = _area_kind(tags)
        if w["id"] in NAMED_BUILDINGS:
            tags = {**tags, "name": NAMED_BUILDINGS[w["id"]][0]}
            kind = NAMED_BUILDINGS[w["id"]][1]
        pts = w["points"]
        if not kind or not tags.get("name") or len(pts) < 4 or pts[0] != pts[-1]:
            continue
        flat: list[float] = []
        for e, n in pts[:-1]:
            flat.extend(world(e, n))
        areas.append({"name": tags["name"], "kind": kind, "points": flat})
        if kind == "aerodrome":
            # named on the map too, at the middle of its bounds (no settlement names it: it's out on the morfa)
            xs, zs = flat[0::2], flat[1::2]
            out_places.append({"name": tags["name"], "kind": kind, "x": round((min(xs) + max(xs)) / 2, 2), "z": round((min(zs) + max(zs)) / 2, 2)})
    return {"source": "OpenStreetMap", "licence": "ODbL-1.0", "places": out_places, "areas": areas,
            "streets": street_index(osm_snap["ways"], cfg.origin_e, cfg.origin_n)}


def street_index(ways, origin_e=0, origin_n=0):
    """Keep a point on the longest section of each named street per neighbourhood."""
    from math import hypot

    groups = {}
    for way in ways:
        tags = way["tags"]
        name = tags.get("name")
        pts = way["points"]
        if not name or not tags.get("highway") or len(pts) < 2:
            continue
        lengths = [hypot(x-u, y-v) for (x, y), (u, v) in zip(pts, pts[1:])]
        length = sum(lengths)
        remaining = length / 2
        for i, size in enumerate(lengths):
            if size and remaining <= size:
                x, y = pts[i]
                u, v = pts[i+1]
                x = round(x + (u-x)*remaining/size - origin_e, 2)
                z = round(origin_n - y - (v-y)*remaining/size, 2)
                entries = groups.setdefault(name, [])
                for j, (old, a, b) in enumerate(entries):
                    if hypot(x-a, z-b) < 800:
                        if length > old:
                            entries[j] = (length, x, z)
                        break
                else:
                    entries.append((length, x, z))
                break
            remaining -= size
    return [{"name": name, "kind": "street", "x": x, "z": z}
            for name, entries in groups.items() for _, x, z in entries]
