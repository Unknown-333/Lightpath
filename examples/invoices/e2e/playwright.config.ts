import { defineConfig } from '@playwright/test';

// Run the app under Lightpath first (`npx lightpath dev --headless`, with "cdpPort" in
// ../lightpath.config.json), then `npx playwright test --workers=1`: each test's report shows the code
// it ran. Without Lightpath, Playwright starts the app itself and the tests run as usual.
export default defineConfig({
  testDir: '.',
  use: { baseURL: 'http://localhost:5174', channel: 'chrome' },
  // The URL goes through Vite's proxy to the API, so it answers once both servers are up.
  webServer: {
    command: 'node dev.mjs',
    cwd: '..',
    url: 'http://localhost:5174/api/invoices',
    reuseExistingServer: true,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
});
