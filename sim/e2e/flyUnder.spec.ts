import { expect, type Page, test } from '@playwright/test';

// Flying under things: the arch of the test field, a bridge of the city and the pier of
// the beach. The flight used to know the world only as a height seen from above; now it
// asks for the room that holds the aircraft. City and beach are slow to draw without a
// graphics card, so these tests step in long steps and are given plenty of time.
test.describe.configure({ timeout: 360_000 });

const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());

async function open(page: Page, env: string): Promise<void> {
  await page.goto(`/?env=${env}&paused=1`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 240_000,
  });
  await expect
    .poll(async () => (await world(page))?.stats.settled ?? true, { timeout: 240_000 })
    .toBe(true);
  await page.evaluate(() => window.__sim?.step(0));
}

interface Controls {
  roll?: number;
  pitch?: number;
  throttle?: number;
  mode?: 'C' | 'N' | 'S';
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

/** Puts the aircraft into a hover `height` above whatever is at a spot. */
const hoverAt = (page: Page, x: number, z: number, height: number) =>
  page.evaluate(
    (spot) => {
      window.__sim?.reset(spot);
      return window.__sim?.getState();
    },
    { x, z, height },
  );

const cameraHeight = (page: Page) =>
  page.evaluate(() => window.__sim?.getCamera().position[1] ?? Number.NaN);

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

const PICTURE = { maxDiffPixels: 100, threshold: 0.05, timeout: 60_000 } as const;

test.describe('flying under things', () => {
  test('the arch of the test field is flown through, and flown into where it is solid', async ({
    page,
  }) => {
    await open(page, 'test');
    // The arch stands south-east of the start: walls at 17 and 26 m east, the beam 4 m up.
    await hoverAt(page, 21.5, 34, 2);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('arch-ahead.png', PICTURE);

    const through = await fly(page, 5, { pitch: 0.5 });
    expect(through?.phase).toBe('flying');
    expect(through?.z).toBeLessThan(15); // the arch is at 17 to 23 m south
    expect(through?.y).toBeCloseTo(2, 1);
    expect(through?.groundY).toBe(0);

    // At the height of the beam it is a wall. With the obstacle sensors off, that is:
    // they would stop the aircraft in front of it.
    await page.evaluate(() => window.__sim?.setAvoidance('off'));
    await hoverAt(page, 21.5, 34, 4.3);
    const stopped = await fly(page, 5, { pitch: 1 });
    expect(stopped?.phase).toBe('crashed');
    expect(stopped?.z).toBeGreaterThan(23);

    // And its top can be landed on, as before.
    const above = await hoverAt(page, 21.5, 20, 3);
    expect(above?.y).toBeCloseTo(4.8 + 3, 6);
  });

  test('a bridge of the city is flown under, along the river', async ({ page }) => {
    await open(page, 'city');
    const stats = (await world(page))?.stats ?? {};
    const bridge = { x: Number(stats.bridgeX), deck: Number(stats.bridgeDeck) };
    const riverZ = Number(stats.riverZ);

    // Over the water east of the bridge, 2 m up, facing north: the bridge is to the left.
    const start = await hoverAt(page, bridge.x + 28, riverZ + 8, 2);
    expect(start?.y).toBeLessThan(bridge.deck - 2);
    const under = await fly(page, 5, { roll: -0.5 });
    expect(under?.phase).toBe('flying');
    expect(Math.abs((under?.x ?? 0) - bridge.x)).toBeLessThan(10); // below the road
    expect(under?.y).toBeCloseTo(start?.y ?? Number.NaN, 1);
    // What is below it is the bed of the river, not the road above it.
    expect(under?.groundY).toBeLessThan(0);
    // The camera that follows has stayed under the bridge as well.
    await fly(page, 0.5);
    expect(await cameraHeight(page)).toBeLessThan(bridge.deck - 1.5);
    await hideOverlays(page);
    await page.evaluate(() => window.__sim?.step(0));
    await expect(page).toHaveScreenshot('city-under-the-bridge.png', PICTURE);

    // Climbing into the underside of the deck at full speed ends the flight.
    const hit = await fly(page, 2, { throttle: 1, mode: 'S' });
    expect(hit?.phase).toBe('crashed');
    expect(hit?.y).toBeLessThan(bridge.deck - 1.5);

    // Out on the other side.
    await hoverAt(page, bridge.x + 28, riverZ + 8, 2);
    const out = await fly(page, 10, { roll: -0.5 });
    expect(out?.phase).toBe('flying');
    expect(out?.x).toBeLessThan(bridge.x - 20);
  });

  test('the pier of the beach is flown under, between its piles', async ({ page }) => {
    await open(page, 'beach');
    const stats = (await world(page))?.stats ?? {};
    const pier = { x: Number(stats.pierX), z: Number(stats.pierZ), deck: Number(stats.pierDeck) };

    // Out over the sea east of the pier, half-way between two rows of piles, facing
    // south: the pier is to the right.
    const z = pier.z + 97.5;
    const start = await hoverAt(page, pier.x + 28, z, 1.5);
    expect(start?.y).toBeLessThan(pier.deck - 1);
    const under = await fly(page, 5, { roll: 0.5 });
    expect(under?.phase).toBe('flying');
    expect(Math.abs((under?.x ?? 0) - pier.x)).toBeLessThan(10);
    const out = await fly(page, 5, { roll: 0.5 });
    expect(out?.phase).toBe('flying');
    expect(out?.x).toBeLessThan(pier.x - 15);
    expect(out?.y).toBeCloseTo(start?.y ?? Number.NaN, 1);

    // A row of piles stands in the way: 3.75 m further along, the same flight ends at one.
    await hoverAt(page, pier.x + 28, z + 3.75, 1.5);
    await page.evaluate(() => window.__sim?.setControls(null));
    const pile = Number(stats.pierX) + 2.2 - 0.35; // the outer pile of the row
    const blocked = await fly(page, 5, { roll: 0.5 });
    expect(blocked?.phase).toBe('crashed');
    expect(blocked?.x).toBeGreaterThan(pile);
  });
});
