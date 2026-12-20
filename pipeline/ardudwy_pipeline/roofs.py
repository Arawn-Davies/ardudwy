"""Buildings recovered from the LiDAR where OpenStreetMap has none.

A roof is smooth and stands clear of the ground; a tree is rough. Cells that
stand at least TALL above the ground and whose surface curves gently are
grouped, and each group that is big enough and fills a rectangle well is
reported as that rectangle.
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


def _rectangle(e: np.ndarray, n: np.ndarray):
    """Oriented rectangle round a group of cell centres: (corners, filled share)."""
    ce, cn = e.mean(), n.mean()
    de, dn = e - ce, n - cn
    cov = np.array([[np.mean(de * de), np.mean(de * dn)], [np.mean(de * dn), np.mean(dn * dn)]])
    values, vectors = np.linalg.eigh(cov)
    axis = vectors[:, int(np.argmax(values))]
    if axis[0] < 0 or (axis[0] == 0 and axis[1] < 0):
        axis = -axis  # a fixed sense, so the same roof always gives the same corners
    ux, uy = float(axis[0]), float(axis[1])
    along = de * ux + dn * uy
    across = -de * uy + dn * ux
    a0, a1 = along.min() - 0.5, along.max() + 0.5
    c0, c1 = across.min() - 0.5, across.max() + 0.5
    fill = e.size / ((a1 - a0) * (c1 - c0))
    corners = [
        (round(float(ce + a * ux - c * uy), 2), round(float(cn + a * uy + c * ux), 2))
        for a, c in ((a0, c0), (a1, c0), (a1, c1), (a0, c1))
    ]
    return corners + corners[:1], fill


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
    for cells in _components(roof):
        if not MIN_AREA <= len(cells) <= MAX_AREA:
            continue
        js = np.array([c[0] for c in cells])
        is_ = np.array([c[1] for c in cells])
        if (cut_w and is_.min() == 0) or (cut_e and is_.max() == cols - 1) or (cut_n and js.min() == 0) or (cut_s and js.max() == rows - 1):
            continue
        outline, fill = _rectangle(ee[js, is_], nn[js, is_])
        if fill < MIN_FILL:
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


PIECE, PIECE_OVERLAP = 6000, 200  # metres: a piece of a big area read at once, and how far pieces overlap


def workers_wanted() -> int:
    """Processes for work split in pieces: ARDUDWY_WORKERS, else the machine's cores less two (left for the rest),
    at most six (a roof piece holds about 2.5 GB at its peak: six in a 31 GB Docker VM leave room)."""
    import os

    given = os.environ.get("ARDUDWY_WORKERS")
    if given and given.isdigit() and int(given) > 0:
        return int(given)
    return max(1, min(6, (os.cpu_count() or 2) - 2))


def _piece(args):
    dsm, dtm, p, given, avoid, inner = args
    return find_unmapped_buildings(dsm, dtm, p, given, avoid, inner)


def _overlaps(a, b) -> bool:
    """Whether two outlines' boxes meet (within the margin kept round a mapped building)."""
    m = MAPPED_MARGIN
    ae, an = [q[0] for q in a], [q[1] for q in a]
    be, bn = [q[0] for q in b], [q[1] for q in b]
    return min(ae) - m <= max(be) and max(ae) + m >= min(be) and min(an) - m <= max(bn) and max(an) + m >= min(bn)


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
    # the outlines' boxes, once: each piece is given only the ones that reach it
    boxes = np.array([(min(q[0] for q in o), min(q[1] for q in o), max(q[0] for q in o), max(q[1] for q in o)) for o in mapped]) if mapped else np.zeros((0, 4))
    step = piece - overlap
    starts = lambda lo, hi: [lo + k * step for k in range(max(1, math.ceil((hi - lo - overlap) / step)))]
    jobs = []
    for top in sorted({min(n_max, s + piece) for s in starts(n_min, n_max)}, reverse=True):
        for west in starts(e_min, e_max):
            p = (west, max(n_min, top - piece), min(e_max, west + piece), top)
            near = np.nonzero((boxes[:, 0] <= p[2]) & (boxes[:, 2] >= p[0]) & (boxes[:, 1] <= p[3]) & (boxes[:, 3] >= p[1]))[0] if len(boxes) else []
            inner = (p[0] > e_min, p[1] > n_min, p[2] < e_max, p[3] < n_max)
            jobs.append((dsm, dtm, p, [mapped[k] for k in near], list(avoid), inner))
    n = workers if workers is not None else workers_wanted()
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
    for got in results:
        for o in got:
            es, ns = [q[0] for q in o], [q[1] for q in o]
            keys = [(i, j) for i in range(int(min(es) // CELL), int(max(es) // CELL) + 1) for j in range(int(min(ns) // CELL), int(max(ns) // CELL) + 1)]
            if any(_overlaps(o, other) for k in keys for other in cells.get(k, ())):
                continue
            found.append(o)
            for k in keys:
                cells.setdefault(k, []).append(o)
    found.sort(key=lambda o: (-max(q[1] for q in o), min(q[0] for q in o)))
    return found
