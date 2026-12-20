import { expect, type Page, test } from '@playwright/test';

// The ocean: open sea with islands, a lighthouse, a ship at anchor and buoys. Without a
// graphics card a picture of it takes up to a second to draw, so these tests put the
// aircraft where they need it, step the simulation in long steps, and are given plenty of
// time.
test.describe.configure({ timeout: 360_000 });

const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());

/** Waits until nothing more is on its way, then draws once more so the picture has it all. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(async () => (await world(page))?.stats.settled, { timeout: 240_000 })
    .toBe(true);
  await page.evaluate(() => window.__sim?.step(0));
}

async function openOcean(page: Page, query = ''): Promise<void> {
  await page.goto(`/?env=ocean&paused=1${query}`);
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

/** Puts the aircraft into a hover `height` above the land or the sea at a spot. */
const hoverAt = (page: Page, x: number, z: number, height: number) =>
  page.evaluate((spot) => window.__sim?.reset(spot), { x, z, height });

/** Where things are in this ocean: the ship's landing place, the lighthouse, the first buoy. */
async function chart(page: Page) {
  const stats = (await world(page))?.stats ?? {};
  const number = (name: string): number => Number(stats[name]);
  return {
    ship: { x: number('shipX'), z: number('shipZ') },
    lighthouse: {
      x: number('lighthouseX'),
      z: number('lighthouseZ'),
      ground: number('lighthouseGround'),
    },
    buoy: { x: number('buoyX'), z: number('buoyZ') },
  };
}

/** A step of `metres` along the way the aircraft faces at the start. */
async function ahead(page: Page, metres: number): Promise<{ x: number; z: number }> {
  const heading = (await state(page))?.heading ?? 0;
  return { x: Math.sin(heading) * metres, z: -Math.cos(heading) * metres };
}

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

const PICTURE = { maxDiffPixels: 100, threshold: 0.05, timeout: 60_000 } as const;

test.describe('ocean', () => {
  test('starts on the home island, looking out to sea at the ship, the buoys and the lighthouse', async ({
    page,
  }) => {
    await openOcean(page);
    const sea = await world(page);
    const now = await state(page);
    const { ship, lighthouse, buoy } = await chart(page);
    const forward = await ahead(page, 1);

    expect(sea).toMatchObject({ id: 'ocean', status: 'ready' });
    await expect(page.locator('#world-label')).toHaveText('Ocean · E to change');
    expect(now).toMatchObject({ phase: 'motorsOff', x: 0, z: 0, onGround: true });
    expect(now?.y).toBeGreaterThan(5); // on the island, above the sea
    expect(now?.y).toBe(now?.groundY);
    // All three lie ahead of the aircraft.
    for (const mark of [ship, lighthouse, buoy]) {
      expect(mark.x * forward.x + mark.z * forward.z).toBeGreaterThan(60);
    }
    expect(sea?.stats.trees).toBeGreaterThan(100);

    await hideOverlays(page);
    await expect(page).toHaveScreenshot('ocean-from-the-start.png', PICTURE);
  });

  test('the swell the aircraft meets is the swell the graphics card draws', async ({ page }) => {
    await openOcean(page);
    const { ship } = await chart(page);
    const spots = [
      [60, 0],
      [61, 0],
      [-80, 45.5],
      [140.3, -230.9],
      [-400, 380],
      [2500, -1800],
    ].map(([dx = 0, dz = 0]) => ({ x: ship.x + dx, z: ship.z + dz }));
    const measure = () => page.evaluate((points) => window.__sim?.getWater(points), spots);

    await page.evaluate(() => window.__sim?.step(300));
    const first = (await measure()) ?? [];
    await page.evaluate(() => window.__sim?.step(457));
    const second = (await measure()) ?? [];

    expect(first).toHaveLength(spots.length);
    for (const sample of [...first, ...second]) {
      // Within a tenth of a millimetre, on a swell a metre high.
      expect(Math.abs((sample.drawn ?? NaN) - (sample.level ?? NaN))).toBeLessThan(0.0001);
      expect(Math.abs(sample.level ?? NaN)).toBeLessThan(1.06);
    }
    const levels = [...first, ...second].map((sample) => sample.level ?? 0);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.3);
  });

  test('the ship can be landed on, and her deck carries the aircraft up and down', async ({
    page,
  }) => {
    await openOcean(page);
    const { ship } = await chart(page);
    await hoverAt(page, ship.x, ship.z, 9);
    expect((await state(page))?.y).toBeGreaterThan(7); // above the sea, not above its bed

    // Down onto the hatch cover with the landing mark. A descent by hand is slowed near a
    // surface, and the stick held down after touching it stops the motors.
    const landed = await fly(page, 12, { throttle: -1 });
    expect(landed).toMatchObject({ phase: 'motorsOff', onGround: true, inWater: false });
    expect(landed?.y).toBeGreaterThan(2.2);
    expect(landed?.y).toBeLessThan(4.2);
    expect(Math.hypot((landed?.x ?? 0) - ship.x, (landed?.z ?? 0) - ship.z)).toBeLessThan(0.5);

    // Standing there, it rises and falls with her.
    const heights: number[] = [];
    for (let i = 0; i < 5; i++) {
      const now = await fly(page, 1.5);
      expect(now?.onGround).toBe(true);
      expect(now?.y).toBe(now?.groundY);
      heights.push(now?.y ?? 0);
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.03);

    await settled(page);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('ocean-on-the-ship.png', PICTURE);
  });

  test('the lighthouse stands on its rock and is solid', async ({ page }) => {
    await openOcean(page, '&camera=fpv');
    const { lighthouse } = await chart(page);
    // Straight above the lantern, what is below is the tip of its roof.
    await hoverAt(page, lighthouse.x, lighthouse.z, 5);
    const above = await fly(page, 0.1);
    expect(above?.groundY).toBeGreaterThan(lighthouse.ground + 25);
    expect(above?.y).toBeCloseTo((above?.groundY ?? 0) + 5, 0);

    // A look at it from the side the aircraft faces it from.
    const back = await ahead(page, -85);
    await hoverAt(page, lighthouse.x + back.x, lighthouse.z + back.z, 24);
    await fly(page, 0.5);
    await settled(page);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('ocean-lighthouse.png', PICTURE);
  });

  test('from high up: islands in a sea with white horses, fading into haze', async ({ page }) => {
    await openOcean(page, '&camera=fpv');
    await page.evaluate(() => window.__sim?.reset({ height: 180 }));
    const tilted = await fly(page, 0.5, { gimbal: -1 });
    expect(tilted?.gimbalTilt).toBeLessThan(-0.3);
    expect(tilted?.gimbalTilt).toBeGreaterThan(-0.5);
    await fly(page, 0.5);

    await settled(page);
    // The frame budget, as far as it can be checked without a graphics card: what is drawn.
    // First the view by itself: at dusk, when neither sun nor moon casts a shadow, no
    // shadow map is drawn.
    const view = await page.evaluate(() => {
      window.__sim?.setTime('blue');
      return window.__sim?.getStats();
    });
    expect(view?.triangles).toBeLessThan(450_000);
    expect(view?.drawCalls).toBeLessThan(300);
    // Then the costliest picture there is: the morning again, with all four shadow maps
    // drawn for it. An ordinary picture draws the two small ones only.
    const stats = await page.evaluate(() => {
      window.__sim?.setTime(10);
      return window.__sim?.getStats();
    });
    expect(stats?.triangles).toBeGreaterThan(view?.triangles ?? 0);
    expect(stats?.triangles).toBeLessThan(2_200_000);
    expect(stats?.drawCalls).toBeLessThan(1000);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('ocean-from-high-up.png', PICTURE);
  });
});
