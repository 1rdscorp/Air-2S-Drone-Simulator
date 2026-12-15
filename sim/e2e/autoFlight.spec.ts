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
  gimbal?: number;
  mode?: 'C' | 'N' | 'S';
  buttons?: { pause?: boolean };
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

/**
 * A hover 12 m up over open ground 200 m south of the start, where nothing stands, with
 * the camera tilted well down. Returns how far ahead the camera looks at the ground.
 */
async function hoverOverOpenGround(page: Page): Promise<number> {
  await page.evaluate((height) => window.__sim?.reset({ height, x: 0, z: 200 }), HEIGHT);
  await fly(page, 0.9, { gimbal: -1 });
  const state = await fly(page, 0.6);
  const tilt = state?.gimbalTilt ?? 0;
  expect(tilt).toBeLessThan(-0.5);
  expect(tilt).toBeGreaterThan(-1.3);
  return HEIGHT / Math.tan(-tilt);
}

const HEIGHT = 12;

const auto = (page: Page) => page.evaluate(() => window.__sim?.getAuto());
const start = (page: Page, kind: 'pullAway' | 'rocket' | 'circle' | 'helix' | 'orbit' | 'cruise') =>
  page.evaluate((asked) => {
    window.__sim?.startAuto(asked);
    window.__sim?.step(1);
    return window.__sim?.getAuto();
  }, kind);
const hud = (page: Page, name: string): Locator => page.locator(`#hud [data-hud="${name}"]`);
const toasts = (page: Page): Locator => page.locator('#hud .hud-toast');
const label = (page: Page): Locator => page.locator('#auto-label');
const status = (page: Page): Locator => page.locator('#flight-status');
const mark = (page: Page): Locator => page.locator('#subject-mark');

const KEYS = 'Auto: 4 pull away · 5 rocket · 6 circle · 7 helix · 8 orbit · 9 cruise';

test.describe('automatic flights (simulated time)', () => {
  test.setTimeout(180_000);

  test('key 6 flies a circle round what the camera looks at, and the display follows it', async ({
    page,
  }) => {
    await open(page, '?paused=1&camera=fpv');
    await expect(label(page)).toHaveText(KEYS);
    await expect(hud(page, 'auto')).toBeHidden();
    await expect(mark(page)).toBeHidden();

    // On the ground there is nothing to fly.
    await page.keyboard.press('Digit6');
    await fly(page, 0.1);
    await expect(toasts(page)).toHaveText(['Circle not started · take off first']);
    expect((await auto(page))?.refusal).toBe('notFlying');

    const ahead = await hoverOverOpenGround(page);
    await page.keyboard.press('Digit6');
    await fly(page, 0.1);
    const begun = await auto(page);
    expect(begun?.mode).toBe('circle');
    expect(begun?.subject?.x).toBeCloseTo(0, 1);
    expect(begun?.subject?.y).toBeCloseTo(0, 1);
    expect(begun?.subject?.z).toBeCloseTo(200 - ahead, 0);
    expect(begun?.radius).toBeCloseTo(ahead, 0);
    await expect(hud(page, 'auto')).toHaveText(/^CIRCLE \d+%$/);
    await expect(label(page)).toHaveText('Auto: circle · Space to stop');
    await expect(status(page)).toHaveText(/^Circle · \d+ % · press Space to stop$/);
    await expect(toasts(page)).toHaveText(['Circle · once round the subject · Space stops']);

    // The ring lies on the subject: in the middle of the drone camera's picture.
    await expect(mark(page)).toBeVisible();
    expect(begun?.mark?.x).toBeCloseTo(0.5, 1);
    expect(begun?.mark?.y).toBeCloseTo(0.5, 1);
    const box = await mark(page).boundingBox();
    const view = page.viewportSize();
    expect((box?.x ?? 0) + (box?.width ?? 0) / 2).toBeCloseTo((view?.width ?? 0) / 2, -1.4);
    expect((box?.y ?? 0) + (box?.height ?? 0) / 2).toBeCloseTo((view?.height ?? 0) / 2, -1.4);

    // The sticks do not steer it: after eight seconds of full stick it is on its circle,
    // at its height, with the subject still in the middle.
    const part = await fly(page, 8, { pitch: 1, roll: -1, throttle: 1 });
    const going = await auto(page);
    expect(going?.mode).toBe('circle');
    expect(going?.distance).toBeCloseTo(ahead, 0);
    expect(part?.y).toBeCloseTo(HEIGHT, 0);
    expect(going?.turnedDeg).toBeGreaterThan(60);
    expect(going?.mark?.x).toBeCloseTo(0.5, 1);
    expect(going?.mark?.y).toBeCloseTo(0.5, 1);

    // The clean view takes the ring away with everything else.
    await page.keyboard.press('KeyU');
    await expect(mark(page)).toBeHidden();
    await page.keyboard.press('KeyU');
    await expect(mark(page)).toBeVisible();

    // Once round, and it is back where it began and hovers.
    const done = await fly(page, 45);
    const ended = await auto(page);
    expect(ended?.mode).toBe('none');
    expect(ended?.end).toBe('done');
    expect(ended?.turnedDeg).toBeGreaterThan(359);
    expect(done?.phase).toBe('flying');
    expect(Math.hypot(done?.x ?? 9, (done?.z ?? 9) - 200)).toBeLessThan(0.5);
    expect(done?.y).toBeCloseTo(HEIGHT, 0);
    await expect(hud(page, 'auto')).toBeHidden();
    await expect(mark(page)).toBeHidden();
    await expect(label(page)).toHaveText(KEYS);
    await expect(status(page)).toHaveText('Flying · Normal mode · press T to land');
  });

  test('pull away, rocket and helix fly their moves and come back', async ({ page }) => {
    await open(page, '?paused=1&camera=fpv');
    const ahead = await hoverOverOpenGround(page);
    const tilt = (await fly(page, 0))?.gimbalTilt ?? 0;

    // Pull away: back and up, the camera on the subject.
    expect((await start(page, 'pullAway'))?.mode).toBe('pullAway');
    const out = await fly(page, 10);
    const far = await auto(page);
    expect(far?.distance).toBeGreaterThan(ahead + 25);
    expect(out?.y).toBeGreaterThan(HEIGHT + 12);
    expect(far?.mark?.x).toBeCloseTo(0.5, 1);
    expect(far?.mark?.y).toBeCloseTo(0.5, 1);
    await expect(hud(page, 'auto')).toHaveText(/^PULL AWAY (\d+%|· BACK)$/);
    const back = await fly(page, 25);
    expect((await auto(page))?.end).toBe('done');
    expect(Math.hypot(back?.x ?? 9, (back?.z ?? 9) - 200)).toBeLessThan(0.5);
    expect(back?.y).toBeCloseTo(HEIGHT, 0);

    // Rocket, by its key: straight up, the camera straight down.
    await page.keyboard.press('Digit5');
    const up = await fly(page, 9);
    expect((await auto(page))?.mode).toBe('rocket');
    expect(up?.y).toBeGreaterThan(HEIGHT + 20);
    expect(Math.hypot(up?.x ?? 9, (up?.z ?? 9) - 200)).toBeLessThan(0.5);
    expect(up?.gimbalTilt).toBeCloseTo(-Math.PI / 2, 1);
    await expect(status(page)).toHaveText(/^Rocket · \d+ % · press Space to stop$/);
    const down = await fly(page, 30);
    expect((await auto(page))?.end).toBe('done');
    expect(down?.y).toBeCloseTo(HEIGHT, 0);
    // The camera is where the pilot had it.
    expect(down?.gimbalTilt).toBeCloseTo(tilt, 1);

    // Helix: round, out and up.
    expect((await start(page, 'helix'))?.mode).toBe('helix');
    const spiral = await fly(page, 20);
    const widening = await auto(page);
    expect(widening?.mode).toBe('helix');
    expect(widening?.distance).toBeGreaterThan(ahead + 3);
    expect(spiral?.y).toBeGreaterThan(HEIGHT + 3);
    const home = await fly(page, 60);
    const ended = await auto(page);
    expect(ended?.end).toBe('done');
    expect(ended?.turnedDeg).toBeGreaterThan(359);
    expect(Math.hypot(home?.x ?? 9, (home?.z ?? 9) - 200)).toBeLessThan(0.5);
    expect(home?.y).toBeCloseTo(HEIGHT, 0);
    expect(home?.phase).toBe('flying');
  });

  test('key 8 orbits until flight pause, and the sticks change the orbit', async ({ page }) => {
    await open(page, '?paused=1&camera=fpv');
    const ahead = await hoverOverOpenGround(page);
    await page.keyboard.press('Digit8');
    await fly(page, 6);
    const begun = await auto(page);
    expect(begun?.mode).toBe('orbit');
    expect(begun?.speed).toBe(4);
    expect(begun?.distance).toBeCloseTo(ahead, 0);
    await expect(hud(page, 'auto')).toHaveText('ORBIT');
    await expect(status(page)).toHaveText(
      'Orbit · roll: speed · pitch: distance · throttle: height · press Space to stop',
    );
    await expect(mark(page)).toBeVisible();

    // Roll left turns it round, pitch back takes it further out, throttle up higher.
    await fly(page, 5, { roll: -1, pitch: -1, throttle: 1 });
    const state = await fly(page, 6);
    const changed = await auto(page);
    expect(changed?.speed).toBeCloseTo(4 - 10, 1);
    expect(changed?.radius).toBeCloseTo(ahead + 15, 0);
    expect(changed?.distance).toBeCloseTo(ahead + 15, 0);
    expect(state?.y).toBeCloseTo(HEIGHT + 15, 0);
    const turned = changed?.turnedDeg ?? 0;
    await fly(page, 3);
    expect((await auto(page))?.turnedDeg).toBeLessThan(turned);

    const stopped = await fly(page, 0.1, { buttons: { pause: true } });
    expect(stopped?.phase).toBe('flying');
    const ended = await auto(page);
    expect(ended?.mode).toBe('none');
    expect(ended?.end).toBe('stopped');
    await expect(toasts(page)).toContainText(['Orbit stopped · hovering']);
    await expect(hud(page, 'auto')).toBeHidden();
    const rest = await fly(page, 4);
    expect(Math.hypot(rest?.vx ?? 9, rest?.vz ?? 9)).toBeLessThan(0.2);
  });

  test('key 9 holds the sticks: cruise control', async ({ page }) => {
    await open(page, '?paused=1');
    await hoverOverOpenGround(page);

    // With the sticks centred there is nothing to hold.
    await page.keyboard.press('Digit9');
    await fly(page, 0.1);
    await expect(toasts(page)).toHaveText([
      'Cruise control not started · hold the sticks where you want them, then press 9',
    ]);

    await fly(page, 2, { pitch: 0.5 });
    await page.keyboard.press('Digit9');
    await fly(page, 0.1, { pitch: 0.5 });
    expect((await auto(page))?.mode).toBe('cruise');
    await expect(hud(page, 'auto')).toHaveText('CRUISE');
    await expect(label(page)).toHaveText('Auto: cruise control · Space to stop');
    await expect(mark(page)).toBeHidden();

    // Hands off: it flies on at half speed.
    const on = await fly(page, 6);
    expect(Math.hypot(on?.vx ?? 0, on?.vz ?? 0)).toBeCloseTo(7.5, 0);
    expect(on?.vz).toBeLessThan(-7);
    await expect(status(page)).toHaveText(
      'Cruise control · the sticks add to what is held · press Space to stop',
    );
    // The pilot can still steer: stick back by as much stops it for as long as it is held.
    const held = await fly(page, 5, { pitch: -0.5 });
    expect(Math.hypot(held?.vx ?? 9, held?.vz ?? 9)).toBeLessThan(0.4);

    // The key again, sticks centred, switches it off.
    await fly(page, 3);
    await page.keyboard.press('Digit9');
    await fly(page, 0.1);
    const ended = await auto(page);
    expect(ended?.mode).toBe('none');
    expect(ended?.end).toBe('stopped');
    await expect(toasts(page)).toContainText(['Cruise control stopped · hovering']);
    const rest = await fly(page, 5);
    expect(Math.hypot(rest?.vx ?? 9, rest?.vz ?? 9)).toBeLessThan(0.2);
  });
});
