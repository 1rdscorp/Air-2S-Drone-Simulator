import { expect, type Page, test } from '@playwright/test';
import { type RcSticks, stickReply } from '../src/input/duml';

// A DJI remote controller on a USB cable. Nobody can plug one into a test machine, so the
// browser's serial port is replaced by a made-up one that answers as the controller does.

const CENTRED: RcSticks = { leftX: 0, leftY: 0, rightX: 0, rightY: 0, dial: 0 };

/** The answers the made-up controller can give, by name, as plain numbers for the page. */
const ANSWERS: Record<string, number[]> = {
  centred: Array.from(stickReply(CENTRED)),
  forward: Array.from(stickReply({ ...CENTRED, rightY: 1 })),
  climbAndTurn: Array.from(stickReply({ ...CENTRED, leftY: 1, leftX: 0.5 })),
  dialUp: Array.from(stickReply({ ...CENTRED, dial: 1 })),
  bothSticksDownAndIn: Array.from(
    stickReply({ leftX: 1, leftY: -1, rightX: -1, rightY: -1, dial: 0 }),
  ),
};

interface FakeSerialWindow {
  rc: { answer: string; written: number[][]; opened: number; silent: boolean; remembered: boolean };
}

/** Puts a made-up serial port into the page before the simulator starts. */
async function plugIn(page: Page, options: { remembered?: boolean } = {}): Promise<void> {
  await page.addInitScript(
    ({ answers, remembered }) => {
      const rc = {
        answer: 'centred',
        written: [] as number[][],
        opened: 0,
        silent: false,
        remembered,
      };
      (window as unknown as FakeSerialWindow).rc = rc;
      const makePort = () => {
        let toPage: ReadableStreamDefaultController<Uint8Array> | null = null;
        return {
          open: () => {
            rc.opened++;
            return Promise.resolve();
          },
          close: () => Promise.resolve(),
          readable: new ReadableStream<Uint8Array>({
            start: (controller) => {
              toPage = controller;
            },
          }),
          writable: new WritableStream<Uint8Array>({
            write: (bytes) => {
              rc.written.push(Array.from(bytes));
              // Byte 10 is the command: 1 asks for the sticks.
              if (bytes[10] === 1 && !rc.silent) {
                // In two pieces, as a real port may deliver it.
                const answer = answers[rc.answer] ?? [];
                setTimeout(() => toPage?.enqueue(Uint8Array.from(answer.slice(0, 9))), 2);
                setTimeout(() => toPage?.enqueue(Uint8Array.from(answer.slice(9))), 4);
              }
            },
          }),
        };
      };
      const port = makePort();
      Object.defineProperty(navigator, 'serial', {
        value: {
          requestPort: () => Promise.resolve(port),
          getPorts: () => Promise.resolve(rc.remembered ? [port] : []),
        },
        configurable: true,
      });
    },
    { answers: ANSWERS, remembered: options.remembered ?? false },
  );
}

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 20_000,
  });
}

const answer = (page: Page, name: keyof typeof ANSWERS) =>
  page.evaluate((value) => {
    (window as unknown as FakeSerialWindow).rc.answer = value;
  }, name);
const rc = (page: Page) => page.evaluate(() => window.__sim?.getDjiRc());
const input = (page: Page) => page.evaluate(() => window.__sim?.getInput());
const state = (page: Page) => page.evaluate(() => window.__sim?.getState());
const label = (page: Page) => page.locator('#rc-label');

test.describe('DJI controller by cable', () => {
  // These run in real time against the slow software renderer.
  test.describe.configure({ timeout: 60_000 });

  test('is offered, and connects when N is pressed', async ({ page }) => {
    await plugIn(page);
    await open(page);

    await expect(label(page)).toHaveText('DJI controller by cable · N to connect');
    expect(await rc(page)).toMatchObject({ state: 'off', supported: true });

    await page.keyboard.press('KeyN');

    await expect(label(page)).toHaveText(/^DJI controller connected · \d+ per second$/);
    // Answers keep coming. Only a few a second here: this test browser is busy drawing in
    // software nearly all the time, and the link gets its turn between two pictures.
    await expect
      .poll(async () => (await rc(page))?.perSecond, { timeout: 15_000 })
      .toBeGreaterThan(2);
    const status = await rc(page);
    expect(status).toMatchObject({ state: 'receiving', problem: null, strayBytes: 0 });
    expect(status?.sticks).toMatchObject({ leftX: 0, leftY: 0, rightX: 0, rightY: 0 });
  });

  test('asks the controller as the tools that are known to work do', async ({ page }) => {
    await plugIn(page);
    await open(page);
    await page.locator('#rc-label').click(); // the label connects as well
    await expect.poll(async () => (await rc(page))?.state).toBe('receiving');

    const sent = () => page.evaluate(() => (window as unknown as FakeSerialWindow).rc.written);
    await expect
      .poll(async () => (await sent()).filter((packet) => packet[10] === 1).length, {
        timeout: 15_000,
      })
      .toBeGreaterThan(5);
    const written = await sent();
    // First "a simulator is listening", then "send me your sticks", again and again.
    expect(written[0]?.slice(8, 12)).toEqual([0x40, 0x06, 0x24, 0x01]);
    expect(written[1]).toHaveLength(13);
    expect(written[1]?.slice(0, 6)).toEqual([0x55, 0x0d, 0x04, 0x33, 0x0a, 0x06]);
    expect(written[1]?.slice(8, 11)).toEqual([0x40, 0x06, 0x01]);
  });

  test('its sticks fly the aircraft, and T on the keyboard takes off', async ({ page }) => {
    await plugIn(page);
    await open(page, '?expo=0');
    await page.keyboard.press('KeyN');
    await expect.poll(async () => (await rc(page))?.state).toBe('receiving');
    await expect(page.locator('#flight-status')).toHaveText('Motors off · press T to take off');

    await page.keyboard.press('KeyT');
    await expect.poll(async () => (await state(page))?.phase, { timeout: 20_000 }).toBe('flying');

    await answer(page, 'forward');
    await expect.poll(async () => (await input(page))?.source).toBe('dji-rc');
    await expect.poll(async () => (await input(page))?.frame.pitch).toBe(1);
    await expect(page.locator('#stick-monitor .sm-status')).toContainText('DJI controller');
    await expect
      .poll(async () => (await state(page))?.z ?? 0, { timeout: 20_000 })
      .toBeLessThan(-1);

    // The left stick climbs and turns (stick mode 2), the dial tilts the camera.
    await answer(page, 'climbAndTurn');
    await expect.poll(async () => (await input(page))?.frame.throttle).toBe(1);
    expect((await input(page))?.frame).toMatchObject({ pitch: 0, roll: 0 });
    expect((await input(page))?.frame.yaw).toBeCloseTo(0.5, 1);
    await answer(page, 'dialUp');
    await expect.poll(async () => (await input(page))?.frame.gimbal).toBe(1);
  });

  test('both sticks down and inward start the motors, as on the real aircraft', async ({
    page,
  }) => {
    await plugIn(page);
    await open(page);
    await page.keyboard.press('KeyN');
    await expect.poll(async () => (await rc(page))?.state).toBe('receiving');

    await answer(page, 'bothSticksDownAndIn');
    await expect.poll(async () => (await state(page))?.phase, { timeout: 20_000 }).toBe('idle');
  });

  test('a controller that stops answering is a lost link: the aircraft hovers', async ({
    page,
  }) => {
    await plugIn(page);
    await open(page, '?expo=0');
    await page.keyboard.press('KeyN');
    await expect.poll(async () => (await rc(page))?.state).toBe('receiving');
    await page.keyboard.press('KeyT');
    await expect.poll(async () => (await state(page))?.phase, { timeout: 20_000 }).toBe('flying');
    await answer(page, 'forward');
    await expect.poll(async () => (await input(page))?.frame.pitch).toBe(1);

    await page.evaluate(() => {
      (window as unknown as FakeSerialWindow).rc.silent = true;
    });

    await expect.poll(async () => (await rc(page))?.state, { timeout: 15_000 }).toBe('silent');
    await expect(label(page)).toHaveText('DJI controller: no answer any more · N to connect again');
    expect((await input(page))?.frame).toMatchObject({ connected: false, pitch: 0 });
    await expect(page.locator('#hud .hud-toast').last()).toHaveText(
      'Controller connection lost · hovering',
    );

    // It answers again: the link is back without another key press.
    await page.evaluate(() => {
      (window as unknown as FakeSerialWindow).rc.silent = false;
    });
    await expect.poll(async () => (await rc(page))?.state, { timeout: 15_000 }).toBe('receiving');
  });

  test('a controller chosen on an earlier visit is connected again without asking', async ({
    page,
  }) => {
    await plugIn(page, { remembered: true });
    await open(page);

    await expect.poll(async () => (await rc(page))?.state).toBe('receiving');
    expect(await page.evaluate(() => (window as unknown as FakeSerialWindow).rc.opened)).toBe(1);
  });

  test('a browser without serial ports says so instead of offering it', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'serial', { value: undefined, configurable: true });
    });
    await open(page);

    await expect(label(page)).toBeHidden();
    expect((await rc(page))?.supported).toBe(false);
    await page.keyboard.press('KeyN');
    await expect(page.locator('#hud .hud-toast')).toHaveText([
      'This browser cannot use a cable to the controller · try Chrome or Edge',
    ]);
  });
});
