import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:3101';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.pw.spec.ts',
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --hostname 127.0.0.1 --port 3101',
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      AUTH_SESSION_SECRET: 'phase8-playwright-only-secret',
      ERP_STORAGE_MODE: 'memory',
      GEMINI_API_KEY: ' ',
      GEMINI_FALLBACK_MODELS: '',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      NEXT_PUBLIC_DEMO_MODE: 'true',
    },
  },
});
