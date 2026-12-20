# Performance — release 1.0

Measured on 2026-12-20 for Step 35, with `sim/scripts/profile-places.mjs`, in a cloud
session **without a graphics card**. Read the numbers with that in mind:

- **To be trusted:** the counts (draw calls, triangles, geometries, textures), the size of
  the code that is fetched, the memory, and the cost of one step of the simulation, which
  is plain processor work.
- **Not to be trusted as speed:** "Picture (software)" is the time the software renderer
  needs for one picture with all four shadow maps. A real graphics card is hundreds of
  times faster. The column is there to compare one place with another, and this release
  with the next.
- **Not measured at all:** pictures per second on a real graphics card. Only the owner's
  machine can say; the debug overlay (F2) shows it.

Every row: a fresh page, the place named in the address, the aircraft hovering 60 m above
the start, a window of 1280 × 720.

## Medium (what a machine without a graphics card gets)

| Place     | Code fetched | Ready after | Land settled after | Draw calls | Triangles | Geometries | Textures | One step | Picture (software) | Memory |
| --------- | -----------: | ----------: | -----------------: | ---------: | --------: | ---------: | -------: | -------: | -----------------: | -----: |
| test      |       896 kB |       1.8 s |              0.0 s |        116 |     4,992 |         26 |       10 |    12 µs |             131 ms |   9 MB |
| hills     |       930 kB |       2.8 s |              0.0 s |        561 | 1,114,288 |        287 |       10 |    46 µs |             392 ms |  36 MB |
| mountains |       955 kB |       3.7 s |              2.0 s |        687 | 1,512,179 |        303 |       12 |    88 µs |             837 ms |  42 MB |
| ocean     |       964 kB |       5.5 s |              3.6 s |        738 | 1,293,550 |        336 |       12 |    63 µs |             817 ms |  42 MB |
| beach     |     1,012 kB |       7.5 s |              5.3 s |        674 | 1,367,988 |        322 |       15 |    79 µs |           1,247 ms |  47 MB |
| city      |       983 kB |       7.4 s |              0.0 s |        634 | 2,031,444 |        305 |       17 |    67 µs |           1,189 ms |  39 MB |

## High (what a machine with a graphics card gets by itself)

| Place     | Code fetched | Ready after | Land settled after | Draw calls | Triangles | Geometries | Textures | One step | Picture (software) | Memory |
| --------- | -----------: | ----------: | -----------------: | ---------: | --------: | ---------: | -------: | -------: | -----------------: | -----: |
| test      |       896 kB |       3.5 s |              0.0 s |        116 |     4,992 |         27 |       17 |     9 µs |             255 ms |  10 MB |
| hills     |       930 kB |       7.3 s |              0.0 s |        688 | 1,406,896 |        365 |       17 |    47 µs |             579 ms |  46 MB |
| mountains |       955 kB |       9.3 s |              3.8 s |        890 | 2,146,548 |        396 |       19 |    74 µs |           1,279 ms |  60 MB |
| ocean     |       964 kB |       9.8 s |              4.8 s |        867 | 1,723,251 |        420 |       19 |    72 µs |           1,205 ms |  52 MB |
| beach     |     1,012 kB |      13.0 s |             10.0 s |        800 | 1,866,232 |        407 |       22 |   107 µs |           1,739 ms |  54 MB |
| city      |       983 kB |      12.3 s |              0.0 s |        761 | 2,352,844 |        391 |       24 |    65 µs |           1,557 ms |  51 MB |

"Ready after" and "Land settled after" include the software renderer's slow pictures, so
they are longer here than on a real machine.

## What the measurements say

- **The simulation is cheap everywhere.** One step is 9 to 107 µs, and there are 120 a
  second: at most 1.3 % of one processor core. Nothing in the flight code needs work.
- **The cost is in the picture**, as it should be: 0.6 to 0.9 thousand draw calls and 1.1
  to 2.4 million triangles for the costliest picture there is (all four shadow maps
  drawn). An ordinary picture in flight draws the two near maps only and is about half
  of that. These are within the budgets that `sim/e2e/quality.spec.ts` checks.
- **Memory** stays below 60 MB of JavaScript heap in every place.

## What this step changed

1. **Places are fetched when they are first flown in.** A visit used to fetch one file of
   1,040 kB with all six places in it. Now it fetches 896 kB (Three.js 582 kB, the
   simulator 317 kB), and a place brings 34 to 116 kB more when it is chosen. Three.js is
   a file of its own, so a browser keeps it from one release to the next. The installed
   app keeps every file, so all six places still fly without a network.
2. **The Beach's umbrellas are looked up in a grid.** The flight asks many times a step
   what is solid over a spot, and on the sand that compared the spot with every umbrella.
   A hover at the Beach's start cost 150 µs a step; it is 79 µs now. It was the only spot
   in any place where one function took a third of the simulation's time.
3. **A place that cannot be fetched says so**, and the test field is loaded instead. The
   message used to be wiped by the test field arriving.

## What was looked at and left

- Trees (`treeInCell`) are now the largest single cost of a step at the Beach and in the
  Mountains, about a fifth of it. At under 0.3 % of a core it is not worth a cache.
- The code a visit begins with is still mostly Three.js. Leaving parts of it out would
  need a different way of importing it throughout; not done.
- The film's voice (1.3 MB) is fetched only when the film is opened, or by the installed
  app in the background.

## How to measure again

```bash
cd sim
```

```bash
npx vite build && npx vite preview --port 4180
```

In another terminal:

```bash
node scripts/profile-places.mjs high
```

## Checklist for the owner's machine

Nothing here was seen on a real graphics card. With the debug overlay on (F2), in each of
the six places, at High and at Ultra:

1. Note the pictures per second on the ground and at 120 m.
2. Fly fast and low in Sport mode for a minute and watch for stutter when new land
   arrives.
3. Note whether dynamic resolution (G) changes anything.

Below 60 pictures a second anywhere is worth reporting, with the place and the quality.
