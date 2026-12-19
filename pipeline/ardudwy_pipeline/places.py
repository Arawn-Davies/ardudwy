"""Place names for telling the player where they are.

Two sources, both OpenStreetMap: place nodes (towns, villages, hamlets,
localities) in their own small snapshot, regions/<id>/osm/osm-places.json,
refreshed with `refresh-places`; and named areas (estates, playing fields,
the castle, the golf course, the beach, the nature reserve) from the main
snapshot. `places` writes both, in world metres, to public/regions/gogledd-cymru/places.json.
"""

from typing import Callable

PLACE_KINDS = ("town", "village", "hamlet", "locality", "suburb", "neighbourhood", "quarter")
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
    return f'[out:json][timeout:60];node["place"]({bbox});out;'


def normalise_places(raw: dict, to_bng: Callable[[float, float], tuple[float, float]], retrieved: str) -> dict:
    places = []
    for el in raw.get("elements", []):
        tags = el.get("tags", {})
        if el.get("type") != "node" or tags.get("place") not in PLACE_KINDS or not tags.get("name"):
            continue
        e, n = to_bng(el["lon"], el["lat"])
        places.append({"id": el["id"], "name": tags["name"], "place": tags["place"], "point": [round(e, 2), round(n, 2)]})
    places.sort(key=lambda p: p["id"])
    return {
        "source": "OpenStreetMap, via the Overpass API",
        "licence": "ODbL-1.0",
        "retrieved": retrieved,
        "osm_base": raw.get("osm3s", {}).get("timestamp_osm_base", ""),
        "crs": "EPSG:27700",
        "places": places,
    }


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
        out_places.append({"name": p["name"], "kind": p["place"], "x": x, "z": z})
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
    return {"source": "OpenStreetMap", "licence": "ODbL-1.0", "places": out_places, "areas": areas}
