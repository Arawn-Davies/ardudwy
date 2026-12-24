"""The map's OpenStreetMap read from a local extract (Geofabrik's region .osm.pbf), not asked of Overpass piece by
piece: a county's 400 pieces took Overpass four hours, the extract a minute to download and minutes to read.

The answer is what Overpass gives for the query in osm.overpass_query over the same boxes, `out geom`: the ways of
the kinds asked for with any point in a box, each with its whole geometry, and the multipolygon relations of the
kinds asked for with any member in a box, each member way with its geometry."""

from pathlib import Path

import osmium

WAY_KEYS = ("highway", "building", "natural", "landuse", "leisure", "golf", "barrier", "aeroway")
REL_KEYS = ("natural", "landuse", "leisure", "building", "water")


def _way_wanted(t: dict) -> bool:
    return (
        any(k in t for k in WAY_KEYS)
        or t.get("historic") == "castle"
        or t.get("amenity") in ("hospital", "parking", "marketplace")
        or t.get("place") == "square"
    )


def _rel_wanted(t: dict) -> bool:
    return t.get("type") == "multipolygon" and (
        any(k in t for k in REL_KEYS) or t.get("amenity") in ("parking", "marketplace") or t.get("place") == "square"
    )


class _Boxes:
    """Lon/lat boxes, looked up through a coarse grid (hundreds of boxes, millions of points)."""

    CELL = 0.05

    def __init__(self, boxes: list[tuple[float, float, float, float]]):
        self.boxes = boxes
        self.grid: dict[tuple[int, int], list[int]] = {}
        for i, (w, s, e, n) in enumerate(boxes):
            for gx in range(int(w // self.CELL), int(e // self.CELL) + 1):
                for gy in range(int(s // self.CELL), int(n // self.CELL) + 1):
                    self.grid.setdefault((gx, gy), []).append(i)

    def has(self, lon: float, lat: float) -> bool:
        for i in self.grid.get((int(lon // self.CELL), int(lat // self.CELL)), ()):
            w, s, e, n = self.boxes[i]
            if w <= lon <= e and s <= lat <= n:
                return True
        return False


def extract_elements(pbf: Path, boxes: list[tuple[float, float, float, float]]) -> dict:
    """Overpass's answer, from the extract at `pbf`, for `boxes` (west, south, east, north in degrees)."""
    inside = _Boxes(boxes)

    # first the relations wanted, and which ways they're made of
    rels: dict[int, dict] = {}
    members: set[int] = set()

    class Rels(osmium.SimpleHandler):
        def relation(self, r):
            t = {tag.k: tag.v for tag in r.tags}
            if not _rel_wanted(t):
                return
            ms = [(m.ref, m.role) for m in r.members if m.type == "w"]
            if ms:
                rels[r.id] = {"tags": t, "members": ms}
                members.update(ref for ref, _ in ms)

    Rels().apply_file(str(pbf))

    ways: list[dict] = []
    shapes: dict[int, list[dict]] = {}
    in_box: set[int] = set()

    class Ways(osmium.SimpleHandler):
        def way(self, w):
            wanted = members and w.id in members
            t = None
            if not wanted:
                t = {tag.k: tag.v for tag in w.tags}
                if not t or not _way_wanted(t):
                    return
            geom = []
            hit = False
            for nd in w.nodes:
                if not nd.location.valid():
                    continue
                lon, lat = round(nd.location.lon, 7), round(nd.location.lat, 7)
                geom.append({"lat": lat, "lon": lon})
                hit = hit or inside.has(lon, lat)
            if not geom:
                return
            if w.id in members:
                shapes[w.id] = geom
                if hit:
                    in_box.add(w.id)
                t = t if t is not None else {tag.k: tag.v for tag in w.tags}
                if not _way_wanted(t):
                    return
            if hit:
                ways.append({"type": "way", "id": w.id, "tags": t, "geometry": geom})

    Ways().apply_file(str(pbf), locations=True)

    out = ways + [
        {
            "type": "relation",
            "id": rid,
            "tags": r["tags"],
            "members": [{"type": "way", "ref": ref, "role": role, "geometry": shapes.get(ref)} for ref, role in r["members"]],
        }
        for rid, r in sorted(rels.items())
        if any(ref in in_box for ref, _ in r["members"])
    ]
    return {"elements": out}


def extracts_elements(pbfs: list[Path], boxes: list[tuple[float, float, float, float]]) -> dict:
    """extract_elements over several extracts (a map over a border): each element once, a relation's ways that one
    extract stops short of filled in from another."""
    out: dict[tuple[str, int], dict] = {}
    for pbf in pbfs:
        for el in extract_elements(pbf, boxes)["elements"]:
            had = out.setdefault((el["type"], el["id"]), el)
            if had is not el and el["type"] == "relation":
                shapes = {m["ref"]: m["geometry"] for m in el["members"]}
                for m in had["members"]:
                    m["geometry"] = m["geometry"] or shapes.get(m["ref"])
    return {"elements": list(out.values())}


def extract_timestamp(pbf: Path) -> str:
    """When the extract was made (its header's replication timestamp), as Overpass's timestamp_osm_base."""
    h = osmium.io.Reader(str(pbf), osmium.osm.osm_entity_bits.NOTHING).header()
    return h.get("osmosis_replication_timestamp", "")
