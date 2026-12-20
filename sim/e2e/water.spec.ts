import { expect, type Page, test } from '@playwright/test';

// The water system, tried on the lake in the mountains. Without a graphics card a picture
// of the mountains takes about a second to draw, so these tests step the simulation
// themselves, in long steps, and are given plenty of time.
test.describe.configure({ timeout: 360_000 });

const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());
const toasts = (page: Page) => page.locator('#hud .hud-toast');

/** Waits until nothing more is on its way, then draws once more so the picture has it all. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(async () => (await world(page))?.stats.settled, { timeout: 240_000 })
    .toBe(true);
  await page.evaluate(() => window.__sim?.step(0));
}

async function openMountains(page: Page, query = ''): Promise<void> {
  await page.goto(`/?env=mountains&paused=1${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 240_000,
  });
  await settled(page);
}

interface Controls {
  roll?: number;
  pitch?: number;
  yaw?: number;
  throttle?: number;
  gimbal?: number;
  mode?: 'C' | 'N' | 'S';
}

/** Flies for `seconds` of simulated time with the controls held as given, then returns the state. */
const fly = (page: Page, seconds: number, controls: Controls = {}) =>
  page.evaluate(
    ({ ticks, script }) => {
      window.__sim?.setControls(script);
      window.__sim?.step(ticks);
      return window.__sim?.getState();
    },
    { ticks: Math.round(seconds * 120), script: controls },
  );

async function lakeOf(page: Page): Promise<{ x: number; z: number; level: number }> {
  const stats = (await world(page))?.stats;
  return { x: Number(stats?.lakeX), z: Number(stats?.lakeZ), level: Number(stats?.lakeLevel) };
}

/** From a hover at `height` over the start, flies ahead until over the lake, and stops there. */
async function flyOverTheLake(page: Page, height: number): Promise<void> {
  const lake = await lakeOf(page);
  await page.evaluate((h) => window.__sim?.reset({ height: h }), height);
  let now = await state(page);
  for (let t = 0; t < 120; t += 2) {
    const left = Math.hypot(lake.x - (now?.x ?? 0), lake.z - (now?.z ?? 0));
    if (left < 120) {
      break;
    }
    now = await fly(page, 2, { pitch: Math.min(1, left / 150), mode: 'N' });
  }
  await fly(page, 5);
}

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

test.describe('water', () => {
  test('the waves the aircraft meets are the waves the graphics card draws', async ({ page }) => {
    // The step's own goal. The same spots are worked out twice: by the simulation, and by
    // the graphics card with the text of the water's shader.
    await openMountains(page);
    const lake = await lakeOf(page);
    const spots = [
      [0, 0],
      [1, 0],
      [0.5, 0.25],
      [-3.7, 2.1],
      [40, -90],
      [-150, 60],
      [120.3, 130.9],
      [-66.6, -177.7],
      [199, 5],
      [-12.5, 201],
    ].map(([dx = 0, dz = 0]) => ({ x: lake.x + dx, z: lake.z + dz }));
    const measure = () => page.evaluate((points) => window.__sim?.getWater(points), spots);

    await page.evaluate(() => window.__sim?.step(300));
    const first = (await measure()) ?? [];
    await page.evaluate(() => window.__sim?.step(173));
    const second = (await measure()) ?? [];

    expect(first).toHaveLength(spots.length);
    for (const sample of [...first, ...second]) {
      expect(sample.level).not.toBeNull();
      // Within a tenth of a millimetre, on waves a few centimetres high.
      expect(Math.abs((sample.drawn ?? NaN) - (sample.level ?? NaN))).toBeLessThan(0.0001);
      expect(Math.abs((sample.level ?? NaN) - lake.level)).toBeLessThan(0.08);
    }
    // There are waves: the surface is not level, and it has moved on between the two looks.
    const levels = first.map((sample) => sample.level ?? 0);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.01);
    const moved = first.map((sample, i) => Math.abs((second[i]?.level ?? 0) - (sample.level ?? 0)));
    expect(Math.max(...moved)).toBeGreaterThan(0.005);

    // No water on the meadow at the start.
    expect(await page.evaluate(() => window.__sim?.getWater([{ x: 0, z: 0 }]))).toEqual([
      { x: 0, z: 0, level: null, drawn: null },
    ]);
  });

  test('measuring the water leaves nothing behind when the place is left', async ({ page }) => {
    await page.goto('/?paused=1');
    await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true');
    const before = (await world(page))?.memory;

    expect(await page.evaluate(() => window.__sim?.setEnvironment('mountains'))).toBe(true);
    const lake = await lakeOf(page);
    const sample = await page.evaluate((spot) => window.__sim?.getWater([spot]), lake);
    expect(sample?.[0]?.drawn).not.toBeNull();
    expect(await page.evaluate(() => window.__sim?.setEnvironment('test'))).toBe(true);

    expect((await world(page))?.memory).toEqual(before);
  });

  test('touching the water ends the flight: it sinks, and starts again on the meadow', async ({
    page,
  }) => {
    await openMountains(page);
    const lake = await lakeOf(page);
    // Every call to `fly` draws a picture, which takes long without a graphics card. So
    // this flight is a few long legs: ahead to the lake, most of the way down, then down
    // a second at a time until it touches.
    await page.evaluate(() => window.__sim?.reset({ height: 12 }));
    await fly(page, 30, { pitch: 1, mode: 'N' });
    let now = await fly(page, 5);
    expect(Math.hypot(lake.x - (now?.x ?? 0), lake.z - (now?.z ?? 0))).toBeLessThan(200);
    // Over the lake, what is solid below is its bed, metres under the surface.
    expect(now).toMatchObject({ phase: 'flying', inWater: false });
    expect(now?.groundY).toBeLessThan(lake.level - 3);

    now = await fly(page, 3, { throttle: -1 });
    expect(now).toMatchObject({ phase: 'flying', inWater: false });
    let lowest = Infinity;
    for (let t = 0; t < 30 && !now?.inWater; t += 1) {
      lowest = (now?.y ?? 0) - lake.level;
      expect(now?.phase).toBe('flying');
      now = await fly(page, 1, { throttle: -0.5 });
    }
    // Close over the water nothing had happened yet; touching it ended the flight.
    expect(lowest).toBeGreaterThan(0);
    expect(lowest).toBeLessThan(4);
    expect(now).toMatchObject({ phase: 'crashed', inWater: true });
    expect(now?.y).toBeLessThan(lake.level + 0.1);
    await expect(toasts(page).last()).toHaveText('In the water · flight over');
    await expect(toasts(page).last()).toHaveClass(/is-warning/);
    await expect(page.locator('#flight-status')).toHaveText(
      'In the water · back at the start in a moment',
    );

    // It sinks.
    const touched = now?.y ?? 0;
    now = await fly(page, 1.5);
    expect(now?.inWater).toBe(true);
    expect(now?.y).toBeLessThan(touched - 0.5);

    // Three seconds after the touch it stands on the meadow again.
    now = await fly(page, 2);
    expect(now).toMatchObject({ phase: 'motorsOff', inWater: false, x: 0, z: 0, onGround: true });
    await expect(toasts(page).last()).toHaveText('Back at the start');
  });
});

test.describe('pictures of the water', () => {
  // Compared with reference pictures stored next to this file; see CLAUDE.md, "Picture
  // tests". Everything on the water moves with simulated time only, so a picture taken
  // after the same steps is the same picture.
  const patient = { timeout: 60_000 };

  test('low over the lake, with the drone camera', async ({ page }) => {
    await openMountains(page, '&camera=fpv');
    await flyOverTheLake(page, 12);
    await fly(page, 0.25, { gimbal: -1 });
    await fly(page, 1);
    await settled(page);
    await hideOverlays(page);

    await expect(page).toHaveScreenshot('water-low-over-the-lake.png', patient);
  });

  test('the shore of the lake from above', async ({ page }) => {
    await openMountains(page, '&camera=fpv');
    const lake = await lakeOf(page);
    await page.evaluate(() => window.__sim?.reset({ height: 45 }));
    // Ahead until the water begins, then look down at it.
    let now = await state(page);
    for (let t = 0; t < 120; t += 1) {
      const left = Math.hypot(lake.x - (now?.x ?? 0), lake.z - (now?.z ?? 0));
      if (left < 300) {
        break;
      }
      now = await fly(page, 1, { pitch: Math.min(1, (left - 290) / 60), mode: 'N' });
    }
    await fly(page, 4);
    await fly(page, 0.9, { gimbal: -1 });
    await fly(page, 1);
    await settled(page);
    await hideOverlays(page);

    await expect(page).toHaveScreenshot('water-shore-from-above.png', patient);
  });
});
