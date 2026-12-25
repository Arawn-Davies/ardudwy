"""Buildings recovered from the LiDAR where OpenStreetMap has none.

A roof is smooth and stands clear of the ground; a tree is rough. Cells that
stand at least TALL above the ground and whose surface curves gently are
grouped, and each group that is big enough and fills a rectangle well is
reported as that rectangle; one that doesn't is pulled apart where it's
narrow, and its parts judged the same way (a row of houses, joined).
"""

import math
from pathlib import Path

import numpy as np

from .geometry import inside, inside_area
from .terrain import sample_grid

TALL = 2.5  # metres above ground
MAX_CURVE = 1.5  # metres: largest second difference of the surface on a roof
MIN_AREA, MAX_AREA = 25, 2500  # square metres
MIN_FILL = 0.6  # share of its rectangle a group must cover
MAX_HEIGHT = 9.0  # metres: taller smooth things are canopy, not houses
FLAT_CURVE = 0.5  # metres: second difference on a roof plane
MIN_FLAT = 0.25  # share of a house's standing cells that lie on a plane
# Measured on Harlech: mapped houses have a median 47% of standing cells under
# FLAT_CURVE (10th percentile 29%); canopy has a median 21% (90th percentile 38%).
# 0.25 keeps 23 of 27 unmapped houses checked by eye in lower Harlech; the
# overlap with canopy is why mapped woodland is excluded outright.
MAPPED_MARGIN = 2  # cells kept clear around buildings that are already mapped


def _shift_or(mask: np.ndarray) -> np.ndarray:
    out = mask.copy()
    out[1:, :] |= mask[:-1, :]
    out[:-1, :] |= mask[1:, :]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    return out


def _dilate(mask, times=1):
    for _ in range(times):
        mask = _shift_or(mask)
    return mask


def _erode(mask, times=1):
    return ~_dilate(~mask, times)


def _components(mask: np.ndarray):
    """Lists of (row, col) for each 4-connected group, in row-major order of first cell."""
    seen = np.zeros(mask.shape, dtype=bool)
    rows, cols = mask.shape
    for j0, i0 in zip(*np.nonzero(mask)):
        if seen[j0, i0]:
            continue
        seen[j0, i0] = True
        stack, cells = [(int(j0), int(i0))], []
        while stack:
            j, i = stack.pop()
            cells.append((j, i))
            for a, b in ((j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)):
                if 0 <= a < rows and 0 <= b < cols and mask[a, b] and not seen[a, b]:
                    seen[a, b] = True
                    stack.append((a, b))
        yield cells


TURNS = np.radians(np.arange(0, 90, 3))  # the angles a rectangle is tried at


def _rectangle(e: np.ndarray, n: np.ndarray):
    """The smallest rectangle round a group of cell centres, at any angle: (corners, filled share)."""
    ce, cn = e.mean(), n.mean()
    ux, uy = np.cos(TURNS)[:, None], np.sin(TURNS)[:, None]
    along = (e - ce) * ux + (n - cn) * uy
    across = -(e - ce) * uy + (n - cn) * ux
    half = ((ux + uy) / 2)[:, 0]  # (half a cell, seen at that angle)
    a0, a1 = along.min(axis=1) - half, along.max(axis=1) + half
    c0, c1 = across.min(axis=1) - half, across.max(axis=1) + half
    area = (a1 - a0) * (c1 - c0)
    k = int(np.argmin(area))
    x, y = float(ux[k, 0]), float(uy[k, 0])
    corners = [
        (round(float(ce + a * x - c * y), 2), round(float(cn + a * y + c * x), 2))
        for a, c in ((a0[k], c0[k]), (a1[k], c0[k]), (a1[k], c1[k]), (a0[k], c1[k]))
    ]
    return corners + corners[:1], min(1.0, float(e.size / area[k]))


SPLITS = 4  # how many times over a group is pulled apart
MIN_CORE = 6  # cells left of a part once it's worn down, to be one


def _pull_apart(cells: list) -> list:
    """A group of cells that's no rectangle, as the parts it falls into where it's narrow (houses joined by a garage,
    a hedge, a tree against the wall): worn down a cell at a time until it's in more than one, and each part grown
    back within the group. [] where it never comes apart."""
    js = np.array([c[0] for c in cells])
    is_ = np.array([c[1] for c in cells])
    j0, i0 = js.min() - 1, is_.min() - 1
    whole = np.zeros((js.max() - j0 + 2, is_.max() - i0 + 2), dtype=bool)
    whole[js - j0, is_ - i0] = True
    core = whole
    for worn in range(1, 4):
        core = _erode(core)
        parts = [p for p in _components(core) if len(p) >= MIN_CORE]
        if not parts:
            return []
        if len(parts) == 1:
            continue
        label = np.zeros(whole.shape, dtype=np.int32)
        for k, part in enumerate(parts):
            for j, i in part:
                label[j, i] = k + 1
        for _ in range(worn + 1):
            grown = label.copy()
            for shifted in (np.roll(label, 1, 0), np.roll(label, -1, 0), np.roll(label, 1, 1), np.roll(label, -1, 1)):
                grown = np.where((grown == 0) & whole, shifted, grown)  # (the group's border is empty: nothing rolls round)
            label = grown
        return [[(int(j + j0), int(i + i0)) for j, i in zip(*np.nonzero(label == k + 1))] for k in range(len(parts))]
    return []


def find_unmapped_buildings(dsm: Path, dtm: Path, window, mapped: list, avoid=(), inner=(False, False, False, False)) -> list:
    """Closed BNG rectangles for roofs in `window` (e_min, n_min, e_max, n_max)
    that no outline in `mapped` covers and whose centre is in no outline of
    `avoid` (woodland), sorted north to south then west to east. `inner`: which
    of the window's west, south, east and north edges are cuts inside a bigger
    one (find_unmapped_buildings_in_pieces): a roof touching one is left to the
    piece across it, which sees it whole."""
    e_min, n_min, e_max, n_max = window
    cols, rows = int(e_max - e_min), int(n_max - n_min)
    args = (e_min + 0.5, n_max - 0.5, 1.0, cols, rows)
    surface = sample_grid(dsm, *args)
    above = np.nan_to_num(surface - sample_grid(dtm, *args), nan=0.0)
    filled = np.nan_to_num(surface, nan=0.0)
    p = np.pad(filled, 1, mode="edge")
    curve = np.abs(p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] - 4 * filled)

    # each woodland's box, once: a roof's centre is only tested against the woods whose box holds it
    boxed = []
    for a in avoid:
        # a wood as its outline, or (outline, holes): a roof in a clearing isn't in the wood
        a, holes = (a[0], a[1]) if len(a) == 2 and isinstance(a[0], list) else (a, [])
        aes = [q[0] for q in a]
        ans = [q[1] for q in a]
        if max(aes) < e_min or min(aes) > e_max or max(ans) < n_min or min(ans) > n_max:
            continue
        boxed.append((min(aes), max(aes), min(ans), max(ans), a, holes))

    ee, nn = np.meshgrid(e_min + 0.5 + np.arange(cols), n_max - 0.5 - np.arange(rows))
    taken = np.zeros((rows, cols), dtype=bool)
    for outline in mapped:
        es = [q[0] for q in outline]
        ns = [q[1] for q in outline]
        if max(es) < e_min or min(es) > e_max or max(ns) < n_min or min(ns) > n_max:
            continue
        i0, i1 = max(0, math.floor(min(es) - e_min)), min(cols, math.ceil(max(es) - e_min) + 1)
        j0, j1 = max(0, math.floor(n_max - max(ns))), min(rows, math.ceil(n_max - min(ns)) + 1)
        taken[j0:j1, i0:i1] |= inside(outline, ee[j0:j1, i0:i1], nn[j0:j1, i0:i1])
    taken = _dilate(taken, MAPPED_MARGIN)

    tall = above >= TALL
    roof = tall & (curve < MAX_CURVE) & ~taken
    roof = _erode(_dilate(roof), 1) & tall & ~taken  # bridge the ridge line
    roof = _dilate(_erode(roof), 1) & roof  # drop specks and threads

    found = []
    cut_w, cut_s, cut_e, cut_n = inner

    groups = []  # to judge, and how many times over each may still be pulled apart
    for cells in _components(roof):
        if not MIN_AREA <= len(cells) <= MAX_AREA:
            continue
        js = [c[0] for c in cells]
        is_ = [c[1] for c in cells]
        if (cut_w and min(is_) == 0) or (cut_e and max(is_) == cols - 1) or (cut_n and min(js) == 0) or (cut_s and max(js) == rows - 1):
            continue
        groups.append((cells, SPLITS))
    while groups:
        cells, splits = groups.pop()
        if not MIN_AREA <= len(cells) <= MAX_AREA:
            continue
        js = np.array([c[0] for c in cells])
        is_ = np.array([c[1] for c in cells])
        outline, fill = _rectangle(ee[js, is_], nn[js, is_])
        if fill < MIN_FILL:
            groups += [(part, splits - 1) for part in _pull_apart(cells)] if splits else []
            continue
        j0, j1 = max(0, js.min() - 2), min(rows, js.max() + 3)
        i0, i1 = max(0, is_.min() - 2), min(cols, is_.max() + 3)
        box = (slice(j0, j1), slice(i0, i1))
        standing = inside(outline, ee[box], nn[box]) & tall[box]
        if not standing.any():
            continue
        if float(np.median(above[box][standing])) > MAX_HEIGHT:
            continue
        if float((curve[box][standing] < FLAT_CURVE).mean()) < MIN_FLAT:
            continue
        ce = sum(q[0] for q in outline[:4]) / 4
        cn = sum(q[1] for q in outline[:4]) / 4
        if any(e0 <= ce <= e1 and n0 <= cn <= n1 and inside_area(a, holes, np.array([ce]), np.array([cn]))[0]
               for e0, e1, n0, n1, a, holes in boxed):
            continue
        found.append(outline)
    found.sort(key=lambda o: (-max(q[1] for q in o), min(q[0] for q in o)))
    return found


PIECE, PIECE_OVERLAP = 4000, 200  # metres: a piece of a big area read at once, and how far pieces overlap
PIECE_PEAK = int(1.25 * 2**30)  # bytes a piece holds at its peak (a 6 km piece was about 2.5 GB: it goes as the area)


def roof_workers(wanted: int, available: int | None) -> int:
    """How many pieces to search at once: the workers wanted, as many as the memory free holds (at least one)."""
    if available is None:
        return wanted
    return max(1, min(wanted, available // PIECE_PEAK))


def _memory_free(proc=Path("/proc/meminfo"), group=Path("/sys/fs/cgroup")) -> int | None:
    """Respect Docker's own allowance even when /proc reports all of the VM."""
    limits = []
    try:
        for line in proc.read_text().splitlines():
            if line.startswith("MemAvailable:"):
                limits.append(int(line.split()[1]) * 1024)
    except OSError:
        pass
    try:
        maximum = int((group / "memory.max").read_text())
        current = int((group / "memory.current").read_text())
        limits.append(max(0, maximum - current))
    except (OSError, ValueError):  # no cgroup v2 or "max"
        pass
    return min(limits) if limits else None


def _piece(args):
    if len(args) == 7:
        from .stagecache import kept
        root, key = args[-1]
        _, _, bounds, mapped, avoid, inner, _ = args
        return kept(root, "roof-piece", [key, bounds, mapped, avoid, inner], lambda: _piece(args[:-1]), quiet=True)
    dsm, dtm, p, given, avoid, inner = args
    return find_unmapped_buildings(dsm, dtm, p, given, avoid, inner)


def _overlaps(a, b) -> bool:
    """Whether two rectangles (closed rings) cover any of the same ground: apart along no side of either."""
    for ring in (a, b):
        for (e0, n0), (e1, n1) in zip(ring[:2], ring[1:3]):
            x, y = n0 - n1, e1 - e0
            p, q = [e * x + n * y for e, n in a], [e * x + n * y for e, n in b]
            if max(p) <= min(q) or max(q) <= min(p):
                return False
    return True


def _pieces_of(dsm: Path, dtm: Path, window, mapped: list, boxes, avoid, piece: int, overlap: int) -> list:
    """One window's pieces, north to south then west to east (a window no bigger than a piece is one, with no cuts)."""
    e_min, n_min, e_max, n_max = window
    near_of = lambda p: [mapped[k] for k in (np.nonzero((boxes[:, 0] <= p[2]) & (boxes[:, 2] >= p[0]) & (boxes[:, 1] <= p[3]) & (boxes[:, 3] >= p[1]))[0] if len(boxes) else [])]
    # (only the woods that reach it: every one of a county's was sent to each piece, and a new one anywhere had them
    # all searched again)
    woods = _outline_boxes([a[0] for a in avoid])
    over = lambda p: [avoid[k] for k in np.nonzero((woods[:, 0] <= p[2]) & (woods[:, 2] >= p[0]) & (woods[:, 1] <= p[3]) & (woods[:, 3] >= p[1]))[0]]
    if e_max - e_min <= piece and n_max - n_min <= piece:
        return [(dsm, dtm, tuple(window), near_of(window), over(window), (False, False, False, False))]
    step = piece - overlap
    starts = lambda lo, hi: [lo + k * step for k in range(max(1, math.ceil((hi - lo - overlap) / step)))]
    jobs = []
    for top in sorted({min(n_max, s + piece) for s in starts(n_min, n_max)}, reverse=True):
        for west in starts(e_min, e_max):
            p = (west, max(n_min, top - piece), min(e_max, west + piece), top)
            inner = (p[0] > e_min, p[1] > n_min, p[2] < e_max, p[3] < n_max)
            jobs.append((dsm, dtm, p, near_of(p), over(p), inner))
    return jobs


def _outline_boxes(mapped: list):
    return np.array([(min(q[0] for q in o), min(q[1] for q in o), max(q[0] for q in o), max(q[1] for q in o)) for o in mapped]) if mapped else np.zeros((0, 4))


def _search(jobs: list, workers) -> list:
    """The pieces searched side by side on `workers` processes, their finds joined in order: a roof already found by
    an earlier piece (in an overlap, of the same window or an earlier one) not taken again."""
    from .parallel import workers_wanted

    n = workers if workers is not None else roof_workers(workers_wanted(), _memory_free())
    if n > 1 and len(jobs) > 1:
        from concurrent.futures import ProcessPoolExecutor

        with ProcessPoolExecutor(max_workers=min(n, len(jobs))) as pool:
            results = []
            for k, got in enumerate(pool.map(_piece, jobs)):  # (in the pieces' order, whichever finishes first)
                results.append(got)
                print(f"roofs: piece {k + 1} of {len(jobs)}", flush=True)
    else:
        results = []
        for k, j in enumerate(jobs):
            results.append(_piece(j))
            print(f"roofs: piece {k + 1} of {len(jobs)}", flush=True)
    found: list = []
    cells: dict = {}  # (the roofs taken so far, gridded: an overlap's roof looked for among its neighbours only)
    CELL = 256
    for piece, got in enumerate(results):
        for o in got:
            es, ns = [q[0] for q in o], [q[1] for q in o]
            keys = [(i, j) for i in range(int(min(es) // CELL), int(max(es) // CELL) + 1) for j in range(int(min(ns) // CELL), int(max(ns) // CELL) + 1)]
            # (only another piece's: a piece finds a roof once, and the houses either side of it aren't it again)
            if any(by != piece and _overlaps(o, other) for k in keys for by, other in cells.get(k, ())):
                continue
            found.append(o)
            for k in keys:
                cells.setdefault(k, []).append((piece, o))
    found.sort(key=lambda o: (-max(q[1] for q in o), min(q[0] for q in o)))
    return found


def find_unmapped_buildings_in_pieces(dsm: Path, dtm: Path, window, mapped: list, avoid=(), piece=PIECE, overlap=PIECE_OVERLAP, workers=None) -> list:
    """find_unmapped_buildings over a window of any size, a piece at a time (a
    county at 1 m is billions of cells: one window ran out of memory), the
    pieces searched side by side on `workers` processes. Pieces overlap by more
    than any roof found is across; a roof at a cut is left to the piece across
    it, which sees it whole; the pieces' finds are joined in order, a roof
    already found by an earlier piece (in an overlap) not taken again. The same
    result as one window."""
    e_min, n_min, e_max, n_max = window
    if e_max - e_min <= piece and n_max - n_min <= piece:
        return find_unmapped_buildings(dsm, dtm, window, mapped, avoid)
    return _search(_pieces_of(dsm, dtm, window, mapped, _outline_boxes(mapped), avoid, piece, overlap), workers)


def find_unmapped_buildings_in_areas(dsm: Path, dtm: Path, windows: list, mapped: list, avoid=(), piece=PIECE, overlap=PIECE_OVERLAP, workers=None, checkpoint=None) -> list:
    """find_unmapped_buildings_in_pieces over a region's every detailed area at once: all the areas' pieces in one
    list on all the cores (area after area, a small area was one core's work and a 10 km square four's, the rest
    idle), joined in the areas' order, a roof an earlier area found (in two areas' overlap) not taken again: what
    the areas one after another found, each counting the ones before it as mapped."""
    boxes = _outline_boxes(mapped)
    jobs = [j for w in windows for j in _pieces_of(dsm, dtm, w, mapped, boxes, avoid, piece, overlap)]
    if checkpoint:
        # (each piece kept by what's in it and, `under(box)`, the LiDAR beneath it)
        from .stagecache import code_reached

        root, under = checkpoint
        code = code_reached("roofs.find_unmapped_buildings")
        jobs = [(*job, (root, [code, under(job[2])])) for job in jobs]
    return _search(jobs, workers)
