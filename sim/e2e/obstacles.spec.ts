import { expect, type Locator, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 20_000,
  });
}

interface Controls {
  roll?: number;
  pitch?: number;
  yaw?: number;
  throttle?: number;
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

/** Puts the aircraft into a hover `height` above whatever is at a spot, facing north. */
const hoverAt = (page: Page, x: number, z: number, height: number) =>
  page.evaluate(
    (spot) => {
      window.__sim?.reset(spot);
      return window.__sim?.getState();
    },
    { x, z, height },
  );

const sensors = (page: Page) => page.evaluate(() => window.__sim?.getAvoidance());
const hud = (page: Page, name: string): Locator => page.locator(`#hud [data-hud="${name}"]`);
const toasts = (page: Page): Locator => page.locator('#hud .hud-toast');
const label = (page: Page): Locator => page.locator('#avoid-label');

/**
 * The cube of the test field stands 14 m east and 26 m north of the start and is 4 m
 * wide, deep and high. The aircraft touches its south face at z = -23.75.
 */
const CUBE = { x: 14, south: -23.75, north: -28.25 };

test.describe('obstacle sensing (simulated time)', () => {
  test('brakes in front of the cube, shows how near it is, and lets the aircraft back away', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    await expect(label(page)).toHaveText('Obstacles: Brake · O to change');
    await hoverAt(page, CUBE.x, 30, 2);
    await expect(hud(page, 'obstacle-front')).toBeHidden();

    // Full stick at it: after six seconds it has seen the cube and is braking.
    const braking = await fly(page, 6, { pitch: 1 });
    expect(braking?.phase).toBe('flying');
    await expect(toasts(page)).toHaveText(['Obstacle ahead · braking']);
    // And on, for long enough to get there twice over.
    const stopped = await fly(page, 8, { pitch: 1 });
    expect(stopped?.phase).toBe('flying');
    expect(stopped?.z).toBeGreaterThan(CUBE.south + 1);
    expect(stopped?.z).toBeLessThan(CUBE.south + 3.5);
    expect(Math.hypot(stopped?.vx ?? 9, stopped?.vz ?? 9)).toBeLessThan(0.1);

    const seen = await sensors(page);
    expect(seen).toMatchObject({ mode: 'brake', sensing: true, avoiding: 'front', beeps: 'close' });
    expect(seen?.front).toBeCloseTo((stopped?.z ?? 0) - CUBE.south, 1);
    expect(seen?.back).toBeNull();
    expect(seen?.down).toBeCloseTo(2, 1);

    await expect(hud(page, 'obstacle-front')).toBeVisible();
    await expect(hud(page, 'obstacle-front')).toHaveText(/^Ahead [12]\.\d m$/);
    await expect(hud(page, 'obstacle-front')).toHaveAttribute('data-level', 'close');
    await expect(hud(page, 'obstacle-back')).toBeHidden();
    await expect(hud(page, 'obstacle-up')).toBeHidden();

    // Backwards it is free to go, and the bar goes with the distance.
    const away = await fly(page, 4, { pitch: -1 });
    expect(away?.z).toBeGreaterThan(CUBE.south + 12);
    await expect(hud(page, 'obstacle-front')).toBeHidden();
    expect((await sensors(page))?.beeps).toBe('none');
  });

  test('the sensors at the back and on top hold it too', async ({ page }) => {
    await open(page, '?paused=1');
    // North of the cube, facing north: the cube is behind.
    await hoverAt(page, CUBE.x, -45, 2);
    await fly(page, 3, { pitch: -1 });
    await expect(toasts(page)).toHaveText(['Obstacle behind · braking']);
    const backed = await fly(page, 7, { pitch: -1 });
    expect(backed?.phase).toBe('flying');
    expect(backed?.z).toBeLessThan(CUBE.north - 1);
    expect(backed?.z).toBeGreaterThan(CUBE.north - 3.5);
    await expect(hud(page, 'obstacle-back')).toHaveText(/^Behind [12]\.\d m$/);

    // In under the beam of the arch from the south. The beam is 4 m up and lies over
    // z = 17 to 23; slowly, until the aircraft is under the middle of it.
    await hoverAt(page, 21.5, 27, 1.5);
    let under = await fly(page, 0.5, { pitch: 0.4, mode: 'C' });
    for (let i = 0; i < 20 && (under?.z ?? 0) > 21; i++) {
      under = await fly(page, 0.5, { pitch: 0.4, mode: 'C' });
    }
    under = await fly(page, 4);
    expect(under?.z).toBeGreaterThan(18);
    expect(under?.z).toBeLessThan(22);
    expect((await sensors(page))?.up).toBeCloseTo(4 - 0.15 - 1.5, 1);
    const risen = await fly(page, 8, { throttle: 1 });
    expect(risen?.phase).toBe('flying');
    expect(risen?.y).toBeLessThan(4 - 0.3);
    expect(risen?.y).toBeGreaterThan(2.5);
    expect(Math.abs(risen?.vy ?? 9)).toBeLessThan(0.05);
    await expect(hud(page, 'obstacle-up')).toHaveText(/^Above [01]\.\d m$/);
    await expect(hud(page, 'obstacle-up')).toHaveAttribute('data-level', 'close');
    expect((await sensors(page))?.avoiding).toBe('up');
  });

  test('in Sport mode the sensors are off, and the aircraft flies into the cube', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    await hoverAt(page, CUBE.x, 30, 2);
    const hit = await fly(page, 6, { pitch: 1, mode: 'S' });
    expect(hit?.phase).toBe('crashed');
    await expect(label(page)).toHaveText('Obstacles: off in Sport mode · O to change');
    expect(await sensors(page)).toMatchObject({ sensing: false, front: null });
  });

  test('switched off, nothing stops it', async ({ page }) => {
    await open(page, '?paused=1&avoid=off');
    await expect(label(page)).toHaveText('Obstacles: Off · O to change');
    await hoverAt(page, CUBE.x, 30, 2);
    const hit = await fly(page, 8, { pitch: 1 });
    expect(hit?.phase).toBe('crashed');
    await expect(hud(page, 'obstacle-front')).toBeHidden();
  });

  test('set to bypass, it flies round the cube and on', async ({ page }) => {
    await open(page, '?paused=1&avoid=bypass');
    await expect(label(page)).toHaveText('Obstacles: Bypass · O to change');
    await hoverAt(page, CUBE.x, 30, 2);

    // Up to the cube and half way round it.
    const beside = await fly(page, 7.5, { pitch: 1 });
    expect(beside?.phase).toBe('flying');
    expect(Math.abs((beside?.x ?? CUBE.x) - CUBE.x)).toBeGreaterThan(2);
    await expect(toasts(page).last()).toHaveText('Obstacle ahead · going round');

    const past = await fly(page, 6, { pitch: 1 });
    expect(past?.phase).toBe('flying');
    expect(past?.z).toBeLessThan(CUBE.north - 20);
    // The nose is where the pilot left it, and so is the height.
    expect(past?.headingDeg).toBeCloseTo(0, 1);
    expect(past?.y).toBeCloseTo(2, 0);
  });
});

test.describe('obstacle sensing (real time)', () => {
  test.setTimeout(120_000);

  test('the O key changes what the sensors do, and the choice is kept', async ({ page }) => {
    await open(page);
    await expect(label(page)).toHaveText('Obstacles: Brake · O to change');

    await page.keyboard.press('KeyO');
    await expect(label(page)).toHaveText('Obstacles: Bypass · O to change');
    await expect(toasts(page).last()).toHaveText(/^Obstacle sensing: bypass/);
    expect((await sensors(page))?.mode).toBe('bypass');

    await page.keyboard.press('KeyO');
    await expect(label(page)).toHaveText('Obstacles: Off · O to change');
    await expect(toasts(page).last()).toHaveText(/^Obstacle sensing off/);

    // Kept for the next visit; the address has the last word.
    await open(page);
    await expect(label(page)).toHaveText('Obstacles: Off · O to change');
    await open(page, '?avoid=brake');
    await expect(label(page)).toHaveText('Obstacles: Brake · O to change');

    // A click on the label does the same as the key.
    await open(page);
    await label(page).click();
    await expect(label(page)).toHaveText('Obstacles: Brake · O to change');
  });

  test('beeps while the sensors hold the aircraft back', async ({ page }) => {
    await open(page);
    // Shift does nothing else in the simulator: it only starts the sound.
    await page.keyboard.press('ShiftLeft');
    await expect
      .poll(async () => (await page.evaluate(() => window.__sim?.getAudio()))?.state)
      .toBe('running');
    await hoverAt(page, CUBE.x, CUBE.south + 6, 2);
    await page.evaluate(() => window.__sim?.setControls({ pitch: 1 }));
    await expect
      .poll(async () => (await page.evaluate(() => window.__sim?.getAudio()))?.tonesPlayed, {
        timeout: 60_000,
      })
      .toContain('obstacle-close');
    const state = await page.evaluate(() => window.__sim?.getState());
    expect(state?.phase).toBe('flying');
  });
});
