# Harlech castle: reference

What the game's castle is modelled on, beyond the survey's heights (which show tops only). Coordinates are the
game's: x east, z south, metres; the inner ward's centre is about (0, 3). Heights are above the inner ward's
ground (about 58 m in the game) unless marked.

## Sources

Public domain:

- G.T. Clark, *Mediæval Military Architecture in England*, vol. 2 (1884), "Harlech Castle, Merioneth",
  pp. 72–79: https://archive.org/details/medivalmilitarya02clar (published 1884; author died 1898). The
  measured description: gate passage, portcullises, tower stairs, wall-walk, the Way from the Sea.
- Plan of the castle, Pennant's *Tour in Wales* (1781, extra-illustrated, National Library of Wales):
  https://commons.wikimedia.org/wiki/File:Harlech_Castle_Plan_02375.jpg (public domain). Stairs at the west
  towers, the open stair at the south-east tower, the gatehouse's rear stair turrets, the chapel.
- North-west view (1742): https://commons.wikimedia.org/wiki/File:North_west_view_of_Harlech_Castle,_in_the_county_of_Merioneth.jpeg
  (public domain). The seaward faces.
- Francis Frith, c. 1855–80: https://commons.wikimedia.org/wiki/File:Francis_Frith,_Harlech_Castle,_ca._1855%E2%80%9380.jpg
  (public domain). The massing.
- Library of Congress photochrom, c. 1890–1900: https://commons.wikimedia.org/wiki/File:(The_castle,_Harlech_Castle,_Wales)_(LOC)_(3751638943).jpg
  (no known copyright restrictions). The gatehouse front.

Facts only (not public domain; nothing copied): Cadw's plan (Crown copyright), with a metre scale: positions
below marked "plan" were scaled from it. Wikipedia's article (CC BY-SA): the 127 steps of the Way from the Sea,
the towers' names.

## Facts (Clark unless marked)

- Inner ward about 164 × 132 ft (50 × 40 m), the gatehouse in the middle of the east side (landward); the
  sea side is west and north.
- Curtain walls about 40 ft (12.2 m) high; the west 10 ft (3.05 m) thick, the others 11 ft (3.35 m). The
  wall-walk is 5–6 ft (1.5–1.8 m) wide, between a 3 ft parapet and a 2 ft rear wall. Where a tower meets it
  the walk goes round on a corbelled gallery.
- Corner towers: drums 34 ft (10.4 m) across. North-east: Prison tower; south-east: Garden tower; south-west:
  Weathercock tower; north-west: Chapel tower (1343 names).
- Gatehouse 80 ft wide (24.4 m), 54 ft deep (16.5 m). The gate passage through it 54 × 8 ft (16.5 × 2.44 m),
  from the outer portal (with a murder hole) through portcullis 1, 11 ft on to portcullis 2 (an arch carrying
  the oratory above), 20 ft on (gates, and five ribs that carried a floor) to portcullis 3, then the inner
  portal and two piers 10 ft thick extending it into the ward; a door in the south pier to a stair up to the
  first floor. The passage's height isn't given anywhere.
- An open stair on corbels runs up the inner face of the east curtain and on up the south curtain to its
  wall-walk.
- North curtain: a segmental-arched postern in the middle, no portcullis.
- East approach: a rock-cut ditch about 60 ft (18 m) broad and 20 ft (6 m) deep; a bridge to the gate.

## In the game (src/world/castlePlan.ts)

- Inner ward: x −21 to +20, z −21 to +27 (survey). Gatehouse: x 8 to 26, z −11 to 15 (survey); its gate
  passage along z 4.5, between the front towers (the gap the survey shows at z 3 to 6) and where the mapped
  footpath runs through it (OSM way 967125981). The hall's screens passage out west along z 6.2 (OSM way
  240116833).
- Arch heights are estimates (no source gives them): the gate passage springs at 3 m and rises to 4.5 m.
- How it's drawn (src/world/castleDrawing.ts): each corner tower as a drum 10.4 m across (Clark), centred where its
  wall best covers the survey's round corner: the Chapel tower (−24.6, −21.1), the Prison tower (19.5, −24.9), the
  Weathercock tower (−24.8, 30.0), the Garden tower (19.3, 33.4). The gatehouse's front towers (23.6, −2.0) and
  (23.6, 10.6), 8 m across, and its rear towers, the stair turrets on Pennant's plan, (8.6, −7.7) and (8.6, 14.0),
  7 m across, are at the survey's own size. What's solid is still the survey's cells.
