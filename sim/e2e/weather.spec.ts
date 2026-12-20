import { expect, type Locator, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 60_000,
  });
}

const weather = (page: Page) => page.evaluate(() => window.__sim?.getWeather());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());
const sky = (page: Page) => page.evaluate(() => window.__sim?.getSky());
const panel = (page: Page): Locator => page.locator('#time-menu');
const label = (page: Page): Locator => page.locator('#time-label');
const choice = (page: Page, id: string): Locator =>
  page.locator(`#time-menu [data-weather="${id}"]`);
const windBadge = (page: Page): Locator => page.locator('#hud [data-hud="wind"]');
const windToasts = (page: Page): Locator => page.locator('#hud .hud-toast[data-toast="wind"]');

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

/** A hover at a height in still surroundings, with a wind set by hand. */
async function hoverInWind(
  page: Page,
  height: number,
  wind: { speed: number; fromDeg?: number; gusts?: number },
): Promise<void> {
  await page.evaluate(
    ([h, w]) => {
      window.__sim?.reset({ height: h });
      window.__sim?.setWind(w);
    },
    [height, wind] as const,
  );
}

/** Flies on for some seconds without touching the sticks; says how far from the start it got. */
function flyOn(page: Page, seconds: number): Promise<{ furthest: number; x: number; z: number }> {
  return page.evaluate((time) => {
    let furthest = 0;
    // Two seconds at a time: every call draws a picture, which is slow without a graphics
    // card, and a swing out and back in a gust takes longer than that.
    for (let done = 0; done < time; done += 2) {
      window.__sim?.step(240);
      const now = window.__sim?.getState();
      furthest = Math.max(furthest, Math.hypot(now?.x ?? 0, now?.z ?? 0));
    }
    const end = window.__sim?.getState();
    return { furthest, x: end?.x ?? Number.NaN, z: end?.z ?? Number.NaN };
  }, seconds);
}

/**
 * The colours of a few spots of the picture, drawn and read back in one go, so that the
 * picture is still there. Spots are given as shares of the width and the height, from the
 * top left.
 */
function colours(page: Page, spots: [number, number][]): Promise<number[][]> {
  return page.evaluate((places) => {
    window.__sim?.step(0);
    const canvas = document.querySelector<HTMLCanvasElement>('#view');
    const gl = canvas?.getContext('webgl2');
    if (!canvas || !gl) {
      return [];
    }
    return places.map(([across, down]) => {
      const pixel = new Uint8Array(4);
      gl.readPixels(
        Math.round(canvas.width * across),
        Math.round(canvas.height * (1 - down)),
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixel,
      );
      return [pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0];
    });
  }, spots);
}

const WEATHERS_WITH_A_LOOK = ['hazy', 'overcast', 'windy', 'fog'] as const;
const PICTURE = { maxDiffPixels: 100, threshold: 0.05, timeout: 60_000 };
const DEG = Math.PI / 180;

test.describe('wind', () => {
  test('there is none unless it is asked for', async ({ page }) => {
    await open(page, '?paused=1');

    const now = await weather(page);
    expect(now?.id).toBe('clear');
    expect(now?.wind.speed).toBe(0);
    expect(now?.atAircraft.speed).toBe(0);
    expect(now?.cloudCover).toBe(0);
    expect(now?.level).toBe('none');
    // The aircraft holds its place in a wind of up to about 19 m/s, by tilting up to 35°.
    expect(now?.holdLimit).toBeGreaterThan(18);
    expect(now?.holdLimit).toBeLessThan(21);
    await expect(label(page)).toHaveText('10:00 · L to change');
    await expect(windBadge(page)).toBeHidden();
  });

  test('the aircraft holds its place in a wind of 5 m/s', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, '?paused=1');
    // A west wind: it pushes the aircraft east, which is to its right as it faces north.
    await hoverInWind(page, 10, { speed: 5, fromDeg: 270, gusts: 0 });

    const steady = await flyOn(page, 30);
    expect(steady.furthest).toBeLessThan(0.5);
    const leaning = await state(page);
    expect(leaning?.phase).toBe('flying');
    expect(leaning?.speed).toBeLessThan(0.1);
    // It leans into the wind: left side down, by a few degrees.
    expect((leaning?.roll ?? 0) / DEG).toBeLessThan(-1);
    expect((leaning?.roll ?? 0) / DEG).toBeGreaterThan(-8);
    expect(Math.abs((leaning?.pitch ?? 0) / DEG)).toBeLessThan(0.5);
    const now = await weather(page);
    expect(now?.atAircraft.speed).toBeCloseTo(5, 1);
    expect(now?.atAircraft.fromDeg).toBeCloseTo(270, 0);
    expect(now?.level).toBe('none');
    await expect(windBadge(page)).toBeHidden();
    await expect(windToasts(page)).toHaveCount(0);

    // The same in gusts, which come and go and swing about.
    await hoverInWind(page, 10, { speed: 5, fromDeg: 200, gusts: 0.4 });
    const gusty = await flyOn(page, 60);
    expect(gusty.furthest).toBeLessThan(1);
    expect((await weather(page))?.level).toBe('none');
  });

  test('it warns of a high wind, and still holds its place', async ({ page }) => {
    await open(page, '?paused=1');
    await hoverInWind(page, 10, { speed: 10, fromDeg: 0, gusts: 0 });

    // The warning comes once the wind has been felt for a few seconds.
    await page.evaluate(() => window.__sim?.step(60));
    expect((await weather(page))?.level).toBe('none');
    await page.evaluate(() => window.__sim?.step(120 * 6));
    expect((await weather(page))?.level).toBe('high');
    await expect(windBadge(page)).toBeVisible();
    await expect(windBadge(page)).toHaveText('High wind');
    await expect(windBadge(page)).toHaveAttribute('data-level', 'high');
    await expect(windToasts(page)).toHaveText(['High wind · fly with care']);
    await expect(windToasts(page)).toHaveClass(/is-warning/);

    const held = await flyOn(page, 20);
    expect(held.furthest).toBeLessThan(1);
    // A north wind: the aircraft, facing north, leans forward into it.
    expect(((await state(page))?.pitch ?? 0) / DEG).toBeGreaterThan(5);
    // The message has gone by now; the badge stays for as long as the wind does.
    await expect(windToasts(page)).toHaveCount(0);
    await expect(windBadge(page)).toHaveText('High wind');
  });

  test('it drifts when the wind is above its limit, and says so', async ({ page }) => {
    await open(page, '?paused=1');
    await hoverInWind(page, 10, { speed: 26, fromDeg: 270, gusts: 0 });
    const limit = (await weather(page))?.holdLimit ?? Number.NaN;
    expect((await weather(page))?.wind.speed).toBeGreaterThan(limit);

    // It says so within a few seconds.
    await flyOn(page, 4);
    expect((await weather(page))?.level).toBe('tooStrong');
    await expect(windToasts(page)).toHaveText([
      'Wind too strong · the aircraft is drifting · come lower',
    ]);
    await expect(windToasts(page)).toHaveClass(/is-warning/);

    const blown = await flyOn(page, 6);
    // Carried east by tens of metres, and hardly north or south.
    expect(blown.x).toBeGreaterThan(20);
    expect(Math.abs(blown.z)).toBeLessThan(2);
    const drifting = await state(page);
    expect(drifting?.phase).toBe('flying');
    expect(drifting?.vx).toBeGreaterThan(2);
    // It leans against the wind as far as it can: 35°.
    expect((drifting?.roll ?? 0) / DEG).toBeLessThan(-33);
    expect((drifting?.roll ?? 0) / DEG).toBeGreaterThan(-36);
    expect((await weather(page))?.level).toBe('tooStrong');
    await expect(windBadge(page)).toHaveText('Wind too strong');
    await expect(windBadge(page)).toHaveAttribute('data-level', 'tooStrong');

    // The wind drops: the warning goes, and the aircraft flies back against what is left
    // of the wind to the spot it was hovering over, at the unhurried pace of position hold.
    await page.evaluate(() => {
      window.__sim?.setWind({ speed: 3, fromDeg: 270, gusts: 0 });
      window.__sim?.step(120 * 12);
    });
    const returning = await state(page);
    expect(returning?.vx).toBeLessThan(-1.5);
    expect(returning?.speed).toBeLessThan(2.5);
    expect(returning?.x).toBeLessThan(blown.x + 40);
    expect((await weather(page))?.level).toBe('none');
    await expect(windBadge(page)).toBeHidden();

    await page.evaluate(() => window.__sim?.step(120 * 120));
    const back = await state(page);
    expect(Math.hypot(back?.x ?? 9, back?.z ?? 9)).toBeLessThan(0.5);
    expect(back?.speed).toBeLessThan(0.1);
  });

  test('it is stronger higher up, and none of it reaches an aircraft on the ground', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.setWind({ speed: 8, fromDeg: 90, gusts: 0 }));

    // On the ground with the motors off it stays put, and nothing is warned of.
    await page.evaluate(() => window.__sim?.step(120 * 10));
    const parked = await state(page);
    expect(parked?.phase).toBe('motorsOff');
    expect(Math.hypot(parked?.x ?? 1, parked?.z ?? 1)).toBe(0);
    expect((await weather(page))?.level).toBe('none');

    const speeds: number[] = [];
    for (const height of [3, 10, 50, 120]) {
      await page.evaluate((h) => {
        window.__sim?.reset({ height: h });
        window.__sim?.step(120);
      }, height);
      speeds.push((await weather(page))?.atAircraft.speed ?? Number.NaN);
    }
    expect(speeds[1]).toBeCloseTo(8, 1);
    expect(speeds[0]).toBeLessThan(7);
    expect(speeds[2]).toBeGreaterThan(9.5);
    expect(speeds[3]).toBeGreaterThan((speeds[2] ?? 0) + 1);
  });

  test('wind can be given in the address, and the overlay shows it', async ({ page }) => {
    await open(page, '?paused=1&debug=1&wind=6.5&winddir=135&gusts=0');

    const now = await weather(page);
    expect(now?.id).toBe('clear');
    expect(now?.wind).toEqual({ speed: 6.5, fromDeg: 135, gusts: 0 });
    await page.evaluate(() => {
      window.__sim?.reset({ height: 10 });
      window.__sim?.step(120);
    });
    await expect(page.locator('#debug-overlay')).toContainText(
      /Weather\s+Clear · wind 6\.5 m\/s from 135° at the aircraft/,
    );

    // Taking the wind set by hand away gives the weather's own back: none.
    await page.evaluate(() => {
      window.__sim?.setWind(null);
      window.__sim?.step(1);
    });
    expect((await weather(page))?.wind.speed).toBe(0);
    await expect(page.locator('#debug-overlay')).toContainText(/Weather\s+Clear · no wind/);
  });
});

test.describe('weather', () => {
  test('it can be given in the address', async ({ page }) => {
    await open(page, '?paused=1&weather=windy');

    const now = await weather(page);
    expect(now?.id).toBe('windy');
    expect(now?.name).toBe('Windy');
    expect(now?.wind.speed).toBe(7);
    expect(now?.wind.gusts).toBeGreaterThan(0);
    expect(now?.cloudCover).toBeGreaterThan(0.3);
    await expect(label(page)).toHaveText('10:00 · Windy · L to change');

    // Weather that does not exist is a clear day.
    await open(page, '?paused=1&weather=storm');
    expect((await weather(page))?.id).toBe('clear');
  });

  test('each kind has its wind, its cloud and its view', async ({ page }) => {
    await open(page, '?paused=1');
    const clear = await weather(page);
    const clearSky = await sky(page);

    const seen: Record<string, Awaited<ReturnType<typeof weather>>> = {};
    for (const id of WEATHERS_WITH_A_LOOK) {
      await page.evaluate((kind) => window.__sim?.setWeather(kind), id);
      seen[id] = await weather(page);
      expect(seen[id]?.id).toBe(id);
      expect(seen[id]?.wind.speed).toBeGreaterThan(0);
    }
    // In fog nothing is seen beyond 300 m, in haze less than half of a clear day's view.
    expect(seen.fog?.hazeEnd).toBe(300);
    expect(seen.hazy?.hazeEnd).toBeLessThan((clear?.hazeEnd ?? 0) * 0.5);
    expect(seen.overcast?.hazeEnd).toBeLessThan(clear?.hazeEnd ?? 0);
    expect(seen.windy?.hazeEnd).toBe(clear?.hazeEnd);
    expect(seen.overcast?.cloudCover).toBe(1);
    expect(seen.fog?.cloudCover).toBe(0);
    expect(seen.windy?.wind.speed).toBeGreaterThan(seen.overcast?.wind.speed ?? 99);

    // Under an overcast sky nothing casts a shadow; in wind the sun still does.
    await page.evaluate(() => window.__sim?.setWeather('overcast'));
    expect((await sky(page))?.lightFrom).toBe('none');
    await page.evaluate(() => window.__sim?.setWeather('windy'));
    expect((await sky(page))?.lightFrom).toBe('sun');
    // The weather changes neither the hour nor where the sun stands.
    expect((await sky(page))?.clock).toBe(clearSky?.clock);

    await page.evaluate(() => window.__sim?.setWeather('clear'));
    expect(await weather(page)).toEqual(clear);
  });

  test('the panel chooses it, by letter or by click', async ({ page }) => {
    await open(page, '?paused=1');
    await page.keyboard.press('KeyL');
    await expect(panel(page)).toBeVisible();
    await expect(choice(page, 'clear')).toHaveClass(/is-current/);
    await expect(panel(page).locator('[data-weather]')).toHaveCount(5);

    await page.keyboard.press('KeyF');
    expect((await weather(page))?.id).toBe('fog');
    await expect(choice(page, 'fog')).toHaveClass(/is-current/);
    await expect(choice(page, 'clear')).not.toHaveClass(/is-current/);
    await expect(panel(page).locator('[data-time="weather"]')).toContainText('300 m');
    // The panel stays open, so that the next one can be tried.
    await expect(panel(page)).toBeVisible();

    await choice(page, 'overcast').click();
    expect((await weather(page))?.id).toBe('overcast');
    await expect(choice(page, 'overcast')).toHaveClass(/is-current/);

    await page.keyboard.press('KeyW');
    expect((await weather(page))?.id).toBe('windy');
    await page.keyboard.press('KeyH');
    expect((await weather(page))?.id).toBe('hazy');

    // The time of day is left alone, and a moment can still be chosen by its number.
    expect((await sky(page))?.clock).toBe('10:00');
    await page.keyboard.press('Digit4');
    expect((await sky(page))?.preset).toBe('sunset');
    expect((await weather(page))?.id).toBe('hazy');

    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(label(page)).toContainText('· Hazy · L to change');

    // With the panel closed the letters are flight keys again, not weather.
    await page.keyboard.press('KeyF');
    expect((await weather(page))?.id).toBe('hazy');

    await page.keyboard.press('KeyL');
    await page.keyboard.press('KeyC');
    await page.keyboard.press('Escape');
    expect((await weather(page))?.id).toBe('clear');
    await expect(label(page)).not.toContainText('Hazy');
  });

  test('it stays when another place is chosen', async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, '?paused=1&weather=fog&wind=3');

    await page.evaluate(() => window.__sim?.setEnvironment('hills'));
    const there = await weather(page);
    expect(there?.id).toBe('fog');
    expect(there?.wind.speed).toBe(3);
    // Fog is as thick in a place with a far view as anywhere.
    expect(there?.hazeEnd).toBe(300);
    await expect(label(page)).toContainText('· Fog ·');
  });

  test('in fog the land fades into the very colour of the sky', async ({ page }) => {
    await open(page, '?paused=1&sticks=0&camera=fpv&weather=fog');
    await hideOverlays(page);
    await page.evaluate(() => {
      window.__sim?.reset({ height: 12 });
      window.__sim?.setWind({ speed: 0 });
      window.__sim?.step(240);
    });

    // The camera looks level: sky above the middle of the picture, land in the distance
    // just below it, the land at the aircraft's feet at the bottom.
    const [high, above, below, near] = await colours(page, [
      [0.5, 0.2],
      [0.5, 0.46],
      [0.5, 0.54],
      [0.5, 0.97],
    ]);
    for (let part = 0; part < 3; part++) {
      expect(Math.abs((above?.[part] ?? 0) - (below?.[part] ?? 99))).toBeLessThanOrEqual(2);
      expect(Math.abs((high?.[part] ?? 0) - (below?.[part] ?? 99))).toBeLessThanOrEqual(3);
    }
    // Close by, the land is still land: green, and darker than the fog.
    expect(near?.[1]).toBeGreaterThan((near?.[2] ?? 0) + 10);
    expect(near?.[1]).toBeLessThan((below?.[1] ?? 0) - 30);
  });

  test('the clouds drift with the flight, and stand still while it is paused', async ({ page }) => {
    await open(page, '?paused=1&sticks=0&camera=fpv&gimbalup=1&weather=windy');
    await hideOverlays(page);
    await page.evaluate(() => {
      window.__sim?.reset({ height: 12 });
      window.__sim?.step(240);
    });
    // A row of spots across the sky.
    const row: [number, number][] = Array.from({ length: 40 }, (_, index) => [
      0.05 + (index * 0.9) / 39,
      0.22,
    ]);
    const difference = (a: number[][], b: number[][]): number =>
      a.reduce(
        (sum, colour, index) =>
          sum +
          Math.abs((colour[0] ?? 0) - (b[index]?.[0] ?? 0)) +
          Math.abs((colour[2] ?? 0) - (b[index]?.[2] ?? 0)),
        0,
      );

    const first = await colours(page, row);
    // Some of the row is cloud and some is blue sky.
    const blues = first.map((colour) => (colour[2] ?? 0) - (colour[0] ?? 0));
    expect(Math.max(...blues) - Math.min(...blues)).toBeGreaterThan(25);

    // Drawn again at the same moment, the sky is the same.
    expect(difference(first, await colours(page, row))).toBe(0);

    // Two minutes of flight later the clouds have moved on.
    await page.evaluate(() => window.__sim?.step(120 * 120));
    const later = await colours(page, row);
    expect(difference(first, later)).toBeGreaterThan(200);
    expect(Math.hypot((await state(page))?.x ?? 9, (await state(page))?.z ?? 9)).toBeLessThan(2);
  });

  test('the four kinds of weather, seen on the test field', async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, '?paused=1&sticks=0&camera=fpv&gimbalup=1');
    await hideOverlays(page);
    // A hover twelve metres up, looking north over the obstacles with half the picture sky.
    // The wind is kept off: the pictures are of the look, and a leaning aircraft tilts them.
    await page.evaluate(() => {
      window.__sim?.setWind({ speed: 0 });
      window.__sim?.reset({ height: 12 });
      window.__sim?.step(240);
    });

    for (const id of WEATHERS_WITH_A_LOOK) {
      await page.evaluate((kind) => window.__sim?.setWeather(kind), id);
      expect((await weather(page))?.id).toBe(id);
      await page.evaluate(() => window.__sim?.step(0));
      await expect(page).toHaveScreenshot(`weather-${id}.png`, PICTURE);
    }

    // An overcast night: no moon, no stars, and the land no brighter than its sky.
    await page.evaluate(() => {
      window.__sim?.setWeather('overcast');
      window.__sim?.setTime('night');
      window.__sim?.step(0);
    });
    expect((await sky(page))?.lightFrom).toBe('none');
    expect((await sky(page))?.stars).toBe(0);
    await expect(page).toHaveScreenshot('weather-overcast-night.png', PICTURE);
  });

  test('fog in the city', async ({ page }) => {
    test.setTimeout(360_000);
    await open(page, '?paused=1&sticks=0&env=city&weather=fog&wind=0');
    await hideOverlays(page);
    await settled(page);
    await page.evaluate(() => {
      window.__sim?.reset({ height: 60 });
      window.__sim?.step(240);
    });
    await settled(page);

    expect((await weather(page))?.hazeEnd).toBe(300);
    await expect(page).toHaveScreenshot('weather-city-fog.png', PICTURE);
  });
});
