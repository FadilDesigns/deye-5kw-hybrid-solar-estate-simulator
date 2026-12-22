import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const chromium = '/opt/pw-browsers/chromium';
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 3,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4188/',
    viewport: { width: 1440, height: 900 },
    trace: 'off',
    launchOptions: {
      // Use the browser that is already installed where there is one. Software WebGL, so no graphics card is needed.
      ...(existsSync(chromium) ? { executablePath: chromium } : {}),
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: { command: 'npx vite preview --port 4188 --strictPort', url: 'http://localhost:4188/', reuseExistingServer: false },
});
