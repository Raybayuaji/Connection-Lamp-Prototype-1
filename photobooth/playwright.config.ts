import { defineConfig } from '@playwright/test';
import { FEED } from './tests/e2e/fake-feed.ts';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/fake-feed.ts',
  timeout: 90_000,
  workers: 4,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4174',
    // The full browser: the default headless shell has no getUserMedia.
    channel: 'chromium',
    launchOptions: {
      args: [
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-video-capture=${FEED}`,
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
  },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1280, height: 800 } } },
    {
      name: 'tablet',
      use: { viewport: { width: 800, height: 1280 }, hasTouch: true, deviceScaleFactor: 2 },
    },
  ],
  webServer: {
    command: 'npx vite build && npx vite preview --port 4174 --strictPort --bypass-lock',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
  },
});
