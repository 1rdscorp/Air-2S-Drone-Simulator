import { expect, type Page, test } from '@playwright/test';

// The mountains: generated land with a lake and a forest. Without a graphics card a
// picture of them takes about a second to draw, so these tests step the simulation
// themselves, in long steps, and are given plenty of time.
test.describe.configure({ timeout: 240_000 });

/** Opens the mountains and waits until land and forest round the start are all there. */
async function openMountains(page: Page, query = ''): Promise<void> {
  await page.goto(`/?env=mountains&paused=1${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 120_000,
  });
  await settled(page);
}

const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());
const toasts = (page: Page) => page.locator('#hud .hud-toast');

/** Waits until nothing more is on its way, then draws once more so the picture has it all. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(async () => (await world(page))?.stats.settled, { timeout: 120_000 })
    .toBe(true);
  await page.evaluate(() => window.__sim?.step(0));
}

interface Controls {
  roll?: number;
  pitch?: number;
  yaw?: number;
  throttle?: number;
  gimbal?: number;
  mode?: 'C' | 'N' | 'S';
  buttons?: { takeoffLand?: boolean };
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

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

test.describe('the mountains', () => {
  test('open with land, forest and lake in place, the aircraft on the meadow', async ({ page }) => {
    await openMountains(page, '&debug=1');

    const now = await world(page);
    expect(now).toMatchObject({ id: 'mountains', name: 'Mountains', status: 'ready' });
    expect(now?.stats).toMatchObject({ settled: true, waiting: 0, builder: 'worker' });
    expect(now?.stats.tiles).toBeGreaterThan(150);
    expect(now?.stats.trees).toBeGreaterThan(5000);
    await expect(page.locator('#world-label')).toHaveText('Mountains · E to change');
    await expect(page.locator('#debug-overlay')).toContainText(
      /Place\s+Mountains · \d+ tiles · all there/,
    );

    const start = await state(page);
    expect(start).toMatchObject({ phase: 'motorsOff', x: 0, z: 0, onGround: true });
    expect(start?.y).toBe(start?.groundY);
    // It faces the lake, which lies lower than the meadow.
    const lakeX = Number(now?.stats.lakeX);
    const lakeZ = Number(now?.stats.lakeZ);
    const heading = start?.heading ?? 0;
    const towards =
      (Math.sin(heading) * lakeX - Math.cos(heading) * lakeZ) / Math.hypot(lakeX, lakeZ);
    expect(towards).toBeCloseTo(1, 4);
    expect(Number(now?.stats.lakeLevel)).toBeLessThan(start?.y ?? 0);
  });

  test('flying low into the woods ends in a tree', async ({ page }) => {
    await openMountains(page);
    await page.evaluate(() => window.__sim?.reset({ height: 4 }));

    // Straight ahead off the meadow, four metres up: below the tops of the trees.
    let now = await state(page);
    for (let t = 0; t < 90 && now?.phase !== 'crashed'; t += 1) {
      now = await fly(page, 1, { pitch: 0.5 });
    }

    expect(now?.phase).toBe('crashed');
    await expect(toasts(page).last()).toHaveText('Crashed');
    const away = Math.hypot(now?.x ?? 0, now?.z ?? 0);
    expect(away).toBeGreaterThan(30); // the meadow itself is clear
    expect(away).toBeLessThan(400);

    const back = await fly(page, 5);
    expect(back).toMatchObject({ phase: 'motorsOff', x: 0, z: 0 });
  });

  test('the lake holds the aircraft up for now, at the level of the water', async ({ page }) => {
    await openMountains(page);
    const stats = (await world(page))?.stats;
    const lake = {
      x: Number(stats?.lakeX),
      z: Number(stats?.lakeZ),
      level: Number(stats?.lakeLevel),
    };
    await page.evaluate(() => window.__sim?.reset({ height: 60 }));

    // Ahead lies the lake: fly until over its middle, then land.
    let now = await state(page);
    for (let t = 0; t < 120; t += 2) {
      const left = Math.hypot(lake.x - (now?.x ?? 0), lake.z - (now?.z ?? 0));
      if (left < 25) {
        break;
      }
      now = await fly(page, 2, { pitch: Math.min(1, left / 80), mode: 'N' });
    }
    await fly(page, 4);
    await fly(page, 0.1, { buttons: { takeoffLand: true } });
    for (let t = 0; t < 120 && now?.phase !== 'motorsOff'; t += 4) {
      now = await fly(page, 4);
    }

    expect(now).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(Math.hypot(lake.x - (now?.x ?? 0), lake.z - (now?.z ?? 0))).toBeLessThan(60);
    expect(now?.y).toBe(lake.level);
  });

  test('another seed gives another valley', async ({ page }) => {
    await openMountains(page, '&seed=7');
    const seven = (await world(page))?.stats;
    const sevenStart = (await state(page))?.y;

    await openMountains(page, '&seed=8');
    expect((await world(page))?.stats.lakeX).not.toBe(seven?.lakeX);

    await openMountains(page, '&seed=7');
    expect((await world(page))?.stats.lakeX).toBe(seven?.lakeX);
    expect((await state(page))?.y).toBe(sevenStart);
  });
});

test.describe('pictures of the mountains', () => {
  // The step's own goal: three fixed viewpoints, compared with reference pictures stored
  // next to this file; see CLAUDE.md, "Picture tests". A picture takes about a second to
  // draw here, and two that agree are needed, so the comparison is given more time.
  const patient = { timeout: 60_000 };

  test('from the landing pad on the meadow', async ({ page }) => {
    await openMountains(page);
    await hideOverlays(page);

    await expect(page).toHaveScreenshot('mountains-from-the-meadow.png', patient);
  });

  test('over the lake, with the drone camera', async ({ page }) => {
    await openMountains(page, '&camera=fpv');
    await page.evaluate(() => window.__sim?.reset({ height: 150 }));
    await fly(page, 0.3, { gimbal: -1 });
    await fly(page, 1);
    await settled(page);
    await hideOverlays(page);

    await expect(page).toHaveScreenshot('mountains-over-the-lake.png', patient);
  });

  test('from high up, towards the peaks', async ({ page }) => {
    await openMountains(page, '&camera=fpv');
    await page.evaluate(() => window.__sim?.reset({ height: 700 }));
    await fly(page, 0.2, { gimbal: -1 });
    await fly(page, 1.2, { yaw: 1 });
    await fly(page, 1);
    await settled(page);
    await hideOverlays(page);

    await expect(page).toHaveScreenshot('mountains-from-high-up.png', patient);
  });
});
