import { expect, type Locator, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 120_000,
  });
}

interface Controls {
  pitch?: number;
  yaw?: number;
  throttle?: number;
  gimbal?: number;
  buttons?: { takeoffLand?: boolean; rth?: boolean };
}

/** Flies for `seconds` of simulated time with the controls held as given. */
const fly = (page: Page, seconds: number, controls: Controls = {}) =>
  page.evaluate(
    ({ ticks, script }) => {
      window.__sim?.setControls(script);
      window.__sim?.step(ticks);
      return window.__sim?.getState();
    },
    { ticks: Math.round(seconds * 120), script: controls },
  );

const settings = (page: Page) => page.evaluate(() => window.__sim?.getSettings());
const tutorial = (page: Page) => page.evaluate(() => window.__sim?.getTutorial());

const menu = (page: Page): Locator => page.locator('#settings-menu');
const row = (page: Page, id: string): Locator => menu(page).locator(`[data-setting="${id}"]`);
const option = (page: Page, id: string, value: string): Locator =>
  row(page, id).locator(`.st-option[data-value="${value}"]`);
const card = (page: Page): Locator => page.locator('#tutorial');
const cardPart = (page: Page, part: string): Locator =>
  card(page).locator(`[data-tutorial="${part}"]`);

test.describe('settings screen', () => {
  test('Esc opens it, a click changes a setting, and the change is kept', async ({ page }) => {
    await open(page, '?paused=1');
    await expect(menu(page)).toBeHidden();
    await expect(page.locator('#settings-label')).toHaveText('Settings · Esc');

    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).locator('.st-group')).toHaveText([
      'Controls',
      'Sound',
      'Flight',
      'Display',
      'App',
    ]);
    await expect(row(page, 'stick-mode')).toHaveAttribute('data-value', '2');

    await option(page, 'stick-mode', '1').click();
    await expect(row(page, 'stick-mode')).toHaveAttribute('data-value', '1');
    expect(await page.evaluate(() => window.__sim?.getInput().stickMode)).toBe(1);

    await option(page, 'signal-lost', 'hover').click();
    expect(await page.evaluate(() => window.__sim?.getSignal().failsafe)).toBe('hover');

    await option(page, 'sound', 'off').click();
    expect(await page.evaluate(() => window.__sim?.getAudio().muted)).toBe(true);
    await expect(page.locator('#sound-label')).toContainText('Sound off');

    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
      timeout: 120_000,
    });
    const after = await settings(page);
    expect(after?.inUse.stickMode).toBe(1);
    expect(after?.inUse.failsafe).toBe('hover');
    expect(after?.inUse.sound).toBe(false);
    expect(await page.evaluate(() => window.__sim?.getInput().stickMode)).toBe(1);
    expect(await page.evaluate(() => window.__sim?.getSignal().failsafe)).toBe('hover');
  });

  test('the keyboard goes through the rows and changes them', async ({ page }) => {
    await open(page, '?paused=1');
    await page.locator('#settings-label').click();
    await expect(menu(page)).toBeVisible();
    await expect(row(page, 'stick-mode')).toHaveClass(/is-highlighted/);

    // Stick mode 2 → 3, then down to the slider and two steps softer.
    await page.keyboard.press('ArrowRight');
    await expect(row(page, 'stick-mode')).toHaveAttribute('data-value', '3');
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'expo')).toHaveClass(/is-highlighted/);
    const before = (await settings(page))?.inUse.expo ?? 0;
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const after = (await settings(page))?.inUse.expo ?? 0;
    expect(after).toBeCloseTo(before + 0.1, 5);
    expect(await page.evaluate(() => window.__sim?.getInput().expo)).toBeCloseTo(after, 5);

    // No key reaches the flight or the other lists while the screen is open.
    await page.keyboard.press('KeyE');
    await page.keyboard.press('KeyT');
    await expect(page.locator('#world-menu')).toBeHidden();
    expect(await page.evaluate(() => window.__sim?.getState().phase)).toBe('motorsOff');

    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    expect((await settings(page))?.kept.stickMode).toBe(3);
  });

  test('the address counts for the visit and is not kept', async ({ page }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.setSettings({ stickMode: 3, returnAltitude: 60 }));

    await open(page, '?paused=1&stickmode=1&rthalt=150');
    const now = await settings(page);
    expect(now?.inUse.stickMode).toBe(1);
    expect(now?.kept.stickMode).toBe(3);
    expect(now?.inUse.returnAltitude).toBe(150);
    expect(now?.kept.returnAltitude).toBe(60);
    expect(now?.fromAddress).toEqual(expect.arrayContaining(['stickMode', 'returnAltitude']));
    await page.keyboard.press('Escape');
    await expect(row(page, 'stick-mode').locator('.st-note')).toContainText('address');

    await open(page, '?paused=1');
    const later = await settings(page);
    expect(later?.inUse.stickMode).toBe(3);
    expect(later?.inUse.returnAltitude).toBe(60);
  });

  test('the keys that change a setting keep it too, and Reset gives the first ones back', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    await page.keyboard.press('KeyM');
    await page.keyboard.press('KeyI');
    await page.keyboard.press('KeyQ');
    const changed = await settings(page);
    expect(changed?.kept.sound).toBe(false);
    expect(changed?.kept.stickMonitor).toBe(false);
    await expect(page.locator('#stick-monitor')).toBeHidden();
    expect(await page.evaluate(() => window.__sim?.getSignal().maxHeight)).toBe(250);

    await page.keyboard.press('Escape');
    await expect(row(page, 'height-limit')).toHaveAttribute('data-value', '250');
    await row(page, 'reset').locator('.st-action').click();
    await expect(row(page, 'height-limit')).toHaveAttribute('data-value', '120');
    await expect(row(page, 'sound')).toHaveAttribute('data-value', 'on');
    const reset = await settings(page);
    expect(reset?.kept.sound).toBe(true);
    expect(reset?.kept.stickMonitor).toBe(true);
    expect(await page.evaluate(() => window.__sim?.getSignal().maxHeight)).toBe(120);
    await page.keyboard.press('Escape');
    await expect(page.locator('#stick-monitor')).toBeVisible();
  });

  test('the buttons lead on to graphics and to the tutorial', async ({ page }) => {
    await open(page, '?paused=1');
    await page.keyboard.press('Escape');
    await row(page, 'graphics').locator('.st-action').click();
    await expect(menu(page)).toBeHidden();
    await expect(page.locator('#quality-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#quality-menu')).toBeHidden();

    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeVisible();
    // Nothing offers to install the app in a test browser, and no files are kept.
    await expect(row(page, 'install').locator('.st-action')).toBeDisabled();
    await row(page, 'tutorial').locator('.st-action').click();
    await expect(menu(page)).toBeHidden();
    await page.evaluate(() => window.__sim?.step(0));
    await expect(card(page)).toBeVisible();
    expect((await tutorial(page))?.status).toBe('running');
  });
});

test.describe('key hints', () => {
  // A pilot who has set nothing: the corner is empty.
  test.use({
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://localhost:4173',
          localStorage: [
            { name: 'air2s-sim.tutorial', value: 'seen' },
            { name: 'air2s-sim.settings', value: '{"welcome":false,"freeFlight":false}' },
          ],
        },
      ],
    },
  });

  test('the corner is empty until the labels are asked for', async ({ page }) => {
    await open(page, '?paused=1');
    await expect(page.locator('#world-label')).toBeHidden();
    await expect(page.locator('#settings-label')).toBeHidden();
    await expect(page.locator('#sound-label')).toBeHidden();
    // What says something about now stays.
    await expect(page.locator('#status-badge')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(row(page, 'key-hints')).toHaveAttribute('data-value', 'off');
    await option(page, 'key-hints', 'on').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#world-label')).toBeVisible();
    await expect(page.locator('#settings-label')).toBeVisible();

    await open(page, '?paused=1');
    await expect(page.locator('#world-label')).toBeVisible();
    await open(page, '?paused=1&hints=0');
    await expect(page.locator('#world-label')).toBeHidden();
  });
});

test.describe('loading screen', () => {
  test('names the place, says what it is and gives a tip', async ({ page }) => {
    await open(page, '?paused=1');
    await expect(page.locator('#boot-screen')).toBeHidden();
    await expect(page.locator('#loading-screen')).toBeHidden();
    await expect(page.locator('#loading-text')).toHaveText('Loading Test Field…');
    expect((await page.locator('#loading-summary').textContent())?.length).toBeGreaterThan(10);
    const first = await page.locator('#loading-tip').textContent();
    expect(first).toMatch(/^Tip: /);

    await page.evaluate(() => window.__sim?.setEnvironment('test'));
    const second = await page.locator('#loading-tip').textContent();
    expect(second).toMatch(/^Tip: /);
    expect(second).not.toBe(first);
  });
});

test.describe('tutorial', () => {
  // A pilot who has not seen the tutorial. (The welcome screen has tests of its own.)
  test.use({
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://localhost:4173',
          localStorage: [
            { name: 'air2s-sim.settings', value: '{"welcome":false,"freeFlight":false}' },
          ],
        },
      ],
    },
  });

  test('begins by itself on a first visit and is ticked off by the flight', async ({ page }) => {
    await open(page, '?paused=1&wind=0');
    await page.evaluate(() => window.__sim?.step(0));
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute('data-step', 'takeOff');
    await expect(cardPart(page, 'title')).toHaveText('Tutorial · step 1 of 7');
    await expect(cardPart(page, 'heading')).toHaveText('Take off');
    await expect(cardPart(page, 'body')).toContainText('Press T');
    expect((await tutorial(page))?.seen).toBe(false);

    // Take off: the aircraft climbs to its hover by itself.
    await fly(page, 0.1, { buttons: { takeoffLand: true } });
    await fly(page, 6);
    await expect(card(page)).toHaveAttribute('data-step', 'climb');

    await fly(page, 4, { throttle: 1 });
    await expect(card(page)).toHaveAttribute('data-step', 'turn');

    await fly(page, 3, { yaw: 1 });
    await expect(card(page)).toHaveAttribute('data-step', 'forward');

    await fly(page, 6, { pitch: 1 });
    await expect(card(page)).toHaveAttribute('data-step', 'camera');
    await expect(card(page)).toHaveAttribute('data-done', '4');

    await fly(page, 3, { gimbal: -1 });
    await expect(card(page)).toHaveAttribute('data-step', 'home');
    await expect(cardPart(page, 'body')).toContainText('Press H');

    await fly(page, 0.1, { buttons: { rth: true } });
    await fly(page, 1);
    await expect(card(page)).toHaveAttribute('data-step', 'land');

    // It flies home and lands there by itself.
    await page.evaluate(() => {
      const sim = window.__sim;
      for (let i = 0; i < 90 && sim?.getState().phase !== 'motorsOff'; i++) {
        sim?.step(120);
      }
      sim?.step(2);
    });
    await expect(card(page)).toHaveAttribute('data-step', 'closing');
    await expect(cardPart(page, 'close')).toHaveText('Close');
    const done = await tutorial(page);
    expect(done?.status).toBe('finished');
    expect(done?.seen).toBe(true);

    // The closing words go away by themselves.
    await fly(page, 21);
    await expect(card(page)).toBeHidden();
    expect((await tutorial(page))?.status).toBe('off');
  });

  test('can be skipped, and does not come back by itself', async ({ page }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.step(0));
    await expect(card(page)).toBeVisible();
    await cardPart(page, 'close').click();
    await page.evaluate(() => window.__sim?.step(0));
    await expect(card(page)).toBeHidden();
    expect((await tutorial(page))?.seen).toBe(true);

    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.step(0));
    await expect(card(page)).toBeHidden();
    expect((await tutorial(page))?.status).toBe('off');

    // The address asks for it all the same.
    await open(page, '?paused=1&tutorial=1');
    await page.evaluate(() => window.__sim?.step(0));
    await expect(card(page)).toBeVisible();
  });

  test('stays away when the address says so, and next to a mission', async ({ page }) => {
    await open(page, '?paused=1&tutorial=0');
    await page.evaluate(() => window.__sim?.step(0));
    await expect(card(page)).toBeHidden();
    expect((await tutorial(page))?.status).toBe('off');
    expect((await tutorial(page))?.seen).toBe(false);

    await page.evaluate(() => window.__sim?.startTutorial());
    await page.evaluate(() => window.__sim?.step(0));
    await expect(card(page)).toBeVisible();
    // A mission takes its place.
    await page.evaluate(() => window.__sim?.startMission('first'));
    await expect(card(page)).toBeHidden();
    expect((await tutorial(page))?.status).toBe('off');
  });
});

test.describe('the installed app', () => {
  test.use({ serviceWorkers: 'allow' });

  test('has a manifest and icons', async ({ page, request }) => {
    await open(page, '?paused=1');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const answer = await request.get(new URL(href ?? '', page.url()).href);
    expect(answer.ok()).toBe(true);
    const manifest = (await answer.json()) as {
      name: string;
      display: string;
      start_url: string;
      icons: { src: string; sizes: string }[];
    };
    expect(manifest.name).toBe('Air 2S Drone Simulator');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
      expect.arrayContaining(['192x192', '512x512']),
    );
    for (const icon of manifest.icons) {
      const picture = await request.get(new URL(icon.src, answer.url()).href);
      expect(picture.ok(), icon.src).toBe(true);
    }
  });

  test('starts and flies without a network', async ({ page, context }) => {
    test.setTimeout(240_000);
    await open(page, '?paused=1');
    await expect
      .poll(() => page.evaluate(() => window.__sim?.getOffline().state), { timeout: 90_000 })
      .toBe('ready');
    await page.keyboard.press('Escape');
    await expect(row(page, 'install').locator('.st-note')).toContainText('without a network');
    await page.keyboard.press('Escape');

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
      timeout: 120_000,
    });
    // Another place needs its files too: the workers that build the land among them.
    await page.evaluate(() => window.__sim?.setEnvironment('hills'));
    await fly(page, 0.1, { buttons: { takeoffLand: true } });
    const state = await fly(page, 6);
    expect(state?.phase).toBe('flying');
    await context.setOffline(false);
  });
});
