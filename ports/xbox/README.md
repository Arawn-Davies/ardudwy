# The Xbox port (Developer Mode): the plan

Not built yet. The browser version already runs in Edge on the Xbox. A native build would use the
console's memory and GPU directly, without the browser's limits (the Edge crashes and freezes when
new areas load).

## How it would be built

- **App type:** a UWP app, which is what Developer Mode runs. It's sideloaded from Visual Studio or
  the Device Portal.
- **Shell:** SDL2's WinRT/UWP backend: the same `ports/sdl/main.cpp`, with a UWP entry point.
- **Graphics:** OpenGL ES 3.0 through ANGLE (ES on Direct3D 11): the same `ports/core/` renderer and
  shaders, unchanged.
- **Rules:** the same logic bundle (`ports/build/logic.js`) in QuickJS. QuickJS-ng builds with MSVC.
- **World data:** a baked world (`ports/build/world/`) packaged with the app, or read from a USB drive. All of Gogledd
  Cymru is 34 GB, so a smaller region or the drive.
- **Build machine:** a Windows PC with Visual Studio. UWP doesn't build in Docker; it'll be the one
  port built outside it.

So the Xbox port is packaging and an entry point, and no new game code: everything in `ports/core/`
and `src/` carries over.
