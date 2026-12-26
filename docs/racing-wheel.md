# Logitech G923 support plan

Target the macOS desktop build first. Hardware validation is pending. Record the wheel variant, OS version and connection mode on the first test. Check which axes and buttons the OS actually exposes before promising compatibility.

## First connection

1. Add a device inspector in Controls. In `ports/sdl/main.cpp`, enumerate raw SDL2 joysticks alongside the current game controller. Show device name, GUID, live axis bars and held buttons. Deduplicate by instance ID and leave a separate gamepad available for menus.
2. Record centre, left lock and right lock. Then press and release accelerator, brake and clutch separately. Infer inversion and rest endpoints. Reject zero travel, flag combined pedals and offer automatic shifting if the clutch is missing. [SDL2 axis order is device dependent](https://wiki.libsdl.org/SDL2/SDL_JoystickGetAxis).
3. Learn held positions for gears 1–6 and reverse, then neutral with the stick released. Bind paddles separately as shift events. Save calibration per GUID and allow rebinding. Capture a short trace of these steps for automated replay.

## Driving

- Normalise steering to −1…1 with separate left and right ranges and a small adjustable centre dead zone. Normalise pedals independently to 0…1. Keep wheel input out of the map, character preview and on-foot controls.
- Extend the shared CarInput in `src/player/car.ts` with separate service brake, clutch and gear state. Preserve signed throttle for existing controls. A held brake must stop and hold the car without engaging reverse. Start with automatic, then add sequential paddles and a six-speed manual with clutch bite, neutral, engine braking and reverse lockout while moving forward.
- On disconnect or focus loss, clear drive torque and pending shifts immediately. Require released pedals before rearming. Test reconnecting with a gear selected and a second controller active.
- On web, offer the same calibration only when the browser exposes the necessary inputs. Keep keyboard and standard controller fallback. Evaluate force feedback separately after confirming device support, with a low output limit and immediate shutoff on pause or disconnect.
