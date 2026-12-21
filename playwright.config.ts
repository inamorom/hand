import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Prove con clic veri sulle pagine (`npm run test:pagine`). Stanno fuori da
// `npm test` perché hanno bisogno di un browser: `npx playwright install chromium`.
const preinstalled = '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'tests/pagine',
  fullyParallel: true,
  timeout: 30_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4179',
    launchOptions: existsSync(preinstalled) ? { executablePath: preinstalled } : {},
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 4179 --strictPort',
    url: 'http://127.0.0.1:4179/compositore.html',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'computer', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'telefono',
      use: { ...devices['Pixel 7'], viewport: { width: 412, height: 915 } },
    },
  ],
});
