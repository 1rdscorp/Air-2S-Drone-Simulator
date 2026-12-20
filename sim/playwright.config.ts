import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // On the machines that test every push, one test at a time: two that draw in software
  // side by side take the processor from each other, and a test in real time next to a
  // heavy place then gets a picture every few seconds. The tests are split over more
  // machines instead (`.github/workflows/ci.yml`).
  workers: isCI ? 1 : undefined,
  // Twice the usual limit. Without a graphics card the sun's shadows make every picture
  // slower, and the machines that test every push are about four times slower than a
  // developer's: a test that runs in real time and takes 8 s here takes over 30 s there.
  timeout: 60_000,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  expect: {
    // Picture comparisons must be strict: the scene is mostly flat sky and ground, so even
    // a clearly different view changes well under 1 % of the pixels. Unchanged views are
    // identical to the last pixel from run to run; 100 pixels of slack is for the small
    // differences another machine's software renderer may have.
    toHaveScreenshot: { maxDiffPixels: 100, threshold: 0.05 },
  },
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The tests begin as a pilot who has seen the tutorial and has the key hints on; without that every test would
    // start with its card on the picture. The tests of the tutorial ask for it.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://localhost:${PORT}`,
          localStorage: [
            { name: 'air2s-sim.tutorial', value: 'seen' },
            // The labels in the corner are read and clicked by many tests.
            // The welcome screen would lie over every test; its own tests ask for it.
            // The tests fly by the real aircraft's rules: battery, signal and sensors.
            // Free flight, which a new pilot begins with, has its own tests.
            {
              name: 'air2s-sim.settings',
              value: '{"keyHints":true,"welcome":false,"freeFlight":false}',
            },
          ],
        },
      ],
    },
    // The service worker would answer with files of an earlier build while a test looks
    // at this one. The test of flying without a network allows it for itself.
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
        launchOptions: {
          // Set PW_CHROMIUM_PATH to use a browser that is already installed
          // instead of the one downloaded by "playwright install".
          executablePath: process.env.PW_CHROMIUM_PATH ?? undefined,
          // Headless machines have no GPU; draw WebGL in software.
          args: ['--enable-unsafe-swiftshader'],
        },
      },
    },
  ],
  // The smoke test runs against the production build, the same files that get deployed.
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
