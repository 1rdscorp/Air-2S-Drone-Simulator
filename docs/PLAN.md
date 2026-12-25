# Air 2S Drone Simulator — Project Plan

This file is the single source of truth for the project: what we build, the decisions
already made, and the numbered steps. Each step is small enough for one work session.
The prompts that run the steps are in [PROMPTS.md](PROMPTS.md).

---

## 1. What we are building

A 3D flight simulator of a DJI Air 2S-class camera drone. It runs in the Chrome browser
on a PC or laptop. You fly the drone on the screen with the keyboard, a gamepad, a flight
stick, or the Air 2S's own controller, the **DJI RC-N1**, plugged in by USB cable.

The plan began with a real **DJI Smart Controller** linked over **Bluetooth**. The owner
dropped that on 2026-12-12: they will not use the Smart Controller. Everything about it
(Milestone 4, the rest of Step 04, section 3) is skipped and kept here only as a record.

Must-haves:

- A drone that behaves like an Air 2S: Cine / Normal / Sport modes, published speeds,
  3-axis gimbal, battery, Return-to-Home, obstacle sensing.
- ~~Control from the DJI Smart Controller over Bluetooth.~~ Dropped on 2026-12-12. The
  aircraft is flown with keyboard, gamepad, flight stick or the DJI RC-N1 by cable.
- Four switchable 3D environments: **mountains, city, ocean, beach**.
- Lighting with a full **day / night** cycle, plus weather.
- Built in small steps, each one working and tested before the next starts.

Not in version 1: multiplayer, VR, real-world map data, a phone build, a copy of the
DJI Fly screen design.

After version 1 (Milestone 7): more aircraft to fly in the same places — an FPV drone, an
airplane and a helicopter.

---

## 2. Decisions already made

Change these first if any of them is wrong — everything else depends on them.

Decision 3 was dropped by the owner on 2026-12-12 (no Smart Controller); with it the
`rc-bridge/` app of decision 6 will not be built.

| #   | Decision                 | Choice                                                                                                    | Why                                                                                                                                               | Alternative                                                                                                             |
| --- | ------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1   | Platform                 | Web app: TypeScript + Three.js + Vite, in Chrome                                                          | No install. Web Bluetooth is built in. An AI coding session can build _and_ test it (headless Chromium). Runs on Windows, macOS, Linux, ChromeOS. | Unity or Godot: higher graphics ceiling, but cannot be built or tested in a cloud session and needs a Bluetooth plugin. |
| 2   | Where the simulator runs | PC / laptop (or a TV connected to it)                                                                     | "Drone on the screen", strong GPU.                                                                                                                | On the controller's own screen: weak GPU, old Android.                                                                  |
| 3   | Controller link          | A small Android "RC Bridge" app on the Smart Controller sends stick data over Bluetooth LE to the browser | The controller is not a Bluetooth gamepad by itself (section 3).                                                                                  | See the fallback ladder in section 3.                                                                                   |
| 4   | World content            | Procedural (generated from a seed)                                                                        | No licence problems, small download, easy to vary.                                                                                                | Bought or hand-made 3D assets.                                                                                          |
| 5   | Flight physics           | Our own flight model, no physics engine                                                                   | A camera drone is driven by its flight controller; a small custom model is simple, deterministic and testable.                                    | Rapier / cannon-es rigid bodies.                                                                                        |
| 6   | Repository layout        | `sim/` (web app), `rc-bridge/` (Android app), `docs/`                                                     | Two apps, one shared protocol document.                                                                                                           | —                                                                                                                       |

---

## 3. Controller reality check (the biggest risk)

**Not pursued any further (2026-12-12): the owner will not use the Smart Controller.**
What follows is the record of what was found out.

### What is known (checked November 2026)

- The Smart Controller (model RM500) is an Android 7.1 device with Wi-Fi, Bluetooth 4.2,
  a 5.5" 1080p screen and HDMI output. DJI's FAQ says third-party apps can be installed
  (there are no Google Play services).
- I found **no** DJI document or reliable report that it can act as a standard Bluetooth
  gamepad. DJI support has said its own DJI Flight Simulator is the only simulator tested
  with this controller.
- DJI Mobile SDK v4 for Android added Air 2S support in v4.16 (December 2021). Its
  remote-controller "hardware state" callback reports both sticks (range −660…660), the
  dials and the buttons. An app running on the controller can read them.
- Web Bluetooth works in Chrome and Edge on Windows, macOS, ChromeOS and Android. It does
  **not** work in Firefox or Safari (so no iPhone / iPad). It needs HTTPS or `localhost`.

Added while preparing Step 04 (web search and DJI's published sample code; nothing here
was tried on the hardware):

- The SDK has a real "only the remote controller is connected" state: DJI's sample app
  shows it when the aircraft is off. Whether stick values arrive in that state is not
  documented anywhere I could find; the probe has to show it.
- SDK 4.18 (October 2024) is the last v4 release. Registering an app needs internet once,
  and DJI's flight app must be force-stopped first, or it keeps the controller for itself.
- Apps are installed on the controller from its own browser or from a microSD card.
  Reports disagree on whether its Android is 32 or 64 bit, so the app is built for both.
- Community tools read the sticks of the newer DJI RC over Wi-Fi from an undocumented
  service, at about 9 values per second, and report that newer firmware closes it. Too
  slow and too fragile to build on; noted only for completeness.
- DJI Flight Simulator uses the Smart Controller over the USB-C cable. One user reports
  that it then appears to the PC as a serial (COM) port; nobody reports a game controller.

### The design that follows

```
 DJI Smart Controller (Android 7.1)                  PC / laptop (Chrome)
┌──────────────────────────────────┐              ┌───────────────────────────────┐
│ RC Bridge app                    │  Bluetooth   │ Simulator web app             │
│  DJI Mobile SDK v4 ─► sticks,    │  LE (GATT    │  Web Bluetooth ─► input layer │
│  dials, buttons ─► 20-byte packet│ ───────────► │  ─► flight model ─► 3D scene  │
│  50 times per second             │  notify)     │                               │
└──────────────────────────────────┘              └───────────────────────────────┘
```

### What is not known yet — answered by Step 04

1. Does the SDK deliver stick values while the drone is powered **off**? (Expected yes:
   the SDK has an "only remote controller connected" state. Not confirmed on this hardware.)
2. Does the RM500's Bluetooth chip support BLE _peripheral_ mode (advertising)? Android 7.1
   has the API, but support depends on the hardware.
3. Are the sticks perhaps visible to Android as a normal input device? Unlikely, but if
   yes the bridge app needs no DJI SDK at all.

### Fallback ladder (first one that works wins)

| Order | Link                       | Controller side                    | Simulator side                             | Note                                                                                                                                                                                                                   |
| ----- | -------------------------- | ---------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Bluetooth LE               | GATT server in the bridge app      | Web Bluetooth                              | Preferred.                                                                                                                                                                                                             |
| 2     | Bluetooth Classic (serial) | RFCOMM server in the bridge app    | Web Serial over Bluetooth (Chrome desktop) | Still Bluetooth. Chrome and Edge 117 or newer on a PC; the controller has to be paired with the PC first.                                                                                                              |
| 3     | Wi-Fi                      | WebSocket server in the bridge app | `WebSocket` to the controller's IP         | Lowest risk, not Bluetooth. A page loaded over https may not open a plain connection to a device on the home network, so with this link the simulator has to be opened from `localhost` instead of the published site. |
| 4     | USB cable                  | none                               | Web Serial + DJI's serial protocol         | Community tools do this for the RC-N1; unconfirmed for the RM500.                                                                                                                                                      |

If the sticks cannot be read at all, the simulator still works with any standard gamepad.

### Safety rule

The Smart Controller always commands a linked, powered-on drone, whatever app is on its
screen. **Simulator sessions are flown with the real drone switched off.** The bridge app
shows a full-screen warning whenever it detects an aircraft.

### If your controller is a different model

DJI RC Pro and DJI RC (the newer screen controllers) run newer Android versions and may
allow a simpler link. Say which model you have when running Step 04.

---

## 4. Architecture

### Simulator modules (`sim/src/`)

| Module    | Job                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/`   | Game loop (fixed 120 Hz simulation step, interpolated rendering), event bus, settings, URL parameters, test hook.                                       |
| `input/`  | Control sources (keyboard, gamepad, Bluetooth bridge, mock), stick-mode mapping, deadzone, expo. Produces one `ControlFrame` per step.                  |
| `drone/`  | Flight model, flight controller (modes, take-off / landing states, RTH), battery, obstacle sensing, gimbal. All Air 2S numbers live in one config file. |
| `world/`  | `Environment` interface, world manager (switching, loading, cleanup), terrain engine, water, the four environments, collision queries.                  |
| `sky/`    | Time of day, sun and moon, sky dome, stars, lights, shadows, fog, weather, wind.                                                                        |
| `camera/` | Gimbal (FPV) camera, chase camera, free spectator camera.                                                                                               |
| `ui/`     | HUD, menus, settings, connection screens. Original design; no DJI logos or artwork.                                                                     |
| `audio/`  | Motor, wind, warnings, ambient sound.                                                                                                                   |

### The contracts between modules

These two interfaces let the steps stay independent. Steps may extend them but should not
break them.

```ts
// input/ — what the flight controller receives every simulation step
interface ControlFrame {
  t: number; // ms timestamp of the sample
  roll: number;
  pitch: number; // -1..1 after mapping, deadzone, expo
  yaw: number;
  throttle: number; // -1..1
  gimbal: number; // -1..1 gimbal dial deflection
  mode: "C" | "N" | "S"; // Cine / Normal / Sport
  buttons: Record<ButtonId, boolean>; // rth, pause, record, shutter, c1, c2, ...
  connected: boolean; // false => failsafe behaviour
}
interface ControlSource {
  readonly id: string; // 'keyboard' | 'gamepad' | 'ble-bridge' | 'mock'
  readonly label: string; // name shown to the pilot
  readonly connected: boolean;
  readonly deadzone: number; // stick travel around the centre that counts as zero
  poll(now: number): RawControls | null; // the physical sticks, before mapping
}

// world/ — what every environment must provide
interface Environment {
  readonly id: "test" | "hills" | "mountains" | "city" | "ocean" | "beach";
  readonly name: string; // name shown to the pilot
  load(ctx: WorldContext): Promise<void>; // build the scenery under ctx.root
  update(frame: FrameState): void; // every drawn frame: simulated time, camera, aircraft
  dispose(): void; // free every geometry, material, texture
  heightAt(x: number, z: number): number; // ground, roof or water surface
  raycast(origin: Vec3, dir: Vec3, maxDist: number): Hit | null;
  readonly spawn: { position: Vec3; headingDeg: number };
  readonly lighting: LightingProfile; // per-environment sky / fog tweaks
}
```

### Conventions

- Units: metres, seconds, radians inside the code; degrees only in the UI and config.
- Axes: Three.js default, Y up. Heading 0° = north = −Z.
- The simulation is deterministic: same seed and same inputs give the same flight.
- URL parameters make any view reproducible, e.g. `?env=city&time=21.5&seed=7&quality=low`.

### Testing

- **Unit tests (Vitest):** flight model, input mapping, protocol codec, terrain maths.
- **Smoke tests (Playwright, headless Chromium):** the app loads, no console errors,
  screenshots of the changed feature.
- **Hardware tests:** short checklists that you run with the real controller (Steps 04, 22–25).

### Performance targets

60 frames per second at 1080p on a mid-range laptop with the Medium quality preset.
First load under 10 MB. Each environment loads in under 5 seconds.

---

## 5. Air 2S reference numbers

All of these live in `sim/src/drone/air2s.config.ts`, each with its source. They were
checked in Step 05 through web search of DJI's support page, product page and user manual;
the pages themselves could not be opened from the build session.

| Value                | Cine (C)      | Normal (N)               | Sport (S) |
| -------------------- | ------------- | ------------------------ | --------- |
| Max horizontal speed | 5 m/s         | 15 m/s                   | 19 m/s    |
| Max ascent speed     | not published | 6 m/s                    | 6 m/s     |
| Max descent speed    | not published | 6 m/s                    | 6 m/s     |
| Max yaw rate         | 60°/s         | 90°/s                    | 250°/s    |
| Max tilt angle       | not published | 25° (35° in strong wind) | 35°       |

| Value                     | Number                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| Max flight time (no wind) | 31 min                                                                                             |
| Max hover time            | 30 min                                                                                             |
| Max wind resistance       | 10.7 m/s                                                                                           |
| Take-off weight           | 595 g                                                                                              |
| Size unfolded             | 183 × 253 × 77 mm                                                                                  |
| Camera field of view      | 88° (22 mm equivalent, f/2.8)                                                                      |
| Gimbal tilt range         | −90° to 0°, extended to +24°; up to 100°/s                                                         |
| Obstacle sensing          | forward 0.38–23.8 m, backward 0.37–23.4 m, upward 0.34–28.6 m, downward 0.1–8 m; none to the sides |
| Battery                   | 3500 mAh, 11.55 V, 40.42 Wh                                                                        |
| Max flight distance       | 18.5 km                                                                                            |

Not published, so tuned by feel and by tests: how quickly the aircraft tilts, accelerates,
brakes and turns in each mode, and the air drag. The drag value was chosen so that the
published tilt limits and top speeds agree with each other.

Chosen in Step 06, because DJI publishes nothing for them: Cine mode climbs and descends at
2 m/s and tilts at most 12°. Take-off height (1.2 m), landing speeds and the hold times for
starting and stopping the motors are also chosen values; see `FLIGHT_PROCEDURE` in the
config file.

Chosen in Step 26: the battery warnings (low at 20 %, landing at 10 %) and everything
about the power the aircraft draws except the three published figures it is fitted to
(`BATTERY_CHOSEN`). The return to home's numbers (100 m, 12 m/s, 50 m and 5 m, 3 m/s
and 2 m when near) are the ones the manual is known for, but the manual could not be
opened from the build session, so they count as chosen until someone has checked them
(`RTH_CHOSEN`). The 10 seconds of the low-battery countdown are from the manual.

---

## 6. Roadmap

36 steps in 7 milestones (35 planned at the start, and 09a added later). Steps 01–20 need no DJI hardware. Tick a step when it is done
and add a line to the decision log (section 9) if something changed.

### Milestone 0 — Foundation

- [x] **01 — Project scaffold**
  - Build: `sim/` with Vite, TypeScript (strict), Three.js; ESLint, Prettier, Vitest;
    one Playwright smoke test; GitHub Actions for lint, type-check, tests and build;
    a GitHub Pages deploy workflow so every merged step has a link to try.
  - Done when: the dev server shows a lit scene with a ground grid; CI is green;
    `CLAUDE.md` lists the real commands.
- [x] **02 — Game loop and debug tools**
  - Build: fixed 120 Hz simulation step with interpolated rendering; pause and time
    scale; debug overlay (FPS, frame time, draw calls); `window.__sim` test hook; URL
    parameters.
  - Done when: a unit test proves the same inputs give the same state at any render rate.

### Milestone 1 — First flight (keyboard and gamepad)

- [x] **03 — Input layer**
  - Build: `ControlFrame`, `ControlSource`, input manager; keyboard source; standard
    Gamepad API source; stick modes 1 / 2 / 3; deadzone and expo; on-screen stick monitor.
  - Done when: mapping, deadzone and expo are unit-tested; the monitor follows keyboard
    and gamepad.
- [ ] ~~**04 — Controller reality check (needs your hardware)**~~ — **closed unfinished on
      2026-12-12: the owner will not use the Smart Controller.** The tools were built on
      2026-11-23 and stay in the repository (`rc-probe/`, the check page,
      `docs/CONTROLLER_CHECK.md`); probe 3 and part A will not be run.
  - Part A, no code, 10 minutes: pair the controller with the PC over Bluetooth and
    look for a game controller; open a gamepad-tester page in the controller's own
    browser; connect by USB and look in Device Manager.
  - Part B: a tiny "RC Probe" Android app with three probes — Android input devices,
    BLE advertising support, DJI SDK stick callback with the drone off — each showing
    PASS or FAIL, with a "copy report" button.
  - Built: the check page `controller-check.html` next to the simulator (game
    controllers, keys, and a Bluetooth link test that counts packets per second); the
    RC Probe app in `rc-probe/`, as a small build without DJI software and a build with
    the DJI Mobile SDK 4.18; the checklist `docs/CONTROLLER_CHECK.md`.
  - Done when: the three unknowns in section 3 are answered and the chosen link is
    written in the decision log.
  - Results so far (owner, real Smart Controller, 2026-12-01): probe 1, sticks as an
    Android input device, **FAIL**. Probe 2, the controller as a Bluetooth device,
    **PASS** on the controller; measured from the PC the link first
    carried 17 packets per second; after the app was changed to send without waiting and
    to ask the PC for a faster link it carries **50 packets per second, PASS**. Still
    open: probe 3 (DJI software; needs the RC Probe DJI build) and part A (what the PC
    sees).
- [x] **05 — Flight model v1**
  - Build: drone state (position, velocity, attitude, rates); flight controller that
    turns sticks into target velocity, climb rate and yaw rate; tilt response, drag,
    braking on stick release, hover hold; Air 2S config file with verified numbers;
    flat-ground collision.
  - Done when: unit tests pass for Normal mode — top speed 15 m/s, climb 6 m/s,
    descent 6 m/s, yaw 90°/s, zero drift in hover without wind.
- [x] **06 — Flight states and modes**
  - Build: state machine motors off → take-off → flying → landing → landed, started
    by the stick command (both sticks down and inward) or a button; auto take-off to
    1.2 m; auto landing; Cine / Normal / Sport parameter sets; emergency motor stop.
  - Done when: every transition is unit-tested; each mode reaches its own top speed.
- [x] **07 — Drone model and cameras**
  - Build: an original low-poly folding quadcopter (no DJI artwork), spinning
    propellers, visible tilt; chase camera, gimbal (FPV) camera, free spectator camera;
    a key to switch.
  - Done when: screenshot tests exist for all three cameras.
- [x] **08 — Gimbal**
  - Build: 3-axis stabilisation (horizon stays level when the drone tilts); tilt −90° to
    0°, optional +24°; dial and key control with rate limit and smoothing; correct field
    of view; recentre and look-down shortcuts.
  - Done when: tests show camera roll stays 0° at 30° drone roll and tilt is clamped.
- [x] **09 — HUD v1**
  - Build: height, distance from home, horizontal and vertical speed, mode, battery
    placeholder, flight time, compass, attitude and home-direction indicator, gimbal
    angle, message toasts.
  - Done when: a Playwright test sees HUD values change with the simulation state.
- [ ] **09a — Flight sticks** — added on 2026-11-23 at the owner's request, for a WINWING
      Orion 2 stick with the F-16 grip. Built; **waiting for the owner to try it with the real
      stick.**
  - Build: flight sticks, throttles and pedals as their own kind of device, also several
    at once; a setup screen that asks for each control and is answered by moving it; the
    setup saved in the browser; keyboard and stick usable together.
  - Done when: a made-up flight stick is set up and flown in a browser test (done), and
    the owner has flown with the real one.

- [x] **09b — DJI RC-N1 by USB cable** — added on 2026-12-01 at the owner's request, who
      has the RC-N1 that came with the aircraft. The owner flew with the real controller on
      2026-12-02: it works.
  - Build: the simulator asks the controller for its sticks over its USB serial port
    (Web Serial, Chrome and Edge), the way open community tools do; a control source with
    both sticks and the camera dial; connect with N or the corner label; reconnect
    without asking on the next visit; lost link when the answers stop.
  - Done when: a made-up controller is connected and flown in a browser test, and the
    owner has flown with the real one. Both done.

### Milestone 2 — World system

- [x] **10 — Environment framework**
  - Build: `Environment` interface; world manager with loading screen and full cleanup;
    environment picker menu; a flat "Test Field" with a landing pad and a few obstacles;
    collision and crash handling (crash → reset at home).
  - Done when: switching environments ten times leaves GPU memory counts stable.
- [x] **11 — Terrain engine** — shown and flown in a place of its own, "Hills". Whether a
      flight at 19 m/s is free of stutter on a real graphics card is for the owner to see;
      in the build session the land's own work was measured at under 5 ms per frame.
  - Build: seeded procedural height field; chunks with distance-based level of detail
    and no cracks; generation in a Web Worker; material blended by height and slope;
    `heightAt`; drone-to-terrain collision.
  - Done when: `heightAt` is continuous across chunk borders (unit test); flying at
    19 m/s causes no visible stutter.
- [x] **12 — Mountains** — the frame budget could not be measured on a real graphics
      card in the build session; at the start the place draws about 275,000 triangles in
      190 draw calls, well within what the plan's target machine handles.
  - Build: high peaks and valleys, snow line, rock on steep slopes, alpine lake,
    instanced conifers below the tree line, a meadow helipad as spawn.
  - Done when: screenshots from three fixed viewpoints look right and the frame budget holds.
- [x] **13 — Water system**
  - Build: reusable water module with wave motion, sky reflection, sun glitter,
    depth-based colour and foam; `waterHeightAt` on the CPU matching the shader;
    touching water ends the flight with a clear message.
  - Done when: CPU and shader wave heights match at sample points (unit test).
- [x] **14 — Ocean** — the frame budget could not be measured on a real graphics card in
      the build session; the place draws about 315,000 triangles in 195 draw calls at the
      start and fewer from high up, much like the Mountains. A browser test keeps it under
      450,000 and 300.
  - Build: open sea with islands, a lighthouse, an anchored ship and buoys as targets,
    long swell, horizon haze.
  - Done when: screenshots and frame budget pass.
- [x] **15 — Beach** — the frame budget could not be measured on a real graphics card in
      the build session; the place draws about 315,000 triangles in 150 draw calls at the
      start and 365,000 in 105 from 200 m up, much like the Ocean. A browser test keeps it
      under 450,000 and 300.
  - Build: shoreline from sea to wet sand, dry sand, dunes and vegetation; shore foam
    and wave run-up; palms, umbrellas, a pier, a lifeguard tower; turquoise shallows.
  - Done when: screenshots and frame budget pass.
  - Added 2026-12-13 at the owner's request, between Steps 27 and 28 ("make it look
    like a California coast"): a boardwalk, two rows of beach houses and an ocean-front
    hotel with a pool behind the sand; to the west, cliffs with a cove, rocks in the sea
    and an arch that can be flown through. See the decision log.
- [x] **16 — City** — the frame budget could not be measured on a real graphics card in
      the build session; the place draws about 350,000 triangles in 165 draw calls at the
      start and 270,000 in 95 from 330 m up, with some 6,000 buildings in five of those
      calls. A browser test keeps it under 450,000 and 250.
  - Build: seeded road grid, blocks and lots; building generator (downtown towers to
    low suburbs) with instancing; procedural window texture; park, river, bridge,
    landmark tower; box collisions through a spatial grid; landing on roofs works.
  - Done when: collision unit tests pass; draw calls stay inside the budget.

### Milestone 3 — Light, sky, day / night, weather

- [x] **17 — Time of day and sky** — the moon's place in the sky is worked out and
      tested, but nothing of the moon is drawn yet: the moon, moonlight and stars are Step 18.
      The frame rate with shadows could not be measured on a real graphics card in the build
      session.
  - Build: time-of-day model (hour, date, latitude) giving sun and moon direction;
    sky dome; sun light with cascaded shadows; ambient light and fog colour taken from
    the sky; tone mapping and exposure; time slider, presets (sunrise, noon, golden
    hour, sunset, blue hour, night) and time speed.
  - Done when: screenshots for six presets look right; unit tests confirm the sun
    rises in the east and is highest at noon.
- [x] **18 — Night** — lamps glow and throw a pool of light on the ground under them, but
      light nothing else (walls, trees, the aircraft); the light under the aircraft is such
      a pool too. The look of the night, the lamps in motion and the frame rate could only
      be checked in still pictures drawn without a graphics card.
  - Build: stars, moon and moonlight; lit city windows that change with the hour;
    street lights; rotating lighthouse beam; drone navigation lights and bottom
    landing light; automatic exposure.
  - Done when: a night screenshot exists for every environment; the city holds its
    frame budget at night.
- [x] **19 — Weather and wind** — the aircraft holds within half a metre in a steady
      5 m/s and within a metre in gusts, warns from 8 m/s and drifts above about 19 m/s.
      How the wind feels on the sticks, the clouds in motion and the frame rate could not
      be checked here: only still pictures drawn without a graphics card.
  - Build: wind model (steady part plus gusts, stronger with height) that pushes the
    drone; the flight controller fights it up to its tilt limit; "high wind" warning;
    haze, fog and a cloud layer; presets clear, hazy, overcast, windy, fog.
  - Done when: tests show the drone holds position in 5 m/s wind and drifts when the
    wind is above its limit.
- [x] **20 — Post-processing and quality presets** — four qualities (Low, Medium, High,
      Ultra) with a panel (G), glow, smooth edges and a light grade from High up, dynamic
      resolution, all kept in the browser; each quality is held to a budget of triangles
      and draw calls by a browser test. At the owner's wish the step also brought room to
      fly under things: bridges, the pier, an arch, and between the trunks of trees. How
      it looks and how fast it runs on a real graphics card could not be checked here.
  - Build: bloom, light colour grade, anti-aliasing; Low / Medium / High / Ultra
    presets (shadows, detail distance, water quality, resolution); dynamic resolution
    aiming at 60 FPS; settings saved in the browser.
  - Done when: triangle and draw-call budgets per preset are checked automatically.

### Milestone 4 — DJI Smart Controller over Bluetooth (skipped)

**Skipped on 2026-12-12 at the owner's decision: they will not use the Smart Controller.**
Steps 21 to 25 are not built; the next step after 20 is 26. The DJI RC-N1 by USB cable
(Step 09b) is the DJI controller the simulator is flown with.

- [ ] ~~**21 — Protocol and simulated controller**~~ — skipped
  - Build: `docs/PROTOCOL.md` (service and characteristic IDs, 20-byte packet layout,
    rates, versioning, failsafe rules); TypeScript codec with golden test vectors
    shared with the Android tests; a mock source that replays packets.
  - Done when: the simulator can be flown end-to-end from recorded packets, no hardware.
- [ ] ~~**22 — RC Bridge app: read the sticks**~~ — skipped
  - Build: `rc-bridge/` Kotlin app for Android 7.1; DJI Mobile SDK v4 registration
    (app key from a local file or CI secret, never committed); live stick and button
    display; aircraft-detected safety warning; CI builds an installable APK;
    `docs/BRIDGE_SETUP.md`.
  - Done when (hardware test): sticks move on the controller's screen with the drone off.
- [ ] ~~**23 — RC Bridge app: Bluetooth transmit**~~ — skipped
  - Build: the link chosen in Step 04 (BLE GATT server by default); 50 packets per
    second plus keep-alive; foreground service, screen kept on, reconnect.
  - Done when (hardware test): a BLE scanner or the simulator receives at least 40
    packets per second.
- [ ] ~~**24 — Simulator: Bluetooth controller source**~~ — skipped
  - Build: Web Bluetooth source; "Connect controller" screen with status, packet rate
    and controller battery; auto-reconnect; failsafe (no data for 0.3 s → centre sticks
    and hover; 3 s → signal-lost behaviour); clear notice in unsupported browsers.
  - Done when: tests pass against a mocked Bluetooth API; you can fly with the real controller.
- [ ] ~~**25 — Full controller mapping**~~ — skipped
  - Build: flight-mode switch, RTH, pause, record, shutter, gimbal dial, second dial,
    custom buttons, 5D button for menus; calibration wizard; mapping editor.
  - Done when (hardware test): every control on the checklist does what it says.

### Milestone 5 — Air 2S behaviour

- [x] **26 — Battery and Return-to-Home** — power model (31 min maximum, more drain
      when climbing, fast or in wind), optional faster drain; low and critical warnings;
      home point; smart RTH (climb, return, descend), cancel, landing on the pad.
      _Done: the battery runs down by the power the aircraft draws, and that power gives
      the three published figures (30 min hovering, 31 min at best, 18.5 km at best). It
      warns at 20 %, counts down and returns by itself when the charge is only just
      enough for the way home, lands at 10 % and stops at 0 %. H returns to home: climb
      to 100 m, straight back at 12 m/s, landing on the home point; H or Space stops it.
      `?drain=`, `?battery=` and `?rthalt=` set it up. Not done: obstacle sensing on the
      way home (Step 27), and the return when the controller's signal is lost (Step 29)._
- [x] **27 — Obstacle sensing** — four sensing directions using `raycast`; brake,
      bypass or off; disabled in Sport mode as on the real aircraft; HUD distance bars and beeps.
      _Done: the aircraft senses ahead, behind, above and below, as far as the real
      sensors reach, and not to the sides. Set to brake (the default) it stops about 2 m
      short of what is in its way, from full speed in Cine and Normal mode; set to
      bypass it flies round to the left or the right, or climbs over, and stops where
      there is no way; off does nothing. In Sport mode the sensors are off. The display
      shows a bar and the distance for what is nearer than 10 m, and the aircraft beeps
      faster the nearer it is. O (or the corner label) changes the setting, `?avoid=`
      sets it in the address. The return to home now looks with the same sensors. The
      sensors measure the rooms the flight itself meets, not the places' `raycast`; see
      the decision log._
- [x] **28 — Camera features** — photo capture, video recording to a file, exposure
      compensation, digital zoom, grid lines, clean view without HUD.
      _Done: B (A on a gamepad) saves a photo of the view as a JPEG, without the
      display's text and sharper than the screen: 1920 pixels wide on Low up to the real
      camera's 5472 on Ultra. C (X on a gamepad) starts and stops a video recording of
      the view, saved as MP4 where the browser can and as WebM otherwise, without sound,
      at most 10 minutes; a red REC with the time shows meanwhile. In the drone camera
      view, ] and [ zoom in steps up to 8×, ' and ; make the picture brighter and darker
      (±3 EV in thirds), and Y shows grid lines (thirds, or thirds with diagonals and a
      centre mark). U takes everything off the picture and brings it back. `?zoom=`,
      `?ev=`, `?grid=` and `?clean=` set them in the address, and a flight stick can be
      given a photo and a video button in its setup. Nothing of this was tried on a real
      graphics card; see the decision log._
- [x] **29 — Flight limits and signal** — height and distance limits; signal strength
      from distance and line of sight; weak-signal warnings; failsafe RTH.
      _Done: the aircraft climbs no higher than 120 m above its home point; Q (or the
      label "Height limit" in the corner) changes that to 250 m and 500 m, and the
      choice is kept. At the limit the height reads "MAX" in amber, a message says
      so, and the aircraft still flies everywhere else. A distance limit works the same
      way and is off unless the address sets it (`?maxdist=`). The controller's signal
      is shown as five bars next to the battery. It gets weaker with distance (12 km in
      the open, as published) and with whatever stands in the straight line between the
      pilot, who stands at the home point, and the aircraft: hills, buildings, trees.
      A weak signal is warned of, and the message says whether the aircraft is far away
      or something is in between. Without a signal the sticks and buttons do nothing
      and the aircraft hovers; after 6 seconds, as in DJI's manual, it returns to home
      by itself, and the return can be stopped once the signal is back. `?signallost=`
      makes it hover or land there instead, `?range=` sets how far the signal reaches
      (`?range=off`: it never fades),
      `?maxheight=` the height limit. A controller that is unplugged counts as no
      signal too. The radio is a simple model, not a measured one; see the decision
      log._
- [x] **30 — Audio** — synthesised motor sound by thrust and distance, wind noise,
      warning tones and spoken-style prompts, ambient sound per environment.
  - First part done on 2026-11-23, brought forward at the owner's request: motor sound by
    thrust and distance, air rushing past by speed, tones for flight events and warnings,
    sound on / off and loudness.
  - Battery warnings came with Step 26 and obstacle beeps with Step 27.
  - Finished on 2026-12-15: the wind is heard, the harder it blows the louder; every
    place has its own sound (surf on the Beach and the Ocean, the lake of the Mountains,
    the river and the hum of the City, birds by day, gulls by the sea, crickets at
    night), heard from where the camera is; and the flight's messages are spoken by the
    browser's own voice (the `,` key switches it off and on; `?voice=0`, `?ambience=`).
    Checked by measuring and by a rendered sound file, not by ear.
- [x] **31 — Intelligent modes (optional)** — QuickShots-style automatic moves (pull
      away, rocket, circle, helix), point-of-interest orbit, cruise control.
      _Done on 2026-12-15: keys 4 to 9 start them from a hover at least 2 m up. The
      subject is the spot the camera looks at, marked by a ring. Pull away (4) flies
      40 m back and 20 m up with the camera on the subject and returns; rocket (5)
      climbs 40 m with the camera straight down and returns; circle (6) flies once
      round the subject; helix (7) once round while moving 20 m out and 20 m up, and
      returns; orbit (8) circles until stopped, and the sticks change its speed,
      distance and height; cruise control (9) holds the sticks as they are. Space
      (flight pause) stops any of them. The aircraft stops for what its sensors see
      ahead, behind and above, and for the flight limits; sideways it is blind, as the
      real one is. The distances and speeds are chosen, not DJI's; see the decision
      log._

### Milestone 6 — Training and polish

- [x] **32 — Training missions** (removed on 2026-12-25) — mission framework (goals, triggers, timer, score)
      and six missions, from "take off, hover, land" to "night landing in the city".
      _Done on 2026-12-15: key 0 opens the list. First flight and Gate course (Test
      Field), Pier landing (Beach, evening), Wind on the hills (Hills, 10 m/s), Lighthouse
      and ship (Ocean: a photo of the lantern, a landing on the ship), Night landing in
      the city (the highest roof, at 22:00). A mission loads its place and sets its
      light, weather and wind. Goals are a take-off, a spot to hold still in, a gate to
      fly through, a photo and a landing on a mark; they are drawn in the world, and a
      pointer on the screen leads to the next one. A panel shows the goal, the clock and
      a good time. The score is out of 100 (every goal 50, time 30, landing 20) with one
      to three stars, and the best flight of each mission is kept in the browser. A
      crash, the water or the time limit ends a mission. Good times and sizes are
      chosen; see the decision log._
- [x] **33 — Minimap, flight log, replay** — top-down map with home and heading;
      recorded flights replayed with the free camera; export.
      _Done on 2026-12-18: a map in the bottom-left corner, north up, with the aircraft
      as an arrow, the home point, the way flown and a mission's next goal; it shows
      more by itself so that home stays on it, and Tab makes it large or hides it. Every
      flight is written down by itself, ten times a second, and the last 30 are kept in
      the browser. Key / opens the list: a flight is played back in its place, at its
      hour and in its weather with the free camera (stop, skip, 0.25× to 8×), saved as
      a flight file or as a table (CSV), removed, or opened from a file. The colours of
      the map and the numbers of the log are chosen; see the decision log._
- [x] **34 — Settings, onboarding, offline app** — full settings screen, first-run
      tutorial, installable offline web app, loading screens.
      _Done on 2026-12-19: Esc opens a settings screen with everything that can be set
      (controls, sound, flight, display, app); every change counts at once and is kept
      in the browser. On a first visit a tutorial leads through a first flight in seven
      steps that are ticked off by what the aircraft does. The simulator can be
      installed as an app, and the browser keeps its files, so it starts and flies
      without a network. A first screen shows while the program arrives, and the
      loading screen of a place says what the place is and gives a tip. Installing was
      not tried in a real Chrome; see the decision log._
- [x] **35 — Performance pass and release 1.0** — profiling per environment, lazy
      loading per environment, user guide, version 1.0.
      _Done 2026-12-20. Every place was measured (`docs/PERFORMANCE.md`, made by
      `sim/scripts/profile-places.mjs`): the simulation costs at most 1.3 % of a
      processor core anywhere, and the one hot spot found, the Beach's umbrellas, was
      fixed. Places are fetched when they are first flown in, so a visit begins with
      896 kB of code instead of 1,040 kB. The user guide is `docs/USER_GUIDE.md`,
      linked from the welcome screen. The version is 1.0.0 (`CHANGELOG.md`). Nothing
      was measured on a real graphics card; the report ends with a checklist for the
      owner's machine._

### Milestone 7 — More aircraft (after release 1.0)

Added on 2026-12-02 at the owner's request: once everything above is done, three more
aircraft to fly in the same places with the same controllers. Each gets its own small
flight model (decision 5 holds). What belongs to the Air 2S only — Cine / Normal / Sport,
the gimbal, Return-to-Home, obstacle sensing — stays with the Air 2S.

- [ ] **36 — Aircraft framework**
  - Build: one `Aircraft` interface (flight model and state, 3D model, sound, what the
    flight display shows, what each stick does); the Air 2S moved behind it without
    changing how it flies; a list of aircraft next to the list of places, and
    `?aircraft=` in the address; a runway on the test field, for the airplane.
  - Done when: every existing flight test of the Air 2S still passes unchanged, and a
    second, trivial test aircraft can be chosen and flown.
- [ ] **37 — FPV drone**
  - Build: a small racing / freestyle quadcopter. Rate ("acro") mode: the sticks set how
    fast it turns, nothing levels it by itself, and the throttle is thrust, not climb
    rate; a self-levelling mode for beginners; a fixed camera tilted upward, as worn in
    goggles; far more speed and agility than the Air 2S; its own motor sound.
  - Note: its throttle stick does not spring back to the middle on a real FPV radio. The
    RC-N1's does, so there is a setting for "thrust from the middle of the stick".
  - Done when: a roll, a flip and a dive are flown in tests, and hovering in rate mode
    needs the pilot's hand (a test shows it drifts when the sticks are let go).
- [ ] **38 — Airplane**
  - Build: a fixed-wing model. Lift and drag from speed and angle of attack, a stall,
    throttle, ailerons, elevator and rudder; take-off run and landing on a runway; an
    airspeed and a climb display; propeller sound. It cannot hover, and wind (Step 19)
    matters to it more than to any drone.
  - Done when: take-off, a circuit and a landing on the runway are flown in a test; a
    test shows the stall and the recovery from it.
- [ ] **39 — Helicopter**
  - Build: main rotor with collective and cyclic, tail rotor on the pedals' stick;
    extra lift close to the ground and in forward flight; an assisted mode that levels
    it, and a full mode that does not; rotor sound.
  - Done when: a hover, a circuit and a landing are flown in tests in both modes.

---

## 7. How a step is run

1. Start a **new session** for each step and paste the step prompt from `PROMPTS.md`.
2. The assistant restates the goal, builds only that step, tests it and shows screenshots.
3. It ticks the step here, notes anything it decided, commits and pushes.
4. You try the result. If it is good, merge and go to the next step. If not, use the
   fix or tuning prompt.
5. After the last step of a milestone, run the milestone review prompt.

### Your part

- ~~Step 04, 22–25: run the hardware checklists with the real controller (drone off).~~
  No longer needed: those steps are skipped (2026-12-12).
- Step 01: allow GitHub Pages for the repository, if you want a link to each version.
- Any time: say how the flight feels compared with your real Air 2S.

---

## 8. Risks

| Risk                                                    | Effect                                | Answer                                                                               |
| ------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------ |
| Sticks cannot be read on the controller without a drone | No DJI controller input               | No longer a risk: the Smart Controller was dropped on 2026-12-12.                    |
| RM500 cannot advertise over BLE                         | No Web Bluetooth link                 | No longer a risk: dropped with the Smart Controller.                                 |
| DJI Mobile SDK v4 is old and in maintenance             | Build problems with new Android tools | No longer a risk: the bridge app will not be built.                                  |
| Browser 3D performance in the city at night             | Low frame rate                        | Instancing, level of detail, quality presets, dynamic resolution (Steps 16, 18, 20). |
| Scope creep                                             | The project never finishes            | One step per session; optional steps are marked.                                     |
| Trademarks                                              | Problems if published                 | Original models and UI; "not affiliated with DJI" notice.                            |

---

## 9. Decision log

Add one line per decision: date — step — what was decided — why.

- 2026-11-23 — plan — Web app + Android bridge over BLE chosen as the starting design — see section 2 and 3.
- 2026-11-23 — step 01 — TypeScript is pinned to 6.0, not 7 — the lint tooling (typescript-eslint) does not support 7 yet.
- 2026-11-23 — step 01 — The ground grid is a texture, not line geometry — headless Chromium's software renderer misplaces long lines that pass behind the camera, so screenshots would be wrong.
- 2026-11-23 — step 01 — CI runs on every push to any branch; the smoke test runs against the production build — the same files that get deployed.
- 2026-11-23 — step 01 — `@playwright/test` is pinned to 1.63.0 — it matches the browser preinstalled in Claude cloud sessions.
- 2026-11-23 — step 01 — The Pages deploy workflow is written but has not run — it needs a `main` branch and Pages switched on (Settings → Pages → Source: GitHub Actions).
- 2026-11-23 — step 02 — A display frame longer than 0.25 s is cut — after a stall the simulation slows down instead of running hundreds of steps to catch up.
- 2026-11-23 — step 02 — Besides `env`, `time`, `seed` and `quality`, the address also takes `debug`, `paused` and `speed` — they make screenshots and tests repeatable. The first four are read and checked now but only used from their own steps (10, 17, 11, 20).
- 2026-11-23 — step 02 — `window.__sim` is also present in the production build — the browser tests run against that build.
- 2026-11-23 — step 02 — Until Step 05 the simulated world is only the turning reference cube — it gives the loop something real to step and interpolate.
- 2026-11-23 — publish — GitHub Pages is switched on and the deploy from `main` works; the site is https://1rdscorp.github.io/Air-2S-Drone-Simulator/ — a step appears there once it is merged into `main`.
- 2026-11-23 — step 03 — A control source reports the two physical sticks; the input manager applies the stick mode — so the keyboard is two sticks too (W A S D left, arrows right) and stick modes 1 / 2 / 3 work the same for every device.
- 2026-11-23 — step 03 — Controls are read once per display frame, not once per simulation step — browsers only refresh gamepads once per frame, and the stick monitor keeps working while the simulation is paused.
- 2026-11-23 — step 03 — Another device takes over only when it is used while the active one is idle; a lost device gives `connected: false` with centred sticks and no silent fall-back — so signal loss can be simulated properly in Step 24.
- 2026-11-23 — step 03 — The flight mode is remembered by the input manager (start: Normal) — keyboard and gamepad have no three-position switch, they only select a mode.
- 2026-11-23 — step 03 — A held key moves its stick out over about 0.2 s and back in about 0.13 s — full deflection in an instant is hard to fly, and a short tap now gives a small correction.
- 2026-11-23 — step 03 — Defaults: expo 0.3, gamepad deadzone 0.08, keyboard deadzone 0. New address settings `stickmode`, `expo`, `sticks`; the stick mode is set in the address until the settings screen exists (Step 34).
- 2026-11-23 — step 03 — `ControlSource` gained `label` and `deadzone`; buttons so far are rth, pause (flight pause), record, shutter, c1, c2.
- 2026-11-23 — step 04 — Postponed at the owner's request — it needs the real controller and does not block flying; it must be done before Step 21.
- 2026-11-23 — step 05 — The Air 2S numbers were checked through web search of DJI's pages, not by reading the pages directly — the build session could not open dji.com. Take-off weight, tilt limits, yaw rates, gimbal, sensing, lens and battery are now confirmed; see section 5.
- 2026-11-23 — step 05 — Flight model: the sticks ask for a speed, a climb rate and a turn rate; the controller turns the speed error into a tilt, the aircraft takes a moment to reach that tilt, tilt accelerates and air drag slows — this is how a camera drone behaves, and it gives visible tilt, lag and braking for free.
- 2026-11-23 — step 05 — Air drag is 0.0185 × speed² — with it, the published 25° (Normal) and 35° (Sport) tilt limits give top speeds just above the published 15 and 19 m/s, so the numbers agree with each other.
- 2026-11-23 — step 05 — Resulting Normal-mode behaviour: 0 to 10 m/s in 2.8 s, 23° nose-down at 15 m/s, stop from 15 m/s in about 3 s and 20 m. A fast turn at speed slows the aircraft, because the tilt limit cannot supply the sideways force. Change `NORMAL_TUNING` if this does not feel right.
- 2026-11-23 — step 05 — Hover hold: after braking below 0.2 m/s the aircraft fixes its hover point and returns to it if moved; the same for height below 0.15 m/s — needed for zero drift now and for wind in Step 19.
- 2026-11-23 — step 05 — Only Normal mode flies; the 1 / 2 / 3 keys are read but change nothing until Step 06. The aircraft starts hovering at 2 m. Touching the ground simply stops it and throttle up lifts off again, until Step 06 (take-off and landing) and Step 10 (crashes).
- 2026-11-23 — step 05 — A simple follow camera and a stand-in drone shape were added now, ahead of Step 07 — without them the flight could not be seen or tried.
- 2026-11-23 — step 05 — The ground is now 4 km wide with distant haze, and the sun's shadow area follows the aircraft — so there is room to fly for a few minutes.
- 2026-11-23 — step 05 — The stick monitor moved to the bottom-right corner — at the bottom centre it covered the aircraft.
- 2026-11-23 — step 05 — Fixed a Step 03 fault: a key pressed and released between two display frames was missed, so a quick tap on 1 / 2 / 3 or a button could do nothing. Taps are now remembered until the next read.
- 2026-11-23 — step 05 — Added Backspace (back to the start) and, for tests, `__sim.setControls()` and `__sim.reset()`.
- 2026-11-23 — publish — The deploy workflow now also runs each time GitHub's own "pages build and deployment" job has finished — while the Pages setting is "Deploy from a branch", that job publishes the README on every merge and sometimes landed after our deploy, so the site showed text instead of the simulator. Setting Pages → Source to "GitHub Actions" would remove GitHub's job; the workflow works either way.
- 2026-11-23 — step 06 — Flight phases are motors off, idle (on the ground, motors running), taking off, flying, landing. The plan's "landed" is idle after a landing by hand, and motors off after an automatic landing — that is how the real aircraft ends each kind of landing.
- 2026-11-23 — step 06 — The stick command is recognised from the stick functions: throttle and pitch fully down, roll and yaw fully over in opposite directions — this is "both sticks down and inward or outward" in every stick mode, so no device needs special handling.
- 2026-11-23 — step 06 — Timings: stick command held 0.25 s on the ground starts or stops the motors; held 2 s in the air cuts them (emergency stop); throttle held fully down for 3 s on the ground stops them. These are chosen values and were not checked against a DJI page.
- 2026-11-23 — step 06 — One take-off / landing button (T, gamepad Start): takes off from the ground, lands from the air, and pressed again cancels a landing. Flight pause (Space, gamepad B) also cancels an automatic take-off or landing.
- 2026-11-23 — step 06 — The K key gives the stick command on the keyboard — holding four keys at once does not register on many keyboards.
- 2026-11-23 — step 06 — Automatic take-off climbs to 1.2 m in about 2 s without overshoot and ignores the sticks; it is the same in every flight mode. Automatic landing descends at 3 m/s, slows below 7 m to 0.5 m/s at touchdown, and lets the pilot steer and turn.
- 2026-11-23 — step 06 — After an emergency stop the aircraft falls under gravity and air drag (about 23 m/s after 90 m) and simply stops on the ground; damage and crashes are Step 10.
- 2026-11-23 — step 06 — The three modes have their own limits and feel. Measured: Cine reaches 4.5 m/s in 2.8 s and stops from 5 m/s in 7 m; Normal reaches 13.5 m/s in 4.6 s and stops from 15 m/s in 20 m; Sport reaches 17 m/s in 4.1 s, flies at 34° tilt at 19 m/s and stops in 22 m. Change `MODE_TUNING` if a mode does not feel right.
- 2026-11-23 — step 06 — The aircraft now starts on the ground with the motors off. A one-line flight status at the bottom of the screen says what it is doing and which key comes next — without it the first screen would not explain itself; Step 09 turns it into the proper HUD.
- 2026-11-23 — step 06 — For tests, `__sim.reset({ height })` starts in a hover and `__sim.setControls({ buttons })` presses buttons.
- 2026-11-23 — step 07 — The aircraft model is built in code from simple solids (rounded body, four arms, motors, two-blade propellers, legs, camera pod) and sized to the published 183 × 253 × 77 mm — no model file to license, and nothing copied from DJI. Red marks on the front legs and a green mark at the back show which way it faces; real navigation lights are Step 18.
- 2026-11-23 — step 07 — Propellers: still when the motors are off, turning visibly when idling, and a see-through disc in powered flight. What is shown depends only on the flight phase and the simulated time — so the same moment always looks the same, which the picture tests need.
- 2026-11-23 — step 07 — Chase camera: 1.7 m behind and 0.55 m above, level, and it swings round behind a turning aircraft with a 0.18 s delay — the turn is then visible in the picture instead of the world just rotating.
- 2026-11-23 — step 07 — Drone camera: looks out of the lens position on the nose, level and straight ahead whatever the tilt. Gimbal tilt and the real field of view are Step 08.
- 2026-11-23 — step 07 — Free camera: it stays on the aircraft and is moved round it with the mouse (drag to look, scroll to zoom) — a camera flown with keys would clash with the flight keys. It does not turn with the aircraft.
- 2026-11-23 — step 07 — V goes through the three views; `?camera=chase|fpv|free` chooses one at start; `__sim.setCamera()` and `__sim.getCamera()` are for tests. A label in the top-right corner names the view.
- 2026-11-23 — step 07 — Picture tests compare each view with a reference picture stored in `sim/e2e/camera.spec.ts-snapshots/`, allowing 1 % of the pixels to differ — enough for small differences between machines, not enough to hide a changed view.
- 2026-11-23 — step 08 — The gimbal's tilt is measured against the horizon, not against the aircraft — that is what stabilisation means: the camera never rolls, and its tilt does not change when the aircraft pitches. The camera turns with the aircraft's heading.
- 2026-11-23 — step 08 — Tilt range −90° to 0° (published), and up to +24° with `?gimbalup=1` until the settings screen exists. The gimbal's mechanical limits are not modelled, so the camera stays steady at any aircraft tilt.
- 2026-11-23 — step 08 — Dial: 50°/s with the dial fully turned, eased in and out over about 0.12 s, never above the published 100°/s. These are tuned values in `GIMBAL_TUNING`. After the dial is let go the camera glides about 6° further and then rests completely.
- 2026-11-23 — step 08 — Shortcuts: C1 (keyboard Z, gamepad left bumper) recentres to level; C2 (keyboard X, right bumper) looks straight down. Each takes about 1.5 s and does not overshoot; turning the dial takes over. Step 25 can make the buttons configurable.
- 2026-11-23 — step 08 — Field of view of the drone camera: DJI's 88° is across the diagonal of the 3:2 photo; that is 77.6° from side to side, which agrees with the published 22 mm equivalent lens. The width of the view is fixed at that value and the height follows the window's shape (48.6° on a 16:9 screen). The chase and free views keep 55°.
- 2026-11-23 — step 08 — Picture tests are now strict: at most 100 differing pixels, with a finer colour threshold — the 1 % allowance of Step 07 let the field-of-view change through unnoticed, because this scene is mostly flat sky and ground. Unchanged views are identical to the last pixel from run to run.
- 2026-11-23 — step 08 — The camera pod of the model stays level and tilts with the gimbal, so stabilisation can be seen from the chase and free views.
- 2026-11-23 — step 09 — Home point and flight time are part of the simulation state: starting the motors records the spot as home and sets the clock to zero; the clock runs while the motors run, also on the ground, and keeps its value after they stop — Return-to-Home (Step 26) needs the same home point, and a display fed only by simulation state is the same on every run.
- 2026-11-23 — step 09 — Flight display layout, our own design: mode, flight time and battery top left; a compass tape top centre with the heading and a mark for the direction of home; a horizon instrument bottom left with the direction to home on its rim, next to height, distance from home, speed, climb rate and camera tilt. Metric units only until the settings screen (Step 34).
- 2026-11-23 — step 09 — The battery always reads 100 % — the battery model is Step 26.
- 2026-11-23 — step 09 — Closer than 0.5 m to home the two home marks are hidden — there is no meaningful direction to a point straight below.
- 2026-11-23 — step 09 — Messages: the simulation reports what happens in a flight (take-off, landing, mode change, emergency stop, lost controller, ...) as flight events, and the display turns them into short messages under the compass. They last 4 simulated seconds, warnings 7, at most three at once, and a newer message about the same subject replaces the older one — so a test that steps the simulation always sees the same messages, and they stay while paused.
- 2026-11-23 — step 09 — The line at the bottom that says which key comes next stays as it is. The "Paused / Speed" badge moved to the top right and the debug overlay moved down, to make room for the compass and the top row.
- 2026-11-23 — step 04 — The tools for the controller check are built; the check itself is not done and the step stays open until the owner has run `docs/CONTROLLER_CHECK.md` with the real controller — only the hardware can answer the three questions.
- 2026-11-23 — step 04 — The probe is its own small app in `rc-probe/`, not the start of the bridge app — it is thrown away after the check, and `rc-bridge/` (Step 22) starts clean with what the check has found.
- 2026-11-23 — step 04 — Two builds of the probe: a small one without any DJI software (0.9 MB, no account needed, offered for download next to the simulator) and one with the DJI Mobile SDK 4.18 (77 MB, needs a DJI app key, offered only as a download on the build's page) — two of the three questions can then be answered at once, and a fault in DJI's old SDK cannot stop the other two probes.
- 2026-11-23 — step 04 — The DJI app key is the repository secret `DJI_APP_KEY`, or the ignored file `rc-probe/dji.properties` for a local build. The app with the key inside is never published on the project site, because the site is public.
- 2026-11-23 — step 04 — The Bluetooth probe goes one step further than "can it advertise": it also sends a 20-byte test packet 50 times per second, and the check page on the PC connects and counts them — advertising alone would not show whether the link is fast enough to fly with (at least 40 packets per second). The packet is for this measurement only; the real protocol is Step 21.
- 2026-11-23 — step 04 — Android build tools are pinned: Gradle 8.14.3, Android Gradle plugin 8.13.2, Kotlin 2.2.21, target Android 11 (API 30), minimum Android 7.0 — DJI's SDK v4 is old and newer tools are not guaranteed to work with it. With target 30 the two old Bluetooth permissions are enough on every Android version.
- 2026-11-23 — step 04 — The check page is hand-written in old-style JavaScript and excluded from the code formatter; a unit test checks that it stays that way — part of the check is opening it in the controller's own browser, which is years old.
- 2026-11-23 — step 30 — The first part of the sound was built early, at the owner's request, and the step stays open — the rest belongs to things that do not exist yet (surroundings, wind, battery, obstacles) and is listed under Step 30.
- 2026-11-23 — step 30 — All sound is generated in the browser; there are no recordings — nothing to license, nothing to download, and it follows the flight exactly.
- 2026-11-23 — step 30 — Motor sound: each motor plays the note of its blades passing, 197 Hz in a hover (two blades at 5900 turns per minute), with overtones and a hiss. The note rises with thrust: in a climb, when tilted, at speed; it falls in a descent. The four motors differ slightly, which gives the buzz, and shift against each other when the aircraft tips or turns. Motor speeds are not published by DJI; the hover speed is worked out from weight and propeller size, idle (2200) and top speed (9000) are chosen. Change `PROPULSION_CHOSEN` and `SOUND_TUNING` if it does not sound right.
- 2026-11-23 — step 30 — The listener is the camera: the aircraft is quieter and duller from farther away and is heard from the side it is on. In the drone camera view it is heard from on board.
- 2026-11-23 — step 30 — Tones: rising for take-off, falling for landing, one note per flight mode (higher for faster modes), harsh notes for the emergency stop and a lost controller, a dull knock for touching and hitting the ground. Starting and stopping the motors has no tone; the motors themselves are heard running up and down.
- 2026-11-23 — step 30 — Sound starts with the first key press or click, because browsers do not allow it earlier; a label says so. M switches it off and on; `?sound=0` starts without it and `?volume=` sets the loudness (default 0.7) until the settings screen exists (Step 34). It is silent while paused and while the page is in the background.
- 2026-11-23 — step 30 — The sound was checked by measuring, not by ear: a browser test measures the loudness and the strongest frequency at the output, and `sim/scripts/render-sound.mjs` renders a test flight to a file and lists what is in it — the build session cannot play sound. How it sounds to a person is for the owner to judge.
- 2026-11-23 — step 09a — Flight sticks were added as an extra step, at the owner's request — the owner has a WINWING Orion 2 stick with the F-16 grip; the check page showed how the browser (Firefox) reports it.
- 2026-11-23 — step 09a — Only a device with the browser's standard layout is read as a game controller; every other one is a flight stick — until now any device with four axes was read as a game controller, so a flight stick's left / right turned the aircraft and an axis resting at one end made it climb or spin by itself.
- 2026-11-23 — step 09a — The pilot shows the simulator which control is which, on a setup screen opened with J: it asks for one control at a time and is answered by moving that control; the direction of the movement tells whether the axis is reversed. Nothing is assumed about a model — axes and buttons of flight sticks arrive as plain numbered lists, different for every model and browser.
- 2026-11-23 — step 09a — Before the setup, only the stick's first two axes are used (left / right, forward / back); climbing and turning stay on the keyboard — that much is the same on every joystick, and it flies at once.
- 2026-11-23 — step 09a — With a flight stick, the keyboard keeps working at the same time: buttons, flight mode and camera tilt count from every device, and whichever of the four flight controls the stick has no control for comes from the keyboard. This relaxes the Step 03 rule "one device at a time", but only for buttons and when a flight stick is involved; keyboard and gamepad are still not mixed.
- 2026-11-23 — step 09a — A lever that stays where it is put (a throttle) is recognised in the setup and gets a middle zone, a fifth of its travel to either side, that means "hold the height" — a drone's climb control springs back to the middle, a throttle lever does not, and without the zone the middle could not be found by hand. The pilot can overrule the recognition.
- 2026-11-23 — step 09a — The setup is kept in the browser's storage, one setup for all devices together; if one of its devices is unplugged the stick does not fly at all — with the throttle gone, half a setup would fly without height control. The simulation is paused while the setup screen is open, and no key reaches the aircraft.
- 2026-11-23 — step 09a — Not done: calibration of end stops and centre (the device's own software does that), buttons for return to home, record and photo (they do nothing yet), and Chrome's way of reporting a hat switch, of which only "up" can be used as a button; in Firefox a hat works in every direction.
- 2026-11-23 — step 09a — Tested with made-up devices only — no flight stick can be plugged into the build session. Which axis the real stick's thumb control is, and whether its hat arrives as buttons or as axes, is not known; the setup screen is built not to need to know.
- 2026-11-27 — step 10 — A place to fly is one object with a fixed set of duties: build the scenery, say where the aircraft starts and how the place is lit, answer "how high is the surface here" and "what does this ray hit", and free everything when it is left. Mountains, ocean, beach and city will each be one such object.
- 2026-11-27 — step 10 — The flight knows the world only as the height of the surface below each spot, obstacles included — simple, fast and exact for terrain, roofs and platforms. The price: nothing can be flown under. A bridge, a pier or an arch needs more than this; decide when the city or the beach asks for one.
- 2026-11-27 — step 10 — The list of places opens with E or a click on the place's name. All five places are listed from the start; the four that are not built yet are marked so and cannot be chosen, and `?env=` with one of them gives the test field and a note — the pilot sees what is coming, and nothing breaks.
- 2026-11-27 — step 10 — Changing the place starts a new flight: aircraft at the start of the new place, motors off, messages cleared. The simulation stands still while the list is open and while a place loads. The old place is freed before the new one is built, so the two are never in memory together.
- 2026-11-27 — step 10 — The test field: ground with a grid of 5 m squares, a landing pad at the start, a cube, a wall, a 30 m tower, a gate of two pillars, a raised platform and three steps with landing marks, and a row of poles. The four straight lines from the start are kept clear, so a first flight straight ahead hits nothing.
- 2026-11-27 — step 10 — A crash is: coming down faster than 3 m/s, touching a surface while moving sideways faster than 2.5 m/s, or flying into the side of something faster than 0.8 m/s. A slower bump into a wall just stops the aircraft. Chosen values — a real camera drone breaks earlier, but a simulator that punishes every firm landing is no fun to learn on. They are in `CRASH_CHOSEN`.
- 2026-11-27 — step 10 — After a crash the aircraft falls, lies tipped over for 3 seconds, and is put back at the start of the place with the motors off ("reset at home" in the plan; the start is used, since the home point may be on a roof). There is no damage model.
- 2026-11-27 — step 10 — A descent by hand is slowed below 7 m, down to 0.5 m/s at the surface, however far the stick is pushed — so an ordinary landing can never be a crash, in the way the real aircraft's landing protection slows the last metres. Above 7 m the full descent speed is unchanged.
- 2026-11-27 — step 10 — An emergency stop in the air now ends in a crash and a new start, instead of the aircraft simply standing on the ground afterwards (Steps 05 and 06 had left that for this step).
- 2026-11-27 — step 10 — The aircraft can stand on anything flat. Take-off and hover heights count from the surface below; the display shows the height above the spot where the motors were started, as the real one does.
- 2026-11-27 — step 10 — "GPU memory stays stable" is checked by a browser test: it loads the place ten times and compares the renderer's counts of geometries and textures. With the cleanup switched off the counts grew on every load, so the test does see a leak. With only one place built, "switching" means loading the test field again; every new place joins that test.
- 2026-11-27 — step 10 — Obstacles cast no shadows for now — the sun's shadow area is a few metres wide and follows the aircraft, so an obstacle cast a cut-off piece of shadow that travelled along. The aircraft's own shadow still falls on the ground and on obstacles. Full shadows come with Step 17.
- 2026-11-27 — step 10 — Each place has one fixed lighting (sky colour, haze, sun) until Step 17 brings the time of day. The seed is handed to every place; the test field does not use it.
- 2026-11-27 — step 10 — Not checked: the frame rate on a real graphics card (the build session draws in software), and whether the crash limits feel right in the hand — both are for the owner to try.
- 2026-11-27 — step 08 — For the camera tilt, whatever was done last counts: a shortcut (level, straight down) pressed while the dial is turned now overrules the dial until the dial has been let go; turning the dial afterwards takes over as before — until now a turned dial always won, and from the keyboard the dial is still springing back for about a tenth of a second after R or F is let go, so X or Z pressed right away did nothing. Found by a browser test that failed now and then.
- 2026-11-29 — step 11 — A sixth place, "Hills", was added as the terrain engine's own place — the engine had to be seen and flown somewhere, and the owner checks work by trying it. Mountains (Step 12) will be made with the same engine and its own shapes; Hills stays as a gentle place to fly.
- 2026-11-29 — step 11 — The land is one endless function of the seed: layers of smooth seeded noise, each finer and lower than the last, a share of them turned into ridges. No stored map and no edge of the world. A place describes its land with a handful of numbers (height and width of the hills, layers, levelled spots).
- 2026-11-29 — step 11 — The surface is defined on a lattice of 2 m and is flat triangles in between. `heightAt` answers with exactly that surface, and the finest tiles draw exactly that surface — so the aircraft stands on what is seen, and there is no step at any tile border by construction. A unit test checks the borders of every tile size.
- 2026-11-29 — step 11 — Tiles: each has 32 × 32 squares; the biggest are 4096 m wide, the finest 64 m (squares of 2 m). A tile is replaced by four of half the size when the viewer is nearer than 1.5 of its side lengths. The nine biggest tiles round the viewer move along with it. That is about 250 tiles and 180,000 triangles in view.
- 2026-11-29 — step 11 — No cracks: tiles of the same size share their edges exactly, and a skirt hangs down from every tile edge to close the slit between tiles of different size — simpler and sturdier than stitching the edges together.
- 2026-11-29 — step 11 — A tile is only replaced once all four smaller ones are built. So there is never a hole while new land is made, and what is drawn once everything has arrived depends on nothing but where the camera is — which is what lets pictures of the land be compared in tests.
- 2026-11-29 — step 11 — Tiles are built by two background workers; the page itself only takes finished tiles in. They are taken in at a rate per second of real time (three per frame at 60 frames a second, up to twelve where frames are long), and unused tiles are thrown away after six seconds. The first version counted per frame, and in the slow test browser the land fell behind a fast flight.
- 2026-11-29 — step 11 — The land's colour is worked out for every pixel from height and slope (low ground, middle, tops, bare rock where it is steep), with a repeating speckle so the eye can judge speed and height. It is the renderer's standard lit material with a small addition to its shader; if a later version of Three.js changes that shader the addition fails loudly instead of leaving grey land.
- 2026-11-29 — step 11 — The start of the hills is chosen for each seed: nearly level ground part of the way down a slope, so the first view shows hills and not a bare top. The spot is put at the middle of the world, so the start is at 0, 0 in every place.
- 2026-11-29 — step 11 — Collision with the land needed nothing new: the land is one more surface height, and the rules of Step 10 apply — coming down gently anywhere is a landing, flying into a slope is a crash.
- 2026-11-29 — step 11 — The chase camera and the free camera are kept above the ground where they are — on a slope the ground behind the aircraft can be higher than the aircraft.
- 2026-11-29 — step 11 — Left out: smooth blending between levels of detail (a tile changes shape slightly when it is replaced; hardly visible on these hills), trees and anything else on the land (Step 12), the land casting shadows on itself (Step 17), and a choice of detail by quality setting (Step 20).
- 2026-11-29 — step 11 — "No visible stutter at 19 m/s" could not be seen in the build session, which draws in software at two or three pictures a second. Measured instead: tiles are never built by the page itself, and the land's own work held a frame up by under 5 ms during a Sport flight. The owner checks the real thing on a real graphics card.
- 2026-11-29 — step 12 — The mountains are the terrain engine with a mountain shape: ranges about 4.6 km across that rise some 800 m above their valleys, sharp crests (most layers of the noise are turned into ridges), fine detail kept to the high ground so crests are craggy and hollows smooth, and valley floors pressed broad and gentle. Half the land is steeper than about 25 degrees.
- 2026-11-29 — step 12 — Colours by height and slope: woods and meadow below about 300 m, thin alpine grass above the trees, snow from about 600 m, and bare rock on every face steeper than about 40 degrees, the snowy heights included. The view reaches 13 km here (5 km elsewhere), with tiles up to 8 km wide at the coarse end.
- 2026-11-29 — step 12 — For every seed a lake and a start are looked for: the lowest, most level ground with higher land round it becomes the lake, and the most level spot some 400 to 760 m away and a little above the water becomes the meadow with the landing pad. The aircraft starts facing the lake.
- 2026-11-29 — step 12 — The lake sits in a basin dug into the land, with a raised shore all round, so its water is one flat sheet whose edge is hidden under the shore; the shoreline wanders in and out. The water is a plain, still, slightly see-through sheet. Step 13 (water system) replaces it.
- 2026-11-29 — step 12 — Until Step 13 the lake holds the aircraft up like ground: it can be landed on. "Touching water ends the flight" belongs to Step 13 and was not built early.
- 2026-11-29 — step 12 — Where woods grow is one rule ("ground cover"): below the tree line, thinning out towards it, not on steep ground, in patches with clearings, not on the landing meadow, not in the lake. The same rule tints the land dark where woods are and decides where single trees stand — so woods show from any distance, although single trees are only drawn out to 1 km.
- 2026-11-29 — step 12 — Trees are not stored: any spot can be asked whether a tree stands there, and the answer follows from the seed. One tree at most per 11 m square, 9 to 19 m tall, smaller near the tree line. About 12,000 are drawn at a time, each square of forest as one object for the graphics card; full trees (trunk, crown in two tiers) within about 260 m, single cones beyond.
- 2026-11-29 — step 12 — Trees are solid: a tree counts as a cone, and flying into one is a crash by the rules of Step 10. A gentle touchdown on a tree is still counted as a landing, which looks odd; left as it is.
- 2026-11-29 — step 12 — The frame budget was not measured on a real graphics card. Counted instead: about 275,000 triangles and 190 draw calls at the start, with trees drawn by the thousand in one call per square of forest. In the build session's software drawing that is about one and a half pictures a second.
- 2026-11-29 — step 12 — Not done: trees casting shadows and the mountains shading themselves (Step 17), obstacle sensing that sees trees (Step 27), anything else on the land such as huts or boulders, and a second kind of tree.
- 2026-12-01 — step 04 — First result from the real Smart Controller: probe 1 of the RC Probe app says FAIL — the sticks do not arrive as an ordinary Android game controller. So a bridge app cannot read them without DJI's software; the route "no DJI software, no DJI account" is closed. This was the expected answer and does not change the plan: the bridge app uses the DJI Mobile SDK. Whether that works with the aircraft off (probe 3) and whether the controller can be a Bluetooth device for the PC (probe 2) are still to be tested.
- 2026-12-01 — step 04 — Probe 2 says PASS on the real Smart Controller: it can announce itself as a Bluetooth LE device and run the test service. The planned link, Bluetooth LE from the controller to the browser, is therefore possible on this hardware. How fast it is (packets per second, measured on the PC's check page) is still to be read off. Probe 3 showed "not in this build", as it should in the small app; it needs the build with DJI's software.
- 2026-12-01 — step 04 — Measured from the PC, the Bluetooth link carried 17 packets per second: it works, but slowly. Two causes are on the app's side and were changed: a packet that was due while the last one was still going out waited for the next tick of a 20 ms clock (17 per second is exactly one packet every 60 ms, three ticks), and the app never asked for a quicker rhythm. Now the next packet goes out the moment the last one is out, and three seconds after a computer starts listening the app asks it for a quicker rhythm, through a second connection of its own to the same computer (the only way Android lets the receiving side ask). The computer may refuse; the report shows the rate before and after. Not tried on the real controller yet.
- 2026-12-01 — step 04 — If the link stays near 20 packets per second it is still usable: each packet carries the latest stick positions, so the cost is delay (about 50 ms), not lost control. The page's mark of 40 was chosen for "feels direct", not as a hard limit. If it stays below about 15, the next link on the list is tried: Bluetooth serial, then Wi-Fi.
- 2026-12-01 — step 04 — With the changed app the real Smart Controller sends 50 packets per second to the PC over Bluetooth LE: every packet the app makes arrives. Question 2 of section 3 is answered with yes — the controller can be a Bluetooth LE device for the browser, fast enough to fly with. The bridge app (Step 23) must do the same two things: send the next packet as soon as the last one is out, and ask the computer for a quicker rhythm once it listens. Which of the two brought the gain was not separated. Only question 1 is still open: whether DJI's software reads the sticks with the aircraft off (probe 3).
- 2026-12-01 — step 03 — The owner flew the simulator in Firefox with a plain USB gamepad (PlayStation-style, two sticks, with an ANALOG button), without any change to the code. First flight with a real game controller; until now game controllers had only been tested with made-up devices.
- 2026-12-01 — step 09b — The RC-N1 on a USB cable was added as an extra step, at the owner's request — it has the same sticks as the controller the owner flies with, and it needs no app and no DJI account, unlike the Smart Controller route.
- 2026-12-01 — step 09b — The browser talks to the controller directly, over Web Serial; no helper program on the PC. The community tools this follows need Python and a virtual gamepad driver; the simulator needs neither. The price: Chrome or Edge, and on Windows DJI's driver (it comes with DJI Assistant 2).
- 2026-12-01 — step 09b — What is sent is what the community tools send: once "a simulator is listening" (command 0x24), then "send me your sticks" (command 0x01) again and again, at most about 66 times a second. The answer holds both sticks and the camera dial as numbers from 364 to 1684. DJI publishes none of this. The checksums are checked against a request frame from those tools, byte for byte.
- 2026-12-01 — step 09b — The controller's buttons are not in that answer, so take-off, landing and the flight modes stay on the keyboard. The stick command (both sticks down and inward) works with the sticks themselves, as on the real aircraft.
- 2026-12-01 — step 09b — Not known until the owner tries it: whether the port opens on the owner's PC, how many answers a second the real controller gives, which way the camera dial counts, and whether "simulator mode" leaves anything behind in the controller. As a caution the instructions say: aircraft off, and switch the controller off and on again before flying for real.
- 2026-12-02 — step 09b — The owner flew the simulator with the real RC-N1 on its USB cable: it works. The route through the controller's serial port, built from community tools without the hardware at hand, needed no correction. The real controller answers 50 times a second, and its camera dial tilts the camera the right way round (a higher number is up, as assumed).
- 2026-12-02 — plan — Milestone 7 added at the owner's request: after release 1.0, an FPV drone, an airplane and a helicopter (Steps 36 to 39). They come last on purpose — the Air 2S and its world are finished first, and the first of these steps moves the Air 2S behind a common aircraft interface so the others can be added without disturbing it.
- 2026-12-06 — step 13 — Water is its level plus up to six sine waves that run across it. The same sum is worked out in two places: by the simulation, for the aircraft, and by the graphics card, for the picture. Where each wave is in its swing is worked out once, in full precision, and handed to the graphics card ready-made, so the two agree however long the simulation has run.
- 2026-12-06 — step 13 — The step asked for a unit test that compares the two. The graphics card's side only runs in a browser, so the comparison is a browser test: a probe draws one pixel off screen with the very text the water's shader uses, and its colour is the height. Measured on the lake: the two agree to within a tenth of a millimetre, on waves a few centimetres high. A unit test checks, in addition, that the numbers handed to the graphics card give the right height in its lower precision.
- 2026-12-06 — step 13 — The water is drawn as rings of points round the viewer that grow apart with distance, not as a fixed sheet per lake — the open sea of Step 14 needs a surface without an end, and a lake is the same surface cut off at its rim. Far from the viewer the points are too far apart to show short waves; there the surface is drawn flatter and the missing waves are counted as roughness, which widens the sun's glitter. What the aircraft meets is always the full wave.
- 2026-12-06 — step 13 — The look: the sky mirrored by angle (hardly at all straight down, almost fully at a flat angle), the sun's glitter, colour and clearness by depth (the bed shows through in the shallows), and a band of foam where the water is thinner than about 20 cm. The depth of a lake is measured once when the place loads, one value for every 3 m. Six further small ripples only tilt the light; they do not move the surface.
- 2026-12-06 — step 13 — Touching water ends the flight: wherever it is deeper than 5 cm, however gently it is touched. The motors stop, the aircraft sinks at 0.6 m/s and tips over, the display says "In the water · flight over", and three seconds later it stands at the start again, as after a crash. Thinner water than that — the wet edge of a shore — is ground like any other. Under water the solid thing is the bed, so the lake no longer holds the aircraft up.
- 2026-12-06 — step 13 — The mountain lake has a light breeze: waves 2 to 7 m long, 7 cm high at the most. Low on the water the dark slopes round the lake are mirrored as a plain tint. Mirroring the real scenery (peaks upside down in the lake) was not built: it means drawing everything twice.
- 2026-12-06 — step 13 — Not done: a splash to see, the aircraft's shadow on the water, a view from under water, whitecaps (Step 14, with the sea), waves running up a beach (Step 15), and sky and sun that change (Step 17; the water takes its sky colour and sun from the place for now). The frame rate was not measured on a real graphics card.
- 2026-12-06 — step 14 — The sea bed lies about 50 m down everywhere and never comes near the surface by itself. Every island is a dome raised from it (a new, optional `mounds` in the terrain shape); the humps of the bed stay on the dome and give each island its coves and hills. — Islands found by chance in generated land cannot be relied on: a seed might have none near the start, or one where the ship should lie. Raised domes put a home island, a rock for the lighthouse and six more islands where they are wanted for every seed, and tests can check it for many seeds.
- 2026-12-06 — step 14 — The layout: the start is a levelled spot about 10 m above the sea on the side of the home island that looks at the others; the ship lies some 250 m off that shore, five buoys mark a way out (a gate, a single mark, a second gate), and the lighthouse stands on its rock about 600 m away. Ship and buoys are moved further out where the water would be too shallow. All islands lie within 3 km; beyond is open sea. — Everything the plan lists is in view from the landing pad, and the open horizon is what makes it a sea.
- 2026-12-06 — step 14 — Ship and buoys ride the swell and are solid as they move: the world's `heightAt` now takes the simulated time as an optional third number, and an aircraft that stands on something follows it up and down. — The plan calls them targets; a deck that the aircraft sinks into or hovers over while the picture moves would break the rule that what is touched is what is drawn. A ship that stood still in a moving sea was the alternative and looked dead. The ship follows the average of the sea under her and pitches and rolls by a degree or two; the cameras do not take the ship into account.
- 2026-12-06 — step 14 — Lighthouse, ship and buoys are built in code from simple shapes, and every size is one number used by both the picture and the collisions (`seaMarks.ts`). The ship is a 44 m coaster with a landing mark on a hatch cover. — As for the aircraft model: no artwork to license, and the two cannot drift apart. The lighthouse's lamp, its turning beam and the buoys' lights belong to Step 18.
- 2026-12-06 — step 14 — The sea's depth, which gives the turquoise shallows and the foam at the shores, is measured once into a texture of 2048 × 2048 over the 6 km square that holds every island, 3 m apart as for the lake. Where a block of it is deep at its corners and middle it is filled in instead of measured. Outside the square the sea counts as deep. — Measuring four million spots would hold up the loading for seconds; this takes about a quarter of a second. It costs 8 MB on the graphics card.
- 2026-12-06 — step 14 — The swell is six waves from 9 to 90 m long that lift the sea by a metre at the most, coming in from the open side. Whitecaps are foam where a short wave rides on a high crest, as a setting of the water's look. Waves do not change near a shore or behind an island. — A sum of a few sine waves is what the water system has, and it must stay the same sum for the aircraft and the picture. Waves that run up a beach are Step 15.
- 2026-12-06 — step 14 — `__sim.reset` takes `x` and `z` besides `height`: a hover over any spot, that high above the land or the water there. — Browser tests are slow without a graphics card; flying to the ship or the lighthouse first would cost minutes on GitHub's machines.
- 2026-12-06 — step 14 — Not done: the scenery mirrored in the sea, a wake or foam round the ship and the buoys, the anchor chain as a real chain, birds, sounds of the sea (the plan gives surroundings' sounds to the environments, but none was built here), and rays for obstacle sensing that see the ship or the lighthouse (Step 27). — Kept to what the step names.
- 2026-12-06 — step 14 (fix) — The patches of sea where whitecaps break have their own drift (`uCapDrift`, speeds `capsX` / `capsZ` in `DRIFT`), wrapped by itself. Before, the shader took 0.3 of the foam's wrapped drift, so the patches jumped by 0.3 of the pattern whenever the foam's drift wrapped (about every 59 s and every 83 s). — The other way, a whole factor and a slower foam drift, would have slowed the foam and the streaks too; this way nothing looks different until the first wrap, and the reference pictures stay. A unit test reads the shader and fails on any part of a drift.
- 2026-12-06 — step 15 — The beach faces south for every seed, and near the start its waterline is dead straight; the bays begin 130 m along and end 1.4 km along, after which the shore is straight for good. — Pier, tower and umbrellas then always stand on the same sand, and a straight shore that runs east–west can be carried on for ever by repeating the edge of the sea's depth map (next line). What differs by seed: the bays, the dunes, the palms, where pier and tower stand, and which umbrellas are taken.
- 2026-12-06 — step 15 — The land of a shore is a new, optional `coast` in the terrain shape: a cut across the shoreline (distance inland → height, and how much of the landscape's hills stays) laid along a line that swings in and out. — Noise alone gives hills, not a beach: a shore needs a known slope where the water meets it, smooth sand where things stand, and dunes only behind.
- 2026-12-06 — step 15 — The sea's depth is measured over a 3 km square at 1.5 m a pixel, and beyond the square it is taken from the square's nearest edge. — Twice as fine as the Ocean's, because here the pilot looks at the water's edge from close by; and a beach has no end, so no square could hold it. Measuring takes about half a second; blocks of land well above the sea are now skipped like blocks of deep water.
- 2026-12-06 — step 15 — The wave run-up is the swell itself: six waves that lift the sea by half a metre at the most, meeting sand that rises one metre in twenty, so the edge of the water travels several metres up and back. Nothing was added to the wave sum. — What the aircraft meets stays exactly what is drawn (checked on the graphics card at the waterline too), and it already looks like a wash. Real waves turn towards a shore, steepen and break; these do not.
- 2026-12-06 — step 15 — The surf is foam only: lines that follow the depth of the bed from 1.9 m in to the shore, three on their way at a time, a new one every 9 s, with ragged fronts and lacy trails. They do not move the surface. The sand is darker and shinier below half a metre, as far up as the swell reaches.
- 2026-12-06 — step 15 — Pier, tower, umbrellas and loungers are built in code from simple shapes, every size one number used by both the picture and the collisions (`beachMarks.ts`), as with the ship. The pier is 150 m long with a landing mark on its head; like everything in this world it cannot be flown under. An umbrella is solid as its canopy, which covers its two loungers.
- 2026-12-06 — step 15 — Palms are the existing forest with a second kind of tree: a bowed trunk and nine drooping fronds close by, five flat ones far off, solid as a shallow dome. They stand upright; a leaning palm would not be where its solid shape is.
- 2026-12-06 — step 15 — Not done: people, boats, beach huts, a road behind the dunes; waves that break; footprints and a splash; lamps on the pier that light up (Step 18); sounds of the surf (the plan gives surroundings their sounds with the places, but none has any yet).
- 2026-12-06 — step 16 — The town is worked out from the seed as plain numbers before anything is drawn (`cityPlan.ts`): road lines, blocks, plots, every building, tree and paving stone. Drawing and collisions both read that one plan. — The same pattern as ship, pier and tower: one set of numbers, so what is seen is what is solid, and the plan can be tested without a browser.
- 2026-12-06 — step 16 — The town stands on dead level ground in a broad valley, 5 m above a straight river, with hills and woods beyond. The start is a landing pad in the middle of a park, facing north up an avenue to the centre; the river is behind the pilot. — Level ground lets streets, pavements and buildings sit exactly on the land; the park gives a clear place to take off with the skyline in view.
- 2026-12-06 — step 16 — Streets are a grid with blocks of 72 to 116 m; every third street is an avenue of 20 m with a double yellow line, the others are 12 m. How built-up a block is falls off from a centre north of the park (and a smaller one over the river): glass towers up to 200 m, then office blocks and flats, then houses with pitched roofs and gardens. About 1,400 larger buildings and 4,700 houses. — Enough variety to look like a town from above and from the street, and towers the pilot must fly round.
- 2026-12-06 — step 16 — Every building is a stretched copy of one box, drawn with all others of its kind of wall in one call; house roofs and trees likewise. Windows come from a small picture made from numbers and repeated by the shader, which counts bays and storeys from each box's size. Three kinds of wall: all glass, single windows, bands of windows. — That is how six thousand buildings stay within a few dozen draw calls.
- 2026-12-06 — step 16 — Collisions use a grid of 32 m squares that lists what stands in each (`solidGrid.ts`): boxes with a level or a pitched roof, and round things (the landmark's parts, tree crowns as domes). The height below the aircraft looks at one square, about twenty things at the most. — Asking six thousand boxes one by one, 120 times a second, would be far too slow.
- 2026-12-06 — step 16 — Every level roof can be landed on; the highest one with room has a landing mark. The landmark is a slim tower of 262 m with a pod at 168 m whose roof has a landing mark too. Towers stop at 200 m so that the landmark is the tallest thing in town for every seed.
- 2026-12-06 — step 16 — Two road bridges cross the river. They are solid down to the water: nothing can be flown under them. — The flight knows the world as one height per spot; flying under things needs more than that and is not in the plan before obstacle sensing (Step 27).
- 2026-12-06 — step 16 — The river is the existing water with small waves and no foam; coming down into it ends the flight, as in the other places.
- 2026-12-06 — step 16 — Streets, crossings and paving are flat paint 4 mm above the land, cut into pieces of 200 m at the most, each layer pulled a little further towards the viewer. — The rule found on the test field: paint on huge triangles flickers, and thin slabs show hairlines.
- 2026-12-06 — step 16 — The browser tests in CI now run in three parts side by side instead of two. — One of the two halves already took 23 of its 30 minutes; the city adds six slow tests.
- 2026-12-06 — step 16 — Not done: cars and people, street lamps and traffic lights, shop fronts, roofs with more than a machinery box and a mast; windows and lanterns that light up (Step 18); shadows of buildings (Step 17); obstacle sensing that sees the landmark, trees and roof pitches (Step 27); flying under bridges; sounds of the town. The frame rate was not measured on a real graphics card.
- 2026-12-06 — step 17 — The time of day is local sun time: the sun is highest and due south at 12:00, with no time zones, no summer time and no longitude. Date and latitude can be given in the address (`date`, `lat`); the panel sets the hour only. — The pilot wants "morning" or "sunset", not a time zone; and a simple clock makes the unit tests simple (east, south at noon, west).
- 2026-12-06 — step 17 — Without anything asked for it is 10:00 on 21 June at 45° north, and the time stands still. — That puts the sun 57° up in the south-east, almost where the fixed sun of the earlier steps stood, so the places look as they were tuned; and a clock that stands still keeps every flight and every test picture repeatable.
- 2026-12-06 — step 17 — The clock moves only with simulated time, at a speed of its own (stopped, real time, 1 min, 10 min or 1 hour a second), separate from the simulation speed. — Pictures and tests stay repeatable, and a pause really stops everything.
- 2026-12-06 — step 17 — Five of the six moments are named after the sun's height (sunrise +1.5°, golden hour +9°, sunset +1°, blue hour −5°), so their hour moves with date and latitude; noon is 12:00 and night 00:00. — "Sunset" must be a sunset in December as well.
- 2026-12-06 — step 17 — A place's `LightingProfile` now means its clear day with the sun well up. Above 20° the light is exactly that; below, curves by the sun's height take over (`sky/skyModel.ts`): weaker and redder sunlight, the sky through sunset and dusk into night. — Six places were tuned by eye for the day; that work is kept, and one model gives all of them their evening.
- 2026-12-06 — step 17 — The sky is a dome drawn round the camera before everything else, and its colour at the horizon is the colour of the haze. It is made brighter or darker with the rest of the picture (tone mapping). — Far land has to melt into the sky; with the flat background colour of before, sky and haze did not match once exposure changed.
- 2026-12-06 — step 17 — Shadows over the whole view come from four shadow maps of 2048 pixels for areas of 16 m, 180 m, 1.3 km and 7.2 km: the first follows the aircraft's own shadow, the others what the camera looks at. Each is a directional light to the renderer; a small replacement in the renderer's shader text makes them one sun (light counted once, shadow from the sharpest map that holds the spot). — The library's own cascaded sun has two maps fitted to the view, too coarse for the aircraft's own shadow; one change in the shared shader text needs no work in any material. The price: no other directional light may be added (moonlight in Step 18 has to use the same lights), and the code throws if an update of Three.js changes that text.
- 2026-12-06 — step 17 — The two widest shadow maps are drawn again only when the view has moved 12 % of their half width or the sun has moved (and after 90 and 360 pictures in any case), never both for the same picture; into the widest only land, buildings and towers are drawn, not trees. — Measured: drawn on a fixed beat they took a picture in the city from 680,000 triangles to 1.4 million several times a second, which stutters on a weak graphics card. An ordinary picture by day now draws the view and the two small maps: 400,000 to 680,000 triangles, against 310,000 to 400,000 without shadows.
- 2026-12-06 — step 17 — The sunlight never comes in flatter than 0.7° and is gone 0.8° below the horizon. — Flatter light makes shadows without end, which no shadow map holds.
- 2026-12-06 — step 17 — The darker it gets, the brighter the picture is made (exposure 1 by day up to 1.6 at night), and the light from the sky falls off far less than the real thing. — A fixed stand-in for a camera that opens up; automatic exposure is Step 18. Without it dusk and night were black.
- 2026-12-06 — step 17 — The water takes its sky, its sun and the light on it from the light of the moment, handed to every place with each frame (`FrameState.light`). — The water does its own lighting in its own shader; without this it stayed at noon.
- 2026-12-06 — step 17 — The time of day panel (L) sits along the bottom and the view behind it keeps being drawn while the simulation waits. — The pilot has to see what the slider does.
- 2026-12-06 — step 17 — Not done: the moon, moonlight and stars (the moon's place is worked out and tested, nothing is drawn; Step 18); lights at night (Step 18); automatic exposure (Step 18); shadows on water (the water has its own shader); clouds and weather (Step 19); shadow maps chosen by quality setting (Step 20); soft blending where one shadow map hands over to the next. The frame rate with shadows was not measured on a real graphics card.
- 2026-12-06 — step 17 — Browser tests now have 60 s by default instead of 30 s, and the keyboard tests of the stick monitor 120 s. — With shadows the software renderer draws fewer pictures a second; two keyboard tests that run in real time took 8 s on a developer's machine and ran out of their 30 s on GitHub's, which are about four times slower.
- 2026-12-06 — step 17 — A step of the test hook draws only the shadow maps that need it, and the near maps rest while the flight stands still; `step(0)` still draws all four. — A paused page drew two shadow maps for every picture for nothing, and every step of a test drew all four. Measured afterwards: this is less to draw (test field, paused: 2,750 triangles instead of 4,466), but without a graphics card it is not faster; there the cost of shadows is the lookup for every pixel, about 40 % of a picture's time by day.
- 2026-12-06 — step 17 — The browser tests in CI run in six parts instead of three, one test at a time on each machine, and tests of the heavy places have 360 s instead of 240 s. — By day a picture now takes about 40 % longer without a graphics card. GitHub's report showed the heavy tests at 200 to 250 s against 35 to 40 s here, right at their limit, and tests that run in real time starved next to them.
- 2026-12-11 — step 18 — Moonlight uses the sun's four shadow maps: the light that casts shadows is the sun by day and the moon once the sun is 4° to 9° down (`SceneLight.lightDirection`, `lightFrom`). — Every directional light counts as the sun (step 17), and sun and moon are never both wanted: the sunlight is gone 0.8° below the horizon, so the changeover happens in the dark.
- 2026-12-11 — step 18 — The moon's phase follows the date: new moon on 6 January, 29.53 days to the next. On the default date (21 June) the Night moment has a waning moon 16° up, so it is a moonlit night; a night without a moon is `?date=1-6`. — A full moon every night would be wrong half the time, and tests need both kinds of night.
- 2026-12-11 — step 18 — Stars are worked out in the sky's shader (a grid on a cube round the viewer, about 3,900 stars, turning about the pole with the hour and the date), not drawn from a catalogue. The moon is a disc lit from where the sun really is, so its phase and tilt are right. — No data to load, and nothing to draw besides the dome that is there already.
- 2026-12-11 — step 18 — Lamps are glowing points and pools of light on the ground (`core/lamps.ts`); no lamp is a real light. The light under the aircraft is a pool on the surface below it as well. — A real light costs every pixel of every material, and a thousand street lamps cannot be real lights; so a lamp does not light walls, trees or the aircraft. Bloom in Step 20 will make lamps glow further.
- 2026-12-11 — step 18 — Lit windows are part of the walls' shader: every window has a number of its own and is lit while that is below the share lit, which follows the clock (homes in the evening, offices earlier, few in the small hours) and the lamps. Far walls glow evenly at the mean. — No texture per building, windows switch on and off one by one as the hour moves, and no sparkle where a window is smaller than a pixel.
- 2026-12-11 — step 18 — Street lamps stand every 44 m (both sides of an avenue, by turns left and right of a street) and are solid posts 8.5 m high. High roofs and the landmark carry red lights; bridges, the pier, the ship, the buoys and the lighthouse are lit; the lighthouse's two beams turn once in 12 s of simulated time. — The plan's list, and what a pilot needs to see obstacles at night.
- 2026-12-11 — step 18 — The aircraft's lights (`LIGHTS_CHOSEN`): red under the front arms, green blinking at the back, lit by day too; the white light underneath comes on below 5 m in the dark while the motors run. — As on the real aircraft; DJI publishes no numbers for them, so they are chosen values.
- 2026-12-11 — step 18 — Automatic exposure measures a small copy of the view (64 × 36 pixels, drawn into a corner of the canvas at the exposure of the time of day) and corrects only a picture that is much darker (below 0.13 of white: up to 1.5 times brighter) or much brighter (above 0.78: down to 0.6) than usual, in steps of an eighth of a doubling; `?autoexposure=0` switches it off. — By day the places keep the look that was tuned by hand and the reference pictures stay as they are; the same view always gets the same exposure, which picture tests need; and drawing into the canvas needs no second set of shader programs.
- 2026-12-11 — step 18 — The light from the sky at night is lower than in step 17 (0.17 of the day's instead of 0.3). — With moonlight and automatic exposure the land glowed against a black sea.
- 2026-12-11 — step 18 — Not done: lamps that light walls and things, light shining out of windows onto the street, headlights and traffic, the lighthouse's beam sweeping over land and sea as light, bloom (Step 20), clouds over the moon (Step 19). The look of the night and the frame rate were not checked on a real graphics card.
- 2026-12-11 — step 19 — The wind is a mean speed 10 m above the ground that grows with height (power law, exponent 0.16, counted from 2 m up to 600 m), with gusts made of four slow sines of simulated time (3 to 23 s) that also swing its direction by up to 28°. — Plain numbers of height and time: the same flight meets the same wind, and tests can ask for it at any moment. No turbulence behind hills or buildings.
- 2026-12-11 — step 19 — The aircraft's drag is measured against the air, and the flight controller keeps an estimate of the wind (it follows the real wind within 0.6 s) and leans against the push it expects. In wind it may tilt up to 35°, which DJI publishes for Normal mode "in strong wind"; Cine gets the same. — Without the estimate the aircraft sagged off its spot in every gust. 35° and the drag that gives 19 m/s in Sport put the strongest wind it can hold against at about 19.3 m/s; that limit is worked out, not published (DJI says only that it resists 10.7 m/s).
- 2026-12-11 — step 19 — "High wind" is warned of from 8 m/s felt over a couple of seconds (off again below 7), "Wind too strong" when the tilt is all but used up. — DJI gives 10.7 m/s as the most the Air 2S resists, the top of wind force 5; the warning comes at the bottom of that force, as a warning should. Not published by DJI: both thresholds are chosen (`WIND_CHOSEN`).
- 2026-12-11 — step 19 — Five kinds of weather (`sky/weather.ts`): clear (no wind), hazy (2 m/s), overcast (4 m/s), windy (7 m/s, gusty) and fog (1 m/s, 300 m to see). Clear changes nothing, so every clear-day picture and flight test is as before. All winds come from 250°. A wind of one's own can be given in the address (`?wind=`, `?winddir=`, `?gusts=`). — The windy day stays below the warning at 10 m and reaches it higher up, which is how a pilot meets wind.
- 2026-12-11 — step 19 — The weather is chosen in the time of day panel (L) with the keys C H O W F, and named in the corner next to the time. — One panel for "what is it like outside" rather than a second one; the letters are free while the panel has the keyboard.
- 2026-12-11 — step 19 — Clouds are one level sheet worked out in the sky's shader (repeating noise, five layers), drifting with simulated time at twice the ground wind plus 5 m/s. They hide sun, moon and stars and cast no shadows; an overcast sky takes the sunlight away altogether. — No extra geometry and no texture, and the cost is nothing on a clear day. Cloud shadows moving over the land would need the land's and the water's shaders.
- 2026-12-11 — step 19 — Haze and fog are the distance haze brought closer, the same at every height, and the camera's far limit comes in with it. In weather that veils the sky the haze gets the colour the sky is shown in after tone mapping, worked out again in plain numbers (`sky/toneMap.ts`). — The renderer mixes haze in after tone mapping, so fogged land was paler and bluer than the fog in the sky and showed as a band at the horizon. Clear days keep the old colour, so their reference pictures stand.
- 2026-12-11 — step 19 — By night cloud and haze give the land less light than a clear sky, not more. — The extra light from the sky by day is scattered sunlight; kept at night it made the hills brighter than an overcast night sky.
- 2026-12-11 — step 19 — Not done: water, whitecaps and trees that follow the wind; shadows of clouds; rain and snow; fog with a top to climb out of; turbulence; a wind sock or any other sign of the wind's direction in the world; wind as a sound of the place (the rushing air of the aircraft does follow the wind). How the wind feels on the sticks and the look in motion were not checked on a real graphics card.
- 2026-12-11 — step 20 — At the owner's wish this step also lets the aircraft fly under things. What is solid over a spot is now a list of spans from a bottom to a top (`Spans`), and the flight asks for the room round the aircraft's height: its floor and its ceiling (`FlightWorld.spaceAt`). A place without it has only heights, as before. — One height per spot (the decision of Step 10) could not hold a bridge. Spans keep everything that worked: `heightAt` is still the top of everything, and land, roofs and platforms need nothing new.
- 2026-12-11 — step 20 — A gap lower than 0.5 m is no room. The aircraft stops climbing 0.15 m below a ceiling (`CRASH_CHOSEN.headroom`); touched gently it only stops, climbed into faster than 0.8 m/s it is a crash, like flying into a wall. — The aircraft is about 0.1 m high and its propellers are on top; the same speed limit as for walls keeps one rule for "bumped into something".
- 2026-12-11 — step 20 — Room below: the new arch on the test field (8 m wide, 4 m high), conifers and palms (crown above a bare trunk), the city's trees (egg-shaped crown above a trunk), the two city bridges (deck, rails, lamp posts; piers and abutments solid) and the Beach's pier (deck and beams; every pile solid). Still solid to the ground: the lifeguard tower, umbrellas, lighthouse, ship and buoys. — Those are the things a pilot wants to fly under; the others have nothing to fly through. The trees' trunks are solid, so "between the trees" is flying, not ghosting.
- 2026-12-11 — step 20 — The chase camera stays below the ceiling of the room the aircraft is in. — Otherwise it sat inside the bridge deck and showed nothing.
- 2026-12-11 — step 20 — Four graphics qualities as plain numbers (`core/quality.ts`): Low (shadow maps 1024, less detail, one device pixel per pixel), Medium (2048; exactly the picture as before this step), High (3072, detail about 1.4 times as far, post-processing with 4 samples) and Ultra (4096, about twice as far, 8 samples). — Medium unchanged keeps every reference picture and every test as it was; everything better is added above it.
- 2026-12-11 — step 20 — Without a choice the quality is picked by the machine: High with a graphics card, Medium when the browser draws in software. The address (`?quality=`) overrules the choice. The choice and dynamic resolution are kept in the browser (`air2s-sim.graphics`). The panel is on key G and on a label in the corner. — A new pilot with a graphics card should see the better picture without finding a setting first; Ultra stays a choice because it costs about twice as much as Medium.
- 2026-12-11 — step 20 — Post-processing is a short pipeline of our own (`core/postProcess.ts`) rather than three's `EffectComposer`: scene into a multisampled half-float target, glow from six levels of blur, then one pass for tone mapping, colour space, grade and a grain against banding. — The composer's passes cannot keep a multisampled picture between them, and this needs only three small shaders. The glow is taken from the picture before tone mapping, so only what is really bright glows (the sun's glitter, lamps, lit windows).
- 2026-12-11 — step 20 — The glow's threshold is lower at night (0.45 against 1.1 by day) and it is stronger there. The grade is light: saturation +10 %, contrast +16 %, corners 6 % darker. — By day nothing but the sun's glitter should glow; at night lamps are dim in absolute numbers and would not glow at all with the day's threshold.
- 2026-12-11 — step 20 — With post-processing the haze is mixed in before tone mapping, so it gets the raw colour of the horizon there (`applyHaze`, `beforeToneMapping`). — Without that, fogged land had another colour than the sky behind it in High and Ultra.
- 2026-12-11 — step 20 — Dynamic resolution aims at 60 pictures a second: below 55 over three quarters of a second it draws 10 % less sharp, down to half; after four good seconds it tries a step up, and waits twice as long after each failed try. It is off on a software renderer. — Steps with a wait rather than a controller: a picture that keeps changing sharpness is worse than one that is a little soft.
- 2026-12-11 — step 20 — Budgets per quality are measured in the Beach from 120 m above its start, one picture with all four shadow maps: Low 1.1 million triangles and 520 draw calls, Medium 1.5 million and 670, High 2.0 million and 780, Ultra 3.0 million and 1,060 (measured: 0.95, 1.34, 1.77, 2.64 million). A browser test holds each quality to its budget and checks that each draws more land than the one below. — One place, one view, the costliest kind of picture: a number that moves when something gets heavier by mistake.
- 2026-12-11 — step 20 — Not done: darkening in corners (ambient occlusion), softer shadow edges, the scenery mirrored in water, motion blur, smooth blending between levels of detail, rays that see the crowns of trees (Step 27), flying into buildings. Not checked on a real graphics card: how High and Ultra look and how fast they run, the glow and the smooth edges in motion, dynamic resolution on a real screen, and how flying under things feels on the sticks.
- 2026-12-12 — plan — The owner will not use the DJI Smart Controller, so everything about it is skipped: Milestone 4 (Steps 21 to 25: protocol, the RC Bridge app, the Bluetooth link, the full controller mapping) and the rest of Step 04 (probe 3 with the DJI software, part A). Decision 3 of section 2 is dropped and `rc-bridge/` will not be created. The next step after 20 is 26. — The owner's decision. They fly with the DJI RC-N1 by USB cable (Step 09b), a flight stick, a gamepad or the keyboard. What Step 04 built (`rc-probe/`, the check page, the checklist, their tests and the `rc-probe.yml` workflow) stays in the repository unused; removing it is a separate decision.
- 2026-12-12 — step 26 — The battery runs down by the power the aircraft draws, not by the clock: hover power, a little less in forward flight (air flows through the propellers by itself), plus the push against the air (drag times speed) and the lifting of its weight in a climb. Three numbers are tuned so that the published figures come out together: 30 minutes hovering, 31 minutes at best (at about 5 m/s) and 18.5 km at best (18.3 km here, at about 14 m/s). A unit test holds them. — One model that agrees with everything DJI publishes, and that makes Sport mode, climbing and wind cost what they should without a number for each.
- 2026-12-12 — step 26 — Airspeed counts, not ground speed: holding against a 12 m/s wind costs as much as flying at 12 m/s. Standing on the ground with the motors running takes a quarter of the hover power, and motors off takes nothing.
- 2026-12-12 — step 26 — What the battery does: "low" at 20 % (a warning only); a 10-second countdown and then the return by itself when the charge is only just enough for the way home (the climb, the flight back against the wind it feels, the landing, 2 % to spare); the landing that cannot be stopped at 10 %, or sooner from high up; motors off at 0 %. With 10 % or less the motors are not started. Space during the countdown stays out, and the aircraft does not ask again in that flight; stopping a return the battery began counts as the same answer. — 20 % and 10 % are chosen; the countdown and "returns unless the pilot acts" are the manual's.
- 2026-12-12 — step 26 — A landed aircraft keeps what is left in its battery. A new flight (Backspace, another place, the reset after a crash) starts with a full one, or with what `?battery=` asks for. `?drain=` makes it run down up to 60 times as fast (0: never), so that the warnings can be practised in a minute. With a fast drain the thresholds move with it: the way home and the way down cost that much more.
- 2026-12-12 — step 26 — Return to home: further than 50 m from home the aircraft turns towards it, climbs to 100 m above the home point (or stays where it is, if higher), flies back in a straight line at 12 m/s and lands on the home point; between 5 m and 50 m it flies back at the height it has (at least 2 m) at 3 m/s; nearer than 5 m it lands where it is. `?rthalt=` sets the height (20 to 500 m). — These are the numbers the Air 2S manual is known for. The manual could not be opened from the build session (the files are too large for it), so they are in `RTH_CHOSEN` as chosen values until checked.
- 2026-12-12 — step 26 — While it returns the sticks do nothing; H again or Space ends it and the aircraft hovers. The take-off / landing button lands it where it is, and the stick command held for 2 seconds still stops the motors. — The real aircraft lets the pilot change speed and height on the way; left out as not worth its rules. Being able to stop it at any moment is what matters.
- 2026-12-12 — step 26 — The return flies like Normal mode whatever mode the switch is in, and leans against the wind like any flight, so in a strong headwind it comes home slower than 12 m/s. The battery's sum uses the wind the aircraft feels where it is; higher up the wind is stronger, which the 2 % to spare has to cover.
- 2026-12-12 — step 26 — On the way home the aircraft looks 24 m ahead along the line, as far as its forward sensors reach, at the heights of the world: where something stands higher than it flies it slows down, climbs to pass 5 m above it and stays that high; over water it keeps 5 m above the surface; under a bridge it stays below the deck until it is out from under it. — This stands in for obstacle sensing until Step 27, which has it look with the real sensors (`TODO(step-27)` in `returnHome.ts`). It is kinder than the real thing: it sees thin things and trees that the sensors may miss.
- 2026-12-12 — step 26 — H is return to home on the keyboard and Y on a gamepad, as the stick monitor already showed. With an RC-N1 on a cable (it reports no buttons) and with a flight stick, H on the keyboard does it. The display shows a blue "RTH" while it returns, the battery turns amber and red, and the status line says how far it is to home, counts the countdown down and names the key that stops it.
- 2026-12-12 — step 26 — The flight stick setup (J) asks for one more button, "Return to home", after flight pause. A setup saved earlier has none until the pilot goes through it again; H on the keyboard works next to any device.
- 2026-12-12 — step 26 — Battery and return each have their tones: rising and falling notes for the return, the harsh square notes for the battery's warnings. An empty battery reports itself ("Battery empty · motors stopped") instead of the pilot's "Emergency stop".
- 2026-12-12 — step 26 — Not done: obstacle sensing on the way home (Step 27); returning when the controller's signal is lost (Step 29); changing speed and height during the return; a precise landing by the camera; an estimate of the remaining flight time on the display; a battery that sags in the cold or ages. Not checked against DJI's manual: the return's numbers. Not tried by a person: how the warnings and the return feel in a real flight, and how the tones sound.
- 2026-12-13 — step 27 — The sensors do not use the places' `raycast`, as the plan's line for this step says, but measure the rooms the flight itself collides with (`roomAt`): along a line, where could the aircraft no longer be? — The places' rays see the land and boxes only, not trees, the ship, the lighthouse or the pier, and making them complete would have meant a second description of every solid thing that has to agree with the first. This way the sensors see exactly what the aircraft can fly into, undersides of bridges and crowns of trees included, with nothing to keep in step. `raycast` stays in the `Environment` interface, used by nothing in the flight.
- 2026-12-13 — step 27 — Four sensors with the published reach (forward 23.8 m, backward 23.4 m, upward 28.6 m, downward 8 m), none to the sides. Ahead and behind they look level along the nose, whatever the tilt, on the line of flight and 0.4 m to either side of it, 30 times a second. Up is the underside of what is above the aircraft, down the surface or the water below it. — The real sensors see a cone (about 36° to either side ahead) and fail on thin wires, glass, water and in the dark; these see everything solid, in any light. That is kinder than the real thing and is said in the README.
- 2026-12-13 — step 27 — Braking: the aircraft is never faster towards something than lets it stop 2 m short of it with gentle braking (0.7 of the hardest braking its flight mode has), and when it first sees something while faster than that, it may tilt up to 35° to brake, whatever the mode. From 15 m/s in Normal mode it stops 1.8 m from a wall, from 5 m/s in Cine mode 1.7 m, and with 8 m/s of wind behind it still more than 1.5 m. The same law holds a climb 0.8 m below a roof. — DJI publishes no braking distances. The published reach of 23.8 m and "effective sensing speed up to 15 m/s" only fit together with braking harder than Normal mode's 25° tilt gives, which is why the 35° is allowed.
- 2026-12-13 — step 27 — It does not brake for what is to its side (no sensors there, as on the real aircraft): flying sideways or diagonally into something is still a crash. Nor does it brake when it merely drifts towards something with the sticks centred in wind.
- 2026-12-13 — step 27 — Bypass: flying forward in the phase `flying`, when straight ahead is blocked within 16 m the aircraft tries 15° and then 30° to either side (a way counts as free with 10 m of room and 1.2 m to either side), keeps a way once chosen for as long as it is free, flies round at 5 m/s at most with the nose where the pilot put it, and with no way round climbs over at 2 m/s if it has 3 m of room above; with no way at all it brakes. The pilot's throttle overrules the climb. Backwards it only brakes. — DJI's APAS is not published in such detail; chosen to be simple to predict. It finds no way out of a dead end and does not plan a path.
- 2026-12-13 — step 27 — Sport mode switches the sensors off, as on the real aircraft, and the corner label says so. A return to home always senses, whatever the setting and the mode.
- 2026-12-13 — step 27 — The return to home no longer knows the heights of the world ahead (the stand-in of Step 26): it looks with the forward sensors along the line home, at its own height and up to 4 m below it, and where something is in the way it stops 3 m short, climbs in steps of 5 m until the way is free and stays that high. — The sensors do not see water, so over water it now keeps the height it has rather than climbing to 5 m above it.
- 2026-12-13 — step 27 — A new pilot gets "brake". O, or a click on the corner label, goes round brake, bypass, off; the choice is kept in the browser, and `?avoid=off|brake|bypass` in the address has the last word. The flight model's own default is off, so unit tests of flight are what they were; browser tests that fly into something on purpose say `avoid=off` or fly in Sport mode.
- 2026-12-13 — step 27 — The display shows what the forward, backward and upward sensors see nearer than 10 m: a bar that grows as it comes nearer, with the distance ("Ahead 4.2 m"), yellow, orange from 5 m, red from 2.5 m; ahead and above over the middle of the picture, behind below it. The downward sensor has no bar: the height is already on the display, and its work is the slow descent near the ground. — Our own layout, not a copy of DJI Fly's.
- 2026-12-13 — step 27 — Beeps: once a second for something nearer than 10 m, twice from 5 m, four times from 2.5 m, and higher each time. Only for what the aircraft flies towards or is held back from, not for something it hovers next to. — The real controller beeps for as long as something is near; an aircraft parked under a tree would beep for ever.
- 2026-12-13 — step 27 — Messages: "Obstacle ahead · braking", "Obstacle behind · braking", "Obstacle above", "Obstacle ahead · going round", "Obstacle ahead · climbing over". One at a time, not replaced within 2 seconds, and not repeated while the sensors still hold the aircraft.
- 2026-12-13 — step 27 — The sensors cost about 8 ms of work for every second of flight in the city and in the mountains, measured in the build session (10 ms set to bypass) — under 1 % of the time there is, so every sensor is simply read every time, 30 times a second.
- 2026-12-13 — step 27 — Not done: sensors that fail in the dark, on thin things, on glass and over water, as the real ones do; the cone of the real sensors; going round when flying backwards; a way out of a dead end; a map of where it has been (the real APAS 4.0 builds one); obstacle sensing during an automatic landing (the landing protection of the real aircraft). Not checked: how braking and going round feel in the hand, and how the beeps sound — both are for the owner to try.
- 2026-12-13 — beach (between steps 27 and 28) — At the owner's request, with four photographs of the California coast, the Beach got a town and cliffs before Step 28. The start, the pier, the tower, the umbrellas and the sea in front of them are where and what they were; three of the four reference pictures of the Beach did not change. — The request named the place, and what was there already works.
- 2026-12-13 — beach — The town stands behind the dry sand on ground levelled to the height of the pier's deck (3.1 m): a boardwalk of planks along the shore with palms and lamps, two rows of beach houses (2 or 3 storeys, eight wall colours, pitched or flat roofs, the front row with yard walls and balconies), a street behind them, and east of the pier the hotel: a main house of 7 storeys 118 m long, a wing at either end, a tower of 9 storeys with a landing mark on its roof, a pool terrace with umbrellas, a car park across the street. — Like the photographs: houses right on the sand, one big cream-coloured hotel with red roofs. No real hotel or town is copied.
- 2026-12-13 — beach — The town is drawn with the city's pieces (instanced boxes with the window shader, merged paint), and the pool, the boardwalk, the street and the parking bays are paint. — A few dozen draw calls for the whole town; the pool as real water would have needed a second sea.
- 2026-12-13 — beach — The cliffs are the land itself: 230 m west of the start the shore's cut changes from sand to a rock face of 13 to 36 m with a bluff of about 43 m above it, with a ragged shoreline, two headlands and a cove between them that has a pocket of sand. The terrain got three general features for it: other cuts along stretches of a coast, coves and headlands at spots along it, and rectangles levelled to a height. — The land is one height for every spot, which is all a cliff without overhangs needs, and the flight, the sensors and the shadows work on it as on any land.
- 2026-12-13 — beach — Steep ground is drawn as rock: banded brown on the face, pale on steep ground above 9 m. Conifers grow on the cliffs and palms stay east of them. — The photographs show sandstone bluffs with cypress and pine on top.
- 2026-12-13 — beach — The rocks in the sea (the rock with the arch and five stacks) are not land but meshes of their own, made from a grid of heights at 1 m; the same grid is what is solid, and under the arch it holds a ceiling. The arch is 12 m wide at the water and 13 m high. — The land cannot have a hole in it. One set of numbers for what is drawn and what is solid, as everywhere else.
- 2026-12-13 — beach — The obstacle sensors see houses, the hotel, the rocks and the inside of the arch without any change: they measure the rooms the flight collides with. A browser test flies through the arch with the sensors on and is stopped in front of the rock beside it.
- 2026-12-13 — beach — A seed keeps the swell it had: its direction is drawn before anything new. — Otherwise every picture of the Beach's sea would have changed for no reason.
- 2026-12-13 — beach — Not done: a waterfall into the cove, a building on the pier's head (one photograph has one), people, cars and cyclists, overhangs and caves in the cliffs, surf that breaks on the rocks, waves that turn into the cove, lamps that light the walls. Not checked on a real graphics card: how the town and the cliffs look with High and Ultra, and the frame rate.
- 2026-12-14 — step 28 — A photo and a video are of the view that is on the screen, whichever of the three it is, without the display's text. — One rule that needs no explaining: what is saved is what is seen. In the drone camera view that is what the aircraft's camera would record; the chase and the free view give pictures of the aircraft itself, which a pilot wants too.
- 2026-12-14 — step 28 — Zoom, exposure compensation and grid lines belong to the aircraft's camera and show in the drone camera view only; changed in another view, the message says where they show. — A zoomed chase camera would put the aircraft out of the picture, and one camera with settings that sometimes count for another would be hard to follow.
- 2026-12-14 — step 28 — A photo is the same view drawn once more, larger, on the screen's own canvas, copied out at once, and the screen's picture is drawn again before the browser shows anything. Its width goes with the graphics quality: 1920 (Low), 2736 (Medium), 4104 (High), 5472 (Ultra, the published width of the real photos); its shape is the window's, so the photo frames exactly what the screen frames (a 16:9 window on Ultra gives the real camera's 5472 × 3078). — Drawing into a picture off the screen was the other way; the renderer does not tone-map there, so the colours would have needed a second path. A photo in the sensor's own 3:2 shape would show more above and below than the screen and the grid lines.
- 2026-12-14 — step 28 — If the graphics card reports an error for the large picture (too little memory, most likely), the photo is taken again at the size of the screen and a message says so. — Better than a black photo. Whether Ultra's 20 megapixels with eight samples fit a real card could not be tried here.
- 2026-12-14 — step 28 — Video is the browser's own recorder on the canvas: 30 pictures a second, MP4 (H.264) where the browser offers it and WebM otherwise, about 5.5 bits a pixel between 6 and 45 Mbit/s, no sound, in pieces of a second, ended by itself after 10 minutes. — No library and no encoder of our own. The real aircraft records no sound either. The limit keeps a forgotten recording from filling the browser's memory: the file is held there until it is saved.
- 2026-12-14 — step 28 — A video has one size. While one is recorded, dynamic resolution rests, a photo is the screen's picture at its own size, and a change of the picture's size (the window, the graphics quality) ends the recording and saves it. — A stream that changes size in the middle breaks some encoders; ending cleanly loses nothing that was recorded.
- 2026-12-14 — step 28 — Files are named `Air2S-day-time-number` with the pilot's own clock and a running number of the visit, and go where the browser puts downloads. — No maker's name in a file the simulator makes. A page cannot choose a folder without asking for every file.
- 2026-12-14 — step 28 — Digital zoom is steps of 1×, 2×, 3×, 4×, 6× and 8×, whatever the size of the video; it narrows the field of view, so the zoomed picture stays sharp. — DJI's largest zoom depends on the video size (4× at 4K, 6× at 2.7K, 8× at 1080p) and enlarges pixels; the simulator has no video sizes to choose yet, and a blurred picture would teach nothing.
- 2026-12-14 — step 28 — Exposure compensation is ±3 EV in thirds and multiplies the exposure of the picture, on top of automatic exposure; the meter does not see it. — The range is the one commonly given for this camera; it was not found on DJI's specification page, so it is kept with the chosen values (`CAMERA_CHOSEN`). The picture on the screen is the photo and the video, so there is no separate exposure for them.
- 2026-12-14 — step 28 — Keys: [ and ] zoom, ; and ' exposure, Y grid lines, U clean view; B and C were already the photo and the record button. The camera's readouts are a strip above the status line, not part of the flight display. — The flight display shows the simulation's state and nothing else; the camera's settings are not part of it. In the clean view a running REC stays, so a recording is not forgotten.
- 2026-12-14 — step 28 — The shutter and the record button count when they go down, read once for every picture, and do nothing while a list or the flight stick setup is open. — A button pressed to answer the setup must not take a photo.
- 2026-12-14 — step 28 — Not done: video sizes and frame rates to choose, zoom that follows them, photos in 3:2 whatever the window, bracketing, panoramas, the automatic flights (QuickShots are Step 31), sound in the video, a self-timer, a gallery, focus and aperture, motion blur. Not verified: anything on a real graphics card — large photos, MP4 from real Chrome, the size and smoothness of a recording.
- 2026-12-14 — step 29 — The pilot stands at the home point, with the controller 1.5 m above it, for the whole flight. — The simulator has no pilot to place; the home point is where the motors were started, which is where a pilot stands. The signal is full while the motors are off.
- 2026-12-14 — step 29 — The signal is a number of decibels to spare: 20 · log10(range / distance), less 1 dB for every metre of something solid in the straight line between pilot and aircraft, at most 40 dB. 0 and less is no signal; below 6 dB it is weak (good again from 8 dB, heard again from 2 dB, so it does not flicker). Five bars are 20 dB and more. — The range in the open is the published 12 km (FCC; 8 km CE). The rest is chosen: DJI publishes no link budget. In the open the signal falls with the square of the distance, which is physics; 1 dB a metre and the cap of 40 dB are a guess that gives the right feel: behind one tree nothing happens, behind a house the bars drop, behind a hill or a tower block the 12 km shrink to about 120 m. Water takes nothing away.
- 2026-12-14 — step 29 — What is solid is asked of the same rooms the flight collides with, every 1.5 m along the line (at most 160 spots, so coarser beyond 240 m), ten times a second, and the result is smoothed over 0.6 s. — Nothing new to keep in step with the places, as with the obstacle sensors. Far away a thin thing can fall between two spots; land and buildings do not.
- 2026-12-14 — step 29 — Without a signal the aircraft flies as with centred sticks and no buttons: it hovers. After 6 seconds it returns to home by itself; `?signallost=hover` or `land` chooses otherwise. A take-off is finished first; a landing or a return that is under way goes on. — "Failsafe RTH automatically activates after the remote controller signal is lost for more than 6 seconds" is DJI's manual. The three choices are the ones commonly described for DJI's app; they were not found in the manual pages read. A controller that is unplugged from the PC counts the same; before, the aircraft hovered for ever.
- 2026-12-14 — step 29 — When the signal is back during such a return, the return goes on, and the pilot can stop it with the return-to-home button or flight pause. — What the real aircraft does then was not found in the manual; this is the choice that never surprises: the aircraft keeps doing the safe thing until told otherwise.
- 2026-12-14 — step 29 — Not built: the 50 m the real aircraft first flies back along the way it came before it turns for home. — It needs a record of the flown path; the straight return with its obstacle sensors gets home as well. Noted as not there yet.
- 2026-12-14 — step 29 — The picture and the numbers on the display stay live while there is no signal. — On the real aircraft the picture freezes, because picture and control share the radio. A black screen in a simulator teaches little, and the pilot here also watches from the chase camera, which the real one never has. The display says "No signal" in red and the status line counts down to the return.
- 2026-12-14 — step 29 — The height limit is 120 m above the home point to begin with; Q goes through 120 m, 250 m and 500 m, and the choice is kept in the browser. `?maxheight=` takes 20 to 500 m. — 120 m is the legal ceiling in most countries and the app's usual starting value; 500 m is the most the real one allows. The three steps stand in for a slider until the settings screen exists (Step 34). The default and the range were not confirmed on DJI's pages in this session; they are held with the chosen values (`LIMITS_CHOSEN`).
- 2026-12-14 — step 29 — There is no distance limit unless the address gives one (`?maxdist=`, 15 to 8000 m). — As on the real aircraft, where it is off to begin with. A key for it would be one more thing to explain; it waits for the settings screen.
- 2026-12-14 — step 29 — A limit holds back only what the pilot asks for: the climb, or the part of the speed that leads away from home. The aircraft stops 0.3 m short of it. Above or beyond a limit (after the limit was lowered, or blown out by wind) it is not forced back down; outside the distance limit it comes back in slowly while a stick is held. A return to home may climb above the height limit to get over an obstacle; its usual height is capped by the limit. — "You can still control the aircraft, but you cannot fly it any further" (the manual). Safety comes before the limit on the way home.
- 2026-12-14 — step 29 — The flight model itself has no limits and a signal that never fades unless told; the app sets 120 m and 12 km. — Every older unit test of flight stays what it was, as with the obstacle sensors. Of the 249 older browser tests one met the new rules: the fast flight over the hills, 80 m up and more than a kilometre out, lost its signal behind a ridge and turned for home. That is the model working; the test is about land arriving, so it now opens with `?range=off`, which switches the signal model off.
- 2026-12-14 — step 29 — Sources for this step: DJI's support page for the range, and a copy of the Air 2S user manual read page by page on manualslib (failsafe after 6 s, the 50 m back along the route, behaviour at a limit, the words of the warnings). Not found or not confirmed: the default and the range of the height limit, the range of the distance limit, what happens when the signal returns during a failsafe return. Not verified: how any of this compares with the real radio; the owner has flown the real aircraft and can say whether the bars drop too early or too late.
- 2026-12-15 — step 30 — Spoken messages use the browser's own voice (speech synthesis), not sound made in code like everything else. — A voice cannot be built from a few sine waves, and the rule is no sound files. The price: the voice is whatever the pilot's machine has (it differs between Windows, macOS and Linux, and between Chrome and Firefox), it cannot be rendered to a file or measured, and it is not in the loudness the test hook reads. The words are ours, short and plain ("Taking off", "Low battery", "Signal lost"); none are copied from DJI's app.
- 2026-12-15 — step 30 — What is spoken: the moments a pilot wants to hear without looking (take-off, landing, the home point, the flight mode, return to home, battery, wind, signal, the limits, going round or over an obstacle). Not spoken: what is heard another way or happens too often (the obstacle beeps, touching down, motors started). A warning cuts off whatever is being said; an ordinary message is dropped when one is already waiting; the same words are not repeated within 4 s. — A voice is slow: a queue of messages would talk about things long past.
- 2026-12-15 — step 30 — The voice is switched with the `,` key, next to M, and named in the sound label. — Every letter key is taken. Like the sound itself the choice is not kept in the browser; `?voice=0` starts without it. The settings screen (Step 34) is the place to keep both.
- 2026-12-15 — step 30 — The surroundings are heard from where the camera is, not from the aircraft: wind by its speed there (and a faint air in every place, so none is dead silent), water by the distance to the nearest water (looked for below the camera and on rings out to 480 m), the town's hum in the City only, fading with height and outside the town, quieter at night. Surf washes in and out about every eight seconds; a lake and a river are steady. — The pilot stands where the camera is. From the chase camera 60 m up the birds are gone and the wind is stronger, as it should be.
- 2026-12-15 — step 30 — Birds, gulls and crickets are single short calls made of a few notes, started by simulated time from the place's seed: birds by day near the ground and fewer in wind, gulls within some 300 m of the sea, crickets in the dark. They are not counted among the flight's tones. — Repeatable like everything else, and a looped recording of birdsong is exactly what "no sound files" rules out. They will sound simple; how simple is for the owner's ear.
- 2026-12-15 — step 30 — The surroundings are quiet beside the motors: by measurement the loudest of them (surf a few metres off) is about half as loud as a hover heard from the chase camera, a 12 m/s wind and the city's hum a quarter. `?ambience=0..1` turns them down or off. — They are there to give a place its air, not to cover the motors a pilot listens to.
- 2026-12-15 — step 30 — Not verified: how any of it sounds to a person (nobody can listen in the build session; a file of the six places was rendered for the owner), which voice the owner's browser has and whether it speaks at once (headless Chromium has the speech interface but no voices, so the tests use a made-up voice and check what it is asked to say). Not done: cars, people and the ship as sounds, echoes off cliffs and buildings, wind in trees, sound that comes from a direction (only the calls are placed left or right), the voice in a recorded video.
- 2026-12-15 — step 31 — The automatic flights have plain names of their own: pull away, rocket, circle, helix, orbit, cruise control. — "QuickShots", "Dronie" and "Point of Interest" are DJI's product names; the rule is none of DJI's branding. What each move does follows the Air 2S manual: "flies backward and ascends, with the camera locked on the subject", "ascends with the camera pointing downward", "circles around the subject", "ascends and spirals around the subject", and for all four "flies back to its original position once shooting is finished".
- 2026-12-15 — step 31 — The subject is the spot the middle of the camera's picture lies on when the key is pressed: land, water, a roof or a wall, within 120 m. A camera that looks at the sky takes the ground 20 m ahead. A green ring marks it in every view. — The real app has the pilot draw a box round a person or a car on the screen and then follows it by sight. Nothing moves in these places yet and there is no touch screen, so a fixed spot does the same job: point the camera at the thing, press the key. The ring is laid on top of the picture and is never in a photo or a video.
- 2026-12-15 — step 31 — How far and how fast is chosen (`AUTO_CHOSEN`): pull away 40 m back and 20 m up at 5 m/s, rocket 40 m up at 4 m/s, circle at 5 m/s, helix 20 m out and 20 m up in one turn, orbit 4 m/s to begin with and up to 10 m/s, the way back at 6 m/s. A circle is flown no faster than gives 1.5 m/s² sideways, so a small one is slow, and every move starts and ends softly. — The manual gives no distances or speeds. These make a shot of 20 to 50 seconds. A choice of distance waits for the settings screen (Step 34).
- 2026-12-15 — step 31 — During the four shots the sticks do not steer; flight pause (Space, B on a gamepad) or the same key again stops the shot and the aircraft hovers. The landing and return-to-home buttons and the emergency stop work as always and end it. — The manual names flight pause as the way out and nothing else. Whether the real aircraft also stops when a stick is moved was not found; ignoring the sticks teaches the habit that works for certain.
- 2026-12-15 — step 31 — In an orbit the sticks change the orbit, not the aircraft: roll makes it faster, slower or turn the other way, pitch brings it nearer or further out (5 to 300 m), throttle higher or lower (not below 2 m, not above the height limit). The nose and the camera stay on the subject. — This is how the manual describes the sticks for its subject-following modes ("roll stick to circle the subject, pitch stick to alter the distance, throttle stick to change the altitude").
- 2026-12-15 — step 31 — Shots and orbit are flown with Normal mode's limits whatever the mode switch says, and always with the obstacle sensors on, whatever was chosen with O, as on a return to home. The aircraft brakes for what is ahead, behind or above; a shot that has stood still for 2.5 s gives up and hovers ("cannot go on from here"). It never goes round by itself. To the sides it sees nothing, so a circle can fly sideways into a tree or a tower. — The manual: "The aircraft will brake and hover in place if there is an obstacle detected" and "obstacles cannot be detected on either side of the aircraft". Checking that the circle is clear before starting it is the thing to learn.
- 2026-12-15 — step 31 — The flight limits hold the automatic flights too: a move that would go above the height limit is flown flatter and stays under it, a rocket with less than 2 m of room does not begin, and at the distance limit a pull away stops and gives up. — A shot must not be the way round a limit the pilot has set.
- 2026-12-15 — step 31 — Automatic flights exist only in ordinary flight; there is no new flight phase. A landing, a return to home (by the pilot, the battery or a lost signal) or a crash takes over without a message of its own. Without a signal a shot goes on until the aircraft acts on the lost signal after 6 s; cruise control goes off at once. — Everything that already decides what the aircraft does (battery, signal, limits, crash rules) keeps working unchanged, and none of the older tests of flight had to change.
- 2026-12-15 — step 31 — Cruise control holds the sticks as they are when 9 is pressed; what the pilot does with the sticks afterwards is added, 9 again with sticks held takes that in, 9 with the sticks centred or Space switches it off. It gives up when the sensors or a limit have held the aircraft back for 2.5 s. — The real Air 2S has no cruise control (later DJI aircraft do); it is in the plan as a help for long, even flights and for keyboard pilots, whose "stick" is otherwise all or nothing.
- 2026-12-15 — step 31 — The keys are 4 to 9, next to the flight modes on 1 to 3; the corner label lists them. They are keys of the app, not buttons of the controller, so they work next to a gamepad, a flight stick or the RC-N1. — Every letter is taken, and the real controller has no button for these either: there they are chosen on the screen.
- 2026-12-15 — step 31 — A video is not started by a shot; the pilot presses C. — The real app records a shot by itself and cuts a short film from it. Here recording saves a file through the browser, which should not happen without being asked for.
- 2026-12-15 — step 31 — Source for this step: the QuickShots and FocusTrack pages of the Air 2S user manual, read on manualslib. Not found there: distances, heights and speeds; whether moving a stick ends a shot. Not verified: how the moves compare with the real ones in pace and framing (the owner has flown the real aircraft and can say), and anything on a real graphics card. Not done: a subject that moves and is followed (ActiveTrack, Spotlight), choosing the distance and the direction of a circle, the other QuickShots (Boomerang, Asteroid), MasterShots, Hyperlapse, a film cut from the shot.
- 2026-12-15 — step 32 — A mission is a list of goals reached in their order, and there are five kinds: a take-off, a spot to hold still in for some seconds, a gate to fly through, a photo of something, and a landing on a mark. — These five cover what the six missions of the plan need and what a beginner practises: height and position hold, steering through a gap, framing a subject, and putting the aircraft down where it was meant to go. A goal reads the aircraft's state after every step and never changes the flight.
- 2026-12-15 — step 32 — The six missions: First flight and Gate course on the Test Field, Pier landing on the Beach in the evening light, Wind on the hills in 10 m/s with gusts, Lighthouse and ship on the Ocean (a photo of the lantern from within 80 m, then a landing on the ship's deck), Night landing in the city on the highest roof at 22:00. — The plan names the first and the last; the four between go through the places and add one difficulty each: gaps (between the pillars, under the arch), a small mark over water, wind, distance and the camera. Each mission says where its goals are from what the place reports about itself, so another seed moves them with the pier, the ship and the roof.
- 2026-12-15 — step 32 — A gate counts when the aircraft's path crosses the ring's plane inside the ring, from either side. A hover counts only as seconds without a break: leaving the ball starts the count again. A landing counts with the motors stopped, on the mark and at its height; a landing anywhere else is told and the mission goes on. A photo counts when the subject is within the distance and within 8° of the middle of the picture; what stands between is not looked at. — Flying round a ring must not count, and a gate flown backwards is still a gate. The photo rule is simple on purpose: the lantern of a lighthouse is not hidden by much.
- 2026-12-15 — step 32 — The clock starts when the motors start. A mission ends when the last goal is reached, when the aircraft crashes or goes into the water, or at its time limit (5 to 9 minutes). A return to home, a lost signal or a landing somewhere else do not end it. — They cost time, which the score counts; ending the mission for them would punish the safe thing.
- 2026-12-15 — step 32 — The score is out of 100: 50 for reaching every goal, up to 30 for the time (all at the good time or faster, none at twice the good time), up to 20 for the landing (all within 0.3 m of the middle of the mark, none at its edge). 85 points and more are three stars, 65 two, a finished mission always one. The best flight of each mission is kept in the browser (`air2s-sim.missions`). — A finished mission is worth half by itself so that a slow, careful first flight is a success; the rest rewards what gets better with practice. The good times (50, 95, 55, 125, 145 and 110 s) are about 1.6 times what a scripted pilot needs flying straight from goal to goal in Normal mode; nobody has flown them by hand yet.
- 2026-12-15 — step 32 — The key is 0: it opens the list of the six missions and "Free flight". On the result, Enter flies the mission again, 0 opens the list, Esc goes back to free flight; Backspace starts a mission again at any time. — 1 to 3 are the flight modes and 4 to 9 the automatic flights, so 0 was the number left; it is a key of the app like those, not a button of a controller.
- 2026-12-15 — step 32 — A mission sets the place, the hour, the weather and the wind, and raises the height limit when a goal lies above it (250 m for the roof in the city). Leaving the mission, by Esc, by "Free flight" or by choosing another place, gives back the hour, the weather, the wind, the height limit and the signal of before. — A mission must be the same flight every time, whatever the pilot had chosen before; and free flight must not be left at night in a gale because a mission was tried.
- 2026-12-15 — step 32 — In the night mission nothing blocks or weakens the controller's signal. — Found by flying it: from the park the highest roof is hidden behind other towers (35 to 100 m of building in the line, for every seed tried), so the signal of Step 29 is lost 50 m short of the roof and the aircraft is flown home. A roof that can be seen from the park does not exist for every seed. The mission is about a landing in the dark; the README says that real flying needs the aircraft in sight.
- 2026-12-15 — step 32 — The goals are drawn in the world as things that light themselves: a ring, a ball on a pole, a green column with a ring at its foot, a blue diamond. The next one is bright, later ones faint, reached ones gone. They are not solid, cast no shadows, and are left out of photos and videos. The column over a landing mark fades away within 45 to 14 m. — Self-lit so that they show at night without being lamps. From close by the column filled the whole picture with green (seen in the trial flight to the ship); the ring on the mark and the pointer are enough there. A video does record them: it is the canvas as shown. Only a photo, which is drawn once more, leaves them out.
- 2026-12-15 — step 32 — The panel, the pointer to the next goal and the result are elements on top of the picture (`#mission-overlay`), hidden in the clean view. — As with the ring of the automatic flights: nothing of the display is in a photo.
- 2026-12-15 — step 32 — Not done: missions that follow something that moves, a mission of the mountains, medals for more than the best flight, a ghost of the best flight, missions written by the pilot, goals for the automatic flights, a battery that runs low on purpose (a mission can set the charge, none does). Not verified: how the good times feel to a person, and anything on a real graphics card. Each of the six was flown from the first goal to the last by a scripted pilot using the sticks.

---

- 2026-12-18 — step 33 — The keys are Tab (the map: small, large, none) and / (the flight log). — Every letter and digit is taken; both are clear of the flight keys and work next to any device. In a replay only the replay's own keys and Tab, B, C, U, L and the debug overlay work; everything else is swallowed, so nothing is flown by mistake.
- 2026-12-18 — step 33 — The map is drawn in 2D from the place's own answers (`heightAt`, `waterAt`, the land without what stands on it), not with a second camera. — A second picture of the scene from above would cost a whole picture every frame and would show nothing through fog or at night. So the map is the same for every place without any work in the places, and its colours are general: land by height with shading from the north-west, water blue by depth, sand near the water's level, level tops of standing things light grey (roofs), other standing things dark (trees). It knows no roads and none of a place's own colours.
- 2026-12-18 — step 33 — The map's picture is 192 × 192 cells over 1.6 times what is shown, made a few rows a frame within 2.5 ms and made again when the aircraft has left its middle by a quarter of what is shown. It shows 100 m to 12.8 km to either side, doubling so that the home point stays within 0.8 of the edge. — Measured without a graphics card: 0.1 to 6 µs a cell, so a new picture takes a few frames and no frame is held up. Not measured on the owner's machine.
- 2026-12-18 — step 33 — A flight is from motors on to motors off: a sample every 12 steps (10 a second) of time, position, heading, tilt, camera tilt, speed, battery and phase. It ends landed, crashed, reset or full (45 minutes); motors that never left the ground, and flights under 2 s, are not kept. Motors cut in the air: the fall belongs to the flight, which ends as a crash. — Ten a second is smooth when the replay blends between samples, and half an hour is about a megabyte of text.
- 2026-12-18 — step 33 — The log keeps 30 flights in the browser's storage: the list under one key, each track under its own, 2.5 million characters of tracks at most. When that is full the oldest tracks go and their lines stay, marked as not to be replayed. — The browser gives a page about five million characters; the rest is left to the other settings. A flight to keep is saved as a file.
- 2026-12-18 — step 33 — A flight file is JSON that says what it is (`app`, `kind`, `version`) and can be opened again, on any computer; the table is CSV with east, north and height in metres from the home point. — No GPX or KML: the places are not anywhere on Earth, so coordinates would be made up.
- 2026-12-18 — step 33 — A replay plays the recorded poses; it does not fly the flight again from recorded sticks. The simulation stands still while it runs, and the replay's time is real time. — Recorded sticks would only give the same flight in exactly the same version of the flight code; poses stay true for ever and can be skipped through. The flight under way ends (and is logged) when a replay begins, and a mission is left.
- 2026-12-18 — step 33 — A replay loads the place with the seed, and sets the hour and the weather, of the recording, and gives back the place, hour, weather, view and pause of before. The flight display is hidden; a bar shows the replay's own numbers. — The display reads the simulation's state, which is not what is shown. What moves by simulated time (waves, the ship, lamps that flash, clouds) is drawn at the recording's own time, so it is where it was. The wind is not recorded.
- 2026-12-18 — step 33 — Not done: roads and a place's own colours on the map, a map that turns with the aircraft, the way flown drawn in the 3D world, sound in a replay, the sticks and messages of the flight in a replay, photos and missions' results in the log, an hour that moves on in a replay as it did in the flight (the hour of the flight's beginning stays). Nothing of this step was seen on a real graphics card.
- 2026-12-19 — step 34 — The settings screen opens with Esc and with a click on "Settings" in the corner. — Every letter and digit is taken. Esc only reaches it when no list, replay or result is open, since each of those takes Esc first to close itself.
- 2026-12-19 — step 34 — Kept under one new key (`air2s-sim.settings`): stick mode, soft sticks, stick monitor, sound, volume, spoken messages, surroundings, return-to-home height, what happens when the signal is lost, camera above level, grid lines. Obstacle sensing, the height limit, the map and the graphics keep their own keys of earlier steps, and the settings screen changes those. — Nothing a pilot had chosen before is lost. The keys M, comma, I and Y now keep what they change too; before this step they held only until the page was closed.
- 2026-12-19 — step 34 — A setting named in the address counts for that visit and is not kept; the settings screen says so on its line, and a change made there takes its place and is kept. — A link with `?sound=0` must not change what the pilot has set for good.
- 2026-12-19 — step 34 — "All settings as they began" leaves the graphics, the flight stick setup, the flight log and the best flights of the missions alone. — Those are work or measurements of the pilot's, not preferences.
- 2026-12-19 — step 34 — The tutorial only watches the flight: seven steps (take off, climb to 10 m, turn a quarter, fly 30 m away, camera 40° down, come home, land), each ticked off by the aircraft's state, in the place the pilot is in. It blocks nothing, never changes the flight, and is put away for good by its Skip button, by finishing it, by a mission or by a replay. It starts by itself once per browser, not next to a mission from the address. — A tutorial that takes the controls away teaches less than one that waits. Its numbers are `TUTORIAL_CHOSEN`. The words name the keys of the device that flies. Nobody has done it by hand.
- 2026-12-19 — step 34 — The offline app is our own small service worker, written into the build by a few lines in `vite.config.ts`, not a plug-in. It keeps every file of the build. The page itself is asked of the network first (and taken from what is kept after 4 s or without a network); everything else comes from what is kept. — The build is four files with their contents in their names, so a list is all it needs, and one dependency less. Network first for the page means a new version shows the first time the simulator is opened with a connection, without a "new version" button. It is registered only in a production build.
- 2026-12-19 — step 34 — Kept files are looked up without regard to the `Vary` header. — The preview server answers with `Vary: Origin`, and with it the browser found nothing in what was kept; the browser test of flying without a network caught it.
- 2026-12-19 — step 34 — Browser tests block service workers and begin with the tutorial already seen (`playwright.config.ts`); the tests of the tutorial and of flying without a network ask for the opposite themselves. — A service worker would answer a test with files of an earlier build, and the tutorial's card would be in every picture.
- 2026-12-19 — step 34 — The app's icon is our own drawing of a quadcopter from above. — No DJI artwork.
- 2026-12-20 — after step 34 — A welcome screen with a menu begins every visit (Fly, How to fly, Training missions, Places, Flight log, Settings), over the place that is ready; it can be switched off (Settings → App, `?welcome=0`). — The owner asked for a welcome screen "like in games". The tutorial of a first visit now waits until the pilot has chosen to fly. Browser tests begin with it off.
- 2026-12-20 — after step 34 — "How to fly" is a film that is drawn, not a video file: nine chapters of flat drawings on a 2D canvas, timed to a recorded voice, with captions. — A video file of three minutes would be tens of megabytes in the repository and in the offline app, and blurred on a big screen; the drawings are a few kilobytes of code and sharp at any size. It has play, pause, chapters and a bar like a video.
- 2026-12-20 — after step 34 — The film's voice is nine recorded sound files (about 1.3 MB together), spoken by the voice "Roger" of ElevenLabs, as the owner asked. — They are the only sound in the simulator that is not made in code. The flight's own sounds stay generated.
- 2026-12-20 — step 34 — The labels in the top-right corner are off unless the pilot switches them on (Settings → Key hints in the corner, `?hints=1`). Only "Paused" and a flight stick that needs its setup still show there. — The owner asked for them off the picture; the settings screen names every key on its lines, and the tutorial's last card names Esc. Browser tests begin with them on, because many read and click them.
- 2026-12-19 — step 34 — Not done: touch controls for a phone, settings for the weather and the place (they have their own screens), a tutorial for the camera and the automatic flights, a sign that a newer version is waiting, a choice of language. Not verified: installing in a real Chrome and the browser's install offer (headless Chromium never makes it), the app on a phone, the look of anything on a real graphics card.
- 2026-12-20 — step 35 — Every place but the test field is a file of its own, fetched when it is first flown in (`create` in `world/catalogue.ts` may give a promise); Three.js is a file of its own too. — Measured: a visit fetches 896 kB of code instead of 1,040 kB, and a place adds 34 to 116 kB. The test field stays in the first file because it is small and is the place to fall back on. The gain is modest because most of the code is Three.js and the simulator itself, not the places.
- 2026-12-20 — step 35 — A place whose code does not arrive (no network on a first visit to it) is reported in words and the test field is loaded instead. The installed app keeps every file, so there all six places fly without a network. — The service worker's list is every file of the build, the places' files included.
- 2026-12-20 — step 35 — Performance is reported per place in `docs/PERFORMANCE.md`: counts, code fetched, memory and the cost of a step of the simulation. The time of a picture there is the software renderer's and is only for comparing places and releases. — No graphics card in a cloud session; a made-up frame rate would be worse than none. The owner's machine has a checklist at the end of the report.
- 2026-12-20 — step 35 — The only change to the simulation's speed: the Beach's umbrellas are sorted into a grid of 6 m squares (`BeachMarks`). — The profile showed one function with a third of the Beach's step time: every question about what is solid over the sand compared the spot with every umbrella. A hover at the start went from 150 µs to 79 µs a step. Trees are the next largest cost, a fifth of a step, and were left.
- 2026-12-20 — step 35 — The user guide is a Markdown file in the repository (`docs/USER_GUIDE.md`), linked from the welcome screen's corner; it opens on GitHub in a tab of its own. — GitHub shows Markdown with a table of contents, and nothing new has to be built or kept in step with the app's look. It needs a network; the film "How to fly" is what works without one.
- 2026-12-20 — step 35 — Version 1.0.0: `sim/package.json`, shown on the welcome screen and in the debug overlay, and part of the service worker's version. `CHANGELOG.md` says what 1.0 is and what it is not. A tag and a GitHub release are the owner's to make: sessions here push to their own branch only.
- 2026-12-20 — step 35 — Not done: a frame rate measured on a real graphics card, leaving unused parts of Three.js out of the first file, a cache for trees, the user guide inside the app or in other languages. Step 09a (the owner's WINWING stick) is still open and is not part of 1.0.
- 2026-12-20 — after step 35 — "Free flight" is a setting (Settings → Flight, `?free=1|0`) and the default, on the owner's word: no battery drain, a signal that never fades or is blocked, obstacle sensors off. Off, the three are as before. The height limit, wind, crashes and the return to home are not part of it: the owner named range, battery, signal and sensors. A rule named in the address (`?drain=`, `?range=`, `?avoid=`) stays as the address says. — One switch instead of three, and plain numbers (`core/freeFlight.ts`) that say which rules are in use.
- 2026-12-20 — after step 35 — While free flight is on, the O key and the settings row do not change the obstacle sensors; they say why. The pilot's own choice is kept and comes back with real flight. Switching free flight on fills the battery. Missions are flown in free flight too when it is on. — A switch that is silently overruled by a key would not be "no obstacle avoiders"; a nearly empty battery would still force a landing. Browser tests begin with free flight off (`playwright.config.ts`), since they test the real rules. Version 1.1.0.
- 2026-12-25 — after step 35 — Version 1.2.0: the training missions of step 32 are removed, code, tests, texts and all, not only hidden. — The owner's word. A flight file keeps its field `mission` (null from now on), so old flights still open; the sentence about missions was cut out of the film's last chapter; `?mission=` in an old link is ignored. Do not bring them back without the owner's word.

## Sources

- [DJI Smart Controller product and support pages](https://www.dji.com/smart-controller) — Bluetooth 4.2, third-party apps, screen and HDMI.
- [DJI forum: Smart Controller Android version and apps](https://forum.dji.com/thread-181292-1-1.html)
- [DJI forum: RM500 in DJI Flight Simulator](https://forum.dji.com/thread-282997-1-1.html)
- [DJI Mobile SDK v4: remote controller hardware state](https://developer.dji.com/api-reference/android-api/Components/RemoteController/DJIRemoteController_DJIRCHardwareState.html)
- [DroneDJ: Mobile SDK 4.16 adds Air 2S](https://dronedj.com/2022/01/03/dji-sdk-mini-2-se-air-2s/)
- [MDN: Web Bluetooth API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) and [caniuse: Web Bluetooth](https://caniuse.com/web-bluetooth)
- [DJI Mobile SDK v4 sample app](https://github.com/dji-sdk/Mobile-SDK-Android/tree/master/Sample%20Code) — build settings for SDK 4.18, the "only remote controller connected" state, reading the sticks.
- [Chrome: serial over Bluetooth](https://developer.chrome.com/blog/serial-over-bluetooth) — Web Serial for Bluetooth serial ports, from Chrome 117.
- [Litchi: DJI controllers with a screen](https://flylitchi.com/dji-monitors) — force-stop DJI's own app before another app can use the controller.
- [dji-rc-joystick](https://github.com/voluminor/dji-rc-joystick) — community tool reading the DJI RC's sticks over Wi-Fi.
- [DJI Air 2S specifications](https://www.dji.com/air-2s/info) and [support page](https://www.dji.com/support/product/air-2s)
- [Community example: DJI RC-N1 as a simulator joystick over USB](https://github.com/pverhaert/DJI_RCN1_for_drone_simulators)
- [DJI Air 2S user manual, a copy on ManualsLib](https://www.manualslib.com/manual/2140237/Dji-Air-2s.html) — failsafe return after 6 s without a signal, flight limits, the words of the warnings; pages 20 to 24 of the copy for QuickShots and FocusTrack (what each move does, how it ends, what the sensors do).
