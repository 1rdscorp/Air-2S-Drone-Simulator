import { expect, type Locator, type Page, test } from '@playwright/test';
import type { WelcomeSnapshot } from '../src/core/testHook';

// A pilot who has never been here: the welcome screen is what the visit begins with.
test.use({ storageState: { cookies: [], origins: [] } });

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 120_000,
  });
}

const welcome = (page: Page): Locator => page.locator('#welcome');
const item = (page: Page, id: string): Locator => page.locator(`.wl-item[data-welcome="${id}"]`);
const film = (page: Page): Locator => page.locator('#howto-film');
const filmPart = (page: Page, name: string): Locator => page.locator(`[data-film="${name}"]`);
const state = (page: Page): Promise<WelcomeSnapshot | undefined> =>
  page.evaluate(() => window.__sim?.getWelcome());

test.describe('welcome screen', () => {
  test('is what a visit begins with, and the flight waits behind it', async ({ page }) => {
    await open(page);
    await expect(welcome(page)).toBeVisible();
    await expect(page.locator('.wl-title')).toHaveText('Air 2S Drone Simulator');
    await expect(page.locator('[data-welcome="subtitle"]')).toHaveText('Ready to fly · Test Field');
    await expect(page.locator('.wl-item')).toHaveCount(5);
    await expect(item(page, 'fly')).toHaveClass(/highlighted/);
    // Nothing of the flight display lies on the picture, and the tutorial waits.
    await expect(page.locator('#hud')).toBeHidden();
    await expect(page.locator('#flight-status')).toBeHidden();
    await expect(page.locator('#tutorial')).toBeHidden();

    // A flight key does nothing here: the aircraft stays on the ground.
    const before = await page.evaluate(() => window.__sim?.tick);
    await page.keyboard.press('KeyT');
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => window.__sim?.tick)).toBe(before);
    expect(await page.evaluate(() => window.__sim?.getState().phase)).toBe('motorsOff');

    // Enter takes "Fly": the screen goes, the display is back, the tutorial begins.
    await page.keyboard.press('Enter');
    await expect(welcome(page)).toBeHidden();
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#tutorial')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => window.__sim?.tick ?? 0))
      .toBeGreaterThan(before ?? 0);
  });

  test('the arrows and the numbers choose, and the lists lie on top of it', async ({ page }) => {
    await open(page);
    await page.keyboard.press('ArrowDown');
    await expect(item(page, 'film')).toHaveClass(/highlighted/);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(item(page, 'settings')).toHaveClass(/highlighted/);

    // Settings open over the menu and give it back when they close.
    await page.keyboard.press('Enter');
    await expect(page.locator('#settings-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#settings-menu')).toBeHidden();
    await expect(welcome(page)).toBeVisible();

    // The list of places too, by its number.
    await page.keyboard.press('Digit3');
    await expect(page.locator('#world-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(welcome(page)).toBeVisible();

    // A place that is chosen is loaded, and the menu is gone.
    await item(page, 'places').click();
    await expect(page.locator('#world-menu')).toBeVisible();
    await page.keyboard.press('Digit2');
    await expect(welcome(page)).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => window.__sim?.getWorld().id), { timeout: 60_000 })
      .toBe('hills');
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(false);
  });

  test('stays away when asked to, and comes back from the settings', async ({ page }) => {
    await open(page, '?welcome=0&tutorial=0');
    await expect(welcome(page)).toBeHidden();
    expect((await state(page))?.open).toBe(false);

    await page.keyboard.press('Escape');
    await page.locator('.st-row[data-setting="main-menu"] button').click();
    await expect(page.locator('#settings-menu')).toBeHidden();
    await expect(welcome(page)).toBeVisible();
    await item(page, 'fly').click();
    await expect(welcome(page)).toBeHidden();

    // Switched off in the settings, it is kept off.
    await page.keyboard.press('Escape');
    await page.locator('.st-row[data-setting="welcome"] .st-option[data-value="off"]').click();
    await page.keyboard.press('Escape');
    await open(page, '?tutorial=0');
    await expect(welcome(page)).toBeHidden();
  });

  test('has no training missions, and an old link to one begins as any other visit', async ({
    page,
  }) => {
    await open(page, '?mission=pier&tutorial=0');
    await expect(welcome(page)).toBeVisible();
    await expect(page.locator('.wl-item')).toHaveText([
      /Fly/,
      /How to fly/,
      /Places/,
      /Flight log/,
      /Settings/,
    ]);
    expect(await page.evaluate(() => window.__sim?.getWorld().id)).toBe('test');

    // Their key, 0, opens nothing in flight.
    await item(page, 'fly').click();
    await expect(welcome(page)).toBeHidden();
    await page.keyboard.press('Digit0');
    await expect(page.locator('.wm-panel:visible')).toHaveCount(0);
    expect(await page.evaluate(() => window.__sim?.paused)).toBe(false);
  });
});

test.describe('the film "How to fly"', () => {
  // The film runs in real time.
  test.setTimeout(180_000);

  test('plays with captions and a voice, chapter after chapter', async ({ page }) => {
    const sounds: string[] = [];
    page.on('response', (response) => {
      if (response.url().includes('/howto/')) {
        sounds.push(`${response.status()} ${response.url().split('/').pop() ?? ''}`);
      }
    });
    await open(page);
    await item(page, 'film').click();
    await expect(film(page)).toBeVisible();
    await expect(film(page)).toHaveAttribute('data-state', 'playing');
    await expect(film(page)).toHaveAttribute('data-chapter', 'welcome');
    await expect(filmPart(page, 'caption')).toHaveText('Welcome to the Air 2S drone simulator.');
    // The voice is a sound file, and it plays.
    await expect(film(page)).toHaveAttribute('data-voice', 'playing', { timeout: 30_000 });
    expect(sounds[0]).toMatch(/^20[06] welcome\.mp3$/);
    await expect
      .poll(async () => (await state(page))?.film.time ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(1);

    // Space pauses: the time stands still.
    await page.keyboard.press('Space');
    await expect(film(page)).toHaveAttribute('data-state', 'paused');
    const stopped = (await state(page))?.film.time;
    await page.waitForTimeout(700);
    expect((await state(page))?.film.time).toBe(stopped);

    // The arrows go through the chapters.
    await page.keyboard.press('ArrowRight');
    await expect(film(page)).toHaveAttribute('data-chapter', 'devices');
    await page.keyboard.press('ArrowRight');
    await expect(film(page)).toHaveAttribute('data-chapter', 'cable');
    await expect(filmPart(page, 'caption')).toContainText('switch the real drone off first');
    await page.keyboard.press('ArrowLeft');
    await expect(film(page)).toHaveAttribute('data-chapter', 'devices');

    // A click on the bar goes there.
    await page.locator('.hf-part[data-chapter="sticks"]').click();
    await expect(film(page)).toHaveAttribute('data-chapter', 'sticks');
    expect((await state(page))?.film.time).toBeGreaterThan(3);

    // No flight key gets through, and Esc gives the menu back with "Fly" ready.
    await page.keyboard.press('KeyT');
    expect(await page.evaluate(() => window.__sim?.getState().phase)).toBe('motorsOff');
    await page.keyboard.press('Escape');
    await expect(film(page)).toBeHidden();
    await expect(welcome(page)).toBeVisible();
    await expect(item(page, 'fly')).toHaveClass(/highlighted/);
  });

  test('ends after the last chapter and can be played again', async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.__sim?.setFilm({ open: true, chapter: 8, time: 16.5 }));
    await expect(film(page)).toHaveAttribute('data-chapter', 'more');
    await expect(film(page)).toHaveAttribute('data-state', 'ended', { timeout: 60_000 });
    const ended = (await state(page))?.film;
    expect(ended?.position).toBeCloseTo(ended?.duration ?? 0, 1);
    await filmPart(page, 'play').click();
    await expect(film(page)).toHaveAttribute('data-chapter', 'welcome');
    await expect(film(page)).toHaveAttribute('data-state', 'playing');
  });

  test('draws the same picture for the same moment', async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.__sim?.setFilm({ open: true, playing: false }));
    const picture = async (chapter: number, time: number): Promise<string> => {
      await page.evaluate(([c, t]) => window.__sim?.setFilm({ chapter: c, time: t }), [
        chapter,
        time,
      ] as const);
      return page.evaluate(
        () => document.querySelector<HTMLCanvasElement>('.hf-canvas')?.toDataURL() ?? '',
      );
    };
    const first = await picture(3, 6);
    const other = await picture(4, 7);
    expect(other).not.toBe(first);
    expect(await picture(3, 6)).toBe(first);
    expect(first.length).toBeGreaterThan(5000);
  });
});
