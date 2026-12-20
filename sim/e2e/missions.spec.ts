import { expect, type Locator, type Page, test } from '@playwright/test';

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
  buttons?: { takeoffLand?: boolean; shutter?: boolean };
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

interface Spot {
  x: number;
  y: number;
  z: number;
}

/**
 * Flies to a spot with the sticks, as a pilot would: the nose towards it, forward, slower
 * the nearer it is, climbing on the way. Returns how far from the spot it ended.
 */
const flyTo = (page: Page, target: Spot, within = 1.2) =>
  page.evaluate(
    ({ target, within }) => {
      const sim = window.__sim;
      if (!sim) {
        return Infinity;
      }
      const limit = (value: number): number => Math.max(-1, Math.min(1, value));
      let left = Infinity;
      for (let i = 0; i < 300; i++) {
        const state = sim.getState();
        const dx = target.x - state.x;
        const dz = target.z - state.z;
        const dy = target.y - state.y;
        const flat = Math.hypot(dx, dz);
        left = Math.hypot(flat, dy);
        if (left < within) {
          break;
        }
        const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
        const turn = ((((bearing - state.headingDeg + 540) % 360) + 360) % 360) - 180;
        const aligned = Math.abs(turn) < 12 || flat <= 1.5;
        const rad = (turn * Math.PI) / 180;
        const want = Math.min(1, flat / 25 + 0.04);
        sim.setControls({
          pitch: aligned ? want * Math.cos(rad) : 0,
          roll: aligned ? want * Math.sin(rad) : 0,
          yaw: flat > 1.5 ? limit(turn / 30) : 0,
          throttle: limit(dy / 4),
        });
        sim.step(flat < 8 ? 15 : 40);
      }
      sim.setControls({});
      return left;
    },
    { target, within },
  );

/** Turns the nose to a spot, on the spot. Returns how many degrees it ended off it. */
const turnTo = (page: Page, target: { x: number; z: number }) =>
  page.evaluate((target) => {
    const sim = window.__sim;
    if (!sim) {
      return Infinity;
    }
    let off = Infinity;
    for (let i = 0; i < 80; i++) {
      const state = sim.getState();
      const bearing = (Math.atan2(target.x - state.x, -(target.z - state.z)) * 180) / Math.PI;
      off = ((((bearing - state.headingDeg + 540) % 360) + 360) % 360) - 180;
      if (Math.abs(off) < 0.5 && i > 0) {
        break;
      }
      sim.setControls({ yaw: Math.max(-1, Math.min(1, off / 25)) });
      sim.step(15);
    }
    sim.setControls({});
    sim.step(120);
    return Math.abs(off);
  }, target);

/** Presses the take-off / landing button and flies on until the aircraft is in `phase`. */
async function pressUntil(page: Page, phase: 'flying' | 'motorsOff'): Promise<void> {
  await fly(page, 2 / 120, { buttons: { takeoffLand: true } });
  for (let i = 0; i < 40; i++) {
    if ((await fly(page, 1))?.phase === phase) {
      return;
    }
  }
  throw new Error(`The aircraft did not get to "${phase}"`);
}

const mission = (page: Page) => page.evaluate(() => window.__sim?.getMission());
const start = (
  page: Page,
  id: 'first' | 'gates' | 'pier' | 'wind' | 'lighthouse' | 'night' | null,
) => page.evaluate((asked) => window.__sim?.startMission(asked), id);
const part = (page: Page, name: string): Locator =>
  page.locator(`#mission-overlay [data-mission="${name}"]`);
const label = (page: Page): Locator => page.locator('#mission-label');
const menu = (page: Page): Locator => page.locator('#mission-menu');
const row = (page: Page, id: string): Locator => menu(page).locator(`[data-mission="${id}"]`);
const toasts = (page: Page): Locator => page.locator('#hud .hud-toast');

const STORAGE_KEY = 'air2s-sim.missions';
/** Sticks down and inwards: the motors stop, wherever the aircraft is. */
const STICK_COMMAND = { throttle: -1, yaw: 1, pitch: -1, roll: -1 };

test.describe('training missions on the test field (simulated time)', () => {
  test.setTimeout(300_000);

  test('key 0 lists the missions; the first one is flown from take-off to landing and scored', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    await expect(label(page)).toHaveText('Missions · 0 for the list');
    await expect(part(page, 'panel')).toBeHidden();
    expect(await mission(page)).toMatchObject({ id: null, status: 'none', markers: { count: 0 } });

    // The list: six missions and free flight, none flown yet.
    await page.keyboard.press('Digit0');
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).locator('.wm-row')).toHaveCount(7);
    await expect(menu(page).locator('.wm-name')).toHaveText([
      'First flight',
      'Gate course',
      'Pier landing',
      'Wind on the hills',
      'Lighthouse and ship',
      'Night landing in the city',
      'Free flight',
    ]);
    await expect(row(page, 'first').locator('.mm-best')).toHaveText('Not flown yet');
    expect((await mission(page))?.menuOpen).toBe(true);

    await page.keyboard.press('Digit1');
    await expect(menu(page)).toBeHidden();
    await expect.poll(async () => (await mission(page))?.status).toBe('ready');
    await expect(label(page)).toHaveText('Mission: First flight · 0 for the list');
    await expect(part(page, 'panel')).toBeVisible();
    await expect(part(page, 'name')).toHaveText('First flight');
    await expect(part(page, 'clock')).toHaveText('0:00');
    await expect(part(page, 'step')).toHaveText('Goal 1 of 4');
    await expect(part(page, 'goal')).toHaveText('Start the motors and take off');
    await expect(part(page, 'result')).toBeHidden();
    await expect(toasts(page).first()).toHaveText(
      'Take off, hold still in the two markers, then land on the pad again',
    );
    const begun = await mission(page);
    expect(begun?.goals.map((goal) => goal.kind)).toEqual(['takeOff', 'hover', 'hover', 'land']);
    // Two markers to hover in and the mark to land on.
    expect(begun?.markers).toEqual({ count: 3, visible: 3 });

    // The clock waits for the motors.
    await fly(page, 2);
    expect(await mission(page)).toMatchObject({ status: 'ready', seconds: 0 });

    await pressUntil(page, 'flying');
    const flying = await mission(page);
    expect(flying).toMatchObject({ status: 'running', goal: 1 });
    expect(flying?.seconds).toBeGreaterThan(1);
    await expect(part(page, 'step')).toHaveText('Goal 2 of 4');
    await expect(toasts(page).last()).toHaveText('Goal 1 of 4 reached');
    // The marker is straight above, out of the picture: the pointer is at its edge.
    await expect(part(page, 'pointer')).toBeVisible();
    expect(flying?.pointer?.inView).toBe(false);

    // Into the first marker, and stay: the panel counts the seconds down.
    const [, first, second, pad] = begun?.goals ?? [];
    if (first?.kind !== 'hover' || second?.kind !== 'hover' || pad?.kind !== 'land') {
      throw new Error('The first mission has other goals than expected');
    }
    expect(await flyTo(page, first, 1)).toBeLessThan(1);
    await fly(page, 2);
    await expect(part(page, 'goal')).toHaveText(/ · [1-4] s to go$/);
    expect((await mission(page))?.held).toBeGreaterThan(1);
    await fly(page, 4);
    expect((await mission(page))?.goal).toBe(2);
    expect((await mission(page))?.markers.visible).toBe(2);

    // The next one is ahead, in the picture, with its distance.
    const ahead = await mission(page);
    expect(ahead?.pointer?.inView).toBe(true);
    expect(ahead?.pointer?.distance).toMatch(/^2\d m$/);
    await expect(part(page, 'pointer')).toHaveAttribute('data-in-view', 'true');
    expect(await flyTo(page, second, 1)).toBeLessThan(1);
    await fly(page, 4.5);
    expect((await mission(page))?.goal).toBe(3);

    // Back over the pad, and down onto it.
    expect(await flyTo(page, { x: pad.x, y: pad.y + 5, z: pad.z }, 0.4)).toBeLessThan(0.4);
    await fly(page, 1.5);
    await pressUntil(page, 'motorsOff');
    await fly(page, 0.5);

    const done = await mission(page);
    expect(done).toMatchObject({ status: 'complete', goal: 4, failure: null, resultShown: true });
    expect(done?.result?.landingMiss).toBeLessThan(1);
    expect(done?.result?.score).toBeGreaterThanOrEqual(85);
    expect(done?.result?.stars).toBe(3);
    expect(done?.seconds).toBeLessThan(60);
    expect(done?.markers.visible).toBe(0);
    await expect(part(page, 'result')).toBeVisible();
    await expect(part(page, 'result')).toHaveAttribute('data-outcome', 'complete');
    await expect(part(page, 'result').locator('.mp-result-title')).toHaveText('Mission complete');
    await expect(part(page, 'stars')).toHaveText('★★★');
    await expect(part(page, 'score')).toHaveText(`${done?.result?.score} points`);
    await expect(part(page, 'result').locator('.mp-result-best')).toHaveText(
      'Your best flight of this mission',
    );
    await expect(part(page, 'result').locator('.mp-line-label')).toHaveText([
      'Every goal reached',
      'Time',
      'Landing',
    ]);
    await expect(part(page, 'pointer')).toBeHidden();
    // The clock stands still once the mission is over.
    const clock = await part(page, 'clock').textContent();
    await fly(page, 3);
    await expect(part(page, 'clock')).toHaveText(clock ?? '');

    // The best flight is kept in the browser and shown in the list, also after a reload.
    const kept = await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);
    expect(JSON.parse(kept ?? '{}')).toMatchObject({
      first: { score: done?.result?.score, stars: 3 },
    });
    await page.keyboard.press('Digit0');
    await expect(menu(page)).toBeVisible();
    await expect(row(page, 'first').locator('.mm-best')).toHaveText(
      new RegExp(`^★★★ ${done?.result?.score} points · 0:\\d\\d$`),
    );
    await expect(row(page, 'gates').locator('.mm-best')).toHaveText('Not flown yet');
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();

    await open(page, '?paused=1');
    expect((await mission(page))?.best.first?.score).toBe(done?.result?.score);
    await label(page).click();
    await expect(row(page, 'first').locator('.mm-best')).toContainText('★★★');
  });

  test('a gate counts when it is flown through; a crash fails the mission; Enter flies it again', async ({
    page,
  }) => {
    await open(page, '?mission=gates&paused=1');
    const begun = await mission(page);
    expect(begun).toMatchObject({ id: 'gates', place: 'test', status: 'ready', goal: 0 });
    expect(begun?.goals.map((goal) => goal.kind)).toEqual([
      'takeOff',
      'gate',
      'gate',
      'gate',
      'gate',
      'gate',
      'land',
    ]);
    expect(begun?.markers.count).toBe(6);
    await expect(label(page)).toHaveText('Mission: Gate course · 0 for the list');
    await expect(part(page, 'step')).toHaveText('Goal 1 of 7');

    await pressUntil(page, 'flying');
    const gate = begun?.goals[1];
    if (gate?.kind !== 'gate') {
      throw new Error('The gate course does not begin with a gate');
    }
    // To a spot in front of the ring: being near it is not enough.
    await flyTo(page, { x: gate.x, y: gate.y, z: gate.z + 8 }, 1.5);
    expect((await mission(page))?.goal).toBe(1);
    expect((await mission(page))?.pointer?.distance).toMatch(/^\d m$/);
    // And through it, between the two pillars.
    await flyTo(page, { x: gate.x, y: gate.y, z: gate.z - 8 }, 2);
    expect((await mission(page))?.goal).toBe(2);
    await expect(part(page, 'step')).toHaveText('Goal 3 of 7');
    await expect(toasts(page).last()).toHaveText('Goal 2 of 7 reached');

    // Up, the motors stopped in the air: the fall is a crash, and the mission is over.
    await fly(page, 5, { throttle: 1 });
    await fly(page, 2.5, STICK_COMMAND);
    await fly(page, 4);
    expect(await mission(page)).toMatchObject({
      status: 'failed',
      failure: 'crashed',
      goal: 2,
      result: null,
      resultShown: true,
    });
    await expect(part(page, 'result')).toBeVisible();
    await expect(part(page, 'result')).toHaveAttribute('data-outcome', 'failed');
    await expect(part(page, 'result').locator('.mp-result-title')).toHaveText('Mission failed');
    await expect(part(page, 'score')).toHaveText('The aircraft crashed');
    await expect(part(page, 'stars')).toBeHidden();
    await expect(part(page, 'pointer')).toBeHidden();
    // Nothing is saved for a mission that failed.
    expect(await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY)).toBeNull();

    // Enter: the same mission from the beginning, the aircraft back at the start.
    await page.keyboard.press('Enter');
    await expect(part(page, 'result')).toBeHidden();
    const again = await mission(page);
    expect(again).toMatchObject({ id: 'gates', status: 'ready', goal: 0, seconds: 0 });
    expect(again?.markers).toEqual({ count: 6, visible: 6 });
    const state = await fly(page, 0.1);
    expect(state).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(Math.hypot(state?.x ?? 9, state?.z ?? 9)).toBeLessThan(0.01);

    // Backspace is a new try too, once the mission runs.
    await pressUntil(page, 'flying');
    expect((await mission(page))?.status).toBe('running');
    await page.keyboard.press('Backspace');
    expect(await mission(page)).toMatchObject({ status: 'ready', goal: 0, seconds: 0 });

    // Free flight from the list: no mission, no markers, nothing on the picture.
    await page.keyboard.press('Digit0');
    await expect(row(page, 'gates')).toHaveClass(/is-current/);
    await page.keyboard.press('Digit7');
    await expect(menu(page)).toBeHidden();
    expect(await mission(page)).toMatchObject({ id: null, status: 'none', markers: { count: 0 } });
    await expect(label(page)).toHaveText('Missions · 0 for the list');
    await expect(part(page, 'panel')).toBeHidden();
    await expect(part(page, 'pointer')).toBeHidden();
  });

  test('a mission that takes too long is over, and Esc gives free flight back', async ({
    page,
  }) => {
    await open(page, '?mission=first&paused=1');
    await pressUntil(page, 'flying');
    // The first mission allows five minutes.
    await fly(page, 301);
    expect(await mission(page)).toMatchObject({ status: 'failed', failure: 'outOfTime' });
    await expect(part(page, 'score')).toHaveText('The time ran out');
    await expect(part(page, 'clock')).toHaveText('5:00');

    // Landing and taking off again puts the result away; the mission stays over.
    await pressUntil(page, 'motorsOff');
    await expect(part(page, 'result')).toBeVisible();
    await pressUntil(page, 'flying');
    await expect(part(page, 'result')).toBeHidden();
    expect(await mission(page)).toMatchObject({ status: 'failed', resultShown: false });
    await expect(part(page, 'step')).toHaveText('Mission failed');

    // Free flight is the last row of the list; the flight goes on.
    await page.keyboard.press('Digit0');
    await page.keyboard.press('Digit7');
    await expect(menu(page)).toBeHidden();
    expect(await mission(page)).toMatchObject({ id: null, status: 'none' });
    await expect(label(page)).toHaveText('Missions · 0 for the list');
    await expect(part(page, 'panel')).toBeHidden();
    expect((await fly(page, 0.1))?.phase).toBe('flying');
  });

  test('the markers are part of the view, but never of a photo, and they leave nothing behind', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    const memory = () => page.evaluate(() => window.__sim?.getWorld().memory);
    const hover = () => page.evaluate(() => window.__sim?.reset({ height: 4, x: -13.5, z: -6 }));
    // What the graphics card holds without a mission, with the aircraft flying.
    await hover();
    await fly(page, 0.1);
    const before = await memory();

    expect(await start(page, 'gates')).toBe(true);
    // The graphics card holds the markers that have been drawn so far.
    expect((await memory())?.geometries).toBeGreaterThan(before?.geometries ?? Infinity);

    // A hover in front of the first gate: the ring between the pillars is the next goal.
    await hover();
    await fly(page, 0.1);
    expect(await mission(page)).toMatchObject({ status: 'running', goal: 1 });
    await page.addStyleTag({
      content:
        '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
    });
    await page.evaluate(() => window.__sim?.step(0));
    await expect(page).toHaveScreenshot('mission-gate.png', { maxDiffPixels: 100 });

    // The same view without a mission is another picture: the ring is really drawn.
    const withRing = await page.screenshot();
    expect(await start(page, null)).toBe(false);
    await page.evaluate(() => window.__sim?.step(0));
    expect(Buffer.compare(withRing, await page.screenshot())).not.toBe(0);

    // Start and leave, again and again: the graphics card holds what it held at first.
    for (let i = 0; i < 6; i++) {
      await start(page, i % 2 ? 'gates' : 'first');
      await start(page, null);
      expect(await memory(), `after mission ${i + 1}`).toEqual(before);
    }
  });
});

test.describe('training missions in the other places (simulated time)', () => {
  // Heavy places, drawn in software: GitHub's machines take about six times as long.
  test.setTimeout(600_000);

  test('the pier and the hills: each mission sets its place, its light and its wind, and free flight gives them back', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    const around = () =>
      page.evaluate(() => {
        const sim = window.__sim;
        return {
          place: sim?.getWorld().id,
          hour: sim?.getSky().hour,
          weather: sim?.getWeather().id,
          wind: sim?.getWeather().wind.speed,
          maxHeight: sim?.getSignal().maxHeight,
        };
      });
    const before = await around();
    expect(before).toMatchObject({ place: 'test', hour: 10, weather: 'clear', maxHeight: 120 });

    // The pier of the Beach, in the light of the evening, with a little wind off the sea.
    expect(await start(page, 'pier')).toBe(true);
    const pier = await mission(page);
    expect(pier).toMatchObject({ id: 'pier', place: 'beach', status: 'ready', goal: 0 });
    const beach = await around();
    expect(beach).toMatchObject({ place: 'beach', weather: 'clear', wind: 3, maxHeight: 120 });
    expect(beach.hour).toBeGreaterThan(17);
    const head = await page.evaluate(() => window.__sim?.getWorld().stats);
    const mark = pier?.goals[pier.goals.length - 1];
    expect(mark).toMatchObject({
      kind: 'land',
      x: head?.pierHeadX,
      y: head?.pierDeck,
      z: head?.pierHeadZ,
    });
    expect(pier?.markers.count).toBe(3);
    await expect(label(page)).toHaveText('Mission: Pier landing · 0 for the list');
    await expect(page.locator('#world-label')).toContainText('Beach');

    // The hills, in a wind the aircraft warns of.
    expect(await start(page, 'wind')).toBe(true);
    expect(await mission(page)).toMatchObject({ id: 'wind', place: 'hills', status: 'ready' });
    expect(await around()).toMatchObject({ place: 'hills', hour: 15, weather: 'windy', wind: 10 });
    await pressUntil(page, 'flying');
    await fly(page, 3, { throttle: 1 });
    await fly(page, 6);
    expect((await page.evaluate(() => window.__sim?.getWeather()))?.level).toBe('high');
    expect((await mission(page))?.status).toBe('running');

    // Free flight: the place stays, the hour, the weather and the wind are the pilot's again.
    expect(await start(page, null)).toBe(false);
    expect(await mission(page)).toMatchObject({ id: null, status: 'none', markers: { count: 0 } });
    const after = await around();
    expect(after).toMatchObject({ place: 'hills', weather: 'clear', maxHeight: 120 });
    expect(after.hour).toBeCloseTo(10, 5);
    expect(after.wind).toBe(before.wind);

    // Choosing another place ends a mission, and gives the same things back.
    expect(await start(page, 'wind')).toBe(true);
    await page.evaluate(() => window.__sim?.setEnvironment('test'));
    expect(await mission(page)).toMatchObject({ id: null, status: 'none', markers: { count: 0 } });
    await expect(label(page)).toHaveText('Missions · 0 for the list');
    const home = await around();
    expect(home).toMatchObject({ place: 'test', weather: 'clear', wind: before.wind });
    expect(home.hour).toBeCloseTo(10, 5);
  });

  test('the photo of the lighthouse counts only with the lantern in the middle of the picture', async ({
    page,
  }) => {
    // The lowest quality: two photos are taken, and a photo is a large picture.
    await open(page, '?mission=lighthouse&paused=1&camera=fpv&quality=low');
    const begun = await mission(page);
    expect(begun).toMatchObject({ id: 'lighthouse', place: 'ocean', status: 'ready' });
    const photo = begun?.goals[1];
    const ship = begun?.goals[2];
    if (photo?.kind !== 'photo' || ship?.kind !== 'land') {
      throw new Error('The lighthouse mission has other goals than expected');
    }
    const stats = await page.evaluate(() => window.__sim?.getWorld().stats);
    expect(photo).toMatchObject({ x: stats?.lighthouseX, z: stats?.lighthouseZ });
    expect(ship).toMatchObject({ x: stats?.shipX, z: stats?.shipZ });

    // A hover 60 m short of the lighthouse, on the line from the start, level with the lantern.
    const far = Math.hypot(photo.x, photo.z);
    const at = { x: photo.x * (1 - 60 / far), z: photo.z * (1 - 60 / far) };
    await page.evaluate((spot) => window.__sim?.reset({ height: 30, ...spot }), at);
    await flyTo(page, { x: photo.x * (1 - 50 / far), y: photo.y, z: photo.z * (1 - 50 / far) }, 1);
    await fly(page, 2);
    expect(await turnTo(page, photo)).toBeLessThan(1);
    expect(await mission(page)).toMatchObject({ status: 'running', goal: 1 });
    // The pointer lies on the lantern, near the middle of the picture.
    const aimed = await mission(page);
    expect(aimed?.pointer?.inView).toBe(true);
    expect(aimed?.pointer?.x).toBeCloseTo(0.5, 1);
    expect(aimed?.pointer?.distance).toMatch(/^[45]\d m$/);

    // Looking away, a photo is a photo of something else.
    await fly(page, 1.2, { yaw: 1 });
    await fly(page, 1);
    const saved = page.waitForEvent('download');
    await fly(page, 3 / 120, { buttons: { shutter: true } });
    await fly(page, 0.2);
    await saved;
    expect((await mission(page))?.goal).toBe(1);
    // The photo is saved all the same; the mission says why it does not count.
    await expect(page.locator('#hud .hud-toast[data-toast="mission"]')).toContainText(
      'not in the middle of the picture',
    );

    // Back on it: this one counts, and the ship is next.
    expect(await turnTo(page, photo)).toBeLessThan(1);
    expect((await mission(page))?.pointer?.x).toBeCloseTo(0.5, 1);
    const second = page.waitForEvent('download');
    await fly(page, 3 / 120, { buttons: { shutter: true } });
    await fly(page, 0.2);
    await second;
    expect(await mission(page)).toMatchObject({ status: 'running', goal: 2 });
    await expect(part(page, 'step')).toHaveText('Goal 3 of 3');
    await expect(part(page, 'goal')).toContainText('ship');
  });

  test('the night landing: on the lit roof in the city, with the height limit raised for it', async ({
    page,
  }) => {
    await open(page, '?mission=night&paused=1');
    const begun = await mission(page);
    expect(begun).toMatchObject({ id: 'night', place: 'city', status: 'ready' });
    const [, above, roof] = begun?.goals ?? [];
    if (above?.kind !== 'hover' || roof?.kind !== 'land') {
      throw new Error('The night mission has other goals than expected');
    }
    const stats = await page.evaluate(() => window.__sim?.getWorld().stats);
    expect(roof).toMatchObject({ x: stats?.roofX, y: stats?.roofTop, z: stats?.roofZ });
    // It is night, the lamps are lit, and the roof is higher than the usual limit allows.
    const sky = await page.evaluate(() => window.__sim?.getSky());
    expect(sky?.hour).toBe(22);
    expect(sky?.lamps).toBe(1);
    expect(roof.y - (stats?.ground as number)).toBeGreaterThan(120);
    expect((await page.evaluate(() => window.__sim?.getSignal()))?.maxHeight).toBe(250);
    await expect(page.locator('#limit-label')).toContainText('250 m');
    // From the park that roof is hidden behind other towers: in this mission nothing
    // blocks the controller's signal.
    expect((await page.evaluate(() => window.__sim?.getSignal()))?.range).toBeNull();

    // A new try from a hover just above the roof: up into the marker, wait, and down.
    await page.evaluate((spot) => window.__sim?.reset({ height: 4, ...spot }), {
      x: roof.x,
      z: roof.z,
    });
    await fly(page, 0.2);
    expect(await mission(page)).toMatchObject({ status: 'running', goal: 1 });
    expect(await flyTo(page, above, 0.8)).toBeLessThan(0.8);
    await fly(page, 4.5);
    expect((await mission(page))?.goal).toBe(2);
    await pressUntil(page, 'motorsOff');
    await fly(page, 0.5);

    const done = await mission(page);
    expect(done).toMatchObject({ status: 'complete', resultShown: true });
    expect(done?.result?.landingMiss).toBeLessThan(1.5);
    await expect(part(page, 'result').locator('.mp-result-title')).toHaveText('Mission complete');
    const landed = await fly(page, 0.1);
    expect(landed?.y).toBeCloseTo(roof.y, 1);

    // Free flight: the usual height limit and signal are back, and the hour of before.
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.__sim?.getSignal())).toMatchObject({
      maxHeight: 120,
      range: 12_000,
    });
    expect((await page.evaluate(() => window.__sim?.getSky()))?.hour).toBeCloseTo(10, 5);
  });
});
