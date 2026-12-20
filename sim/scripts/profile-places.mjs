// Measures every place: how long it takes to arrive, what one picture of it costs and
// what a second of flight costs the processor. Prints a table (Markdown).
//
//   1. npx vite build && npx vite preview --port 4180     (in another terminal)
//   2. node scripts/profile-places.mjs            (Medium, the quality without a graphics card)
//      node scripts/profile-places.mjs high
//
// What can be trusted from a session without a graphics card: the counts (draw calls,
// triangles, geometries, textures), the size of the code that is fetched, and the cost of
// the simulation, which is plain processor work. The time of a picture is the software
// renderer's and says nothing about a real graphics card; it is printed to compare one
// place with another, and one version with the next.
import { chromium } from '@playwright/test';

const quality = process.argv[2] ?? 'medium';
const address = process.env.SIM_URL ?? 'http://localhost:4180';
const PLACES = ['test', 'hills', 'mountains', 'ocean', 'beach', 'city'];
const HEIGHT_M = 60;
const FLIGHT_SECONDS = 300;
const PICTURES = 5;

const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
  args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info'],
});

const rows = [];
for (const place of PLACES) {
  // A page of its own for every place, so that each is fetched as on a first visit.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const fetched = [];
  page.on('response', (response) => {
    const url = response.url();
    if (url.endsWith('.js')) {
      fetched.push(
        response.body().then(
          (body) => body.length,
          () => 0,
        ),
      );
    }
  });
  const query = `paused=1&welcome=0&tutorial=0&sound=0&drain=0&quality=${quality}`;
  const started = Date.now();
  await page.goto(`${address}/?env=${place}&${query}`);
  await page.waitForFunction(() => window.__sim?.getWorld().status === 'ready', null, {
    timeout: 300_000,
  });
  const readyMs = Date.now() - started;
  const codeBytes = (await Promise.all(fetched)).reduce((sum, bytes) => sum + bytes, 0);

  const result = await page.evaluate(
    async ({ height, seconds, pictures }) => {
      const sim = window.__sim;
      const settled = async () => {
        const from = performance.now();
        for (;;) {
          const stats = sim.getWorld().stats;
          if (!stats || stats.settled === undefined || stats.settled === true) {
            break;
          }
          if (performance.now() - from > 240_000) {
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return performance.now() - from;
      };
      sim.reset({ height });
      const settleMs = await settled();
      sim.step(0);

      // One picture with every shadow map, the costliest there is.
      let pictureMs = 0;
      for (let i = 0; i < pictures; i += 1) {
        const from = performance.now();
        sim.step(0);
        pictureMs += performance.now() - from;
      }
      pictureMs /= pictures;
      const full = sim.getStats();

      // A hover, a short one and a long one. Each ends with one picture of the same
      // view, so the difference between them is simulation alone: flight, sensors,
      // signal, battery, and the place's answers about what is solid.
      const short = 120;
      let from = performance.now();
      sim.step(short);
      const shortMs = performance.now() - from;
      from = performance.now();
      sim.step(short + seconds * 120);
      const flightMs = performance.now() - from - shortMs;
      const flying = sim.getStats();

      const memory = sim.getWorld().memory;
      const heap = performance.memory ? performance.memory.usedJSHeapSize : 0;
      return {
        settleMs,
        pictureMs,
        calls: full.drawCalls,
        triangles: full.triangles,
        flyingCalls: flying.drawCalls,
        flyingTriangles: flying.triangles,
        stepUs: (Math.max(flightMs, 0) * 1000) / (seconds * 120),
        geometries: memory.geometries,
        textures: memory.textures,
        heapMb: heap / 1_048_576,
      };
    },
    { height: HEIGHT_M, seconds: FLIGHT_SECONDS, pictures: PICTURES },
  );
  rows.push({ place, readyMs, codeBytes, ...result });
  await context.close();
}
await browser.close();

const thousands = (n) => Math.round(n).toLocaleString('en-US');
console.log(`Quality: ${quality}. Viewport 1280 × 720, ${HEIGHT_M} m above the start.\n`);
console.log(
  '| Place | Code fetched | Ready after | Land settled after | Draw calls | Triangles | Geometries | Textures | One step | Picture (software) | Memory |',
);
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const row of rows) {
  console.log(
    `| ${row.place} | ${thousands(row.codeBytes / 1024)} kB | ${(row.readyMs / 1000).toFixed(1)} s | ` +
      `${(row.settleMs / 1000).toFixed(1)} s | ${thousands(row.calls)} | ${thousands(row.triangles)} | ` +
      `${thousands(row.geometries)} | ${thousands(row.textures)} | ${row.stepUs.toFixed(0)} µs | ` +
      `${thousands(row.pictureMs)} ms | ${row.heapMb.toFixed(0)} MB |`,
  );
}
console.log(
  '\nOne step is one of the 120 steps of a second of flight, so 100 µs is 1.2 % of a processor.',
);
