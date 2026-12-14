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
  connected?: boolean;
  buttons?: { takeoffLand?: boolean; pause?: boolean; rth?: boolean };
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

/** Presses a button for a moment and lets it go. */
async function press(page: Page, button: 'takeoffLand' | 'pause' | 'rth') {
  await fly(page, 0.05, { buttons: { [button]: true } });
  return fly(page, 0.05);
}

const signal = (page: Page) => page.evaluate(() => window.__sim?.getSignal());

const hud = (page: Page, name: string): Locator => page.locator(`#hud [data-hud="${name}"]`);
/** The row of a number on the display: it carries `data-limit` while the number is at its limit. */
const readout = (page: Page, name: string): Locator =>
  page.locator('#hud .hud-readout').filter({ has: page.locator(`[data-hud="${name}"]`) });
const toasts = (page: Page): Locator => page.locator('#hud .hud-toast');
const status = (page: Page): Locator => page.locator('#flight-status');
const label = (page: Page): Locator => page.locator('#limit-label');

/** Distance over the ground from the home point, which is the start of the test field. */
const fromHome = (state: { x: number; z: number } | undefined): number =>
  Math.hypot(state?.x ?? 999, state?.z ?? 999);

test.describe('height and distance limits (simulated time)', () => {
  test('the aircraft climbs to the height limit and no higher, and can still be flown', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    await expect(label(page)).toHaveText('Height limit: 120 m · Q to change');
    await page.evaluate(() => window.__sim?.reset({ height: 100 }));
    await expect(readout(page, 'height')).not.toHaveAttribute('data-limit', 'reached');

    const top = await fly(page, 8, { throttle: 1 });
    expect(top?.y).toBeGreaterThan(119);
    expect(top?.y).toBeLessThanOrEqual(120.05);
    expect(Math.abs(top?.vy ?? 9)).toBeLessThan(0.1);
    expect(await signal(page)).toMatchObject({ maxHeight: 120, heightLimited: true });
    await expect(readout(page, 'height')).toHaveAttribute('data-limit', 'reached');
    await expect(readout(page, 'height').locator('.hud-limit')).toBeVisible();
    await expect(toasts(page)).toHaveText(['Height limit reached · 120 m above home']);

    // At the limit it flies forward and comes down as ever.
    const forward = await fly(page, 4, { throttle: 1, pitch: 1 });
    expect(forward?.z).toBeLessThan(-20);
    expect(forward?.y).toBeLessThanOrEqual(120.05);
    const lower = await fly(page, 4, { throttle: -1 });
    expect(lower?.y).toBeLessThan(110);
    await expect(readout(page, 'height')).not.toHaveAttribute('data-limit', 'reached');
    await expect(readout(page, 'height').locator('.hud-limit')).toBeHidden();
  });

  test('Q raises the height limit, and the choice is kept', async ({ page }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.reset({ height: 115 }));
    await page.keyboard.press('q');
    await expect(label(page)).toHaveText('Height limit: 250 m · Q to change');
    await expect(toasts(page)).toHaveText(['Height limit: 250 m above the home point']);
    expect((await signal(page))?.maxHeight).toBe(250);

    const higher = await fly(page, 5, { throttle: 1 });
    expect(higher?.y).toBeGreaterThan(130);

    await open(page, '?paused=1');
    await expect(label(page)).toHaveText('Height limit: 250 m · Q to change');
    expect((await signal(page))?.maxHeight).toBe(250);

    // A click on the label is the same as the key; after 500 m comes 120 m again.
    await label(page).click();
    await expect(label(page)).toHaveText('Height limit: 500 m · Q to change');
    await page.keyboard.press('q');
    await expect(label(page)).toHaveText('Height limit: 120 m · Q to change');

    // The address has the last word, and is not kept.
    await open(page, '?paused=1&maxheight=40');
    await expect(label(page)).toHaveText('Height limit: 40 m · Q to change');
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    const top = await fly(page, 6, { throttle: 1 });
    expect(top?.y).toBeGreaterThan(39);
    expect(top?.y).toBeLessThanOrEqual(40.05);
    await open(page, '?paused=1');
    await expect(label(page)).toHaveText('Height limit: 120 m · Q to change');
  });

  test('with a distance limit the aircraft stops there and can come back', async ({ page }) => {
    await open(page, '?paused=1&maxdist=60');
    await page.evaluate(() => window.__sim?.reset({ height: 20 }));
    expect((await signal(page))?.maxDistance).toBe(60);

    const edge = await fly(page, 12, { pitch: 1 });
    expect(fromHome(edge)).toBeGreaterThan(58.5);
    expect(fromHome(edge)).toBeLessThanOrEqual(60.05);
    expect(Math.hypot(edge?.vx ?? 9, edge?.vz ?? 9)).toBeLessThan(0.15);
    expect((await signal(page))?.distanceLimited).toBe(true);
    await expect(readout(page, 'distance')).toHaveAttribute('data-limit', 'reached');
    await expect(toasts(page)).toHaveText(['Distance limit reached · 60 m from home']);

    // Along the limit it flies, and never beyond it.
    const along = await fly(page, 6, { pitch: 1, roll: 1 });
    expect(along?.x).toBeGreaterThan(20);
    expect(fromHome(along)).toBeLessThanOrEqual(60.6);

    const back = await fly(page, 4, { pitch: -1 });
    expect(fromHome(back)).toBeLessThan(45);
    await expect(readout(page, 'distance')).not.toHaveAttribute('data-limit', 'reached');
  });
});

test.describe('the signal of the controller (simulated time)', () => {
  test('flown out of range the aircraft warns, stops listening, and comes home by itself', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await open(page, '?paused=1&range=400');
    await page.evaluate(() => window.__sim?.reset({ height: 40 }));
    await expect(hud(page, 'signal')).toHaveAttribute('data-level', 'good');
    await expect(hud(page, 'signal')).toHaveAttribute('data-bars', '5');
    expect(await signal(page)).toMatchObject({ range: 400, level: 'good', heard: true });

    // 15 m/s north: weak from about 210 m.
    await fly(page, 18, { pitch: 1 });
    const weak = await signal(page);
    expect(weak).toMatchObject({ level: 'weak', heard: true, blocked: 0 });
    expect(weak?.bars).toBeLessThan(3);
    await expect(hud(page, 'signal')).toHaveAttribute('data-level', 'weak');
    await expect(toasts(page)).toHaveText(['Weak signal · the aircraft is far away · come back']);

    // Lost at 400 m. The stick is still held, and no longer counts: the aircraft stops.
    const gone = await fly(page, 15, { pitch: 1 });
    expect(gone?.phase).toBe('flying');
    expect(fromHome(gone)).toBeGreaterThan(400);
    expect(fromHome(gone)).toBeLessThan(440);
    expect(Math.hypot(gone?.vx ?? 9, gone?.vz ?? 9)).toBeLessThan(0.3);
    const lost = await signal(page);
    expect(lost).toMatchObject({ level: 'lost', heard: false, bars: 0, failsafe: 'return' });
    expect(lost?.failsafeIn).toBeGreaterThan(0);
    await expect(hud(page, 'signal')).toHaveAttribute('data-level', 'lost');
    await expect(hud(page, 'signal')).toHaveText(/No signal/);
    await expect(status(page)).toHaveText(/^Signal lost · hovering · returning to home in \d s$/);

    // Six seconds without a signal, and it sets off for home.
    const returning = await fly(page, 7, { pitch: 1 });
    expect(returning?.phase).toBe('returning');
    await expect(hud(page, 'rth')).toBeVisible();
    await expect(toasts(page).last()).toHaveText('No signal for 6 s · returning to home');

    // It climbs to the return height first, still out of range. On the way the signal is
    // back; the return goes on and lands at home.
    const climbing = await fly(page, 10);
    expect(climbing?.phase).toBe('returning');
    expect((await signal(page))?.heard).toBe(false);
    await fly(page, 25);
    expect(await signal(page)).toMatchObject({ heard: true, lostSeconds: 0 });
    const home = await fly(page, 60);
    expect(home).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(fromHome(home)).toBeLessThan(0.5);
  });

  test('once the signal is back, the return it began can be cancelled', async ({ page }) => {
    await open(page, '?paused=1&range=300');
    await page.evaluate(() => window.__sim?.reset({ height: 40 }));
    await fly(page, 30, { pitch: 1 });
    const returning = await fly(page, 8);
    expect(returning?.phase).toBe('returning');

    // Without a signal the button is not heard.
    const deaf = await press(page, 'rth');
    expect(deaf?.phase).toBe('returning');

    // Up to the return height and back within range.
    await fly(page, 16);
    expect((await signal(page))?.heard).toBe(true);
    const mine = await press(page, 'rth');
    expect(mine?.phase).toBe('flying');
    // The return turned the nose towards home, so right is west now.
    const flown = await fly(page, 3, { roll: 1 });
    expect(flown?.x).toBeLessThan(-10);
  });

  test('set to hover, it waits where the signal was lost; set to land, it lands there', async ({
    page,
  }) => {
    await open(page, '?paused=1&range=200&signallost=hover');
    await page.evaluate(() => window.__sim?.reset({ height: 20 }));
    await fly(page, 20, { pitch: 1 });
    const waiting = await fly(page, 9);
    expect(waiting?.phase).toBe('flying');
    expect(fromHome(waiting)).toBeGreaterThan(200);
    expect(await signal(page)).toMatchObject({ level: 'lost', failsafe: 'hover', failsafeIn: 0 });
    await expect(status(page)).toHaveText('Signal lost · hovering until it is back');
    await expect(toasts(page).last()).toHaveText('No signal for 6 s · hovering until it is back');

    await open(page, '?paused=1&range=200&signallost=land');
    await page.evaluate(() => window.__sim?.reset({ height: 20 }));
    await fly(page, 20, { pitch: 1 });
    const landing = await fly(page, 8);
    expect(landing?.phase).toBe('landing');
    await expect(status(page)).toHaveText('Signal lost · landing');
    await expect(toasts(page).last()).toHaveText('No signal for 6 s · landing');
    const down = await fly(page, 20);
    expect(down).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(fromHome(down)).toBeGreaterThan(200);
  });

  test('something solid between the pilot and the aircraft takes signal away', async ({ page }) => {
    // The long wall of the test field: 6 m high, 46 m north of the start, 22 to 38 m east.
    await open(page, '?paused=1&range=225&avoid=off');
    await page.evaluate(() => window.__sim?.reset({ height: 14 }));
    await fly(page, 5, { pitch: 1 });
    await fly(page, 3);
    await fly(page, 3.1, { roll: 1 });
    const above = await fly(page, 3);
    expect(above?.x).toBeGreaterThan(26);
    expect(above?.x).toBeLessThan(34);
    expect(above?.z).toBeLessThan(-56);
    expect(above?.z).toBeGreaterThan(-68);
    const inTheOpen = await signal(page);
    expect(inTheOpen).toMatchObject({ level: 'good', blocked: 0 });

    // Down behind the wall: the same distance, and less signal.
    const behind = await fly(page, 4, { throttle: -0.5 });
    expect(behind?.y).toBeLessThan(4);
    expect(behind?.phase).toBe('flying');
    const hidden = await signal(page);
    expect(hidden?.blocked).toBeGreaterThan(1);
    expect(hidden?.db).toBeLessThan((inTheOpen?.db ?? 0) - 1);
    expect(hidden?.level).toBe('weak');
    await expect(toasts(page)).toHaveText([
      'Weak signal · something is between you and the aircraft · climb or come back',
    ]);

    // Up again and the line is free.
    await fly(page, 6, { throttle: 0.6 });
    const free = await signal(page);
    expect(free).toMatchObject({ level: 'good', blocked: 0 });
    expect(free?.db).toBeGreaterThan((hidden?.db ?? 99) + 1);
  });

  test('over the hills a ridge between the pilot and the aircraft ends the signal', async ({
    page,
  }) => {
    // Generated land is drawn slowly without a graphics card.
    test.setTimeout(240_000);
    await page.goto('/?env=hills&paused=1');
    await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
      timeout: 60_000,
    });
    await page.evaluate(() => window.__sim?.reset({ height: 80 }));
    expect(await signal(page)).toMatchObject({ range: 12000, level: 'good', bars: 5 });

    // North at 19 m/s, 80 m above the start: within a kilometre and a half the land rises
    // into the line. In the open the signal would be far from weak there.
    let now = await signal(page);
    for (let leg = 0; leg < 16 && now?.level !== 'lost'; leg++) {
      await fly(page, 5, { pitch: 1, mode: 'S' });
      now = await signal(page);
    }
    expect(now).toMatchObject({ level: 'lost', heard: false });
    expect(now?.blocked).toBeGreaterThan(20);
    await expect(toasts(page).last()).toHaveText(
      'Signal lost · something is between you and the aircraft',
    );

    const returning = await fly(page, 8, { pitch: 1, mode: 'S' });
    expect(returning?.phase).toBe('returning');
    // Up at the return height the pilot sees the aircraft again.
    await fly(page, 15);
    expect(await signal(page)).toMatchObject({ heard: true, blocked: 0 });
  });

  test('a controller that is unplugged counts as no signal', async ({ page }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    await fly(page, 6, { pitch: 1 });
    await fly(page, 3);

    const quiet = await fly(page, 3, { connected: false, pitch: 1 });
    expect(quiet?.phase).toBe('flying');
    expect(Math.hypot(quiet?.vx ?? 9, quiet?.vz ?? 9)).toBeLessThan(0.1);
    expect(await signal(page)).toMatchObject({ level: 'good', heard: false });
    await expect(hud(page, 'signal')).toHaveAttribute('data-level', 'lost');
    await expect(status(page)).toHaveText(
      /^Controller not connected · hovering · returning to home in \d s$/,
    );

    const returning = await fly(page, 4, { connected: false });
    expect(returning?.phase).toBe('returning');
    await expect(status(page)).toHaveText(
      /^Controller not connected · returning to home · \d+ m to go$/,
    );

    // Plugged in again: the display says so, and flight pause ends the return.
    await fly(page, 1);
    await expect(hud(page, 'signal')).toHaveAttribute('data-level', 'good');
    const mine = await press(page, 'pause');
    expect(mine?.phase).toBe('flying');
  });
});
