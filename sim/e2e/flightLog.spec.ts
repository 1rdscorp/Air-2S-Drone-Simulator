import { readFile } from 'node:fs/promises';
import { type Download, expect, type Locator, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 120_000,
  });
}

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

/** Presses the take-off / landing button and flies on until the motors have stopped. */
const land = (page: Page) =>
  page.evaluate(() => {
    const sim = window.__sim;
    if (!sim) {
      return null;
    }
    sim.setControls({ buttons: { takeoffLand: true } });
    sim.step(4);
    sim.setControls({});
    for (let i = 0; i < 60 && sim.getState().phase !== 'motorsOff'; i++) {
      sim.step(120);
    }
    sim.step(2);
    return sim.getState().phase;
  });

const map = (page: Page) => page.evaluate(() => window.__sim?.getMap());
const log = (page: Page) => page.evaluate(() => window.__sim?.getFlightLog());
const replay = (page: Page) => page.evaluate(() => window.__sim?.getReplay());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());
const draw = (page: Page) => page.evaluate(() => window.__sim?.step(0));

const minimap = (page: Page): Locator => page.locator('#minimap');
const label = (page: Page): Locator => page.locator('#map-label');
const list = (page: Page): Locator => page.locator('#flight-log');
const bar = (page: Page): Locator => page.locator('#replay-bar');
const toasts = (page: Page): Locator => page.locator('.hud-toast');

/** The colour of the map at a spot, as shares of its width and height: [red, green, blue]. */
const colourAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([shareX, shareY]) => {
      const canvas = document.querySelector<HTMLCanvasElement>('#minimap');
      const context = canvas?.getContext('2d');
      if (!canvas || !context) {
        return [0, 0, 0];
      }
      const data = context.getImageData(
        Math.round(canvas.width * (shareX ?? 0)),
        Math.round(canvas.height * (shareY ?? 0)),
        1,
        1,
      ).data;
      return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
    },
    [x, y],
  );

const textOf = async (download: Download): Promise<string> => {
  const path = await download.path();
  return readFile(path, 'utf8');
};

/** A short flight on the test field: up from a hover, north, and down again. */
async function shortFlight(page: Page): Promise<void> {
  await page.evaluate(() => window.__sim?.reset({ height: 12 }));
  await fly(page, 6, { pitch: 1 });
  await fly(page, 3, { yaw: 1 });
  await fly(page, 2);
  expect(await land(page)).toBe('motorsOff');
}

test.describe('the map', () => {
  test.describe.configure({ timeout: 180_000 });

  test('shows the aircraft, the home point and the way flown, north up', async ({ page }) => {
    await open(page, '?paused=1');
    await expect(minimap(page)).toBeVisible();
    await expect(minimap(page)).toHaveAttribute('data-map', 'small');
    await expect(label(page)).toHaveText('Map: small · Tab to change · Log: 0 flights · / to open');
    await draw(page);
    // Before the motors have run there is no home point and nothing was flown.
    let shown = await map(page);
    expect(shown).toMatchObject({ mode: 'small', home: null, goal: null, trackPoints: 0 });
    expect(shown?.size).toBe(168);
    expect(shown?.aircraft).toEqual({ x: 84, y: 84 });
    expect(shown?.halfSpan).toBe(100);

    // Some eighty metres north: the home point lies below the middle, the way flown leads to it.
    await page.evaluate(() => window.__sim?.reset({ height: 15 }));
    const flown = await fly(page, 8, { pitch: 1 });
    await draw(page);
    shown = await map(page);
    const metres = -(flown?.z ?? 0);
    expect(metres).toBeGreaterThan(50);
    expect(shown?.aircraft).toEqual({ x: 84, y: 84 });
    expect(shown?.home?.x).toBeCloseTo(84, 0);
    // The map shows more by itself, so that the home point is well inside it.
    expect(shown?.halfSpan).toBe(200);
    expect(shown?.home?.y).toBeCloseTo(84 + (metres / 200) * 84, 0);
    expect(shown?.home?.outside).toBe(false);
    expect(shown?.trackPoints).toBeGreaterThan(70);
    // The home point is drawn in the pilot's yellow, the way flown in orange.
    const home = await colourAt(page, 0.5, (shown?.home?.y ?? 0) / 168 - 0.02);
    expect(home[0]).toBeGreaterThan(200);
    expect(home[2]).toBeLessThan(160);

    // Further than the map reaches: it shows more, and the home point is on it again.
    await fly(page, 6, { pitch: 1, mode: 'S' });
    await draw(page);
    shown = await map(page);
    expect(shown?.halfSpan).toBe(400);
    expect(shown?.home?.outside).toBe(false);
  });

  test('shows the land: the obstacles of the test field, water and sand on the beach', async ({
    page,
  }) => {
    await open(page, '?paused=1&map=large');
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    await draw(page);
    let shown = await map(page);
    expect(shown).toMatchObject({ mode: 'large', painting: false });
    expect(shown?.image).toEqual({ centreX: 0, centreZ: 0, half: 160 });
    // The platform stands 18 m east and 9 m north of the start: a level top, light grey.
    const platform = await colourAt(page, 0.5 + 18 / 200, 0.5 - 9 / 200);
    const grass = await colourAt(page, 0.5 - 40 / 200, 0.5 + 40 / 200);
    expect(Math.min(...platform)).toBeGreaterThan(140);
    expect(grass[1]).toBeGreaterThan(grass[0] ?? 0);
    expect(grass[1]).toBeGreaterThan(grass[2] ?? 0);

    // On the beach the sea lies to the south, with sand between it and the start.
    await page.evaluate(() => window.__sim?.setEnvironment('beach'));
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    await draw(page);
    shown = await map(page);
    expect(shown?.painting).toBe(false);
    const sea = await colourAt(page, 0.3, 0.92);
    const sand = await colourAt(page, 0.3, 0.6);
    expect(sea[2]).toBeGreaterThan(sea[0] ?? 0);
    expect(sand[0]).toBeGreaterThan(sand[2] ?? 0);
    expect(sand[0]).toBeGreaterThan(170);
  });

  test('is changed with the Tab key, kept, hidden in the clean view and set in the address', async ({
    page,
  }) => {
    await open(page);
    await expect(minimap(page)).toHaveAttribute('data-map', 'small');
    const small = await minimap(page).boundingBox();
    expect(small?.width).toBe(170);

    await page.keyboard.press('Tab');
    await expect(minimap(page)).toHaveAttribute('data-map', 'large');
    await expect(toasts(page)).toContainText(['Map: large']);
    await expect(label(page)).toContainText('Map: large');
    const large = await minimap(page).boundingBox();
    expect(large?.width).toBeGreaterThan(400);

    // The clean view has nothing on top of the picture.
    await page.keyboard.press('KeyU');
    await expect(minimap(page)).toBeHidden();
    await page.keyboard.press('KeyU');
    await expect(minimap(page)).toBeVisible();

    await page.keyboard.press('Tab');
    await expect(minimap(page)).toBeHidden();
    await expect(label(page)).toContainText('Map: off');

    // The choice is kept: off it is when the page is opened again.
    await open(page);
    await expect(label(page)).toContainText('Map: off');
    await expect(minimap(page)).toBeHidden();
    await page.keyboard.press('Tab');
    await expect(minimap(page)).toHaveAttribute('data-map', 'small');

    // The address overrules what was chosen.
    await open(page, '?map=large');
    await expect(minimap(page)).toHaveAttribute('data-map', 'large');
  });

  test('shows the next goal of a training mission', async ({ page }) => {
    await open(page, '?paused=1&mission=first');
    await draw(page);
    // The first goal is the take-off, which is nowhere.
    expect((await map(page))?.goal).toBeNull();
    // In a hover the take-off counts: the next goal is the marker above the pad.
    // Begun 30 m to the west, the goal lies to the right of the middle.
    await page.evaluate(() => window.__sim?.reset({ height: 3, x: -30, z: 0 }));
    await fly(page, 0.5);
    await draw(page);
    const shown = await map(page);
    expect(shown?.goal?.x).toBeCloseTo(84 + (30 / 100) * 84, 0);
    expect(shown?.goal?.y).toBeCloseTo(84, 0);
    // Its mark is green.
    const goal = await colourAt(page, (shown?.goal?.x ?? 0) / 168, (shown?.goal?.y ?? 0) / 168);
    expect(goal[1]).toBeGreaterThan(goal[0] ?? 0);
  });
});

test.describe('the flight log', () => {
  test.describe.configure({ timeout: 240_000 });

  test('writes a flight down, lists it, keeps it and saves it as a file', async ({ page }) => {
    await open(page, '?paused=1');
    expect(await log(page)).toEqual({ recording: false, seconds: 0, points: 0, flights: [] });

    await page.evaluate(() => window.__sim?.reset({ height: 12 }));
    await fly(page, 6, { pitch: 1 });
    const during = await log(page);
    expect(during).toMatchObject({ recording: true, flights: [] });
    expect(during?.seconds).toBeCloseTo(6, 1);
    expect(during?.points).toBe(60);

    // The list says that the flight is still being flown.
    await page.keyboard.press('Slash');
    await expect(list(page)).toBeVisible();
    await expect(list(page).locator('[data-log="now"]')).toContainText('0:06 so far');
    await expect(list(page).locator('.fl-empty')).toContainText('No flights yet');
    await expect(list(page).locator('[data-log="replay"]')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();

    await fly(page, 3, { yaw: 1 });
    const end = await fly(page, 2);
    expect(await land(page)).toBe('motorsOff');
    const after = await log(page);
    expect(after).toMatchObject({ recording: false, points: 0 });
    expect(after?.flights).toHaveLength(1);
    const [flight] = after?.flights ?? [];
    expect(flight).toMatchObject({ place: 'test', mission: null, end: 'landed', kept: true });
    expect(flight?.seconds).toBeGreaterThan(13);
    expect(flight?.seconds).toBeLessThan(30);
    expect(flight?.maxHeight).toBeCloseTo(12, 0);
    expect(flight?.farthest).toBeCloseTo(Math.hypot(end?.x ?? 0, end?.z ?? 0), 0);
    expect(flight?.distance).toBeGreaterThan((flight?.farthest ?? 0) + 11);
    expect(flight?.maxSpeed).toBeGreaterThan(8);
    await expect(label(page)).toContainText('Log: 1 flight ·');

    // The list: one row, with the place and the numbers of the flight.
    await label(page).click();
    await expect(list(page)).toBeVisible();
    const row = list(page).locator('.wm-row');
    await expect(row).toHaveCount(1);
    await expect(row.locator('.wm-name')).toContainText('· Test Field');
    await expect(row.locator('.wm-summary')).toContainText(
      /^0:\d\d · \d+ m flown · up to 12 m high/,
    );
    await expect(row.locator('.wm-summary')).toContainText('landed');

    // Saved as a flight file, and as a table.
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('KeyS')]);
    expect(file.suggestedFilename()).toMatch(/^Air2S-flight-\d{8}-\d{6}\.json$/);
    const saved = JSON.parse(await textOf(file)) as {
      app: string;
      kind: string;
      summary: { id: string };
      samples: number[][];
    };
    expect(saved).toMatchObject({ app: 'air2s-sim', kind: 'flight', version: 1 });
    expect(saved.summary.id).toBe(flight?.id);
    expect(saved.samples.length).toBeGreaterThan(130);
    await expect(list(page).locator('[data-log="note"]')).toContainText('Saved as a flight file');

    const [table] = await Promise.all([
      page.waitForEvent('download'),
      list(page).locator('[data-log="table"]').click(),
    ]);
    expect(table.suggestedFilename()).toMatch(/^Air2S-flight-\d{8}-\d{6}\.csv$/);
    const lines = (await textOf(table)).trimEnd().split('\n');
    expect(lines[0]).toMatch(/^time_s,east_m,north_m,height_m,heading_deg,/);
    expect(lines).toHaveLength(saved.samples.length + 1);
    // It began in a hover 12 m above the home point.
    expect(lines[1]).toMatch(/^0\.00,0\.00,0\.00,12\.00,0\.0,/);
    await page.keyboard.press('Escape');

    // The flight is still there, track and all, when the page is opened again.
    await open(page, '?paused=1');
    expect((await log(page))?.flights).toEqual(after?.flights);

    // Taken out of the log, and a file opened: the flight is back.
    await page.keyboard.press('Slash');
    await page.keyboard.press('Delete');
    await expect(list(page).locator('.wm-row')).toHaveCount(0);
    expect((await log(page))?.flights).toEqual([]);
    await list(page)
      .locator('[data-log="file"]')
      .setInputFiles({
        name: 'holiday.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{"photos": 12}'),
      });
    await expect(list(page).locator('[data-log="note"]')).toHaveText(
      'That is not a flight file of this simulator',
    );
    await list(page)
      .locator('[data-log="file"]')
      .setInputFiles({
        name: file.suggestedFilename(),
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(saved)),
      });
    await expect(list(page).locator('[data-log="note"]')).toContainText('Flight added');
    await expect(list(page).locator('.wm-row')).toHaveCount(1);
    expect((await log(page))?.flights).toEqual(after?.flights);
  });

  test('counts a flight that is put back at the start, and one that crashed', async ({ page }) => {
    await open(page, '?paused=1&avoid=off');
    await page.evaluate(() => window.__sim?.reset({ height: 20 }));
    await fly(page, 4, { pitch: 1 });
    // Backspace: the flight is over.
    await page.keyboard.press('Backspace');
    expect((await log(page))?.flights.map((flight) => flight.end)).toEqual(['reset']);

    // The motors cut in the air: it falls, and is put back.
    await page.evaluate(() => window.__sim?.reset({ height: 20 }));
    await fly(page, 2);
    await fly(page, 4, { throttle: -1, yaw: -1, roll: 1, pitch: -1 });
    expect((await state(page))?.phase).toBe('crashed');
    await fly(page, 6);
    expect((await state(page))?.phase).toBe('motorsOff');
    const flights = (await log(page))?.flights ?? [];
    expect(flights.map((flight) => flight.end)).toEqual(['crashed', 'reset']);
    expect(flights[0]?.maxHeight).toBeCloseTo(20, 0);

    // Motors that only ran on the ground are not a flight.
    await fly(page, 3, { throttle: -1, yaw: -1, roll: 1, pitch: -1 });
    expect((await state(page))?.phase).toBe('idle');
    await fly(page, 5, { throttle: -1 });
    expect((await state(page))?.phase).toBe('motorsOff');
    expect((await log(page))?.flights).toHaveLength(2);
  });
});

test.describe('the replay of a flight', () => {
  test.describe.configure({ timeout: 300_000 });

  test('plays a flight back with the free camera, and gives everything back afterwards', async ({
    page,
  }) => {
    await open(page, '?paused=1&camera=fpv');
    await shortFlight(page);
    const landed = await state(page);
    const [flight] = (await log(page))?.flights ?? [];
    expect(await replay(page)).toMatchObject({ active: false, id: null, pose: null });

    // Chosen in the list with its number.
    await page.keyboard.press('Slash');
    await page.keyboard.press('Digit1');
    await expect(bar(page)).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/replaying/);
    await expect(page.locator('#status-badge')).toHaveText('Replay');
    await expect(page.locator('#hud')).toBeHidden();
    await expect(page.locator('#flight-status')).toBeHidden();
    await expect(bar(page).locator('[data-replay="title"]')).toContainText('· Test Field');
    await expect(page.locator('#camera-label')).toContainText('Free camera');
    const playing = await replay(page);
    expect(playing).toMatchObject({ active: true, id: flight?.id, playing: true, speed: 1 });
    expect(playing?.duration).toBeCloseTo(flight?.seconds ?? 0, 1);

    // It runs by itself, in real time.
    await expect
      .poll(async () => (await replay(page))?.time ?? 0, { timeout: 120_000 })
      .toBeGreaterThan(1);
    // Space stops it; the arrow keys skip five seconds.
    await page.keyboard.press('Space');
    await expect(bar(page)).toHaveAttribute('data-state', 'stopped');
    const stopped = (await replay(page))?.time ?? 0;
    await page.waitForTimeout(1500);
    expect((await replay(page))?.time).toBe(stopped);
    await page.keyboard.press('ArrowRight');
    expect((await replay(page))?.time).toBeCloseTo(stopped + 5, 6);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    expect((await replay(page))?.time).toBe(0);
    await page.keyboard.press('Equal');
    await expect(bar(page).locator('[data-replay="speed"]')).toHaveText('2×');
    await page.keyboard.press('Minus');
    await page.keyboard.press('Minus');
    await expect(bar(page).locator('[data-replay="speed"]')).toHaveText('0.5×');

    // At its start the aircraft hovers 12 m over the start; at its end it stands where it landed.
    await page.evaluate(() => window.__sim?.setReplay({ time: 0 }));
    expect((await replay(page))?.pose).toMatchObject({ x: 0, y: 12, z: 0, phase: 'flying' });
    await expect(bar(page).locator('[data-replay="numbers"]')).toHaveText(
      'Height 12 m · Speed 0.0 m/s · From home 0 m · Battery 100 %',
    );
    await page.evaluate(() => window.__sim?.setReplay({ time: 6 }));
    const middle = (await replay(page))?.pose;
    expect(middle?.z).toBeLessThan(-30);
    expect(middle?.y).toBeCloseTo(12, 0);
    // The camera is with the aircraft that is played, not with the one that waits.
    const camera = await page.evaluate(() => window.__sim?.getCamera());
    expect(camera?.mode).toBe('free');
    expect(
      Math.hypot(
        (camera?.position[0] ?? 0) - (middle?.x ?? 0),
        (camera?.position[2] ?? 0) - (middle?.z ?? 0),
      ),
    ).toBeLessThan(3);
    // The map shows the whole way, and how much of it lies behind.
    const shown = await map(page);
    expect(shown?.trackPoints).toBeGreaterThan(130);
    expect(shown?.home?.y).toBeGreaterThan(100);

    await page.evaluate(() => window.__sim?.setReplay({ time: 9999 }));
    const last = (await replay(page))?.pose;
    expect(last?.x).toBeCloseTo(landed?.x ?? 0, 1);
    expect(last?.z).toBeCloseTo(landed?.z ?? 0, 1);
    expect(last?.y).toBeCloseTo(0, 1);
    expect(last?.phase).toBe('motorsOff');
    await expect(bar(page).locator('[data-replay="clock"]')).toHaveText(/^(0:\d\d) \/ \1$/);

    // The view can be changed; nothing else can: no flying, no list of places.
    await page.keyboard.press('KeyV');
    await expect(page.locator('#camera-label')).toContainText('Chase camera');
    await page.keyboard.press('KeyE');
    await expect(page.locator('#world-menu')).toBeHidden();
    await page.keyboard.press('KeyT');
    await page.waitForTimeout(300);
    expect((await state(page))?.phase).toBe('motorsOff');

    // Esc: back to flying, with the view that was chosen before, the aircraft at the start.
    await page.keyboard.press('Escape');
    await expect(bar(page)).toBeHidden();
    await expect(page.locator('body')).not.toHaveClass(/replaying/);
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#camera-label')).toContainText('Drone camera');
    await expect(page.locator('#status-badge')).toHaveText('Paused');
    expect(await replay(page)).toMatchObject({ active: false, pose: null });
    expect(await state(page)).toMatchObject({ phase: 'motorsOff', x: 0, z: 0 });
    // Watching is not flying: the log still has the one flight.
    expect((await log(page))?.flights).toHaveLength(1);
  });

  test('is played in the place and at the hour it was flown, and both are given back', async ({
    page,
  }) => {
    await open(page, '?paused=1&time=7&weather=hazy');
    await shortFlight(page);
    const [flight] = (await log(page))?.flights ?? [];

    // Another place, another hour, other weather, and a flight under way there.
    await page.evaluate(() => window.__sim?.setEnvironment('hills'));
    await page.evaluate(() => {
      window.__sim?.setTime(18);
      window.__sim?.setWeather('overcast');
      window.__sim?.reset({ height: 30 });
    });
    await fly(page, 4, { pitch: 1 });

    expect(await page.evaluate((id) => window.__sim?.startReplay(id), flight?.id ?? '')).toBe(true);
    const during = await page.evaluate(() => ({
      place: window.__sim?.getWorld().id,
      hour: window.__sim?.getSky().hour,
      weather: window.__sim?.getWeather().id,
      paused: window.__sim?.paused,
    }));
    expect(during).toEqual({ place: 'test', hour: 7, weather: 'hazy', paused: true });
    // The flight in the hills ended when the replay began, and is in the log.
    const flights = (await log(page))?.flights ?? [];
    expect(flights.map((entry) => [entry.place, entry.end])).toEqual([
      ['hills', 'reset'],
      ['test', 'landed'],
    ]);

    await page.evaluate(() => window.__sim?.stopReplay());
    const after = await page.evaluate(() => ({
      place: window.__sim?.getWorld().id,
      hour: window.__sim?.getSky().hour,
      weather: window.__sim?.getWeather().id,
      paused: window.__sim?.paused,
      phase: window.__sim?.getState().phase,
    }));
    expect(after).toEqual({
      place: 'hills',
      hour: 18,
      weather: 'overcast',
      paused: true,
      phase: 'motorsOff',
    });

    // Choosing a place while a flight is watched ends the replay as well.
    expect(await page.evaluate((id) => window.__sim?.startReplay(id), flight?.id ?? '')).toBe(true);
    await page.evaluate(() => window.__sim?.setEnvironment('test'));
    expect(await replay(page)).toMatchObject({ active: false });
    await expect(bar(page)).toBeHidden();
    expect(await page.evaluate(() => window.__sim?.getSky().hour)).toBe(18);
  });
});
