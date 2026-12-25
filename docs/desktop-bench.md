# Desktop bench results

**These tables are from 2026-12-14** and haven't been measured again. Since then the native game has gained the web
game's surfaces, scanned buildings, rooms, the joined county maps and the new player's body, so today's numbers will
differ. As a rough guide, on 2026-12-25 it held 60 fps with vsync at 1280 × 720 in Harlech and in Welshpool, drawing 2.0
to 2.3 million triangles (Apple M1 Pro, ANGLE). Run `Annwn --bench` for a proper answer.

Phase 1 of the desktop ports (`docs/superpowers/specs/2026-12-14-native-desktop-ports-design.md`): how
fast the native game of the time ran on a Mac, through desktop OpenGL and through ANGLE on Metal, beside the web
game in Chrome, at the ten reference views (`ports/views.json`).

## macOS: Apple M1 Pro, 2026-12-14

1920×1080 (the web game's render cap). Native: `Annwn --bench`, 5 s to settle then 10 s timed per view,
without vsync; "5th pct" is the frame rate the slowest 5% of frames fall below.

| View | OpenGL 4.1 mean fps | OpenGL 4.1 5th pct | ANGLE (Metal) mean fps | ANGLE 5th pct |
|---|---|---|---|---|
| castle | 60 | 49 | 69 | 59 |
| penyrhwylfa | 80 | 58 | 87 | 59 |
| reservoir | 71 | 55 | 82 | 68 |
| harlech-station | 71 | 56 | 82 | 67 |
| beach | 97 | 66 | 105 | 82 |
| llanbedr-airfield | 76 | 56 | 84 | 70 |
| porthmadog | 79 | 59 | 88 | 72 |
| sheep-field | 75 | 56 | 86 | 70 |
| street-at-night | 64 | 52 | 73 | 60 |
| a496-rain | 61 | 51 | 74 | 60 |

The web game in Chrome at the same views, frames counted for 10 s. These are **held to 60 by the display**
(the browser draws at most once a refresh), so they can't be set beside the uncapped native numbers above:
a 60 here means "at least 60", and below 60 it's what the browser managed.

| View | Web game in Chrome fps (capped at 60) |
|---|---|
| castle | 30.4 |
| penyrhwylfa | 44.2 |
| reservoir | 31.0 |
| harlech-station | 31.3 |
| beach | 60.0 |
| llanbedr-airfield | 54.0 |
| porthmadog | 37.4 |
| sheep-field | 47.4 |
| street-at-night | 27.2 |
| a496-rain | 31.4 |

**What this compared, and what it didn't.** The native game then drew the Switch's picture (about 1.3M
triangles, vertex colours, no textures or shadows); the web game drew its full one (6 to 7M triangles,
photo textures, shadows). So these say how the native renderer stood before the web's look came across, not how the two
compare now. Native frame times were mostly the rules and the town (people, traffic) on the CPU, not drawing.

## Decision: ANGLE on Metal for the Mac

The rule (phase 1's plan): desktop OpenGL 4.1 if it holds 60 fps at every view, else ANGLE. OpenGL 4.1
doesn't: the castle averages 59.6 fps and its slowest frames drop to 49. ANGLE on Metal is faster at every
view (about 10 to 20% on the mean, more on the slowest frames); its slowest 5% of frames stay at 58.7
fps or better (the castle), against OpenGL's 49. Apple's OpenGL is a deprecated layer over Metal; ANGLE talks to Metal directly.

Phase 2 shipped it, prebuilt: `ports/desktop/angle.sh` takes Mozilla's ANGLE out of a pinned Firefox release
(checked against Mozilla's SHA-256), and `native.sh` bundles it into the app. Building ANGLE in CI took
about an hour a time, so it isn't built. The Mac app is the OpenGL ES flavour through ANGLE whenever that's been fetched,
and OpenGL 4.1 without it. The ANGLE measured above was an installed Firefox's own, for that measurement only.

## Stutter: the script's collector (2026-12-15)

Steady 60 fps with a stop every minute or so: QuickJS's full collector, walking the whole script heap (565 MB,
2.2 million objects) in one frame, 160-300 ms. It runs when the heap grows half again past its last size. The
movers' walk (`moversFrame`, `src/shared/port.ts`) was a closure calling itself; in QuickJS that's a cycle, and it
held each frame's maps and matrices past the call, 172 objects (60 KB) a frame, that only the collector frees. As
a loop it leaves none, and the bench's 260-310 ms stops are gone. What's left over 100 ms is the first second at a
new view, as the town fills with people and traffic.

To look for more: `ARDUDWY_HITCHES=1` logs every frame over 10 ms with where its time went, and
`ARDUDWY_HIDDEN=1` keeps the bench's window hidden (a `--shot` run's always is). Any closure in per-frame script
code must not refer to itself, or to anything that holds it.

## Stutter: whole-map jobs (2026-12-24)

Stops "in places" while driving came from work done for the whole map at once as squares of it came and went, and as
buses set off: the traffic's roads, the walkers' paths, the lamps, and a train's carriage built again for every train.
They're now done a little a frame, and trains share one carriage.

A change of clothes is still a stop: cutting an outfit from the body takes QuickJS a quarter to three quarters of a
second.

## Windows

Not measured: there's no packaged Windows build yet.
