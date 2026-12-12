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

/**
 * Opens the app paused and flies the aircraft 30 m up and about 200 m north of where it
 * started, which is its home point. The line north of the start is clear on the test field.
 */
async function openAwayFromHome(page: Page, query = ''): Promise<void> {
  await open(page, `?paused=1${query}`);
  await page.evaluate(() => window.__sim?.reset({ height: 30 }));
  await fly(page, 11, { pitch: 1, mode: 'S' });
  const there = await fly(page, 5);
  expect(there?.z).toBeLessThan(-180);
  expect(Math.hypot(there?.vx ?? 9, there?.vz ?? 9)).toBeLessThan(0.1);
}

const hud = (page: Page, name: string): Locator => page.locator(`#hud [data-hud="${name}"]`);
const toasts = (page: Page): Locator => page.locator('#hud .hud-toast');
const status = (page: Page): Locator => page.locator('#flight-status');
const batteryLevel = (page: Page): Locator => page.locator('#hud .hud-battery');

/** Distance over the ground from the home point, which is the start of the test field. */
const fromHome = (state: { x: number; z: number } | undefined): number =>
  Math.hypot(state?.x ?? 999, state?.z ?? 999);

test.describe('return to home (simulated time)', () => {
  test('the button brings the aircraft back and lands it where it started', async ({ page }) => {
    await openAwayFromHome(page);
    await expect(hud(page, 'rth')).toBeHidden();

    const started = await press(page, 'rth');
    expect(started?.phase).toBe('returning');
    await expect(hud(page, 'rth')).toBeVisible();
    await expect(toasts(page)).toHaveText(['Returning to home']);
    await expect(status(page)).toHaveText(/^Returning to home · \d+ m to go · press H to cancel$/);

    // First up to the return height, 100 m above home, without setting off.
    const climbed = await fly(page, 16);
    expect(climbed?.y).toBeGreaterThan(95);
    expect(fromHome(climbed)).toBeGreaterThan(150);

    // Then the way back and the landing: about a minute.
    const home = await fly(page, 70);
    expect(home).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(fromHome(home)).toBeLessThan(0.5);
    await expect(hud(page, 'rth')).toBeHidden();
    await expect(hud(page, 'distance')).toHaveText('0');
    await expect(status(page)).toHaveText('Motors off · press T to take off');
  });

  test('returns at the height asked for in the address, and can be stopped', async ({ page }) => {
    await openAwayFromHome(page, '&rthalt=45');
    await press(page, 'rth');
    const onTheWay = await fly(page, 12);
    expect(onTheWay?.phase).toBe('returning');
    expect(onTheWay?.y).toBeGreaterThan(44);
    expect(onTheWay?.y).toBeLessThan(46);

    const stopped = await press(page, 'pause');
    expect(stopped?.phase).toBe('flying');
    await expect(toasts(page)).toHaveText(['Return to home cancelled · hovering']);
    await expect(hud(page, 'rth')).toBeHidden();

    // It hovers where it was stopped, far from home.
    const later = await fly(page, 8);
    expect(Math.hypot(later?.vx ?? 9, later?.vz ?? 9)).toBeLessThan(0.1);
    expect(fromHome(later)).toBeGreaterThan(50);
    await expect(status(page)).toHaveText('Flying · Normal mode · press T to land');
  });

  test('the H key starts the return', async ({ page }) => {
    await openAwayFromHome(page);
    // The keyboard flies again; the key is held while the simulation steps.
    await page.evaluate(() => window.__sim?.setControls(null));
    await page.keyboard.down('KeyH');
    await page.evaluate(() => window.__sim?.step(6));
    await page.keyboard.up('KeyH');
    await page.evaluate(() => window.__sim?.step(6));

    expect(await page.evaluate(() => window.__sim?.getState().phase)).toBe('returning');
    await expect(hud(page, 'rth')).toBeVisible();
  });
});

test.describe('battery (simulated time)', () => {
  test('starts full, or with the charge asked for, and runs down in flight', async ({ page }) => {
    await open(page, '?paused=1&battery=50&drain=10');
    await expect(hud(page, 'battery')).toHaveText('50%');
    await expect(batteryLevel(page)).toHaveAttribute('data-level', 'ok');

    // Motors off: nothing is used.
    await fly(page, 30);
    await expect(hud(page, 'battery')).toHaveText('50%');

    // 18 s of hovering takes 1 % of a real battery, and ten times that here.
    await page.evaluate(() => window.__sim?.reset({ height: 20 }));
    const after = await fly(page, 18);
    expect(after?.battery).toBeCloseTo(40, 1);
    await expect(hud(page, 'battery')).toHaveText('40%');
  });

  test('low battery: a warning, a countdown, the return by itself, the landing', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openAwayFromHome(page, '&drain=4');
    await page.evaluate(() => window.__sim?.setBattery(36));

    // Hovering 200 m out: before long the charge is only just enough for the way home.
    const asked = await fly(page, 12);
    expect(asked?.phase).toBe('flying');
    expect(asked?.batteryReturnCountdown).toBeGreaterThan(0);
    await expect(status(page)).toHaveText(
      /^Low battery · returning to home in \d+ s · press Space to stay out$/,
    );
    await expect(toasts(page)).toContainText([
      'Battery only just enough for the way home · returning in 10 s',
    ]);

    const going = await fly(page, 10);
    expect(going).toMatchObject({ phase: 'returning', returnByBattery: true });
    await expect(hud(page, 'rth')).toBeVisible();
    await expect(toasts(page)).toContainText(['Low battery · returning to home']);

    const home = await fly(page, 90);
    expect(home).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(fromHome(home)).toBeLessThan(0.5);
    // It got there on what it had kept in hand.
    expect(home?.battery).toBeGreaterThan(10);
    expect(home?.battery).toBeLessThan(20);
    await expect(batteryLevel(page)).toHaveAttribute('data-level', 'low');
  });

  test('the pilot can stay out; at 10 % the aircraft lands and cannot be stopped', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openAwayFromHome(page, '&drain=4');
    await page.evaluate(() => window.__sim?.setBattery(36));
    await fly(page, 12);

    const stayed = await press(page, 'pause');
    expect(stayed).toMatchObject({ phase: 'flying', batteryReturnDeclined: true });
    expect(stayed?.batteryReturnCountdown).toBe(0);
    await expect(toasts(page)).toContainText([
      'Staying out · the aircraft will not ask again in this flight',
    ]);

    // Nothing more is asked. Just above 10 % it is still hovering out there ...
    await page.evaluate(() => window.__sim?.setBattery(10.5));
    await expect(batteryLevel(page)).toHaveAttribute('data-level', 'low');
    // ... and at 10 % it lands where it is.
    const landing = await fly(page, 4);
    expect(landing).toMatchObject({ phase: 'landing', landingForced: true });
    await expect(batteryLevel(page)).toHaveAttribute('data-level', 'critical');
    await expect(toasts(page)).toContainText(['Battery critically low · landing now']);
    await expect(status(page)).toHaveText(
      'Battery critically low · landing · it can be steered, not stopped',
    );
    expect((await press(page, 'takeoffLand'))?.phase).toBe('landing');
    expect((await press(page, 'pause'))?.phase).toBe('landing');

    const down = await fly(page, 25);
    expect(down).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(fromHome(down)).toBeGreaterThan(150);

    // On the ground with that battery, the motors stay off ...
    await expect(status(page)).toHaveText('Battery too low to fly · Backspace fits a full one');
    expect((await press(page, 'takeoffLand'))?.phase).toBe('motorsOff');
    await expect(toasts(page)).toContainText(['Battery too low to take off']);

    // ... until a new flight is started with a full one.
    await page.keyboard.press('Backspace');
    const fresh = await page.evaluate(() => window.__sim?.getState());
    expect(fresh).toMatchObject({ phase: 'motorsOff', battery: 100, x: 0, z: 0 });
    await page.evaluate(() => window.__sim?.step(0));
    await expect(hud(page, 'battery')).toHaveText('100%');
    await expect(status(page)).toHaveText('Motors off · press T to take off');
  });
});
