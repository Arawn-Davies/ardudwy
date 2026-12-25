# The Switch port (homebrew)

A native build for a Switch running homebrew (the Homebrew Menu). It's the same game as the browser
version, its rules run in QuickJS. See `ports/README.md`.

**State, 2026-12-25:** it builds in CI, but nothing since the counties, the new buildings and the new player's body went
in has been tried on a console. Memory, frame rate and the time it takes to bend the new body on its CPU are unknown. It
plays Gogledd Cymru alone, not the joined map. It stays offline: no network features.

## Build

```sh
ports/switch/build.sh   # ports/switch/out/ardudwy.nro (and ardudwy.elf, its symbols)
```

This builds in Docker with devkitPro's toolchain (libnx, SDL2, Mesa). It bakes the world first if it
has changed (`ports/bake.sh`), renders the sound effects, and repacks the `.nro` every time. CI builds
the `.nro` on every pull request too (the "Switch port (.nro)" job, artifact `annwn-nro`), without
the world.

## Put it on the SD card

```
sd:/switch/ardudwy/ardudwy.nro    ports/switch/out/ardudwy.nro
sd:/switch/ardudwy/world/         ports/build/world-switch/, the Switch's baked world (the ground beyond the towns at half the detail)
```

To carry the world over, pack it as one file and unpack it on the card's side:
`COPYFILE_DISABLE=1 tar -czf ardudwy-world.tar.gz -C ports/build world-switch` (unpacked, rename `world-switch` to `world`) (one file also keeps macOS's
`._` files off a network share). The game's rules, font, logo and sounds are inside the `.nro`; the
world is read from the card. The game keeps its save, settings and God Mode in
`sd:/switch/ardudwy/save/`, and its log in `sd:/switch/ardudwy/ardudwy.log`.

To send a new `.nro` without taking the card out, start the Homebrew Menu's netloader (Y) and run
`nxlink -a <switch-ip> ports/switch/out/ardudwy.nro`. `nxlink` comes with devkitPro, or run it from
the build image.

Launch it from the Homebrew Menu through a game, not the Album: hold R while starting any game. The
Album runs homebrew with only a few hundred MB of memory.

## Controls

The same list is in the game, under Controls in the pause menu. Joy-Cons attached, or a Pro
Controller.

| | |
|---|---|
| Left stick | move |
| Right stick | look |
| L-stick click (hold) | run |
| A | jump |
| B | talk; in a conversation, D-pad and A choose; at the bar, order |
| Y | use: a door, your car, a bike, an aircraft, a train, the reservoir gate; buy from a dealer; take a car from the traffic |
| ZR (on foot) | punch or shoot |
| ZL (on foot, a gun in hand) | aim down the sights |
| L (hold) | the weapon wheel (time slows): right stick points, D-pad changes the weapon |
| D-pad left / right | the previous or next weapon |
| R | choose what to take |
| X | take it, on foot or driving (on foot with a gun in hand: reload, unless R has just chosen) |
| X / R (flying) | landing gear up or down / a jump jet's hover or jet mode |
| ZR / ZL (driving) | accelerate / brake and reverse |
| Left stick (driving) | steer; A: handbrake |
| ZR / ZL (flying) | throttle up / down |
| Left stick (flying) | back lifts the nose; left and right roll |
| Y (flying) | climb out, or bail out if it's moving, in the air or on the ground; under a parachute, cut it away |
| A (falling after bailing out) | open the parachute (it opens itself in the end) |
| Y (moving, in a car or on a bike) | jump out: you're thrown clear |
| R-stick click | bring your car to the nearest road (in it: out you get; on a bike: off it first); a written-off car: the garage's offer |
| D-pad up | the large map: left stick moves it, D-pad left / right zoom, A back to you, X go there, B close |
| D-pad down | the timetable for the nearest station or bus stop |
| Jetpack | on and off in God Mode; hold A to rise, left stick to steer |
| − | fly freely; again, walk from right there |
| A / B (flying freely) | up / down; L-stick click: fast |
| + | the pause menu (Options, God Mode, Command console…, Controls, About, Quit) |

The command console (pause menu → Command console…) types on the Switch's own keyboard; the commands
are the web game's (see `docs/controls.md`).

## Debugging on the Switch

**The log.** Everything the game prints goes to `sdmc:/switch/ardudwy/ardudwy.log`. Its first line gives the memory the game got and how it was launched. Applet mode (from the album) gives far too little memory, so launch it as a title: from a forwarder, or by holding R over a game.

**Frame times.** The stats box top left shows frames a second, triangles, draw calls, and the CPU time of each part of the frame: the script's step, the town, the rest of the script, the world's draw calls, the movers and the HUD (the GPU's share is the frame time beyond them). The same line is written to the log every five seconds, and the log also breaks the town's step into people, traffic, combat, trains, the airfield, the rest and the instance upload.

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
