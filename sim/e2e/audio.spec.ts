import { expect, type Locator, type Page, test } from '@playwright/test';

/** Opens the app with the given address settings and waits for the first drawn frame. */
async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-sim-ready', 'true', {
    timeout: 20_000,
  });
}

const audio = (page: Page) => page.evaluate(() => window.__sim?.getAudio());
const label = (page: Page) => page.locator('#sound-label');

/**
 * Browsers allow sound only after a key press or a click. Shift does nothing else in the
 * simulator, so it only starts the sound.
 */
async function allowSound(page: Page): Promise<void> {
  await page.keyboard.press('ShiftLeft');
  await expect.poll(async () => (await audio(page))?.state).toBe('running');
}

interface Controls {
  roll?: number;
  pitch?: number;
  yaw?: number;
  throttle?: number;
  mode?: 'C' | 'N' | 'S';
}

/** Flies for `seconds` of simulated time with the controls held as given, then reads the sound. */
const fly = (page: Page, seconds: number, controls: Controls = {}) =>
  page.evaluate(
    ({ ticks, script }) => {
      window.__sim?.setControls(script);
      window.__sim?.step(ticks);
      return window.__sim?.getAudio();
    },
    { ticks: Math.round(seconds * 120), script: controls },
  );

/** The sound label once sound runs, in a browser that can speak. */
const SOUND_ON = 'Sound on · M to mute · voice on · comma to change';
const VOICE_OFF = 'Sound on · M to mute · voice off · comma to change';

const toasts = (page: Page): Locator => page.locator('#hud .hud-toast');

/** What a made-up voice was asked to say. */
interface Said {
  text: string;
  lang: string;
  volume: number;
}

/**
 * Puts a made-up voice in place of the browser's own before the page loads: it speaks
 * nothing and keeps what it was asked to say.
 */
async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const said: { text: string; lang: string; volume: number }[] = [];
    class Utterance {
      lang = '';
      voice = null;
      rate = 1;
      pitch = 1;
      volume = 1;
      constructor(readonly text: string) {}
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      writable: true,
      value: Utterance,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speaking: false,
        pending: false,
        getVoices: () => [],
        speak: (utterance: Utterance) => {
          said.push({ text: utterance.text, lang: utterance.lang, volume: utterance.volume });
        },
        cancel: () => undefined,
      },
    });
    (window as unknown as { __said: unknown }).__said = said;
  });
}

const said = (page: Page): Promise<Said[]> =>
  page.evaluate(() => (window as unknown as { __said: Said[] }).__said);
const saidWords = async (page: Page): Promise<string[]> =>
  (await said(page)).map((entry) => entry.text);

/** Waits until the aircraft is in a hover after a take-off by key. */
async function waitForFlying(page: Page): Promise<void> {
  await expect
    .poll(async () => page.evaluate(() => window.__sim?.getState().phase), { timeout: 30_000 })
    .toBe('flying');
}

/** The note of the motors in a hover: two blades at 5900 turns per minute. */
const HOVER_NOTE = 196.7;

test.describe('sound (what the simulator asks for)', () => {
  test('waits for the first key press, and says so', async ({ page }) => {
    await open(page);

    expect((await audio(page))?.state).toBe('waiting');
    await expect(label(page)).toHaveText('Sound starts with your first key press or click');

    await allowSound(page);

    await expect(label(page)).toHaveText(SOUND_ON);
    expect((await audio(page))?.muted).toBe(false);
    expect((await audio(page))?.volume).toBe(0.7);
  });

  test('a click starts the sound as well', async ({ page }) => {
    await open(page);

    await page.mouse.click(640, 360);

    await expect.poll(async () => (await audio(page))?.state).toBe('running');
  });

  test('the motor note follows the thrust', async ({ page }) => {
    await open(page, '?paused=1');
    await page.evaluate(() => window.__sim?.reset({ height: 40 }));

    const hover = await fly(page, 0.5);
    expect(hover?.motorRunning).toBe(true);
    expect(hover?.motorFrequency).toBeCloseTo(HOVER_NOTE, 0);
    expect(hover?.motorGain).toBeCloseTo(0.7, 1);
    expect(hover?.airGain).toBe(0);

    const climbing = await fly(page, 2, { throttle: 1 });
    expect(climbing?.motorFrequency).toBeGreaterThan(HOVER_NOTE + 15);

    const descending = await fly(page, 3, { throttle: -1 });
    expect(descending?.motorFrequency).toBeLessThan(HOVER_NOTE - 15);

    await fly(page, 3);
    const fast = await fly(page, 6, { pitch: 1, mode: 'S' });
    expect(fast?.motorFrequency).toBeGreaterThan(HOVER_NOTE + 15);
    expect(fast?.airGain).toBeGreaterThan(0.4);
  });

  test('the motors start, idle and stop with the flight', async ({ page }) => {
    await open(page, '?paused=1');
    const stickCommand = { throttle: -1, yaw: 1, pitch: -1, roll: -1 };

    expect((await fly(page, 0.2))?.motorRunning).toBe(false);

    // Motors started with the stick command: a low idle note.
    const idle = await fly(page, 0.4, stickCommand);
    expect(idle?.motorRunning).toBe(true);
    expect(idle?.motorFrequency).toBeCloseTo(73.3, 0);
    expect(idle?.motorGain).toBeLessThan(0.3);

    // Let go, then the same command again stops them.
    await fly(page, 0.3);
    const stopped = await fly(page, 0.4, stickCommand);
    expect(stopped?.motorRunning).toBe(false);
    expect(stopped?.motorGain).toBe(0);
  });

  test('the aircraft is quieter from farther away, and loudest from its own camera', async ({
    page,
  }) => {
    await open(page, '?paused=1&camera=free');
    await page.evaluate(() => window.__sim?.reset({ height: 30 }));
    const near = (await fly(page, 0.2))?.motorGain ?? 0;

    // Move the free camera well away from the aircraft.
    await page.mouse.move(640, 360);
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 600);
    }
    const far = (await fly(page, 0.1))?.motorGain ?? 0;
    expect(far).toBeLessThan(near * 0.6);

    await page.evaluate(() => window.__sim?.setCamera('fpv'));
    const onboard = (await fly(page, 0.1))?.motorGain ?? 0;
    expect(onboard).toBeCloseTo(0.7, 1);
    expect(onboard).toBeGreaterThan(far);
  });

  test('M switches the sound off and on, and the address can start it off', async ({ page }) => {
    await open(page, '?sound=0&volume=0.4');
    await allowSound(page);

    expect(await audio(page)).toMatchObject({ muted: true, silenced: true, volume: 0.4 });
    await expect(label(page)).toHaveText('Sound off · M to switch on');

    await page.keyboard.press('KeyM');
    expect(await audio(page)).toMatchObject({ muted: false, silenced: false });
    await expect(label(page)).toHaveText(SOUND_ON);

    await page.keyboard.press('KeyM');
    expect((await audio(page))?.muted).toBe(true);
  });
});

test.describe('sound (what really comes out, in real time)', () => {
  test('the hover is heard at the motor note, and M and pause silence it', async ({ page }) => {
    await open(page);
    await allowSound(page);
    await page.keyboard.press('KeyT');
    await expect
      .poll(async () => page.evaluate(() => window.__sim?.getState().phase), { timeout: 20_000 })
      .toBe('flying');

    // Sound really comes out, and its strongest note is the motors' note.
    await expect
      .poll(async () => (await audio(page))?.level, { timeout: 15_000 })
      .toBeGreaterThan(0.02);
    await expect
      .poll(async () => Math.abs(((await audio(page))?.peakFrequency ?? 0) - HOVER_NOTE), {
        timeout: 15_000,
      })
      .toBeLessThan(12);

    await page.keyboard.press('KeyM');
    await expect
      .poll(async () => (await audio(page))?.level, { timeout: 10_000 })
      .toBeLessThan(0.001);

    await page.keyboard.press('KeyM');
    await expect
      .poll(async () => (await audio(page))?.level, { timeout: 10_000 })
      .toBeGreaterThan(0.02);

    await page.keyboard.press('KeyP');
    expect((await audio(page))?.silenced).toBe(true);
    await expect
      .poll(async () => (await audio(page))?.level, { timeout: 10_000 })
      .toBeLessThan(0.001);
  });

  test('tones mark the take-off and a change of mode', async ({ page }) => {
    await open(page);
    await allowSound(page);
    expect((await audio(page))?.tonesPlayed).toEqual([]);

    await page.keyboard.press('KeyT');
    await expect.poll(async () => (await audio(page))?.tonesPlayed).toContain('takeoffStarted');
    await expect
      .poll(async () => (await audio(page))?.tonesPlayed, { timeout: 20_000 })
      .toContain('takeoffComplete');

    await page.keyboard.press('Digit3');
    await expect.poll(async () => (await audio(page))?.tonesPlayed).toContain('modeS');
  });

  test('no tones are played while the sound is off', async ({ page }) => {
    await open(page, '?sound=0');
    await allowSound(page);

    await page.keyboard.press('KeyT');
    await expect
      .poll(async () => page.evaluate(() => window.__sim?.getState().phase), { timeout: 20_000 })
      .toBe('flying');

    expect((await audio(page))?.tonesPlayed).toEqual([]);
    expect((await audio(page))?.level).toBeLessThan(0.001);
    // Nor is anything said, and no bird sings.
    expect((await audio(page))?.voice.spoken).toEqual([]);
    expect((await audio(page))?.ambientCalls).toBe(0);
  });
});

test.describe('spoken messages', () => {
  // These fly in real time, which is slow where the picture is drawn in software.
  test.setTimeout(120_000);

  test('the flight is told in words, in English, as loud as the sound', async ({ page }) => {
    await fakeVoice(page);
    await open(page);
    await allowSound(page);
    await expect(label(page)).toHaveText(SOUND_ON);
    expect(await said(page)).toEqual([]);

    await page.keyboard.press('KeyT');
    await expect.poll(() => saidWords(page)).toEqual(['Home point set', 'Taking off']);
    expect((await said(page))[0]).toEqual({ text: 'Home point set', lang: 'en-US', volume: 0.7 });

    await waitForFlying(page);
    await page.keyboard.press('Digit3');
    await expect.poll(() => saidWords(page)).toContain('Sport mode');

    await page.keyboard.press('KeyT');
    await expect.poll(() => saidWords(page)).toContain('Landing');
    expect((await audio(page))?.voice).toMatchObject({ available: true, enabled: true });
    expect((await audio(page))?.voice.spoken).toEqual(await saidWords(page));
  });

  test('the comma key switches the voice off and on', async ({ page }) => {
    await fakeVoice(page);
    await open(page);
    await allowSound(page);

    await page.keyboard.press('Comma');
    await expect(label(page)).toHaveText(VOICE_OFF);
    await expect(toasts(page)).toHaveText(['Spoken messages off']);
    expect((await audio(page))?.voice.enabled).toBe(false);

    // A take-off without a word; its tones are played all the same.
    await page.keyboard.press('KeyT');
    await waitForFlying(page);
    expect(await said(page)).toEqual([]);
    expect((await audio(page))?.tonesPlayed).toContain('takeoffStarted');

    await page.keyboard.press('Comma');
    await expect(label(page)).toHaveText(SOUND_ON);
    await expect(toasts(page)).toContainText(['Spoken messages on']);
    await page.keyboard.press('Digit1');
    await expect.poll(() => saidWords(page)).toEqual(['Cine mode']);
  });

  test('the address can start without the voice', async ({ page }) => {
    await fakeVoice(page);
    await open(page, '?voice=0');
    await allowSound(page);

    await expect(label(page)).toHaveText(VOICE_OFF);
    await page.keyboard.press('Digit3');
    await expect.poll(async () => (await audio(page))?.tonesPlayed).toContain('modeS');
    expect(await said(page)).toEqual([]);
  });

  test('nothing is said while the sound is off or the flight is paused', async ({ page }) => {
    await fakeVoice(page);
    await open(page);
    await allowSound(page);

    await page.keyboard.press('KeyM');
    await page.keyboard.press('Digit3');
    await expect(toasts(page)).toContainText(['Sport mode']);
    await page.keyboard.press('KeyM');

    await page.keyboard.press('KeyP');
    await page.keyboard.press('Digit1');
    await page.evaluate(() => window.__sim?.step(30));
    expect(await said(page)).toEqual([]);

    await page.keyboard.press('KeyP');
    await page.keyboard.press('Digit2');
    await expect.poll(() => saidWords(page)).toEqual(['Normal mode']);
  });

  test('a browser without a voice has none, and the label does not offer one', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
    });
    await open(page);
    await allowSound(page);

    await expect(label(page)).toHaveText('Sound on · M to mute');
    await page.keyboard.press('Comma');
    await expect(label(page)).toHaveText('Sound on · M to mute');
    await expect(toasts(page)).toHaveCount(0);
    expect((await audio(page))?.voice).toEqual({ available: false, enabled: true, spoken: [] });
  });
});

test.describe('the sound of the surroundings', () => {
  /** Draws a picture and reads the sound: what is heard is worked out for every picture. */
  const listen = (page: Page) =>
    page.evaluate(() => {
      window.__sim?.step(0);
      return window.__sim?.getAudio();
    });

  test('the wind is heard, the more the harder it blows', async ({ page }) => {
    await open(page, '?paused=1');

    // Still air on the test field: only the faint air of the place.
    const still = await listen(page);
    expect(still?.windGain).toBeCloseTo(0.05, 3);
    expect(still?.waterGain).toBe(0);
    expect(still?.humGain).toBe(0);

    await page.evaluate(() => window.__sim?.setWind({ speed: 6, gusts: 0 }));
    const breeze = (await listen(page))?.windGain ?? 0;
    expect(breeze).toBeGreaterThan(0.12);

    await page.evaluate(() => window.__sim?.setWind({ speed: 14, gusts: 0 }));
    const strong = (await listen(page))?.windGain ?? 0;
    expect(strong).toBeGreaterThan(breeze * 2);

    // Higher up it blows harder, and the camera goes up with the aircraft.
    await page.evaluate(() => {
      window.__sim?.setCamera('fpv');
      window.__sim?.reset({ height: 120 });
    });
    expect((await listen(page))?.windGain).toBeGreaterThan(strong * 1.15);
  });

  test('the address sets how loud the surroundings are', async ({ page }) => {
    await open(page, '?paused=1&wind=14&gusts=0&ambience=0.5');
    const half = (await listen(page))?.windGain ?? 0;

    await open(page, '?paused=1&wind=14&gusts=0');
    const whole = (await listen(page))?.windGain ?? 0;
    expect(half).toBeCloseTo(whole / 2, 6);

    await open(page, '?paused=1&wind=14&gusts=0&ambience=0');
    expect((await listen(page))?.windGain).toBe(0);
  });

  test('birds sing by day, and their songs are not counted as tones', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page);
    await allowSound(page);

    await expect
      .poll(async () => (await audio(page))?.ambientCalls, { timeout: 60_000 })
      .toBeGreaterThanOrEqual(2);
    const heard = await audio(page);
    expect(heard?.lastAmbient).toMatch(/^bird-/);
    expect(heard?.tonesPlayed).toEqual([]);
  });

  test('crickets chirp at night, and nothing calls when the surroundings are off', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await open(page, '?time=23');
    await allowSound(page);
    await expect
      .poll(async () => (await audio(page))?.ambientCalls, { timeout: 60_000 })
      .toBeGreaterThanOrEqual(2);
    expect((await audio(page))?.lastAmbient).toBe('cricket');

    await open(page, '?time=23&ambience=0');
    await allowSound(page);
    await page.keyboard.press('KeyT');
    await waitForFlying(page);
    expect((await audio(page))?.ambientCalls).toBe(0);
  });

  test('the sea is heard on the beach, and less away from it', async ({ page }) => {
    test.setTimeout(360_000);
    await open(page, '?env=beach&paused=1&camera=fpv&seed=1');

    // The start is on the sand, some forty metres from the water.
    await expect
      .poll(async () => (await listen(page))?.waterGain, { timeout: 60_000 })
      .toBeGreaterThan(0.1);
    expect((await listen(page))?.humGain).toBe(0);

    // Right over the surf.
    await page.evaluate(() => window.__sim?.reset({ height: 3, z: 120 }));
    await expect
      .poll(async () => (await listen(page))?.waterGain, { timeout: 60_000 })
      .toBeGreaterThan(0.22);

    // High above it the sea is far below.
    await page.evaluate(() => window.__sim?.reset({ height: 400, z: 120 }));
    await expect
      .poll(async () => (await listen(page))?.waterGain, { timeout: 60_000 })
      .toBeLessThan(0.09);

    // Well inland there is none of it.
    await page.evaluate(() => window.__sim?.reset({ height: 10, z: -700 }));
    await expect
      .poll(async () => (await listen(page))?.waterGain, { timeout: 60_000 })
      .toBeLessThan(0.01);
  });

  test('the town hums, less at night and less from high above', async ({ page }) => {
    test.setTimeout(360_000);
    await open(page, '?env=city&paused=1&camera=fpv&seed=1');

    const day = (await listen(page))?.humGain ?? 0;
    expect(day).toBeGreaterThan(0.7);

    await page.evaluate(() => window.__sim?.reset({ height: 300 }));
    const high = (await listen(page))?.humGain ?? 0;
    expect(high).toBeLessThan(day * 0.5);
    expect(high).toBeGreaterThan(day * 0.25);

    await page.evaluate(() => {
      window.__sim?.reset({ height: 0 });
      window.__sim?.setTime('night');
    });
    const night = (await listen(page))?.humGain ?? 0;
    expect(night).toBeLessThan(day * 0.65);
    expect(night).toBeGreaterThan(day * 0.4);
  });
});
