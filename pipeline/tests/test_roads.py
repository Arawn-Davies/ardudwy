import pytest

from ardudwy_pipeline.roads import build_roads


def way(wid, pts, **tags):
    return {"id": wid, "tags": tags, "points": [[258100 + x, 331250 - z] for x, z in pts]}


def snap(*ways):
    return {"crs": "EPSG:27700", "ways": list(ways)}


def test_road_inside_the_slice_is_kept_in_world_coordinates(cfg):
    roads = build_roads(snap(way(5, [(0, 0), (100, 20)], highway="residential", name="Stryd Fawr")), cfg)
    assert roads == [
        {"id": "5:0", "kind": "residential", "width": 5.0, "name": "Stryd Fawr", "points": [0.0, 0.0, 100.0, 20.0]}
    ]


def test_welsh_name_is_carried(cfg):
    r = build_roads(snap(way(5, [(0, 0), (9, 0)], highway="path", **{"name:cy": "Llwybr"})), cfg)[0]
    assert r["nameCy"] == "Llwybr" and "name" not in r and r["width"] == 1.0


def test_road_is_clipped_4m_inside_the_tile_extent(cfg):
    r = build_roads(snap(way(6, [(1200, 0), (1400, 0)], highway="primary")), cfg)[0]
    assert r["points"] == [1200.0, 0.0, 1276.0, 0.0] and r["width"] == 6.5


def test_road_that_leaves_and_returns_becomes_two_runs(cfg):
    roads = build_roads(snap(way(7, [(1200, 0), (1400, 0), (1400, 50), (1200, 50)], highway="track")), cfg)
    assert [r["id"] for r in roads] == ["7:0", "7:1"]
    assert roads[1]["points"] == [1276.0, 50.0, 1200.0, 50.0]


def test_segment_crossing_the_whole_slice_is_clipped_at_both_ends(cfg):
    r = build_roads(snap(way(8, [(-5000, 10), (5000, 10)], highway="secondary")), cfg)[0]
    assert r["points"] == [-1532.0, 10.0, 1276.0, 10.0]


def test_things_that_are_not_roads_are_dropped(cfg):
    roads = build_roads(
        snap(
            way(1, [(0, 0), (5, 0)], historic="castle"),
            way(2, [(0, 0), (5, 0)], highway="corridor"),
            way(3, [(3000, 0), (3100, 0)], highway="residential"),
            way(4, [(0, 0)], highway="residential"),
        ),
        cfg,
    )
    assert roads == []


def test_roads_are_sorted_by_way_id(cfg):
    roads = build_roads(
        snap(way(30, [(0, 0), (5, 0)], highway="path"), way(4, [(0, 0), (5, 0)], highway="path")), cfg
    )
    assert [r["id"] for r in roads] == ["4:0", "30:0"]


def test_snapshot_that_does_not_cover_the_tiles_is_refused(cfg):
    import pytest

    short = {"crs": "EPSG:27700", "coverage_bng": [256514, 329920, 259430, 332400], "ways": []}
    with pytest.raises(ValueError, match="does not cover"):
        build_roads(short, cfg)


def test_snapshot_that_covers_the_tiles_is_accepted(cfg):
    ok = {"crs": "EPSG:27700", "coverage_bng": [256514, 329920, 259430, 332580], "ways": []}
    assert build_roads(ok, cfg) == []


def test_a_bridge_is_marked_so_the_game_can_carry_it_over_what_it_crosses(cfg):
    roads = build_roads(snap(
        way(9, [(0, 0), (50, 0)], highway="primary", bridge="yes", layer="1"),
        way(10, [(0, 10), (50, 10)], highway="primary", bridge="viaduct"),
        way(11, [(0, 20), (50, 20)], highway="primary", bridge="no"),
        way(12, [(0, 30), (50, 30)], highway="primary"),
    ), cfg)
    assert [r.get("bridge", False) for r in roads] == [True, True, False, False]


def test_trunk_roads_and_link_roads_are_drawn(cfg):
    # the A487 through Porthmadog, Tremadog, Minffordd and Penrhyndeudraeth is a trunk road
    roads = build_roads(snap(way(9, [(0, 0), (100, 0)], highway="trunk", ref="A487"), way(10, [(0, 10), (50, 10)], highway="primary_link")), cfg)
    assert [r["kind"] for r in roads] == ["trunk", "primary"]  # a slip road is its road's kind (the game knows those)
    assert roads[0]["width"] >= 6.5 and roads[1]["width"] < 6.5


def _edges_at(road, x):
    """The road's (left, right) half-widths at the point nearest x along it (it runs along +x)."""
    pts, edges = road["points"], road["edges"]
    k = min(range(len(pts) // 2), key=lambda i: abs(pts[2 * i] - x))
    return edges[2 * k], edges[2 * k + 1]


def test_a_road_is_fitted_between_the_houses_either_side_of_it_never_into_them():
    from ardudwy_pipeline.roads import FIT_MARGIN, fit_roads

    # a 5 m street running east along z = 0 (left, -z, is north); a house on its north side whose wall is 1.5 m
    # from the middle, from x 40 to 60; open ground elsewhere
    street = {"id": "1:0", "kind": "residential", "width": 5.0, "points": [0.0, 0.0, 100.0, 0.0]}
    house = {"points": [40.0, -1.5, 60.0, -1.5, 60.0, -12.0, 40.0, -12.0]}
    [fitted] = fit_roads([street], [house])
    assert _edges_at(fitted, 10) == pytest.approx((2.5, 2.5))  # (clear of it: as wide as ever)
    left, right = _edges_at(fitted, 50)
    assert left == pytest.approx(1.5 - FIT_MARGIN, abs=0.05)  # (up to the wall, not into it)
    assert left + right >= 3.0 - 1e-6  # (still a road a car fits along: wider on the open side)
    assert right <= 2.5 + 0.5 + 1e-6
    # the line itself unchanged: the same ends, the points along it
    assert fitted["points"][:2] == [0.0, 0.0] and fitted["points"][-2:] == [100.0, 0.0]
    assert all(abs(z) < 1e-9 for z in fitted["points"][1::2])


def test_a_road_no_house_crowds_is_left_as_it_was():
    from ardudwy_pipeline.roads import fit_roads

    street = {"id": "1:0", "kind": "residential", "width": 5.0, "points": [0.0, 0.0, 100.0, 0.0]}
    house = {"points": [40.0, -4.0, 60.0, -4.0, 60.0, -12.0, 40.0, -12.0]}  # (its wall 1.5 m off the kerb)
    assert fit_roads([street], [house]) == [street]


def test_a_lane_squeezed_narrower_than_a_car_keeps_the_room_there_is_between_the_walls():
    from ardudwy_pipeline.roads import FIT_MARGIN, fit_roads

    lane = {"id": "1:0", "kind": "unclassified", "width": 4.5, "points": [0.0, 0.0, 100.0, 0.0]}
    north = {"points": [40.0, -1.2, 60.0, -1.2, 60.0, -9.0, 40.0, -9.0]}
    south = {"points": [40.0, 1.2, 60.0, 1.2, 60.0, 9.0, 40.0, 9.0]}
    left, right = _edges_at(fit_roads([lane], [north, south])[0], 50)
    assert left == pytest.approx(1.2 - FIT_MARGIN, abs=0.05) and right == pytest.approx(1.2 - FIT_MARGIN, abs=0.05)


def test_a_road_keeps_its_number_for_the_map(cfg):
    r = build_roads(snap(way(6, [(0, 0), (9, 0)], highway="primary", ref="A496", name="Ffordd Harlech")), cfg)[0]
    assert r["ref"] == "A496" and r["name"] == "Ffordd Harlech"
    assert "ref" not in build_roads(snap(way(7, [(0, 0), (9, 0)], highway="residential")), cfg)[0]
