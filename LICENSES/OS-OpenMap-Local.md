# Leicester building footprints

Contains Ordnance Survey data © Crown copyright and database right 2026.
Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

The footprints in `regions/leicestershire/west-knighton.json` come from
[OS OpenMap Local](https://www.ordnancesurvey.co.uk/products/os-open-map-local),
SK ESRI Shapefile, SK_Building, downloaded 23 December 2026. The archive
`opmplc_essh_sk.zip` matched OS's published MD5 91a53b418f347a6e80570deb74bb8f46.
Heights use the Environment Agency 1 m LiDAR Composite DSM and DTM
identified in the region's sources.toml, under the same licence.

The extract includes single-ring polygons inside BNG E459000–460200,
N300000–301050, area 30–1200 m², with measured heights of 4–12 m.
Existing footprints and buffered roads were excluded or clipped out.
Terrace divisions, entrances and garden boundaries are inferred. Coordinates are
in the game's local metres. Negative identifiers derive from shape record
numbers and are specific to this edition.

The estimated plots in `regions/leicestershire/gardens.json` use these
outlines and the region's OpenStreetMap buildings, roads, barriers and rail
alignments (© OpenStreetMap contributors, ODbL 1.0). They extend from
house walls up to 45 metres subject to local clearance. They are not
surveyed property boundaries. The derived plot database is available
under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
