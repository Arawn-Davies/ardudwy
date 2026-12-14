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
