import { expect, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 20_000,
  });
}

const toasts = (page: Page) => page.locator('#hud .hud-toast');

/** What the flight is flown by right now. */
const rules = (page: Page) =>
  page.evaluate(() => {
    const sim = window.__sim;
    return {
      free: sim?.getSettings().inUse.freeFlight,
      range: sim?.getSignal().range,
      avoidance: sim?.getAvoidance().mode,
      sensing: sim?.getAvoidance().sensing,
      battery: sim?.getState().battery,
    };
  });

/** Hovers 20 m up for some seconds of simulated time and gives the rules afterwards. */
async function hover(page: Page, seconds: number) {
  await page.evaluate((ticks) => {
    window.__sim?.reset({ height: 20 });
    window.__sim?.step(ticks);
  }, seconds * 120);
  return rules(page);
}

// A pilot who has set nothing but the welcome screen: free flight is what one begins with.
test.use({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: 'http://localhost:4173',
        localStorage: [
          { name: 'air2s-sim.tutorial', value: 'seen' },
          { name: 'air2s-sim.settings', value: '{"welcome":false,"keyHints":true}' },
        ],
      },
    ],
  },
});

test.describe('free flight', () => {
  test('a new pilot flies without battery, range or sensors', async ({ page }) => {
    await open(page, '?paused=1');

    // Five minutes in the air: a real battery would have lost a sixth of its charge.
    const after = await hover(page, 300);
    expect(after.free).toBe(true);
    expect(after.range).toBeNull();
    expect(after.avoidance).toBe('off');
    expect(after.sensing).toBe(false);
    expect(after.battery).toBe(100);
    await expect(page.locator('#avoid-label')).toHaveText(/off in free flight/);

    // Far beyond the 12 km a real signal reaches, and the aircraft still hears.
    await page.evaluate(() => {
      window.__sim?.reset({ height: 100, x: 0, z: -20_000 });
      window.__sim?.step(1200);
    });
    const signal = await page.evaluate(() => window.__sim?.getSignal());
    expect(signal?.level).toBe('good');
    expect(signal?.heard).toBe(true);
  });

  test('switched off in the settings, the aircraft has its rules again; on, they go', async ({
    page,
  }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.setSettings({ freeFlight: false }));
    await page.evaluate(() => window.__sim?.step(1));
    await expect(toasts(page).filter({ hasText: 'Real flight' })).toHaveCount(1);

    const real = await hover(page, 300);
    expect(real.free).toBe(false);
    expect(real.range).toBe(12_000);
    expect(real.avoidance).toBe('brake');
    expect(real.sensing).toBe(true);
    expect(real.battery).toBeLessThan(90);
    await expect(page.locator('#avoid-label')).toHaveText(/Brake/);

    // The choice is kept for the next visit.
    const kept = await page.evaluate(() => window.__sim?.getSettings().kept.freeFlight);
    expect(kept).toBe(false);

    // Back on: the battery is full again and stays so.
    await page.evaluate(() => {
      window.__sim?.setSettings({ freeFlight: true });
      window.__sim?.step(2400);
    });
    const free = await rules(page);
    expect(free.battery).toBe(100);
    expect(free.avoidance).toBe('off');
    expect(free.range).toBeNull();
  });

  test('the settings screen has the row, and it is on', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Escape');
    const row = page.locator('#settings-menu .st-row[data-setting="free-flight"]');
    await expect(row).toHaveAttribute('data-value', 'on');
    await expect(row).toContainText('Free flight');

    await row.locator('.st-option[data-value="off"]').click();
    await expect(row).toHaveAttribute('data-value', 'off');
    expect((await rules(page)).avoidance).toBe('brake');
  });

  test('the O key says why the sensors stay off', async ({ page }) => {
    await open(page);
    await page.keyboard.press('o');
    await expect(toasts(page).filter({ hasText: 'Free flight keeps' })).toHaveCount(1);
    expect((await rules(page)).avoidance).toBe('off');
  });

  test('the address can switch it off, or ask for one rule by name', async ({ page }) => {
    await open(page, '?paused=1&free=0');
    expect(await rules(page)).toMatchObject({ free: false, range: 12_000, avoidance: 'brake' });

    await open(page, '?paused=1&avoid=bypass&drain=20&range=500');
    const named = await hover(page, 60);
    expect(named.free).toBe(true);
    expect(named.avoidance).toBe('bypass');
    expect(named.range).toBe(500);
    expect(named.battery).toBeLessThan(60);
  });
});
