# Air 2S Drone Simulator

A 3D drone flight simulator that runs in Chrome and is flown with the keyboard, a
standard gamepad, a flight stick or a DJI RC-N1 by USB cable.

The DJI Smart Controller over Bluetooth, which the plan began with, was dropped by the
owner on 2026-12-12: Steps 21 to 25 and the rest of Step 04 are skipped. Do not build
anything for it, and do not propose it again.

The full plan, decisions and numbered steps are in `docs/PLAN.md`. Read it before any
work. Reusable prompts are in `docs/PROMPTS.md`.

## Status

Version 1.1.0 (1.0.0 was Step 35, 2026-12-20; 1.1.0 added free flight the same day): every step up to 35 is done but 09a, which waits
for the owner's flight stick. Steps 36 to 39 (more aircraft) come after. Progress is the
checklist in `docs/PLAN.md` section 6. Decisions taken along the way are in its decision
log (section 9).

## Layout

- `sim/` — web simulator: TypeScript (strict), Three.js, Vite.
  - `sim/src/` — app code; unit tests sit next to the code as `*.test.ts`.
  - `sim/src/world/` — the places to fly: the `Environment` interface, the world manager,
    the list of places (`catalogue.ts`) and one file per place.
  - `sim/src/world/terrain/` — the terrain engine: generated land, drawn as tiles that get
    finer towards the viewer and are built in background workers.
  - `sim/src/world/water/` — the water: waves as plain numbers, and the surface that
    draws them.
  - `sim/src/sky/` — the time of day and the weather: where the sun and the moon stand,
    the light of a moment as plain numbers, the sky that is drawn, automatic exposure,
    the wind and the five kinds of weather.
  - `sim/src/core/` — the loop, the stage (lights, shadows), lamps, the test hook, the
    graphics qualities, post-processing and dynamic resolution.
  - `sim/src/missions/` — the training missions: goals and how they are reached, the
    six missions, the score, the markers drawn in the world.
  - `sim/src/map/` — the map: what it shows and its picture of the land, as plain numbers.
  - `sim/src/tutorial/` — the tutorial: its steps and words, as plain numbers.
  - `sim/src/howto/` — the film "How to fly": its chapters and words, and its clock, as
    plain numbers. `sim/public/howto/` holds the nine sound files of its voice.
  - `sim/src/offline/` — the installed app: the list of files to keep, and the part that
    asks the browser to keep them. `sim/offline/sw.js` is the service worker itself.
  - `sim/src/log/` — the flight log: writing a flight down, the log kept in the browser,
    flight files, and the replay.
  - `sim/e2e/` — Playwright browser tests; `*-snapshots/` folders hold reference pictures.
- `rc-probe/` — small Android app for the controller check of Step 04 (Kotlin). Two
  builds: `plain` (no DJI software) and `dji` (DJI Mobile SDK 4.18). A throw-away test
  tool for the Smart Controller; no longer used, kept until the owner says to remove it.
  There will be no `rc-bridge/` app.
- `docs/` — plan, prompts, protocol, setup guides, the user guide (`USER_GUIDE.md`) and
  the performance report (`PERFORMANCE.md`). `CHANGELOG.md` is at the top.
- `.github/workflows/` — `ci.yml` (every push; the browser tests run in six parts side by
  side, one test at a time in each, because drawing in software is slow), `rc-probe.yml` (pushes that touch
  `rc-probe/`, and by hand) and `deploy.yml` (GitHub Pages, from `main`).
  The published site is https://1rdscorp.github.io/Air-2S-Drone-Simulator/ and shows what
  is merged into `main`. `deploy.yml` runs on the push and again after GitHub's own
  "pages build and deployment" job, which would otherwise replace the simulator with the
  README. If the site shows text instead of the simulator, start `deploy.yml` by hand.

## Commands

Run all of these inside `sim/` (Node 22, `npm ci` first).

| Command             | What it does                                                             |
| ------------------- | ------------------------------------------------------------------------ |
| `npm run dev`       | Dev server with live reload at http://localhost:5173                     |
| `npm run lint`      | ESLint and Prettier check (`npm run format` fixes formatting)            |
| `npm run typecheck` | TypeScript, no output files                                              |
| `npm test`          | Unit tests (Vitest); `npm run test:watch` while working                  |
| `npm run e2e`       | Builds, then runs the Playwright smoke test against the production build |
| `npm run build`     | Production build into `sim/dist/`                                        |
| `npm run check`     | Lint, type-check, unit tests, build and smoke test in one go             |

The Android app in `rc-probe/` has its own commands. Run them inside `rc-probe/`; they
need a JDK (17 or newer) and the Android SDK (`ANDROID_HOME`, platform 35).

| Command                                 | What it does                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| `./gradlew testPlainDebugUnitTest`      | Unit tests, and a start of the app's screen on a simulated Android 7.1                  |
| `./gradlew lintPlainDebug lintDjiDebug` | Android lint for both builds                                                            |
| `./gradlew assemblePlainDebug`          | The small app, `app/build/outputs/apk/plain/debug/`                                     |
| `./gradlew assembleDjiDebug`            | The app with the DJI SDK; the key comes from `DJI_APP_KEY` or `rc-probe/dji.properties` |

Notes for headless and cloud sessions:

- A cloud session has no Android SDK. Download Google's command-line tools into a folder,
  set `ANDROID_HOME` to it and install `platforms;android-35`, `build-tools;35.0.0` and
  `platform-tools` with `sdkmanager`. No Android device or emulator can run there, so the
  app itself is only ever tried by the owner on the real controller.

- `@playwright/test` is pinned to the version whose Chromium is preinstalled in Claude
  cloud sessions. If the versions drift apart, set `PW_CHROMIUM_PATH` to the installed
  browser instead of downloading another one.
- Headless Chromium draws WebGL in software (`--enable-unsafe-swiftshader`). Pictures are
  correct but slow, so never judge frame rate there.
- For screenshots of work in progress, start `npm run dev` and drive it with Playwright.

## Debug tools

- Address settings: `?debug=1` (overlay), `?paused=1`, `?speed=0.5` (0.05 to 8),
  `?stickmode=1|2|3`, `?expo=0..1`, `?sticks=0` (hide the stick monitor),
  `?camera=chase|fpv|free`, `?gimbalup=1` (camera may tilt up to +24°), `?sound=0`
  (start muted), `?volume=0..1`, `?voice=0` (no spoken messages), `?ambience=0..1` (how
  loud the surroundings are; 0 is none), `?env=test|hills|mountains|ocean|beach|city` (the place to
  start in), `?seed=` (a whole
  number; generated land is different for every seed), `?time=0..24` (the hour),
  `?date=12-21` (month-day), `?lat=-60..60`, `?timespeed=` (seconds of the day for every
  second of flight; 0 stands still), `?autoexposure=0` (the picture is not made brighter
  or darker by what is in view), `?weather=clear|hazy|overcast|windy|fog`, `?wind=0..40`
  (m/s at 10 m, in place of the weather's own), `?winddir=0..360` (the bearing it comes
  from), `?gusts=0..1`, `?quality=low|medium|high|ultra` (that graphics quality, whatever
  is chosen in the panel), `?dynres=1|0` (dynamic resolution on or off), `?drain=0..60`
  (how many times faster than the real one the battery runs down; 0 never),
  `?battery=0..100` (the charge a flight starts with), `?rthalt=20..500` (the height a
  return to home climbs to, in metres), `?avoid=off|brake|bypass` (what the obstacle
  sensors do, whatever was chosen with the O key), `?zoom=1..8` (the drone camera's
  zoom; the nearest step), `?ev=-3..3` (its exposure compensation), `?grid=off|thirds|diagonals`
  (its grid lines), `?clean=1` (nothing on top of the picture), `?maxheight=20..500`
  (the height limit in metres above home, whatever was chosen with the Q key),
  `?maxdist=15..8000` (a distance limit; none without it), `?range=50..20000` (how far
  the controller's signal reaches in the open, in metres; `off`: it never fades and
  nothing blocks it), `?signallost=return|hover|land`
  (what the aircraft does after 6 s without a signal),
  `?mission=first|gates|pier|wind|lighthouse|night` (starts with that training mission,
  in its place, whatever `?env=` says), `?map=small|large|off` (the map, whatever was
  chosen with the Tab key), `?tutorial=1|0` (the tutorial starts, or stays away, whatever
  this browser has seen), `?hints=1|0` (the labels in the corner that name the keys),
  `?welcome=1|0` (the welcome screen at the start, or straight to the landing pad),
  `?free=1|0` (free flight, whatever is chosen in the settings).
- Keys: `` ` `` or F2 overlay, I stick monitor, V next camera view, M sound, `,` spoken messages, J flight stick
  setup, E list of places, L time of day and weather, G graphics settings, N DJI controller by cable, O obstacle sensing (brake, bypass, off), Q height limit (120, 250, 500 m), `[` and `]` zoom, `;` and `'` exposure compensation, Y grid lines, U clean view, 4 to 9 automatic flights (pull away, rocket, circle, helix, orbit, cruise control), 0 training missions, Tab the map (small, large, none), `/` the flight log, Esc settings, P pause, `.` one step while paused,
  `-` and `=` speed, Backspace puts the aircraft back at the start.
- `window.__sim` (see `sim/src/core/testHook.ts`): `tick`, `time`, `paused`, `timeScale`,
  `pause()`, `resume()`, `step(n)`, `reset({ height?, x?, z? })`, `setControls({...} | null)`,
  `setCamera(mode)`, `getCamera()`, `getCameraFeatures()` (zoom, exposure compensation, grid, clean view, the view's field of view, the exposure the picture was drawn with, whether a video is recorded, and the latest photo and video saved), `setCameraFeatures({ zoom?, ev?, grid?, cleanView? })` (draws a frame), `takePhoto()` (resolves with the saved file's name and size), `startRecording()`, `stopRecording()` (resolves with the saved file), `getState()`, `setBattery(percent)`, `getAvoidance()` (the obstacle sensors: the setting, whether they work right now, metres to what is ahead, behind, above and below or null, what they make the aircraft do, how urgently it beeps), `setAvoidance('off' | 'brake' | 'bypass')` (not saved), `getSignal()` (the controller's signal: decibels to spare, level, bars, metres of something solid in the line, the range, whether the aircraft hears the controller, seconds without and seconds until it acts, what it does then; and the limits: `maxHeight`, `maxDistance`, whether it is held back by them), `setMaxHeight(metres)` (not saved), `startAuto('pullAway' | 'rocket' | 'circle' | 'helix' | 'orbit' | 'cruise')` (asks for an automatic flight as keys 4 to 9 do; it begins with the next step), `getAuto()` (the automatic flight: `mode`, `stage`, `progress`, how the last one ended (`end`), `refusals` and `refusal`, the `subject`, where it began, the distance from the subject, an orbit's `radius`, `height` and `speed`, `turnedDeg`, and `mark`: where the subject's ring is in the picture), `getMission()` (the training mission: `id`, `status` (`none`, `ready`, `running`, `complete`, `failed`), the `goal` that is next and all `goals` with where they are, `seconds`, `held`, `failure`, `missedLandings`, `result`, `resultShown`, `best`, `markers` (`count`, `visible`), `pointer` and `menuOpen`), `startMission(id | null)` (loads the mission's place and starts it, null is free flight; resolves with whether a mission is flown), `getMap()` (the map: `mode`, `size` in pixels, `halfSpan` in metres, where `aircraft`, `home` and `goal` are drawn, `trackPoints`, whether its picture of the land is still being made (`painting`) and which square it covers (`image`)), `setMap(mode)` (not saved), `getFlightLog()` (whether a flight is being written down, its `seconds` and `points`, and the `flights` kept, newest first), `saveFlight(id, 'json' | 'csv')`, `openFlight(text)` (a flight file's text into the log), `startReplay(id)` (resolves with whether it plays), `stopReplay()`, `getReplay()` (`active`, `id`, `playing`, `speed`, `time`, `duration`, and the `pose` shown), `setReplay({ time?, playing?, speed? })` (draws a frame), `getStats()`, `getInput()`, `getAudio()` (what the engine aims for, the surroundings' `windGain`, `waterGain`, `humGain`, `ambientCalls` and `lastAmbient`, and `voice`: whether the browser can speak, whether it is switched on, the latest words said),
  `getJoystick()`, `getDjiRc()` (the cable link to a DJI controller: state, answers per
  second, latest sticks), `getWorld()` (place, loading status, the renderer's counts of
  geometries and textures, and `stats`: what the place reports about itself, such as
  `settled` and `tiles` for generated land), `getWater(points)` (the height of the water at
  some spots, as the simulation works it out and as the graphics card draws it),
  `setEnvironment(id)` (loads a place; resolves when it is ready), `getSky()` (hour,
  clock, date, where the sun stands, strength of the light, exposure; what casts the
  shadows (`lightFrom`: sun, moon or none), the moon's phase and place, `stars`, `lamps`,
  and for automatic exposure `metered` and `exposureUsed`), `setTime(hour or
'sunrise' | 'noon' | 'golden' | 'sunset' | 'blue' | 'night')` (draws a frame),
  `setTimeSpeed(n)`, `getWeather()` (the weather, its wind at 10 m and at the aircraft,
  what the aircraft warns of (`level`), the wind it can hold against (`holdLimit`), cloud
  and how far one sees), `setWeather(id)` (draws a frame), `setWind({ speed?, fromDeg?,
gusts? } | null)` (a wind by hand; null gives the weather's own back), `getQuality()`
  (the quality in use and the choice, shadow map size, post-processing and its samples,
  pixel ratio, dynamic resolution and its scale), `setQuality('auto' | id)` (not saved;
  loads the place again; resolves when it is ready), `params`.
- The aircraft starts on the ground with the motors off. For an exact flight test: open
  with `?paused=1`, call `__sim.reset({ height: 20 })` to start in a hover, then
  `__sim.setControls({ pitch: 1, mode: 'S', buttons: { takeoffLand: true } })`,
  `__sim.step(n)` and read `__sim.getState()`. See `sim/e2e/flight.spec.ts`.
- `__sim.step(n)` redraws once per call, and a redraw is slow in the software renderer.
  Step many ticks in one call; never call `step(1)` in a long loop.
- `reset({ height, x, z })` puts the aircraft into a hover over any spot of the place,
  that high above the land or the water there; browser tests use it instead of flying
  far (see `sim/e2e/ocean.spec.ts`).
- `reset({ height })` puts the aircraft above the start of the place. The test field has
  obstacles: the cube is 14 m east and 26 m north, the platform 18 m east and 9 m north,
  the arch 17 to 26 m east and 17 to 23 m south, open from north to south
  (`TEST_FIELD_OBSTACLES`). The four straight lines from the start (north, south, east,
  west) are kept clear for 6 m to either side, so straight test flights hit nothing.
- A test that flies low, comes down fast or cuts the motors now meets the crash rules:
  see "World" below.
- In a mission, `reset` (and Backspace) starts the mission again with the aircraft where
  `reset` put it: a hover counts as taken off, so a browser test can begin a mission
  next to its later goals (`sim/e2e/missions.spec.ts` does, on the roof of the city).
- The app starts with the obstacle sensors set to brake. A browser test that flies into
  something on purpose opens with `avoid=off` or flies in Sport mode; see "Obstacle
  sensing".
- The app starts with a height limit of 120 m above home and a signal that reaches
  12 km and is blocked by land and buildings. A browser test that climbs higher opens
  with `maxheight=500`. One that flies far and low over land that rises, or behind
  something tall, loses the signal, finds its sticks ignored and is flown home after
  6 s; a test that is not about the signal opens with `range=off` (the fast flight in
  `terrain.spec.ts` does). See "Flight limits and signal".
- Some browser tests run in real time (the flight stick setup, the keyboard tests of the
  stick monitor). Everything more to draw makes them slower in the software renderer, and
  GitHub's test machines are about four times slower than a cloud session. So every
  browser test has 60 s (`playwright.config.ts`) and these have more; give a new
  real-time test a long limit too rather than a tight one.
- Flight keys and gamepad buttons are defined in `sim/src/input/keyboardSource.ts` and
  `gamepadSource.ts`. Keep the Controls tables in `README.md` in step with them, and keep
  new flight keys clear of the debug keys above.
- A gamepad can be faked in browser tests by replacing `navigator.getGamepads` before the
  page loads; see `sim/e2e/input.spec.ts`. A flight stick is faked the same way, with
  `mapping: ''` instead of `'standard'`; see `sim/e2e/joystick.spec.ts`.
- For a repeatable screenshot or test: open with `?paused=1`, call `__sim.step(n)`, then
  read `__sim.getState()`, or call `__sim.step(0)` and take the picture.

## Flight sticks

- A game device with the browser's standard layout is a gamepad (`gamepadSource.ts`). Every
  other one is a flight stick, throttle or pedals (`joystickSource.ts`). Never read a
  device without the standard layout as a gamepad: its axes mean other things.
- A flight stick is read through a mapping that the pilot makes on the setup screen (J).
  The mapping and everything that works on it is plain, unit-tested code in
  `sim/src/input/joystickMapping.ts`; it may span several devices and is kept in the
  browser's storage (`joystickStorage.ts`).
- Before there is a mapping, only the first two axes are used (left / right, forward /
  back). Never guess more: an unknown axis may be a lever resting at one end.
- The setup screen is `sim/src/ui/joystickSetup.ts`: `SetupSession` is the logic, told the
  time and what the devices report, and is tested with made-up devices; the screen around
  it only shows it. Its questions are `SETUP_STEPS`.
- `InputManager`: one device is active and flies. Buttons, flight mode and camera tilt
  count from every device. When a flight stick is involved, the four flight controls are
  shared: what the stick has no control for comes from the keyboard.
- Nobody can plug a flight stick into a headless session. What the real device does (how
  many axes, which is which, how hat switches arrive) is only known from the owner's
  reports; the check page `controller-check.html` shows it.

## DJI controller by USB cable (RC-N1)

- The RC-N1 shows up on the PC as a serial port and answers when asked for its sticks.
  The packet format ("DUML") is in `sim/src/input/duml.ts`; it is not published by DJI and
  follows open community tools (see the Sources in `docs/PLAN.md`). A unit test checks the
  request against a frame known to work, byte for byte. Do not change the checksums or
  the addresses without such a reference.
- `djiRcLink.ts` is the conversation (ask, read the answer, ask again; told the time,
  handed the bytes) and is tested with a stand-in for the port. `djiRcSerial.ts` wraps
  the browser's serial port (Web Serial). `djiRcSource.ts` is the `ControlSource`: two
  sticks and the camera dial, no buttons.
- Stick positions older than 0.4 s are not flown with: the source then counts as lost
  and the aircraft hovers, as with the real link.
- Choosing a port needs a key press or a click (N, or the corner label). A port chosen
  before is opened again at the start without asking.
- A serial port is faked in browser tests by replacing `navigator.serial` before the page
  loads; see `sim/e2e/djiRc.spec.ts`. In the software renderer the link gets its turn only
  between two pictures, so it runs at a few answers a second there; never judge its speed
  in a headless session.
- Nobody can plug a controller into a headless session. The owner has flown with a real
  RC-N1 this way (2026-12-02): it works, at 50 answers a second, and the dial tilts the
  camera the right way round. Such things are only known from the owner's reports.

## World

- A place to fly is an `Environment` (`sim/src/world/environment.ts`): it builds its
  scenery under the root it is given in `load`, says where the aircraft starts (`spawn`),
  how the place is lit (`lighting`), and answers `heightAt(x, z)` and `raycast`. It frees
  every geometry, material and texture in `dispose()`; `disposeTree` does that for a
  whole tree of objects. Nothing of a place is added to the scene outside its root.
- `catalogue.ts` lists the places; all six are built. Only the test field is in the
  code a visit begins with; every other place is fetched when it is first flown in
  (`create` gives a promise of the place, by `import()`), so nothing outside
  `sim/src/world/` may import a place's file, or it is back in the first file.
  `sim/e2e/lazyPlaces.spec.ts` checks which files a visit fetches. A place that does
  not arrive is reported and the test field loaded instead. One with `create: null` would be
  "not built yet": shown in the list, not to be chosen, and `?env=` would give the test
  field and a note. To add a place, write its file and give its catalogue entry a `create`.
- `WorldManager` loads one place at a time: it frees the old one first, shows the loading
  screen, and tells `main.ts` when the new one is ready. `main.ts` then lights the scene
  (`applyLighting`) and starts a new flight there (`Simulation.setWorld`). The simulation
  stands still while a place loads and while the list (E) is open.
- The step's rule: loading places again and again must not leave anything on the graphics
  card. `sim/e2e/world.spec.ts` reloads ten times and compares `getWorld().memory`. When a
  new place is added, add it to that test.
- The flight knows the world as heights: `FlightWorld.heightAt(x, z)` is the top of
  whatever is over a spot, obstacles included (`sim/src/world/collision.ts`). `raycast`
  is for obstacle sensing (Step 27).
- Things can be flown under. Over a spot, what is solid is a list of spans from a bottom
  to a top (`Spans`); `FlightWorld.spaceAt(x, z, y, time, out)` gives the room round a
  height: its floor and its ceiling (`Gap`). A place without `spaceAt` has only
  `heightAt` and no ceilings (`roomAt`). A gap lower than `LEAST_ROOM_M` (0.5 m) is not
  a room, and a height inside something solid gets the room below it, so the flight
  sees a wall. See "Flying under things".
- `heightAt(x, z, time)` takes the simulated time as an optional third number, for a
  place in which something solid moves (the ship and the buoys of the Ocean). An aircraft
  that stands on something is carried up and down with it. The cameras' ground
  (`landAt`) has no time: they stay above land and waves, not above what floats.
- Water is the one other thing the flight knows: `FlightWorld.waterAt(x, z, time)` is the
  height of its surface, or null where there is none. Under water, `heightAt` is the bed.
  See "Water".
- Crashes are decided in `flightModel.ts` from `CRASH_CHOSEN` in `air2s.config.ts`: coming
  down faster than 3 m/s, touching a surface at more than 2.5 m/s sideways, or flying into
  the side of something at more than 0.8 m/s. A crashed aircraft (phase `crashed`) falls,
  lies there for 3 s and is put back at the start with the motors off. A descent by hand
  is slowed near the surface (`gentleDescent`), so an ordinary landing is never a crash.
- `state.groundY` is the surface below the aircraft, `state.homeY` the height of the spot
  where the motors were started. The display shows the height above home.
- Paint on a surface (a landing mark) is flat shapes 3 mm above it with a small polygon
  offset. Never thin slabs: their sides, seen edge-on, are pulled in front of the paint
  next to them and show as hairlines. Do not lay paint on one huge triangle: across a
  triangle kilometres long the depth is worked out too coarsely and the paint flickers or
  vanishes. The test field's ground is cut into 200 m squares for that reason.
- What stands casts a shadow (`castShadow`) and everything takes them (`receiveShadow`):
  obstacles, buildings, trees, the land itself. Flat paint only takes them. See "Sky and
  time of day".
- The cameras are told the ground of the loaded place (`CameraRig.setGround`) and stay
  above it; on a slope the ground behind the aircraft can be higher than the aircraft.

## Flying under things

- The flight asks for the room at the aircraft's height plus `CRASH_CHOSEN.stepHeight`.
  The floor of that room is its ground (`state.groundY`), the ceiling its roof. Touching
  the roof stops the climb `CRASH_CHOSEN.headroom` (0.15 m) below it; climbing into it
  faster than `maxBumpSpeed` is a crash. The sides of a room are walls as before.
- What has room below: the arch on the test field, conifers and palms (a crown above a
  trunk), the trees of the city (an egg-shaped crown above a trunk), the city's bridges
  (deck, rails and lamp posts; piers and abutments are solid), the pier of the Beach
  (deck and beams; every pile is solid), the balconies of its beach houses and the arch
  in its biggest rock. The lifeguard tower, the umbrellas, the
  lighthouse, the ship and the buoys are solid down to the ground or the water.
- A solid thing says where its underside is in its plain-number file: `Box.bottom`,
  `SolidBox.bottom`, `SolidRound.belly`, `Forest.spansAt`, `pierSpans`, `SeaRocks.spansAt`. Whatever the
  view draws must agree with it; the unit tests of the places compare them.
- `heightAt` stays the top of everything over a spot. Use it for "what is the highest
  thing here", `spaceAt` for "where can the aircraft be".
- The chase camera stays below the roof of the room the aircraft is in
  (`CameraRig.setCeiling`). The free camera does not.
- Browser tests: `sim/e2e/flyUnder.spec.ts` flies through the arch, under a city bridge,
  under the pier and into a pile, and through the rock arch of the Beach.
- Not there yet: roofs with a slope; rooms inside buildings. Rays (`raycast`) see
  undersides of boxes only, not crowns of trees, but nothing flies by rays: see
  "Obstacle sensing".

## Free flight

- The app starts in free flight (the setting `freeFlight`, Settings → Flight, `?free=1|0`;
  added 2026-12-20 on the owner's word): battery drain 0, signal range Infinity, obstacle
  sensors off. `core/freeFlight.ts` is the plain numbers: `flightRules(free, real, named)`
  gives the three rules in use; one named in the address (`?drain=`, `?range=`,
  `?avoid=`) stays as the address says.
- In `main.ts`, `realRules` is the three as they are with free flight off, `rulesInUse()`
  what is flown by, and `applyRules()` (called by `applySettings`) takes a change into
  use: it fills the battery when free flight comes on and says which it is. While
  `sensorsHeldOff()`, the O key and the settings row only say why; the pilot's choice is
  kept in `realRules.avoidance`.
- **Browser tests begin with free flight off** (`playwright.config.ts`), because they
  test battery, signal and sensors. A test with a storage of its own must say
  `"freeFlight":false` in `air2s-sim.settings` unless it is about free flight
  (`sim/e2e/freeFlight.spec.ts`). The flight model's own defaults are unchanged.
- The height limit, wind, crashes and the return to home are not part of it.

## Battery and Return to Home

- `drone/battery.ts` is the battery as plain numbers: `powerDraw(airspeed, climb)` is
  the power the aircraft draws, `stepBattery` runs the charge down by it and lets the
  aircraft act on what is left. It is tuned in `BATTERY_CHOSEN` in `air2s.config.ts`,
  and three of its numbers (`forwardRelief`, `forwardReliefSpeed`, `efficiency`) are
  fitted so that the published figures come out together: 30 min hovering, 31 min at
  best, 18.5 km at best. `battery.test.ts` holds them; change those three only together.
- Airspeed counts, not ground speed, so wind costs charge. Motors off takes nothing.
- `state.battery` is the charge in percent and `state.batteryLevel` what it means
  (`ok`, `low` from 20 %, `critical` from 10 %, `empty`). When the charge is only just
  enough for the way home (`returnNeed`), a countdown runs (`batteryReturnCountdown`)
  and the aircraft then returns by itself; flight pause during it stays out
  (`batteryReturnDeclined`, until the motors are next started). At `critical`, or sooner
  from high up (`landingNeed`), it lands and cannot be stopped (`landingForced`). At 0 %
  the motors stop. With `critical` or less the motors are not started (`takeoffsRefused`
  counts the tries, for the message).
- A landed aircraft keeps its charge. `Simulation.reset` (Backspace, a new place, the
  test hook) and the reset after a crash start with `FlightOptions.startBattery`.
- `FlightOptions` (`flightModel.ts`) carries `drain`, `startBattery` and
  `returnAltitude`; `checkedFlightOptions` keeps them within limits. With a fast drain
  every threshold moves with it (the way home costs that much more), so a test that
  wants the real thresholds uses a small drain and `setBattery`.
- `drone/returnHome.ts` is the return: `startReturn` begins it (or a landing, nearer
  than 5 m), `guideReturn` says for every step what the aircraft should do (the sticks
  it would hold and a climb rate) and the flight model flies that with Normal mode's
  limits. The phase is `returning`, its stages (`returnStage`) are `climb` and `cruise`,
  and over the home point the phase becomes `landing`. Its numbers are `RTH_CHOSEN`.
  They are not checked against DJI's manual; see the decision log.
- While returning, the pilot's sticks are not used. The return-to-home button or flight
  pause ends it (phase `flying`); the take-off / landing button lands where it is.
- On the way it looks ahead along the line home with the forward sensors (`freeAhead`:
  at its own height and up to `RTH_CHOSEN.clearance` below it), whatever the pilot has
  chosen for them. Where something is in the way it stops `standOff` short, raises
  `returnY` by `climbStep` until the way is free, and stays that high; under a deck it
  flies out from under it first (`highestHere`). The sensors do not see water: over it
  the aircraft keeps the height it has.
- `poweredFlight(phase)` (`droneState.ts`) is "the motors carry it": taking off, flying,
  landing, returning. Use it instead of listing phases.
- Events: `returnStarted`, `batteryReturnStarted`, `returnCancelled`, `homeReached`,
  `batteryLow`, `batteryReturnSoon`, `batteryReturnDeclined`, `batteryLanding`,
  `batteryEmpty`, `takeoffRefused` (`phaseEvents` and `batteryEvents` in
  `flightEvents.ts`). Each has its words and its tone.
- The display: `data-hud="battery"` with `data-level` on `.hud-battery`, and
  `data-hud="rth"` while returning. The status line (`flightStatusText`) takes a
  `StatusDetail` for the countdown, the distance home and the names of the buttons.
- Unit tests that fly use `drone/flightTestKit.ts` (`testFlight`, `flyFor`, `press`,
  `hoverAwayFromHome`). In a browser test the home point is where `reset` put the
  aircraft, so fly away from it first; see `sim/e2e/returnHome.spec.ts`.
- Not there yet: changing speed and height on the way, an estimate of the flight time left.

## Flight limits and signal

- `drone/signal.ts` is the controller's signal as plain numbers. The pilot stands at the
  home point with the controller `SIGNAL_CHOSEN.pilotHeight` above it. The signal is
  decibels to spare (`openMargin`: 20 · log10(range / distance)) less
  `obstructionLoss` of what is solid in the straight line to the aircraft
  (`blockedMetres`, asked of the same rooms the flight collides with, `roomAt`; water
  takes nothing). `senseSignal` measures every `everySteps` steps into
  `state.signalDb` (smoothed, at most `MOST_SIGNAL_DB`), `signalBlocked` and
  `signalLevel` (`good`, `weak`, `lost`, with hysteresis). `signalBars` is the display's
  0 to 5. With the motors off, without a home point or with range Infinity the signal
  is full (`clearSignal`).
- The aircraft hears the controller when it is connected and the signal is not lost
  (`live` in `stepDrone`). Unheard, it flies with centred sticks and no buttons.
  `stepFailsafe` counts `state.linkLostSeconds` and, after
  `AIR_2S_SPECS.failsafeDelaySeconds` (6 s, from DJI's manual) in phase `flying` off the
  ground, acts once (`failsafeActed`): `FlightOptions.failsafe` is `return` (a return to
  home with `state.returnBySignal` set), `hover` or `land`. A take-off finishes first;
  a landing or return under way goes on. Heard again, the count starts over; a return
  begun this way goes on and can be cancelled like any other.
- Limits are in `flyPowered` (`Bounds`), in phases `flying` and `landing` only:
  `FlightOptions.maxHeight` and `maxDistance`, metres from the home point, Infinity for
  none. They hold back only what the pilot asks for (the climb; the part of the level
  speed that leads away from home), `LIMITS_CHOSEN.shortOf` short of the limit. Height
  hold is untouched, an aircraft above a limit is not pushed down, and a return to home
  may climb above the limit over an obstacle; `returnAltitude` is capped by `maxHeight`
  in `checkedFlightOptions`. `state.heightLimited` / `distanceLimited` are set while
  held back near a limit and rest for `messageRest` (`restLimits`).
- The flight model's defaults are no limits and a signal that never fades, so unit tests
  of flight are untouched. The app's are 120 m, no distance limit, 12 km and `return`
  (`main.ts`). The height limit is `core/limitSetting.ts`: the choice kept in the
  browser, the label's words, the steps Q goes through. `Simulation.setMaxHeight`
  changes it in flight.
- Events (`signalEvents`, `limitEvents` in `flightEvents.ts`): `signalWeak` and
  `signalLost` (with `blocked`: something is in the way, or the aircraft is far),
  `signalRestored`, `failsafeReturn`, `failsafeLanding`, `failsafeHover`, `heightLimit`,
  `distanceLimit`. A return or landing begun by the failsafe has its own message, not
  the usual one. `controlLost` / `controlRestored` are still the controller itself.
- The display: `data-hud="signal"` on `.hud-signal` with `data-level` and `data-bars`
  ("No signal" in words when lost, and also when the controller is not connected);
  `.hud-readout[data-limit='reached']` on the height and the distance, which shows the
  `MAX` tag. The corner label is `#limit-label`. The status line takes
  `StatusDetail.unheard` (`signal` or `controller`), `failsafeIn` and `failsafe`.
- The picture and the numbers stay live without a signal; that is a decision, see the
  decision log.
- All numbers are `LIMITS_CHOSEN` and `SIGNAL_CHOSEN` in `air2s.config.ts`; the range
  and the 6 s are in `AIR_2S_SPECS`.
- Unit tests: `signal.test.ts`, `flightLimits.test.ts`. Browser tests:
  `sim/e2e/flightLimits.spec.ts` (the limits, flying out of range with `?range=`, the
  long wall of the test field in the line, a ridge of the hills in the line, an
  unplugged controller).
- Not there yet: the 50 m the real aircraft flies back along its route before it turns
  for home; a picture that freezes without a signal; the pilot anywhere but at the home
  point; a distance limit to choose without the address; reflections and interference.
  The line is looked at every 1.5 m up to 240 m and coarser beyond, so far away a thin
  thing can be missed.

## Obstacle sensing

- `drone/obstacleSensing.ts` is the sensors as plain numbers. A sensor measures along a
  line where the aircraft could no longer be (`blockedAt`, `clearDistance`,
  `clearCorridor`), asked of the same rooms the flight collides with (`roomAt`). So the
  sensors see exactly what can be flown into, trees and undersides of bridges included,
  and there is nothing to keep in step. The places' `raycast` is not used by the flight.
- Four sensors with the published reach (`AIR_2S_SPECS.sensing`), none to the sides.
  Ahead and behind they look level along the nose, on the line and `corridor` to either
  side of it; up is the ceiling of the aircraft's room, down its floor or the water.
  `senseObstacles` reads them every `everySteps` steps into `state.obstacleFront`,
  `obstacleBack`, `obstacleUp`, `obstacleDown` (Infinity: nothing in reach, or off).
- `sensorsOn(state, flightMode, avoidance)`: in powered flight off the ground, not in
  Sport mode, not when set to off; always on a return to home. Off, the four readings
  are Infinity (`clearSensing`).
- `FlightOptions.avoidance` is `off`, `brake` or `bypass`. The flight model's default is
  off, so unit tests of flight are untouched; the app's default is brake
  (`core/avoidanceSetting.ts`: the choice kept in the browser, the label's words, the
  order O goes through). `Simulation.setAvoidance` changes it in flight.
- Braking is in `flyPowered`: the speed asked for along the nose is held to
  `levelApproachSpeed(distance, standOff, limits, tuning)`, the climb to `approachSpeed`
  of what is above. `approachSpeed` is the speed of steady braking less what makes the
  velocity controller brake that hard (`braking / gain`); change it only with the tests
  of `obstacleSensing.test.ts` that fly at a wall from full speed. While held back the
  aircraft may tilt to `SENSING_CHOSEN.brakeTilt`. Sideways it is never held.
- Going round (`chooseWayRound`, only in phase `flying` with the pitch stick forward):
  `state.bypassAngle` turns the speed asked for, `bypassClimb` climbs over, and with
  neither the aircraft brakes. The nose stays where the pilot put it.
- `state.avoiding` says what the sensors make the aircraft do in this step (`none`,
  `front`, `back`, `up`, `round`, `over`); `state.avoidNote` is the same held steady
  for messages (`noteAvoiding`: not replaced within `messageRest`, forgotten after a
  quiet moment). `obstacleEvents` reports a change of the note: `obstacleAhead`,
  `obstacleBehind`, `obstacleAbove`, `obstacleRound`, `obstacleOver`.
- The display: `data-hud="obstacle-front"`, `obstacle-back` and `obstacle-up`, each
  with `data-level` (`warn`, `near`, `close`), shown while something is nearer than
  `warnWithin`. The corner label is `#avoid-label`.
- Beeps (`audio/obstacleBeeps.ts`): `beepLevel(state)` is how urgently, only for what
  the aircraft flies towards or is held back from; `ObstacleBeeper` says when the next
  one is due, by simulated time. `main.ts` asks it after every step.
- All numbers are `SENSING_CHOSEN` in `air2s.config.ts`.
- Browser tests: `sim/e2e/obstacles.spec.ts`, at the cube and under the arch of the
  test field.
- Not there yet: sensors that fail in the dark, on thin things and over water; the cone
  the real sensors see; going round backwards; a way out of a dead end.

## Automatic flights

- `drone/autoFlight.ts` is what the aircraft flies by itself when asked, as plain
  numbers: the four shots (`pullAway`, `rocket`, `circle`, `helix`), `orbit` and
  `cruise` (cruise control). `state.auto` is the one it is in (`none` otherwise). There
  is no flight phase for them: they exist only in phase `flying`, and whatever changes
  the phase (a landing, a return to home, the failsafe, a crash) ends them (`autoEnd`
  `taken`). The other ends are `done`, `stopped` (flight pause, or the same one asked
  for again) and `blocked` (a shot stood still for `stallAfter`, or cruise control was
  held back that long).
- They are asked for by the app, not through the `ControlFrame`: `Simulation.askAuto`
  keeps the wish and writes it into `state.autoAsk` at the start of the next step,
  where `updateAuto` uses it up. One that cannot begin is counted (`autoRefusals`,
  `autoRefusal`: `unheard`, `notFlying`, `tooLow`, `tooClose`, `noSticks`).
- The subject is where the camera's centre line meets the world (`lookSpot`, asked of
  the same rooms the flight collides with, and the water), fixed when the flight
  begins. For a rocket it is the spot straight below.
- `stepDrone` calls `updateAuto` after the phase is decided, and in phase `flying`
  `guideAuto` (shots and orbit: the sticks the aircraft would hold and a climb rate, as
  `guideReturn` does) or `cruiseSticks` and `watchCruise`. Shots and orbit are flown
  with Normal mode's limits and tuning, with the sensors always on and never going
  round; the pilot's sticks reach only an orbit. The camera is kept on the subject by
  `aimGimbal` (`gimbal.ts`) in place of `stepGimbal`; a rocket's camera looks straight
  down and goes back to the pilot's tilt afterwards.
- A shot flies `out` and then `back` (`autoStage`) to where it began, by `flyAlong`;
  round the subject it is `flyRound`, which asks for the lean a circle needs. Speeds
  start softly (`easeOut`) and end softly (`easeIn`).
- The flight limits hold these flights too: the guide plans no higher than the height
  limit, and `flyPowered` is given the same `bounds` as the pilot.
- Events (`autoEvents` in `flightEvents.ts`): `autoStarted` (also when cruise control
  is set again), `autoFinished`, `autoStopped`, `autoBlocked`, `autoRefused`, each with
  `auto` and the last with `reason`. Nothing is reported for `taken`.
- The display: `data-hud="auto"` (`.hud-auto`, below the top bar; `autoBadge` in
  `hudValues.ts`), the status line (`StatusDetail.auto`, `autoStatusText`), the corner
  label `#auto-label` (`autoLabelText`), and the ring on the subject, `#subject-mark`
  inside `#camera-overlay`: `main.ts` projects the subject with the view's camera for
  every picture (`subjectMark`). It is an element, not a mesh, so it is never in a
  photo or a video.
- The keys are in `ui/debugControls.ts` (Digit4 to Digit9), not in the keyboard's
  flight keys: they work next to any device.
- All numbers are `AUTO_CHOSEN` in `air2s.config.ts`. None is DJI's; what each move
  does follows the manual (see the decision log).
- Unit tests: `autoFlight.test.ts` flies every move. Browser tests:
  `sim/e2e/autoFlight.spec.ts`, 200 m south of the test field's start, where nothing
  stands. In the chase view the ring can be below the picture; tests that look for it
  open with `camera=fpv`.
- Not there yet: a subject that moves and is followed, a choice of distance and of the
  direction of a circle, more shots, a video started by the shot.

## Training missions

- `missions/mission.ts` is what a mission is, as plain data: `Mission` (name, place,
  `setup`: hour or moment, weather, wind, `clearSignal`; `parSeconds`, `limitSeconds`,
  and `plan(site)`, which gives the goals) and the five kinds of `Goal`: `takeOff`,
  `hover` (a ball to stay in for `hold` seconds), `gate` (a ring to fly through),
  `photo` (a subject to have in the middle of the picture) and `land` (a mark).
  `MISSION_RULES` has the numbers of the rules and of the score.
- `missions/missions.ts` is the six missions (`MISSIONS`, `MISSION_LIST`). A mission
  puts its goals where the place says its things are (`MissionSite`: the start, the
  place's `stats`, `surfaceAt`), by `siteNumber(site, 'pierHeadX')`, which throws when
  the place does not report it. So a mission needs its numbers in the place's `stats`:
  `pierHeadX` / `Z` / `pierDeck` / `pierHeadRadius`, `shipX` / `Z` / `shipRadius`,
  `lighthouseX` / `Z` / `Ground`, `roofX` / `Z` / `roofTop` / `roofRadius`. Tune a
  mission in `missions.ts`; its ids are in small letters because the address is.
- `missions/missionRun.ts` is a mission being flown, as plain numbers: `startRun`,
  `stepRun(run, state, shutter, dt, events)` after every step of the simulation, and
  `resultOf(run)` for the score. A run reads the aircraft's state and never changes
  the flight. Its status is `ready` (the clock waits for the motors), `running`,
  `complete` or `failed` (`crashed`, `inWater`, `outOfTime`). Goals are reached in
  their order; `crossedGate` and `aimErrorDeg` are the two rules with geometry in them.
- `missions/missionSession.ts` (`MissionSession`) is the mission the pilot has chosen:
  it makes the run when the place is ready, keeps the result that is shown, and saves
  the best flight of each mission (`missionStorage.ts`, key `air2s-sim.missions`).
- `main.ts` does what touches the app: `startMission(id | null)` loads the place
  (`loadPlace`, which does not end a mission; `loadWorld`, the pilot's own choice of a
  place, does), `beginMission` sets hour, weather, wind and signal and starts a new
  flight, `restartMission` (called by every `resetFlight`) makes the run and the
  markers and raises the height limit above the highest goal, `leaveMission` gives back
  what was before (`beforeMission`). The run is stepped in the loop's step, right after
  the flight's events; its own events (`RunEvent`) become messages, tones
  (`missionTone`) and spoken words (`missionText.ts`: `runMessage`, `runSound`,
  `runPrompt`).
- `missions/missionMarkers.ts` draws the goals: self-lit basic materials, no shadows,
  nothing solid. `markers.root` is hidden while a photo is drawn (`drawPicture(true)`).
  `clear()` frees every geometry and material; the browser test compares the
  renderer's memory. The column over a landing mark fades near the viewer
  (`columnShare`).
- On the screen: `#mission-label` in the corner, the list `#mission-menu`
  (`ui/missionMenu.ts`, the look of the list of places), and `#mission-overlay`
  (`ui/missionPanel.ts`): the panel (`data-mission="panel"`, `name`, `clock`, `step`,
  `goal`), the pointer to the next goal (`data-mission="pointer"`, placed by
  `goalPointer.ts` from the goal's place in the camera's view) and the result
  (`data-mission="result"`, `score`, `stars`). Keys on the result (Enter, 0, Esc) are
  `resultKey` in `main.ts`; key 0 is in `ui/debugControls.ts`.
- The night mission flies with `clearSignal`: from the park the highest roof is behind
  other towers and the signal would be lost. See the decision log before giving a
  mission a goal the pilot cannot see from the start.
- Unit tests: `missionRun.test.ts` (the rules), `missions.test.ts` (every mission
  planned on a stand-in place; the test field's goals in free air; the first mission
  flown with the flight model), `missionSession.test.ts`, `missionMarkers.test.ts`,
  `missionText.test.ts`, `missionStorage.test.ts`, `goalPointer.test.ts`. Browser tests:
  `sim/e2e/missions.spec.ts` flies the first mission with the sticks, a gate, a crash,
  the time limit, the photo of the lighthouse and the landing on the roof.
- Not there yet: goals that move, a mission in the mountains, missions of the pilot's
  own, a ghost of the best flight. Nobody has flown the missions by hand: the good
  times are chosen from a scripted pilot's.

## Map, flight log and replay

- `map/mapModel.ts` is the map as plain numbers: how much it shows (`chooseHalfSpan`:
  the smallest of `MAP_CHOSEN.halfSpans` that keeps the home point well inside, with
  hysteresis), where a spot of the world is on it (`toMap`, `keepOnMap`; north is up,
  the aircraft in the middle), and the picture of the land. `paintCell` is the colour of
  one spot, from a `MapSource`: the top of everything (`heightAt`), the land alone
  (`landAt`) and the water (`waterAt`). It knows nothing of any place: land by height
  with shading, water by depth, sand near the water's level (`waterLevel`), level tops
  of standing things as roofs, other standing things as trees.
- `MapPainter` makes that picture (`cells` × `cells` over `cover` times what is shown)
  row by row, within `budgetMs` a frame (`workWithin`), and wants a new one (`wants`)
  when the aircraft has left its middle or the map shows more or less. Never make the
  whole picture in one frame while flying. `main.ts` finishes it at once only for a
  picture the test hook asks for (`mapSettle`), and clears it when a place is ready.
- `ui/minimap.ts` draws the map on the canvas `#minimap` (2D): the picture, the way
  flown, home, a mission's next goal, the aircraft's arrow, N and the scale. It is an
  element, so it is never in a photo or a video. `data-map` is the mode. The mode is
  `core/mapSetting.ts` (kept in the browser, the label's words); the corner label is
  `#map-label`, which also counts the flights of the log.
- `log/flightRecording.ts` is a flight written down, as plain numbers: `FlightRecorder`
  is stepped after every step of the simulation (`step(state, dt, simTime)`), begins
  when the motors run and takes a sample every `LOG_CHOSEN.everySteps` steps
  (`SAMPLE_FIELDS`). A flight ends `landed`, `crashed`, `reset` (`finish`, called by
  every `resetFlight` and when a place is ready) or `full`. It never changes the
  flight. `frameAt` blends between two samples for a replay; `recordingToJson`,
  `parseRecordingText` and `recordingToCsv` are the files.
- `log/flightLog.ts` (`FlightLog`) keeps the flights in the browser: the list under
  `air2s-sim.flightlog`, each track under `air2s-sim.flight.<id>`, within a budget of
  characters; the oldest tracks go first and their lines stay (`kept: false`).
- `log/replay.ts` (`Replay`) is a flight being played back: told the real time that
  has passed (`advance`), it gives the frame to show (`frame()`). In `main.ts`,
  `startReplay(id)` ends the flight and the mission, loads the recording's place with
  its seed (`loadPlace(id, seed)`), sets its hour and weather, pauses the loop and takes
  the free camera; the picture is then drawn from the replay's frame (pose, phase and
  simulated time) in place of the simulation's. `stopReplay()` gives everything back;
  `loadWorld` and `startMission` call it. The body has the class `replaying`: the flight
  display, the status line and the stick monitor are hidden by it.
- Keys in a replay are `replayKey` in `main.ts`: it takes every key but the few in
  `REPLAY_PASSES`, so nothing is flown or opened by mistake. A new key that should work
  in a replay has to be added there.
- `ui/flightLogMenu.ts` is the list (`#flight-log`, the look of the list of places;
  rows `data-flight`, buttons `data-log`), `ui/replayBar.ts` the bar (`#replay-bar`,
  `data-replay`, `data-state`). The replay's clock is real time: hide `#replay-bar` in
  pictures, and set the time with `setReplay({ time })` for an exact pose.
- All numbers are `MAP_CHOSEN` (`mapModel.ts`) and `LOG_CHOSEN` (`flightRecording.ts`).
  They are the app's, not the aircraft's, so they are not in `air2s.config.ts`.
- Unit tests: `mapModel.test.ts`, `mapSetting.test.ts`, `flightRecording.test.ts`,
  `flightLog.test.ts`, `replay.test.ts` (`logTestKit.ts` has a stand-in for the
  browser's storage and a made-up flight). Browser tests: `sim/e2e/flightLog.spec.ts`.
- Not there yet: roads and a place's own colours on the map, the way flown drawn in
  the world, sound and messages in a replay, an hour that moves on in a replay.
  Nothing here was seen on a real graphics card.

## Welcome screen and the film

- A visit begins with the welcome screen (`ui/welcomeScreen.ts`, `#welcome`): the name
  and a menu (Fly, How to fly, Training missions, Places, Flight log, Settings) over the
  place that is ready. Added 2026-12-20 on the owner's word, outside the numbered steps.
  It is the setting `welcome` (`?welcome=1|0`, Settings → App); a mission named in the
  address begins without it. Lines are `.wl-item[data-welcome]`; `welcomeKey` is what a
  key means there.
- While it is open nothing flies: the loop is given no time (`loop.frame(0)`, as while a
  place loads), not paused, so the lists that open on top of it (and pause by
  `onScreenOpenChange`) cannot leave the flight paused. The body has the class
  `welcome-open`, which takes the flight display off the picture. `loadWorld`,
  `startMission`, `startReplay` and `startTutorial` close it.
- The tutorial of a first visit waits for it to close (`tutorialDue` in `main.ts`).
- Browser tests begin with the welcome screen off (`playwright.config.ts`). A test with
  a storage of its own must say `"welcome":false` in `air2s-sim.settings`, or it starts
  behind the menu; the tests of the screen itself use an empty storage
  (`sim/e2e/welcome.spec.ts`).
- The film "How to fly" (`#howto-film`, `ui/howToFilm.ts`) is not a video file: its
  pictures are drawn on a 2D canvas from the chapter and the second in it
  (`ui/howToDraw.ts`, on a sheet of 1280 × 720) and from nothing else, so the same
  moment always looks the same. `howto/film.ts` has the chapters (`FILM`: the length of
  each sound file and when each sentence begins, which are the captions) and `FilmClock`.
- Its voice is nine sound files, `sim/public/howto/<chapter>.mp3`, spoken by the
  premade voice "Roger" of ElevenLabs (voice id `CwhRBWXzGAHq8TQ4Fs17`, model
  `eleven_v4`), made mono at 64 kbit/s with ffmpeg. They are the only recorded sound in
  the simulator. To change what is said: record that chapter again with the same voice,
  measure its length (`ffprobe`) and the starts of its sentences, and put both into
  `FILM`; the drawing of that chapter is timed by the same seconds.
- The clock runs by real time and follows the sound file where the two come apart
  (`FilmClock.follow`). Without the file, without a network on a first visit, or with
  the sound switched off the film runs silent with its captions (`data-voice`:
  `silent`, `playing`, `failed`). While the film is open the simulator's own sound and
  spoken messages are silent.
- Test hook: `getWelcome()` (`open`, `item`, and `film`: `open`, `chapter`, `chapterId`,
  `time`, `position`, `duration`, `playing`, `ended`, `caption`, `voice`),
  `openWelcome()`, `closeWelcome()`, `setFilm({ open?, chapter?, time?, playing? })`
  (draws the moment).
- What the film says must stay true: when a key, a button or the steps for the DJI
  controller change, change the chapter that names them (words, drawing and sound file).
- Not there yet: a gamepad that works the menu, a film for the camera's features and the
  automatic flights, captions in other languages. Nobody here has heard the film: the
  files were made and measured, not listened to.

## Settings, tutorial and the installed app

- `core/pilotSettings.ts` is the settings of the settings screen that had no home before
  (`PilotSettings`, key `air2s-sim.settings`): stick mode, expo, stick monitor, sound,
  volume, voice, surroundings, return-to-home height, failsafe, camera above level, grid.
  `main.ts` holds two copies: `keptSettings` (what is saved) and `settings` (what is in
  use: the kept ones with whatever the address names in their place, `settingsInUse`).
  `changeSettings(patch)` changes both, applies them (`applySettings`) and saves. A key
  that changes one of these settings must go through it. Obstacle sensing, the height
  limit, the map and the graphics keep their own files and keys.
- The labels in the corner (`#corner-labels`) are hidden unless the body has the class
  `key-hints` (the setting `keyHints`, `?hints=1`); `#status-badge` and a stick label
  with `needs-setup` always show. Browser tests begin with the setting on
  (`playwright.config.ts`), so a test may read and click a label.
- A new setting: add it to `PilotSettings` (with its address name in `SETTING_ADDRESS`),
  apply it in `applySettings`, and give it a row in `settingsRows` in `main.ts`.
- The screen is `ui/settingsMenu.ts` (`#settings-menu`, key Esc, label
  `#settings-label`), drawn from rows that are plain data (`ui/settingsRows.ts`:
  `choice`, `range`, `action`). Rows are `.st-row[data-setting][data-value]`, their
  options `.st-option[data-value]`. Esc is in `ui/debugControls.ts`, so it opens the
  screen only when nothing else took the key.
- `tutorial/tutorial.ts` is the tutorial as plain numbers: `Tutorial.watch(view, dt)`
  is called after every step of the simulation and ticks steps off by the aircraft's
  state; it never changes the flight. Its numbers are `TUTORIAL_CHOSEN`, its words
  `tutorialWords` (by device and stick mode). `ui/tutorialCard.ts` is the card
  (`#tutorial`, `data-step`, `data-done`, parts `data-tutorial`). Seen is kept under
  `air2s-sim.tutorial`. `main.ts` ends it (`endTutorial`) for a mission and a replay.
- Browser tests start with the tutorial seen and with service workers blocked
  (`playwright.config.ts`). A test of the tutorial uses
  `test.use({ storageState: { cookies: [], origins: [] } })`, one of the offline app
  `test.use({ serviceWorkers: 'allow' })`; see `sim/e2e/settings.spec.ts`.
- The offline app: `sim/offline/sw.js` is the service worker, a template with two marks
  that the build fills in (`offlineApp()` in `vite.config.ts`, with `precache.ts`): the
  list of every file of the build and a version made from their names. It is plain
  JavaScript outside `src/`, linted with the service worker's globals. The page is
  network first, everything else from what is kept. `offline/offlineApp.ts`
  (`OfflineApp`) registers it, only in a production build, and holds the browser's offer
  to install; it is tested with stand-ins. A new file in `public/` is kept by itself.
- `public/manifest.webmanifest` and the icons (`icon.svg`, rendered to `icon-192.png`
  and `icon-512.png`) make it installable. Paths in them are relative, because the site
  lives in a folder.
- The first screen (`#boot-screen` in `index.html`, with its styles inline) shows until
  the first loading screen takes over. The loading screen's tip is `ui/loadingTips.ts`,
  chosen by how many loading screens there have been, never by chance or the clock.
- Test hook: `getSettings()` (`inUse`, `kept`, `fromAddress`, `menuOpen`),
  `setSettings(patch)` (kept, as the screen does), `getTutorial()` (`status`, `step`,
  `stepsDone`, `steps`, `shown`, `seen`), `startTutorial()`, `stopTutorial()`,
  `getOffline()` (`state`, `canInstall`, `installed`).
- Not there yet: touch controls, a sign that a newer version is waiting, a tutorial for
  the camera and the automatic flights. Installing was never tried in a real Chrome.

## Camera features

- `camera/cameraFeatures.ts` is the camera's features as plain numbers and words: the
  zoom steps, exposure compensation in steps of a third of an EV, the grids and their
  lines, the size of a photo, the names of files, the kinds of video and their bit rate.
  Its numbers are `CAMERA_CHOSEN` in `air2s.config.ts`; the published ones (photo size,
  largest zoom) are in `AIR_2S_SPECS.camera`.
- Zoom, exposure compensation and grid lines are the aircraft's camera's: they show in
  the drone camera view only (`CameraRig.lensZoom` narrows its field of view;
  `drawPicture` multiplies the exposure). Photo and video are of whatever view is on the
  screen. They are taken from the canvas, so nothing of the display is ever in them.
- A photo (`takePhoto` in `main.ts`) is the view drawn once more at the photo's size on
  the screen's own canvas (`drawPicture(true)`: no metering, the exposure in use),
  copied out with `canvas.toBlob` in the same moment, and the screen's picture is drawn
  again before the browser shows anything. Its width is the quality's `photoWidthPx`,
  its shape the window's (`photoSize`). If the graphics card reports an error for the
  large picture, the photo is taken at the size of the screen and a message says so.
- `camera/videoRecorder.ts` is the recording around the browser's `MediaRecorder`: told
  the time and given the browser's parts (`RecorderParts`), tested with stand-ins. A
  video has one size: while one is recorded, dynamic resolution rests, a photo has the
  screen's size, and `resize()` ends the recording when the picture's size changes.
- The shutter and the record button are `buttons.shutter` and `buttons.record` of the
  `ControlFrame`, from any device (B and C on the keyboard, A and X on a gamepad, a
  mapped button of a flight stick). `readCameraButtons` reads them once for every
  picture; a button counts when it goes down, and not while a list, the flight stick
  setup or a loading screen is open. They work while paused.
- Files are handed to the browser as downloads (`saveFile`), named by `captureFileName`.
- `ui/cameraOverlay.ts` is what lies on the picture: the grid (`#camera-grid`), the
  strip above the status line (`#camera-strip`: `data-hud="rec"`, `zoom`, `ev`), the
  blink of a photo and the note of the clean view, all inside `#camera-overlay`. The
  clean view is the class `clean-view` on the body; a running REC stays visible in it.
- The blink, the note and the recording's time run in real time: they are never in a
  reference picture (the specs hide `#camera-overlay`), and none of them is in a photo.
- Messages about the camera are toasts like the flight's (`key: 'camera'`, `'photo'`,
  `'video'`); its tones are `cameraTone` in `soundModel.ts`.
- Browser tests: `sim/e2e/cameraFeatures.spec.ts`. A saved file arrives as a download
  (`page.waitForEvent('download')`); the photo is compared with the view by making both
  small. The video tests run in real time and have a long limit.
- Headless Chromium records MP4 (H.264) here; never judge the frame rate or the size of
  a recording there. Nothing of this was seen on a real graphics card.
- Not there yet: video sizes and frame rates to choose, zoom limits that follow them,
  photos in 3:2 whatever the window, sound in the video, bracketing, a self-timer.

## Graphics quality and post-processing

- `core/quality.ts` is the four qualities as plain numbers (`QUALITIES`): the size of
  the shadow maps, how far land, trees and water are drawn in detail (`detail`), the
  most device pixels per pixel, and post-processing (`post`: samples for smooth edges,
  glow, grade) or none. Medium is the picture as it always was, without post-processing:
  every older reference picture is Medium. Tune a quality there.
- Which quality is used (`qualityInUse`): the address (`?quality=`), else the pilot's
  choice, else by the machine (`automaticQuality`: High with a graphics card, Medium
  when the renderer's name says software). So headless sessions and CI draw Medium.
- The choice and dynamic resolution are kept in the browser (`core/graphicsSettings.ts`,
  key `air2s-sim.graphics`). The panel is `ui/qualityMenu.ts` (key G, or the label
  `#quality-label`). A change of detail loads the place again (`needsReload`).
- A place gets the detail in `WorldContext.detail` and hands it on: `Terrain` (`land`,
  which scales `splitFactor`), `ForestView` (`detail`, its reach) and `Water` (`detail`,
  the points of its rings). A new place must hand them on too.
- Post-processing (`core/postProcess.ts`) is our own short pipeline, not three's
  `EffectComposer`: the scene is drawn into a multisampled half-float target, the
  bright parts are blurred down and up again six levels (`BLOOM`), and one last pass
  adds the glow, tone-maps, converts the colour, grades (`GRADE`) and adds a grain of
  half a step against banding. What glows is whatever is brighter than the threshold,
  which is lower at night (it follows `light.lamps`).
- On that path materials are not tone-mapped by the renderer, and the haze is mixed in
  before tone mapping, so `applyHaze` is told (`beforeToneMapping`) and uses the raw
  colour of the horizon. Anything new that assumes "the renderer tone-maps" must work
  on both paths. The exposure meter still draws its small picture the old way.
- `getStats()` counts the scene and its shadow maps, not the passes of post-processing.
- Dynamic resolution (`core/dynamicResolution.ts`): plain code told the time of every
  picture; below 55 pictures a second over three quarters of a second it draws 10 %
  less sharp, down to half, and tries a step up again after four good seconds, waiting
  longer each time that fails. It never runs on a software renderer unless `?dynres=1`
  asks for it, nor while paused, loading or hidden.
- Budgets (`QUALITY_BUDGETS`): triangles and draw calls of one picture with all four
  shadow maps, in the Beach from 120 m above its start. `sim/e2e/quality.spec.ts` checks
  each quality against its budget and counts the tiles of land. When a place or a
  quality gets heavier on purpose, measure again and move the budget with it.
- Not there yet: darkening in corners (ambient occlusion), soft shadow edges by
  distance, reflections of the scenery, motion blur, smooth blending between levels of
  detail. Nothing here was seen on a real graphics card; see the decision log.

## Terrain

- Generated land is made by `sim/src/world/terrain/`. A place that wants land gives a
  `TerrainShape` (seed, height and width of the hills, layers of detail, levelled spots)
  and a `TerrainLook` (colours by height and slope) to a `Terrain`; `sim/src/world/hills.ts`
  is the example. Shape and look are plain data. Tune a landscape there, not in the engine.
- The land is one endless height function of the seed (`heightField.ts`). It is defined
  on a lattice of 2 m (`LATTICE_M`): `sample` is the smooth landscape, `heightAt` the
  flat triangles between lattice points. `heightAt` is what the aircraft meets, and it is
  exactly what the finest tiles draw. Keep it that way: every tile, at every level of
  detail, takes its points from that lattice and splits its squares along the same
  diagonal.
- Tiles (`quadtree.ts`): every tile has 32 × 32 squares; the biggest are 4096 m, the
  finest 64 m. A tile is replaced by four of half the size when the viewer is nearer than
  1.5 of its side lengths, and only once all four are built. So there is never a hole,
  and what is drawn once everything is built depends only on where the camera is.
- No cracks: tiles of the same size share their edge exactly, and a skirt hangs from
  every edge to close the slit between tiles of different size (`chunkData.ts`).
- Tiles are built in background workers (`terrainWorker.ts`, started in
  `workerBuilder.ts`); the page's own thread only takes finished tiles in, at a rate per
  second of real time, and throws unused ones away after a few seconds. Never build a
  tile on the page's thread while flying. `buildChunkData` is plain number work and is
  unit-tested without a worker; tests give `Terrain` an `InlineChunkBuilder` and their
  own clock.
- The land's material (`terrainMaterial.ts`) is the renderer's standard lit material with
  the colour worked out per pixel from height and slope. It hooks into the renderer's
  shader text and throws if the marker it builds on is gone, for example after an update
  of Three.js.
- Land arrives bit by bit. Before a picture or a check of what is drawn, wait for
  `getWorld().stats.settled` and draw once more (`__sim.step(0)`); see
  `sim/e2e/terrain.spec.ts`. The simulation itself never waits for tiles: `heightAt` does
  not depend on what is drawn.
- Without a graphics card the hills are drawn at two or three pictures a second. Browser
  tests there step the simulation themselves, in long steps, and have long time limits.
- Not there yet: smooth blending between levels of detail (a tile changes shape slightly
  when it is replaced). The graphics quality scales how far fine tiles reach
  (`scaledDetail`); see "Graphics quality and post-processing".
- A shape can also have broad valley floors (`valley`), detail that keeps to the high
  ground (`ridgeDetail`), a coast (`coast`, the shore of the Beach), raised domes of land
  (`mounds`, the islands of the Ocean),
  rectangles levelled to a height (`levels`, the ground of the Beach's town),
  hollows for lakes (`basins`) and a cover rule (`cover`). All are optional; land without
  them is exactly as it was.
- Ground cover (`terrain/cover.ts`) says where something grows: below a line, off steep
  ground, in patches, not in clearings or water. One rule serves two things that must
  agree: the tiles are tinted by it (a `cover` value per point, the look's `cover`
  colour), so woods show as dark patches from any distance, and `sim/src/world/forest.ts`
  stands single trees by it.

## Forest and Mountains

- `forest.ts` answers, for any spot, whether a tree stands there: one tree at most per
  square of a grid, decided from the seed and the cover rule, never stored. `topAt` is
  the top of the tree over a spot (a cone); a place adds it to its `heightAt`. `spansAt`
  is what of the tree is solid over a spot: the crown from its underside up, and the
  trunk down to the ground, so there is room under the branches. `landAt` leaves trees
  out, so cameras are not thrown onto them. A `Forest` can be given a third argument,
  `where(x, z)`: trees stand only where it says yes. The Beach has two forests that way,
  palms east of a line and conifers on the cliffs west of it.
- `forestView.ts` draws the trees round the camera: one `InstancedMesh` per square of
  forest, full trees close by and single cones further off, out to 1 km. Beyond that
  only the tint of the land says "woods". It builds two squares per frame at most.
- `mountainsLand.ts` is the land of the Mountains as plain numbers: the ranges, and for
  each seed the search for a valley floor for the lake and a meadow above it for the
  start. The start is put at 0, 0 and the aircraft faces the lake. `mountains.ts` is the
  place: terrain, lake, forest, landing pad.
- The lake is water (see "Water") in a basin of the land. `heightAt` there is the bed;
  `landAt`, which the cameras stay above, is the water where the land lies under it. Rays
  (`raycast`) see the land, not trees or water; nothing flies by them.
- Without a graphics card the mountains are drawn at about one and a half pictures a
  second. Their browser tests step in long steps and have time limits of minutes. The
  ocean is drawn at two to four pictures a second there.

## Ocean

- `oceanLand.ts` is the place as plain numbers. The sea bed lies about 50 m down and never
  surfaces by itself; every island is a `Mound` raised from it, so each seed has a home
  island, a rock for the lighthouse and six more. It also places the start (at 0, 0,
  facing out to sea), the ship, the five buoys, the direction of the swell, and the
  square in which the sea's depth is measured. Its tests go through several seeds.
- `seaMarks.ts` is the lighthouse, the ship and the buoys as plain numbers: their sizes
  (`LIGHTHOUSE`, `SHIP`, `BUOY`), how ship and buoys ride the swell (`shipPose`,
  `buoyPose`) and what is solid over a spot at a moment (`topAt`). `seaMarksView.ts`
  draws them from the same numbers. Change a size in `seaMarks.ts` only; a test compares
  the drawn ship with the solid one.
- Ship and lighthouse are measured in their own frame: `x` ahead (towards the bow, or the
  way the door faces), `z` to the right, heights above the waterline or the ground.
- `ocean.ts` is the place: terrain, sea, sea marks, woods, landing pad. `stats` gives
  `shipX` / `shipZ` (the ship's landing mark), `lighthouseX` / `Z` / `Ground` and
  `buoyX` / `buoyZ` (the first buoy) for tests.
- The sea is `Water` without `bounds`, with `depthArea` and `bed`: its depth map covers
  the 6 km square that holds every island. An island outside that square would have no
  shallows and no foam. Waves do not change near a shore; see "Beach" for what a
  shore gets instead.
- The lights of the lighthouse, the ship and the buoys are numbers in `seaMarks.ts`
  (`LIGHTHOUSE_LIGHT`, `lighthouseLamp`, `shipLamps`, `buoyLamp`); see "Night".

## Beach

- `beachLand.ts` is the place as plain numbers. The sea lies to the south for every
  seed; the start is at 0, 0 on the dry sand, 42 m from the still waterline, facing it.
  The land is a `Coast` (see below) with the cut `SHORE_PROFILE`: sea bed, wet and dry
  sand, the foot of the dunes at 62 m inland (where the pier begins), dunes, the land
  behind. It also places the pier (east, the pilot's left), the lifeguard tower (west)
  and the umbrellas. Its tests go through several seeds.
- A `Coast` (`TerrainShape.coast`, in `heightField.ts`) gives the land its height from a
  cut across a shoreline (`profile`: distance inland, height, and `relief`, how much of
  the landscape's hills stays there). The waterline swings in and out in bays, except
  within `straightWithin` of its spot and beyond `straightBeyond`, where it is dead
  straight. Keep `relief` at 0 where things stand and where the water's edge is.
- A coast can have other cuts along parts of it (`stretches`: from, to, a blend at
  either end, and `jag`, a ragged shoreline for cliffs) and coves and headlands at spots
  along it (`dents`: positive depth is a cove, negative a headland). `coastAlong` is the
  distance along the shore; it grows to the right of someone looking out to sea, so on
  the Beach west is positive. Jag and dents fade out before `straightBeyond`.
- The California coast (added 2026-12-13, between Steps 27 and 28): west of
  `CLIFFS_FROM_M` the cut is `CLIFF_PROFILE` (a rock face from 13 to 36 m, a bluff of
  some 43 m), with two headlands and a cove between them whose cut is `COVE_PROFILE` (a
  pocket of sand under the cliffs). `site.cliffs` gives the headland, the cove's
  waterline and a spot on top; they are found by scanning the real height field
  (`waterlineZ`), never worked out from the dents. Inland, every cut sinks back to the
  beach's heights, so no ridge shows where one cut meets another.
- Rock on the land is the land's look (`TerrainLook.cliff`): very steep ground is
  banded rock, and merely steep ground above `above` metres is pale rock, so the rim of
  a cliff is not sand-coloured.
- `beachTown.ts` is the town behind the sand as plain numbers (`TOWN`, `HOTEL`,
  `beachTown(seed, pierX, shoreZ, umbrellaColours)`): level ground as high as the pier's
  deck (`TerrainShape.levels`), the boardwalk, a row of palms and lamp posts, two rows of
  beach houses (the front row with yard walls and balconies that have room below), a
  street, and the hotel east of the pier: a long main house, two wings, a tower with a
  landing mark on its roof, a pool terrace with umbrellas, a car park. `townRounds` is
  its palms and lamp posts as what is solid, `townLamps` its lamps. The pool, the
  boardwalk, the street and the parking bays are paint (`TownPaint`), not water or solids.
- `beachTownView.ts` draws the town with the city's own pieces (exported from
  `cityView.ts`: `Flats`, `boxes`, `finish`, `ground`; `createBuildingMaterial` for
  the windows, which are lit at night): every wall of one kind is one instanced object.
  Do not give a house a mesh of its own. The boardwalk has a plank texture from numbers
  (`plankPixels`).
- `seaRocks.ts` is the rocks in the sea as plain numbers: each `Rock` is a grid of
  heights at 1 m (`tops`), with ledges, and the first one has an arch (`ceilings`: the
  underside of the rock over the way through). `SeaRocks` answers `topAt`, `spansAt`
  (room under the arch) and `footingAt` (the rock as land for the water's depth map,
  which must not count the span over the arch: that gave a slab of foam inside it).
  `seaRocksView.ts` draws the same grid, flat-shaded; a unit test compares drawn and
  solid. `site.rocks` places them: the arch rock off the headland, five stacks.
- `beachMarks.ts` is the pier, the tower and the umbrellas as plain numbers (`PIER`,
  `TOWER`, `UMBRELLA`) and what is solid over a spot (`topAt`, and `spansAt`: the pier's deck and beams with
  room below, its piles solid, from `pileRows()`); `beachMarksView.ts` draws
  them from the same numbers, the umbrellas and their loungers as three instanced
  objects. Change a size in `beachMarks.ts` only; `beach.test.ts` compares drawn and
  solid. Pier and tower are measured in their own frame: `x` ahead, `z` to the right.
- `beach.ts` is the place. `stats` gives `pierX` / `pierZ`, `pierHeadX` / `pierHeadZ` /
  `pierDeck` (the landing mark on the pier's head), `towerX` / `Z` / `Ground`,
  `umbrellas` and `umbrellaX` / `Z` (the first one), `townGround`, `boardwalkZ`,
  `houses`, `houseX` / `Z` / `Top` (the first house), `hotelX` / `Z` / `Top`,
  `hotelPadX` / `Z` (the mark on the hotel's tower), `archX` / `Z` (the middle of the
  way through, at the water), `archCeiling`, `archHeadingDeg` (the way through),
  `stackX` / `Z`, `coveX` / `Z` and `cliffTopX` / `Z` for tests.
- The sea's depth is measured over a 3 km square at 1.5 m a pixel (`depthMapPx`), with
  `depthArea.beyond: 'edge'`: outside the square the depth is that of its nearest edge.
  That is only right because the shore is dead straight and runs east–west out there.
  A coast that turned, or bays beyond the square, would need another answer. The cliffs'
  jag, the cove and the rocks all lie inside the square; a unit test checks it.
- The wave run-up is nothing new: it is the swell itself meeting sand that rises one
  metre in twenty, so the edge of the water moves metres up and back, and it is the
  same for the aircraft and the picture. The lines of surf (`WaterLook.surf`) are foam
  only: they follow the depth of the bed towards the shore and do not move the surface.
  The wet sand is the land's look (`TerrainLook.wet`): darker and shinier below a height.
- Palms are the `Forest` with `kind: 'palm'`: a bare trunk and a shallow dome of fronds,
  solid as that dome (`PALM_DROOP`). They grow by the cover rule like any wood, east of
  `site.woodsDivideX` and not in the town; west of it conifers grow on the cliffs. The
  town's own palms are not the forest's: they stand where `beachTown` puts them.
- Not there yet: a waterfall into the cove, a building on the pier's head, people,
  cars, cyclists, cliffs with overhangs or caves (the land is one height per spot; only
  the rock in the sea has an arch), surf that breaks on rocks.

## City

- `cityPlan.ts` is the town as plain numbers, made from the seed in a few milliseconds:
  road lines (every third an avenue), the blocks between them and what each is (`core`,
  `mid`, `low`, `houses`, `park`, `plaza`), the plots, every building as a box
  (`boxes`) or a house with a pitched roof (`gables`), the trees of the park, the
  gardens and the river banks, the paving, the two bridges, the landmark's spot and the
  highest roof with room for a landing mark (`roofPad`). It also gives the land's
  `TerrainShape`. Its tests go through several seeds.
- The start is at 0, 0 in the middle of the park, facing north up an avenue to the
  centre. The river runs east–west south of the park; bridges run north–south. The town
  stands on dead level ground (`GROUND_M`, 5 m above the river): the land is a `Coast`
  used as a cut across a valley, with `relief` 0 under the town and hills beyond.
- `cityMarks.ts` is the landmark tower and a bridge as plain numbers (`LANDMARK`,
  `BRIDGE`) and what of them is solid; change a size there only.
- `solidGrid.ts` is the spatial grid for collisions: boxes (level, or with a gable) and
  rounds (discs, or domes for tree crowns) sorted into 32 m squares, so `topAt` looks at
  a handful of things, not at six thousand. It is made wider by the aircraft's margin.
  `spansAt` gives the spans over a spot, for boxes with a `bottom` and rounds with a
  `belly` (the underside of a tree's crown). Its `raycast` sees the boxes only;
  nothing flies by it.
- `city.ts` is the place: terrain, river (`Water` with `depthArea.beyond: 'edge'`, right
  because the river is straight), the grid, the view, woods on the hills. `citySolids`
  turns a plan into what is solid. `stats` gives `ground`, `riverZ`, `roofX` / `roofZ` /
  `roofTop`, `bridgeX` / `bridgeZ` / `bridgeDeck`, `landmarkX` / `Z`, `landmarkPadX` / `Z`
  and `landmarkDeck` for tests, and the counts of what is drawn.
- `cityView.ts` draws the plan: every building of one kind of wall is one instance of
  the same unit box (`InstancedMesh`), house roofs and trees likewise, and streets,
  crossings and paving are each one merged mesh. That is what keeps thousands of
  buildings to a few dozen draw calls; do not give a building a mesh of its own.
- `buildingMaterial.ts` makes the windows: a small picture of windows from numbers
  (`windowPixels`: glass, single windows, bands) repeated over the walls by the shader,
  which works out bays and storeys from each box's size so that no window is cut off.
  It hooks into the renderer's shader text like the land's material and throws if a
  marker is gone. Its windows are lit at night (`windowsLit`, `setWindowsLit`); see
  "Night".
- `cityLights.ts` is the city's lamps as plain numbers: where the street lamps stand
  (`streetLamps`, from the roads), their posts as what is solid, and every lamp that is
  lit (`cityLamps`: street lamps, bridge lanterns, the red lights on the landmark and on
  high roofs).
- Streets and paving are paint: flat shapes 4 mm above the land with a polygon offset
  that grows by layer (street, crossing, paving), cut into pieces of 200 m at most.
- A bridge can be flown under, along the river: its deck, rails and lamp posts have
  room below, its piers and abutments are solid down to the bed.
- Without a graphics card the city is drawn at two to three pictures a second.
- For pictures of work in progress on a place this heavy, serve a build
  (`npx vite build --outDir <folder>` and `npx vite preview --outDir <folder> --port 4180`)
  rather than `npm run dev`: the dev server reloads the page on every edit.

## Water

- `sim/src/world/water/waves.ts` is the water as plain numbers: a `WaveSet` is up to six
  sine waves that move the surface (`shape`) and six small ones that only tilt the light
  (`ripples`). `makeWaves(seed, rules)` makes them; `waveHeight` is the sum. A place tunes
  its water with `WaveRules` and a `WaterLook`, never in the shader.
- The same sum is worked out by the graphics card. Its text is `WAVE_HEIGHT_GLSL` in
  `waveShader.ts`, used by the water's shader and by the probe that tests compare with.
  Where each wave is in its swing is worked out in `setWaveTime`, in full precision, and
  handed over ready-made. Change the sum in both places or in neither:
  `sim/e2e/water.spec.ts` compares them on the real graphics card (`__sim.getWater`), and
  that comparison is the step's own goal.
- `Water` (`water.ts`) is a stretch of water: a lake with a rim (`bounds`) or water without
  an end (the sea, whose depth is measured over `depthArea`). It answers `heightAt(x, z, time)` and draws the same surface: rings of points
  round the viewer (`surfaceGrid.ts`), lifted by the waves on the graphics card. Far from
  the viewer short waves are left out of the shape and counted as roughness of the light.
  It frees everything in `dispose()`, the probe included.
- The look is in `waterMaterial.ts`: sky mirrored by angle, the sun's glitter, colour and
  clearness by depth, foam in the shallows, whitecaps on high crests where the look asks
  for them (`whitecaps`), the haze of the place. Depth comes from a
  texture measured once from the bed (`bakeDepthMap`). Its sky, its sun and the light on
  it come from the light of the moment (`setWaterLight`): a place hands `frame.light` on
  in `water.update(time, camera, light)`. Until then it shows a clear morning.
- Everything on the water moves with simulated time (`FrameState.simTime`), never with real
  time, so pictures of it are repeatable.
- The noise patterns drift as "turns" (`DRIFT` in `water.ts`): each is wrapped back to 0
  at a whole turn, which the repeating noise does not show. The shader may add a drift
  whole or in whole multiples only; a part of one (`* 0.3`) jumps at every wrap. Something
  slower gets its own speed in `DRIFT` and its own uniform, as `uCapDrift` has.
- A place with water implements `waterAt` (and `probeWater` for the tests); `main.ts` hands
  it to the flight. The flight model ends the flight when the aircraft is at or below the
  surface where the water is deeper than `CRASH_CHOSEN.waterDepth`: phase `crashed` with
  `inWater` set, it sinks to the bed, and is put back at the start after the usual delay.
  The event is `inWater`.
- A test that needs the aircraft over water must put it there for real (fly it, or use
  `createFlyingState(height, { x })`): a state copied to another spot still holds its old
  position and flies back to it.
- Not there yet: the real scenery mirrored in the water, a splash, shadows on the water
  (the aircraft's or any other; the water has its own shader), waves that turn towards a shore, steepen and break as waves do.

## Sky and time of day

- `sky/sunPosition.ts` is where the sun (and the moon) stand, from hour, day of the year
  and latitude. Hours are local sun time: the sun is highest and due south at 12:00. No
  time zones. `sky/timeOfDay.ts` has the clock (`DayClock`), the six moments
  (`TIME_PRESETS`: most are named after the sun's height, so their hour moves with the
  date) and the time speeds. Without anything asked for it is 10:00 on 21 June at 45°
  north and the time stands still.
- The clock moves only in the loop's simulation step, by simulated time. Never by real
  time: pictures and flights must stay repeatable.
- `sky/skyModel.ts` makes the light of a moment (`SceneLight`) from the sun's height and
  the place's `LightingProfile`, which describes the place's clear day. With the sun
  above 20° the light is exactly the profile; below, the curves at the top of that file
  take over (sun strength and colour, horizon, zenith, glow, light from the sky,
  exposure). Tune a time of day there; tune a place's day in its profile.
- `main.ts` makes the light again whenever the clock or the place has changed, gives it
  to the stage (`applyLight` in `core/baseScene.ts`: sky dome, haze, sun, light from the
  sky), sets the renderer's exposure, and hands it to the place (`FrameState.light`).
- `sky/skyDome.ts` is the drawn sky: a dome round the camera, drawn first. Its colour at
  the horizon is the colour of the haze, and it goes through the same tone mapping as
  everything else. `scene.background` is not used.
- Shadows (`core/sunShadows.ts`): four shadow maps (`CASCADES`) of 16 m, 180 m, 1.3 km
  and 7.2 km. The first follows the spot where the aircraft's own shadow falls, the
  others what the camera looks at. Each is a `DirectionalLight` (`sun-0` to `sun-3`).
  `installSunCascades` replaces the part for directional lights in the renderer's shared
  shader text so that they count as one sun: the light once, the shadow from the first
  map that holds the spot. It throws if that text has changed, for example after an
  update of Three.js.
- So every directional light in the scene is the sun. Never add another one: it would
  be taken for one more shadow map of the sun. Moonlight uses these same lights (see
  "Night").
- The two widest maps hold a great deal of land and are costly, so they are drawn again
  only when the view has moved a good way (12 % of the map's half width) or the sun has
  moved, at most every 6th and 12th picture and never both for the same picture, and
  after 90 and 360 pictures in any case, for land and trees that have arrived since. A
  map is moved only when it is drawn. With no sunlight nothing is drawn into the maps.
- The two near maps are drawn for every picture of a flight. While the flight stands
  still (paused, a list open: the same simulated time, `ShadowAim.moment`) and a map is
  where it was, it is left alone, and drawn again every 30th picture all the same.
- `refreshAll()` has every map drawn with the next picture: `reset`, `setCamera`,
  `setTime`, a place that has just loaded, and `__sim.step(0)`. That last one is the way
  a test asks for a picture with every shadow where it belongs; take a reference picture
  only after it. `__sim.step(n)` with ticks draws as the flight would (`refreshDue()`:
  the near maps, and a wide one only if it no longer fits), which is far less to draw.
- Without a graphics card a picture by day takes about 40 % longer than one at night
  (test field 107 ms against 76 ms, mountains 367 ms against 258 ms). That is the
  shadow looked up for every pixel, not the drawing of the maps: drawing fewer maps
  made nothing measurably faster there. It is why browser tests have long time limits.
- GitHub's test machines run a heavy browser test about six times slower than a cloud
  session does (its report, kept when a run fails, lists the times). Two tests side by
  side on one machine also take the processor from each other. So each machine there
  runs one test at a time, and a test of a heavy place has 360 s.
- Into the widest map only what is marked with `castsFarShadow(object)` is drawn: the
  land, buildings, the landmark, lighthouse and ship. A tree or an umbrella is smaller
  than a pixel of it. Mark a new thing that is big enough to shade land a kilometre off.
- `getStats()` counts the shadow maps too. The view by itself is what is counted when
  nothing lights the land (blue hour, or a night without a moon); an ordinary picture by
  day or by moonlight adds the two small maps (city: 350,000 triangles by
  itself, 680,000 with them), and a picture with all four is the costliest there is
  (1.4 to 1.8 million). The "from high up" tests of Beach, City and Ocean check both.
- The sunlight never comes in flatter than 0.7° (`sunlightDirection`) and is gone 0.8°
  below the horizon; the sun's disc and the glitter on water use the true direction.
- The time of day panel is `ui/timeMenu.ts` (key L, or the time in the corner). While it
  is open it takes the keyboard and the simulation waits, but the view is drawn, so the
  light changes as the slider moves. It sets the hour and the time speed only.
- Stars, the moon and its light, lamps and automatic exposure: see "Night". Clouds, haze
  and fog: see "Weather and wind".
- A picture test of a time of day: `__sim.setTime(...)`, then the picture; see
  `sim/e2e/sky.spec.ts`. The same file checks a shadow by reading the brightness of the
  middle of the picture right after drawing.

## Weather and wind

- `sky/wind.ts` is the wind as plain numbers: a `Wind` (speed 10 m above the ground, the
  bearing it comes from, how gusty it is, a seed) and `windAt(wind, height, time)`, the
  air's velocity at a height and a moment. It is stronger higher up (`WIND_PROFILE`), and
  gusts are a few slow sines of simulated time, so the same flight meets the same wind.
- The flight takes the wind as a last argument (`stepDrone(..., wind)`; `Simulation.wind`).
  Drag is measured against the air. The controller keeps an estimate of the wind and leans
  against it, up to `WIND_CHOSEN.strongWindTilt` (35°) in every flight mode, so the
  aircraft holds its place up to `WIND_HOLD_LIMIT` (about 19 m/s) and drifts above it.
  In still air the flight is bit for bit what it was. Wind numbers are tuned in
  `WIND_CHOSEN` in `air2s.config.ts`.
- `state.windFelt` is the wind of the last few seconds and `state.windLevel` what is
  warned of (`none`, `high` from 8 m/s, `tooStrong` when the tilt is used up), only in
  powered flight off the ground. The events are `highWind`, `windTooStrong`, `windEased`;
  the display shows a badge (`data-hud="wind"`).
- A hover holds a spot: an aircraft blown off it flies back to it at the pace of position
  hold once the wind lets it. A test that wants it to stay where it was blown to has to
  move the sticks.
- `sky/weather.ts` is the five kinds of weather as plain numbers (`WEATHERS`): wind,
  how far one sees, how much of the sunlight is left, the veil over the sky, the cloud.
  `sceneLight(sun, profile, night, weather)` makes the light from them. Clear changes
  nothing at all, so every picture and test of a clear day is what it was. Tune a kind of
  weather in `weather.ts`, never in a shader.
- The clouds are one level sheet drawn by the sky's shader (`skyDome.ts`): noise that
  repeats, thresholded by the cover, hiding sun, moon and stars. They drift by simulated
  time (`cloudDrift`, handed over for every picture) and cast no shadows on the land.
- Haze and fog are the renderer's distance haze with a nearer end, the same everywhere:
  fog has no top to climb out of. The camera's far limit comes in with it, so in fog
  nothing beyond is drawn.
- The renderer mixes haze in after tone mapping, the sky is drawn through it. So in
  weather that veils the sky the haze is given the sky's colour as it is shown
  (`applyHaze`, `sky/toneMap.ts`, by `SceneLight.hazeAsSky`), for every picture at its own
  exposure; a browser test compares fogged land with the sky. On a clear day the haze is
  left as it always was, a little bluer than the sky at the horizon.
- By night the weather gives the land less light, not more: there is no sunlight for
  cloud to scatter (`SCATTER_FROM_DEG` in `skyModel.ts`).
- The weather is chosen in the time of day panel (keys C H O W F) and named in the corner
  label; `main.ts` keeps it across places. A wind set by hand (`?wind=`, `setWind`) stays
  when the weather changes.
- Picture tests of weather keep the wind off (`setWind({ speed: 0 })`): a leaning aircraft
  tilts the picture. See `sim/e2e/weather.spec.ts`.
- Not there yet: water, trees and whitecaps that follow the wind; shadows of clouds; rain;
  fog with a top; turbulence behind buildings and hills.

## Night

- The light that casts shadows is `SceneLight.lightDirection` / `lightColor` /
  `lightStrength`: the sun by day, the moon once the sun is 4° to 9° below the horizon
  (`lightFrom` says which, or `none`). The stage, the shadow maps and the water all use
  it. The sunlight is gone 0.8° below the horizon, so sun and moon never light together.
- The moon's place and phase come from `sunPosition.ts`. The phase follows the date:
  the default date has a moon at the Night moment; `?date=1-6` is a new moon, the night
  for a test that wants no light at all.
- The sky dome draws the stars (worked out in its shader, turning about the pole by
  `starsTurn`) and the moon (a disc lit from where the sun is). Nothing else is drawn
  for them.
- `SceneLight.lamps` says how far lamps are switched on: 0 by day, 1 in the dark, in
  between from the sun 1.5° up to 4° down. Everything artificial follows it; windows
  follow the clock as well (`FrameState.hour`).
- A lamp is a plain record (`Lamp` in `core/lamps.ts`): where, colour, size, and
  optionally flashing (`period`, `lit`, `phase`), turning beams (`beam`, the lighthouse)
  and a pool of light on the surface below (`pool`). `Lamps` draws a list of them: all
  as glowing points in one draw call, all pools in another. A place makes its list in
  its plain-number file and updates the set with `update(simTime, light.lamps)`.
- No lamp is a real light: it lights nothing but its pool. Never add a point or spot
  light for a lamp; it would cost every pixel of every material. A pool is a flat disc,
  so it must fit the surface it lies on (the pier's pools lie on the planks).
- Lamps flash and beams turn by simulated time, like everything else that is drawn.
- `Lamps.dispose()` frees a set. A view that makes lamps frees them itself; `disposeTree`
  would free their points but not what the pools keep besides.
- The aircraft's lights are `drone/droneLights.ts`, from `LIGHTS_CHOSEN` in
  `air2s.config.ts`: red in front and blinking green behind, lit by day too, and the
  light underneath, on in the dark below 5 m while the motors run. Its pool lies on the
  land, the roof or the water below the aircraft.
- Automatic exposure (`sky/exposure.ts`, `core/exposureMeter.ts`): the view is drawn
  small (64 × 36 pixels) into a corner of the canvas at the exposure of the time of day
  and measured; only a view much darker or much brighter than usual is corrected, in
  steps and within limits. While flying it is measured every twentieth picture and the
  exposure follows smoothly; a picture asked for by the test hook is measured and
  corrected at once. So the same view always gets the same exposure, and by day the
  places look as their profiles say.
- The measuring picture is an ordinary picture: shadow maps that are due are drawn for
  it, and the real picture finds them drawn. `getStats()` reports the counts of one
  picture with its shadow maps, measuring left out (`renderer.info.autoReset` is off and
  `main.ts` resets the counts itself). Draw nothing with the renderer outside
  `drawPicture` without thinking of those counts.
- Whatever keeps a size on the screen (lamps) must take the height of the picture from
  the renderer's current viewport, not from the canvas: in the measuring picture it
  would otherwise be twenty times too big and fool the meter.
- At night a place's picture has the moon's shadows in it. The view by itself (no
  shadow map) is counted at blue hour, when neither sun nor moon lights the land; the
  "from high up" tests do that.
- Lamps glow beyond their outlines only with post-processing (High and Ultra).
- Not there yet: lamps that light walls and things.

## Sound

- All sound of the flight is generated in code; there are no sound files for it. (The
  one exception is the voice of the film "How to fly"; see "Welcome screen and the film".) `sim/src/audio/soundModel.ts`
  works out from the simulation state what should be heard (motor notes, loudness, rushing
  air, tones for flight events) and is plain, unit-tested code. `audioEngine.ts` plays it
  with Web Audio and only adds the smooth changes. Sound never changes the simulation.
- Browsers allow sound only after a key press or a click, so the engine starts on the
  first one. It is silent while paused, while muted and while the page is in the background.
- Nobody can listen in a headless session. Check sound by measuring it:
  - `__sim.getAudio()` gives what the engine aims for and, once sound runs, the loudness
    and the strongest frequency measured at the output (see `sim/e2e/audio.spec.ts`).
  - With `npm run dev` running, `node scripts/render-sound.mjs flight.wav` renders a
    scripted flight to a sound file and prints its loudness and strongest note second by
    second. Send the file to the owner to listen to; that is the "screenshot" for sound.
    `node scripts/render-sound.mjs places.wav places` renders the surroundings alone,
    eight seconds each of six places and moments.
- A new sound belongs to the step that brings the thing it is for. The battery's
  warnings and the return to home have their tones (`toneForEvent`); the obstacle
  sensors beep (`audio/obstacleBeeps.ts`). The rushing air follows the speed through
  the air, so a hover in wind is heard.
- The surroundings (`audio/ambience.ts`, plain numbers): every place has an
  `AmbienceProfile` in `AMBIENCE` (how much air, birds, gulls, crickets, town hum, and
  which kind of water). `ambienceFrame(profile, input, time)` makes what is heard where
  the listener is, from its height above the surface, the distance to the nearest water
  (`nearestWater`, which asks the place's `waterAt` below and on rings round the spot),
  the wind's speed there, how dark it is (`light.lamps`) and the distance from the
  start. Tune a place in `AMBIENCE` and the rest in `AMBIENCE_TUNING`.
- The listener is the camera. `main.ts` works the surroundings out for every picture
  (the water only every tenth) and hands them to `audio.update(frame, when, around)`,
  which steers three layers of noise: wind, water and the town's hum.
- Birds, gulls and crickets are single calls: `AmbientLife.due(simTime, lively)` says
  which are due, by simulated time and the seed; `audio.playAmbient(call)` plays one.
  They are counted in `ambientCalls` / `lastAmbient`, not in `tonesPlayed`. None are
  due while paused.
- Spoken messages (`audio/spokenPrompts.ts`): `promptForEvent(event)` has the words for
  a flight event, or null for one that is not spoken; a new event type must be given a
  case there (the switch is checked to be complete). `Speaker` decides what is really
  said (not before the first key press, not while muted, paused or hidden; a warning
  cuts in; nothing queues up) and is tested with a stand-in for the voice.
  `browserSpeech()` wraps the browser's speech synthesis, the one sound here that is
  not made in code: it cannot be rendered or measured, and the voice is the machine's.
- Headless Chromium has the speech interface but no voices. Browser tests put a made-up
  voice in place before the page loads (`fakeVoice` in `sim/e2e/audio.spec.ts`) and
  read what it was asked to say. Nothing is said or sung while paused, so those tests
  run in real time.
- The sound label reads `Sound on · M to mute · voice on · comma to change` where the
  browser can speak (`soundLabelText`).
- Not there yet: cars, people and the ship as sounds; echoes; wind in trees; sound from
  a direction (only the calls are placed left or right); the voice in a video.

## Performance and releases

- `node scripts/profile-places.mjs [medium|high]` (inside `sim/`, against
  `npx vite preview --port 4180`) measures every place: code fetched, time until ready,
  draw calls, triangles, memory and the cost of one step of the simulation. Its table is
  `docs/PERFORMANCE.md`; measure again and renew it when a place gets heavier.
- Only the counts and the simulation's cost mean anything without a graphics card. Never
  write a frame rate into the report from a headless session.
- The version is `version` in `sim/package.json` (and `package-lock.json`); it shows on
  the welcome screen and is part of the service worker's version. A release gets an
  entry in `CHANGELOG.md`, and the guide's first lines name the version.
- `docs/USER_GUIDE.md` is the guide for the pilot. What it says must stay true: when a
  key, a setting or a message changes, change the guide with the README.

## Picture tests

Some browser tests compare the 3D view with a reference picture (`toHaveScreenshot`), for
example `sim/e2e/camera.spec.ts` and `sim/e2e/gimbal.spec.ts`. They hide the text overlays
first and allow at most 100 pixels to differ. The comparison has to be that strict: the
scene is mostly flat sky and ground, so even a clearly different view changes well under
1 % of the pixels.

- When such a test fails, look at the actual picture before anything else. If the view
  changed by mistake, fix the code.
- The tests hide everything on top of the 3D view with `visibility: hidden` on `#hud` and
  the other overlays (`#time-label`, `#time-menu`, `#quality-label`, `#quality-menu`, `#avoid-label`,
  `#limit-label`, `#auto-label`, `#mission-label`, `#mission-overlay`, `#mission-menu`, `#map-label`, `#minimap`, `#replay-bar`, `#flight-log`, `#tutorial`, `#settings-label`, `#settings-menu`, `#welcome`, `#howto-film` and `#camera-overlay` among them; a new overlay has to be
  added to the list in every spec). An element that sets its own `visibility` stays visible and ends up
  in the pictures, so show and hide parts of an overlay with `hidden` or `display`.
- Only when the view was meant to change, renew the references inside `sim/` with
  `npx playwright test --update-snapshots=all`, look at every new picture, and commit them.
- After a change that should alter a view, check that the old reference really fails
  before renewing it. If it still passes, the test is not looking at what changed.
- Keep everything in a pictured scene dependent only on simulation state and simulated
  time, never on real time; otherwise the picture is different on every run.
- Pictures of generated land are taken only when the land has settled; see "Terrain".

## Working rules

- One step per session, and only the step the user names. Work that belongs to a later
  step gets a `TODO(step-XX)` comment, not an implementation.
- The decisions in `docs/PLAN.md` section 2 are settled. Raise a concern before changing one.
- A step is finished only when lint, type-check and tests pass, the app starts in
  headless Chromium, and screenshots of the change have been shown to the user. The user
  checks work by trying it, not by reading code.
- After a step: tick it in `docs/PLAN.md`, add a decision-log line for anything decided,
  and update this file if commands or folders changed.
- Say plainly what could not be verified. Anything that needs the real controller is a
  hardware test for the user; give a numbered checklist.

## Code conventions

- Units are metres, seconds and radians in code; degrees only in UI and config.
- Three.js axes, Y up. Heading 0° is north, which is −Z.
- The simulation runs at a fixed 120 Hz step and is deterministic: same seed and inputs
  give the same flight. Rendering interpolates and never changes simulation state.
  State changes only inside `Simulation.step`; drawing reads `Simulation.interpolate`.
- Flight code depends on `ControlFrame`, never on a specific input device. A device is a
  `ControlSource` that reports the two physical sticks; `InputManager` does stick mode,
  deadzone and expo. A flight stick reports its controls in the form of stick mode 2 and
  says so (`stickMode`), and says which of the four flight controls it has (`provides`).
- Every environment implements the `Environment` interface and frees everything in
  `dispose()`; see "World".
- All Air 2S numbers live in `sim/src/drone/air2s.config.ts`: published values with their
  source in `AIR_2S_SPECS`; chosen and tuned values (not published) separately in
  `CINE_CHOSEN`, `MODE_TUNING`, `FLIGHT_PROCEDURE`, `CRASH_CHOSEN`, `BATTERY_CHOSEN`,
  `RTH_CHOSEN`, `SENSING_CHOSEN`, `LIMITS_CHOSEN`, `SIGNAL_CHOSEN`, `AUTO_CHOSEN`, `CAMERA_CHOSEN` and `PROPULSION_CHOSEN` (motor speeds, for the sound). Flight feel is changed there, never in `flightModel.ts`.
- What the aircraft is doing is its flight phase (motors off, idle, taking off, flying,
  landing, returning, crashed). An automatic flight is not a phase; see "Automatic
  flights". `sim/src/drone/flightPhase.ts` decides the phase from sticks and
  buttons; `flightModel.ts` moves the aircraft for that phase and decides what touching
  the world does.
- The aircraft state is `DroneState` in `sim/src/drone/droneState.ts`. `y` is the height of
  its underside in the world, so on the test field 0 means standing on the ground, and
  standing on something it equals `groundY`. Heading 0 is north and grows turning
  right; it is not wrapped at 360°. Positive pitch is nose down, positive roll is right
  side down.
- World content is procedural and seeded. No DJI logos, artwork or copied screen designs.
- The aircraft shape is built in code in `sim/src/drone/droneModel.ts`. The views are in
  `sim/src/camera/cameraRig.ts`; a camera reads the aircraft's pose and never changes the
  simulation.
- The camera gimbal is part of the simulation state (`gimbalTilt` in `DroneState`, moved by
  `sim/src/drone/gimbal.ts`). Its tilt is measured against the horizon: 0 is level, −90°
  is straight down. The drone camera view and the model's camera pod both read it.
- For the camera tilt, whatever was done last counts. Turning the dial takes over from a
  shortcut (level, straight down). A shortcut pressed while the dial is turned overrules
  the dial until the dial has been let go (`gimbalDialOverruled`). That matters because a
  dial is often still turned when a shortcut arrives: from the keyboard it takes about a
  tenth of a second to spring back after R or F is let go.
- The flight display is `sim/src/ui/hud.ts`. It only shows numbers that `hudValues`
  (`sim/src/ui/hudValues.ts`) reads off the simulation state, and every value carries a
  `data-hud` name that browser tests read (see `sim/e2e/hud.spec.ts`). The home point and
  the flight time are in `DroneState` (`sim/src/drone/flightRecord.ts`).
- Messages to the pilot come from flight events: `Simulation` reports what happened in a
  step (`sim/src/drone/flightEvents.ts`), `sim/src/ui/flightMessages.ts` has the words.
  Events are a report and never change the flight. Messages live in simulated time.
- Do not draw long lines with line geometry (`GridHelper`, `Line`, `LineSegments`): the
  software renderer misplaces lines that pass behind the camera. Use textures or meshes.
- Secrets (the DJI app key) come from a local file or CI secret and are never committed.

## Controller check (Step 04)

The Smart Controller is no longer planned (2026-12-12), so nothing here is being worked
on. The page and the app are still built, tested and published; keep them passing, or
ask the owner before removing them.

- `docs/CONTROLLER_CHECK.md` is the checklist the owner follows with the real controller.
  Keep it in step with the app and the page whenever a button or a text changes.
- `sim/public/controller-check.html` is published next to the simulator. It is written by
  hand in old-style JavaScript (ES5) because it is also opened in the controller's own,
  years-old browser; it is excluded from Prettier, and `sim/src/controllerCheckPage.test.ts`
  fails if newer syntax slips in. Its browser tests are `sim/e2e/controllerCheck.spec.ts`.
- The page and the app share the ids of the Bluetooth test service and the layout of the
  20-byte test packet (`rc-probe/.../TestPacket.kt`). Both sides test the same reference
  packet; change them together.
- In the app, what a probe found is plain data (`Findings.kt`) and a function turns it
  into the verdict. Keep Android calls out of those functions so they stay unit-tested.
- The DJI app key is the repository secret `DJI_APP_KEY`. An app built with it contains
  the key and is never put on the public site; `deploy.yml` publishes only the small build.

## Safety

A DJI controller (the RC-N1 by cable, as much as the Smart Controller) always commands a
linked, powered-on drone, whatever it is plugged into. Hardware tests are run with the
drone switched off, and every checklist says so.
