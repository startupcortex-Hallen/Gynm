import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: 'http://localhost:3001',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 } } }],
  webServer: [
    {
      command: 'npm run dev -w @vetor/admin',
      url: 'http://localhost:3001/login',
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'node scripts/serve-static.mjs apps/mobile/dist 8085',
      url: 'http://localhost:8085',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'node scripts/serve-static.mjs apps/anatomy-viewer/dist 5174',
      url: 'http://localhost:5174',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
