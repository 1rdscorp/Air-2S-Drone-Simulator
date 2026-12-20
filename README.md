# Air 2S Drone Simulator

A 3D drone flight simulator for the browser, flown with the keyboard, a gamepad, a flight
stick or the Air 2S's own controller (DJI RC-N1) by USB cable. Environments: mountains,
city, ocean and beach, with day / night and weather.

**Version 1.0.** New here? Read the **[user guide](docs/USER_GUIDE.md)**. What changed
is in the [changelog](CHANGELOG.md); how heavy each place is, in the
[performance report](docs/PERFORMANCE.md).

The project is built in small numbered steps. The aircraft can be flown in six
places — a test field with obstacles, endless rolling hills, high mountains, an open sea
with islands, a beach and a city — with the keyboard, a gamepad, a flight stick or a DJI
RC-N1 by cable, with three camera views, a flight display and sound, at any time of day
from sunrise to a night with stars, the moon and lights, and in five kinds of weather,
with wind that pushes the aircraft about.

## Try it online

https://1rdscorp.github.io/Air-2S-Drone-Simulator/

The site is rebuilt automatically from the `main` branch, so it shows the steps that
have been merged.

On a first visit a short **tutorial** leads through a first flight. **Esc** opens the
**settings**. The simulator can be **installed as an app** and then flies without a
network; see "Settings, tutorial and the installed app".

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
cd sim
```

```bash
npm ci
```

```bash
npm run dev
```

Then open http://localhost:5173 in Chrome.

## Controls

**Free flight.** The simulator starts in free flight: the battery stays full, the
controller's signal is never lost, and the obstacle sensors are off. Settings (**Esc**) →
Flight → **Free flight → Off** gives the aircraft its real rules back (battery, signal
range and loss, obstacle sensing), which the sections below describe. `?free=0` in the
address does the same for one visit.

The aircraft starts on the ground with the motors off. Press **T** to take off: it climbs
to 1.2 m and hovers. Fly with the keys below and press **T** again to land. The line at
the bottom of the screen always says what the aircraft is doing and which key comes next.

The place you fly in is named in the top-right corner. Press **E** (or click the name) for
the list of places; choose one with the arrow keys and Enter, with its number, or with a
click. There are six places.

The time of day is shown below the place. Press **L** (or click the time) for the time of
day panel. Move the time with the slider or the left and right arrow keys, or choose a
moment with its number: 1 sunrise, 2 noon, 3 golden hour, 4 sunset, 5 blue hour, 6 night.
The view behind the panel changes as you go. The sun rises in the east, stands in the
south at noon and sets in the west; everything casts shadows, long ones when the sun is
low. Normally the time stands still while you fly. With `-` and `=` in the panel you can
let it pass: in real time, or a minute, ten minutes or an hour for every second of flight.
The clock shows local sun time (the sun is highest at 12:00) on 21 June, so sunrise is
early and sunset late.

At night the stars come out and the moon lights the land; its phase follows the date, so
some nights are bright and some are dark. Windows are lit, most of them in the evening,
street lamps and the lanterns of the bridges and the pier burn, the lighthouse turns its
beams, and buoys, the ship, high roofs and the landmark show their lights. The aircraft
has a red light under each front arm and a blinking green one at the back, and a white
light underneath that comes on by itself near the ground in the dark. The picture is made
brighter when the view is very dark and darker when it is glaring, as a camera would
(automatic exposure).

The same panel (**L**) chooses the weather, with its first letter or a click: **C** clear,
**H** hazy, **O** overcast, **W** windy, **F** fog. Clear is a still day without a cloud.
Haze takes the distance away and turns the sky pale; an overcast sky is grey from end to
end and nothing casts a shadow; fog hides everything beyond 300 m; a windy day has broken
cloud that moves across the sky. Every kind but clear has wind, from a light breeze in fog
to 7 m/s with gusts on a windy day, and the wind is stronger the higher you fly. The
aircraft leans into it and holds its place by itself. From 8 m/s the display warns of
**High wind**; above about 19 m/s the aircraft cannot hold against it any more, drifts
away and says **Wind too strong** — come lower, where there is less of it. The weather is
named next to the time in the corner.

- **Test Field:** flat ground with a grid of 5 m squares, a landing pad at the start, and
  things to fly round, between, under and onto — a cube, a wall, a 30 m tower, a gate, a
  raised platform and three steps with landing marks, a row of poles, and behind the
  start to the right a violet arch, 8 m wide and 4 m high, to fly through.
- **Hills:** rolling grassland that never ends. Green hollows, drier tops, bare rock where
  it is steep, hills about a kilometre across. The land is made by the computer from a
  number, the seed: the same seed always gives the same hills, another seed gives others.
  Add for example `?seed=7` to the address to fly somewhere new. The land is solid: you
  can land anywhere, and flying into a hillside is a crash.
- **Mountains:** high ranges that rise some 800 m above their valleys, with snow on the
  heights, bare rock on the steep faces and conifer woods on the lower slopes. You start
  on a meadow with a landing pad, facing a lake. Trees are solid: fly into a trunk or a
  crown and it is a crash, but you can fly between the trunks, under the branches. The
  mountains too are different for every seed. The lake is real water: small
  waves run across it, it mirrors the sky, glitters towards the sun, is clear at the shore
  and dark blue where it is deep, with a line of foam along the edge.
- **Ocean:** open sea with a long swell and white horses, and a handful of islands with
  sandy beaches and woods. You start on a landing pad on the home island, looking out to
  sea. In front of you a ship lies at anchor, buoys mark the way out, and a lighthouse
  stands on a rock of its own; further off are more islands, and the horizon is lost in
  haze. The ship and the buoys ride the swell. All of it is solid: you can land on the
  ship's hatch cover, which has a landing mark and rises and falls under you, and flying
  into the lighthouse, the ship's side or a buoy is a crash. The sea is different for
  every seed.
- **Beach:** a long shore of pale sand. You start on a landing pad on the dry sand and
  look south, out over the sea. The water is turquoise over the shallows and blue
  further out; lines of surf run in to the shore, and a gentle swell carries the edge
  of the water up the sand and back, leaving it dark and wet. Behind the sand are dunes
  and then low land with palms. To your left a wooden pier runs 150 m out to sea, with a
  landing mark on the platform at its end; to your right stands a lifeguard tower, and
  along the sand are rows of umbrellas with loungers. All of it is solid: you can land
  on the pier, and flying into a palm, the tower, a railing or an umbrella is a crash.
  You can fly under the pier, between its rows of piles, and under the fronds of the
  palms. Behind the sand a boardwalk of planks runs along the shore, with palms and
  lamps, two rows of beach houses in many colours, and east of the pier a big
  ocean-front hotel with red roofs, a pool and a landing mark on the roof of its tower.
  A few hundred metres to the west (your right) the sand ends at brown cliffs some
  40 m high with pines on top, a cove with a pocket of sand between two headlands, and
  rocks in the sea. The biggest rock has an arch that you can fly through. To the east
  the shore swings in and out in bays; they, the dunes, the palms, the houses and the
  rocks are different for every seed.
- **City:** a town of about two kilometres across on level ground in a valley. You start
  on a landing pad in the middle of a park and look north, up an avenue to the glass
  towers of the centre; the tallest are 200 m high. Round the centre are office blocks
  and flats, and further out streets of houses with pitched roofs and gardens. Behind
  you a river crosses the town, with tree-lined roads along both banks and two road
  bridges. Above everything stands a slim landmark tower, 262 m to the tip of its mast,
  with a round pod near the top. All of it is solid: you can land on any level roof (the
  highest one has a landing mark), on the landmark's pod, which has one too, and on the
  bridges; flying into a wall, a tree or a lamp post is a crash, and so is coming down
  into the river. You can fly under the bridges, along the river between their piers,
  and under the crowns of the trees. Streets, buildings
  and park are different for every seed.

**Flying under things.** Where there is room below something — a bridge, the pier, the
arch, the branches of a tree — you can fly through. The room has a roof: touch it gently
and the aircraft just stops climbing; climb into it fast and it is a crash. Trunks, piers
and piles are solid. The chase camera comes down with you and stays under the roof.

Obstacles are solid. Flying into one, or coming down too hard, is a **crash**: the aircraft
falls, lies there for three seconds, and is then put back at the start with the motors
off. An ordinary landing is never a crash, because the last metres of a descent are slowed
down however far the stick is pushed; and a light bump or a slow slide along the ground
only stops the aircraft. You can land on anything flat, and the height shown is always the
height above the spot where the motors were started.

**Water ends the flight.** You can fly as low over it as you dare, but the moment the
aircraft touches it, however gently, the motors stop, it sinks, and the display says "In
the water · flight over". Three seconds later it stands at the start again.

**Graphics.** Press **G** (or click "Graphics" in the top-right corner) for the graphics
settings. There are four qualities: **Low**, **Medium**, **High** and **Ultra**. Each
step up gives sharper shadows, land, trees and water drawn in more detail and further
away; High and Ultra also smooth the edges, make lamps and the sun's glitter glow, and
give the picture a little more colour and contrast. **Automatic** picks High on a
computer with a graphics card and Medium on one without. With a strong graphics card
(an RTX 4070, say) choose **Ultra**. The same panel switches **dynamic resolution** on
and off (key D): when the picture cannot be drawn 60 times a second it is drawn a little
less sharp until it can. Your choice is kept in the browser. Changing the quality loads
the place again, so the aircraft starts anew.

There are three camera views; press **V** to change. The chase camera follows from behind,
the drone camera shows what the aircraft's own camera sees, and the free camera can be
moved round the aircraft with the mouse: drag to look around, scroll to zoom.

The drone camera is stabilised like the real one: the horizon stays level however the
aircraft tilts, and only you tilt the camera, with R and F. To let it also look up to 24°
above level, add `?gimbalup=1` to the address.

The flight display shows what a pilot needs while flying:

- **Top left:** flight mode, flight time since the motors started, and the battery. It
  turns amber at 20 % and red at 10 %. A blue **RTH** stands next to it while the
  aircraft flies home by itself.
- **Top centre:** a compass with the direction the aircraft faces. The small **H** shows
  in which direction home is; home is the spot where the motors were started.
- **Bottom left:** a horizon that tilts as the aircraft tilts, with an **H** on its rim
  that points to home (top = straight ahead). Next to it: height, distance from home,
  speed over the ground, climb rate and camera tilt.
- **Under the compass:** short messages such as "Taking off" or "Sport mode"; warnings
  are red.

The battery runs down as you fly. A full one lasts 30 minutes of hovering and a little
longer in gentle forward flight; climbing, flying fast and holding against wind take
more. What it does as it gets low:

- **At 20 %** it warns: "Low battery".
- **When the charge is only just enough for the way home**, a countdown of 10 seconds
  starts, and at its end the aircraft returns by itself. Press **Space** during the
  countdown to stay out; it then does not ask again in that flight.
- **At 10 %** it lands where it is. That landing cannot be stopped, but you can steer it.
  From high up it starts a little sooner, since the way down takes charge too.
- **At 0 %** the motors stop, wherever the aircraft is.

A landed aircraft keeps the charge it has left, and with 10 % or less it will not start
its motors. **Backspace** starts a new flight with a full battery, and so does a crash.

**Return to home:** press **H** (Y on a gamepad) and the aircraft flies back to the spot
where its motors were started, and lands there. It first turns towards home and climbs
to 100 m above it, then flies back in a straight line at 12 m/s, and comes down over
the home point. Nearer than 50 m it stays at the height it has and flies slowly; nearer
than 5 m it simply lands. On the way it looks ahead with its obstacle sensors: it stops
in front of what stands in its way and climbs over it. Your sticks do nothing while it
returns. **H** again or **Space** stops it, and
the aircraft hovers where it is.

To practise, the battery can be made to run down faster and the return height can be
changed, in the address: `?drain=10` (ten times as fast; up to 60, and 0 never),
`?battery=30` (start with 30 %) and `?rthalt=60` (return at 60 m; 20 to 500).

**Height limit:** the aircraft climbs no higher than 120 m above its home point. The
label "Height limit" in the top-right corner says so; press **Q** (or click the label)
to change it to 250 m or 500 m, and your choice is kept. At the limit the height on the
display turns amber and reads "MAX", and the aircraft still flies in every other
direction. A distance limit works the same way; there is none unless the address sets
one (`?maxdist=500`).

**Signal:** the five bars next to the battery ("RC") are the signal between you and the
aircraft. You stand at the home point. The signal gets weaker with distance (it reaches
12 km in the open, as DJI publishes) and much weaker when a hill, a building or a wood
stands between you and the aircraft. A weak signal is warned of, and the message says
whether the aircraft is far away or something is in between: climb, or come back. With
no signal your sticks and buttons do nothing and the aircraft hovers. After 6 seconds
it returns to home by itself; once the signal is back, **H** or **Space** stops that
return. A controller that is unplugged counts as no signal too. The picture stays on
the screen all the while; on the real aircraft it would freeze.

To practise: `?range=400` lets the signal reach only 400 m (50 to 20000; `?range=off`
switches the signal off as a thing to worry about: it never fades),
`?signallost=hover` or `land` makes the aircraft hover or land instead of returning,
and `?maxheight=60` sets the height limit (20 to 500).

**Obstacle sensing:** like the real Air 2S, the aircraft senses what is ahead of it,
behind it, above it and below it, and nothing to its sides. The label "Obstacles" in the
top-right corner says what it does about it; press **O** (or click the label) to change
it:

- **Brake** (to begin with): the aircraft slows down and stops about 2 m in front of
  what is in its way, however far you push the stick. The same when flying backwards,
  and when climbing under a roof or a bridge.
- **Bypass:** flying forward, it flies round to the left or the right, or climbs over,
  and flies on. Where there is no way, it stops.
- **Off:** nothing stops it.

Something nearer than 10 m is shown in the middle of the display as a bar with its
distance, yellow, then orange, then red, and the aircraft beeps, faster the nearer it
is. **In Sport mode the sensors are off**, as on the real aircraft, and so is anything
to the side: flying sideways into a wall is still a crash. The simulated sensors see
everything solid in any light; the real ones can miss thin branches, wires, glass and
water, and do not work in the dark. Your choice is kept for the next visit; in the
address, `?avoid=off`, `?avoid=brake` or `?avoid=bypass` sets it.

**Automatic flights:** the aircraft can fly six things by itself. Hover at least 2 m up,
point the camera at what you want in the picture (the subject), and press a number key.
A green ring marks the subject. The label "Auto" in the top-right corner lists the keys.

| Key | What the aircraft does                                                                             |
| --- | -------------------------------------------------------------------------------------------------- |
| 4   | **Pull away:** flies 40 m backwards and 20 m up with the camera on the subject, then comes back    |
| 5   | **Rocket:** climbs 40 m straight up with the camera looking straight down, then comes back down    |
| 6   | **Circle:** flies once round the subject, at the distance and the height it has                    |
| 7   | **Helix:** flies once round the subject while moving 20 m further out and 20 m up, then comes back |
| 8   | **Orbit:** flies round the subject until you stop it                                               |
| 9   | **Cruise control:** holds the sticks where you hold them when you press it, so you can let go      |

- **Space** (flight pause; B on a gamepad) stops any of them, and so does the same
  number key again. The aircraft then hovers. Landing (T) and return to home (H) work as
  always.
- During the four shots (4 to 7) the sticks do nothing. In an **orbit** they change the
  orbit: left / right makes it slower, faster or turn the other way, forward / back
  brings it nearer or further out, up / down changes the height.
- With **cruise control**, moving a stick adds to what is held: push forward to go
  faster, pull back to slow down, turn as usual. Press 9 again with the sticks held to
  keep the new setting, or with the sticks let go to switch it off.
- The aircraft stops for what is in front of it, behind it or above it, whatever the
  "Obstacles" label says, and for the height limit. **It sees nothing to its sides**,
  like the real aircraft, and a circle is flown sideways: look round before you start
  one near trees or buildings.
- A video is not started for you: press **C** first if you want the move on film.

These are like the real aircraft's automatic camera moves, but the real app has you mark
the subject on the screen, and the distances and speeds here are our own choice. The
real Air 2S has no cruise control.

**Training missions:** six exercises with goals, a clock and a score. Press **0** (or
click the label "Missions" in the top-right corner) for the list, then the number of a
mission or Enter. The mission loads its place and sets its time of day, weather and wind.

| No. | Mission                   | Where      | What you do                                                                                      |
| --- | ------------------------- | ---------- | ------------------------------------------------------------------------------------------------ |
| 1   | First flight              | Test Field | Take off, hold still in two markers, come back and land on the pad                               |
| 2   | Gate course               | Test Field | Five gates: between the pillars, over the tower, under the arch; then land on the pad            |
| 3   | Pier landing              | Beach      | In the evening light and a light wind, fly out over the water and land on the end of the pier    |
| 4   | Wind on the hills         | Hills      | In a wind of 10 m/s: hold still in a marker, fly three gates (against, across, with it), land    |
| 5   | Lighthouse and ship       | Ocean      | Fly some 600 m to the lighthouse, take a photo of its lantern, then land on the deck of the ship |
| 6   | Night landing in the city | City       | At night, climb 200 m to the highest roof and land on the mark on it                             |

- The panel on the left names the goal to reach next, and shows the clock and a good time
  to beat. The clock starts with the motors.
- The goals are drawn in the world, the next one bright and the later ones faint: a
  **ring** is a gate to fly through (from either side), a **ball** on a thin pole is a
  spot to hold still in for some seconds (leave it and the count starts again), a green
  **column** with a ring at its foot is where to land, a blue **diamond** floats above
  what you are to photograph. A small marker on the screen shows where the next goal is,
  with its distance, or points to it from the edge when it is out of view.
- A landing counts with the motors stopped on the mark. For the photo, fly within 80 m,
  put the lantern in the middle of the picture (turn the aircraft, tilt the camera with
  R / F) and press **B**.
- The mission is over when the last goal is reached, and also when the aircraft crashes,
  goes into the water or the time runs out. A return to home does not end it, but costs
  time.
- **The score** is out of 100: 50 points for reaching every goal, up to 30 for the time
  (all of them at the good time or faster, none at twice that), up to 20 for the landing
  (all of them within 30 cm of the middle of the mark). 85 points are three stars, 65 two.
  Your best flight of each mission is kept in the browser and shown in the list.
- When it is over: **Enter** flies it again, **0** opens the list, **Esc** goes back to
  free flight. If you take off again instead, the result is put away. **Backspace**
  starts the mission again at any time. Free flight is also
  the last row of the list; it and choosing another place (E) give back the time of day,
  the weather and the height limit you had before.
- The markers are not solid and are left out of photos. A video records the picture as
  it is on the screen, markers included.
- In the address, `?mission=first`, `gates`, `pier`, `wind`, `lighthouse` or `night`
  starts with that mission.

The good times and the sizes of the gates are our own choice. For the roof in the city
the height limit is raised to 250 m, and in that mission buildings do not block the
controller's signal: from the park, that roof is hidden behind other towers, and the
signal would be lost on the way. In real life, never fly where you cannot see the
aircraft, at night or above 120 m unless the rules where you are allow it.

**The map:** in the bottom-left corner is a small map, seen from straight above with
north at the top. The arrow in the middle is the aircraft and points where its nose
points; the yellow **H** is the home point, the orange line is the way flown, and in a
training mission a green diamond marks the next goal. Land is drawn by its height, water
blue, sand pale, roofs light grey and trees dark. The map shows more by itself as you fly
away, so the home point is always on it; the bar at the bottom says how long 100 m (or
1 km) is. Press **Tab** for a large map, again for none; the choice is kept, and
`?map=small`, `large` or `off` sets it in the address.

**Flight log and replay:** every flight is written down by itself, from the moment the
motors start until they stop (or the aircraft crashes, or is put back at the start). Press
**/** (or click "Log" in the corner) for the list of your last 30 flights, newest first,
each with its place, how long it took, how far and how high it went and how it ended. In
the list, a number or **Enter** plays a flight back, **S** saves it as a flight file,
**T** saves it as a table (CSV, for a spreadsheet: time, position, height, heading, tilt,
camera, speed, battery, ten lines for every second), **Delete** takes it out of the log
and **O** opens a flight file saved before, also one from another computer. The log is
kept in the browser. When it gets too big the oldest flights keep their line in the list
but lose their track; save a flight you want to keep as a file.

A replay shows the flight again in the place, at the hour and in the weather it was flown
in, with the free camera: the camera stays where it is and follows the aircraft. A bar at
the bottom shows the time and the numbers of the moment, and the map shows the whole way.

| Key in a replay | What it does                                          |
| --------------- | ----------------------------------------------------- |
| Space           | Stop and go on                                        |
| ← / →           | Five seconds back / on (or click on the line)         |
| Home            | Back to the beginning                                 |
| - / =           | Slower / faster: 0.25× to 8×                          |
| V               | Next camera view                                      |
| Tab, B, C, U, L | Map, photo, video, clean view, time of day, as always |
| Esc or /        | Leave the replay: back to flying                      |

A replay has no sound, and nothing can be flown while it runs. Afterwards the place, the
hour and the weather are what they were before, with the aircraft at the start.

**Settings, tutorial and the installed app:** press **Esc** (or click "Settings" in the
corner) for the settings screen. It has everything that can be set, in five groups:

- **Controls:** stick mode 1, 2 or 3, how softly the sticks answer round the middle, the
  stick monitor, and the setup of a flight stick.
- **Sound:** sound on or off, its volume, spoken messages, and how loud the surroundings
  are.
- **Flight:** obstacle sensing, the height limit, the height a return to home climbs to,
  what the aircraft does when the signal is lost, and whether the camera may tilt above
  level.
- **Display:** the map, the grid lines, the key hints in the corner, and the way to the
  graphics settings.
- **App:** the tutorial, installing the app, and putting every setting back as it began.

Click a setting, or use the keyboard: ↑ ↓ choose a line, ← → change it, Enter presses a
button, Esc closes. Every change counts at once and is kept in the browser. The keys that
change a setting while flying (M, the comma, I, O, Q, Y, Tab) change the same settings.
A setting named in the address (`?stickmode=1`, for example) counts for that visit only
and is not kept.

### The welcome screen and the film "How to fly"

The simulator opens with a **welcome screen**: its name and a menu, with the place you
will fly in behind it. Choose a line with ↑ ↓ and Enter, with its number, or with a
click.

| No. | Line              | What it does                                                     |
| --- | ----------------- | ---------------------------------------------------------------- |
| 1   | Fly               | Closes the menu: you stand on the landing pad, ready to take off |
| 2   | How to fly        | A film of three minutes                                          |
| 3   | Training missions | The list of the six missions                                     |
| 4   | Places            | The list of the six places                                       |
| 5   | Flight log        | Your earlier flights, to watch again                             |
| 6   | Settings          | The settings screen                                              |

Nothing flies while the menu is open. To see it again later, press **Esc** and choose
"Welcome screen → Open". If you would rather start on the landing pad every time, switch
"Welcome screen at the start" off in the same place, or add `?welcome=0` to the address.

**How to fly** is a short film in nine chapters, with a narrator and captions: what you
can fly with, how to connect the DJI controller by cable, what the two sticks do, taking
off, flying and the three flight modes, the camera, coming home, and what else there is.
**Space** plays and pauses, **←** and **→** go from chapter to chapter, a click on the bar
goes to that spot, and **Esc** goes back to the menu. With the sound switched off it
runs silent with its captions. The narrator is the voice "Roger" of ElevenLabs.

The top-right corner of the picture is empty. Settings → "Key hints in the corner" (or
`?hints=1`) shows a column of labels there that name the keys and what is chosen; each
can be clicked. Whatever this page says about a label in the corner needs that switch on.

The **tutorial** starts by itself the first time the simulator is opened: a card on the
left asks for one thing at a time (take off, climb to 10 m, turn, fly 30 m away, tilt the
camera down, come home, land) and ticks it off when the aircraft has done it. It names the
keys of the device you fly with. It never stops you from flying anything else, and "Skip
the tutorial" puts it away. Settings → Tutorial starts it again; `?tutorial=1` starts it
and `?tutorial=0` keeps it away.

**Installing:** the simulator is a web app that can be installed. In Chrome or Edge, use
the install symbol at the end of the address bar, or Settings → "Install as an app" when
the browser offers it. It then has its own window and its own icon. Installed or not, the
browser keeps the simulator's files after the first visit, so it starts and flies without
a network; the settings screen says when that is ready. With a network, a new version is
there the next time the simulator is opened.

**The camera:** the aircraft's camera takes photos and records video, and both are saved
as files by your browser (in its Downloads folder).

- **Photo:** press **B** (A on a gamepad). The file is a JPEG of what is on the screen,
  without the display's text, and sharper than the screen: its width goes with the
  graphics quality, from 1920 pixels (Low) to 5472 pixels (Ultra, the width of the real
  camera's photos).
- **Video:** press **C** (X on a gamepad) to start, and again to stop. A red "REC" with
  the running time shows while it records. The file is an MP4 where the browser can
  make one (Chrome and Edge can), otherwise a WebM. It has the size of the picture on
  the screen and no sound, like the real aircraft's video. A recording stops by itself
  after 10 minutes, and when the window changes its size.
- **Zoom:** **]** zooms in and **[** out, in steps of 1×, 2×, 3×, 4×, 6× and 8×.
- **Brighter and darker** (exposure compensation): **'** makes the picture brighter and
  **;** darker, in thirds of a step, up to three steps either way ("EV +0.7").
- **Grid lines:** **Y** switches between none, thirds, and thirds with diagonals and a
  centre mark. They help with framing and are never in a photo or a video.
- **Clean view:** **U** takes everything off the picture: the display, the labels, the
  stick monitor. U again brings it back. A running "REC" stays.

Zoom, brightness and grid lines belong to the aircraft's own camera, so they show in the
drone camera view (press **V**). Photo and video work in every view and save the view
you are looking at. The first time, the browser may ask whether this page may save
several files: say yes. In the address: `?zoom=4`, `?ev=-1`, `?grid=thirds` (or
`diagonals`) and `?clean=1`.

There is sound: the four motors, which rise in a climb or at speed and fall in a descent,
the air rushing past, and short tones for take-off, landing, the return to home, a change of mode and for
warnings, the battery's among them, and the beeps of the obstacle sensors. Browsers only allow sound after a key press or a click, so it starts with your
first one; the label in the top-right corner says whether it is on. Press **M** to switch
it off and on. To start without sound add `?sound=0` to the address, and to make it
quieter add for example `?volume=0.3` (0 to 1).

The main messages are also spoken ("Taking off", "Low battery", "Signal lost") by your
browser's own voice, so how it sounds depends on your computer. Press **,** (comma) to
switch the voice off and on, or start without it with `?voice=0`.

Every place has its own sound, heard from where the camera is: the wind, the louder the
harder it blows; the surf on the Beach and the Ocean, the lake in the Mountains, the
river and the hum of the City; birds by day, gulls by the sea and crickets at night. To
make the surroundings quieter add for example `?ambience=0.4` (0 to 1; 0 is none).

The stick monitor in the bottom-right corner shows what the simulator reads from your
keyboard or gamepad.

The keyboard acts as two sticks. In stick mode 2, the usual default:

| Key                | What it does                                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T                  | Take off; in the air: land; during a landing: cancel it                                                                                                                        |
| V                  | Next camera view: chase, drone camera, free                                                                                                                                    |
| M                  | Sound off / on                                                                                                                                                                 |
| ,                  | Spoken messages off / on                                                                                                                                                       |
| J                  | Set up a flight stick                                                                                                                                                          |
| N                  | Connect a DJI controller that is plugged in by USB cable                                                                                                                       |
| 0                  | Training missions: the list (see "Training missions")                                                                                                                          |
| E                  | The list of places to fly                                                                                                                                                      |
| L                  | The time of day and the weather: slider, six moments, how fast time passes, and C H O W F for clear, hazy, overcast, windy, fog                                                |
| G                  | The graphics settings: Automatic, Low, Medium, High, Ultra, and dynamic resolution                                                                                             |
| O                  | Obstacle sensing: brake, bypass, off                                                                                                                                           |
| Q                  | Height limit: 120 m, 250 m, 500 m                                                                                                                                              |
| W / S              | Left stick up / down: climb / descend                                                                                                                                          |
| A / D              | Left stick left / right: turn left / right                                                                                                                                     |
| Arrow up / down    | Right stick up / down: fly forward / backward                                                                                                                                  |
| Arrow left / right | Right stick left / right: fly left / right                                                                                                                                     |
| 1 / 2 / 3          | Cine (5 m/s) / Normal (15 m/s) / Sport (19 m/s) mode                                                                                                                           |
| Space              | Flight pause: stops an automatic take-off, landing, return to home or automatic flight. During the low-battery countdown: stay out                                             |
| 4 / 5 / 6 / 7      | Automatic shots: pull away, rocket, circle, helix (see "Automatic flights")                                                                                                    |
| 8 / 9              | Orbit round what the camera looks at / cruise control. The same key again stops it                                                                                             |
| H                  | Return to home: the aircraft flies back to where it started and lands. H again stops it                                                                                        |
| K                  | The stick command (both sticks down and inward). On the ground: starts or stops the motors. Held for 2 seconds in the air: cuts the motors, and the aircraft falls and crashes |
| R / F              | Tilt the camera up / down, between level and straight down                                                                                                                     |
| Z                  | Camera back to level                                                                                                                                                           |
| X                  | Camera straight down (Z and X also work while R or F is still held: the key pressed last counts)                                                                               |
| B                  | Take a photo                                                                                                                                                                   |
| C                  | Start a video recording; C again stops it and saves the file                                                                                                                   |
| [ / ]              | Drone camera: zoom out / in (1× to 8×)                                                                                                                                         |
| ; / '              | Drone camera: darker / brighter (exposure compensation, ±3 EV in thirds)                                                                                                       |
| Y                  | Drone camera: grid lines (none, thirds, thirds with diagonals and centre)                                                                                                      |
| U                  | Clean view: hide or show everything on top of the picture                                                                                                                      |
| Tab                | The map: small, large, none                                                                                                                                                    |
| /                  | The flight log: the list of flights, to replay or to save (see "Flight log and replay")                                                                                        |
| Esc                | Settings (see "Settings, tutorial and the installed app")                                                                                                                      |

There are two ways to take off and to land, as on the real aircraft:

- **Automatic:** T takes off and T lands. The motors stop by themselves after touchdown.
- **By hand:** K starts the motors, then W lifts off. To land, descend with S until it
  stands on the ground and keep S held for 3 seconds; the motors then stop. Below 7 m the
  descent slows down by itself, to half a metre per second at touchdown.

A standard game controller (Xbox, PlayStation and similar) works too. Press any button on
it once so the browser can see it.

| Gamepad                 | What it does                                |
| ----------------------- | ------------------------------------------- |
| Left / right stick      | The two control sticks                      |
| Right / left trigger    | Tilt the camera up / down                   |
| D-pad left / up / right | Cine / Normal / Sport mode                  |
| Start                   | Take off / land                             |
| Y, B, X, A              | Return to home, flight pause, video, photo  |
| Left / right bumper     | Camera back to level / camera straight down |

To change which stick does what, add the stick mode to the address:
`?stickmode=1`, `?stickmode=2` or `?stickmode=3`.

### DJI RC-N1 by USB cable

The grey controller that comes with the Air 2S (RC-N1, and relatives such as the Mavic 3's
RC231) can fly the simulator over a USB cable. **Switch the aircraft off first and leave
it off:** the controller commands a switched-on aircraft whatever is plugged into it.

1. On Windows, install DJI Assistant 2 (Consumer Drones Series) once, then close it. It
   brings the driver that makes the controller appear as a serial port. Do not leave it
   running: it keeps the port for itself.
2. Switch the controller on and connect the USB-C port on its **bottom edge**, between the
   stick holders, to the PC. Not the port on top, which is for the phone.
3. Open the simulator in Chrome or Edge and press **N** (or click "DJI controller by
   cable" in the top-right corner). The browser shows a list of ports; choose the one
   named like "DJI USB VCOM For Protocol" and press Connect.
4. The label changes to "DJI controller connected" with the number of answers per second.
   Both sticks now fly, and the dial under the left index finger tilts the camera.

The controller's buttons are not sent over the cable, so take off and land with **T** on
the keyboard, or start the motors as on the real aircraft with both sticks down and
inward. Flight modes stay on 1 / 2 / 3, and photo and video on **B** and **C**. The next
time you open the simulator the controller is connected again without asking.

Before you fly the real aircraft again, switch the controller off and on once.

If it does not connect, press **F2**: the line "DJI cable" in the overlay says what the
port sends back. That line is what to report.

This works by asking the controller the way open community tools do; DJI does not
document it. It has been flown with a real RC-N1: 50 answers a second, and the dial
tilts the camera the right way round.

### Flight sticks

A flight stick works too, also together with a throttle or pedals (a HOTAS). Plug it in
and press one of its buttons, so the browser can see it. A label in the top-right corner
then says "Flight stick found".

- **Straight away:** the stick flies forward / back and left / right. Climbing and turning
  stay on the keyboard (W / S and A / D), and T takes off. So the right hand flies and the
  left hand rests on the keyboard.
- **Press J to set it up.** The simulator asks for one control at a time, for example
  "Push the stick to the RIGHT and hold it there", and you answer by moving that control.
  Enter skips a control you do not have or do not want; whatever you skip stays on the
  keyboard. At the end it shows the list; Enter saves it, Esc closes without saving.
- **Buttons** on the stick can take off and land, pause the flight, send the aircraft
  home, level the camera, point it down, choose the flight mode, take a photo and start
  and stop a video. A hat switch counts as buttons. (A setup saved before a button
  existed has none for it: press J and go through it again, or use the keyboard: H for
  the return to home, B for a photo, C for video.)
- **A throttle lever** that stays where you put it is recognised: its middle then means
  "hold the height", forward of it climbs and behind it descends.
- The setup is remembered in this browser. Press J again to change it.

## Debug tools

| Key           | What it does                                                        |
| ------------- | ------------------------------------------------------------------- |
| `` ` `` or F2 | Show or hide the debug overlay (frame rate, frame time, draw calls) |
| I             | Show or hide the stick monitor                                      |
| P             | Pause or resume                                                     |
| `.`           | One simulation step forward while paused                            |
| `-` and `=`   | Slower or faster                                                    |
| Backspace     | Put the aircraft back at the start, with a full battery             |

The same settings can be put in the address, for example
`http://localhost:5173/?debug=1&paused=1&speed=0.5`. The place to start in can be given
there too: `?env=test`, `?env=hills`, `?env=mountains`, `?env=ocean`, `?env=beach` or
`?env=city`. The time of day too: `?time=18.5` is half past six in the evening,
`?date=12-21` is the 21st of December, `?lat=30` puts the place 30° north of the equator
(−60 to 60), and `?timespeed=60` lets a minute pass for every second of flight.
`?time=0&date=1-6` is a night without a moon, and `?autoexposure=0` switches automatic
exposure off. The weather: `?weather=clear`, `hazy`, `overcast`, `windy` or `fog`. A wind
of your own goes with any of them: `?wind=12` is its speed in m/s ten metres above the
ground (0 to 40), `?winddir=90` the compass bearing it comes from (90 is an east wind) and
`?gusts=0.5` how gusty it is (0 steady, 1 very). The graphics: `?quality=low`, `medium`,
`high` or `ultra` uses that quality whatever is chosen in the panel, and `?dynres=1` or
`?dynres=0` switches dynamic resolution on or off. The battery: `?drain=10`, `?battery=30`
and `?rthalt=60`, as described above. Obstacle sensing: `?avoid=off`, `brake` or `bypass`.
Limits and signal: `?maxheight=60`, `?maxdist=500`, `?range=400` and `?signallost=hover`
or `land`, as described above.
The camera: `?zoom=4`, `?ev=-1`, `?grid=thirds` and `?clean=1`.
A training mission: `?mission=gates` (see "Training missions").
The map: `?map=small`, `large` or `off`.
The tutorial: `?tutorial=1` starts it, `?tutorial=0` keeps it away.
Everywhere but on the test field the debug overlay also says how many tiles
of land are drawn and whether more are on their way.

## Controller check

The project first aimed at the DJI Smart Controller over Bluetooth. That part is no
longer planned. The test made for it is still there: the steps are in
[docs/CONTROLLER_CHECK.md](docs/CONTROLLER_CHECK.md) and the test page is
https://1rdscorp.github.io/Air-2S-Drone-Simulator/controller-check.html. The page also
shows what any game controller or flight stick reports to the browser. Switch the
aircraft off before you test with a DJI controller.

- [Project plan and roadmap](docs/PLAN.md)
- [Prompts for building it step by step](docs/PROMPTS.md)

This is an unofficial hobby project. It is not affiliated with or endorsed by DJI.
"DJI" and "Air 2S" are trademarks of SZ DJI Technology Co., Ltd.
