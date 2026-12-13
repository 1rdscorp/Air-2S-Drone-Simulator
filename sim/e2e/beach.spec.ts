import { expect, type Page, test } from '@playwright/test';

// The beach: a long shore of sand with surf, dunes and palms, a pier, a lifeguard tower
// and umbrellas. Without a graphics card a picture of it takes up to a second to draw, so
// these tests put the aircraft where they need it, step the simulation in long steps,
// and are given plenty of time.
test.describe.configure({ timeout: 360_000 });

const world = (page: Page) => page.evaluate(() => window.__sim?.getWorld());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());

/** Waits until nothing more is on its way, then draws once more so the picture has it all. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(async () => (await world(page))?.stats.settled, { timeout: 240_000 })
    .toBe(true);
  await page.evaluate(() => window.__sim?.step(0));
}

async function openBeach(page: Page, query = ''): Promise<void> {
  await page.goto(`/?env=beach&paused=1${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 240_000,
  });
  await settled(page);
}

interface Controls {
  roll?: number;
  pitch?: number;
  yaw?: number;
  throttle?: number;
  gimbal?: number;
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

/** Puts the aircraft into a hover `height` above the land or the sea at a spot. */
const hoverAt = (page: Page, x: number, z: number, height: number) =>
  page.evaluate((spot) => window.__sim?.reset(spot), { x, z, height });

/** Where things are on this beach: the head of the pier, the tower, the first umbrella. */
async function chart(page: Page) {
  const stats = (await world(page))?.stats ?? {};
  const number = (name: string): number => Number(stats[name]);
  return {
    pier: { x: number('pierX'), z: number('pierZ') },
    pierHead: { x: number('pierHeadX'), z: number('pierHeadZ'), deck: number('pierDeck') },
    tower: { x: number('towerX'), z: number('towerZ'), ground: number('towerGround') },
    umbrella: { x: number('umbrellaX'), z: number('umbrellaZ') },
    umbrellas: number('umbrellas'),
  };
}

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

const PICTURE = { maxDiffPixels: 100, threshold: 0.05, timeout: 60_000 } as const;

test.describe('beach', () => {
  test('starts on the dry sand, looking out to sea, with the pier to the left and the tower to the right', async ({
    page,
  }) => {
    await openBeach(page);
    const beach = await world(page);
    const now = await state(page);
    const { pier, pierHead, tower, umbrellas } = await chart(page);

    expect(beach).toMatchObject({ id: 'beach', status: 'ready' });
    await expect(page.locator('#world-label')).toHaveText('Beach · E to change');
    expect(now).toMatchObject({ phase: 'motorsOff', x: 0, z: 0, onGround: true });
    expect(now?.y).toBeGreaterThan(1.9); // on the sand, above the highest wave
    expect(now?.y).toBeLessThan(2.6);
    expect(now?.y).toBe(now?.groundY);
    expect(((now?.heading ?? 0) * 180) / Math.PI).toBeCloseTo(180, 6); // south: the sea
    // Facing south, east is to the left. The pier runs out to sea from there.
    expect(pier.x).toBeGreaterThan(30);
    expect(pierHead.z).toBeGreaterThan(100);
    expect(tower.x).toBeLessThan(-20);
    expect(umbrellas).toBeGreaterThan(30);
    expect(beach?.stats.trees).toBeGreaterThan(500);

    await hideOverlays(page);
    await expect(page).toHaveScreenshot('beach-from-the-start.png', PICTURE);
  });

  test('the pier can be landed on, and tower and umbrellas are solid', async ({ page }) => {
    await openBeach(page);
    const { pierHead, tower, umbrella } = await chart(page);

    // Over the tower and over an umbrella, what is below is their top, not the sand.
    await hoverAt(page, tower.x, tower.z, 4);
    expect((await fly(page, 0.1))?.groundY).toBeGreaterThan(tower.ground + 4);
    await hoverAt(page, umbrella.x, umbrella.z, 4);
    const overUmbrella = await fly(page, 0.1);
    expect(overUmbrella?.groundY).toBeGreaterThan(3.5);
    expect(overUmbrella?.groundY).toBeLessThan(5);

    // Down onto the landing mark at the head of the pier. A descent by hand is slowed near
    // a surface, and the stick held down after touching it stops the motors.
    await hoverAt(page, pierHead.x, pierHead.z, 8);
    expect((await state(page))?.y).toBeCloseTo(pierHead.deck + 8, 1); // above the deck, not the sea
    const landed = await fly(page, 12, { throttle: -1 });
    expect(landed).toMatchObject({ phase: 'motorsOff', onGround: true, inWater: false });
    expect(landed?.y).toBeCloseTo(pierHead.deck, 6);
    expect(Math.hypot((landed?.x ?? 0) - pierHead.x, (landed?.z ?? 0) - pierHead.z)).toBeLessThan(
      0.5,
    );

    await settled(page);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('beach-on-the-pier.png', PICTURE);
  });

  test('the swell runs up and down the sand, and is the swell the graphics card draws', async ({
    page,
  }) => {
    await openBeach(page, '&camera=fpv');
    // Spots at the still waterline, in the surf and further out.
    const spots = [
      [-12, 42],
      [-13, 42],
      [60.5, 44],
      [-80, 70.5],
      [140.3, 230.9],
      [-900, 1400],
    ].map(([x = 0, z = 0]) => ({ x, z }));
    const measure = () => page.evaluate((points) => window.__sim?.getWater(points), spots);

    const samples = [];
    for (const ticks of [240, 217, 331, 289]) {
      await page.evaluate((n) => window.__sim?.step(n), ticks);
      samples.push(...((await measure()) ?? []));
    }

    expect(samples).toHaveLength(spots.length * 4);
    for (const sample of samples) {
      // Within a tenth of a millimetre, on a swell half a metre high.
      expect(Math.abs((sample.drawn ?? NaN) - (sample.level ?? NaN))).toBeLessThan(0.0001);
      expect(Math.abs(sample.level ?? NaN)).toBeLessThan(0.51);
    }
    // At the waterline the sea is now higher, now lower: on sand that rises one metre in
    // twenty, that carries its edge metres up and back.
    const atTheEdge = samples.filter((_, index) => index % spots.length === 0);
    const levels = atTheEdge.map((sample) => sample.level ?? 0);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.1);

    // A look down at the surf, the wet sand and the pier from above the water's edge.
    await hoverAt(page, 0, 20, 45);
    const tilted = await fly(page, 1.1, { gimbal: -1 });
    expect(tilted?.gimbalTilt).toBeLessThan(-0.7);
    await fly(page, 0.5);
    await settled(page);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('beach-surf-from-above.png', PICTURE);
  });

  test('from high up: sand, surf and turquoise shallows along a shore with palms behind it', async ({
    page,
  }) => {
    await openBeach(page, '&camera=fpv');
    // From behind the dunes: palms below, then the sand with its umbrellas and the pier, then the sea.
    await hoverAt(page, 0, -300, 110);
    const tilted = await fly(page, 0.6, { gimbal: -1 });
    expect(tilted?.gimbalTilt).toBeLessThan(-0.35);
    expect(tilted?.gimbalTilt).toBeGreaterThan(-0.6);
    await fly(page, 0.5);

    await settled(page);
    // The frame budget, as far as it can be checked without a graphics card: what is drawn.
    // First the view by itself: at dusk, when neither sun nor moon casts a shadow, no
    // shadow map is drawn.
    const view = await page.evaluate(() => {
      window.__sim?.setTime('blue');
      return window.__sim?.getStats();
    });
    expect(view?.triangles).toBeLessThan(450_000);
    expect(view?.drawCalls).toBeLessThan(300);
    // Then the costliest picture there is: the morning again, with all four shadow maps
    // drawn for it. An ordinary picture draws the two small ones only.
    const stats = await page.evaluate(() => {
      window.__sim?.setTime(10);
      return window.__sim?.getStats();
    });
    expect(stats?.triangles).toBeGreaterThan(view?.triangles ?? 0);
    expect(stats?.triangles).toBeLessThan(2_200_000);
    expect(stats?.drawCalls).toBeLessThan(1000);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('beach-from-high-up.png', PICTURE);
  });
});
