import { expect, type Page, test } from '@playwright/test';

// The hills: land made by the terrain engine. Without a graphics card it is drawn slowly,
// so these tests step the simulation themselves and are given plenty of time.
test.describe.configure({ timeout: 240_000 });

/** Opens the hills and waits until the land round the start is all there and drawn. */
async function openHills(page: Page, query = ''): Promise<void> {
  await page.goto(`/?env=hills&paused=1${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 60_000,
  });
  await settled(page);
}

const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());
const toasts = (page: Page) => page.locator('#hud .hud-toast');
const hud = (page: Page, name: string) => page.locator(`#hud [data-hud="${name}"]`);

/** Waits until no more land is on its way, then draws once more so the picture has it all. */
async function settled(page: Page): Promise<void> {
  await expect.poll(async () => (await world(page))?.stats.settled, { timeout: 60_000 }).toBe(true);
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
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

test.describe('the hills', () => {
  test('are there when the place opens, built in the background', async ({ page }) => {
    await openHills(page, '&debug=1');

    const now = await world(page);
    expect(now).toMatchObject({ id: 'hills', name: 'Hills', status: 'ready' });
    expect(now?.stats).toMatchObject({ settled: true, waiting: 0, builder: 'worker' });
    expect(now?.stats.tiles).toBeGreaterThan(100);
    await expect(page.locator('#world-label')).toHaveText('Hills · E to change');
    await expect(page.locator('#loading-screen')).toBeHidden();
    await expect(page.locator('#debug-overlay')).toContainText(
      /Place\s+Hills · \d+ tiles · all there/,
    );
  });

  test('the aircraft stands on the land, on the pad, and takes off from there', async ({
    page,
  }) => {
    await openHills(page);

    const start = await state(page);
    expect(start).toMatchObject({ phase: 'motorsOff', x: 0, z: 0, onGround: true });
    expect(start?.y).toBe(start?.groundY);
    expect(Math.abs(start?.y ?? 0)).toBeGreaterThan(1); // not at height 0: this is real land
    await expect(hud(page, 'height')).toHaveText('0.0');

    await fly(page, 0.1, { buttons: { takeoffLand: true } });
    const hovering = await fly(page, 5);

    expect(hovering?.phase).toBe('flying');
    expect((hovering?.y ?? 0) - (start?.y ?? 0)).toBeCloseTo(1.2, 1);
    await expect(hud(page, 'height')).toHaveText('1.2');
  });

  test('a fast flight: the land keeps coming, and is never built by the page itself', async ({
    page,
  }) => {
    // Without the signal model: this low and this far, a ridge comes between the pilot and
    // the aircraft, and it would turn for home (see flightLimits.spec.ts).
    await openHills(page, '&range=off');
    const start = await state(page);
    await page.evaluate(() => window.__sim?.reset({ height: 80 }));

    // 19 m/s in Sport mode, for a minute and a bit: more than a kilometre.
    let now = await state(page);
    const grounds = new Set<number>();
    for (let leg = 0; leg < 7; leg++) {
      now = await fly(page, 10, { pitch: 1, mode: 'S' });
      grounds.add(Math.round(now?.groundY ?? 0));
      // Whatever is still on its way, there is land to see in every single frame.
      expect((await world(page))?.stats.tiles).toBeGreaterThan(50);
    }
    expect(now?.speed).toBeCloseTo(19, 0);
    expect(now?.z).toBeLessThan(-1200);
    expect(now?.phase).toBe('flying');
    expect(grounds.size).toBeGreaterThan(3); // the land below went up and down

    await settled(page);
    const stats = (await world(page))?.stats;
    expect(stats).toMatchObject({ settled: true, builder: 'worker' });
    // New tiles are taken in a few per frame; that is what keeps frames from being late.
    expect(stats?.mostNewTilesInAFrame).toBeLessThanOrEqual(12);
    expect(stats?.mostNewTilesInAFrame).toBeGreaterThan(0);
    // The display still counts height from where the flight began.
    await expect(hud(page, 'height')).toHaveText('80.0');
    expect(now?.y).toBeCloseTo((start?.y ?? 0) + 80, 6);
  });

  test('flying into the ground at speed is a crash, and the aircraft is put back on the pad', async ({
    page,
  }) => {
    await openHills(page);
    const start = await state(page);
    await page.evaluate(() => window.__sim?.reset({ height: 12 }));

    let now = await state(page);
    for (let t = 0; t < 60 && now?.phase !== 'crashed'; t += 2) {
      now = await fly(page, 2, { pitch: 1, throttle: -0.4, mode: 'S' });
    }
    expect(now?.phase).toBe('crashed');
    await expect(toasts(page).last()).toHaveText('Crashed');
    const wreck = await fly(page, 1.5);
    expect(wreck?.onGround).toBe(true);
    expect(wreck?.y).toBe(wreck?.groundY); // lying on the land where it came down
    expect(Math.hypot(wreck?.x ?? 0, wreck?.z ?? 0)).toBeGreaterThan(20);

    const back = await fly(page, 3);
    expect(back).toMatchObject({ phase: 'motorsOff', x: 0, z: 0, y: start?.y });
  });

  test('it can land anywhere, on whatever height the land has there', async ({ page }) => {
    await openHills(page);
    const start = await state(page);
    await page.evaluate(() => window.__sim?.reset({ height: 40 }));
    await fly(page, 12, { roll: 1, mode: 'S' });
    await fly(page, 5);

    await fly(page, 0.1, { buttons: { takeoffLand: true } });
    let now = await state(page);
    // In short steps: the message about the landing is only shown for a few seconds.
    for (let t = 0; t < 90 && now?.phase !== 'motorsOff'; t += 2) {
      now = await fly(page, 2);
    }

    expect(now).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(now?.x).toBeGreaterThan(100);
    expect(now?.y).toBe(now?.groundY);
    expect(Math.abs((now?.y ?? 0) - (start?.y ?? 0))).toBeGreaterThan(0.5); // not the pad's height
    await expect(toasts(page).last()).toHaveText('Landed · motors off');
  });

  test('another seed gives other hills, the same seed the same', async ({ page }) => {
    await openHills(page, '&seed=7');
    const seven = (await state(page))?.y;
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    const sevenAway = (await fly(page, 10, { pitch: 1, mode: 'S' }))?.groundY;

    await openHills(page, '&seed=8');
    expect((await state(page))?.y).not.toBeCloseTo(seven ?? 0, 0);

    await openHills(page, '&seed=7');
    expect((await state(page))?.y).toBe(seven);
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    expect((await fly(page, 10, { pitch: 1, mode: 'S' }))?.groundY).toBe(sevenAway);
  });
});

test.describe('pictures of the hills', () => {
  // Compared with reference pictures stored next to this file; see CLAUDE.md, "Picture tests".
  // A picture of the hills takes seconds to draw without a graphics card, and two that
  // agree are needed, so the comparison is given more time than usual.
  const patient = { timeout: 40_000 };

  test('from the landing pad', async ({ page }) => {
    await openHills(page);
    await hideOverlays(page);

    await expect(page).toHaveScreenshot('hills-from-the-pad.png', patient);
  });

  test('from the air, with the drone camera', async ({ page }) => {
    await openHills(page, '&camera=fpv');
    await page.evaluate(() => window.__sim?.reset({ height: 120 }));
    await fly(page, 0.25, { gimbal: -1 });
    await fly(page, 1.7, { yaw: 1 });
    await fly(page, 1);
    await settled(page);
    await hideOverlays(page);

    await expect(page).toHaveScreenshot('hills-from-the-air.png', patient);
  });
});
