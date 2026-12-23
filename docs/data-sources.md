# Data sources

Every dataset the pipeline reads is listed in `regions/gogledd-cymru/sources.toml` with
its URL, checksum, licence and attribution. Downloads are cached in
`data/cache/` (git-ignored) and verified against the checksum on every run.

## Wales 1 m LiDAR DTM

- Publisher: Welsh Government (Geography & Technology), via DataMapWales.
  Survey flown 2020–2023; national 1 m mosaic.
- Found at: the DataMapWales LiDAR viewer, <https://datamap.gov.wales/maps/lidar-viewer/>,
  which lists the cloud-optimised GeoTIFF
  `https://dmwproductionblob.blob.core.windows.net/cogs/lidar/wales_dtm_32bit_cog.tif`.
  A matching surface model (`wales_dsm_32bit_cog.tif`) is published alongside it.
- Format: one 191007 × 233000 pixel Float32 GeoTIFF for all of Wales,
  EPSG:27700, nodata -9999. The pipeline reads only windows over the detailed
  areas (twenty, from Fairbourne to Maentwrog and inland round Bala, listed in `sources.toml`) over HTTP
  range requests; each checksum is of its window's pixel values.
- Licence: Open Government Licence v3.0,
  <https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/>.
- Attribution: the publisher's metadata gives no attribution statement, so
  the licence's default wording is used: "Contains public sector information
  licensed under the Open Government Licence v3.0 (Welsh Government 1 m
  LiDAR, DataMapWales)."

## OS Terrain 50

- Publisher: Ordnance Survey (OS OpenData).
- Found at: the OS Downloads API, <https://api.os.uk/downloads/v1/products/Terrain50/downloads>,
  "ASCII Grid and GML (Grid)", area GB (`terr50_gagg_gb.zip`, 161706566 bytes,
  publisher MD5 `feba9008db55cdcb5c5e5b7896e3428b`, May 2026 release).
- Format: one zip of per-10 km-square zips, each holding a 200 × 200 ASCII
  grid at 50 m. The pipeline reads the 21 squares under the backdrop in
  place; squares that are entirely sea are not published.
- Where the 1 m LiDAR has a gap, Terrain 50 fills it. Near the LiDAR the fill
  keeps the LiDAR's difference from Terrain 50 and eases it out over 16 m, so
  there's no step (on land only: by the shore it would move the coast).
- The backdrop (the ground beyond the detailed tiles) is Terrain 50, coloured by
  height: sand and shore by the sea, then grass, heath and rock on the tops.
  Ground under 1.5 m that joins the sea through other low ground, within 1 km
  of it, is put under the sea (the sands); low land behind a dune or an
  embankment stays land. Where there's no LiDAR, the backdrop keeps to Terrain
  50's ground rather than the sea bed.
- Licence: Open Government Licence v3.0.
- Attribution: "Contains OS data © Crown copyright and database right 2026."

## Wales 1 m LiDAR DSM

- Same publisher, licence and attribution as the DTM above; the surface
  model `wales_dsm_32bit_cog.tif` from the same DataMapWales page, read over
  the same windows as the DTM.
- Castell Harlech: where the surface stands 1.5 m or more above the ground
  inside the castle's OpenStreetMap outline, that height becomes a 1 m column
  of the castle model.
- Trees and bushes: the height of each plant is the surface-minus-ground
  reading where it stands (trees 3 m to 25 m, 8 m where nothing shows; bushes
  0.8 m to 3 m, 1.5 m where nothing shows).
- Buildings the map lacks: where the surface stands 2.5 m or more above the
  ground (and no more than 9 m), is smooth like a roof rather than rough
  like a tree, covers 25 m² to 2,500 m² and fills a rectangle well, and
  neither a mapped building nor mapped woodland or scrub is there, that
  rectangle is added as a building (marked `"origin": "lidar"` in
  `buildings.json`). These are found, not surveyed: some houses are missed
  and outlines are approximate.
- Buildings: each OpenStreetMap footprint is raised to the 80th percentile of
  surface-minus-ground over the cells inside it (2.2 m to 25 m). Where the
  LiDAR shows nothing standing, a building is drawn 2.2 m high and a ruin is
  not drawn; 5 m is used only where the surface model has no data. A building
  with no LiDAR ground under it stands on Terrain 50's ground.

## OpenStreetMap

- Roads, tracks, paths and steps, building footprints, still water
  (reservoirs and ponds) and the outline of Castell Harlech. Each body of
  water is drawn flat at the lowest LiDAR ground height along its outline, so
  it never overhangs a bank, and the terrain inside the outline is lowered to
  0.3 m under that level. Outlines lying across more than 4.5 m of slope are
  not drawn. An island (a hole in a lake's outline) is dry ground: not carved,
  not counted in the water's level, and cut out of `water.json`'s sheet.
- Woods, forestry and scrub outlines. The plants inside them are generated,
  not surveyed: one tree per 7 m cell of a wood and one bush per 4 m cell of
  scrub, jittered by a hash of the area's id so every build plants the same
  wood. No trees are planted in a clearing (a hole in a wood's outline), and a
  clearing doesn't count as wood when looking for unmapped roofs.
- Areas mapped as multipolygon relations (woods, lakes, big buildings) come in
  too, their inner rings kept as holes; a building with a courtyard is left
  out.
- Fetched from the Overpass API (`https://overpass-api.de/api/interpreter`)
  for the detailed tiles plus a 50 m margin, and kept in the repository as
  `regions/gogledd-cymru/osm/osm-harlech.json.gz` (gzipped: six counties, 197 MB plain), so builds are reproducible and do not
  depend on the live map. The file records its date and the area it covers;
  the build refuses a snapshot that does not cover the tiles.
  `python -m ardudwy_pipeline refresh-osm` rewrites it from the live map and
  re-records its checksum in `regions/gogledd-cymru/sources.toml`.
- What the map hasn't got yet is mapped by hand in `regions/gogledd-cymru/osm/osm-additions.json`
  (the same form, negative ids), and added to the snapshot's ways whenever it's read. A refresh
  leaves it alone. It holds Penyrhwylfa's car park, at the top of the estate's road between its two terraces.
- Coordinates are stored in British National Grid metres, converted with the
  OSTN15 grid. Without the grid the conversion is about 1.8 m out at Harlech;
  the refresh checks a control point and refuses to run without it.
- Only a short list of tags is kept (see `ALLOWED_TAGS` in `osm.py`).
- Licence: Open Database Licence (ODbL) 1.0,
  <https://opendatacommons.org/licenses/odbl/1-0/>. Copyright and
  attribution: <https://www.openstreetmap.org/copyright>. The snapshot and the
  `roads.json`, `buildings.json`, `water.json`, `barriers.json`, `places.json`,
  `railway.json`, `airfield.json` and `vegetation/*.bin` the build derives from it are OpenStreetMap data and stay
  under ODbL. The heights and levels in those files come from the Welsh
  Government LiDAR above (OGL v3).
- Attribution shown in the game: "Map data © OpenStreetMap contributors
  (openstreetmap.org/copyright), under the Open Database Licence
  (opendatacommons.org/licenses/odbl/1-0)."

## LiDAR coverage

`python -m ardudwy_pipeline coverage` reports the share of each tile's samples
with no LiDAR height, before filling. Recorded 2026-12-14: 6.3% of the world's
samples have none, all of it open sea (west of Harlech, Morfa Dyffryn and
Morfa Harlech's point). Every land tile has complete coverage.
