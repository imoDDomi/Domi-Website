import { defineConfig } from '@playwright/test';

const browserName = process.env.TEST_ENGINE || 'chromium';
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  workers: 1,
  timeout: 45000,
  use: {
    browserName,
    reducedMotion: 'reduce',
    launchOptions:
      browserName === 'chromium'
        ? {
            executablePath: process.env.CHROMIUM_PATH,
            args: ['--enable-unsafe-swiftshader'],
          }
        : {},
    screenshot: 'only-on-failure',
  },
});
