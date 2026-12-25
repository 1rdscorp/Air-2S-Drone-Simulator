# Changelog

## 1.2.0 — 2026-12-25

- **The training missions are no longer part of the simulator.** The list (key 0), the
  goals in the world and the scores are gone, and so is the sentence about them in the
  film "How to fly". An old link with `?mission=` opens the simulator as usual. Flights
  you flew in a mission stay in your flight log and can still be watched.
- Everything else flies and looks as before.

## 1.1.0 — 2026-12-20

- **Free flight**, a new setting (Settings → Flight) that a new pilot begins with: the
  battery stays full, the controller's signal is never lost and the obstacle sensors are
  off. Switched off, the aircraft has its real rules as in 1.0. A browser that already
  has settings from 1.0 gets free flight too, until it is switched off there.

## 1.0.0 — 2026-12-20

The first release: everything planned for the Air 2S is built.

### What is in it

- **The aircraft:** a DJI Air 2S flown as the real one is — Cine, Normal and Sport mode,
  automatic take-off and landing, a battery that runs down, return to home, obstacle
  sensing (brake, bypass, off), a height limit, a controller signal that fades and is
  blocked, and what the aircraft does without one.
- **Controllers:** keyboard, gamepad, flight stick or HOTAS, and the DJI RC-N1 by USB
  cable.
- **Six places:** test field, hills, mountains, ocean, beach, city. All but the test
  field are different for every seed. Things can be landed on and flown under.
- **Time and weather:** any hour from sunrise to a night with stars, a moon and lamps;
  clear, hazy, overcast, windy, fog; wind that pushes the aircraft about.
- **Camera:** three views, a gimbal, zoom, exposure compensation, grid lines, photos and
  video.
- **Automatic flights:** pull away, rocket, circle, helix, orbit, cruise control.
- **Six training missions** with a score and stars.
- **Map, flight log and replay.**
- **Sound:** motors, air, the surroundings of each place, tones and spoken messages.
- **Welcome screen, the film "How to fly", a tutorial, a settings screen**, and an app
  that can be installed and flies without a network.
- **Four graphics qualities**, with glow and colour grading on the higher ones, and
  dynamic resolution.

### New in this release (Step 35)

- Places are fetched when they are first flown in: a visit begins with about 14 % less
  code.
- The Beach costs the processor about half as much per step as before.
- A place that cannot be fetched says so, and the test field is flown instead.
- A user guide (`docs/USER_GUIDE.md`), linked from the welcome screen.
- A performance report for every place (`docs/PERFORMANCE.md`).

### Known limits

- Never measured on a real graphics card by the people who built it: the frame rate is
  for the owner's machine to tell.
- Flight feel is chosen, not measured on a real Air 2S, wherever DJI publishes no number.
- The flight stick setup was never tried with the owner's own stick (Step 09a).
- No touch controls: it needs a keyboard.
- The DJI Smart Controller is not supported, by decision.

### Next

Steps 36 to 39: an FPV drone, an airplane and a helicopter in the same places.
