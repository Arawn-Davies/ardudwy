"""inside_grid answers as inside does, cell for cell."""
import numpy as np

from ardudwy_pipeline.geometry import inside, inside_area, inside_area_grid, inside_grid


def test_the_same_cells_as_asked_one_edge_at_a_time():
    rng = np.random.default_rng(7)
    e, n = 100.0 + 2.0 * np.arange(65), 900.0 - 2.0 * np.arange(65)
    ee, nn = np.meshgrid(e, n)
    for k in range(200):
        size = int(rng.integers(3, 40))
        ring = [tuple(p) for p in rng.uniform([80, 750], [250, 920], (size, 2))]
        if k % 3 == 0:  # (corners and level edges right on the grid)
            ring = [(float(round(x / 2) * 2), float(round(y / 2) * 2)) for x, y in ring]
        ring.append(ring[0])
        assert (inside_grid(ring, e, n) == inside(ring, ee, nn)).all()
    hole = [(120.0, 800.0), (180.0, 800.0), (180.0, 860.0), (120.0, 860.0), (120.0, 800.0)]
    outer = [(90.0, 780.0), (220.0, 780.0), (220.0, 890.0), (90.0, 890.0), (90.0, 780.0)]
    assert (inside_area_grid(outer, [hole], e, n) == inside_area(outer, [hole], ee, nn)).all()
    assert not inside_grid(outer, e + 1000, n).any()
