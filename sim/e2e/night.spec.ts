import { expect, type Page, test } from '@playwright/test';

// Night: the moon and the stars, lit windows, lamps, the aircraft's own lights and
// automatic exposure. Every place is opened and drawn, and without a graphics card that
// takes a while, so these tests have plenty of time.
test.describe.configure({ timeout: 360_000 });

const sky = (page: Page) => page.evaluate(() => window.__sim?.getSky());
const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());

/** Waits until generated land has arrived, and draws once more. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const stats = (await world(page))?.stats;
        return stats?.settled === undefined || stats.settled === true;
      },
      { timeout: 240_000 },
    )
    .toBe(true);
  await page.evaluate(() => window.__sim?.step(0));
}

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/?paused=1${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 240_000,
  });
  await settled(page);
}

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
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

const PICTURE = { maxDiffPixels: 100, threshold: 0.05, timeout: 60_000 };
const PLACES = ['test', 'hills', 'mountains', 'ocean', 'beach', 'city'] as const;
/** A night without a moon: new moon is on the 6th of January. */
const MOONLESS = '&date=1-6&time=0';

test.describe('the night sky', () => {
  test('at midnight in June the moon lights the land, the stars are out and lamps are on', async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => window.__sim?.setTime('night'));

    const night = await sky(page);
    expect(night?.sunStrength).toBe(0);
    expect(night?.lightFrom).toBe('moon');
    expect(night?.lightStrength).toBeGreaterThan(0.02);
    expect(night?.moonElevationDeg).toBeGreaterThan(5);
    expect(night?.moonLit).toBeGreaterThan(0.5);
    expect(night?.stars).toBe(1);
    expect(night?.lamps).toBe(1);

    await page.evaluate(() => window.__sim?.setTime('noon'));
    const noon = await sky(page);
    expect(noon?.lightFrom).toBe('sun');
    expect(noon?.stars).toBe(0);
    expect(noon?.lamps).toBe(0);
  });

  test('at new moon nothing lights the land, and the picture is made brighter for it', async ({
    page,
  }) => {
    await open(page, MOONLESS);

    const dark = await sky(page);
    expect(dark?.lightFrom).toBe('none');
    expect(dark?.lightStrength).toBe(0);
    expect(dark?.moonLit).toBeLessThan(0.02);
    expect(dark?.stars).toBe(1);
    // Automatic exposure: a dark view is made brighter, within its limit.
    expect(dark?.metered).toBeGreaterThan(0);
    expect(dark?.metered).toBeLessThan(0.13);
    expect(dark?.exposureUsed).toBeGreaterThan((dark?.exposure ?? 0) * 1.15);
    expect(dark?.exposureUsed).toBeLessThanOrEqual((dark?.exposure ?? 0) * 1.5);

    // By day the picture is as the time of day makes it.
    await page.evaluate(() => window.__sim?.setTime(10));
    const day = await sky(page);
    expect(day?.metered).toBeGreaterThan(0.2);
    expect(day?.exposureUsed).toBe(day?.exposure);
  });

  test('automatic exposure can be switched off in the address', async ({ page }) => {
    await open(page, `${MOONLESS}&autoexposure=0`);

    const dark = await sky(page);
    expect(dark?.exposureUsed).toBe(dark?.exposure);
  });

  test('the same view gets the same exposure, whatever was looked at before', async ({ page }) => {
    await open(page, MOONLESS);
    const first = await sky(page);

    // Into the bright day and back again.
    await page.evaluate(() => window.__sim?.setTime(12));
    await page.evaluate(() => window.__sim?.setTime(0));
    const again = await sky(page);

    expect(again?.metered).toBe(first?.metered);
    expect(again?.exposureUsed).toBe(first?.exposureUsed);
  });
});

test.describe('the lights of the aircraft', () => {
  test('the light underneath shines on the ground near it in the dark, and not by day', async ({
    page,
  }) => {
    // Without automatic exposure, so that only the light itself changes what is measured.
    await open(page, `${MOONLESS}&camera=fpv&autoexposure=0`);
    /** How bright the ground straight below is, seen from a hover that high above it. */
    const groundBelow = async (height: number): Promise<number> => {
      await page.evaluate((above) => {
        window.__sim?.reset({ height: above });
        window.__sim?.setControls({ gimbal: -1 });
        window.__sim?.step(360);
        window.__sim?.setControls(null);
      }, height);
      return middleBrightness(page);
    };

    // In the dark the light is on two metres up and off at twenty.
    const nightLow = await groundBelow(2);
    const nightHigh = await groundBelow(20);
    // By day it is off at both heights: what differs then is only what is in view.
    await page.evaluate(() => window.__sim?.setTime(10));
    const dayLow = await groundBelow(2);
    const dayHigh = await groundBelow(20);

    expect(nightHigh).toBeGreaterThan(0);
    expect(dayHigh).toBeGreaterThan(nightHigh * 2);
    expect(nightLow / nightHigh).toBeGreaterThan((dayLow / dayHigh) * 1.6);
  });

  test('red in front and green behind, seen from behind at night', async ({ page }) => {
    await open(page, MOONLESS);
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    await hideOverlays(page);
    await page.evaluate(() => window.__sim?.step(0));

    await expect(page).toHaveScreenshot('aircraft-lights.png', PICTURE);
  });
});

test.describe('the city at night', () => {
  test('more windows are lit in the evening than in the small hours', async ({ page }) => {
    // A winter night without a moon: dark at seven in the evening and at three in the morning.
    await open(page, '&env=city&date=1-6&time=19');
    const counts = (await world(page))?.stats;
    expect(Number(counts?.streetLamps)).toBeGreaterThan(200);
    expect(Number(counts?.lamps)).toBeGreaterThan(Number(counts?.streetLamps));

    const evening = await sky(page);
    await page.evaluate(() => window.__sim?.setTime(3));
    const small = await sky(page);

    expect(evening?.lamps).toBe(1);
    expect(small?.lamps).toBe(1);
    // What the meter finds is measured before any correction, so the two can be compared.
    expect(evening?.metered).toBeGreaterThan((small?.metered ?? 1) * 1.15);
  });
});

test.describe('a night picture of every place', () => {
  for (const place of PLACES) {
    test(`${place} at night`, async ({ page }) => {
      await open(page, `&env=${place}`);
      await page.evaluate(() => window.__sim?.setTime('night'));
      await settled(page);
      await hideOverlays(page);

      await expect(page).toHaveScreenshot(`night-${place}.png`, PICTURE);
    });
  }
});
