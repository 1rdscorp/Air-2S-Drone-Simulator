import { expect, type Page, test } from '@playwright/test';

// Graphics quality: Low, Medium, High and Ultra, what each one costs to draw, the
// post-processed picture of High and Ultra, the settings panel and what is kept in the
// browser. A test browser draws without a graphics card, so by itself it gets Medium.

const quality = (page: Page) => page.evaluate(() => window.__sim?.getQuality());
const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());

async function open(page: Page, query = '?paused=1'): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 240_000,
  });
}

/** Waits until nothing more is on its way, then draws once more so the picture has it all. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(async () => (await world(page))?.stats.settled ?? true, { timeout: 240_000 })
    .toBe(true);
  await page.evaluate(() => window.__sim?.step(0));
}

/**
 * How bright the picture is, 0 to 255, over a square `size` pixels wide round a spot
 * (given as shares of the picture from its left and its top; the middle when left out),
 * and how many of its pixels are clearly green: drawn and read back in one go, so that
 * the picture is still there.
 */
function brightness(
  page: Page,
  size: number,
  spot = { x: 0.5, y: 0.5 },
): Promise<{ mean: number; green: number }> {
  return page.evaluate(
    ({ side, at }) => {
      window.__sim?.step(0);
      const canvas = document.querySelector<HTMLCanvasElement>('#view');
      const gl = canvas?.getContext('webgl2');
      if (!canvas || !gl) {
        return { mean: -1, green: -1 };
      }
      const pixels = new Uint8Array(side * side * 4);
      gl.readPixels(
        Math.round(canvas.width * at.x - side / 2),
        // The graphics card counts rows from the bottom.
        Math.round(canvas.height * (1 - at.y) - side / 2),
        side,
        side,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      let sum = 0;
      let green = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        const r = pixels[index] ?? 0;
        const g = pixels[index + 1] ?? 0;
        const b = pixels[index + 2] ?? 0;
        sum += (r + g + b) / 3;
        green += g > r + 8 && g > b + 8 ? 1 : 0;
      }
      return { mean: sum / (side * side), green };
    },
    { side: size, at: spot },
  );
}

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

const PICTURE = { maxDiffPixels: 100, threshold: 0.05, timeout: 60_000 } as const;
const label = (page: Page) => page.locator('#quality-label');
const panel = (page: Page) => page.locator('#quality-menu');
const row = (page: Page, id: string) => page.locator(`#quality-menu [data-quality="${id}"]`);

test.describe('graphics quality', () => {
  test('is Medium by itself without a graphics card: the plain picture at a fixed resolution', async ({
    page,
  }) => {
    await open(page);
    const now = await quality(page);

    expect(now).toMatchObject({
      id: 'medium',
      choice: 'auto',
      automatic: 'medium',
      software: true,
      shadowMapPx: 2048,
      detail: { land: 1, trees: 1, water: 1 },
      postProcessing: false,
      dynamicResolution: false,
      resolutionScale: 1,
      pixelRatio: 1,
    });
    await expect(label(page)).toHaveText('Graphics: Medium (auto) · G to change');
  });

  test('is whatever the address asks for', async ({ page }) => {
    await open(page, '?paused=1&quality=ultra');

    expect(await quality(page)).toMatchObject({
      id: 'ultra',
      choice: 'ultra',
      shadowMapPx: 4096,
      postProcessing: true,
      samples: 8,
    });
    await expect(label(page)).toHaveText('Graphics: Ultra · G to change');
  });

  test('High and Ultra show the same view through post-processing, with a glow in the dark', async ({
    page,
  }) => {
    // By day: the same view, a little richer. Nothing on the test field outshines the sky.
    await open(page);
    await page.evaluate(() => window.__sim?.reset({ height: 3 }));
    const plain = (await brightness(page, 200)).mean;
    expect(await page.evaluate(() => window.__sim?.setQuality('high'))).toBe('high');
    await page.evaluate(() => window.__sim?.reset({ height: 3 }));
    const graded = (await brightness(page, 200)).mean;
    expect(await quality(page)).toMatchObject({ postProcessing: true, samples: 4, id: 'high' });
    expect(plain).toBeGreaterThan(60);
    expect(graded).toBeGreaterThan(plain * 0.85);
    expect(graded).toBeLessThan(plain * 1.15);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('quality-high-test-field.png', PICTURE);

    // In the dark the lights of the aircraft are the brightest things in view, and with
    // post-processing they glow beyond their own outlines: the green light at the back
    // tints the ground round it. It is a little below the middle of the picture.
    const aircraft = { x: 0.5, y: 0.712 };
    await page.evaluate(() => {
      window.__sim?.setTime(23);
      window.__sim?.reset();
    });
    const glowing = await brightness(page, 90, aircraft);
    await page.evaluate(() => window.__sim?.setQuality('medium'));
    await page.evaluate(() => window.__sim?.reset());
    const dark = await brightness(page, 90, aircraft);
    expect(dark.green).toBeGreaterThan(20);
    expect(glowing.green).toBeGreaterThan(dark.green * 2);
    expect(glowing.mean).toBeGreaterThan(dark.mean);
  });

  test('the panel chooses a quality, and the browser remembers it', async ({ page }) => {
    await open(page);
    await page.keyboard.press('KeyG');
    await expect(panel(page)).toBeVisible();
    expect((await quality(page))?.menuOpen).toBe(true);
    await expect(page.locator('#quality-menu [data-quality]')).toHaveCount(5);
    await expect(row(page, 'auto')).toContainText('Chosen for this computer: Medium');
    await expect(row(page, 'auto')).toHaveClass(/is-current/);
    await expect(row(page, 'ultra')).toContainText('strong graphics card');
    // Dynamic resolution is not offered without a graphics card.
    const dynamic = page.locator('#quality-menu [data-setting="dynamic-resolution"]');
    await expect(dynamic).toBeDisabled();
    await expect(dynamic).toContainText('Dynamic resolution: off');

    // While it is open nothing flies, and Esc closes it.
    await page.keyboard.press('KeyT');
    expect((await page.evaluate(() => window.__sim?.getState()))?.phase).toBe('motorsOff');
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();

    // A click on the label opens it too. High is the fourth in the list.
    await label(page).click();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('Digit4');
    await expect(panel(page)).toBeHidden();
    await expect.poll(async () => (await quality(page))?.id).toBe('high');
    await expect.poll(async () => (await world(page))?.status).toBe('ready');
    await expect(label(page)).toHaveText('Graphics: High · G to change');

    // The next visit starts with it.
    await open(page);
    expect(await quality(page)).toMatchObject({ id: 'high', choice: 'high', automatic: 'medium' });
    await page.keyboard.press('KeyG');
    await expect(row(page, 'high')).toHaveClass(/is-current/);
    await page.keyboard.press('KeyG');
    await expect(panel(page)).toBeHidden();

    // The address overrules it for one visit, without changing what is kept.
    await open(page, '?paused=1&quality=low');
    expect(await quality(page)).toMatchObject({ id: 'low', choice: 'low', pixelRatio: 1 });
    await page.keyboard.press('KeyG');
    await expect(panel(page)).toContainText('The address of this page asks for Low');
    await page.keyboard.press('Escape');
    await open(page);
    expect((await quality(page))?.id).toBe('high');

    // Back to automatic with the arrow keys: up from High three times and Enter.
    await page.keyboard.press('KeyG');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowUp');
    }
    await expect(row(page, 'auto')).toHaveClass(/is-highlighted/);
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await quality(page))?.id).toBe('medium');
    await expect(label(page)).toHaveText('Graphics: Medium (auto) · G to change');
  });

  test('dynamic resolution draws fewer pixels when the pictures come too slowly', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    // Asked for by the address, it runs even here, where every picture is slow: so the
    // picture goes down to half the pixels each way, and no further.
    await open(page, '?dynres=1&sound=0');
    expect((await quality(page))?.dynamicResolution).toBe(true);

    await expect
      .poll(async () => (await quality(page))?.resolutionScale, { timeout: 120_000 })
      .toBe(0.5);
    expect((await quality(page))?.pixelRatio).toBe(0.5);
    const size = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#view');
      return { drawn: canvas?.width ?? 0, shown: canvas?.clientWidth ?? 0 };
    });
    expect(size.drawn).toBe(Math.round(size.shown / 2));
    // The panel says it is on, and D switches it off: the full picture again.
    await page.keyboard.press('KeyG');
    const dynamic = page.locator('#quality-menu [data-setting="dynamic-resolution"]');
    await expect(dynamic).toContainText('Dynamic resolution: on');
    await expect(dynamic).toBeEnabled();
  });
});

// What a picture costs in each quality, checked against the budget of that quality. The
// Beach has everything a quality changes: land, palms, sea. Without a graphics card it
// takes a while to build and draw, most of all in Ultra.
test.describe('the cost of a picture in each quality', () => {
  test.describe.configure({ timeout: 360_000 });

  /** Tiles of land drawn from 120 m above the start of the Beach, once all are built. */
  const TILES = { low: 189, medium: 264, high: 336, ultra: 492 } as const;

  for (const id of ['low', 'medium', 'high', 'ultra'] as const) {
    test(`${id}: one picture with all four shadow maps stays within its budget`, async ({
      page,
    }) => {
      await open(page, `?env=beach&paused=1&quality=${id}`);
      await settled(page);
      await page.evaluate(() => window.__sim?.reset({ height: 120 }));
      await settled(page);
      const { stats, now, tiles } = await page.evaluate(() => {
        // A step of nothing draws the picture with every shadow map: the costliest kind.
        window.__sim?.step(0);
        return {
          stats: window.__sim?.getStats(),
          now: window.__sim?.getQuality(),
          tiles: window.__sim?.getWorld().stats.tiles,
        };
      });
      const budget = now?.budget ?? { triangles: 0, calls: 0 };

      expect(now?.id).toBe(id);
      expect(stats?.triangles).toBeLessThanOrEqual(budget.triangles);
      expect(stats?.drawCalls).toBeLessThanOrEqual(budget.calls);
      // The budget is a tight one: a quality that suddenly drew far less would show here too.
      expect(stats?.triangles).toBeGreaterThan(budget.triangles * 0.7);
      expect(stats?.drawCalls).toBeGreaterThan(budget.calls * 0.7);
      // More land is drawn finely with every step up.
      expect(tiles).toBe(TILES[id]);
    });
  }
});
