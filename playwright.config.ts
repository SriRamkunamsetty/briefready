import { randomBytes, scryptSync } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

const APP_PORT = 3100;
const MOCK_PORT = 4010;
const E2E_SECRET = randomBytes(32).toString('hex');
const E2E_SALT = randomBytes(16).toString('hex');
const E2E_DEMO_PASS = randomBytes(12).toString('hex');
const E2E_HASH = `scrypt$${E2E_SALT}$${scryptSync(E2E_DEMO_PASS, Buffer.from(E2E_SALT, 'hex'), 64).toString('hex')}`;

// Playwright loads this file by default export (config-file exception).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://127.0.0.1:${APP_PORT}`, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Optional: point at an already-installed Chromium (offline machines, custom images).
        launchOptions: process.env.PW_CHROMIUM_PATH
          ? { executablePath: process.env.PW_CHROMIUM_PATH }
          : {},
      },
    },
  ],
  webServer: [
    {
      // A tiny stand-in for the Gemini API, so end-to-end tests never call the real service.
      command: 'npx tsx e2e/mock-gemini.ts',
      port: MOCK_PORT,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npm run start -- -p ${APP_PORT} -H 127.0.0.1`,
      port: APP_PORT,
      reuseExistingServer: !process.env.CI,
      env: {
        GEMINI_API_KEY: 'test-key',
        GEMINI_API_BASE: `http://127.0.0.1:${MOCK_PORT}/v1beta`,
        RATE_LIMIT_PER_MINUTE: '1000',
        AUTH_SESSION_SECRET: E2E_SECRET,
        DEMO_AUTH_EMAIL: 'demo@example.com',
        DEMO_AUTH_PASSWORD_HASH: E2E_HASH,
        DEMO_LOGIN_ENABLED: 'true',
      },
    },
  ],
});
