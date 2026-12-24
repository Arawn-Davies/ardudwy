"""The roads of Y Gororau joined to Leicestershire's along the edge they share, which nothing real joins: each road that
comes to the edge from Leicestershire is carried on, round the houses and ponds, to the nearest road on this side; the
A5 is laid across from where it leaves Shrewsbury's country to where Watling Street begins; and this side's own roads
that would stop dead at the edge are cut back to their last junction. Written as each region's osm-additions.json.

    docker compose run --rm pipeline python scripts/join-roads.py
"""

import heapq
import json
import math
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from ardudwy_pipeline.config import load_config  # noqa: E402
from ardudwy_pipeline.osm import _read_text  # noqa: E402

HERE, THERE = "y-gororau", "leicestershire"
DRIVEN = {"trunk", "primary", "secondary", "tertiary", "unclassified", "residential"}
CELL = 10  # metres: the grid ways are found over
BACK = 1200  # metres from the edge a road's looked for in
CLEAR = 9  # metres kept from a building
STUB = 700  # metres of dead end cut back to a junction, at most

cfg = load_config(ROOT / "regions" / HERE / "region.toml")
joined = cfg.joined[0]
there = joined.world
to_here = lambda p: (p[0] - cfg.origin_e, cfg.origin_n - p[1])  # noqa: E731
from_here = lambda p: [round(p[0] + cfg.origin_e, 2), round(cfg.origin_n - p[1], 2)]  # noqa: E731
there_to_here = lambda p: (p[0] - there.origin_e + joined.east, there.origin_n - p[1] + joined.south)  # noqa: E731
here_to_there = lambda p: [round(p[0] - joined.east + there.origin_e, 2), round(there.origin_n - (p[1] - joined.south), 2)]  # noqa: E731
EDGE = joined.east + (there.bounds_e[0] - there.origin_e) // 256 * 256


def snapshot(region):
    return json.loads(_read_text(ROOT / "regions" / region / "osm" / "osm.json.gz"))


def kind(w):
    return w["tags"].get("highway", "").removesuffix("_link")


mine = [(w, [to_here(p) for p in w["points"]]) for w in snapshot(HERE)["ways"]]
mine = [(w, p) for w, p in mine if max(x for x, _ in p) > EDGE - BACK - 200]
theirs = [(w, [there_to_here(p) for p in w["points"]]) for w in snapshot(THERE)["ways"] if "highway" in w["tags"]]
theirs = [(w, p) for w, p in theirs if min(x for x, _ in p) < EDGE + 600]

# ---- the A5 ----
a5 = [(w, p) for w, p in mine if w["tags"].get("ref") == "A5" and kind(w) == "trunk" and max(x for x, _ in p) > EDGE]
assert len(a5) == 2, [w["id"] for w, _ in a5]
without = {w["id"] for w, _ in a5}
starts = [min((p[0], p[-1])) for _, p in a5]
watling = min((p for w, p in theirs if w["tags"].get("ref") == "A5"), key=lambda p: min(x for x, _ in p))
end, after = (watling[0], watling[1]) if watling[0][0] < watling[-1][0] else (watling[-1], watling[-2])
middle = tuple(sum(v) / 2 for v in zip(*starts))
along = max((p for _, p in a5), key=len)
near = sorted(along)[:2]


def unit(a, b):
    d = math.dist(a, b)
    return ((b[0] - a[0]) / d, (b[1] - a[1]) / d)


def curve(a, da, b, db, step=20.0):
    """A cubic from a (heading da) to b (heading db)."""
    d = math.dist(a, b)
    n = max(4, int(d / step))
    out = []
    for k in range(n + 1):
        t = k / n
        h = (2 * t**3 - 3 * t**2 + 1, t**3 - 2 * t**2 + t, -2 * t**3 + 3 * t**2, t**3 - t**2)
        out.append(tuple(h[0] * a[i] + h[1] * d * da[i] + h[2] * b[i] + h[3] * d * db[i] for i in (0, 1)))
    return out


heading = unit(*near)
merge = (middle[0] + 70 * heading[0], middle[1] + 70 * heading[1])
a5_line = curve(merge, heading, end, unit(end, after))

# ---- what's in the way ----
blocked, slow = set(), set()
cell = lambda x, z: (int(x // CELL), int(z // CELL))  # noqa: E731


def inside(x, z, ring):
    hit = False
    for (ax, az), (bx, bz) in zip(ring, ring[1:]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            hit = not hit
    return hit


def mark(ring, into, clear):
    xs, zs = [p[0] for p in ring], [p[1] for p in ring]
    for i in range(int((min(xs) - clear) // CELL), int((max(xs) + clear) // CELL) + 1):
        for j in range(int((min(zs) - clear) // CELL), int((max(zs) + clear) // CELL) + 1):
            x, z = (i + 0.5) * CELL, (j + 0.5) * CELL
            if inside(x, z, ring) or min(to_line(x, z, a, b) for a, b in zip(ring, ring[1:])) < clear:
                into.add((i, j))


def to_line(x, z, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = 0 if dx == dz == 0 else max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)))
    return math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)


buildings = [p for w, p in mine if "building" in w["tags"] and p[0] == p[-1] and len(p) > 3]
for ring in buildings:
    mark(ring, blocked, CLEAR)
for w, p in mine:
    if w["tags"].get("natural") == "water" and p[0] == p[-1]:
        mark(p, blocked, 6)
    elif "waterway" in w["tags"] or "railway" in w["tags"]:
        mark(p, slow, 6)
hits = [k for k, q in enumerate(a5_line) if any(inside(*q, r) for r in buildings)]
print(f"A5: {math.dist(merge, end):.0f} m to Watling Street, through {len(hits)} buildings")
near_a5 = {cell(x + dx, z + dz) for x, z in a5_line for dx in (-10, 0, 10) for dz in (-10, 0, 10)}
slow |= near_a5

# ---- their roads that come to the edge, carried on to one of ours ----


def crossings(ways):
    for w, p in ways:
        if kind(w) not in DRIVEN or w["id"] in without:
            continue
        for k, (a, b) in enumerate(zip(p, p[1:])):
            if (a[0] - EDGE) * (b[0] - EDGE) < 0:
                t = (EDGE - a[0]) / (b[0] - a[0])
                yield w, p, k, (EDGE, a[1] + (b[1] - a[1]) * t), unit(*sorted((a, b), reverse=True))


uses = Counter(q for w, p in mine if kind(w) in DRIVEN | {"service", "track"} for q in {tuple(v) for v in p})
cut, stubs = [], 0
gone = set()
for w, p, k, at, _ in list(crossings(mine)):
    if w["id"] in gone or any(abs(at[1] - o[3][1]) < 12 for o in crossings(theirs)):
        continue
    line = p if p[0][0] < p[-1][0] else p[::-1]
    out = next(i for i, q in enumerate(line) if q[0] > EDGE)
    last = next((i for i in range(out - 1, -1, -1) if uses[line[i]] > 1), None)
    if last is None or sum(math.dist(a, b) for a, b in zip(line[last : out], line[last + 1 : out])) > STUB:
        continue
    gone.add(w["id"])
    stubs += 1
    if last:
        cut.append({"id": 0, "points": [from_here(q) for q in line[: last + 1]], "tags": w["tags"]})
kept = {tuple(q) for w, p in mine if kind(w) in DRIVEN and w["id"] not in without | gone for q in p}
kept |= {to_here(q) for c in cut for q in c["points"]}
goals = {}
for x, z in kept:
    if EDGE - BACK < x < EDGE - 40:
        goals.setdefault(cell(x, z), (x, z))


def way_to_ours(start):
    first = cell(*start)
    best, back, todo = {first: 0.0}, {}, [(0.0, first)]
    while todo:
        d, c = heapq.heappop(todo)
        if d > best[c] or d > 1.5 * BACK / CELL:
            continue
        if c in goals:
            out = [goals[c]]
            while c in back:
                c = back[c]
                out.append(((c[0] + 0.5) * CELL, (c[1] + 0.5) * CELL))
            return [start, *out[::-1][1:]]
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                n = (c[0] + dx, c[1] + dz)
                if n == c or n in blocked or (n[0] + 1) * CELL > EDGE:
                    continue
                e = d + math.hypot(dx, dz) * (4 if n in slow else 1)
                if e < best.get(n, math.inf):
                    best[n], back[n] = e, c
                    heapq.heappush(todo, (e, n))
    return None


def clear(a, b):
    n = max(1, int(math.dist(a, b) / 4))
    return all(cell(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) not in blocked for k in range(n + 1))


def eased(line):
    """The line pulled straight where nothing's in the way, and its corners rounded."""
    out, k = [line[0]], 0
    while k < len(line) - 1:
        far = next(j for j in range(len(line) - 1, k, -1) if j == k + 1 or clear(line[k], line[j]))
        out.append(line[far])
        k = far
    for _ in range(3):
        cut_ = [out[0]]
        for a, b in zip(out, out[1:]):
            cut_ += [tuple(a[i] * 0.75 + b[i] * 0.25 for i in (0, 1)), tuple(a[i] * 0.25 + b[i] * 0.75 for i in (0, 1))]
        out = [*cut_, out[-1]]
    return out


links, lost = [], []
for w, p, k, at, out in crossings(theirs):
    on = (EDGE - 22, at[1] + out[1] * 22 / max(0.4, -out[0]))
    path = way_to_ours(on)
    if path is None:
        lost.append((w["tags"].get("name") or w["tags"].get("ref"), round(at[1])))
        continue
    tags = {k: v for k, v in w["tags"].items() if k in ("highway", "name", "ref", "oneway")}
    links.append({"id": 0, "points": [from_here(q) for q in [(EDGE + 12, at[1] - out[1] * 12 / max(0.4, -out[0])), at, *eased(path)]], "tags": tags})

a5_tags = {"highway": "trunk", "ref": "A5", "name": "Watling Street", "lanes": "2"}
slips = [{"id": 0, "points": [from_here(q) for q in curve(s, heading, merge, heading, 12)], "tags": {"highway": "trunk", "ref": "A5"}} for s in starts]
main = {"id": 0, "points": [from_here(q) for q in a5_line], "tags": a5_tags}
ways = [main, *slips, *links, *cut]
for k, w in enumerate(ways):
    w["id"] = -1000 - k
about = f"Made by scripts/join-roads.py: the roads carried over the edge {HERE} shares with {THERE}, which nothing real joins"
write = lambda region, d: (ROOT / "regions" / region / "osm" / "osm-additions.json").write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n")  # noqa: E731
write(HERE, {"about": about, "crs": "EPSG:27700", "without": sorted(without | gone), "ways": ways, "places": []})
write(THERE, {"about": about, "crs": "EPSG:27700", "ways": [{"id": -1000, "points": [here_to_there(q) for q in a5_line if q[0] > EDGE - 40], "tags": a5_tags}], "places": []})
lengths = sorted(round(sum(math.dist(a, b) for a, b in zip(w["points"], w["points"][1:]))) for w in links)
print(f"{len(links)} roads carried on, {lengths[0]} to {lengths[-1]} m; {stubs} of ours cut back; none near for {lost}")
