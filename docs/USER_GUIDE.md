# Air 2S Drone Simulator — User guide

Version 1.1

This guide is for the pilot. It leads from the first start to the things that take
practice. Every key is also listed in the [README](../README.md); here they come in the
order you need them.

Open the simulator: https://1rdscorp.github.io/Air-2S-Drone-Simulator/

It runs in Chrome or Edge on a computer with a keyboard. Nothing has to be installed.

**Before anything else, if you use a DJI controller:** switch the real aircraft off and
leave it off. A DJI controller commands a switched-on aircraft whatever it is plugged
into.

## Contents

1. [The first five minutes](#1-the-first-five-minutes)
2. [What you fly with](#2-what-you-fly-with)
3. [The flight display](#3-the-flight-display)
4. [Taking off, flying and landing](#4-taking-off-flying-and-landing)
5. [What the aircraft does by itself](#5-what-the-aircraft-does-by-itself)
6. [The camera](#6-the-camera)
7. [Places, time of day and weather](#7-places-time-of-day-and-weather)
8. [Training missions](#8-training-missions)
9. [Map, flight log and replay](#9-map-flight-log-and-replay)
10. [Settings](#10-settings)
11. [Flying without a network](#11-flying-without-a-network)
12. [When something does not work](#12-when-something-does-not-work)
13. [How the simulator differs from the real Air 2S](#13-how-the-simulator-differs-from-the-real-air-2s)

## 1. The first five minutes

1. Open the address above. The **welcome screen** shows a menu. Choose with the arrow
   keys and Enter, with a number, or with a click.
2. Choose **How to fly** once. It is a film of three minutes, with a voice and captions,
   about the controllers, the sticks, take-off, landing and coming home.
3. Choose **Fly**. You stand on a landing pad with the motors off.
4. Press **T**. The aircraft starts its motors, climbs to 1.2 m and hovers.
5. Fly with the keys: **W / S** climb and descend, **A / D** turn, the **arrow keys** fly
   forward, back, left and right. Let go of everything and the aircraft stops and holds
   its place.
6. Press **T** again to land.

On a first visit a short **tutorial** card leads through exactly these steps and ticks
them off as you do them. The line at the bottom of the screen always says what the
aircraft is doing and which key comes next.

If you get lost: **Backspace** puts the aircraft back on the pad, **Esc** opens the
settings, and Settings → "Welcome screen" brings the menu back.

## 2. What you fly with

| Device                 | How to start                                              | What it is good for                               |
| ---------------------- | --------------------------------------------------------- | ------------------------------------------------- |
| Keyboard               | Nothing to do                                             | Trying things out. A key is all or nothing        |
| Gamepad                | Plug it in and press a button on it                       | Real practice: two sticks, as on the controller   |
| DJI RC-N1 by USB cable | Press **N** and choose the port (steps below)             | The best practice: the controller you fly with    |
| Flight stick, HOTAS    | Plug it in, press a button on it, then **J** to set it up | If you have one; one hand flies, the other climbs |

One device flies at a time: the one you moved last. Keyboard keys for everything that is
not a stick (T, H, the camera, the lists) work next to any device.

### The sticks

The simulator starts in **stick mode 2**, as DJI controllers are delivered:

| Stick | Up / down          | Left / right      |
| ----- | ------------------ | ----------------- |
| Left  | Climb / descend    | Turn left / right |
| Right | Forward / backward | Fly left / right  |

Settings → Controls changes the stick mode (1, 2 or 3) and how gentle the sticks are
round the middle (expo). The **stick monitor** in the corner shows what the simulator
receives; key **I** shows and hides it.

### Gamepad

| Gamepad                 | What it does                                |
| ----------------------- | ------------------------------------------- |
| Left / right stick      | The two control sticks                      |
| Right / left trigger    | Tilt the camera up / down                   |
| D-pad left / up / right | Cine / Normal / Sport mode                  |
| Start                   | Take off / land                             |
| Y, B, X, A              | Return to home, flight pause, video, photo  |
| Left / right bumper     | Camera back to level / camera straight down |

### DJI RC-N1 by USB cable

This is the grey controller that comes with the Air 2S.

1. **Switch the aircraft off and leave it off.**
2. On Windows, install DJI Assistant 2 (Consumer Drones Series) once, then close it. It
   brings the driver. Do not leave it running: it keeps the port for itself.
3. Switch the controller on. Connect the USB-C port on its **bottom edge**, between the
   stick holders, to the computer. Not the port on top, which is for the phone.
4. In the simulator press **N**. The browser shows a list of ports; choose the one named
   like "DJI USB VCOM For Protocol" and press Connect.
5. Both sticks now fly, and the dial under the left index finger tilts the camera.

The controller's buttons are not sent over the cable. Take off and land with **T** on
the keyboard, or start the motors as on the real aircraft: both sticks down and inward.
Flight modes are on **1 / 2 / 3**, photo and video on **B** and **C**. Next time the
controller is connected again without asking.

Before you fly the real aircraft again, switch the controller off and on once.

### Flight stick

Plug it in and press one of its buttons. Straight away it flies forward, back, left and
right; climbing and turning stay on W / S and A / D. Press **J** for the setup: the
simulator asks for one control at a time and you answer by moving it. Enter skips a
control you do not have. The setup is remembered in this browser.

## 3. The flight display

| Where             | What it shows                                                          |
| ----------------- | ---------------------------------------------------------------------- |
| Top bar           | Flight mode, battery, signal, flight time                              |
| Left and right    | Height above the home point, distance from it, speed, climb rate       |
| Below the top bar | Warnings: wind, obstacles ahead, behind and above, an automatic flight |
| Bottom line       | What the aircraft is doing and which key comes next                    |
| Corner            | The map (**Tab**: small, large, none)                                  |
| Messages          | What just happened: "Sport mode", "Low battery", "Home point recorded" |

The **home point** is where the motors were started. Height and distance are counted from
it, as on the real aircraft.

The names of the keys are not on the screen all the time. Settings → Display → "Key hints in the corner"
puts labels in the corner that name the keys and can be clicked.

**U** hides everything on top of the picture (clean view), and shows it again.

## 4. Taking off, flying and landing

| Key                | What it does                                                          |
| ------------------ | --------------------------------------------------------------------- |
| T                  | Take off; in the air: land; during a landing: cancel it               |
| W / S              | Climb / descend                                                       |
| A / D              | Turn left / right                                                     |
| Arrow up / down    | Fly forward / backward                                                |
| Arrow left / right | Fly left / right                                                      |
| 1 / 2 / 3          | Cine (5 m/s) / Normal (15 m/s) / Sport (19 m/s)                       |
| Space              | Flight pause: stops whatever the aircraft does by itself; it hovers   |
| H                  | Return to home. H again stops it                                      |
| K                  | Both sticks down and inward: starts or stops the motors on the ground |
| V                  | Next view: chase, the drone's camera, free                            |
| Backspace          | Back to the start                                                     |
| P                  | Pause the simulator                                                   |

Things worth knowing:

- **Let go and it stops.** With the sticks in the middle the aircraft brakes, hovers and
  holds its spot, also in wind.
- **Cine, Normal, Sport.** Cine is slow and soft, for filming. Normal is the everyday
  mode. Sport is fast, brakes late, and **switches the obstacle sensors off**.
- **Landing.** Press T, or hold the left stick down: the aircraft slows near the ground
  by itself, touches down and stops its motors. A landing by hand is never a crash.
- **Crashes.** Coming down faster than 3 m/s, touching something sideways at speed, or
  flying into a wall is a crash. The aircraft falls, lies there for three seconds and is
  put back on the pad. Water deeper than a puddle ends the flight too.
- **K held for two seconds in the air cuts the motors.** The aircraft falls. That is
  what the real one does; it is there so you know not to do it.
- **Things can be flown under:** the arch on the test field, bridges, the pier, the
  branches of trees, the arch in the rock off the Beach.

## 5. What the aircraft does by itself

### Free flight and real flight

The simulator starts in **free flight**: the battery stays full, the controller's signal
is never lost however far you fly, and the obstacle sensors are off. Nothing ends a
flight but you (or a crash).

Settings (**Esc**) → Flight → **Free flight → Off** gives the aircraft its real rules:
the battery, the signal and the sensors described below. Fly that way once the sticks
feel natural: it is what the real aircraft does. The choice is remembered.

Everything else is the same in both: the height limit, wind, crashes, return to home.

### Battery

A full battery lasts about 30 minutes, less when you fly fast, climb or fight the wind.

| Charge                       | What happens                                                        |
| ---------------------------- | ------------------------------------------------------------------- |
| 20 %                         | "Low battery"                                                       |
| Just enough for the way home | A countdown, then it returns by itself. **Space** in time: stay out |
| 10 %, or sooner from high up | It lands where it is and cannot be stopped                          |
| 0 %                          | The motors stop                                                     |

### Return to home

**H** sends the aircraft back: it climbs to the return height (Settings → Flight, 20 to
500 m), flies to the home point and lands. Where something is in the way it stops,
climbs until the way is free and flies on. H again, or Space, stops the return.

### Signal

You stand at the home point with the controller. The signal fades with distance (about
12 km in the open) and is blocked by land and buildings between you and the aircraft.
Without a signal the sticks do nothing. After six seconds the aircraft acts by itself:
it returns to home, hovers or lands, whichever is chosen in Settings → Flight.

### Limits

The aircraft does not climb higher than 120 m above the home point. **Q** changes that to
250 m or 500 m.

### Obstacle sensing

The aircraft sees ahead, behind, above and below, **not to the sides**. **O** chooses what
it does (with free flight off):

- **Brake:** it stops in front of what is in the way. This is how real flight starts.
- **Bypass:** it flies round or over it while you hold the stick forward.
- **Off:** it does nothing.

The display shows the distance, and the aircraft beeps faster the closer it gets. In
Sport mode the sensors are off.

### Wind

From 8 m/s the display warns of **High wind**. Above about 19 m/s the aircraft cannot
hold against it, drifts away and says **Wind too strong**. Come lower: there is less
wind near the ground.

### Automatic flights

Point the camera at something (the centre of the picture is the subject), then:

| Key | What the aircraft does                                                              |
| --- | ----------------------------------------------------------------------------------- |
| 4   | **Pull away:** 40 m backwards and 20 m up with the camera on the subject, and back  |
| 5   | **Rocket:** 40 m straight up with the camera looking down, and back down            |
| 6   | **Circle:** once round the subject                                                  |
| 7   | **Helix:** once round while moving 20 m out and 20 m up, and back                   |
| 8   | **Orbit:** round the subject until you stop it; the sticks change radius and height |
| 9   | **Cruise control:** holds the sticks where you hold them, so you can let go         |

Space, or the same key again, stops it.

## 6. The camera

| Key   | What it does                                               |
| ----- | ---------------------------------------------------------- |
| R / F | Tilt the camera up / down, between level and straight down |
| Z / X | Camera level / straight down                               |
| V     | Look through the drone's camera (the second view)          |
| [ / ] | Zoom out / in, 1× to 8×                                    |
| ; / ' | Darker / brighter (exposure compensation)                  |
| Y     | Grid lines: none, thirds, thirds with diagonals            |
| B     | Take a photo                                               |
| C     | Start a video; C again stops it and saves the file         |

Photos and videos are saved by the browser as downloads. They show the view that is on
the screen, without the flight display.

## 7. Places, time of day and weather

**E** opens the list of places.

| Place      | What is there                                                              |
| ---------- | -------------------------------------------------------------------------- |
| Test Field | Flat ground with a pad and things to fly round, between, under and onto    |
| Hills      | Rolling grassland without end                                              |
| Mountains  | High peaks with snow, woods and a lake                                     |
| Ocean      | Open sea, islands, a lighthouse, a ship to land on, buoys                  |
| Beach      | Sand and surf, a pier, a town with a hotel, cliffs and a rock with an arch |
| City       | Streets, towers, a park, a river with bridges, a landmark tower to land on |

A place other than the Test Field is fetched from the network the first time you choose
it, which takes a moment.

The land of every place but the Test Field is made from a number, the **seed**. Add
`?seed=7` to the address for other hills, other islands, another town.

**L** opens the time of day and the weather:

- The slider, or the keys **1 to 6**: sunrise, noon, golden hour, sunset, blue hour,
  night. At night the stars are out, the moon lights the land, windows and lamps are lit.
- **C H O W F**: clear, hazy, overcast, windy, fog.
- **- / =**: let the time pass while you fly, or keep it still.

**G** opens the graphics settings: Automatic, Low, Medium, High, Ultra. Automatic chooses
High on a computer with a graphics card. If the picture stutters, choose a lower quality
or leave "dynamic resolution" on: the picture is then drawn a little less sharp whenever
the computer falls behind.

## 8. Training missions

**0** opens the list. A mission loads its place, its hour and its weather, and shows
markers in the world and a pointer to the next one.

| No. | Mission                   | Where      | What you do                                              |
| --- | ------------------------- | ---------- | -------------------------------------------------------- |
| 1   | First flight              | Test Field | Take off, hold still in two markers, land on the pad     |
| 2   | Gate course               | Test Field | Five gates, one of them under the arch, then land        |
| 3   | Pier landing              | Beach      | Fly out over the water and land on the end of the pier   |
| 4   | Wind on the hills         | Hills      | Hold still and fly three gates in a wind of 10 m/s       |
| 5   | Lighthouse and ship       | Ocean      | Photograph the lighthouse's lantern, land on the ship    |
| 6   | Night landing in the city | City       | At night, climb to the highest roof and land on its mark |

The clock starts with the motors. A crash, water or the time limit ends the mission. At
the end you get a score and up to three stars, and your best flight of each mission is
kept. Enter flies it again; Esc goes back to free flight.

## 9. Map, flight log and replay

**Tab** shows the map: small, large or none. North is up, the aircraft is in the middle;
it shows the land, the way you have flown, the home point and a mission's next goal.

Every flight from motors on to motors off is written down. **/** opens the **flight
log**: the last 30 flights, each to watch again, to save as a file or to open from one.

| Key in a replay | What it does                 |
| --------------- | ---------------------------- |
| Space           | Stop and go on               |
| ← / →           | Five seconds back / on       |
| Home            | Back to the beginning        |
| - / =           | Slower / faster, 0.25× to 8× |
| V               | Next camera view             |
| Esc or /        | Leave the replay             |

## 10. Settings

**Esc** opens the settings. They are kept in this browser.

| Group    | What is there                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Controls | Stick mode, expo, the stick monitor, flight stick setup                                                                       |
| Sound    | Sound, volume, spoken messages, how loud the surroundings are                                                                 |
| Flight   | Obstacle sensing, height limit, return-to-home height, what happens without a signal, whether the camera may tilt above level |
| Display  | The map, grid lines, key hints, graphics                                                                                      |
| App      | The welcome screen, the film, the tutorial again, install as an app, all settings as they began                               |

**M** switches the sound off and on, **,** the spoken messages.

## 11. Flying without a network

The simulator can be installed: in Chrome or Edge use the install symbol at the end of
the address bar, or Settings → App → "Install as an app" when the browser offers it. It
then has its own window and icon.

Installed or not, once the page has been open with a network, everything is kept by the
browser, all six places included, and the simulator starts and flies without one. Only
the film's voice needs to have been fetched once; without it the film runs with its
captions.

## 12. When something does not work

| What you see                                   | What to do                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| No sound                                       | Press a key or click once: browsers allow sound only after that. Then M                             |
| The picture stutters                           | **G**, a lower quality. Close other tabs. Check that Chrome uses the graphics card (`chrome://gpu`) |
| The gamepad does nothing                       | Press a button on it; a browser sees a gamepad only after that                                      |
| The DJI controller is not in the list of ports | Install DJI Assistant 2 once and close it; use the bottom USB-C port                                |
| The DJI controller connects but nothing moves  | Close DJI Assistant 2. Press **F2**: the line "DJI cable" says what arrives                         |
| The sticks are ignored in the air              | "No signal": something is between you and the aircraft, or it is too far. Wait for it to come home  |
| It will not climb                              | The height limit: **Q**                                                                             |
| It will not fly forward                        | Something is ahead and the sensors brake: fly round it, or **O**                                    |
| It will not take off                           | The battery is at 10 % or less: **Backspace** starts with a full one                                |
| A place does not load                          | The first visit to a place needs a network. The Test Field is always there                          |
| The page shows text, not the simulator         | Reload after a minute; the site was being published                                                 |
| The keys do nothing                            | Click on the picture once so the page has the keyboard                                              |

**F2** (or the key left of 1) shows the debug overlay: frame rate, frame time, what the
controller sends. That is what to quote when you report a problem.

## 13. How the simulator differs from the real Air 2S

The speeds, the flight time, the flight modes, the six seconds without a signal and the
reach of the sensors follow what DJI publishes. Everything DJI does not publish (how it
accelerates and brakes, how it leans into wind, the return to home in detail, the
automatic flights in detail) is chosen so that it feels right, and is not measured on
the real aircraft.

Not in the simulator:

- No GPS that drifts, no compass errors, no propeller damage, no real wind turbulence.
- The sensors never fail: the real ones do in the dark, on thin branches and wires, on
  glass and over water.
- The picture stays live without a signal; the real one freezes.
- No DJI Fly app: the display is the simulator's own.
- No rules of the air. Where you live there are limits on height, distance, people,
  airports and more.

So the simulator trains the hands: the sticks, orientation, smooth camera moves, landing
on a spot, coming home. It does not replace the manual, the rules of your country, or
care with the real aircraft.
