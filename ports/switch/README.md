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

## Debugging on the Switch

**The log.** Everything the game prints goes to `sdmc:/switch/ardudwy/ardudwy.log`. Its first line gives the memory the game got and how it was launched. Applet mode (from the album) gives far too little memory, so launch it as a title: from a forwarder, or by holding R over a game.

**A live debugger.** Atmosphère has a GDB stub built in, and `debug.sh` runs devkitPro's GDB against it in Docker, so nothing is installed on your computer.

1. On the SD card, in `atmosphere/config/system_settings.ini` (create it if it isn't there), add:
   ```ini
   [atmosphere]
   enable_htc = u8!0x0
   enable_standalone_gdbstub = u8!0x1
   ```
   Reboot. The stub listens on port 22225 whenever the Switch is on Wi-Fi.
2. Build with `ports/switch/build.sh` and put that build's `.nro` on the card. The script keeps the matching symbols in `ports/switch/out/ardudwy.elf`. They must come from the same build.
3. Run `ports/switch/debug.sh <switch-ip>` (the IP is in System Settings → Internet), then start the game on the Switch.
4. GDB attaches as the game starts, loads its symbols at the address it was loaded at, and lets it run. A crash, or a C++ error being thrown, stops it:
   - `bt` shows the call stack
   - `frame N` and `info locals` show the variables
   - `continue` carries on

**Where the time goes.** `ports/switch/sample.sh <switch-ip> [N]` attaches to the running game N times, takes each thread's stack and detaches straight away: a rough profile with the game left running.

If the attach or the symbols step can't make sense of what the stub replied, it prints that reply and says what to type. To do it by hand: `attach <id>`, then `ardudwy-symbols`. Turn the stub off again with `enable_standalone_gdbstub = u8!0x0`.
