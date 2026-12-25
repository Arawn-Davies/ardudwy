"""Work split over the machine's cores (a county's build is hours on one): an order-keeping map over processes."""

from __future__ import annotations

import os
from collections.abc import Callable, Iterable


LIGHT = 64  # (workers_wanted: no limit but the cores)


def workers_wanted(most: int = 6) -> int:
    """Processes to use: ARDUDWY_WORKERS, else the machine's cores less two (left for the rest), at most `most` (six: a
    LiDAR roof piece holds about 2.5 GB at its peak, and six in a 31 GB Docker VM leave room; LIGHT for work that
    holds next to nothing)."""
    given = os.environ.get("ARDUDWY_WORKERS")
    if given and given.isdigit() and int(given) > 0:
        return int(given)
    return max(1, min(most, (os.cpu_count() or 2) - 2))


def parallel_map(fn: Callable, items: Iterable, workers: int | None = None, chunksize: int = 1, fork: bool = False, progress: Callable[[int], None] | None = None, every: int = 2000) -> list:
    """[fn(x) for x in items], in the items' order, over `workers` processes (one: here, in turn). `fn` must be a
    module-level function, and its arguments and results picklable. `fork`: the workers start as copies of this
    process (Linux), so module state set before the call (a big read-only context) is theirs without being sent.
    `progress(n)` is told every `every` items done, and at the start."""
    items = list(items)
    n = workers if workers is not None else workers_wanted()
    out: list = []
    if progress:
        progress(0)
    if n <= 1 or len(items) <= 1:
        for x in items:
            out.append(fn(x))
            if progress and len(out) % every == 0:
                progress(len(out))
        return out
    import multiprocessing
    from concurrent.futures import ProcessPoolExecutor

    ctx = multiprocessing.get_context("fork") if fork else None
    with ProcessPoolExecutor(max_workers=min(n, len(items)), mp_context=ctx) as pool:
        for r in pool.map(fn, items, chunksize=chunksize):
            out.append(r)
            if progress and len(out) % every == 0:
                progress(len(out))
    return out
