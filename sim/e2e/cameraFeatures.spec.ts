import { readFile } from 'node:fs/promises';
import { type Download, expect, type Locator, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 20_000,
  });
}

/**
 * Opens the drone camera view, paused, with the aircraft hovering 2 m up and 36 m south
 * of the cube of the test field, which then stands in the middle of its picture.
 */
async function openAtCube(page: Page, query = ''): Promise<void> {
  await open(page, `?paused=1&camera=fpv${query}`);
  await page.evaluate(() => {
    window.__sim?.reset({ height: 2, x: 14, z: 10 });
    window.__sim?.step(0);
  });
}

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

const features = (page: Page) => page.evaluate(() => window.__sim?.getCameraFeatures());
const toasts = (page: Page): Locator => page.locator('#hud .hud-toast');
const readout = (page: Page, name: string): Locator => page.locator(`[data-hud="${name}"]`);

/** The file a download brought, as bytes. */
async function bytesOf(download: Download): Promise<Buffer> {
  const path = await download.path();
  return readFile(path);
}

/**
 * Draws a frame and reads the 3D view, made small: 64 × 36 pixels as red, green, blue.
 * With `jpegBase64` it reads that picture instead, made small the same way, and says how
 * large it really is.
 */
function smallPicture(
  page: Page,
  jpegBase64: string | null = null,
): Promise<{ width: number; height: number; pixels: number[] }> {
  return page.evaluate(async (jpeg) => {
    const small = document.createElement('canvas');
    small.width = 64;
    small.height = 36;
    const context = small.getContext('2d');
    if (!context) {
      throw new Error('no 2D canvas');
    }
    let width: number;
    let height: number;
    if (jpeg === null) {
      const view = document.querySelector<HTMLCanvasElement>('#view');
      if (!view) {
        throw new Error('no view');
      }
      // The view can be read only right after it was drawn.
      window.__sim?.step(0);
      context.drawImage(view, 0, 0, 64, 36);
      width = view.width;
      height = view.height;
    } else {
      const blob = await (await fetch(`data:image/jpeg;base64,${jpeg}`)).blob();
      const bitmap = await createImageBitmap(blob);
      context.drawImage(bitmap, 0, 0, 64, 36);
      width = bitmap.width;
      height = bitmap.height;
    }
    const data = context.getImageData(0, 0, 64, 36).data;
    const pixels: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      pixels.push(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
    }
    return { width, height, pixels };
  }, jpegBase64);
}

const mean = (values: number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

test.describe('photo', () => {
  test('the shutter key saves the view as a photo: larger than the screen, the same picture, without the display', async ({
    page,
  }) => {
    await openAtCube(page);
    expect(await features(page)).toMatchObject({ photos: 0, lastPhoto: null, photoWidthPx: 2736 });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.keyboard.press('KeyB'),
    ]);

    expect(download.suggestedFilename()).toMatch(/^Air2S-\d{8}-\d{6}-001\.jpg$/);
    const file = await bytesOf(download);
    // A JPEG begins with these two bytes.
    expect([file[0], file[1]]).toEqual([0xff, 0xd8]);
    await expect(toasts(page)).toContainText([/^Photo saved · 2736 × 1540 · \d+ KB$/]);
    expect(await features(page)).toMatchObject({
      photos: 1,
      lastPhoto: {
        name: download.suggestedFilename(),
        type: 'image/jpeg',
        bytes: file.length,
        width: 2736,
        height: 1540,
      },
    });

    // The photo shows what the screen shows, display and all text left out: made small,
    // the two are the same picture. The screen's own picture is back at its size.
    const photo = await smallPicture(page, file.toString('base64'));
    const screen = await smallPicture(page);
    expect([photo.width, photo.height]).toEqual([2736, 1540]);
    expect([screen.width, screen.height]).toEqual([1280, 720]);
    const differences = photo.pixels.map((value, index) =>
      Math.abs(value - (screen.pixels[index] ?? 0)),
    );
    expect(mean(differences)).toBeLessThan(2.5);
    // Not a flat picture: the dark cube stands against the bright sky.
    expect(Math.max(...photo.pixels) - Math.min(...photo.pixels)).toBeGreaterThan(80);
  });

  test('the photo button of a controller takes one for every press, and none while a list is open', async ({
    page,
  }) => {
    await openAtCube(page);
    const press = (down: boolean) =>
      page.evaluate((held) => {
        window.__sim?.setControls(held ? { buttons: { shutter: true } } : null);
      }, down);

    const first = page.waitForEvent('download');
    await press(true);
    expect((await first).suggestedFilename()).toMatch(/-001\.jpg$/);
    // Held down, it is still one photo.
    await page.waitForTimeout(600);
    expect((await features(page))?.photos).toBe(1);
    await press(false);
    await page.waitForTimeout(300);

    const second = page.waitForEvent('download');
    await press(true);
    expect((await second).suggestedFilename()).toMatch(/-002\.jpg$/);
    await press(false);
    await page.waitForTimeout(300);

    // The list of places is open: the button belongs to nobody.
    await page.keyboard.press('KeyE');
    await expect(page.locator('#world-menu')).toBeVisible();
    await press(true);
    await page.waitForTimeout(800);
    await page.keyboard.press('Escape');
    await expect(page.locator('#world-menu')).toBeHidden();
    await page.waitForTimeout(500);
    expect((await features(page))?.photos).toBe(2);
  });
});

test.describe('digital zoom', () => {
  test('steps in to 8× and out again, and narrows the drone camera’s view', async ({ page }) => {
    await openAtCube(page);
    const wide = (await features(page))?.fovDeg ?? Number.NaN;
    const half = Math.tan((wide * Math.PI) / 360);
    await expect(readout(page, 'zoom')).toHaveText('1×');

    await page.keyboard.press('BracketRight');
    await expect(readout(page, 'zoom')).toHaveText('2×');
    await expect(toasts(page)).toHaveText(['Zoom 2×']);
    await expect
      .poll(async () => Math.tan((((await features(page))?.fovDeg ?? 0) * Math.PI) / 360))
      .toBeCloseTo(half / 2, 6);

    for (const step of ['3×', '4×', '6×', '8×', '8×']) {
      await page.keyboard.press('BracketRight');
      await expect(readout(page, 'zoom')).toHaveText(step);
    }
    await expect
      .poll(async () => Math.tan((((await features(page))?.fovDeg ?? 0) * Math.PI) / 360))
      .toBeCloseTo(half / 8, 6);

    for (const step of ['6×', '4×', '3×', '2×', '1×', '1×']) {
      await page.keyboard.press('BracketLeft');
      await expect(readout(page, 'zoom')).toHaveText(step);
    }
    await expect.poll(async () => (await features(page))?.fovDeg).toBeCloseTo(wide, 6);
  });

  test('at 4× the cube 36 m away fills the middle of the picture', async ({ page }) => {
    await openAtCube(page, '&zoom=4');
    await hideOverlays(page);
    expect((await features(page))?.zoom).toBe(4);
    await page.evaluate(() => window.__sim?.step(0));

    await expect(page).toHaveScreenshot('zoom-4x-cube.png');
  });

  test('is the drone camera’s: the other views stay as they are, and a message says so', async ({
    page,
  }) => {
    await openAtCube(page, '&zoom=6');
    await page.evaluate(() => window.__sim?.setCamera('chase'));

    await expect(page.locator('#camera-strip')).toBeHidden();
    expect((await features(page))?.fovDeg).toBe(55);
    await page.keyboard.press('BracketRight');
    await expect(toasts(page)).toHaveText(['Zoom 8× · shows in the drone camera (V)']);
    expect((await features(page))?.fovDeg).toBe(55);

    await page.evaluate(() => window.__sim?.setCamera('fpv'));
    await expect(readout(page, 'zoom')).toHaveText('8×');
    expect((await features(page))?.fovDeg).toBeLessThan(10);
  });
});

test.describe('exposure compensation', () => {
  test('makes the drone camera’s picture brighter and darker, one EV doubling the light', async ({
    page,
  }) => {
    await openAtCube(page);
    const set = async (ev: number) => {
      await page.evaluate((value) => window.__sim?.setCameraFeatures({ ev: value }), ev);
      const picture = await smallPicture(page);
      return { brightness: mean(picture.pixels), used: (await features(page))?.exposureUsed ?? 0 };
    };

    const normal = await set(0);
    const brighter = await set(1);
    const darker = await set(-1);

    expect(brighter.used / normal.used).toBeCloseTo(2, 9);
    expect(darker.used / normal.used).toBeCloseTo(0.5, 9);
    expect(brighter.brightness).toBeGreaterThan(normal.brightness + 12);
    expect(darker.brightness).toBeLessThan(normal.brightness - 12);

    // The other views are not the aircraft's camera: they are drawn as they always were.
    await page.evaluate(() => window.__sim?.setCamera('chase'));
    expect((await features(page))?.exposureUsed).toBeCloseTo(normal.used, 9);
  });

  test('is set in thirds with two keys, three EV either way', async ({ page }) => {
    await openAtCube(page);
    await expect(readout(page, 'ev')).toHaveText('EV 0');

    await page.keyboard.press('Quote');
    await expect(readout(page, 'ev')).toHaveText('EV +0.3');
    await page.keyboard.press('Quote');
    await expect(readout(page, 'ev')).toHaveText('EV +0.7');
    await expect(toasts(page)).toHaveText(['Exposure · EV +0.7']);
    await page.keyboard.press('Quote');
    await expect(readout(page, 'ev')).toHaveText('EV +1.0');

    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Semicolon');
    }
    await expect(readout(page, 'ev')).toHaveText('EV −3.0');
    expect((await features(page))?.evSteps).toBe(-9);
  });
});

test.describe('grid lines', () => {
  test('go from none to thirds to thirds with diagonals and a centre mark, in the drone camera only', async ({
    page,
  }) => {
    await openAtCube(page);
    const grid = page.locator('#camera-grid');
    await expect(grid).toBeHidden();

    await page.keyboard.press('KeyY');
    await expect(grid).toBeVisible();
    await expect(grid.locator('line')).toHaveCount(4);
    await expect(grid.locator('.cam-centre')).toBeHidden();
    await expect(toasts(page)).toHaveText(['Grid lines · thirds']);
    // The lines lie at the thirds of the picture.
    const box = await grid.locator('line').first().boundingBox();
    expect(box?.x).toBeCloseTo(1280 / 3, -1);

    await page.keyboard.press('KeyY');
    await expect(grid.locator('line')).toHaveCount(6);
    await expect(grid.locator('.cam-centre')).toBeVisible();
    expect((await features(page))?.grid).toBe('diagonals');

    // Another view has no grid; back in the drone camera it is there again.
    await page.evaluate(() => window.__sim?.setCamera('free'));
    await expect(grid).toBeHidden();
    await page.evaluate(() => window.__sim?.setCamera('fpv'));
    await expect(grid).toBeVisible();

    await page.keyboard.press('KeyY');
    await expect(grid).toBeHidden();
    await expect(toasts(page)).toHaveText(['Grid lines off']);
  });
});

test.describe('clean view', () => {
  const DISPLAY = ['#hud', '#corner-labels', '#flight-status', '#stick-monitor', '#build-label'];

  test('takes everything off the picture and brings it back', async ({ page }) => {
    await openAtCube(page, '&grid=thirds');
    for (const part of [...DISPLAY, '#camera-grid', '#camera-strip']) {
      await expect(page.locator(part)).toBeVisible();
    }

    await page.keyboard.press('KeyU');
    for (const part of [...DISPLAY, '#camera-grid', '#camera-strip']) {
      await expect(page.locator(part)).toBeHidden();
    }
    await expect(page.locator('#clean-note')).toHaveText('Clean view · press U for the display');
    expect((await features(page))?.cleanView).toBe(true);
    // The note goes away by itself.
    await expect(page.locator('#clean-note')).toBeHidden({ timeout: 10_000 });

    await page.keyboard.press('KeyU');
    for (const part of [...DISPLAY, '#camera-grid', '#camera-strip']) {
      await expect(page.locator(part)).toBeVisible();
    }
  });

  test('can be asked for in the address, with the other camera settings', async ({ page }) => {
    await openAtCube(page, '&clean=1&zoom=4&ev=-1.3&grid=diagonals');

    expect(await features(page)).toMatchObject({
      cleanView: true,
      zoom: 4,
      evSteps: -4,
      ev: 'EV −1.3',
      grid: 'diagonals',
    });
    for (const part of [...DISPLAY, '#camera-grid', '#camera-strip', '#clean-note']) {
      await expect(page.locator(part)).toBeHidden();
    }
  });
});

test.describe('video (real time)', () => {
  // These run in real time, and the software renderer draws a few pictures a second.
  test.setTimeout(240_000);

  test('the record key records the view to a file, and a photo can be taken meanwhile', async ({
    page,
  }) => {
    await open(page, '?camera=fpv');
    await page.evaluate(() => window.__sim?.reset({ height: 2, x: 14, z: 10 }));
    expect((await features(page))?.videoType).not.toBeNull();

    await page.keyboard.press('KeyC');
    await expect(readout(page, 'rec')).toBeVisible();
    await expect(readout(page, 'rec')).toHaveText(/^00:0\d$/);
    await expect(toasts(page)).toContainText(['Recording video']);
    expect((await features(page))?.recording).toBe(true);

    // A photo during a recording has the size of the screen's picture.
    const [photo] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('KeyB')]);
    expect(photo.suggestedFilename()).toMatch(/-001\.jpg$/);
    expect((await features(page))?.lastPhoto).toMatchObject({ width: 1280, height: 720 });
    expect((await features(page))?.recording).toBe(true);

    await expect
      .poll(async () => (await features(page))?.recordingSeconds, { timeout: 60_000 })
      .toBeGreaterThan(3);
    await expect(readout(page, 'rec')).toHaveText(/^00:0[3-9]$/);

    const [video] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('KeyC')]);
    expect(video.suggestedFilename()).toMatch(/^Air2S-\d{8}-\d{6}-002\.(mp4|webm)$/);
    const file = await bytesOf(video);
    expect(file.length).toBeGreaterThan(2000);
    // An MP4 file names its kind after four bytes; a WebM file begins with these four.
    if (video.suggestedFilename().endsWith('.mp4')) {
      expect(file.subarray(4, 8).toString('latin1')).toBe('ftyp');
    } else {
      expect([...file.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    }

    await expect(readout(page, 'rec')).toBeHidden();
    await expect(toasts(page)).toContainText([/^Video saved · 00:0\d · \d+(\.\d)? (KB|MB)$/]);
    const after = await features(page);
    expect(after).toMatchObject({
      recording: false,
      videos: 1,
      lastVideo: { name: video.suggestedFilename(), bytes: file.length, width: 1280, height: 720 },
    });
    expect(after?.lastVideo?.seconds).toBeGreaterThan(3);
  });

  test('a recording ends and is saved when the picture changes its size', async ({ page }) => {
    await open(page, '?camera=chase');
    expect(await page.evaluate(() => window.__sim?.startRecording())).toBeNull();
    await expect(readout(page, 'rec')).toBeVisible();
    await expect
      .poll(async () => (await features(page))?.recordingSeconds, { timeout: 60_000 })
      .toBeGreaterThan(1.5);

    const [video] = await Promise.all([
      page.waitForEvent('download'),
      page.setViewportSize({ width: 1000, height: 600 }),
    ]);

    expect(video.suggestedFilename()).toMatch(/-001\.(mp4|webm)$/);
    await expect(toasts(page)).toContainText([/stopped because the picture changed its size$/]);
    expect(await features(page)).toMatchObject({
      recording: false,
      lastVideo: { width: 1280, height: 720 },
    });
    // The next recording has the new size.
    expect(await page.evaluate(() => window.__sim?.startRecording())).toBeNull();
    await expect
      .poll(async () => (await features(page))?.recordingSeconds, { timeout: 60_000 })
      .toBeGreaterThan(1.5);
    const saved = await page.evaluate(() => window.__sim?.stopRecording());
    expect(saved).toMatchObject({ width: 1000, height: 600 });
  });
});
