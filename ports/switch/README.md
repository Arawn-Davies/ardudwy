# The Switch port (homebrew)

A native build for a Switch running homebrew (the Homebrew Menu). It's the same game as the
browser version: the same world data, and the same rules run in QuickJS. See `ports/README.md`.

## Build

```sh
ports/switch/build.sh   # ports/switch/out/ardudwy.nro
```

This builds in Docker with devkitPro's toolchain (libnx, SDL2, Mesa).

## Put it on the SD card

```
sd:/switch/ardudwy/ardudwy.nro    ports/switch/out/ardudwy.nro
sd:/switch/ardudwy/world/         a copy of public/world/ (about 160 MB)
```

The game's rules are inside the `.nro`; the world data is read from the card. To send a new `.nro`
without taking the card out, start the Homebrew Menu's netloader (Y) and run
`nxlink -a <switch-ip> ports/switch/out/ardudwy.nro`. `nxlink` comes with devkitPro, or run it from
the build image.

Launch it from the Homebrew Menu through a game, not the Album: hold R while starting any game. The
Album runs homebrew with only a few hundred MB of memory.

## Controls

| | |
|---|---|
| Left stick | walk |
| Right stick | look |
| B or L3 (held) | run |
| A | jump |
| + | quit to the Homebrew Menu |

Joy-Cons attached, or a Pro Controller.

## Status

- **Milestone 1** works on a console: walking the real terrain of the whole map, with roads, water and
  the sea.
- **Milestone 2:**
  - the web game's own buildings (pitched roofs, windows, doors), trees and bushes
  - the clock, the weather and the light, with lit windows at night
  - the HUD (place, date, time, weather; English or Welsh)
  - the splash screen
- **Background building:** squares are built in the background, so walking doesn't stutter.
