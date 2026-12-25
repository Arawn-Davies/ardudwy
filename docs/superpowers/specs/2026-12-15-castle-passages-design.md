# Harlech castle: real passages, arches and stairs

> **Status, 2026-12-25:** Built (#25). The castle as it stands is described in `docs/castle-reference.md`.

## Why

The castle is a 1 m heightfield from the survey: tops only. Nothing in it says where the real openings are, so
passages were guessed from mapped footpaths (some of which run along the wall tops), and they came out as
flat-lintelled slots where no passage exists, while the real gate passage, roofed over, didn't show at all.
The owner wants the castle walkable like the real one: its gate passage and posterns as arches, and a way up
onto the wall-walks without the free camera.

## Sources (docs/castle-reference.md)

- G.T. Clark, *Mediæval Military Architecture in England* vol. 2 (1884), "Harlech Castle": measured
  description (public domain by age). Gate passage 54 ft × 8 ft (16.5 × 2.44 m); curtain 40 ft high, 10–11 ft
  thick; wall-walk 5–6 ft wide; open stair on corbels up the inner face of the east curtain to the south
  curtain's walk; north curtain postern, segmental-arched.
- Pennant's plan (1781) and the 1742 north-west view (Wikimedia Commons, public domain): layout checks.
- Cadw's plan (Crown copyright): used only as written facts (positions scaled from it), nothing copied.
- No source gives arch heights: they're estimates, marked so in the plan.

## Design

- **The castle as authored openings over the survey.** A plan (src/world/castlePlan.ts) lists, in the game's
  coordinates (x east, z south; the inner ward's centre about (0, 3)), each opening: its centre line, width,
  sill, springing and crown, and its source. Loading the castle, the grid is resampled to 0.5 m (arches and
  stairs need finer steps than 1 m), and every cell under an opening gets its masonry raised to the arch over
  it (a half-ellipse from springing to crown across the width). The mapped-footpath guess goes.
- **Stairs.** The plan lists open stairs as flights: a start, a direction, a width, and the height they climb
  to (the wall-walk's, read from the survey where they arrive). Each flight adds blocks to the castle's grid
  in risers no higher than a step (0.5 m: walked up, not jumped), drawn as masonry like the rest.
- **One model, already in place.** Every cell is a block from its bottom (the ground, or the arch over an
  opening) to its top; collision (obstacles.ts) and drawing (structures.ts) both read it, so arches are walked
  under, stairs are walked up and walls stop you, in the web game and the ports alike.
- **First features:** the gate passage (arched, through the gatehouse, ward to the outer portal); the north
  curtain's postern; the east curtain's open stair up to the wall-walk (Clark). Galleries round the towers,
  the towers' own stairs and rooms, the middle ward and the Way from the Sea come after, from the same plan.

## Checks

- Tests: an opening raises the masonry to an arch (crown in the middle, springing at the sides); a flight's
  risers are each a step or less; the gate passage is walked through from the ward to the bridge; the stair is
  walked up from the ward to the wall-walk and along it.
- The castle sweep (ports/core/js/castleSweep.test.ts) over the rebaked castle: never in masonry.
- Shots of the gate passage, the postern and the stair, web and native.
