from ardudwy_pipeline.barriers import build_barriers


def way(wid, pts, **tags):
    return {"id": wid, "tags": tags, "points": [[258100 + x, 331250 - z] for x, z in pts]}


def snap(*ways):
    return {"crs": "EPSG:27700", "ways": list(ways)}


def test_a_wall_is_kept_in_world_coordinates_with_its_kind(cfg):
    out = build_barriers(snap(way(5, [(0, 0), (30, 10)], barrier="wall")), cfg)
    assert out == [{"id": "5:0", "kind": "wall", "points": [0.0, 0.0, 30.0, 10.0]}]


def test_fences_hedges_and_retaining_walls_are_kept_and_other_barriers_dropped(cfg):
    out = build_barriers(
        snap(
            way(1, [(0, 0), (5, 0)], barrier="fence"),
            way(2, [(0, 5), (5, 5)], barrier="hedge"),
            way(3, [(0, 10), (5, 10)], barrier="retaining_wall"),
            way(4, [(0, 15), (5, 15)], barrier="kerb"),
            way(6, [(0, 20), (5, 20)], barrier="guard_rail"),
            way(7, [(0, 25), (5, 25)], highway="path"),
        ),
        cfg,
    )
    assert [(b["id"], b["kind"]) for b in out] == [("1:0", "fence"), ("2:0", "hedge"), ("3:0", "wall"), ("6:0", "fence")]


def test_a_closed_wall_round_a_field_stays_closed(cfg):
    ring = [(0, 0), (40, 0), (40, 40), (0, 40), (0, 0)]
    out = build_barriers(snap(way(9, ring, barrier="wall")), cfg)
    pts = out[0]["points"]
    assert pts[:2] == pts[-2:] and len(pts) == 10


def test_barriers_are_clipped_inside_the_detailed_tiles(cfg):
    out = build_barriers(snap(way(8, [(1200, 0), (1400, 0)], barrier="hedge")), cfg)
    assert out[0]["points"] == [1200.0, 0.0, 1276.0, 0.0]


def test_barriers_are_sorted_and_the_same_every_time(cfg):
    s = snap(way(30, [(0, 0), (5, 0)], barrier="wall"), way(4, [(0, 0), (5, 0)], barrier="wall"))
    assert [b["id"] for b in build_barriers(s, cfg)] == ["4:0", "30:0"]
    assert build_barriers(s, cfg) == build_barriers(s, cfg)
