"""Work split over the machine's cores (a county's build is hours on one): an order-keeping map over processes."""

from __future__ import annotations

import os
from collections.abc import Callable, Iterable


def workers_wanted() -> int:
    """Processes to use: ARDUDWY_WORKERS, else the machine's cores less two (left for the rest), at most six (a
    LiDAR roof piece holds about 2.5 GB at its peak: six in a 31 GB Docker VM leave room)."""
    given = os.environ.get("ARDUDWY_WORKERS")
    if given and given.isdigit() and int(given) > 0:
        return int(given)
    return max(1, min(6, (os.cpu_count() or 2) - 2))


def parallel_map(fn: Callable, items: Iterable, workers: int | None = None, chunksize: int = 1) -> list:
    """[fn(x) for x in items], in the items' order, over `workers` processes (one: here, in turn). `fn` must be a
    module-level function, and its arguments and results picklable."""
    items = list(items)
    n = workers if workers is not None else workers_wanted()
    if n <= 1 or len(items) <= 1:
        return [fn(x) for x in items]
    from concurrent.futures import ProcessPoolExecutor

    with ProcessPoolExecutor(max_workers=min(n, len(items))) as pool:
        return list(pool.map(fn, items, chunksize=chunksize))
