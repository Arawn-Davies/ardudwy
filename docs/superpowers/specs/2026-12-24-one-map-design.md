# One map: Cymru to Leicestershire

The owner, 2026-12-24: Leicestershire is placed east of Cymru and Shrewsbury, "one whole big map". No crossing, no
fade, no second world. The flight over the clouds between counties (d7a7921) is a stopgap until this is in.

## Where things are

Both maps are already in British National Grid metres; only their origins differ.

| | origin (E, N) | bounds E | bounds N |
| --- | --- | --- | --- |
| Gogledd Cymru | 258100, 331250 | 215000 to 350000 | 293000 to 396000 |
| Leicestershire | 460000, 310000 | 430000 to 490000 | 282000 to 338000 |

- In Cymru's metres, Leicestershire sits at x +201900, z +21250.
- Shrewsbury and Welshpool (Y Trallwng, Powys) are inside Cymru's bounds, but no detailed squares cover them: about
  2,100 km² south of N 330000 and east of E 290000 is missing.
- Between the maps, E 350000 to 430000 by N 282000 to 338000 is about 4,480 km²: east Shropshire, Staffordshire,
  Wolverhampton, Walsall and north Birmingham.

## How

- **Packs stay separate, each at its own offset.** One world is a list of packs (Cymru, the middle, Leicestershire),
  streamed together by where you are. Neither county is baked again just to be joined.
- **A moving origin.** At 230 km out, 32-bit positions step by 1.6 cm: shadows and hands shake. Drawing and physics
  are kept relative to an origin near the player; saves and data keep true positions.
- **Rules by place, not by world.** `region()` is read in 22 engine files as the one region being played. Signs,
  speech, house styles, police and buses must ask which region a point is in.
- **Roads, rails and buses join over the pack edges**, so traffic and routes carry on across them.
- **Saves:** Leicestershire positions move by the offset once, on loading an old save.
- **Web, native and Switch** follow the same list of packs; the Switch reads them from its card.

## Order

1. Several packs in one world at offsets, with the moving origin; Leicestershire in its place, bare ground between.
2. Rules by place; old saves; the crossing removed.
3. Powys and Shropshire's missing squares.
4. The middle.
5. Whole-map check, frame rate and memory on each platform.

## Clouds

Cloud Lab (github.com/lovisdotio/cloud-lab, MIT) as the starting point: WebGL 2, so its shaders suit the web and the
native ports' OpenGL ES 3.0. It draws one formation on its own canvas, so it needs a repeating sky of cells, the
game's weather, sun and depth, half-size drawing with the frames blended, and clouds you can fly through. Its licence
goes in with any code taken. A setting, off on the Switch unless it holds the frame rate.
