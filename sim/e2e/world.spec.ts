import { expect, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 20_000,
  });
}

const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());
const toasts = (page: Page) => page.locator('#hud .hud-toast');
const menu = (page: Page) => page.locator('#world-menu');
const row = (page: Page, id: string) => page.locator(`#world-menu [data-env="${id}"]`);

interface Controls {
  roll?: number;
  pitch?: number;
  yaw?: number;
  throttle?: number;
  mode?: 'C' | 'N' | 'S';
  buttons?: { takeoffLand?: boolean };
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
 * Flies on with the controls held, `chunk` seconds at a time, until the aircraft is in the
 * given flight phase or `maxSeconds` have passed. Returns the state it stopped at.
 */
async function flyUntil(
  page: Page,
  phase: string,
  maxSeconds: number,
  controls: Controls = {},
  chunk = 0.25,
) {
  let now = await state(page);
  for (let t = 0; t < maxSeconds && now?.phase !== phase; t += chunk) {
    now = await fly(page, chunk, controls);
  }
  return now;
}

test.describe('the place to fly', () => {
  test('starts in the test field, at its start, and names it', async ({ page }) => {
    await open(page);

    expect(await world(page)).toMatchObject({ id: 'test', name: 'Test Field', status: 'ready' });
    await expect(page.locator('#world-label')).toHaveText('Test Field · E to change');
    await expect(page.locator('#loading-screen')).toBeHidden();
    expect(await state(page)).toMatchObject({ phase: 'motorsOff', x: 0, y: 0, z: 0, groundY: 0 });
  });

  test('a place that does not exist is answered with the test field', async ({ page }) => {
    await open(page, '?env=moon&paused=1');

    expect(await world(page)).toMatchObject({ id: 'test', status: 'ready' });
    await expect(page.locator('#world-label')).toHaveText('Test Field · E to change');
  });

  test('loading the place again and again leaves nothing behind on the graphics card', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    // One short flight first: the spinning propellers are first drawn when the motors run,
    // and that is one more shape on the card which has nothing to do with the place.
    await fly(page, 0.2, { buttons: { takeoffLand: true } });
    const before = (await world(page))?.memory;
    expect(before?.geometries).toBeGreaterThan(5);
    expect(before?.textures).toBeGreaterThan(0);

    for (let i = 0; i < 10; i++) {
      // Fly a little in between, as a pilot would.
      await fly(page, 0.2, { buttons: { takeoffLand: true } });
      expect(await page.evaluate(() => window.__sim?.setEnvironment('test'))).toBe(true);
      const now = await world(page);
      expect(now?.status).toBe('ready');
      expect(now?.memory, `after switch ${i + 1}`).toEqual(before);
    }

    // And the place is whole: there is still exactly one of it in the picture.
    expect(await state(page)).toMatchObject({ phase: 'motorsOff', x: 0, y: 0, z: 0 });
  });

  test('going to the hills and back, five times, leaves nothing behind either', async ({
    page,
  }) => {
    test.setTimeout(240_000); // the hills are slow to draw without a graphics card
    await open(page, '?paused=1');
    await fly(page, 0.2, { buttons: { takeoffLand: true } });
    const before = (await world(page))?.memory;

    for (let trip = 1; trip <= 5; trip++) {
      expect(await page.evaluate(() => window.__sim?.setEnvironment('hills'))).toBe(true);
      const hills = await world(page);
      expect(hills).toMatchObject({ id: 'hills', status: 'ready' });
      // Land by the hundred tiles, each with its own shape on the card ...
      expect(hills?.memory.geometries).toBeGreaterThan((before?.geometries ?? 0) + 30);
      await fly(page, 0.2, { buttons: { takeoffLand: true } });

      // ... and every one of them is gone again afterwards.
      expect(await page.evaluate(() => window.__sim?.setEnvironment('test'))).toBe(true);
      expect((await world(page))?.memory, `after trip ${trip}`).toEqual(before);
    }
  });

  test('changing the place starts a new flight there', async ({ page }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    await fly(page, 0.1);
    await fly(page, 3, { pitch: 1, mode: 'S' });
    expect((await state(page))?.z).toBeLessThan(-10);
    await expect(toasts(page)).toHaveCount(1);

    await page.evaluate(() => window.__sim?.setEnvironment('test'));

    expect(await state(page)).toMatchObject({
      phase: 'motorsOff',
      x: 0,
      y: 0,
      z: 0,
      homeSet: false,
    });
    await expect(toasts(page)).toHaveCount(0);
  });
});

test.describe('the list of places', () => {
  test('E opens it: every place is listed and can be chosen', async ({ page }) => {
    await open(page);

    await page.keyboard.press('KeyE');

    await expect(menu(page)).toBeVisible();
    expect((await world(page))?.menuOpen).toBe(true);
    await expect(page.locator('#world-menu .wm-name')).toHaveText([
      'Test Field',
      'Hills',
      'Mountains',
      'Ocean',
      'Beach',
      'City',
    ]);
    await expect(row(page, 'test')).toBeEnabled();
    await expect(row(page, 'test')).toHaveClass(/is-current/);
    await expect(row(page, 'test')).toHaveClass(/is-highlighted/);
    for (const id of ['hills', 'mountains', 'ocean', 'beach', 'city']) {
      await expect(row(page, id)).toBeEnabled();
      await expect(row(page, id)).not.toContainText('Not built yet');
    }
  });

  test('nothing flies while it is open, and Esc closes it', async ({ page }) => {
    await open(page);
    await page.keyboard.press('KeyE');
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(true);

    await page.keyboard.press('KeyT'); // would take off
    await page.keyboard.press('ArrowDown'); // moves in the list; does not fly backward
    await page.keyboard.press('Escape');

    await expect(menu(page)).toBeHidden();
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(false);
    expect((await state(page))?.phase).toBe('motorsOff');
    expect((await world(page))?.menuOpen).toBe(false);
  });

  test('the arrow keys go down the list and round to the top again', async ({ page }) => {
    await open(page);
    await page.keyboard.press('KeyE');

    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'hills')).toHaveClass(/is-highlighted/);
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'mountains')).toHaveClass(/is-highlighted/);
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'ocean')).toHaveClass(/is-highlighted/);
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'beach')).toHaveClass(/is-highlighted/);
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'city')).toHaveClass(/is-highlighted/);
    // That was the last one: down goes round to the top again, and up from there back.
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'test')).toHaveClass(/is-highlighted/);
    await page.keyboard.press('ArrowUp');
    await expect(row(page, 'city')).toHaveClass(/is-highlighted/);
  });

  test('Enter, a number or a click chooses a place and loads it', async ({ page }) => {
    await open(page, '?paused=1');
    const flyAway = async (): Promise<void> => {
      await page.evaluate(() => window.__sim?.reset({ height: 12 }));
      expect((await state(page))?.phase).toBe('flying');
    };

    await flyAway();
    await page.keyboard.press('KeyE');
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeHidden();
    await expect.poll(async () => (await state(page))?.phase).toBe('motorsOff');

    await flyAway();
    await page.keyboard.press('KeyE');
    await page.keyboard.press('Digit1');
    await expect.poll(async () => (await state(page))?.phase).toBe('motorsOff');

    await flyAway();
    await page.locator('#world-label').click(); // the label opens the list as well
    await row(page, 'test').click();
    await expect(menu(page)).toBeHidden();
    await expect.poll(async () => (await state(page))?.phase).toBe('motorsOff');

    // It was paused before the list was opened, and it still is.
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(true);
    expect((await world(page))?.status).toBe('ready');
  });

  test('a number that no place has does nothing', async ({ page }) => {
    await open(page);
    await page.keyboard.press('KeyE');

    await page.keyboard.press('Digit7');

    await expect(menu(page)).toBeVisible();
    expect((await world(page))?.id).toBe('test');
  });

  test('going to the mountains and back, three times, leaves nothing behind', async ({ page }) => {
    test.setTimeout(300_000); // land, a lake and thousands of trees, drawn without a graphics card
    await open(page, '?paused=1');
    await fly(page, 0.2, { buttons: { takeoffLand: true } });
    const before = (await world(page))?.memory;

    for (let trip = 1; trip <= 3; trip++) {
      expect(await page.evaluate(() => window.__sim?.setEnvironment('mountains'))).toBe(true);
      const mountains = await world(page);
      expect(mountains).toMatchObject({ id: 'mountains', status: 'ready' });
      expect(mountains?.memory.geometries).toBeGreaterThan((before?.geometries ?? 0) + 30);
      expect(mountains?.stats.trees).toBeGreaterThan(3000);

      expect(await page.evaluate(() => window.__sim?.setEnvironment('test'))).toBe(true);
      expect((await world(page))?.memory, `after trip ${trip}`).toEqual(before);
    }
  });

  test('going to the ocean and back, three times, leaves nothing behind', async ({ page }) => {
    test.setTimeout(300_000); // islands, the sea, a ship and trees, drawn without a graphics card
    await open(page, '?paused=1');
    await fly(page, 0.2, { buttons: { takeoffLand: true } });
    const before = (await world(page))?.memory;

    for (let trip = 1; trip <= 3; trip++) {
      expect(await page.evaluate(() => window.__sim?.setEnvironment('ocean'))).toBe(true);
      const ocean = await world(page);
      expect(ocean).toMatchObject({ id: 'ocean', status: 'ready' });
      expect(ocean?.memory.geometries).toBeGreaterThan((before?.geometries ?? 0) + 60);
      // The sea's depth and grain, on top of what the land needs.
      expect(ocean?.memory.textures).toBeGreaterThan((before?.textures ?? 0) + 1);
      expect(ocean?.stats.buoys).toBe(5);
      // Asking the graphics card for a wave makes one more thing that has to go again.
      const ship = { x: Number(ocean?.stats.shipX) + 80, z: Number(ocean?.stats.shipZ) };
      const wave = await page.evaluate((spot) => window.__sim?.getWater([spot]), ship);
      expect(wave?.[0]?.drawn).not.toBeNull();

      expect(await page.evaluate(() => window.__sim?.setEnvironment('test'))).toBe(true);
      expect((await world(page))?.memory, `after trip ${trip}`).toEqual(before);
    }
  });

  test('going to the beach and back, twice, leaves nothing behind', async ({ page }) => {
    test.setTimeout(300_000); // a shore, the sea, a pier and palms, drawn without a graphics card
    await open(page, '?paused=1');
    await fly(page, 0.2, { buttons: { takeoffLand: true } });
    const before = (await world(page))?.memory;

    for (let trip = 1; trip <= 2; trip++) {
      expect(await page.evaluate(() => window.__sim?.setEnvironment('beach'))).toBe(true);
      const beach = await world(page);
      expect(beach).toMatchObject({ id: 'beach', status: 'ready' });
      expect(beach?.memory.geometries).toBeGreaterThan((before?.geometries ?? 0) + 60);
      // The sea's depth and grain, on top of what the land needs.
      expect(beach?.memory.textures).toBeGreaterThan((before?.textures ?? 0) + 1);
      expect(beach?.stats.umbrellas).toBeGreaterThan(30);
      // Asking the graphics card for a wave makes one more thing that has to go again.
      const wave = await page.evaluate(() => window.__sim?.getWater([{ x: 0, z: 300 }]));
      expect(wave?.[0]?.drawn).not.toBeNull();

      expect(await page.evaluate(() => window.__sim?.setEnvironment('test'))).toBe(true);
      expect((await world(page))?.memory, `after trip ${trip}`).toEqual(before);
    }
  });

  test('going to the city and back, twice, leaves nothing behind', async ({ page }) => {
    test.setTimeout(300_000); // streets, thousands of buildings and a river, drawn without a graphics card
    await open(page, '?paused=1');
    await fly(page, 0.2, { buttons: { takeoffLand: true } });
    const before = (await world(page))?.memory;

    for (let trip = 1; trip <= 2; trip++) {
      expect(await page.evaluate(() => window.__sim?.setEnvironment('city'))).toBe(true);
      const city = await world(page);
      expect(city).toMatchObject({ id: 'city', status: 'ready' });
      expect(city?.memory.geometries).toBeGreaterThan((before?.geometries ?? 0) + 40);
      // The windows of three kinds of wall, the streets, the river's depth and grain.
      expect(city?.memory.textures).toBeGreaterThan((before?.textures ?? 0) + 5);
      expect(city?.stats.buildings).toBeGreaterThan(800);
      expect(city?.stats.houses).toBeGreaterThan(2000);
      // Asking the graphics card for a wave makes one more thing that has to go again.
      const river = { x: 150, z: Number(city?.stats.riverZ) };
      const wave = await page.evaluate((spot) => window.__sim?.getWater([spot]), river);
      expect(wave?.[0]?.drawn).not.toBeNull();

      expect(await page.evaluate(() => window.__sim?.setEnvironment('test'))).toBe(true);
      expect((await world(page))?.memory, `after trip ${trip}`).toEqual(before);
    }
  });

  test('choosing the hills loads them and puts the aircraft on their landing pad', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await open(page);
    await page.keyboard.press('KeyE');

    await page.keyboard.press('Digit2');

    await expect(menu(page)).toBeHidden();
    await expect(page.locator('#world-label')).toHaveText('Hills · E to change', {
      timeout: 60_000,
    });
    await expect(page.locator('#loading-screen')).toBeHidden();
    const now = await state(page);
    expect(now).toMatchObject({ phase: 'motorsOff', x: 0, z: 0, onGround: true });
    expect(now?.y).toBe(now?.groundY);
    expect(now?.y).not.toBe(0); // the pad is wherever the land is
  });
});

test.describe('obstacles on the test field', () => {
  test('flying into the cube is a crash, and the aircraft is put back at the start', async ({
    page,
  }) => {
    // With the obstacle sensors off: they would stop the aircraft in front of the cube.
    await open(page, '?paused=1&avoid=off');
    await page.evaluate(() => window.__sim?.reset({ height: 2.5 }));
    // The cube stands 14 m east and 26 m north of the start.
    await fly(page, 2, { roll: 1 });
    await fly(page, 3);
    const beside = await state(page);
    expect(beside?.x).toBeGreaterThan(12);
    expect(beside?.x).toBeLessThan(16.2);

    await flyUntil(page, 'crashed', 8, { pitch: 0.6 });
    const wreck = await fly(page, 1.5); // time to fall and come to rest

    expect(wreck).toMatchObject({ phase: 'crashed', y: 0, onGround: true });
    expect(wreck?.z).toBeGreaterThan(-24.3); // in front of the cube, not inside it
    expect(wreck?.z).toBeLessThan(-23);
    expect(wreck?.roll).toBeGreaterThan(0.3); // lying tipped over
    await expect(toasts(page)).toHaveText(['Crashed']);
    await expect(toasts(page).first()).toHaveClass(/is-warning/);
    await expect(page.locator('#flight-status')).toHaveText(
      'Crashed · back at the start in a moment',
    );

    await flyUntil(page, 'motorsOff', 5);

    expect(await state(page)).toMatchObject({ phase: 'motorsOff', x: 0, y: 0, z: 0, roll: 0 });
    await expect(toasts(page).last()).toHaveText('Back at the start');
    await expect(page.locator('#flight-status')).toContainText('Motors off');
  });

  test('the platform can be landed on, and the display shows its height', async ({ page }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.reset({ height: 8 }));
    // The platform is 18 m east and 9 m north, and 1.5 m high.
    let now = await fly(page, 0.1);
    for (let i = 0; i < 20; i++) {
      const east = Math.max(-1, Math.min(1, (18 - (now?.x ?? 0)) / 6));
      const north = Math.max(-1, Math.min(1, ((now?.z ?? 0) + 9) / 6));
      now = await fly(page, 0.5, { roll: east, pitch: north, mode: 'C' });
    }
    await fly(page, 3);
    const above = await state(page);
    expect(Math.abs((above?.x ?? 0) - 18)).toBeLessThan(2);
    expect(Math.abs((above?.z ?? 0) + 9)).toBeLessThan(2);
    expect(above?.groundY).toBe(1.5);

    await fly(page, 0.1, { buttons: { takeoffLand: true } });
    await flyUntil(page, 'motorsOff', 15, {}, 1);

    expect(await state(page)).toMatchObject({
      phase: 'motorsOff',
      y: 1.5,
      onGround: true,
      roll: 0,
    });
    await expect(page.locator('#hud [data-hud="height"]')).toHaveText('1.5');
    await expect(toasts(page).last()).toHaveText('Landed · motors off');
  });

  test('coming down by hand is slowed near the ground and ends in a gentle landing', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.reset({ height: 40 }));

    const high = await fly(page, 3, { throttle: -1 });
    expect(high?.vy).toBeLessThan(-5.5);

    const down = await fly(page, 12, { throttle: -1 });
    expect(down).toMatchObject({ y: 0, onGround: true, roll: 0 });
    expect(down?.phase).not.toBe('crashed');
  });
});
