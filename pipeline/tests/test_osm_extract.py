"""The OpenStreetMap snapshot read from a local extract (Geofabrik's .osm.pbf), as Overpass would answer."""

from ardudwy_pipeline.osm_extract import extract_elements

OSM = """<?xml version='1.0' encoding='UTF-8'?>
<osm version="0.6" generator="test">
  <node id="1" lat="52.000" lon="-4.000" version="1"/>
  <node id="2" lat="52.001" lon="-4.000" version="1"/>
  <node id="3" lat="52.002" lon="-4.000" version="1"/>
  <node id="4" lat="53.000" lon="-3.000" version="1"/>
  <node id="5" lat="53.001" lon="-3.000" version="1"/>
  <node id="6" lat="52.0005" lon="-4.001" version="1"/>
  <node id="7" lat="52.0005" lon="-3.999" version="1"/>
  <way id="10" version="1"><nd ref="1"/><nd ref="2"/><nd ref="3"/><tag k="highway" v="residential"/><tag k="name" v="Stryd Fawr"/></way>
  <way id="11" version="1"><nd ref="4"/><nd ref="5"/><tag k="highway" v="primary"/></way>
  <way id="12" version="1"><nd ref="1"/><nd ref="6"/><tag k="power" v="line"/></way>
  <way id="13" version="1"><nd ref="6"/><nd ref="7"/><nd ref="2"/><nd ref="6"/></way>
  <relation id="20" version="1"><member type="way" ref="13" role="outer"/><tag k="type" v="multipolygon"/><tag k="natural" v="wood"/></relation>
</osm>
"""


def test_extract_keeps_what_overpass_would_answer_in_the_boxes(tmp_path):
    f = tmp_path / "x.osm"
    f.write_text(OSM, encoding="utf-8")
    raw = extract_elements(f, [(-4.01, 51.99, -3.99, 52.01)])  # (west, south, east, north)
    ways = {e["id"]: e for e in raw["elements"] if e["type"] == "way"}
    rels = {e["id"]: e for e in raw["elements"] if e["type"] == "relation"}
    # the road in the box, whole; the one outside it and the power line (not a kind asked for) not
    assert set(ways) == {10}
    assert ways[10]["tags"] == {"highway": "residential", "name": "Stryd Fawr"}
    assert ways[10]["geometry"] == [{"lat": 52.0, "lon": -4.0}, {"lat": 52.001, "lon": -4.0}, {"lat": 52.002, "lon": -4.0}]
    # the wood, a multipolygon, with its member way's geometry (as `out geom` gives it)
    assert set(rels) == {20}
    assert rels[20]["tags"] == {"type": "multipolygon", "natural": "wood"}
    assert rels[20]["members"] == [{"type": "way", "ref": 13, "role": "outer", "geometry": [
        {"lat": 52.0005, "lon": -4.001}, {"lat": 52.0005, "lon": -3.999}, {"lat": 52.001, "lon": -4.0}, {"lat": 52.0005, "lon": -4.001}]}]  # fmt: skip
