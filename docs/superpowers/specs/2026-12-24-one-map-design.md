# One map: Cymru to Leicestershire

Status, 2026-12-25: **steps 1 and 3 are done on the desktop and the web** (`ports/README.md`, "One map"), with old saves
moved and the crossing gone there. Y Gororau is its own region pack. Still to do: rules by place (step 2), the Switch, the
A5's last 100 m on Leicestershire's side (its rebuild), Shrewsbury's other railway lines, and the clouds.

The owner, 2026-12-24: Leicestershire is placed east of Cymru and Shrewsbury, "one whole big map". No crossing, no
fade, no second world. The flight over the clouds between counties (d7a7921) is a stopgap until this is in.

## Where things are

Both maps are already in British National Grid metres; only their origins differ.

| | origin (E, N) | bounds E | bounds N |
| --- | --- | --- | --- |
| Gogledd Cymru | 258100, 331250 | 215000 to 350000 | 293000 to 396000 |
| Leicestershire | 460000, 310000 | 430000 to 490000 | 282000 to 338000 |

- **Side by side, not at true distance** (the owner, 2026-12-24): no Telford, no Birmingham. The two maps sit next to
  each other, joined by the A5 over a short transitional stretch of ordinary country, villages and main road.
- **Leicestershire is moved to x +131072, z +8192** in Cymru's metres: 32 and 2 whole sectors of 4096 m, so its tiles,
  floors and sectors keep their squares and nothing is baked again.
- **The stretch between** is x 91900 to 100864, about 9 km. It is Shropshire's own ground just east of Shrewsbury
  (E 350000 to 359000, short of Telford), its last 1.5 km eased into Leicestershire's heights.
- **The A5** leaves Shrewsbury's bypass at about z 21450 and enters Leicestershire at z 19928 (local 11736): 1.5 km
  of bend over 9 km.
- Shrewsbury and Welshpool (Y Trallwng, Powys) are inside Cymru's bounds, but no detailed squares cover them: about
  2,100 km² south of N 330000 and east of E 290000 is missing, and the A5 with it.
- North and south of where the maps meet, their heights differ in reach (Cymru's go further north): the backdrop
  carries plain land there, never sea.

## How

- **Packs stay separate, each at its own offset.** One world is a list of packs, streamed together by where you are.
- **Drawing is already relative to the camera** (`Renderer::relative`), so 160 km out needs no moving origin for it.
  Anything still kept in 32-bit world positions near the player (hands, shadows) is checked there.
- **Rules by place.** `region()` is read in 22 engine files as the one region being played. It becomes the region you
  are in, changed as you pass the middle of the stretch; each region's own content is moved by its offset once.
- **Roads, rails and buses join over the pack edges**, so traffic and routes carry on across them.
- **Saves:** Leicestershire positions move by the offset once, on loading an old save.
- **Web, native and Switch** follow the same list of packs; the Switch reads them from its card.

## Order

1. Several packs in one world at offsets; Leicestershire in its place, plain ground between.
2. Rules by place; old saves; the crossing removed.
3. Powys and Shropshire's missing squares, with the stretch between and the A5 through it.
4. Whole-map check, frame rate and memory on each platform.

## Clouds

Cloud Lab (github.com/lovisdotio/cloud-lab, MIT) as the starting point: WebGL 2, so its shaders suit the web and the
native ports' OpenGL ES 3.0. It draws one formation on its own canvas, so it needs a repeating sky of cells, the
game's weather, sun and depth, half-size drawing with the frames blended, and clouds you can fly through. Its licence
goes in with any code taken. A setting, off on the Switch unless it holds the frame rate.
