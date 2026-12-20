import { expect, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 20_000,
  });
}

const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());
const toasts = (page: Page) => page.locator('#hud .hud-toast');

/** The names of the script files the page has fetched, without folder and fingerprint. */
function watchScripts(page: Page): string[] {
  const names: string[] = [];
  page.on('request', (request) => {
    const match = /\/assets\/([A-Za-z]+)-[^/]+\.js$/.exec(request.url());
    if (match?.[1]) {
      names.push(match[1]);
    }
  });
  return names;
}

test.describe('places are fetched when they are first flown in', () => {
  test('a visit to the test field fetches no other place', async ({ page }) => {
    const scripts = watchScripts(page);
    await open(page, '?paused=1');

    expect((await world(page))?.id).toBe('test');
    expect(scripts).toContain('index');
    expect(scripts).toContain('three');
    for (const place of ['hills', 'mountains', 'ocean', 'beach', 'city']) {
      expect(scripts).not.toContain(place);
    }
  });

  test('choosing a place fetches it, and only it', async ({ page }) => {
    test.setTimeout(240_000);
    const scripts = watchScripts(page);
    await open(page, '?paused=1');

    await page.evaluate(() => window.__sim?.setEnvironment('city'));
    expect((await world(page))?.id).toBe('city');
    expect(scripts).toContain('city');
    expect(scripts).not.toContain('beach');
    expect(scripts).not.toContain('ocean');
    expect(scripts).not.toContain('mountains');

    // A second visit does not fetch the place again.
    await page.evaluate(() => window.__sim?.setEnvironment('test'));
    await page.evaluate(() => window.__sim?.setEnvironment('city'));
    expect((await world(page))?.id).toBe('city');
    expect(scripts.filter((name) => name === 'city')).toHaveLength(1);
  });

  test('a place named in the address is fetched at the start', async ({ page }) => {
    test.setTimeout(120_000);
    const scripts = watchScripts(page);
    await open(page, '?env=hills&paused=1');

    await expect.poll(async () => (await world(page))?.id, { timeout: 60_000 }).toBe('hills');
    expect(scripts).toContain('hills');
    expect(scripts).not.toContain('city');
  });

  test('a place that cannot be fetched says so and leaves the test field to fly in', async ({
    page,
  }) => {
    await page.route(/\/assets\/city-[^/]+\.js$/, (route) => route.abort('failed'));
    await open(page);

    await page.evaluate(() => void window.__sim?.setEnvironment('city'));
    await expect(toasts(page).filter({ hasText: 'could not be fetched' })).toHaveCount(1);
    await expect(toasts(page).filter({ hasText: 'City' })).toHaveCount(1);
    await expect
      .poll(async () => {
        const now = await world(page);
        return `${now?.id} ${now?.status}`;
      })
      .toBe('test ready');
    await expect(page.locator('#loading-screen')).toBeHidden();
  });
});
