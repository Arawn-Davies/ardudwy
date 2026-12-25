# Data sources

Each region lists every dataset it reads in `regions/<id>/sources.toml`, with its URL, checksum, licence and
attribution. Downloads are cached in `data/cache/` (git-ignored) and checked against the checksum on every run.

| Region | Ground and surface | Around it | Map |
|---|---|---|---|
| `gogledd-cymru` | Welsh Government 1 m LiDAR, with the Environment Agency's over the border by Chester | OS Terrain 50 | OpenStreetMap |
| `y-gororau` | both: Wales's in Powys, the Environment Agency's in England | OS Terrain 50 | OpenStreetMap |
| `leicestershire` | Environment Agency 1 m LiDAR | OS Terrain 50 | OpenStreetMap, with some OS OpenMap Local footprints |

## Wales 1 m LiDAR

- Publisher: Welsh Government (Geography & Technology), via DataMapWales. Survey flown 2020–2023; national 1 m mosaics
  of the ground (DTM) and the surface (DSM).
- Found at: the DataMapWales LiDAR viewer, <https://datamap.gov.wales/maps/lidar-viewer/>, which lists the
  cloud-optimised GeoTIFFs
  `https://dmwproductionblob.blob.core.windows.net/cogs/lidar/wales_dtm_32bit_cog.tif` and `wales_dsm_32bit_cog.tif`.
- Format: Float32 GeoTIFFs of all Wales, EPSG:27700, nodata -9999. The pipeline reads only windows over the detailed
  areas, by HTTP range requests; each checksum is of its window's pixel values.
- Licence: Open Government Licence v3.0,
  <https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/>.
- Attribution: the publisher's metadata gives none, so the licence's default wording is used: "Contains public sector
  information licensed under the Open Government Licence v3.0 (Welsh Government 1 m LiDAR, DataMapWales)."

## England 1 m LiDAR

- Publisher: Environment Agency, the LIDAR Composite at 1 m: the terrain model and the first-return surface model.
- Read from the Environment Agency's web coverage services on `environment.data.gov.uk`, a window at a time
  (`pipeline/ardudwy_pipeline/fetch.py`, the `wcs:` sources).
- Licence: Open Government Licence v3.0. Attribution: "Contains public sector information licensed under the Open
  Government Licence v3.0 (Environment Agency 1 m LiDAR Composite)."

## What the surface model is for

- **Buildings.** Each footprint is raised to the 80th percentile of surface-minus-ground inside it (2.2 m to 25 m).
  Where the LiDAR shows nothing standing, a building is drawn 2.2 m high and a ruin isn't drawn; 5 m is used only where
  there's no surface data.
- **Buildings the map lacks.** Where the surface stands 2.5 m to 9 m above the ground, is smooth like a roof, covers
  25 m² to 2,500 m², fills a rectangle well, and no mapped building, wood or scrub is there, that rectangle is added
  (marked `"origin": "lidar"` in `buildings.json`). These are found, not surveyed: some houses are missed and outlines
  are approximate.
- **Trees and bushes.** Each plant's height is the reading where it stands (trees 3 m to 25 m, 8 m where nothing shows;
  bushes 0.8 m to 3 m, 1.5 m where nothing shows).
- **Castell Harlech.** Where the surface stands 1.5 m or more above the ground inside the castle's outline, that height
  becomes a 1 m column of the castle's solid model.

## OS Terrain 50

- Publisher: Ordnance Survey (OS OpenData), from the OS Downloads API,
  <https://api.os.uk/downloads/v1/products/Terrain50/downloads>, "ASCII Grid and GML (Grid)", area GB (May 2026).
- Format: one zip of per-10 km-square zips, each a 200 × 200 grid at 50 m. The pipeline reads the squares it needs in
  place; squares that are entirely sea aren't published.
- It fills gaps in the 1 m LiDAR, keeping the LiDAR's difference near the edge and easing it out over 16 m so there's
  no step (on land only: by the shore it would move the coast).
- It's also the backdrop, the ground beyond the detailed tiles, coloured by height. Ground under 1.5 m that joins the
  sea through other low ground, within 1 km of it, is put under the sea; low land behind a dune or a bank stays land.
- Licence: Open Government Licence v3.0. Attribution: "Contains OS data © Crown copyright and database right 2026."

## OpenStreetMap

- Roads, tracks, paths and steps, building footprints, walls, fences and hedges, water, woods and scrub, railways and
  stations, airfields, and the names of places and streets.
- **Snapshots are committed**, so builds are repeatable and don't depend on the live map: `osm.json.gz` in each region's
  `osm/` folder (`osm-harlech.json.gz` in `gogledd-cymru`, named when it was one town), with `osm-places.json` and
  `osm-railway.json`. Each records its date and the area it covers, and the build refuses one that doesn't cover the
  tiles.
- **Fetched** from the Overpass API, or read from local extracts (Geofabrik's `.osm.pbf`) named in
  `ARDUDWY_OSM_EXTRACT`, with `:` between several: minutes instead of hours for a county. `refresh-osm` rewrites the
  snapshot and its checksum.
- **What the map hasn't got** is added by hand in `osm-additions.json`, in the same form with negative ids. A refresh
  leaves it alone. In `y-gororau` and `leicestershire` it holds the roads joined across their shared edge, the A5 among
  them, which `scripts/join-roads.py` writes. Those roads are invented: the two places aren't neighbours.
- **Water** is drawn flat at the lowest LiDAR ground along its outline, and the ground inside is lowered to 0.3 m under
  that. Outlines lying across more than 4.5 m of slope aren't drawn. An island is dry ground.
- **Plants** inside woods and scrub are generated, not surveyed: a tree per 7 m cell and a bush per 4 m cell, jittered
  by a hash of the area's id so every build plants the same wood, and none in a clearing.
- **Multipolygon areas** come in with their inner rings as holes; a building with a courtyard is left out.
- Coordinates are British National Grid metres, converted with the OSTN15 grid (without it they'd be about 1.8 m out;
  the refresh checks a control point and refuses to run). Only a short list of tags is kept (`ALLOWED_TAGS`, `osm.py`).
- Licence: Open Database Licence (ODbL) 1.0, <https://opendatacommons.org/licenses/odbl/1-0/>. Copyright and
  attribution: <https://www.openstreetmap.org/copyright>. The snapshots, and the roads, buildings, water, barriers,
  places, railway, airfield and plants built from them, stay under ODbL. The heights in those files come from the LiDAR
  above.
- Shown in the game: "Map data © OpenStreetMap contributors (openstreetmap.org/copyright), under the Open Database
  Licence (opendatacommons.org/licenses/odbl/1-0)."

## OS OpenMap Local

Some building outlines in south Leicester (`regions/leicestershire/west-knighton.json`), and the garden plots estimated
from them: what was taken and how is in [LICENSES/OS-OpenMap-Local.md](../LICENSES/OS-OpenMap-Local.md).

## Surfaces and figures

- Scanned and photographed surfaces: ambientCG and Poly Haven, CC0. Each is credited in
  [public/textures/README.md](../public/textures/README.md).
- The player's body, head and hands: MakeHuman's HM08 mesh, CC0. See [LICENSES/MakeHuman.md](../LICENSES/MakeHuman.md).
- Harlech castle's plan: published measurements and public-domain plans. See [castle-reference.md](castle-reference.md).

No map imagery, street photography or 3D tiles from Google or anyone else are used.

## LiDAR coverage

`python -m ardudwy_pipeline --region <id> coverage` reports the share of each tile's samples with no LiDAR height,
before Terrain 50 fills them.
