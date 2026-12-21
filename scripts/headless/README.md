# Headless checks in the real game

`page.mjs` opens the game in headless Chrome over the DevTools protocol, runs a script in the page and,
optionally, saves a screenshot:

```sh
npx vite --port 5174 &
node scripts/headless/page.mjs "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" /tmp/chrome-profile \
  "http://localhost:5174/?e=258110&n=331455&h=30" scripts/headless/drive-bridges.js [shot.jpg]
```

**`drive-bridges.js`** drives a car across every road bridge you can drive. The approach and the way off follow
the roads that join each bridge. It reports, per bridge:
- whether the car crossed;
- how far below the deck it ever was (`worst`: below −0.5 m means it fell through);
- where it stopped.

`&only=<id>,<id>` drives just those bridges, and `&trace=1` adds the car's height and the floor's height every 50 ms.
A batch of about 12 bridges per page is the reliable size: one very long run can lose the page.

**`clutter-relayer.js`** counts the clutter placed (bins, benches and the like) at Harlech, then after a sector
comes 9 km east, then back. A sector change places it all again; `ok` is false if most of it went (each piece once
found itself inside its own previous copy and was left out: 3,810 placed, then 43).

**`travel.js`** flies between regions. It hands over what an arriving flight carries, opens the game in a frame and
checks you arrive in the air on approach with it, then flies you past the east edge and checks you're sent on to
Leicestershire carrying it. Run it from a page of the game's own origin that isn't the game (a world file, for
instance `.../regions/gogledd-cymru/places.json`) with a fresh profile: the game in the page itself would take what's
handed over first.
