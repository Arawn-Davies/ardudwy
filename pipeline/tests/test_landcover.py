import numpy as np
import pytest

from ardudwy_pipeline.landcover import CLASSES, build_landcover

C = {name: i for i, name in enumerate(CLASSES)}


def way(wid, pts, **tags):
    """pts in world metres relative to the origin (x east, z south)."""
    return {"id": wid, "tags": tags, "points": [[258100 + x, 331250 - z] for x, z in pts]}


def square(x, z, size):
    return [(x, z), (x + size, z), (x + size, z + size), (x, z + size), (x, z)]


def flat(h=20.0):
    return np.full((257, 257), h, dtype=np.float32)


def test_classes_are_named_and_grass_is_the_default():
    assert CLASSES[0] == "grass"
    assert len(set(CLASSES)) == len(CLASSES) <= 256


def test_open_ground_with_nothing_mapped_is_grass(cfg):
    cover = build_landcover(0, 0, cfg, flat(), [])
    assert cover.shape == (129, 129) and cover.dtype == np.uint8
    assert (cover == C["grass"]).all()


def test_a_mapped_field_colours_the_ground_inside_it_only(cfg):
    field = way(1, square(20, 40, 60), landuse="farmland")
    cover = build_landcover(0, 0, cfg, flat(), [field])
    # cover sample (j, i) is at world x = 2 i, z = 2 j
    assert cover[35, 25] == C["field"]  # x 50, z 70: inside
    assert cover[35, 5] == C["grass"]  # x 10: outside
    assert cover[60, 25] == C["grass"]  # z 120: outside


@pytest.mark.parametrize(
    "tags, name",
    [
        ({"landuse": "meadow"}, "field"),
        ({"natural": "wood"}, "woodland"),
        ({"landuse": "forest"}, "woodland"),
        ({"natural": "scrub"}, "heath"),
        ({"natural": "heath"}, "heath"),
        ({"natural": "sand"}, "sand"),
        ({"natural": "beach"}, "sand"),
        ({"natural": "wetland"}, "marsh"),
        ({"leisure": "golf_course"}, "fairway"),
        ({"golf": "bunker"}, "sand"),
        ({"landuse": "residential"}, "gardens"),
    ],
)
def test_each_kind_of_land_has_its_class(cfg, tags, name):
    cover = build_landcover(0, 0, cfg, flat(), [way(1, square(0, 0, 100), **tags)])
    assert cover[20, 20] == C[name]


def test_the_more_specific_area_wins_where_two_overlap(cfg):
    town = way(1, square(0, 0, 200), landuse="residential")
    wood = way(2, square(40, 40, 40), natural="wood")
    course = way(3, square(0, 100, 100), leisure="golf_course")
    bunker = way(4, square(20, 120, 10), golf="bunker")
    cover = build_landcover(0, 0, cfg, flat(), [town, wood, course, bunker])
    assert cover[30, 30] == C["woodland"]  # wood inside the town
    assert cover[10, 10] == C["gardens"]
    assert cover[62, 12] == C["sand"]  # the bunker inside the golf course
    assert cover[80, 40] == C["fairway"]


def test_order_in_the_snapshot_does_not_matter(cfg):
    town = way(1, square(0, 0, 200), landuse="residential")
    wood = way(2, square(40, 40, 40), natural="wood")
    a = build_landcover(0, 0, cfg, flat(), [town, wood])
    b = build_landcover(0, 0, cfg, flat(), [wood, town])
    assert (a == b).all()


def test_steep_ground_is_bare_rock_whatever_is_mapped(cfg):
    h = flat()
    h[:, 100:] = 20.0 + (np.arange(157) * 1.2)[None, :]  # 50 degrees from x = 100 eastwards
    cover = build_landcover(0, 0, cfg, h, [way(1, square(0, 0, 256), landuse="meadow")])
    assert cover[20, 70] == C["rock"]  # x 140: on the slope
    assert cover[20, 20] == C["field"]  # x 40: level


def test_ground_just_above_the_sea_is_wet_sand(cfg):
    h = flat()
    h[:, :60] = 0.8
    cover = build_landcover(0, 0, cfg, h, [])
    assert cover[50, 10] == C["shore"]
    assert cover[50, 60] == C["grass"]


def test_open_ways_and_other_tiles_areas_do_not_colour_this_tile(cfg):
    fence = way(1, [(0, 0), (100, 0), (100, 100)], landuse="farmland")  # not closed
    far = way(2, square(1000, 1000, 50), landuse="farmland")
    cover = build_landcover(0, 0, cfg, flat(), [fence, far])
    assert (cover == C["grass"]).all()


def test_an_area_across_a_tile_edge_colours_both_tiles_to_the_edge(cfg):
    field = way(1, square(200, 0, 120), landuse="farmland")  # x 200..320
    left = build_landcover(0, 0, cfg, flat(), [field])
    right = build_landcover(1, 0, cfg, flat(), [field])
    assert left[10, 128] == C["field"]  # x 256: the shared edge
    assert right[10, 0] == C["field"]
    assert right[10, 32] == C["grass"]  # x 320: just past its far side


def test_a_hole_in_an_area_keeps_what_is_under_it(cfg):
    # a wood (multipolygon) with a clearing: the clearing stays grass
    wood = way(1, square(0, 0, 100), natural="wood")
    wood["holes"] = [[[258100 + x, 331250 - z] for x, z in square(40, 40, 20)]]
    cover = build_landcover(0, 0, cfg, flat(), [wood])
    assert cover[10, 10] == C["woodland"]  # x 20, z 20: in the wood
    assert cover[25, 25] == C["grass"]  # x 50, z 50: in the clearing


def test_a_car_park_is_tarmac_over_whatever_it_is_in_or_gravel_if_it_says_so(cfg):
    field = way(1, square(0, 0, 100), landuse="farmland")
    tarmac = way(2, square(20, 20, 30), amenity="parking")
    gravel = way(3, square(60, 60, 20), amenity="parking", surface="gravel")
    cover = build_landcover(0, 0, cfg, flat(), [field, tarmac, gravel])
    assert cover[17, 17] == C["tarmac"]  # x 34, z 34
    assert cover[35, 35] == C["gravel"]  # x 70, z 70
    assert cover[5, 5] == C["field"]


def test_the_areas_on_a_tile_are_the_same_looked_up_by_tile_as_searched_for():
    """A county's tens of thousands of fields and woods, searched for each of its fifty thousand tiles, twice, was
    billions of tests: they're indexed by the tiles they reach (grid.tile_index). The same areas, the same order."""
    import random

    from ardudwy_pipeline.config import WorldConfig
    from ardudwy_pipeline.grid import slice_tiles
    from ardudwy_pipeline.landcover import area_index, areas_on_tile, prepare_areas

    small = WorldConfig(origin_e=258100, origin_n=331250, tile_size=256, bounds_e=(257000, 259000), bounds_n=(330000, 332000), backdrop_spacing=100, backdrop_samples=11)
    rnd = random.Random(3)
    ways = []
    for k in range(250):
        e, n, w, h = rnd.uniform(256500, 259500), rnd.uniform(329500, 332500), rnd.uniform(5, 700), rnd.uniform(5, 700)
        ring = [[e, n], [e + w, n], [e + w, n - h], [e, n - h], [e, n]]
        ways.append({"id": k, "tags": rnd.choice([{"landuse": "meadow"}, {"natural": "wood"}, {"landuse": "farmyard"}]), "points": ring})
    areas = prepare_areas(ways)
    index = area_index(areas, small)
    tiles = slice_tiles(small)
    assert any(areas_on_tile(areas, tx, tz, small) for tx, tz in tiles)
    for tx, tz in tiles:
        assert areas_on_tile(areas, tx, tz, small, index) == areas_on_tile(areas, tx, tz, small)


@pytest.mark.parametrize(
    "tags",
    [{"landuse": "retail"}, {"landuse": "commercial"}, {"landuse": "industrial"}, {"landuse": "railway"},
     {"highway": "pedestrian", "area": "yes"}, {"amenity": "marketplace"}, {"place": "square"}],
)
def test_a_towns_hard_ground_is_paved_not_grass(cfg, tags):
    """A city centre's shops, offices, works and squares: paved (Leicester's Haymarket was lawn)."""
    cover = build_landcover(0, 0, cfg, flat(), [way(1, square(20, 40, 60), **tags)])
    assert cover[35, 25] == C["paved"]


def test_a_park_in_a_retail_area_stays_a_park_and_a_square_paves_over_gardens(cfg):
    retail = way(1, square(0, 0, 200), landuse="retail")
    park = way(2, square(20, 40, 60), leisure="park")
    assert build_landcover(0, 0, cfg, flat(), [retail, park])[35, 25] == C["field"]
    gardens = way(3, square(0, 0, 200), landuse="residential")
    sq = way(4, square(20, 40, 60), place="square")
    assert build_landcover(0, 0, cfg, flat(), [gardens, sq])[35, 25] == C["paved"]
