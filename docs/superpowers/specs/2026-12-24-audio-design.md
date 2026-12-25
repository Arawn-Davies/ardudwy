# Sound: effects, ambience and music

Status, 2026-12-25: the effects are built, on the web and natively (stages 1 to 5 below), every one of them made in
code. No recordings are used yet, so there's no `audio/sources.toml`. Music, the radio and voices haven't been started.

## Today

- `src/audio/catalogue.ts` lists the sounds, `render.ts` makes them (32 kHz mono, 117 takes, 23 MB in memory),
  `scene.ts` decides what's sounding and `hear.ts` turns the game's state into what the scene needs. Both games use
  all four.
- The web plays them with `src/ui/sound.ts`, and a worker makes them. The build writes them to `sounds.pcm` for the native
  game (`ports/core/js/sounds.ts`), whose mixer is `ports/core/src/mixer.cpp`; `ports/core/test/run.sh` tests it.
- It took 0.17 to 0.25 ms a frame in the native game on an M-series Mac. The Switch hasn't been measured.

Left out so far, of what's listed under "What makes a sound": ricochets, shouts and police radio, rivers, church bells,
dogs and cattle, buses' doors and air brakes, the train's horn, blocked drivers' horns, the echo of a room, and
captions.

Before this, two sounds existed: a glass smashing and a pub cheering.

## Goals

- You can tell with your eyes shut where you are, what the weather's doing and what you're driving.
- Every sound comes from its place: louder as you near it, to the left if it's on the left, muffled through a wall.
- The web and native games sound the same, from the same code deciding what sounds.
- The Switch keeps its frame rate and stays offline.

Not goals: spoken dialogue for every line, real radio stations, real brand names, the owner recording anything.

## Approaches

| | For | Against |
|---|---|---|
| All made in code | No licences, tiny, endlessly variable | Voices, birds, doors and gunshots sound like toys |
| All recordings | Most realistic | No free set of engines covers revs and load; hundreds of MB |
| **Both (chosen)** | Each used where it's convincing | Two kinds of source to keep level with each other |

Made in code: engines, tyres, wind, rain, sea wash, fire, train rumble. These change continuously with speed or
weather, which is what loops do badly. Recordings: footsteps, impacts, doors, guns, glass, birds, sheep, dogs,
crowds, sirens, thunder, grunts and shouts, instruments.

## How it fits together

1. **`src/audio/scene.ts`** (new, shared). Each step it's given the world's state (you, your car, the traffic near
   you, weather, land cover underfoot, indoors or out) and answers with a list of voices: an id that lasts, a sound,
   position, volume, pitch and how muffled. No Web Audio and no native calls in it, so it's tested as plain code.
2. **`src/audio/engine.ts`** (new, shared). The car has no gears or revs today. This works them out from speed,
   throttle and the kind of car, for the sound only: the handling doesn't change.
3. **Web player**: a Web Audio node per voice, `PannerNode` for place, a low-pass filter for muffling.
4. **Native player**: `ports/sdl/audio.cpp` grown into a small mixer: 48 kHz stereo, looping voices, resampling for
   pitch, equal-power panning, one low-pass filter a voice, ramps so nothing clicks. `port.ts` hands it the voices as
   one number array a frame. miniaudio (public domain or MIT-0) is the fallback if ours falls short; nobody we've
   found documents it on the Switch, so it isn't the first choice.
5. **Music and long ambiences** are streamed from disk, not held in memory.

Limits: 48 voices everywhere (the plan was 32 on the Switch and 64 elsewhere), the quietest dropped first; 32 MB of effects in memory; under 1 ms a
frame on the game's thread; everything together under 150 MB installed.

## What makes a sound

| Group | Sounds |
|---|---|
| Your car | Engine by revs and load (petrol, diesel, bike, van), gear changes, tyres by surface, skids, wind above 40 mph, horn, doors, handbrake, nitrous, crash by how hard and into what, engine fire, wreck |
| Others | Traffic passing (with the pitch falling as it goes by), horns when blocked, buses' doors and air brakes, trains (rail joints, horn, brakes), aircraft, boats |
| You | Footsteps by ground (tarmac, gravel, grass, sand, mud, boards, stairs, shallow water), jump, land, swim, climb, parachute, hurt, heartbeat when nearly out |
| Fighting | Each gun near and far, reload, empty click, ricochet by surface, fists, falls, explosions with the delay of distance |
| The police | Two-tone siren coming towards you, radio chatter without real call signs, shouts |
| The place | Wind by height and trees, rain on ground, roof and car, thunder by distance, sea and surf by the swell, rivers, birds by time, season and habitat, sheep, dogs, cattle, church bells on the hour, town murmur, pub through its walls |
| Rooms | Echo by the size of the room; the street muffled; till, door, footsteps on boards |
| Menus | Move, choose, back, cash, stars gained and lost, a mission-style sting on the Wasted screen |

Land cover, road surface, weather, sea state, time and season are already in the game, so none of this needs new map
data.

## Music

- **Title and map**: a harp and brass arrangement of "Gwŷr Harlech". The tune is out of copyright; a modern
  recording of it isn't, so the arrangement is ours, played by the game's own instruments from a score in the repo.
- **On foot**: mostly none. A short, quiet piece now and then at dawn, on a summit or by the sea, never in a chase.
- **Chases**: a layered piece: a pulse at one star, drums from two, everything from four, falling away as you lose them.
- **Car radio**: on with the engine, changed with a key or the D-pad, muffled from outside the car, remembered in the
  save. Invented stations, their names and presenters' lines in the region's content, Welsh and English: folk and
  harp, choirs and brass, rock, electronic, classical, and one that's mostly weather and sheep prices. Three to five
  tracks each to begin with.
- **Pubs and shops**: the same stations, tinny, from a speaker in the room.

## Where recordings come from

Only CC0, public domain or CC-BY, as the first design says. Not CC-BY-NC, and not the BBC's sound archive, whose
licence is for personal, educational and research use. Freesound is searched with its CC0 filter and the licence on
each sound's own page is what counts. Musical works out of copyright need a recording that's free as well.

`audio/sources.toml` lists each file: where from, who by, licence, checksum. A test refuses any other licence, any
file not listed and any listed file that's missing. The credits screen and `docs/data-sources.md` are written from it.
Downloads are cached and offline builds work from the cache, like the building photographs.

## Settings

Built: the volume, the weather and wildlife's own volume, and sound in the background (off to begin with). Planned:
volumes for everything, effects, ambience, music and voices; the radio's station at the start; sound off when the
window isn't in front (on to begin with); captions for sounds that matter (siren behind you, train coming), in both
languages.

## Order of work

Each stage is finished on the web and native, tests first, before the next.

1. **The player.** Scene, web player, native mixer, volumes in the settings. Proof: the smash and the cheer come from
   their places, and quieten as you walk off.
2. **Your car.** Revs, engines, tyres, wind, crashes, horn, doors.
3. **On foot and fighting.** Footsteps by ground, guns, blows, explosions; the police's siren and shouts.
4. **The place.** Wind, rain, thunder, sea, rivers, birds, animals, bells, rooms.
5. **Others.** Traffic, buses, trains, aircraft, boats.
6. **Music.** Title piece, chase layers, then the radio.
7. **Voices.** Grunts, greetings and shouts; spoken lines only if they come out well.
8. **Measure.** Frame time and memory on each machine, loudness evened out (-16 LUFS), the Switch last.

## What's tested

- The scene: the right voices for a given state, ids that last from frame to frame, the limit kept, nothing left
  sounding after a load, a pause or the Wasted screen.
- The engine: revs never jump except at a gear change, idle at a stand, none when wrecked.
- The mixer: known voices give known samples; no clicks (no step over a set size) when a voice starts, moves or stops.
- Every sound named in the code exists, and every licence is one we accept.
- The web and native games give the same list of voices for the same state.
