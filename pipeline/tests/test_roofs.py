"""Buildings recovered from the LiDAR where OpenStreetMap has none."""

import numpy as np
import pytest

from ardudwy_pipeline.roofs import find_unmapped_buildings
from fixtures import write_geotiff

E0, N0 = 258000, 331350  # top-left corner of the 200 x 200 m fixture rasters


def gable(surface, row, col, depth, width, eaves=4.0, rise=0.6):
    """A pitched roof: ridge along the columns, falling `rise` m per metre either side."""
    for r in range(depth):
        surface[row + r, col : col + width] += eaves + rise * min(r + 0.5, depth - r - 0.5)


def rasters(tmp_path, paint):
    ground = np.full((200, 200), 20.0)
    surface = ground.copy()
    paint(surface)
    dtm = write_geotiff(tmp_path / "dtm.tif", E0, N0, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", E0, N0, 1.0, surface)
    return dsm, dtm


WINDOW = (E0, N0 - 200, E0 + 200, N0)


def ring(e, n, w, h):
    return [(e, n), (e + w, n), (e + w, n - h), (e, n - h), (e, n)]


def test_an_unmapped_house_is_found_as_a_rectangle_round_its_roof(tmp_path):
    dsm, dtm = rasters(tmp_path, lambda s: gable(s, 50, 60, 8, 12))
    found = find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])
    assert len(found) == 1
    es = [p[0] for p in found[0]]
    ns = [p[1] for p in found[0]]
    # the roof covers E 258060-258072, N 331292-331300
    assert min(es) == pytest.approx(E0 + 60, abs=1.5) and max(es) == pytest.approx(E0 + 72, abs=1.5)
    assert max(ns) == pytest.approx(N0 - 50, abs=1.5) and min(ns) == pytest.approx(N0 - 58, abs=1.5)
    assert found[0][0] == found[0][-1] and len(found[0]) == 5


def test_a_house_already_mapped_is_not_found_again(tmp_path):
    dsm, dtm = rasters(tmp_path, lambda s: gable(s, 50, 60, 8, 12))
    mapped = [ring(E0 + 60, N0 - 50, 12, 8)]
    assert find_unmapped_buildings(dsm, dtm, WINDOW, mapped=mapped) == []


def test_a_tree_is_not_a_building(tmp_path):
    def tree(s):
        rng = np.random.default_rng(7)
        s[100:112, 100:112] += rng.uniform(3.0, 11.0, size=(12, 12))

    dsm, dtm = rasters(tmp_path, tree)
    assert find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[]) == []


def test_small_and_low_things_are_not_buildings(tmp_path):
    def clutter(s):
        s[20:23, 20:23] += 4.0  # 9 m2: a van
        s[40:60, 120:140] += 1.5  # a low platform

    dsm, dtm = rasters(tmp_path, clutter)
    assert find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[]) == []


def test_two_houses_are_found_separately_in_a_fixed_order(tmp_path):
    def two(s):
        gable(s, 50, 60, 8, 12)
        gable(s, 120, 30, 8, 12)

    dsm, dtm = rasters(tmp_path, two)
    found = find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])
    assert len(found) == 2
    assert found == find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])
    assert max(p[1] for p in found[0]) > max(p[1] for p in found[1])  # north first


def test_a_house_at_an_angle_gets_a_rectangle_at_that_angle(tmp_path):
    def skew(s):
        for r in range(200):
            for c in range(200):
                u = ((c - 100) + (r - 100)) / np.sqrt(2)  # along the house
                v = ((c - 100) - (r - 100)) / np.sqrt(2)  # across it
                if abs(u) <= 9 and abs(v) <= 4:
                    s[r, c] += 4.0 + 0.6 * (4 - abs(v))

    dsm, dtm = rasters(tmp_path, skew)
    found = find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])
    assert len(found) == 1
    sides = sorted(
        float(np.hypot(b[0] - a[0], b[1] - a[1])) for a, b in zip(found[0], found[0][1:])
    )
    assert sides[0] == pytest.approx(8, abs=2.0) and sides[3] == pytest.approx(18, abs=2.5)


def test_tall_smooth_canopy_is_not_a_house(tmp_path):
    # a broad, even canopy 12 m up: smooth enough to pass for a roof, far too tall
    dsm, dtm = rasters(tmp_path, lambda s: gable(s, 50, 60, 10, 12, eaves=11.0, rise=0.3))
    assert find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[]) == []


def test_lumpy_canopy_the_size_of_a_house_is_not_a_house(tmp_path):
    def canopy(s):
        rng = np.random.default_rng(3)
        s[50:60, 60:72] += 5.0 + rng.uniform(-0.9, 0.9, size=(10, 12))  # uneven everywhere

    dsm, dtm = rasters(tmp_path, canopy)
    assert find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[]) == []


def test_nothing_is_recovered_inside_mapped_woodland(tmp_path):
    dsm, dtm = rasters(tmp_path, lambda s: gable(s, 50, 60, 8, 12))
    wood = [ring(E0 + 40, N0 - 30, 60, 50)]
    assert find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[], avoid=wood) == []
    assert len(find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[], avoid=[])) == 1


def test_in_pieces_the_roofs_found_are_the_whole_windows_own_even_one_across_a_cut(tmp_path):
    """A county is too big to read as one window (billions of 1 m cells): it's read in overlapping pieces, and finds
    what the one window would, a roof across a cut whole and once."""
    from ardudwy_pipeline.roofs import find_unmapped_buildings_in_pieces

    def paint(s):
        gable(s, 50, 60, 8, 12)
        gable(s, 120, 74, 10, 14)  # across the cut at 80 m east (the first piece ends there)
        gable(s, 30, 150, 9, 11)

    dsm, dtm = rasters(tmp_path, paint)
    whole = find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])
    pieces = find_unmapped_buildings_in_pieces(dsm, dtm, WINDOW, mapped=[], piece=80, overlap=40)
    assert len(whole) == 3
    assert pieces == whole


def test_in_pieces_side_by_side_the_roofs_are_the_ones_found_one_piece_after_another(tmp_path):
    """The pieces searched at once on several cores, then joined in order: the same roofs, in the same order."""
    from ardudwy_pipeline.roofs import find_unmapped_buildings_in_pieces

    def paint(s):
        gable(s, 50, 60, 8, 12)
        gable(s, 120, 74, 10, 14)
        gable(s, 30, 150, 9, 11)
        gable(s, 150, 30, 12, 9)

    dsm, dtm = rasters(tmp_path, paint)
    one = find_unmapped_buildings_in_pieces(dsm, dtm, WINDOW, mapped=[], piece=80, overlap=40, workers=1)
    many = find_unmapped_buildings_in_pieces(dsm, dtm, WINDOW, mapped=[], piece=80, overlap=40, workers=4)
    assert len(one) == 4 and many == one


def test_all_the_areas_pieces_side_by_side_find_what_the_areas_one_after_another_did(tmp_path):
    """A region's detailed areas (overlapping, some small, some 10 km squares) read as one list of pieces on all the
    cores, not area after area (a small area was one core's work, a 10 km square four's): the same roofs, a roof in
    two areas' overlap once."""
    from ardudwy_pipeline.roofs import find_unmapped_buildings_in_areas, find_unmapped_buildings_in_pieces

    def paint(s):
        gable(s, 50, 60, 8, 12)
        gable(s, 120, 74, 10, 14)  # in both areas' overlap
        gable(s, 30, 150, 9, 11)
        gable(s, 150, 30, 12, 9)
        gable(s, 170, 170, 9, 9)

    dsm, dtm = rasters(tmp_path, paint)
    e0, n0, e1, n1 = WINDOW
    areas = [(e0, n0, e0 + 140, n1), (e0 + 100, n0, e1, n1), (e0 + 20, n0 + 20, e0 + 60, n0 + 60)]
    serial: list = []
    for a in areas:
        serial += find_unmapped_buildings_in_pieces(dsm, dtm, a, [] + serial, piece=80, overlap=40, workers=1)
    serial.sort(key=lambda o: (-max(q[1] for q in o), min(q[0] for q in o)))
    one = find_unmapped_buildings_in_areas(dsm, dtm, areas, [], piece=80, overlap=40, workers=1)
    many = find_unmapped_buildings_in_areas(dsm, dtm, areas, [], piece=80, overlap=40, workers=4)
    assert len(serial) == 5
    assert one == serial and many == serial


def test_the_roof_pieces_searched_at_once_are_as_many_as_memory_holds():
    # a 4 km piece holds about 1.2 GB at its peak: as many at once as the memory free holds, at most the workers
    from ardudwy_pipeline.roofs import PIECE, PIECE_PEAK, roof_workers

    assert PIECE == 4000
    assert PIECE_PEAK < 1.5 * 2**30
    assert roof_workers(16, 6 * PIECE_PEAK + 1) == 6
    assert roof_workers(4, 100 * PIECE_PEAK) == 4
    assert roof_workers(8, 0) == 1  # (one, however little is free)
    assert roof_workers(8, None) == 8  # (memory unknown: the workers asked for)


def slanted_street(s, houses=6, apart=2.0, turn=0.6):
    """Houses 9 x 7 m in a row along a road at an angle, `apart` metres between them."""
    rr, cc = np.mgrid[0:200, 0:200]
    ux, uy = np.cos(turn), np.sin(turn)
    for k in range(houses):
        d = 40 + k * (9 + apart)
        x, y = 20 + d * ux, 30 + d * uy
        u, v = (cc - x) * ux + (rr - y) * uy, -(cc - x) * uy + (rr - y) * ux
        on = (np.abs(u) <= 4.5) & (np.abs(v) <= 3.5)
        s[on] += 4.0 + 0.6 * (3.5 - np.abs(v[on]))


def test_close_neighbours_in_a_street_are_all_kept_when_a_county_is_searched_in_pieces(tmp_path):
    """Two metres apart on a slanting road, each house's box meets the next's: joining the pieces took the second for
    the first found again, and a suburb lost a third of its houses (Northdene Road, Leicester)."""
    from ardudwy_pipeline.roofs import find_unmapped_buildings_in_pieces

    dsm, dtm = rasters(tmp_path, slanted_street)
    assert len(find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])) == 6
    assert len(find_unmapped_buildings_in_pieces(dsm, dtm, WINDOW, mapped=[], piece=120, overlap=60, workers=1)) == 6


def test_houses_joined_by_their_garages_are_found_one_by_one(tmp_path):
    """A crescent's houses, their lean-tos touching: one shape, no rectangle, and the whole row was thrown away."""

    def crescent(s):
        for k in range(4):
            gable(s, 40 + k * 7, 40 + k * 14, 10, 10)
            if k < 3:
                s[40 + k * 7 + 7 : 40 + k * 7 + 10, 40 + k * 14 + 10 : 40 + k * 14 + 14] += 4.3

    dsm, dtm = rasters(tmp_path, crescent)
    found = find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])
    assert len(found) == 4
    for o in found:
        assert max(q[0] for q in o) - min(q[0] for q in o) < 16


def test_a_square_house_with_a_porch_gets_a_rectangle_along_its_walls(tmp_path):
    """A square has no longest way: by its cells' spread a porch at one corner turned the rectangle to the diagonal,
    a diamond round the house."""

    def house(s):
        s[50:65, 60:75] += 5.0
        s[61:69, 71:79] += 5.0

    dsm, dtm = rasters(tmp_path, house)
    (found,) = find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])
    (e0, n0), (e1, n1) = found[:2]
    turned = np.degrees(np.arctan2(n1 - n0, e1 - e0)) % 90
    assert min(turned, 90 - turned) < 7


def test_a_pieces_grids_are_let_go_when_its_done(tmp_path):
    """A county is 240 pieces of 4 km, gigabytes of grids each few: held after (by a function that calls itself, which
    Python only frees when it next looks for such loops), they filled the machine by the eightieth."""
    import gc
    import tracemalloc

    dsm, dtm = rasters(tmp_path, lambda s: gable(s, 50, 60, 8, 12))
    find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])  # (what's kept for good, kept)
    gc.collect()
    gc.disable()
    try:
        tracemalloc.start()
        for _ in range(3):
            assert len(find_unmapped_buildings(dsm, dtm, WINDOW, mapped=[])) == 1
        held = tracemalloc.get_traced_memory()[0]
    finally:
        tracemalloc.stop()
        gc.enable()
    assert held < 200 * 200 * 8  # less than one of its grids


def test_piece_checkpoint_survives_interruption(tmp_path, monkeypatch):
    from ardudwy_pipeline import roofs
    calls = []
    def detect(*args):
        calls.append(args[2])
        if len(calls) == 2:
            raise RuntimeError("stop")
        return []
    monkeypatch.setattr(roofs, "find_unmapped_buildings", detect)
    def run():
        return roofs.find_unmapped_buildings_in_areas(None, None, [WINDOW, (1, 2, 3, 4)], [], workers=1, checkpoint=(tmp_path, lambda box: ["input"]))
    with pytest.raises(RuntimeError):
        run()
    assert run() == []
    assert len(calls) == 3


def test_roof_workers_respect_container_memory(tmp_path):
    from ardudwy_pipeline.roofs import _memory_free, roof_workers
    proc = tmp_path / "meminfo"
    proc.write_text("MemAvailable: 32000000 kB\n")
    (tmp_path / "memory.max").write_text(str(4 * 2**30))
    (tmp_path / "memory.current").write_text(str(2 * 2**30))
    assert roof_workers(6, _memory_free(proc, tmp_path)) == 1
