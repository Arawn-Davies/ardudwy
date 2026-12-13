from ardudwy_pipeline.airfield import build_airfield


def way(wid, pts, **tags):
    return {"id": wid, "tags": tags, "points": [[258100 + x, 331250 - z] for x, z in pts]}


def test_runways_taxiways_aprons_and_hangars_are_kept_in_world_metres(cfg):
    snap = {
        "ways": [
            way(1, [(0, 0), (0, -1000)], aeroway="runway", width="30", ref="17/35"),
            way(2, [(0, -500), (80, -500)], aeroway="taxiway"),
            way(3, [(100, -520), (160, -520), (160, -460), (100, -460), (100, -520)], aeroway="apron"),
            way(4, [(200, -500), (230, -500), (230, -470), (200, -470), (200, -500)], building="hangar"),
            way(5, [(300, 0), (310, 0)], highway="residential"),
        ]
    }
    out = build_airfield(snap, cfg)
    assert out["runways"] == [{"points": [0.0, 0.0, 0.0, -1000.0], "width": 30.0}]
    assert out["taxiways"] == [{"points": [0.0, -500.0, 80.0, -500.0], "width": 15.0}]
    assert out["aprons"] == [[100.0, -520.0, 160.0, -520.0, 160.0, -460.0, 100.0, -460.0]]
    assert out["hangars"] == [[200.0, -500.0, 230.0, -500.0, 230.0, -470.0, 200.0, -470.0]]
