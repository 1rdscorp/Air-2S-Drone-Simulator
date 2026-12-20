import { expect, type Page, test } from '@playwright/test';

// The city: streets in a grid, towers and houses, a park, a river with bridges and a
// landmark tower. Without a graphics card a picture of it takes half a second to draw, so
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

async function openCity(page: Page, query = ''): Promise<void> {
  await page.goto(`/?env=city&paused=1${query}`);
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

/** Puts the aircraft into a hover `height` above whatever is at a spot: street, roof or river. */
const hoverAt = (page: Page, x: number, z: number, height: number) =>
  page.evaluate((spot) => window.__sim?.reset(spot), { x, z, height });

/** Where things are in this city. */
async function chart(page: Page) {
  const stats = (await world(page))?.stats ?? {};
  const number = (name: string): number => Number(stats[name]);
  return {
    ground: number('ground'),
    riverZ: number('riverZ'),
    roof: { x: number('roofX'), z: number('roofZ'), top: number('roofTop') },
    bridge: { x: number('bridgeX'), z: number('bridgeZ'), deck: number('bridgeDeck') },
    landmark: { x: number('landmarkX'), z: number('landmarkZ') },
    landmarkPad: {
      x: number('landmarkPadX'),
      z: number('landmarkPadZ'),
      deck: number('landmarkDeck'),
    },
  };
}

/** Hides the text on top of the 3D view, so pictures compare the view itself and not fonts. */
async function hideOverlays(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '#hud, #debug-overlay, #status-badge, #flight-status, #world-label, #time-label, #time-menu, #quality-label, #quality-menu, #avoid-label, #limit-label, #auto-label, #mission-label, #map-label, #minimap, #replay-bar, #flight-log, #tutorial, #settings-label, #settings-menu, #welcome, #howto-film, #mission-overlay, #mission-menu, #camera-overlay, #camera-label, #sound-label, #stick-label, #rc-label, #stick-monitor, #build-label { visibility: hidden !important; }',
  });
}

const PICTURE = { maxDiffPixels: 100, threshold: 0.05, timeout: 60_000 } as const;

test.describe('city', () => {
  test('starts in the park, looking up an avenue to the towers of the centre', async ({ page }) => {
    await openCity(page);
    const city = await world(page);
    const now = await state(page);
    const { ground, riverZ, roof, bridge, landmark } = await chart(page);

    expect(city).toMatchObject({ id: 'city', status: 'ready' });
    await expect(page.locator('#world-label')).toHaveText('City · E to change');
    expect(now).toMatchObject({ phase: 'motorsOff', x: 0, z: 0, onGround: true });
    expect(now?.y).toBeCloseTo(ground, 6); // the town stands on level ground
    expect(now?.y).toBe(now?.groundY);
    expect(((now?.heading ?? 0) * 180) / Math.PI).toBeCloseTo(0, 6); // north: the centre
    // The centre and the landmark lie ahead, the river behind.
    expect(roof.z).toBeLessThan(-150);
    expect(roof.top).toBeGreaterThan(ground + 100);
    expect(landmark.z).toBeLessThan(-150);
    expect(riverZ).toBeGreaterThan(150);
    expect(bridge.z).toBe(riverZ);
    expect(city?.stats.buildings).toBeGreaterThan(800);
    expect(city?.stats.houses).toBeGreaterThan(2000);
    expect(city?.stats.trees).toBeGreaterThan(300);

    await hideOverlays(page);
    await expect(page).toHaveScreenshot('city-from-the-start.png', PICTURE);
  });

  test('a roof, the landmark and a bridge can be landed on', async ({ page }) => {
    await openCity(page);
    const { ground, roof, landmarkPad, bridge } = await chart(page);

    // Down onto the landing mark on the highest roof in town. A descent by hand is slowed
    // near a surface, and the stick held down after touching it stops the motors.
    await hoverAt(page, roof.x, roof.z, 6);
    expect((await state(page))?.y).toBeCloseTo(roof.top + 6, 1); // above the roof, not the street
    const onRoof = await fly(page, 10, { throttle: -1 });
    expect(onRoof).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(onRoof?.y).toBeCloseTo(roof.top, 6);
    expect(Math.hypot((onRoof?.x ?? 0) - roof.x, (onRoof?.z ?? 0) - roof.z)).toBeLessThan(0.5);
    await settled(page);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('city-on-a-roof.png', PICTURE);

    // The same on the landmark's pod, far above every roof.
    await hoverAt(page, landmarkPad.x, landmarkPad.z, 6);
    const onLandmark = await fly(page, 10, { throttle: -1 });
    expect(onLandmark).toMatchObject({ phase: 'motorsOff', onGround: true });
    expect(onLandmark?.y).toBeCloseTo(landmarkPad.deck, 6);
    expect(landmarkPad.deck).toBeGreaterThan(roof.top - 40);

    // And on a bridge: its road is at the height of the streets, and there is no water
    // to fall into on it.
    await hoverAt(page, bridge.x + 4, bridge.z + 5, 6);
    expect((await state(page))?.y).toBeCloseTo(bridge.deck + 6, 1);
    const onBridge = await fly(page, 10, { throttle: -1 });
    expect(onBridge).toMatchObject({ phase: 'motorsOff', onGround: true, inWater: false });
    expect(onBridge?.y).toBeCloseTo(bridge.deck, 6);
    expect(bridge.deck).toBeCloseTo(ground, 6);
  });

  test('flying into a wall or into the river ends the flight', async ({ page }) => {
    await openCity(page, '&camera=fpv');
    const { ground, riverZ, bridge } = await chart(page);

    // Find a building beside the avenue that leads north from the park: the first spot,
    // going up the avenue, where something tall stands 24 m east of its middle.
    let z = -170;
    for (; z > -400; z -= 15) {
      await hoverAt(page, 24, z, 300);
      if (((await state(page))?.y ?? 0) - 300 > ground + 20) {
        break;
      }
    }
    expect(z).toBeGreaterThan(-400);

    // In the middle of the avenue, a little above the cars, then sideways into its wall.
    await hoverAt(page, 0, z, 12);
    expect((await state(page))?.y).toBeCloseTo(ground + 12, 1);
    let now = await fly(page, 0.1);
    for (let t = 0; t < 8 && now?.phase !== 'crashed'; t += 0.5) {
      now = await fly(page, 0.5, { roll: 1 });
    }
    expect(now).toMatchObject({ phase: 'crashed', inWater: false });
    expect(now?.x).toBeGreaterThan(8); // off the road
    expect(now?.x).toBeLessThan(24); // and not inside the building
    expect(Math.abs((now?.z ?? 0) - z)).toBeLessThan(2);

    // The river is water: coming down onto it ends the flight too.
    await hoverAt(page, bridge.x + 80, riverZ, 4);
    expect((await state(page))?.y).toBeLessThan(ground); // over the water, below the streets
    let wet = await fly(page, 0.1);
    for (let t = 0; t < 8 && wet?.phase !== 'crashed'; t += 0.5) {
      wet = await fly(page, 0.5, { throttle: -1 });
    }
    expect(wet).toMatchObject({ phase: 'crashed', inWater: true });
    expect(Math.abs((wet?.z ?? 0) - riverZ)).toBeLessThan(1);
  });

  test('the river is the water the graphics card draws, with a bridge across it', async ({
    page,
  }) => {
    await openCity(page, '&camera=fpv');
    const { riverZ, bridge } = await chart(page);
    // Spots in the river, from bank to bank and far up and down it; one in the park.
    const spots = [
      [0, 0],
      [3.5, -20],
      [-140.3, 30.9],
      [410, -35],
      [-900, 12.25],
      [2500, 0],
    ].map(([x = 0, across = 0]) => ({ x, z: riverZ + across }));
    spots.push({ x: 20, z: 40 });
    const measure = () => page.evaluate((points) => window.__sim?.getWater(points), spots);

    const samples = [];
    for (const ticks of [240, 217, 331]) {
      await page.evaluate((n) => window.__sim?.step(n), ticks);
      samples.push(...((await measure()) ?? []));
    }

    expect(samples).toHaveLength(spots.length * 3);
    samples.forEach((sample, index) => {
      if (index % spots.length === spots.length - 1) {
        // There is no water in the park.
        expect(sample.level).toBeNull();
        expect(sample.drawn).toBeNull();
        return;
      }
      // Within a tenth of a millimetre, on waves a few centimetres high.
      expect(Math.abs((sample.drawn ?? NaN) - (sample.level ?? NaN))).toBeLessThan(0.0001);
      expect(Math.abs(sample.level ?? NaN)).toBeLessThan(0.08);
    });

    // From the far bank: the river, a bridge over it, and the town behind.
    await hoverAt(page, bridge.x + 70, riverZ + 150, 45);
    const tilted = await fly(page, 0.5, { gimbal: -1 });
    expect(tilted?.gimbalTilt).toBeLessThan(-0.25);
    expect(tilted?.gimbalTilt).toBeGreaterThan(-0.5);
    await fly(page, 0.5);
    await settled(page);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('city-river-and-bridge.png', PICTURE);
  });

  test('from high up: the park, the river, the towers of the centre and the landmark above them', async ({
    page,
  }) => {
    await openCity(page, '&camera=fpv');
    const { riverZ } = await chart(page);
    await hoverAt(page, 0, riverZ + 420, 330);
    const tilted = await fly(page, 0.6, { gimbal: -1 });
    expect(tilted?.gimbalTilt).toBeLessThan(-0.35);
    expect(tilted?.gimbalTilt).toBeGreaterThan(-0.6);
    await fly(page, 0.5);

    await settled(page);
    // The frame budget, as far as it can be checked without a graphics card: what is drawn.
    // First the view by itself: at dusk, when neither sun nor moon casts a shadow, no
    // shadow map is drawn. Thousands of buildings are drawn in a handful of calls.
    const view = await page.evaluate(() => {
      window.__sim?.setTime('blue');
      return { ...window.__sim?.getStats(), from: window.__sim?.getSky().lightFrom };
    });
    expect(view.from).toBe('none');
    expect(view.triangles).toBeLessThan(450_000);
    expect(view.drawCalls).toBeLessThan(250);
    // The night: every lamp and window lit, and the moon's shadows in all four maps. It
    // costs no more than the costliest picture by day.
    const night = await page.evaluate(() => {
      window.__sim?.setTime('night');
      return { ...window.__sim?.getStats(), sky: window.__sim?.getSky() };
    });
    expect(night.sky?.lightFrom).toBe('moon');
    expect(night.sky?.lamps).toBe(1);
    expect(night.triangles).toBeGreaterThan(view.triangles ?? 0);
    expect(night.triangles).toBeLessThan(2_200_000);
    expect(night.drawCalls).toBeLessThan(1000);
    // Then the costliest picture there is: the morning again, with all four shadow maps
    // drawn for it. An ordinary picture draws the two small ones only.
    const stats = await page.evaluate(() => {
      window.__sim?.setTime(10);
      return window.__sim?.getStats();
    });
    expect(stats?.triangles).toBeGreaterThan(view.triangles ?? 0);
    expect(stats?.triangles).toBeLessThan(2_200_000);
    expect(stats?.drawCalls).toBeLessThan(1000);
    await hideOverlays(page);
    await expect(page).toHaveScreenshot('city-from-high-up.png', PICTURE);
  });
});
