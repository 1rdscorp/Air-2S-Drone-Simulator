import { expect, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 60_000,
  });
}

const sky = (page: Page) => page.evaluate(() => window.__sim?.getSky());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());
const panel = (page: Page) => page.locator('#time-menu');
const label = (page: Page) => page.locator('#time-label');
const preset = (page: Page, id: string) => page.locator(`#time-menu [data-preset="${id}"]`);

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

/** Waits until generated land has arrived, and draws once more. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const stats = (await page.evaluate(() => window.__sim?.getWorld()))?.stats;
        return stats?.settled === undefined || stats.settled === true;
      },
      { timeout: 240_000 },
    )
    .toBe(true);
  await page.evaluate(() => window.__sim?.step(0));
}

/**
 * How bright the middle of the picture is, 0 to 255: drawn and read back in one go, so
 * that the picture is still there.
 */
function middleBrightness(page: Page): Promise<number> {
  return page.evaluate(() => {
    window.__sim?.step(0);
    const canvas = document.querySelector<HTMLCanvasElement>('#view');
    const gl = canvas?.getContext('webgl2');
    if (!canvas || !gl) {
      return -1;
    }
    const size = 8;
    const pixels = new Uint8Array(size * size * 4);
    gl.readPixels(
      canvas.width / 2 - size / 2,
      canvas.height / 2 - size / 2,
      size,
      size,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels,
    );
    let sum = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      sum += ((pixels[index] ?? 0) + (pixels[index + 1] ?? 0) + (pixels[index + 2] ?? 0)) / 3;
    }
    return sum / (size * size);
  });
}

const MOMENTS = ['sunrise', 'noon', 'golden', 'sunset', 'blue', 'night'] as const;
const PICTURE = { maxDiffPixels: 100, threshold: 0.05, timeout: 60_000 };

test.describe('time of day', () => {
  test('starts on a summer morning, with the sun high in the south-east', async ({ page }) => {
    await open(page);

    const now = await sky(page);
    expect(now?.clock).toBe('10:00');
    expect(now?.preset).toBeNull();
    expect(now?.timeSpeed).toBe(0);
    expect(now?.sunElevationDeg).toBeGreaterThan(50);
    expect(now?.sunBearingDeg).toBeGreaterThan(100);
    expect(now?.sunBearingDeg).toBeLessThan(140);
    expect(now?.exposure).toBe(1);
    await expect(label(page)).toHaveText('10:00 · L to change');
  });

  test('the time, the date and the latitude can be given in the address', async ({ page }) => {
    await open(page, '?time=17.5&date=12-21&lat=30');

    const now = await sky(page);
    expect(now?.clock).toBe('17:30');
    expect(now?.day).toBe(355);
    expect(now?.latitudeDeg).toBe(30);
    // A winter evening: the sun has just gone down in the south-west.
    expect(now?.sunElevationDeg).toBeLessThan(0);
    expect(now?.sunElevationDeg).toBeGreaterThan(-8);
    expect(now?.sunBearingDeg).toBeGreaterThan(225);
    expect(now?.sunBearingDeg).toBeLessThan(270);
    expect(now?.sunStrength).toBe(0);
    await expect(label(page)).toHaveText('17:30 · L to change');
  });

  test('the sun rises in the east, stands in the south at noon and sets in the west', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    const at = async (moment: (typeof MOMENTS)[number]) => {
      await page.evaluate((id) => window.__sim?.setTime(id), moment);
      return sky(page);
    };

    const sunrise = await at('sunrise');
    expect(sunrise?.sunBearingDeg).toBeGreaterThan(30);
    expect(sunrise?.sunBearingDeg).toBeLessThan(120);
    expect(sunrise?.sunElevationDeg).toBeCloseTo(1.5, 3);
    expect(sunrise?.preset).toBe('sunrise');

    const noon = await at('noon');
    expect(noon?.sunBearingDeg).toBeCloseTo(180, 3);
    expect(noon?.sunElevationDeg).toBeGreaterThan(60);
    expect(noon?.clock).toBe('12:00');

    const sunset = await at('sunset');
    expect(sunset?.sunBearingDeg).toBeGreaterThan(240);
    expect(sunset?.sunBearingDeg).toBeLessThan(330);
    expect(sunset?.sunStrength).toBeGreaterThan(0);
    expect(sunset?.sunStrength).toBeLessThan((noon?.sunStrength ?? 0) * 0.5);

    const blue = await at('blue');
    expect(blue?.sunElevationDeg).toBeCloseTo(-5, 3);
    expect(blue?.sunStrength).toBe(0);

    const night = await at('night');
    expect(night?.clock).toBe('00:00');
    expect(night?.sunStrength).toBe(0);
    expect(night?.exposure).toBeGreaterThan(1.3);
    expect(night?.skyLightStrength).toBeLessThan((noon?.skyLightStrength ?? 0) * 0.5);
    // The sky at night is far darker than by day.
    expect(night?.horizon[2]).toBeLessThan((noon?.horizon[2] ?? 0) * 0.1);
  });

  test('the time of day only passes with the flight, as fast as it is set', async ({ page }) => {
    await open(page, '?paused=1&timespeed=3600');
    expect((await sky(page))?.timeSpeed).toBe(3600);

    // Paused: nothing moves, however long it takes.
    await page.waitForTimeout(400);
    expect((await sky(page))?.hour).toBe(10);

    // Half a second of flight at an hour a second.
    await page.evaluate(() => window.__sim?.step(60));
    expect((await sky(page))?.hour).toBeCloseTo(10.5, 6);
    await expect(label(page)).toHaveText('10:30 · L to change');

    await page.evaluate(() => {
      window.__sim?.setTimeSpeed(0);
      window.__sim?.step(120);
    });
    expect((await sky(page))?.hour).toBeCloseTo(10.5, 6);

    // Round midnight into the next day.
    await page.evaluate(() => {
      window.__sim?.setTime(23.5);
      window.__sim?.setTimeSpeed(3600);
      window.__sim?.step(120);
    });
    const next = await sky(page);
    expect(next?.hour).toBeCloseTo(0.5, 6);
    expect(next?.day).toBe(173);
  });

  test('an obstacle shades the ground beside it in the morning and not in the afternoon', async ({
    page,
  }) => {
    await open(page, '?paused=1&camera=fpv');
    // Over the grass two and a half metres west of the cube, looking straight down.
    await page.evaluate(() => {
      window.__sim?.reset({ height: 15, x: 9.5, z: -26 });
      window.__sim?.setControls({ gimbal: -1 });
      window.__sim?.step(600);
      window.__sim?.setControls(null);
    });
    expect(((await state(page))?.gimbalTilt ?? 0) * (180 / Math.PI)).toBeCloseTo(-90, 0);

    // 08:00: the sun in the east, the cube's shadow reaches five metres to the west.
    await page.evaluate(() => window.__sim?.setTime(8));
    const shaded = await middleBrightness(page);
    // 16:00: the sun in the west, the same grass in full light.
    await page.evaluate(() => window.__sim?.setTime(16));
    const lit = await middleBrightness(page);
    // Noon: the shadow is short and falls to the north.
    await page.evaluate(() => window.__sim?.setTime(12));
    const noon = await middleBrightness(page);

    expect(shaded).toBeGreaterThan(5);
    expect(lit).toBeGreaterThan(shaded * 1.5);
    expect(noon).toBeGreaterThan(shaded * 1.5);

    // After dark there is no sunlight to be shaded from: the grass is dim, and evenly so.
    await page.evaluate(() => window.__sim?.setTime('night'));
    const night = await middleBrightness(page);
    expect(night).toBeLessThan(shaded);
    expect(night).toBeGreaterThan(0);
  });

  test('the six moments, seen on the test field', async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, '?paused=1&sticks=0');
    await hideOverlays(page);
    // A hover three metres up, turned a little to the left of north: the tower and the
    // gate ahead, the evening sun on the left.
    await page.evaluate(() => {
      window.__sim?.reset({ height: 3 });
      window.__sim?.setControls({ yaw: -0.5 });
      window.__sim?.step(100);
      window.__sim?.setControls(null);
      window.__sim?.step(240);
    });
    const heading = (((await state(page))?.headingDeg ?? 0) + 360) % 360;
    expect(heading).toBeGreaterThan(300);
    expect(heading).toBeLessThan(350);

    for (const moment of MOMENTS) {
      await page.evaluate((id) => window.__sim?.setTime(id), moment);
      expect((await sky(page))?.preset).toBe(moment);
      await expect(page).toHaveScreenshot(`sky-${moment}.png`, PICTURE);
    }
  });

  test('the sea follows the light: sunset over the ocean', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, '?env=ocean&paused=1&sticks=0&camera=fpv');
    await hideOverlays(page);
    await settled(page);
    // Twenty-five metres up, turned towards where the sun goes down.
    await page.evaluate(() => {
      const sim = window.__sim;
      sim?.reset({ height: 25 });
      sim?.setTime('sunset');
      const wanted = sim?.getSky().sunBearingDeg ?? 0;
      for (let turn = 0; turn < 400; turn++) {
        const heading = (((sim?.getState().headingDeg ?? 0) % 360) + 360) % 360;
        const off = ((wanted - heading + 540) % 360) - 180;
        if (Math.abs(off) < 1) {
          break;
        }
        sim?.setControls({ yaw: Math.max(-1, Math.min(1, off / 20)) });
        sim?.step(12);
      }
      sim?.setControls(null);
      sim?.step(240);
    });
    await settled(page);

    await expect(page).toHaveScreenshot('sky-ocean-sunset.png', PICTURE);
  });
});

test.describe('the time of day panel', () => {
  test('L opens it, the simulation waits, and Esc closes it', async ({ page }) => {
    await open(page);
    await expect(panel(page)).toBeHidden();

    await page.keyboard.press('KeyL');
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator('[data-time="clock"]')).toHaveText('10:00');
    expect((await sky(page))?.menuOpen).toBe(true);
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(true);
    await expect(page.locator('#status-badge')).toContainText('Paused');

    // No key reaches the aircraft meanwhile: T would start the motors.
    await page.keyboard.press('KeyT');
    expect((await state(page))?.phase).toBe('motorsOff');

    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(false);

    // The label in the corner opens it as well, and L closes it again.
    await label(page).click();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('KeyL');
    await expect(panel(page)).toBeHidden();
  });

  test('a moment is chosen with its number or a click', async ({ page }) => {
    await open(page, '?paused=1');
    await page.keyboard.press('KeyL');

    await page.keyboard.press('Digit4');
    expect((await sky(page))?.preset).toBe('sunset');
    await expect(preset(page, 'sunset')).toHaveClass(/is-current/);
    await expect(preset(page, 'noon')).not.toHaveClass(/is-current/);
    // The panel stays open, so that the next one can be tried.
    await expect(panel(page)).toBeVisible();
    const clock = (await sky(page))?.clock ?? '';
    await expect(panel(page).locator('[data-time="clock"]')).toHaveText(clock);
    await expect(preset(page, 'sunset').locator('.tm-at')).toHaveText(clock);

    await preset(page, 'noon').click();
    expect((await sky(page))?.clock).toBe('12:00');
    await expect(preset(page, 'noon')).toHaveClass(/is-current/);

    await page.keyboard.press('Digit6');
    expect((await sky(page))?.preset).toBe('night');
    await page.keyboard.press('Digit7'); // no seventh moment
    expect((await sky(page))?.preset).toBe('night');

    await page.keyboard.press('Escape');
    await expect(label(page)).toHaveText('00:00 · L to change');
    // It was paused before, and it still is.
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(true);
  });

  test('the arrow keys and the slider move the time', async ({ page }) => {
    await open(page, '?paused=1');
    await page.keyboard.press('KeyL');
    const clock = panel(page).locator('[data-time="clock"]');

    await page.keyboard.press('ArrowRight');
    await expect(clock).toHaveText('10:05');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(clock).toHaveText('09:55');
    await page.keyboard.press('ArrowUp');
    await expect(clock).toHaveText('10:55');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(clock).toHaveText('08:55');
    expect((await sky(page))?.hour).toBeCloseTo(8 + 55 / 60, 6);

    // The slider counts five-minute steps from midnight.
    const slider = panel(page).locator('input[type="range"]');
    await expect(slider).toHaveValue(String((8 * 60 + 55) / 5));
    await slider.fill(String((18 * 60 + 30) / 5));
    await expect(clock).toHaveText('18:30');
    expect((await sky(page))?.clock).toBe('18:30');

    // From a moment between two steps, an arrow goes to the next whole step.
    await page.keyboard.press('Digit4');
    const sunset = (await sky(page))?.hour ?? 0;
    await page.keyboard.press('ArrowRight');
    const stepped = (await sky(page))?.hour ?? 0;
    expect(stepped).toBeGreaterThan(sunset);
    expect(stepped - sunset).toBeLessThanOrEqual(5 / 60 + 1e-9);
    expect((stepped * 12) % 1).toBeCloseTo(0, 6);
  });

  test('- and = set how fast the time passes', async ({ page }) => {
    await open(page, '?paused=1');
    await page.keyboard.press('KeyL');
    const speed = (value: number) => page.locator(`#time-menu [data-speed="${value}"]`);
    await expect(speed(0)).toHaveClass(/is-current/);

    await page.keyboard.press('Equal');
    await page.keyboard.press('Equal');
    expect((await sky(page))?.timeSpeed).toBe(60);
    await expect(speed(60)).toHaveClass(/is-current/);
    await page.keyboard.press('Minus');
    expect((await sky(page))?.timeSpeed).toBe(1);

    await speed(3600).click();
    expect((await sky(page))?.timeSpeed).toBe(3600);
    // The speed of the simulation itself was not touched by - and =.
    expect(await page.evaluate(() => window.__sim?.timeScale)).toBe(1);

    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__sim?.step(120));
    expect((await sky(page))?.clock).toBe('11:00');
  });

  test('the view changes while the panel is open', async ({ page }) => {
    await open(page, '?paused=1&sticks=0');
    await page.keyboard.press('KeyL');
    const before = await page.screenshot();

    await page.keyboard.press('Digit6');
    await expect.poll(async () => Buffer.compare(before, await page.screenshot()) !== 0).toBe(true);
    // The picture really is darker now: the sky over the field is the best part of it.
    const skyNow = await sky(page);
    expect(skyNow?.sunStrength).toBe(0);
  });

  test('it gives way to the list of places and does not open while that is open', async ({
    page,
  }) => {
    await open(page);
    await page.keyboard.press('KeyL');
    await expect(panel(page)).toBeVisible();

    // E is swallowed while the panel is open, like every other key.
    await page.keyboard.press('KeyE');
    await expect(page.locator('#world-menu')).toBeHidden();
    await page.keyboard.press('Escape');

    await page.keyboard.press('KeyE');
    await expect(page.locator('#world-menu')).toBeVisible();
    await page.keyboard.press('KeyL');
    await expect(panel(page)).toBeHidden();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(false);
  });

  test('the time of day stays when another place is chosen', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.setTime('golden'));
    const before = await sky(page);

    await page.evaluate(() => window.__sim?.setEnvironment('hills'));
    const after = await sky(page);
    expect(after?.hour).toBe(before?.hour);
    expect(after?.preset).toBe('golden');
    expect(after?.sunElevationDeg).toBeCloseTo(9, 3);
  });
});
